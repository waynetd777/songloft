// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Gliding the sheet smoothly at the song's pace while it plays, when Scroll lights nothing (None). The pace
// comes from the timeline Play uses (the tempo and each chord's length), and it's held to the beat Play
// is on, so a line reaches the reading point as it's played. Between lines the sheet glides, not jumps.
import { useEffect, useRef } from "react";
import type { Song } from "./song";
import { startOf, timeline, type Moment } from "./timeline";

/** Each line in playing order, with the beat it starts on and the beat the next one starts on. */
export type Stop = { order: number; line: number; start: number; end: number };

export function lineStops(moments: Moment[]): Stop[] {
  const out: Stop[] = [];
  for (const m of moments) {
    const last = out[out.length - 1];
    if (last && last.order === m.order && last.line === m.line) last.end = m.start + m.beats;
    else out.push({ order: m.order, line: m.line, start: m.start, end: m.start + m.beats });
  }
  return out;
}

/** Which line `beat` is in, and how far through it (0 to 1); null after the end. */
export function stopAt(stops: Stop[], beat: number): { i: number; frac: number } | null {
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    if (beat < s.end) return { i, frac: Math.max(0, Math.min(1, (beat - s.start) / (s.end - s.start || 1))) };
  }
  return null;
}

export type Scroll = { running: boolean; speed: number };

/** The reading point: the line being read sits a quarter of the way down the sheet. */
const READ_AT = 0.25;
/** A wheel or a touch on the sheet: the scroller lets the reader move it, then carries on from there. */
const HANDS_OFF_MS = 300;

export function useAutoscroll(
  box: React.RefObject<HTMLDivElement | null>,
  song: Song,
  current: number,
  scroll: Scroll | null,
  onCurrent: (i: number) => void,
  onEnd: () => void,
  /** The moment Play is on: the glide is kept inside it, so it never drifts from the beat. */
  sync: Moment | null,
) {
  const on = scroll !== null;
  const state = useRef({ beat: 0, offset: 0, order: -1, handsOff: 0, adjusting: false });
  const live = useRef({ scroll, song, current, onCurrent, onEnd, sync });
  live.current = { scroll, song, current, onCurrent, onEnd, sync };

  // A section chosen while scrolling (the arrows, or a station) is where the scroll goes on from.
  useEffect(() => {
    if (!on || current === state.current.order) return;
    state.current.beat = startOf(timeline(live.current.song), current);
    state.current.offset = 0;
    state.current.order = current;
  }, [on, current]);

  useEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    const moments = timeline(live.current.song);
    const stops = lineStops(moments);
    const st = state.current;
    st.beat = startOf(moments, live.current.current);
    st.offset = 0;
    st.order = live.current.current;

    const hands = () => {
      st.handsOff = performance.now() + HANDS_OFF_MS;
      st.adjusting = true;
    };
    el.addEventListener("wheel", hands, { passive: true });
    el.addEventListener("touchmove", hands, { passive: true });

    const topOf = (s: Stop) => {
      const line = el.querySelector(`[data-occ="${s.order}"][data-line="${s.line}"]`) as HTMLElement | null;
      if (!line) return null;
      return line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    };

    let last = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const { scroll: sc, song: s } = live.current;
      if (sc?.running && s.bpm) st.beat += ((t - last) / 1000) * (s.bpm / 60) * sc.speed;
      last = t;
      const m = live.current.sync;
      if (m) st.beat = Math.min(Math.max(st.beat, m.start), m.start + m.beats);
      const at = stopAt(stops, st.beat);
      if (!at) {
        live.current.onEnd();
        return;
      }
      const here = stops[at.i];
      if (here.order !== st.order) {
        st.order = here.order;
        live.current.onCurrent(here.order);
      }
      const a = topOf(here);
      const b = stops[at.i + 1] ? topOf(stops[at.i + 1]) : null;
      if (a !== null) {
        const y = a + ((b ?? a) - a) * at.frac - el.clientHeight * READ_AT;
        if (t < st.handsOff) {
          // the reader is moving the sheet: leave it to them
        } else if (st.adjusting) {
          st.offset = el.scrollTop - y;
          st.adjusting = false;
        } else if (Math.abs(el.scrollTop - (y + st.offset)) > 0.5) {
          el.scrollTop = y + st.offset;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("wheel", hands);
      el.removeEventListener("touchmove", hands);
    };
  }, [on, box]);
}
