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
    audio.current ??= new AudioContext();
    const ctx: AudioContext | null = audio.current;
    void ctx.resume();
    // Clicks are scheduled a little ahead on the audio clock, so they keep time even when frames drop.
    const start = (ctx?.currentTime ?? performance.now() / 1000) + 0.05;
    let scheduled = 0;
    let frame = 0;
    const tick = () => {
      const now = ctx ? ctx.currentTime : performance.now() / 1000;
      const elapsed = now - start;
      setCount(elapsed < 0 ? -1 : Math.floor(elapsed / period));
      if (ctx) {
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
          scheduled++;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [bpm, beats, playing]);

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
