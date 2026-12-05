// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// This device's side of sync, on the Mac and a tablet alike: the ledger (when each song and set last
// changed here), and the library it's kept for (store.ts binds it). syncHost.ts and syncClient.ts use it.
import type { Setlist } from "./sets";
import type { Song } from "./song";
import { forget, itemsOf, removedKeys, stamp, vanished, type Ledger } from "./sync";
import { storage } from "./storage";

export type Library = { songs: Song[]; sets: Setlist[] };

const LEDGER = "songloft.sync.ledger";

/** The ledger as saved: undefined when there's none yet (never synced), null when it couldn't be read
 *  (then nothing syncs, rather than start afresh over it). */
function readLedger(): Ledger | null | undefined {
  try {
    const text = storage.getItem(LEDGER);
    if (text === null) return undefined;
    const l = JSON.parse(text) as unknown;
    return l && typeof l === "object" && !Array.isArray(l) ? (l as Ledger) : null;
  } catch {
    return null;
  }
}
const read = readLedger();
let ledger: Ledger | null = read === undefined ? {} : read;
/** Never synced: what's here is stamped as of long ago, so the other side's values win the first sync. */
let fresh = read === undefined;
/** The library at the last look: anything gone since was deleted here on purpose (a sync's own changes
 *  are put in place with `applied`, which resets it). */
let seen: Record<string, unknown> | null = null;

function saveLedger() {
  try {
    if (ledger) storage.setItem(LEDGER, JSON.stringify(ledger));
  } catch {
    // Storage full: the library's own warning says so; the ledger is saved with the next change.
  }
}

/** The ledger, brought up to date with the library: null if it couldn't be read. */
export function noted(lib: Library): Ledger | null {
  const now = itemsOf(lib.songs, lib.sets);
  const removed = new Set(seen ? removedKeys(seen, now) : []);
  seen = now;
  if (!ledger) return null;
  // A kind empty here that wasn't (a library that couldn't be read) isn't taken for removed: it's
  // forgotten, and the other side sends it back.
  ledger = fresh ? stamp({}, now, new Set(), 0) : stamp(forget(ledger, vanished(ledger, now)), now, removed);
  fresh = false;
  saveLedger();
  return ledger;
}

/** A sync's result kept: the ledger that matches it, and the library it was made for. */
export function settled(next: Ledger, lib: Library) {
  ledger = next;
  seen = itemsOf(lib.songs, lib.sets);
  saveLedger();
}

/** A change made here (store.ts calls this whenever the library changes, except by a sync). */
let onChange: (() => void) | null = null;
export const whenChanged = (f: () => void) => (onChange = f);

// ---------- the library, as store.ts binds it ----------

type Binding = { get: () => Library; apply: (lib: Library) => void };
let bound: Binding | null = null;
const waiting: ((b: Binding) => void)[] = [];

/** store.ts: the library now, and how a sync's result is put in place. */
export function bindLibrary(b: Binding) {
  bound = b;
  waiting.splice(0).forEach((w) => w(b));
}

/** The library, once store.ts has bound it. */
export const library = (): Promise<Binding> => (bound ? Promise.resolve(bound) : new Promise((r) => waiting.push(r)));

/** store.ts, after a change that wasn't a sync's: noted now, and the tablet syncs it soon. */
export function changedHere(lib: Library) {
  noted(lib);
  onChange?.();
}
