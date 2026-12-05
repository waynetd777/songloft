// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import {
  checkPayload,
  clientMerge,
  forget,
  hostMerge,
  itemsOf,
  libraryFrom,
  payload,
  stamp,
  SYNC_LIMIT,
  vanished,
  type Ledger,
} from "../src/sync";
import type { Setlist } from "../src/sets";
import type { Song } from "../src/song";

const song = (id: string, title = id, extra: Partial<Song> = {}): Song => ({
  id,
  title,
  artist: "",
  key: "G",
  transpose: 0,
  bpm: null,
  beats: 4,
  sections: [{ id: "s1", kind: "verse", label: "Verse 1", lines: [{ text: "Amazing grace", chords: [{ id: "c1", at: 0, chord: "G" }] }] }],
  order: ["s1"],
  added: "2026-12-01T00:00:00.000Z",
  ...extra,
});
const setOf = (id: string, songs: string[]): Setlist => ({ id, name: "", date: "2026-12-07", songs });

/** A device: its library, its ledger, and what it saw last (for removals made here). */
class Side {
  ledger: Ledger;
  seen: Record<string, unknown>;
  constructor(
    public songs: Song[],
    public sets: Setlist[] = [],
    fresh = true,
  ) {
    this.seen = this.items();
    this.ledger = fresh ? stamp({}, this.seen, new Set(), 0) : stamp({}, this.seen, new Set(), 1);
  }
  items() {
    return itemsOf(this.songs, this.sets);
  }
  /** A change made here, at `at`. */
  change(at: number, f: (s: Side) => void) {
    f(this);
    const now = this.items();
    const removed = new Set(Object.keys(this.seen).filter((k) => !(k in now)));
    this.ledger = stamp(forget(this.ledger, vanished(this.ledger, now)), now, removed, at);
    this.seen = now;
  }
  take(now: Record<string, unknown>, ledger: Ledger) {
    const lib = libraryFrom(now, this);
    this.songs = lib.songs;
    this.sets = lib.sets;
    this.ledger = ledger;
    this.seen = this.items();
  }
}

/** One sync of a tablet with the Mac, at `at`. */
function sync(mac: Side, tab: Side, at: number, first = false) {
  const sent = payload(tab.ledger, tab.items());
  const host = hostMerge(mac.items(), mac.ledger, sent.items, at, first);
  mac.take(host.now, host.ledger);
  const back = clientMerge(tab.items(), tab.ledger, sent, host.merged, at, at);
  tab.take(back.now, back.ledger);
}

const titles = (s: Side) => s.songs.map((x) => x.title).sort();

describe("sync", () => {
  it("brings a new tablet the Mac's songs and sets, without doubling the samples", () => {
    const mac = new Side([song("m1", "Amazing Grace", { source: "Sample" }), song("m2", "Be Thou My Vision")], [setOf("x", ["m2"])]);
    const tab = new Side([song("t1", "Amazing Grace", { source: "Sample" })]);
    sync(mac, tab, 1000, true);
    expect(titles(mac)).toEqual(["Amazing Grace", "Be Thou My Vision"]);
    expect(titles(tab)).toEqual(["Amazing Grace", "Be Thou My Vision"]);
    expect(tab.songs.map((s) => s.id).sort()).toEqual(["m1", "m2"]);
    expect(tab.sets).toEqual([setOf("x", ["m2"])]);
  });

  it("drops sample copies only on a tablet's first sync", () => {
    // What went wrong in testing: a tablet that had synced before met a Mac with other samples of the
    // same titles, and the Mac took the tablet's for copies, deleting them everywhere.
    const mac = new Side([song("m1", "Amazing Grace", { source: "Sample" })]);
    const tab = new Side([song("t1", "Amazing Grace", { source: "Sample" }), song("x")]);
    sync(mac, tab, 1000);
    expect(tab.songs.map((s) => s.id).sort()).toEqual(["m1", "t1", "x"]);
    expect(mac.songs.map((s) => s.id).sort()).toEqual(["m1", "t1", "x"]);
  });

  it("keeps the newer edit of a song, and spreads a removal", () => {
    const mac = new Side([song("a"), song("b")]);
    const tab = new Side([]);
    sync(mac, tab, 1000);
    tab.change(2000, (s) => (s.songs = s.songs.map((x) => (x.id === "a" ? { ...x, bpm: 72 } : x))));
    mac.change(3000, (s) => (s.songs = s.songs.filter((x) => x.id !== "b")));
    sync(mac, tab, 4000);
    expect(mac.songs.map((s) => [s.id, s.bpm])).toEqual([["a", 72]]);
    expect(tab.songs.map((s) => [s.id, s.bpm])).toEqual([["a", 72]]);
    // Both edited: the later wins.
    mac.change(5000, (s) => (s.songs = [{ ...s.songs[0], bpm: 80 }]));
    tab.change(6000, (s) => (s.songs = [{ ...s.songs[0], bpm: 90 }]));
    sync(mac, tab, 7000);
    expect(mac.songs[0].bpm).toBe(90);
    expect(tab.songs[0].bpm).toBe(90);
  });

  it("refuses a sync that would remove many songs, and sends them back", () => {
    const many = Array.from({ length: SYNC_LIMIT + 5 }, (_, i) => song(`s${i}`));
    const mac = new Side(many);
    const tab = new Side([]);
    sync(mac, tab, 1000);
    tab.change(2000, (s) => (s.songs = s.songs.slice(0, 2)));
    sync(mac, tab, 3000);
    expect(mac.songs).toHaveLength(many.length);
    expect(tab.songs).toHaveLength(many.length);
  });

  it("doesn't take a library lost here for every song removed", () => {
    const many = Array.from({ length: SYNC_LIMIT + 5 }, (_, i) => song(`s${i}`));
    const mac = new Side(many);
    const tab = new Side([]);
    sync(mac, tab, 1000);
    tab.change(2000, (s) => (s.songs = []));
    expect(Object.values(tab.ledger).some((e) => e.del)).toBe(false);
    sync(mac, tab, 3000);
    expect(tab.songs).toHaveLength(many.length);
  });

  it("keeps a change made on the tablet while its sync was under way", () => {
    const mac = new Side([song("a")]);
    const tab = new Side([]);
    sync(mac, tab, 1000);
    const sent = payload(tab.ledger, tab.items());
    const host = hostMerge(mac.items(), mac.ledger, sent.items, 2000);
    mac.take(host.now, host.ledger);
    tab.change(2500, (s) => (s.songs = [{ ...s.songs[0], title: "Changed meanwhile" }]));
    const back = clientMerge(tab.items(), tab.ledger, sent, host.merged, 2000, 3000);
    tab.take(back.now, back.ledger);
    expect(back.late).toBe(true);
    expect(tab.songs[0].title).toBe("Changed meanwhile");
  });

  it("drops what isn't a song or a set", () => {
    const good = song("a");
    const r = checkPayload({
      v: 1,
      items: {
        "song|a": { t: 1, v: good },
        "song|b": { t: 1, v: { ...song("b"), sections: "nope" } },
        "song|c": { t: 1, v: song("other") },
        "set|x": { t: 1, v: setOf("x", ["a"]) },
        "other|y": { t: 1, v: 1 },
        "song|d": { t: 1, del: true },
      },
    });
    expect(Object.keys(r!.payload.items).sort()).toEqual(["set|x", "song|a", "song|d"]);
    expect(r!.dropped.sort()).toEqual(["other|y", "song|b", "song|c"]);
    expect(checkPayload({ v: 2, items: {} })).toBeNull();
  });

  it("keeps the library's order, and leaves a set's missing songs out", () => {
    const was = { songs: [song("b"), song("a")], sets: [setOf("x", ["a"])] };
    const now = itemsOf([song("a"), song("b"), song("c", "c", { added: "2026-12-02T00:00:00.000Z" })], [setOf("x", ["a", "gone"])]);
    const lib = libraryFrom(now, was);
    expect(lib.songs.map((s) => s.id)).toEqual(["b", "a", "c"]);
    expect(lib.sets[0].songs).toEqual(["a"]);
  });
});
