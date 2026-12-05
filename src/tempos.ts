// Finding the tempo of many songs at once (those with none, as an OnSong backup brings them): looked
// up a few at a time, as one song's is when it's added, and set together at the end as one change.
import { useCallback, useRef, useState } from "react";
import { lookUpTempo } from "./api";
import type { Song } from "./song";

/** How many lookups run at once: quick enough, and gentle on SongBPM and Deezer. */
// One at a time, with a rest between: each looks the song up with a web search, and a search engine
// takes many quick searches from one computer for a bot's and stops answering it.
const AT_ONCE = 1;
const REST_MS = 2500;

export type TempoRun = { done: number; total: number; found: number; running: boolean };

export function useTempoFinder(onFound: (found: Map<string, number>) => void) {
  const [run, setRun] = useState<TempoRun | null>(null);
  const stopped = useRef(false);
  const busy = useRef(false);
  const live = useRef(onFound);
  live.current = onFound;

  const start = useCallback(async (songs: Pick<Song, "id" | "title" | "artist">[]) => {
    if (busy.current || !songs.length) return;
    busy.current = true;
    stopped.current = false;
    const found = new Map<string, number>();
    let done = 0;
    setRun({ done, total: songs.length, found: 0, running: true });
    const queue = [...songs];
    const worker = async () => {
      for (let s = queue.shift(); s && !stopped.current; s = queue.shift()) {
        try {
          const t = await lookUpTempo(s.title, s.artist);
          if (t.bpm) found.set(s.id, t.bpm);
        } catch {
          // Not found this time: the song keeps no tempo, and Find tempos can try it again.
        }
        done++;
        setRun({ done, total: songs.length, found: found.size, running: true });
        if (queue.length && !stopped.current) await new Promise((r) => setTimeout(r, REST_MS));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    busy.current = false;
    setRun({ done, total: songs.length, found: found.size, running: false });
    if (found.size) live.current(found);
  }, []);

  const stop = useCallback(() => {
    stopped.current = true;
  }, []);

  return { run, start, stop, clear: () => setRun(null) };
}
