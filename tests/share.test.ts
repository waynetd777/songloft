// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { transposeChord, transposeKey } from "../src/chords";
import { parseChordPro } from "../src/parse";
import { SAMPLES } from "../src/samples";
import { fromDraft } from "../src/store";
import { fileName, inline, makeBackup, overWords, readBackup, songAsChordPro, songAsText } from "../src/share";

const grace = () => fromDraft(parseChordPro(SAMPLES[0]));
const chordsOf = (s: ReturnType<typeof grace>) =>
  s.order.flatMap((id) => s.sections.find((x) => x.id === id)!.lines.flatMap((l) => l.chords.map((c) => c.chord)));

describe("sharing a song", () => {
  it("writes ChordPro that reads back the same, every section as played", () => {
    const song = grace();
    const back = parseChordPro(songAsChordPro(song));
    expect([back.title, back.artist, back.key, back.bpm, back.beats]).toEqual([song.title, song.artist, song.key, song.bpm, song.beats]);
    expect(back.order.length).toBe(song.order.length);
    expect(chordsOf(fromDraft(back))).toEqual(chordsOf(song));
  });
  it("shares the key it's played in, and the note", () => {
    const song = { ...grace(), transpose: 2, note: "Capo 2\nAll join on V2" };
    const text = songAsChordPro(song);
    expect(text).toContain(`{key: ${transposeKey(song.key, 2)}}`);
    expect(text).toContain("{comment: Capo 2}");
    expect(chordsOf(fromDraft(parseChordPro(text)))[0]).toBe(transposeChord(chordsOf(song)[0], 2, song.key));
    expect(songAsText(song)).toContain(`Key: ${transposeKey(song.key, 2)}`);
    expect(songAsText(song)).toContain("Note: All join on V2");
  });
  it("puts chords over their letters, and inline in their place", () => {
    const line = {
      text: "Amazing grace",
      chords: [
        { id: "a", at: 0, chord: "G" },
        { id: "b", at: 1, chord: "G7" },
        { id: "c", at: 16, chord: "C" },
      ],
    };
    expect(overWords(line)).toEqual(["G G7            C", "Amazing grace"]);
    expect(inline(line)).toBe("[G]A[G7]mazing grace   [C]");
    expect(overWords({ text: "", chords: [{ id: "a", at: 0, chord: "D" }] })).toEqual(["D"]);
  });
  it("names files as the Mac allows", () => {
    expect(fileName("Lord / I: Lift? <Your> Name")).toBe("Lord - I- Lift- -Your- Name");
  });
});

describe("backing up the library", () => {
  it("reads back what it wrote", () => {
    const song = grace();
    const set = { id: "set1", name: "Sunday", date: "2026-12-06", songs: [song.id, "gone"] };
    const b = readBackup(JSON.stringify(makeBackup([song], [set], "set1")));
    expect(b.songs).toEqual([song]);
    expect(b.sets[0].songs).toEqual([song.id]);
    expect(b.current).toBe("set1");
  });
  it("refuses what isn't one", () => {
    expect(() => readBackup("not json")).toThrow(/can't be read/);
    expect(() => readBackup(JSON.stringify({ songs: [] }))).toThrow(/isn't a Songloft backup/);
    expect(() => readBackup(JSON.stringify({ songloft: 1, songs: [{ title: "x" }], sets: [] }))).toThrow(/damaged/);
  });
});
