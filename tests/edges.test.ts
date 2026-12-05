// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Edge cases found in review: each was wrong once.
import { describe, expect, it } from "vitest";
import { cleanUp, cueOf } from "../src/cleanup";
import { pageText, parseChordPro, parseChordSheet } from "../src/parse";
import { kindOf, type Song } from "../src/song";
import { clientMerge } from "../src/sync";

describe("section kinds", () => {
  it("takes outro and tag as whole words only", () => {
    expect(kindOf("Verse 2 (extended)")).toBe("verse");
    expect(kindOf("Vintage")).toBe("other");
    expect(kindOf("Ending")).toBe("outro");
    expect(kindOf("Tag 2")).toBe("tag");
  });
});

describe("parsing", () => {
  it("doesn't take {sorttitle} for the start of a section", () => {
    const d = parseChordPro("{title: Amazing Grace}\n{sorttitle: Grace, Amazing}\n{sov}\nA[G]mazing grace\n{eov}\n");
    expect(d.sections.map((s) => s.label)).toEqual(["Verse"]);
  });

  it("keeps two instrumentals with different chords apart", () => {
    const d = parseChordSheet("G  C  G  D\n\nAmazing grace how sweet the sound\n\nEm  C  D  D\n");
    const chords = d.sections
      .filter((s) => s.lines.every((l) => !l.text.trim()))
      .map((s) => s.lines[0].chords.map((c) => c.chord).join(" "));
    expect(chords).toEqual(["G C G D", "Em C D D"]);
  });

  it("leaves an entity that names no character as written", () => {
    expect(pageText("<pre>a &#99999999; b &#65;</pre>", "text/html")).toContain("&#99999999; b A");
  });
});

describe("tidying", () => {
  it("keeps a barred line of long chord names", () => {
    const song: Song = {
      id: "s",
      title: "T",
      artist: "",
      key: "G",
      transpose: 0,
      bpm: null,
      beats: 4,
      sections: [{ id: "a", kind: "intro", label: "Intro", lines: [{ text: "| Gsus4 | Cmaj7 |", chords: [] }] }],
      order: ["a"],
      added: "2026-01-01",
    };
    const lines = cleanUp(song).song.sections[0].lines;
    expect(lines).toHaveLength(1);
    expect(lines[0].chords.map((c) => c.chord)).toEqual(["Gsus4", "Cmaj7"]);
  });

  it("reads a cue quickly however many spaces it holds", () => {
    const started = Date.now();
    expect(cueOf(`chorus${" ".repeat(400)}!`)).toBeNull();
    expect(Date.now() - started).toBeLessThan(200);
  });
});

describe("sync", () => {
  it("gives the Mac's value to the tablet when both carry the same time", () => {
    const mine = { id: "a", name: "Tablet's", date: "2026-01-01", songs: [] };
    const macs = { ...mine, name: "Mac's" };
    const sent = { v: 1 as const, items: { "set|a": { t: 0, v: mine } } };
    const reply = { v: 1 as const, items: { "set|a": { t: 0, v: macs } } };
    const out = clientMerge({ "set|a": mine }, { "set|a": { t: 0, h: "x" } }, sent, reply, 1000, 1000);
    expect(out.now["set|a"]).toEqual(macs);
  });
});
