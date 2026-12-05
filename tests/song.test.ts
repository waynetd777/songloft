// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import {
  addSection,
  deleteLine,
  deleteSection,
  duplicateLine,
  duplicateSection,
  moveLine,
  nextLabel,
  retext,
  type Line,
  type Song,
} from "../src/song";

const line: Line = {
  text: "Amazing grace, how sweet the sound",
  chords: [
    { id: "a", at: 0, chord: "G" },
    { id: "b", at: 8, chord: "G7" },
    { id: "c", at: 19, chord: "C" },
  ],
};
const at = (l: Line) => l.chords.map((c) => c.at);

describe("retext", () => {
  it("keeps chords over their syllables when words change before them", () => {
    const l = retext(line, "Amazing, amazing grace, how sweet the sound");
    expect(l.text.slice(at(l)[1], at(l)[1] + 5)).toBe("grace");
    expect(l.text.slice(at(l)[2], at(l)[2] + 5)).toBe("sweet");
    expect(at(l)[0]).toBe(0);
  });
  it("leaves chords before a change where they are", () => {
    expect(at(retext(line, "Amazing grace, how sweet the sounds"))).toEqual([0, 8, 19]);
  });
  it("puts a chord on changed words where the change starts", () => {
    const l = retext(line, "Amazing love, how sweet the sound");
    expect(at(l)).toEqual([0, 8, 18]);
  });
  it("never puts two chords on one letter", () => {
    const l = retext(line, "A");
    expect(new Set(at(l)).size).toBe(3);
  });
});

const song: Song = {
  id: "s",
  title: "T",
  artist: "",
  key: "G",
  transpose: 0,
  bpm: null,
  beats: 4,
  added: "",
  sections: [
    { id: "v1", kind: "verse", label: "Verse 1", lines: [line] },
    { id: "v2", kind: "verse", label: "Verse 2", lines: [] },
    { id: "c", kind: "chorus", label: "Chorus", lines: [] },
  ],
  order: ["v1", "c", "v2", "c"],
};

describe("sections", () => {
  it("names a copy with the next free number", () => {
    expect(nextLabel(song, "Verse 1")).toBe("Verse 3");
    expect(nextLabel(song, "Chorus")).toBe("Chorus 2");
  });
  it("copies a section after the stop, with its own chords", () => {
    const d = duplicateSection(song, "v1", 0);
    const copy = d.sections[1];
    expect(copy.label).toBe("Verse 3");
    expect(d.order).toEqual(["v1", copy.id, "c", "v2", "c"]);
    expect(copy.lines[0].text).toBe(line.text);
    expect(copy.lines[0].chords[0].id).not.toBe(line.chords[0].id);
  });
  it("deletes a section and every time it's played", () => {
    const d = deleteSection(song, "c");
    expect(d.sections.map((s) => s.id)).toEqual(["v1", "v2"]);
    expect(d.order).toEqual(["v1", "v2"]);
  });
});

describe("addSection", () => {
  it("adds an empty section, coloured by its name, where asked", () => {
    const end = addSection(song, "Bridge 2", null);
    const b = end.sections[end.sections.length - 1];
    expect(b).toMatchObject({ label: "Bridge 2", kind: "bridge", lines: [] });
    expect(end.order.at(-1)).toBe(b.id);
    const mid = addSection(song, "Tag", 0);
    expect(mid.order[1]).toBe(mid.sections.at(-1)!.id);
  });
});

describe("duplicateLine", () => {
  it("puts a copy of the line, chords and all, just after it", () => {
    const song = {
      sections: [{ id: "v1", kind: "verse", label: "Verse 1", lines: [line, { text: "next", chords: [] }] }],
    } as unknown as Song;
    const d = duplicateLine(song, "v1", 0);
    const lines = d.sections[0].lines;
    expect(lines.map((l) => l.text)).toEqual([line.text, line.text, "next"]);
    expect(lines[1].chords.map((c) => c.chord)).toEqual(line.chords.map((c) => c.chord));
    expect(lines[1].chords[0].id).not.toBe(line.chords[0].id);
  });
});

describe("moveLine", () => {
  const song = {
    sections: [{ id: "v1", kind: "verse", label: "Verse 1", lines: ["a", "b", "c"].map((text) => ({ text, chords: [] })) }],
  } as unknown as Song;
  const texts = (s: Song) => s.sections[0].lines.map((l) => l.text);
  it("moves a line down or up within its section", () => {
    expect(texts(moveLine(song, "v1", 0, 2))).toEqual(["b", "c", "a"]);
    expect(texts(moveLine(song, "v1", 2, 0))).toEqual(["c", "a", "b"]);
  });
  it("leaves the song as it was for a move to nowhere", () => {
    expect(texts(moveLine(song, "v1", 1, 1))).toEqual(["a", "b", "c"]);
    expect(texts(moveLine(song, "v1", 1, 5))).toEqual(["a", "b", "c"]);
  });
});

describe("deleteLine", () => {
  it("takes the line out, chords and all, and leaves the others", () => {
    const song = {
      sections: [{ id: "v1", kind: "verse", label: "Verse 1", lines: [line, { text: "next", chords: [] }] }],
    } as unknown as Song;
    expect(deleteLine(song, "v1", 0).sections[0].lines.map((l) => l.text)).toEqual(["next"]);
  });
});
