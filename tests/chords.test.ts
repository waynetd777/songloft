// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { estimateKey, guessKey, interval, isChord, parseChord, transposeChord, transposeKey } from "../src/chords";

describe("chords", () => {
  it("reads chord names", () => {
    expect(parseChord("F#m7/C#")).toEqual({ root: 6, quality: "m7", bass: 1 });
    expect(isChord("Gsus4")).toBe(true);
    expect(isChord("Cadd9")).toBe(true);
    expect(isChord("Bbmaj7")).toBe(true);
    expect(isChord("Amazing")).toBe(false);
    expect(isChord("Chorus")).toBe(false);
  });
  it("transposes and spells for the new key", () => {
    expect(transposeChord("C", 2, "C")).toBe("D");
    expect(transposeChord("F", 2, "C")).toBe("G");
    expect(transposeChord("Am", 2, "C")).toBe("Bm");
    expect(transposeChord("G/B", 3, "G")).toBe("B♭/D");
    expect(transposeChord("E", 1, "E")).toBe("F");
    expect(transposeChord("C#m", 0, "E")).toBe("C♯m");
    expect(transposeChord("D", -2, "D")).toBe("C");
  });
  it("spells borrowed chords as flats in a sharp key, and a bass note from its chord", () => {
    // a song in B played in C: its A is B♭, not A♯
    expect(transposeChord("A", 1, "B")).toBe("B♭");
    expect(transposeChord("D#", 0, "C")).toBe("E♭");
    expect(transposeChord("G#", 0, "C")).toBe("A♭");
    expect(transposeChord("A#", 0, "G")).toBe("B♭");
    expect(transposeChord("Gb", 0, "C")).toBe("F♯");
    expect(transposeChord("Abdim", 0, "Am")).toBe("G♯dim");
    expect(transposeChord("A#", 0, "Am")).toBe("B♭");
    expect(transposeChord("E/Ab", 0, "C")).toBe("E/G♯");
    expect(transposeChord("C/A#", 0, "D")).toBe("C/B♭");
    expect(transposeChord("D/Gb", 0, "G")).toBe("D/F♯");
    expect(transposeChord("C#/F", 0, "B")).toBe("C♯/F");
    expect(transposeChord("F#/A#", 0, "B")).toBe("F♯/A♯");
    expect(transposeChord("Eb/G", 0, "Bb")).toBe("E♭/G");
  });
  it("names keys and intervals", () => {
    expect(transposeKey("C", 3)).toBe("E♭");
    expect(transposeKey("Am", 1)).toBe("B♭m");
    expect(interval("C", "D")).toBe(2);
    expect(interval("C", "A")).toBe(-3);
    expect(guessKey(["Em", "C", "G"])).toBe("Em");
  });
});

describe("key estimate", () => {
  it("finds the key from the chords", () => {
    expect(estimateKey(["F", "Bb/F", "F", "C7", "F", "F7", "Bb", "F", "Dm", "C7", "F", "Bb/C"], "D")).toBe("F");
    expect(estimateKey(["G", "D", "Em", "C", "G"])).toBe("G");
    expect(estimateKey(["Am", "F", "C", "G", "Am"])).toBe("Am");
    expect(estimateKey(["C", "F", "G", "C"], "C")).toBe("C");
    expect(estimateKey(["C", "F", "G", "C"], "Am")).toBe("C");
  });
});
