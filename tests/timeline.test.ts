// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { parseChordPro } from "../src/parse";
import { SAMPLES } from "../src/samples";
import { chordLengths } from "../src/song";
import { fromDraft } from "../src/store";
import { momentAt, startOf, timeline } from "../src/timeline";

describe("timeline", () => {
  const song = fromDraft(parseChordPro(SAMPLES[1])); // Amazing Grace, 3/4
  const t = timeline(song);
  it("gives each chord a bar", () => {
    expect(t[0]).toMatchObject({ order: 0, line: 0, start: 0, beats: 3 });
    expect(t[1].start).toBe(3);
  });
  it("gives a chord its own length when it has one", () => {
    const first = song.sections[0].lines[0].chords.sort((a, b) => a.at - b.at)[0];
    const s2 = {
      ...song,
      sections: song.sections.map((x, i) =>
        i
          ? x
          : {
              ...x,
              lines: x.lines.map((l, j) => (j ? l : { ...l, chords: l.chords.map((c) => (c.id === first.id ? { ...c, beats: 6 } : c)) })),
            },
      ),
    };
    const t2 = timeline(s2);
    expect(t2[0].beats).toBe(6);
    expect(t2[1].start).toBe(6);
  });
  it("finds the chord at a beat, and nothing after the end", () => {
    expect(momentAt(t, 4)).toBe(t[1]);
    const last = t[t.length - 1];
    expect(momentAt(t, last.start + last.beats)).toBeNull();
  });
  it("starts from a chosen section", () => {
    expect(startOf(t, 1)).toBe(t.find((m) => m.order === 1)!.start);
  });
});

describe("chord lengths", () => {
  it("offers beats up to a bar, and two bars", () => {
    expect(chordLengths(4)).toEqual([1, 2, 3, 4, 8]);
    expect(chordLengths(3)).toEqual([1, 2, 3, 6]);
    expect(chordLengths(6)).toEqual([2, 3, 6, 12]);
  });
});
