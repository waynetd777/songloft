// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Where the song is while it plays. Each chord lasts a bar unless it's been given another length, and a
// line of words with no chords lasts two bars, so the sheet can follow the beat.
import type { Song } from "./song";

export type Moment = { order: number; line: number; chord: string | null; start: number; beats: number };

const BARS_PER_PLAIN_LINE = 2;

/** Every chord (or chordless line) in playing order, with the beat it starts on. */
export function timeline(song: Song): Moment[] {
  const byId = new Map(song.sections.map((s) => [s.id, s]));
  const out: Moment[] = [];
  let at = 0;
  song.order.forEach((id, order) => {
    const s = byId.get(id);
    if (!s) return;
    s.lines.forEach((l, line) => {
      const chords = [...l.chords].sort((a, b) => a.at - b.at);
      if (!chords.length) {
        if (!l.text.trim()) return;
        const beats = song.beats * BARS_PER_PLAIN_LINE;
        out.push({ order, line, chord: null, start: at, beats });
        at += beats;
        return;
      }
      for (const c of chords) {
        const beats = c.beats ?? song.beats;
        out.push({ order, line, chord: c.id, start: at, beats });
        at += beats;
      }
    });
  });
  return out;
}

/** The beat the song starts on when Play is pressed with section `order` chosen. */
export function startOf(moments: Moment[], order: number): number {
  return moments.find((m) => m.order >= order)?.start ?? 0;
}

/** The moment playing at `beat`, or null once the song is over. */
export function momentAt(moments: Moment[], beat: number): Moment | null {
  let lo = 0;
  let hi = moments.length - 1;
  let found: Moment | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (moments[mid].start <= beat) {
      found = moments[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found && beat >= found.start + found.beats) return null;
  return found;
}
