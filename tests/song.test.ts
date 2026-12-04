import { describe, expect, it } from "vitest";
import { retext, type Line } from "../src/song";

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
