// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { addDays, dayName, dayNear, groupSets, move, newSet, nextWeeks, setTitle } from "../src/sets";

const today = "2026-12-04";

describe("sets", () => {
  it("names a set by its date when it has no name", () => {
    expect(setTitle(newSet("2026-12-06"), today)).toBe("Sunday 6 December");
    expect(setTitle(newSet("2026-12-06", [], "Carols"), today)).toBe("Carols");
    expect(dayName("2027-01-03", today)).toBe("Sunday 3 January 2027");
  });
  it("says today, tomorrow and yesterday", () => {
    expect(dayNear(today, today)).toBe("Today");
    expect(dayNear("2026-12-05", today)).toBe("Tomorrow");
    expect(dayNear("2026-12-03", today)).toBe("Yesterday");
    expect(dayNear("2026-12-10", today)).toBe("");
  });
  it("adds days across a month's end", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });
  it("puts coming sets soonest first and past ones latest first", () => {
    const a = newSet("2026-12-13");
    const b = newSet(today);
    const c = newSet("2026-11-29");
    const d = newSet("2026-11-22");
    const g = groupSets([a, c, b, d], today);
    expect(g.coming).toEqual([b, a]);
    expect(g.past).toEqual([c, d]);
  });
  it("copies a set for a week later", () => {
    const s = newSet("2026-12-06", ["x", "y"], "Morning");
    const n = nextWeeks(s);
    expect(n).toMatchObject({ date: "2026-12-13", songs: ["x", "y"], name: "Morning" });
    expect(n.id).not.toBe(s.id);
    expect(n.songs).not.toBe(s.songs);
  });
  it("moves an item", () => {
    expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });
});
