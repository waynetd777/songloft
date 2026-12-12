// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The computer's side of sync (sync.rs is the server): a tablet's sync is passed here as an event, merged with
// the library, put in place, and the result sent back. Two-edged-sword's state.tsx answer, without the
// journal.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { checkPayload, clamp, differ, hostMerge, itemsOf, libraryFrom, type Payload } from "./sync";
import { library, noted, settled } from "./syncLocal";
import { dailyBackup } from "./share";
import { storage } from "./storage";

/** Answers tablets' syncs for as long as the app runs (boot.tsx starts it on a Mac or PC). */
export function hostSync() {
  const fail = (rid: number, error: string, red = false) => invoke("sync_reply", { rid, merged: { error, red } }).catch(() => {});
  // One at a time: each answer is worked out from the library as the last one left it.
  let queue: Promise<unknown> = Promise.resolve();
  void listen<{ rid: number; payload: unknown }>("sync-request", ({ payload: { rid, payload: raw } }) => {
    queue = queue
      .then(() => answer(rid, raw))
      .catch((e) => {
        console.error("sync", e);
        void fail(rid, "The computer couldn't sync.");
      });
  });

  const answer = async (rid: number, raw: unknown) => {
    const checked = checkPayload(raw);
    if (!checked) return fail(rid, "The computer couldn't read what this device sent.");
    if (checked.dropped.length) console.error(`sync: dropped ${checked.dropped.length} malformed items from a tablet`);
    // A tablet whose clock is ahead can't stamp its changes later than now.
    const theirs = clamp(checked.payload.items, Date.now());
    const lib = await library();
    const cur = lib.get();
    const ledger = noted(cur);
    if (!ledger) return fail(rid, "The computer couldn't read its sync records, so nothing was synced.", true);
    const now = itemsOf(cur.songs, cur.sets);
    const { merged, refused, ...done } = hostMerge(now, ledger, theirs, Date.now(), !!checked.payload.first);
    if (refused.size) console.error(`sync: a tablet would have removed many ${[...refused].join(", ")}; kept`);
    const next = libraryFrom(done.now, cur);
    const received = differ(now, itemsOf(next.songs, next.sets));
    if (received) {
      // A copy of the library first, once a day: if it can't be made, nothing changes.
      try {
        await dailyBackup(cur.songs, cur.sets, storage.getItem("songloft.sets.current"));
      } catch (e) {
        return fail(rid, `The computer couldn't back up its library before syncing: ${String(e)}`, true);
      }
      // Changed here while the copy was made: this merge is out of date, and the tablet tries again.
      if (lib.get() !== cur) return fail(rid, "The library on the computer was changing. Syncing again shortly.");
      lib.apply(next);
    }
    settled(done.ledger, next);
    const theyHad = Object.fromEntries(Object.entries(theirs).flatMap(([k, e]): [string, unknown][] => (e.del ? [] : [[k, e.v]])));
    const reply: Payload = { ...merged, stats: { sent: differ(theyHad, done.now), received } };
    void invoke("sync_reply", { rid, merged: reply }).catch(() => {});
  };
}
