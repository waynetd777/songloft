// The library, kept in the browser's localStorage for the prototype. The app will keep it on the Mac
// and sync it to tablets.
import { useCallback, useEffect, useState } from "react";
import { keyName, parseKey } from "./chords";
import { parseChordPro, type Draft } from "./parse";
import { SAMPLES } from "./samples";
import { uid, type Song } from "./song";

const KEY = "songloft.library.v1";

export function fromDraft(d: Draft, source?: string): Song {
  const { format: _format, ...rest } = d;
  const k = parseKey(d.key);
  return { ...rest, key: k ? keyName(k.tonic, k.minor) : "C", id: uid("song"), transpose: 0, source, added: new Date().toISOString() };
}

function load(): Song[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Song[];
  } catch {
    // A library that can't be read starts again from the samples; the old text is kept aside.
    const raw = localStorage.getItem(KEY);
    if (raw) localStorage.setItem(`${KEY}.unreadable`, raw);
  }
  return SAMPLES.map((s) => fromDraft(parseChordPro(s), "Sample"));
}

export function useLibrary() {
  const [songs, setSongs] = useState<Song[]>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(songs));
  }, [songs]);
  const add = useCallback((song: Song) => setSongs((all) => [...all, song]), []);
  const update = useCallback((song: Song) => setSongs((all) => all.map((s) => (s.id === song.id ? song : s))), []);
  const remove = useCallback((id: string) => setSongs((all) => all.filter((s) => s.id !== id)), []);
  return { songs, add, update, remove };
}
