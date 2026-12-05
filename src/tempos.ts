// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Finding the tempo of many songs at once (those with none, as an OnSong backup brings them): looked
// up a few at a time, as one song's is when it's added, and set together at the end as one change.
import { useCallback, useRef, useState } from "react";
import { lookUpTempo } from "./api";
import type { Song } from "./song";

/** How many lookups run at once: gentle on SongBPM and Deezer. */
// One at a time, with a rest between: each may use SongBPM's own search, which is slow and would take
// many quick searches from one computer for a bot's. If SongBPM turns Songloft away, the run stops.
const AT_ONCE = 1;
const REST_MS = 4000;

export type TempoRun = { done: number; total: number; found: number; running: boolean; refused?: boolean };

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
    let refused = false;
    setRun({ done, total: songs.length, found: 0, running: true });
    const queue = [...songs];
    const worker = async () => {
      for (let s = queue.shift(); s && !stopped.current; s = queue.shift()) {
        try {
          const t = await lookUpTempo(s.title, s.artist);
          if (t.bpm) found.set(s.id, t.bpm);
        } catch (e) {
          // SongBPM turned Songloft away: stop, and ask again later (it rests half an hour). Anything
          // else is not found this time: the song keeps no tempo, and Find tempos can try it again.
          if (/resting/i.test(String(e instanceof Error ? e.message : e))) {
            refused = true;
            stopped.current = true;
          }
        }
        done++;
        setRun({ done, total: songs.length, found: found.size, running: true });
        if (queue.length && !stopped.current) await new Promise((r) => setTimeout(r, REST_MS));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    busy.current = false;
    setRun({ done, total: songs.length, found: found.size, running: false, refused });
    if (found.size) live.current(found);
  }, []);

  const stop = useCallback(() => {
    stopped.current = true;
  }, []);

  return { run, start, stop, clear: () => setRun(null) };
}
