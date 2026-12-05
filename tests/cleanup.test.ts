// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, test } from "vitest";
import { cleanUp, tidyNote } from "../src/cleanup";
import { kindOf, type Section, type Song } from "../src/song";

const sec = (id: string, label: string, ...lines: string[]): Section => ({
  id,
  kind: kindOf(label),
  label,
  lines: lines.map((text) => ({ text, chords: [] })),
});

const song = (sections: Section[], extra: Partial<Song> = {}): Song => ({
  id: "s",
  title: "Amazing Grace",
  artist: "John Newton",
  key: "G",
  transpose: 0,
  bpm: null,
  beats: 4,
  sections,
  order: sections.map((s) => s.id),
  added: "2026-12-05",
  ...extra,
});

const labels = (s: Song) => s.order.map((id) => s.sections.find((x) => x.id === id)!.label);

describe("cues in the words", () => {
  test("a (Chorus) line is the chorus played again", () => {
    const s = song([
      sec("v1", "Verse 1", "Amazing grace, how sweet the sound"),
      sec("c", "Chorus", "Praise God from whom all blessings flow"),
      sec("v2", "Verse 2", "'Twas grace that taught my heart to fear", "(Chorus)"),
    ]);
    expect(labels(cleanUp(s).song)).toEqual(["Verse 1", "Chorus", "Verse 2", "Chorus"]);
  });

  test("a heading with a repeat opening a section is its name, played that often", () => {
    const s = song([sec("a", "Chorus", "Verse 1 (2x):", "Amazing grace, how sweet the sound")]);
    const out = cleanUp(s).song;
    expect(labels(out)).toEqual(["Verse 1", "Verse 1"]);
    expect(out.sections[0].lines.map((l) => l.text)).toEqual(["Amazing grace, how sweet the sound"]);
  });

  test("a heading left in the words is the section's name", () => {
    const s = song([sec("a", "Verse 3", "Ending Part:", "When we've been there ten thousand years")]);
    expect(labels(cleanUp(s).song)).toEqual(["Ending Part"]);
  });

  test("a section a blank line split in two is one again", () => {
    const s = song([sec("a", "Verse 1", "Amazing grace"), sec("b", "Verse 1", "I once was lost"), sec("c", "Verse 2", "'Twas grace")]);
    const out = cleanUp(s).song;
    expect(labels(out)).toEqual(["Verse 1", "Verse 2"]);
    expect(out.sections[0].lines.map((l) => l.text)).toEqual(["Amazing grace", "", "I once was lost"]);
  });
});

describe("lines that aren't the song", () => {
  test("copyright, site and END lines come out, and a section left empty goes", () => {
    const s = song([
      sec("a", "Verse 1", "Amazing grace", "© 1779 Someone"),
      sec("b", "Verse 2", "END"),
      sec("c", "Verse 3", "Ultimate-Guitar.Com 2005"),
    ]);
    const out = cleanUp(s).song;
    expect(labels(out)).toEqual(["Verse 1"]);
    expect(out.sections[0].lines.map((l) => l.text)).toEqual(["Amazing grace"]);
  });

  test("a capo line moves to the note", () => {
    const out = cleanUp(song([sec("a", "Verse 1", "Capo II", "Amazing grace")])).song;
    expect(out.note).toBe("Capo II");
    expect(out.sections[0].lines.map((l) => l.text)).toEqual(["Amazing grace"]);
  });
});

describe("the note", () => {
  test("a tempo sets the tempo and comes out; the last one counts", () => {
    const out = tidyNote(song([], { note: "Tempo 126\nAll join for the whole song\nTempo 120" })).song;
    expect(out.bpm).toBe(120);
    expect(out.note).toBe("All join for the whole song");
  });

  test("a time with the tempo sets the beats", () => {
    const out = tidyNote(song([], { note: "90 bpm 3/4" })).song;
    expect([out.bpm, out.beats, out.note]).toEqual([90, 3, undefined]);
  });

  test("only the last transpose line stays, and repeated lines are kept once", () => {
    const out = tidyNote(song([], { note: "Transpose -4\nSolo on verse 1\nTranspose -3 (A)\nsolo on  verse 1" })).song;
    expect(out.note).toBe("Solo on verse 1\nTranspose -3 (A)");
  });

  test("a note left empty goes", () => {
    const out = tidyNote(song([], { note: "Turn on scroll!\nTempo 80bpm" })).song;
    expect(out).not.toHaveProperty("note");
    expect(out.bpm).toBe(80);
  });

  test("a tidy note is left alone", () => {
    const s = song([], { note: "All join" });
    expect(tidyNote(s).song).toBe(s);
  });
});

test("a cue section played twice is replaced both times, and a second clean changes nothing", () => {
  const s = song([
    sec("v", "Verse 1", "Amazing grace"),
    sec("c", "Chorus", "Praise God from whom all blessings flow"),
    sec("r", "Chorus", "(Chorus)"),
  ]);
  s.order = ["v", "c", "v", "r", "v", "r"];
  const once = cleanUp(s).song;
  expect(labels(once)).toEqual(["Verse 1", "Chorus", "Verse 1", "Chorus", "Verse 1", "Chorus"]);
  expect(once.sections.map((x) => x.id)).toEqual(["v", "c"]);
  expect(cleanUp(once).changes).toEqual([]);
});

describe("sheets imported badly", () => {
  const words = (s: Song) => s.sections.flatMap((x) => x.lines.map((l) => l.text));

  test("a chord line kept as words goes over the line under it", () => {
    const { song: s } = cleanUp(song([sec("a", "Verse 1", "G          C        G", "Amazing grace how sweet the sound")]));
    expect(s.sections[0].lines).toHaveLength(1);
    expect(s.sections[0].lines[0].chords.map((c) => [c.at, c.chord])).toEqual([
      [0, "G"],
      [11, "C"],
      [20, "G"],
    ]);
  });

  test("a heading on a section's first line names it, written out", () => {
    const { song: s } = cleanUp(
      song([sec("a", "Verse 1", "Amazing grace how sweet the sound"), sec("b", "Verse 2", "PC:", "That saved a wretch like me")]),
    );
    expect(labels(s)).toEqual(["Verse 1", "Pre-chorus"]);
    expect(words(s)).toEqual(["Amazing grace how sweet the sound", "That saved a wretch like me"]);
  });

  test("leftover sheet lines go: a key, who wrote the chords", () => {
    const { song: s } = cleanUp(song([sec("a", "Verse 1", "Key G", "Chords by someone", "Amazing grace how sweet the sound")]));
    expect(words(s)).toEqual(["Amazing grace how sweet the sound"]);
  });

  test("a run of one-line verses becomes verses of four lines", () => {
    const lines = [
      "Amazing grace how sweet the sound",
      "That saved a wretch like me",
      "I once was lost but now am found",
      "Was blind but now I see",
    ];
    const { song: s } = cleanUp(song(lines.map((l, i) => sec(`v${i}`, `Verse ${i + 1}`, l))));
    expect(labels(s)).toEqual(["Verse 1"]);
    expect(words(s)).toEqual(lines);
  });

  test("AM is Am when the sheet writes no minor chord with a small m", () => {
    const v = sec("a", "Verse 1", "Amazing grace how sweet the sound");
    v.lines[0].chords = [
      { id: "c1", at: 0, chord: "AM" },
      { id: "c2", at: 8, chord: "G" },
    ];
    const { song: s } = cleanUp(song([v]));
    expect(s.sections[0].lines[0].chords.map((c) => c.chord)).toEqual(["Am", "G"]);
  });
});
