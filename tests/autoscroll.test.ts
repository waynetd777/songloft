// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { lineStops, stopAt } from "../src/autoscroll";
import type { Moment } from "../src/timeline";

const m = (order: number, line: number, start: number, beats: number): Moment => ({ order, line, chord: null, start, beats });

describe("autoscroll", () => {
  const stops = lineStops([m(0, 0, 0, 4), m(0, 0, 4, 4), m(0, 1, 8, 8), m(1, 0, 16, 4)]);
  it("joins a line's chords into one stop", () => {
    expect(stops).toEqual([
      { order: 0, line: 0, start: 0, end: 8 },
      { order: 0, line: 1, start: 8, end: 16 },
      { order: 1, line: 0, start: 16, end: 20 },
    ]);
  });
  it("finds how far through a line a beat is, and nothing after the end", () => {
    expect(stopAt(stops, 4)).toEqual({ i: 0, frac: 0.5 });
    expect(stopAt(stops, 12)).toEqual({ i: 1, frac: 0.5 });
    expect(stopAt(stops, 20)).toBeNull();
  });
});
