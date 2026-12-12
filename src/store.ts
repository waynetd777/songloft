// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The library and the sets: in the app's files (storage.ts), or localStorage in the browser prototype;
// synced between the Mac and its tablets (syncLocal.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { cleanUp } from "./cleanup";
import { keyName, parseKey } from "./chords";
import { parseChordPro, type Draft } from "./parse";
import { SAMPLES } from "./samples";
import { newSet, setTitle, type Setlist } from "./sets";
import { uid, type Song } from "./song";
import { differ, itemsOf } from "./sync";
import { bindLibrary, changedHere } from "./syncLocal";
import { inFiles, onSaveTrouble, storage } from "./storage";
import { dailyBackup } from "./share";

const KEY = "songloft.library.v1";

export function fromDraft(d: Draft, source?: string): Song {
  const { format: _format, ...rest } = d;
  const k = parseKey(d.key);
  return { ...rest, key: k ? keyName(k.tonic, k.minor) : "C", id: uid("song"), transpose: 0, source, added: new Date().toISOString() };
}

function load(): Song[] {
  try {
    const raw = storage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Song[];
  } catch {
    // A library that can't be read starts again from the samples; the old text is kept aside.
    const raw = storage.getItem(KEY);
    if (raw) storage.setItem(`${KEY}.unreadable`, raw);
  }
  return SAMPLES.map((s) => fromDraft(parseChordPro(s), "Sample"));
}

const SETS_KEY = "songloft.sets.v1";
const CURRENT_KEY = "songloft.sets.current";
// Before there were many sets there was one, today's: its songs become a set for today.
const OLD_SET_KEY = "songloft.set.v1";

function loadSets(): { sets: Setlist[]; current: string | null } {
  try {
    const raw = storage.getItem(SETS_KEY);
    if (raw) {
      const sets = (JSON.parse(raw) as Setlist[]).filter((x) => x && typeof x.id === "string" && Array.isArray(x.songs));
      const current = storage.getItem(CURRENT_KEY);
      return { sets, current: sets.some((x) => x.id === current) ? current : null };
    }
    const old = (JSON.parse(storage.getItem(OLD_SET_KEY) ?? "[]") as string[]).filter((x) => typeof x === "string");
    if (old.length) {
      const s = newSet(undefined, old);
      return { sets: [s], current: s.id };
    }
  } catch {
    // Sets that can't be read start empty; the songs are untouched.
  }
  return { sets: [], current: null };
}

/** What can be undone: the whole library and the sets as they were, and what the change was called.
 *  current: the set in use, shown in the song list. */
type State = { songs: Song[]; sets: Setlist[]; current: string | null };
type Step = { before: State; label: string; at: number };

// Changes with the same label this close together (typing a tempo, nudging a chord) undo as one.
const MERGE_MS = 1200;
const HISTORY = 100;

/** The library and the sets, with undo and redo. A change given a label is announced, with Undo. */
export function useLibrary() {
  const [state, setStateRaw] = useState<State>(() => ({ songs: load(), ...loadSets() }));
  // The state is also kept in a ref, so a change is worked out once (React may call updaters twice).
  const ref = useRef(state);
  const setState = (next: State) => {
    ref.current = next;
    setStateRaw(next);
  };
  const past = useRef<Step[]>([]);
  const future = useRef<State[]>([]);
  const [notice, setNotice] = useState<{ label: string; n: number } | null>(null);

  // Saving can fail (the browser's storage full, or the app's disk): the change is kept on screen, and
  // saveFailed says it isn't saved, until a later save works.
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => onSaveTrouble(setSaveFailed), []);
  // On the Mac, the day's backup: when the app opens, and on the hour after (it stays open overnight);
  // a day that has one already is left alone. A failure isn't shown: Back up still works by hand.
  useEffect(() => {
    const backUp = () => {
      const s = ref.current;
      dailyBackup(s.songs, s.sets, s.current).catch((e: unknown) => console.error("daily backup", e));
    };
    backUp();
    const hourly = window.setInterval(backUp, 3600_000);
    return () => window.clearInterval(hourly);
  }, []);
  // The state a sync put in place: not a change made here (syncLocal.ts).
  const synced = useRef<State | null>(null);
  useEffect(() => {
    if (synced.current !== state) changedHere(state);
    try {
      storage.setItem(KEY, JSON.stringify(state.songs));
      storage.setItem(SETS_KEY, JSON.stringify(state.sets));
      if (state.current) storage.setItem(CURRENT_KEY, state.current);
      else storage.removeItem(CURRENT_KEY);
      // In the app a write fails later, behind: storage.ts says so (onSaveTrouble), and when it's mended.
      if (!inFiles()) setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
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
    // A change that isn't announced takes the last notice down: its Undo would undo this one instead.
    if (announce) setNotice((n) => ({ label, n: (n?.n ?? 0) + 1 }));
    else setNotice(null);
  }, []);

  const add = useCallback((song: Song) => change((s) => ({ ...s, songs: [...s.songs, song] }), "Song added"), [change]);
  /** Everything replaced by a backup's songs and sets (Restore). One change: Undo brings the library back. */
  const replaceAll = useCallback(
    (songs: Song[], sets: Setlist[], current: string | null, label: string) => change((s) => ({ ...s, songs, sets, current }), label, true),
    [change],
  );
  /** Every song cleaned up (Tidy up the songs): cues into the order, tempos out of the notes. One change, one Undo. */
  const tidyAll = useCallback(
    (label: string) =>
      change(
        (s) => {
          const songs = s.songs.map((x) => cleanUp(x).song);
          return songs.some((x, i) => x !== s.songs[i]) ? { ...s, songs } : s;
        },
        label,
        true,
      ),
    [change],
  );
  /** Tempos found for songs that had none (Find tempos): one change, one Undo. A song given a tempo
   *  meanwhile keeps it. */
  const setTempos = useCallback(
    (found: Map<string, number>) =>
      change(
        (s) => {
          let n = 0;
          const songs = s.songs.map((x) => {
            const bpm = found.get(x.id);
            if (!bpm || x.bpm) return x;
            n++;
            return { ...x, bpm };
          });
          return n ? { ...s, songs } : s;
        },
        `Tempos found for ${found.size === 1 ? "1 song" : `${found.size} songs`}`,
        true,
      ),
    [change],
  );
  /** Songs and sets brought in together (an OnSong backup): one change, announced, with one Undo. */
  const addMany = useCallback(
    (songs: Song[], sets: Setlist[], dated: { id: string; added: string }[] = []) =>
      change(
        (s) => {
          // Only the added date changes on a song already here, applied to the song as it is now.
          const by = new Map(dated.map((x) => [x.id, x.added]));
          return {
            ...s,
            songs: [...s.songs.map((x) => (by.has(x.id) ? { ...x, added: by.get(x.id)! } : x)), ...songs],
            sets: [...s.sets, ...sets],
          };
        },
        songs.length || sets.length
          ? `${songs.length === 1 ? "1 song" : `${songs.length} songs`}${sets.length ? ` and ${sets.length === 1 ? "1 set" : `${sets.length} sets`}` : ""} added from OnSong`
          : `Dates from OnSong set on ${dated.length === 1 ? "1 song" : `${dated.length} songs`}`,
        true,
      ),
    [change],
  );
  /** label: what the change was, for Undo; announce: show it with an Undo button (for changes a slip of
   *  the finger could make, like taking a section out). */
  const update = useCallback(
    (song: Song, label = "Song changed", announce = false) => {
      // A sample that's been changed is the user's song now: a first sync drops only untouched samples.
      const next = song.source === "Sample" ? { ...song, source: "Sample, changed" } : song;
      change((s) => ({ ...s, songs: s.songs.map((x) => (x.id === next.id ? next : x)) }), label, announce);
    },
    [change],
  );
  const remove = useCallback(
    (id: string) =>
      change(
        (s) => ({
          ...s,
          songs: s.songs.filter((x) => x.id !== id),
          sets: s.sets.map((x) => (x.songs.includes(id) ? { ...x, songs: x.songs.filter((y) => y !== id) } : x)),
        }),
        `“${ref.current.songs.find((x) => x.id === id)?.title ?? "Song"}” deleted`,
        true,
      ),
    [change],
  );
  /** Changes the songs in the set in use; with no set in use, starts one for today. */
  const setSet = useCallback(
    (songs: string[], label: string, announce = false) =>
      change(
        (s) => {
          const cur = s.sets.find((x) => x.id === s.current);
          if (cur) return { ...s, sets: s.sets.map((x) => (x === cur ? { ...x, songs } : x)) };
          const made = newSet(undefined, songs);
          return { ...s, sets: [...s.sets, made], current: made.id };
        },
        label,
        announce,
      ),
    [change],
  );
  /** Adds a set, or changes one (its name, date or songs). */
  const saveSet = useCallback(
    (set: Setlist, label: string, announce = false) =>
      change(
        (s) =>
          s.sets.some((x) => x.id === set.id)
            ? { ...s, sets: s.sets.map((x) => (x.id === set.id ? set : x)) }
            : { ...s, sets: [...s.sets, set] },
        label,
        announce,
      ),
    [change],
  );
  const removeSet = useCallback(
    (id: string) => {
      const gone = ref.current.sets.find((x) => x.id === id);
      if (!gone) return;
      change(
        (s) => ({ ...s, sets: s.sets.filter((x) => x.id !== id), current: s.current === id ? null : s.current }),
        `“${setTitle(gone)}” deleted`,
        true,
      );
    },
    [change],
  );
  /** Puts a set in use: it shows in the song list, and Add to set adds to it. */
  const chooseSet = useCallback(
    (id: string | null) => change((s) => (s.current === id ? s : { ...s, current: id }), "Set chosen"),
    [change],
  );

  // Sync (syncHost.ts on the Mac, syncClient.ts on a tablet) reads the library and puts its result in
  // place. That isn't a step to undo, and undoing past it would bring back what it replaced, so the
  // history is cleared when a sync changes anything.
  useEffect(
    () =>
      bindLibrary({
        get: () => ref.current,
        apply: (lib) => {
          const cur = ref.current;
          if (!differ(itemsOf(cur.songs, cur.sets), itemsOf(lib.songs, lib.sets))) return;
          const next = { ...cur, ...lib, current: lib.sets.some((x) => x.id === cur.current) ? cur.current : null };
          past.current = [];
          future.current = [];
          synced.current = next;
          setState(next);
          setNotice(null);
        },
      }),
    [],
  );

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

  const current = state.sets.find((x) => x.id === state.current) ?? null;
  return {
    songs: state.songs,
    sets: state.sets,
    current,
    add,
    addMany,
    setTempos,
    replaceAll,
    tidyAll,
    saveFailed,
    update,
    remove,
    setSet,
    saveSet,
    removeSet,
    chooseSet,
    undo,
    redo,
    // Every change, undo, redo and sync sets the state, so these are current whenever a screen draws.
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    notice,
    clearNotice: () => setNotice(null),
  };
}
