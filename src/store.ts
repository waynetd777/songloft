// The library, kept in the browser's localStorage for the prototype. The app will keep it on the Mac
// and sync it to tablets.
import { useCallback, useEffect, useRef, useState } from "react";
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

const SET_KEY = "songloft.set.v1";

function loadSet(): string[] {
  try {
    return (JSON.parse(localStorage.getItem(SET_KEY) ?? "[]") as string[]).filter((x) => typeof x === "string");
  } catch {
    return [];
  }
}

/** What can be undone: the whole library and set as they were, and what the change was called. */
type State = { songs: Song[]; set: string[] };
type Step = { before: State; label: string; at: number };

// Changes with the same label this close together (typing a tempo, nudging a chord) undo as one.
const MERGE_MS = 1200;
const HISTORY = 100;

/** The library and today's set, with undo and redo. A change given a label is announced, with Undo. */
export function useLibrary() {
  const [state, setStateRaw] = useState<State>(() => ({ songs: load(), set: loadSet() }));
  // The state is also kept in a ref, so a change is worked out once (React may call updaters twice).
  const ref = useRef(state);
  const setState = (next: State) => {
    ref.current = next;
    setStateRaw(next);
  };
  const past = useRef<Step[]>([]);
  const future = useRef<State[]>([]);
  const [notice, setNotice] = useState<{ label: string; n: number } | null>(null);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state.songs));
    localStorage.setItem(SET_KEY, JSON.stringify(state.set));
  }, [state]);

  const change = useCallback((fn: (s: State) => State, label: string, announce = false) => {
    const cur = ref.current;
    const next = fn(cur);
    if (next === cur) return;
    const last = past.current[past.current.length - 1];
    const now = Date.now();
    if (last && last.label === label && now - last.at < MERGE_MS) last.at = now;
    else past.current = [...past.current.slice(-HISTORY + 1), { before: cur, label, at: now }];
    future.current = [];
    setState(next);
    if (announce) setNotice((n) => ({ label, n: (n?.n ?? 0) + 1 }));
  }, []);

  const add = useCallback((song: Song) => change((s) => ({ ...s, songs: [...s.songs, song] }), "Song added"), [change]);
  /** label: what the change was, for Undo; announce: show it with an Undo button (for changes a slip of
   *  the finger could make, like taking a section out). */
  const update = useCallback(
    (song: Song, label = "Song changed", announce = false) =>
      change((s) => ({ ...s, songs: s.songs.map((x) => (x.id === song.id ? song : x)) }), label, announce),
    [change],
  );
  const remove = useCallback(
    (id: string) =>
      change(
        (s) => ({ songs: s.songs.filter((x) => x.id !== id), set: s.set.filter((x) => x !== id) }),
        `“${ref.current.songs.find((x) => x.id === id)?.title ?? "Song"}” deleted`,
        true,
      ),
    [change],
  );
  const setSet = useCallback((set: string[], label: string) => change((s) => ({ ...s, set }), label), [change]);

  const undo = useCallback(() => {
    const step = past.current.pop();
    if (!step) return null;
    future.current.push(ref.current);
    setState(step.before);
    setNotice(null);
    return step.label;
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return null;
    past.current.push({ before: ref.current, label: "Redo", at: 0 });
    setState(next);
    return "Redo";
  }, []);

  return { songs: state.songs, set: state.set, add, update, remove, setSet, undo, redo, notice, clearNotice: () => setNotice(null) };
}
