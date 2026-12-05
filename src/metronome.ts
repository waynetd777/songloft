// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The metronome: how many beats have gone since Play (−1 before the first), redrawn every frame, with an
// optional click. The song screen counts the first bars as a count-in.
import { useEffect, useRef, useState } from "react";

export function useMetronome(bpm: number | null, beats: number, playing: boolean, click: boolean) {
  const [count, setCount] = useState(-1);
  const audio = useRef<AudioContext | null>(null);
  // The click can be turned on and off while playing without restarting the count.
  const clickOn = useRef(click);
  clickOn.current = click;

  useEffect(() => {
    if (!playing || !bpm) {
      setCount(-1);
      return;
    }
    const period = 60 / bpm;
    // Play is a press, so the audio clock can start here; it keeps the time even when no click sounds.
    const ctx = (audio.current ??= new AudioContext());
    void ctx.resume();
    // Clicks are scheduled a little ahead on the audio clock, so they keep time even when frames drop.
    const start = ctx.currentTime + 0.05;
    let scheduled = 0;
    let frame = 0;
    // Clicks scheduled but not yet sounded: silenced when the count stops, so none sounds after Pause.
    const ahead = new Set<OscillatorNode>();
    const tick = () => {
      const now = ctx.currentTime;
      const elapsed = now - start;
      setCount(elapsed < 0 ? -1 : Math.floor(elapsed / period));
      while (start + scheduled * period < now + 0.2) {
        const t = start + scheduled * period;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = scheduled % beats === 0 ? 1320 : 880;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(clickOn.current ? 0.35 : 0.0002, t + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.08);
        ahead.add(osc);
        osc.onended = () => ahead.delete(osc);
        scheduled++;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      for (const osc of ahead) {
        osc.onended = null;
        osc.disconnect();
      }
      // Idle until the next Scroll, which resumes it.
      void ctx.suspend().catch(() => {});
    };
  }, [bpm, beats, playing]);

  // The song screen gone (another song opened): its audio clock goes with it.
  useEffect(
    () => () => {
      void audio.current?.close().catch(() => {});
      audio.current = null;
    },
    [],
  );

  return count;
}

/** Tap tempo: the average gap between the last few taps, as BPM. */
export function tapTempo(taps: number[]): number | null {
  const recent = taps.slice(-6);
  if (recent.length < 3) return null;
  const gaps = recent.slice(1).map((t, i) => t - recent[i]);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return Math.round(60000 / avg);
}
