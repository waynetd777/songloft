// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// One song: its key and tempo, the route of its arrangement, and the sheet.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { interval, KEYS, parseKey, transposeKey } from "./chords";
import { tapTempo, useMetronome } from "./metronome";
import { RouteMap } from "./RouteMap";
import { Sheet, type Follow } from "./Sheet";
import { storage } from "./storage";
import type { Song } from "./song";
import { momentAt, startOf, timeline } from "./timeline";
import { appleMusicSearch, askToStartSongs, canStartSongs, openLink, shortcut } from "./links";
import { isPhone, isTouch, onMac, stillMotion, usePhone, useTouch } from "./platform";
import { listenedTo, usePlayer } from "./player";
import { fullScreen, keepAwake } from "./device";
import { below, EditableText, Menu, overlayOpen } from "./ui";
import { canShareFile, fileName, saveFile, shareFile, songAsChordPro, songAsText } from "./share";

/** Which side the song just swiped to comes in from (1 the right, -1 the left). Outside the
 *  component, which is made anew for each song. */
let arriving = 0;
// "done" once a swipe has changed song; until then, how many songs have shown the hint
const SWIPE_HINT = "songloft.hint.swipe";

type Props = {
  /** Says briefly, at the bottom, what just happened ("Copied"). */
  say: (text: string) => void;
  song: Song;
  onChange: (song: Song, label?: string, announce?: boolean) => void;
  onDelete: () => void;
  /** Undo and Redo, as buttons in the toolbar while editing: what ⌘Z and ⇧⌘Z do, for a finger too. */
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  menuButton: React.ReactNode;
  /** The theme and help buttons, at the end of the header's row. */
  actions: React.ReactNode;
  /** Whether the song is in the set in use (named setName; null when no set is in use, and adding
   *  starts one for today), and the next song in the set after it. */
  inSet: boolean;
  setName: string | null;
  onToggleSet: () => void;
  next: { title: string; open: () => void } | null;
  /** The songs either side of this one, in the set in use or else the library's list: a swipe across
   *  the words opens them, and so do the buttons under the last line. "read" opens it full screen. */
  prev?: { title: string; open: (how?: "read") => void };
  after?: { title: string; open: (how?: "read") => void };
  /** Called when the song plays to its end, in place of stopping: the set's next song takes over. */
  onEnd?: () => void;
  /** How the song opens: "play" starts it at once (Next while playing); "ready" waits on the stage for
   *  Play (the set's next song, after the one before has ended); "read" opens it full screen to read (the
   *  song before or after one that was full screen). */
  arrive?: "play" | "ready" | "read";
  /** The beat's click and the two bars counted in before the song: settings that carry from song to song. */
  click: boolean;
  onClick: (on: boolean) => void;
  countIn: boolean;
  onCountIn: (on: boolean) => void;
  /** How the sheet follows while playing: the chord lit or the line lit (a line at a time), or nothing lit
   *  and the words gliding up at the song's pace. The same for every song. */
  follow: Follow;
  onFollow: (f: Follow) => void;
  /** The route map shown above the words, or hidden for more room: the same for every song, editing
   *  or not (Add a section shows it while it's open). */
  route: boolean;
  onRoute: (on: boolean) => void;
  /** The words' size, the same for every song. */
  size: number;
  onSize: React.Dispatch<React.SetStateAction<number>>;
};

const MIN_BPM = 30;
const MAX_BPM = 300;
// Bars counted in before the song, when the count-in is on.
const COUNT_IN_BARS = 2;
/** The words' size in pixels: A− and A+ (or ⌘− and ⌘+) step it by 2. */
export const DEFAULT_SIZE = 25;
/** A phone's first size: a line of a song fits across it. */
export const PHONE_SIZE = 18;
export const MIN_SIZE = 16;
export const MAX_SIZE = 44;

export function SongScreen({
  song,
  onChange,
  onDelete,
  history,
  say,
  menuButton,
  actions,
  inSet,
  setName,
  onToggleSet,
  next,
  prev,
  after,
  onEnd,
  arrive,
  click,
  onClick,
  countIn,
  onCountIn,
  size,
  route,
  onRoute,
  onSize: setSize,
  follow,
  onFollow,
}: Props) {
  const [current, setCurrent] = useState(0);
  // The order grown shorter under it (an Undo): the last stop then.
  useEffect(() => {
    if (current > song.order.length - 1) setCurrent(Math.max(0, song.order.length - 1));
  }, [current, song.order.length]);
  // A song with no tempo can't scroll: it waits on the stage instead of starting.
  const [playing, setPlaying] = useState(arrive === "play" && !!song.bpm);
  // On the stage, full screen, waiting for Scroll: the set's next song.
  const [waiting, setWaiting] = useState(arrive === "ready" || (arrive === "play" && !song.bpm));
  // On the stage, full screen, just to read: the words and chords, with Play to hand.
  const [reading, setReading] = useState(arrive === "read");
  const readingRef = useRef(reading);
  readingRef.current = reading;
  // A song with no words yet (just started) opens ready to type them.
  const [editing, setEditing] = useState(() => song.sections.every((s) => !s.lines.length));
  const [taps, setTaps] = useState<number[]>([]);
  const [addAt, setAddAt] = useState<{ x: number; y: number; n: number } | null>(null);
  // Adding a section shows the route while it's added; leaving edit mode hands it back to Route.
  useEffect(() => {
    if (!editing) setAddAt(null);
  }, [editing]);
  const [more, setMore] = useState<{ x: number; y: number } | null>(null);
  const [noting, setNoting] = useState(false);
  const copyText = () =>
    navigator.clipboard.writeText(songAsText(song)).then(
      () => say("Copied: chords over the words, in the key you play it in"),
      () => say("It couldn't be copied"),
    );
  const saveChordPro = () => {
    saveFile(`${fileName(song.title)}.cho`, songAsChordPro(song), "text/plain", "ChordPro").then(
      (where) => where && say(`Saved as ChordPro, in ${where}`),
      (e: unknown) => say(`It couldn't be saved: ${e instanceof Error ? e.message : String(e)}`),
    );
  };
  // The device's own share sheet, where it takes a file (a phone or tablet does).
  const share = () =>
    shareFile(`${fileName(song.title)}.cho`, songAsChordPro(song), "text/plain", song.title).catch(() => say("It couldn't be shared"));
  const [listen, setListen] = useState<{ x: number; y: number } | null>(null);
  const [scrollOpts, setScrollOpts] = useState<{ x: number; y: number } | null>(null);
  const player = usePlayer(song.id, (where) => listenTo(where));
  // Android: Apple Music starts the song only once Songloft has notification access; until then, a way to it.
  const startSongs = () => (canStartSongs() ? [] : [{ label: "Start songs in Apple Music…", onSelect: () => askToStartSongs() }]);
  const playerLabel = player.state === "playing" ? "Pause the recording" : "Play the recording";
  // A recording to listen to: a search for the title and artist, opened outside Songloft.
  const listenTo = (where: "apple" | "youtube") => {
    const q = [song.title, song.artist].filter(Boolean).join(" ");
    // The play/pause button follows what Listen started: Music on the Mac, any app on Android.
    if (where === "apple" || !onMac()) listenedTo(song.id, where);
    if (where === "apple") void appleMusicSearch(song.title, song.artist);
    else openLink(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  };
  const [startBeat, setStartBeat] = useState(0);
  // Paused (Space, or Pause on the stage): the beat stops and the sheet holds where it was, until Resume.
  // pausedAt is the beat it stopped on; null when paused in the count-in, which starts again from the top.
  const [paused, setPaused] = useState(false);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const running = playing && !paused;
  const count = useMetronome(song.bpm, song.beats, running, click);
  const beat = count < 0 ? -1 : count % song.beats;

  // Where the song is: two bars of count-in (if it's on), then each chord takes its bar.
  const moments = useMemo(() => timeline(song), [song]);
  const leadRef = useRef(countIn ? COUNT_IN_BARS * song.beats : 0);
  const counting = running && count < leadRef.current;
  const position = paused ? (pausedAt ?? startBeat) : startBeat + count - leadRef.current;
  const now = playing && !counting && !(paused && pausedAt === null) ? momentAt(moments, position) : null;
  // The bar playing within the current section, shown under its station.
  const progress = useMemo(() => {
    if (!now) return null;
    const own = moments.filter((m) => m.order === now.order);
    const start = own[0].start;
    const total = own.reduce((n, m) => n + m.beats, 0);
    return { bar: Math.floor((position - start) / song.beats) + 1, bars: Math.max(1, Math.ceil(total / song.beats)) };
  }, [now, moments, position, song.beats]);

  const currentRef = useRef(current);
  currentRef.current = current;
  const countInRef = useRef(countIn);
  countInRef.current = countIn;
  const beatsRef = useRef(song.beats);
  beatsRef.current = song.beats;
  const play = useCallback(() => {
    // No tempo, nothing to scroll to (the Scroll button is off too; this is Space).
    if (!song.bpm) return;
    setStartBeat(startOf(moments, currentRef.current));
    leadRef.current = countInRef.current ? COUNT_IN_BARS * beatsRef.current : 0;
    setEditing(false);
    setWaiting(false);
    setPaused(false);
    setPlaying(true);
    // Full screen while playing (the Mac window's own; the browser's in the prototype).
    fullScreen(true);
  }, [moments, song.bpm]);
  const stop = useCallback(() => {
    setPlaying(false);
    setPaused(false);
    setWaiting(false);
    // Stopping while reading full screen goes back to reading; otherwise the stage is left.
    if (!readingRef.current) fullScreen(false);
  }, []);
  const read = useCallback(() => {
    setEditing(false);
    setReading(true);
    fullScreen(true);
  }, []);
  const leave = useCallback(() => {
    setReading(false);
    setPlaying(false);
    setPaused(false);
    setWaiting(false);
    fullScreen(false);
  }, []);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const positionRef = useRef(position);
  positionRef.current = position;
  const countingRef = useRef(counting);
  countingRef.current = counting;
  const pausedAtRef = useRef(pausedAt);
  pausedAtRef.current = pausedAt;
  const pause = useCallback(() => {
    setPausedAt(countingRef.current ? null : positionRef.current);
    setPaused(true);
  }, []);
  // Resuming goes from the start of the bar it paused in, with a bar counted in when the count-in is on.
  const resume = useCallback(() => {
    const at = pausedAtRef.current;
    if (at !== null) {
      setStartBeat(at - (((at % beatsRef.current) + beatsRef.current) % beatsRef.current));
      leadRef.current = countInRef.current ? beatsRef.current : 0;
    }
    setPaused(false);
  }, []);
  // Space: Scroll when stopped; while scrolling, pause and resume (Stop, or Esc, ends it).
  const toggle = useCallback(() => (!playingRef.current ? play() : pausedRef.current ? resume() : pause()), [play, pause, resume]);
  // A station pressed while playing jumps there, keeping the beat: the bar under way becomes the
  // section's first bar. Otherwise it only chooses the section.
  const choose = (i: number) => {
    if (!playing) return setCurrent(i);
    if (paused) {
      setPausedAt(startOf(moments, i));
      return setCurrent(i);
    }
    const played = count - leadRef.current;
    setStartBeat(startOf(moments, i) - (played < 0 ? 0 : played - (played % song.beats)));
    setCurrent(i);
  };

  // Leaving full screen (Esc) stops the song, and so does reaching its end.
  useEffect(() => {
    const left = () => {
      if (document.fullscreenElement) return;
      setPlaying(false);
      setWaiting(false);
      setReading(false);
    };
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, []);
  const ended = running && !counting && now === null && count >= 0;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  useEffect(() => {
    if (!ended) return;
    // In a set, the next song opens on the stage, waiting for Play; otherwise playing stops.
    if (onEndRef.current) onEndRef.current();
    else stop();
  }, [ended, stop]);
  useEffect(() => {
    if (now && now.order !== currentRef.current) setCurrent(now.order);
  }, [now]);
  const stage = playing || waiting || reading;
  // The screen stays on while playing (a tablet on a stand must not lock mid-song). The lock is let go
  // when the page is hidden, so it's asked for again on coming back.
  useEffect(() => {
    if (!stage || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((l) => (done ? void l.release() : (lock = l)))
        .catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [stage]);
  // The screen stays on while the song plays, waits to start, or is full screen: nobody touches a
  // tablet on a music stand.
  useEffect(() => {
    keepAwake(stage);
    return () => keepAwake(false);
  }, [stage]);
  useEffect(() => {
    document.body.classList.toggle("stage", stage);
    return () => document.body.classList.remove("stage");
  }, [stage]);

  const songRef = useRef(song);
  songRef.current = song;
  const shiftKey = useCallback(
    (by: number) => {
      const s = songRef.current;
      onChange({ ...s, transpose: ((((s.transpose + by + 6) % 12) + 12) % 12) - 6 }, "Key changed");
    },
    [onChange],
  );

  const byPointer = useRef(true);
  // Space starts and stops the beat; [ and ] move the key down and up; the arrow keys go to the next or previous section.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // ⌘+ and ⌘− make the words bigger and smaller (instead of zooming the whole page); ⌘0 puts them back.
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          setSize((x) => Math.min(MAX_SIZE, x + 2));
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          setSize((x) => Math.max(MIN_SIZE, x - 2));
          return;
        }
        if (e.key === "0") {
          e.preventDefault();
          setSize(isPhone() ? PHONE_SIZE : DEFAULT_SIZE);
          return;
        }
      }
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      // Esc leaves the stage (and stops the song) itself: the browser does it through its full screen,
      // but the app's web views have none (and Android's Back arrives as Esc). A menu or dialog over it
      // takes Esc first.
      if (e.key === "Escape" && !e.defaultPrevented && document.body.classList.contains("stage")) {
        if (!document.querySelector("[role=dialog], [role=menu], .popover")) leave();
        return;
      }
      // A dialog, menu or popover that's open keeps the keys: nothing plays or changes behind it.
      if (overlayOpen()) return;
      // Space is play and stop, even after a click left a button focused. Only a button reached with the
      // keyboard (Tab, since the last click) keeps Space for pressing it.
      const pressing = !byPointer.current && t.closest("button, [role=menuitem], [role=tab], summary, a");
      if (e.key === " " && !pressing) {
        e.preventDefault();
        toggle();
      } else if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (readingRef.current) leave();
        else if (!playingRef.current) read();
      } else if ((e.key === "[" || e.key === "]") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        shiftKey(e.key === "]" ? 1 : -1);
      } else if (e.key === "PageDown" || (e.key === "ArrowDown" && !t.closest(".station"))) {
        e.preventDefault();
        setCurrent((c) => Math.min(song.order.length - 1, c + 1));
      } else if (e.key === "PageUp" || (e.key === "ArrowUp" && !t.closest(".station"))) {
        e.preventDefault();
        setCurrent((c) => Math.max(0, c - 1));
      }
    };
    // The page knows too (.by-pointer), so a select clicked with the mouse shows no focus ring: WebKit
    // counts a clicked select as focused by the keyboard.
    const root = document.documentElement;
    const pointer = () => {
      byPointer.current = true;
      root.classList.add("by-pointer");
    };
    const tab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      byPointer.current = false;
      root.classList.remove("by-pointer");
    };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", tab, true);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", tab, true);
      window.removeEventListener("keydown", keys);
    };
  }, [song.order.length, toggle, shiftKey, read, leave, setSize]);

  const minor = parseKey(song.key)?.minor ?? false;
  const played = transposeKey(song.key, song.transpose);
  // In edit mode Key says what key the chords are in (a tab often has it wrong): no chord moves, so every
  // major and minor key is offered. Otherwise it plays the song in another key, and the chords move.
  const naming = editing && !stage;
  const keyChoices = (naming ? ["", "m"] : [minor ? "m" : ""]).flatMap((m) => KEYS.map((k) => transposeKey(k + m, 0)));
  const setKey = (k: string) =>
    naming
      ? onChange({ ...song, key: transposeKey(k, -song.transpose) }, `Key set to ${k}: the chords are as they were`, true)
      : onChange({ ...song, transpose: interval(song.key, k) }, "Key changed");
  const setBpm = (bpm: number | null) => onChange({ ...song, bpm: bpm && Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) }, "Tempo changed");

  const tap = () => {
    const t = performance.now();
    const recent = [...taps.filter((x) => t - x < 3000), t];
    setTaps(recent);
    const bpm = tapTempo(recent);
    if (bpm) setBpm(bpm);
  };

  const status = counting
    ? beat < 0
      ? "Count-in"
      : `Count-in, beat ${beat + 1}`
    : now
      ? song.sections.find((x) => x.id === song.order[now.order])?.label
      : "";

  // A phone's width: Add a section is in the More menu (the toolbar keeps to one row), and the controls
  // tuck away. A finger: no Space to press. Both follow the window, as the styles do.
  const phone = usePhone();
  const touch = useTouch();

  // On a phone the key, tempo and toolbar tuck away while you scroll down the words, and come back
  // when you scroll up a little or reach the top. The sheet scrolls by what they took, so the words
  // stay where they are on the screen.
  const mainRef = useRef<HTMLElement>(null);
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    setTucked(false);
    const sheet = mainRef.current?.querySelector<HTMLElement>(".sheet");
    if (!phone || editing || stage || !sheet) return;
    let last = sheet.scrollTop;
    let up = 0;
    let on = false;
    const tuck = (to: boolean, keep: boolean) => {
      const before = sheet.getBoundingClientRect().top;
      on = to;
      up = 0;
      flushSync(() => setTucked(to));
      if (keep) sheet.scrollTop += sheet.getBoundingClientRect().top - before;
      last = sheet.scrollTop;
    };
    const scroll = () => {
      // An iPhone's bounce at the bottom reads as a scroll past the end and back up: held to the
      // end, it's no movement at all, so the controls stay tucked.
      const y = Math.min(sheet.scrollTop, sheet.scrollHeight - sheet.clientHeight);
      const d = y - last;
      last = y;
      if (!on) {
        if (d > 0 && y > 160) tuck(true, true);
      } else if (y <= 0) {
        tuck(false, false);
      } else {
        up = d < 0 ? up + d : 0;
        if (up < -40) tuck(false, true);
      }
    };
    sheet.addEventListener("scroll", scroll, { passive: true });
    return () => sheet.removeEventListener("scroll", scroll);
  }, [phone, editing, stage, song.id]);

  // A finger dragged across the words takes them with it, and the next song's name (or the one
  // before's) comes in at their edge: let go far enough across, or after a quick flick, and that song
  // opens. Not while editing (a finger drags chords then) or playing. The words move at once, which is
  // what makes it feel quick on a slow phone; they're moved by hand, not by rendering, for the same reason.
  const swipe = useRef<{ x: number; y: number; t: number; on: boolean | null } | null>(null);
  // The song before or after, by a swipe or the buttons under the last line: from full screen it opens
  // full screen too (the window stays as it is), so a set can be read through without leaving it.
  const step = (to: { open: (how?: "read") => void }) => to.open(stage ? "read" : undefined);
  const [peek, setPeek] = useState<{ side: 1 | -1; title: string | null; armed: boolean } | null>(null);
  const peekEl = useRef<HTMLDivElement>(null);
  const far = () => Math.min(120, window.innerWidth * 0.3);
  /** Puts the words `shift` to the side, and the name at their edge on the side they've left. */
  const slide = (shift: number, side: 1 | -1, eased: boolean) => {
    const sheet = mainRef.current?.querySelector<HTMLElement>(".sheet");
    const ease = eased && !stillMotion() ? "transform 0.16s ease-out" : "none";
    if (sheet) {
      sheet.style.transition = ease;
      sheet.style.transform = shift ? `translateX(${shift}px)` : "";
    }
    if (peekEl.current) {
      peekEl.current.style.transition = ease;
      // it comes in from the edge the words have left, half as fast again as they move, and stops once it's all in
      const n = Math.abs(shift) * 1.5;
      peekEl.current.style.transform =
        side === 1 ? `translateX(calc(100vw - min(100% + 12px, ${n}px)))` : `translateX(calc(min(100% + 12px, ${n}px) - 100%))`;
    }
  };
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    swipe.current =
      e.touches.length === 1 &&
      !editing &&
      !playing &&
      (e.target as Element).closest(".sheet") &&
      // a stroke in from either edge is Android's Back gesture, not a song change
      t.clientX > 24 &&
      t.clientX < window.innerWidth - 24
        ? { x: t.clientX, y: t.clientY, t: e.timeStamp, on: null }
        : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipe.current;
    if (!s || s.on === false) return;
    const dx = e.touches[0].clientX - s.x;
    const dy = e.touches[0].clientY - s.y;
    if (s.on === null) {
      // sideways or up and down: decided once the finger has gone a little way, and kept
      if (Math.hypot(dx, dy) < 10) return;
      s.on = Math.abs(dx) > Math.abs(dy) * 1.5;
      if (!s.on) return;
    }
    const to = dx < 0 ? after : prev;
    const side = dx < 0 ? 1 : -1;
    const armed = !!to && Math.abs(dx) > far();
    setPeek((p) => (p && p.side === side && p.armed === armed ? p : { side, title: to?.title ?? null, armed }));
    // with no song that way the words give a little and no more
    slide(to ? dx : dx * 0.25, side, false);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.on) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const to = dx < 0 ? after : prev;
    const side = dx < 0 ? 1 : -1;
    const quick = e.timeStamp - s.t < 300 && Math.abs(dx) > 50;
    if (e.type === "touchcancel" || !to || !(Math.abs(dx) > far() || quick)) {
      slide(0, side, true);
      setPeek(null);
      return;
    }
    // off to the side, then the song it was dragged towards, which comes in from that side
    slide(-side * window.innerWidth, side, true);
    arriving = side;
    storage.setItem(SWIPE_HINT, "done");
    window.setTimeout(() => step(to), stillMotion() ? 0 : 150);
  };
  useLayoutEffect(() => {
    const from = arriving;
    arriving = 0;
    if (!from || stillMotion()) return;
    mainRef.current?.querySelector<HTMLElement>(".sheet")?.animate(
      [
        { transform: `translateX(${from * 28}%)`, opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 180, easing: "ease-out" },
    );
  }, []);

  // On a touch screen, the first few songs opened say that a swipe changes song, until one has.
  const [swipeHint] = useState(() => {
    const seen = storage.getItem(SWIPE_HINT);
    return isTouch() && !!(prev || after) && seen !== "done" && Number(seen ?? 0) < 5;
  });
  useEffect(() => {
    if (swipeHint) storage.setItem(SWIPE_HINT, String(Number(storage.getItem(SWIPE_HINT) ?? 0) + 1));
  }, [swipeHint]);

  // Listen sits with the song's name: it finds a recording of this song, it isn't a way of reading it.
  const listenButtons = (
    <>
      <button
        className="icon-btn listen-btn"
        aria-label="Listen"
        aria-haspopup="menu"
        onClick={(e) => setListen(below(e.currentTarget))}
        data-tip="Find a recording to listen to"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
          <path d="M3 10V8a5 5 0 0 1 10 0v2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="2.2" y="9.2" width="3" height="4.6" rx="1.2" fill="currentColor" />
          <rect x="10.8" y="9.2" width="3" height="4.6" rx="1.2" fill="currentColor" />
        </svg>
      </button>
      {player.state && (
        <button className="icon-btn listen-btn" onClick={() => void player.flip()} aria-label={playerLabel} data-tip={playerLabel}>
          <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
            {player.state === "playing" ? (
              <>
                <rect x="3.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" />
                <rect x="9.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" />
              </>
            ) : (
              <path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z" fill="currentColor" />
            )}
          </svg>
        </button>
      )}
    </>
  );
  return (
    <main
      ref={mainRef}
      className={`main${playing ? " playing" : ""}${waiting ? " waiting" : ""}${tucked ? " tucked" : ""}${editing && !stage ? " edit-mode" : ""}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <header className="song-head">
        <div className="title-block">
          {menuButton}
          <div>
            {editing && !stage ? (
              <>
                <h1>
                  <EditableText
                    key={song.title}
                    className="text-edit"
                    value={song.title}
                    label="Title"
                    tip="The song's title"
                    onDone={(v) => onChange({ ...song, title: v }, "Title changed")}
                  />
                </h1>
                <div className="by">
                  <EditableText
                    key={song.artist}
                    className="text-edit"
                    value={song.artist}
                    label="Artist"
                    placeholder="Artist"
                    tip="Who wrote or sings it"
                    onDone={(v) => onChange({ ...song, artist: v }, "Artist changed")}
                  />
                  {listenButtons}
                </div>
              </>
            ) : (
              <>
                <h1>{song.title}</h1>
                <div className="by">
                  <span>{song.artist || "Unknown artist"}</span>
                  {!stage && listenButtons}
                </div>
              </>
            )}
            {waiting && (
              <div className="ready-note">
                Next in {setName ?? "the set"}. Press Scroll{touch ? "" : " or Space"} when you're ready.
              </div>
            )}
          </div>
        </div>
        <div className="controls head-controls">
          <label
            className="fact"
            data-tip={naming ? "The key these chords are in: no chord moves" : "Play it in another key: every chord moves with it"}
            data-key={naming ? undefined : "[ ]"}
          >
            <span>Key</span>
            <span className="select-wrap">
              <select value={played} onChange={(e) => setKey(e.target.value)} aria-label="Key">
                {keyChoices.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </label>
          {!stage && (
            <>
              {song.transpose !== 0 && (
                <button
                  className="fact-btn"
                  data-tip="Back to the key it was written in"
                  onClick={() => onChange({ ...song, transpose: 0 }, "Key changed")}
                >
                  <span>Back to</span>
                  {song.key}
                </button>
              )}
              <div className="fact tempo" data-tip="Beats per minute">
                <span>Tempo</span>
                <span className="stepper">
                  <button
                    aria-label="Slower"
                    data-tip="Slower"
                    disabled={!song.bpm || song.bpm <= MIN_BPM}
                    onClick={() => setBpm((song.bpm ?? 0) - 1)}
                  >
                    −
                  </button>
                  <input
                    inputMode="numeric"
                    value={song.bpm ?? ""}
                    placeholder="BPM"
                    aria-label="Tempo in beats per minute"
                    onChange={(e) => onChange({ ...song, bpm: Math.min(MAX_BPM, parseInt(e.target.value) || 0) || null }, "Tempo changed")}
                    onBlur={() => song.bpm && song.bpm < MIN_BPM && setBpm(MIN_BPM)}
                  />
                  <button
                    aria-label="Faster"
                    data-tip="Faster"
                    disabled={(song.bpm ?? 0) >= MAX_BPM}
                    onClick={() => setBpm((song.bpm ?? 79) + 1)}
                  >
                    +
                  </button>
                  <button className="tap-in" onClick={tap} aria-label="Tap the tempo" data-tip="Tap along in time to set the tempo">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="10" r="2.2" fill="currentColor" />
                      <path
                        d="M4.8 6.6a4.5 4.5 0 0 1 6.4 0M2.9 4.5a7.2 7.2 0 0 1 10.2 0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </span>
              </div>
              <label className="fact time-fact">
                <span>Time</span>
                <span className="select-wrap">
                  <select
                    value={song.beats}
                    onChange={(e) => onChange({ ...song, beats: Number(e.target.value) }, "Time changed")}
                    aria-label="Beats in a bar"
                  >
                    {[2, 3, 4, 6].map((b) => (
                      <option key={b} value={b}>
                        {b}/{b === 6 ? 8 : 4}
                      </option>
                    ))}
                  </select>
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path
                      d="M3 4.5l3 3 3-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </label>
            </>
          )}
          <span className={`split${stage ? "" : " with-options"}${playing ? " pair" : ""}`}>
            {playing ? (
              <>
                <button
                  className={`btn play${paused ? "" : " stop"}`}
                  onClick={toggle}
                  aria-label={paused ? "Resume" : "Pause"}
                  data-tip={paused ? "Carry on from the start of this bar" : "Hold the song here"}
                  data-key="Space"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    {paused ? (
                      <path d="M5 3.2v9.6l7.8-4.8z" fill="currentColor" />
                    ) : (
                      <path d="M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z" fill="currentColor" />
                    )}
                  </svg>
                  <span className="play-label">{paused ? "Resume" : "Pause"}</span>
                </button>
                <button className="btn play stop" onClick={stop} aria-label="Stop" data-tip="Stop, and leave full screen" data-key="Esc">
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
                  </svg>
                  <span className="play-label">Stop</span>
                </button>
              </>
            ) : (
              <button
                className="btn play"
                disabled={!song.bpm}
                onClick={toggle}
                data-tip={song.bpm ? "Scroll along in time, full screen, from this section" : "Set a tempo to scroll"}
                data-key={song.bpm ? "Space" : undefined}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path
                    d="M4 3.5l4 4 4-4M4 8.5l4 4 4-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="play-label">Scroll</span>
              </button>
            )}
            {!stage && (
              <button
                className="btn play options"
                aria-label="Scroll options"
                aria-haspopup="menu"
                onClick={(e) => {
                  const r = e.currentTarget.parentElement!.getBoundingClientRect();
                  setScrollOpts({ x: r.left, y: r.bottom + 6 });
                }}
                data-tip="The beat's sound, the count-in, and how the words follow"
              >
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path
                    d="M3 4.5l3 3 3-3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
          </span>
          {/* The beat dots only while playing or waiting to: stopped or just reading, the Time box already says the beats in a bar. */}
          {(playing || waiting) && (
            <div className={`beats${playing ? " live" : ""}`} aria-hidden="true">
              {Array.from({ length: song.beats }, (_, i) => (
                <i key={i} className={`${beat === i ? "on" : ""}${i === 0 ? " one" : ""}`}>
                  {counting && i <= beat ? i + 1 : null}
                </i>
              ))}
            </div>
          )}
          <span className="sr-only" role="status">
            {status}
          </span>
          {(waiting || (reading && !playing)) && (
            <button
              className="icon-btn stage-close"
              onClick={leave}
              aria-label="Leave full screen"
              data-tip={waiting ? "Leave full screen; the set stays in the song list" : "Leave full screen"}
              data-key="Esc"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
          {(playing || waiting) && next && (
            <button className="btn ghost next-song" onClick={next.open} data-tip="Start the next song in the set now">
              Next song: {next.title}
            </button>
          )}
          {!stage && <div className="top-actions">{actions}</div>}
        </div>
      </header>
      {(route || addAt) && (
        <RouteMap
          addAt={addAt}
          song={song}
          current={current}
          pulse={playing && beat === 0}
          compact={stage}
          editing={editing}
          progress={progress}
          onSelect={choose}
          onOrder={(order, label, announce) => onChange({ ...song, order }, label, announce)}
          onSong={onChange}
          onCreated={() => setEditing(true)}
          // Left without adding, the route goes back to how it was; once a section is added it stays in
          // view, and Route (now on) hides it.
          onAddDone={(added) => {
            if (added) onRoute(true);
            setAddAt(null);
          }}
        />
      )}
      {!stage && (
        <div className="controls sheet-tools">
          <div className="tool-group view-tools">
            <button
              className={`btn small${route ? "" : " ghost"}`}
              onClick={() => onRoute(!route)}
              aria-pressed={route}
              data-tip={route ? "Hide the song's route, for more room for the words" : "Show the song's route above the words"}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
                <path
                  d="M2 11h3.5l4-6H14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="5.5" cy="11" r="2" fill="currentColor" />
              </svg>
              <span className="tool-label">Route</span>
            </button>
            <span className="segmented" role="group" aria-label="Text size">
              <button
                onClick={() => setSize((x) => Math.max(MIN_SIZE, x - 2))}
                aria-label="Smaller words"
                data-tip="Smaller words"
                data-key={shortcut("⌘−")}
              >
                A−
              </button>
              <button
                onClick={() => setSize((x) => Math.min(MAX_SIZE, x + 2))}
                aria-label="Larger words"
                data-tip="Larger words"
                data-key={shortcut("⌘+")}
              >
                A+
              </button>
            </span>
            <button
              className="btn ghost small full-screen"
              onClick={read}
              data-tip="Just the words and chords, full screen, without playing"
              data-key="F"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
                <path
                  d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="tool-label">Full screen</span>
            </button>
          </div>
          <span style={{ flex: 1 }} />
          <div className="tool-group">
            {editing && (
              <span className="segmented history" role="group" aria-label="Undo and redo">
                <button
                  onClick={history.undo}
                  disabled={!history.canUndo}
                  aria-label="Undo"
                  data-tip="Undo the last change"
                  data-key={shortcut("⌘Z")}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
                    <path
                      d="M5.5 3 2.5 6l3 3M3 6h6.2a3.8 3.8 0 0 1 0 7.6H6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <button onClick={history.redo} disabled={!history.canRedo} aria-label="Redo" data-tip="Redo" data-key={shortcut("⇧⌘Z")}>
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
                    <path
                      d="M10.5 3l3 3-3 3M13 6H6.8a3.8 3.8 0 0 0 0 7.6H10"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </span>
            )}
            <button
              className="btn ghost small add-section"
              onClick={(e) => {
                // adding a section is an edit, so it starts edit mode
                setEditing(true);
                setAddAt({ ...below(e.currentTarget), n: (addAt?.n ?? 0) + 1 });
              }}
              data-tip="Play a section again"
            >
              Add a section
            </button>
            <button
              className={`btn small${editing ? "" : " ghost"}`}
              onClick={() => setEditing((v) => !v)}
              aria-pressed={editing}
              data-tip={editing ? "Stop editing" : "Change the chords and the words"}
            >
              Edit
            </button>
            <button
              className="icon-btn"
              aria-label="More"
              aria-haspopup="menu"
              data-tip="More"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMore({ x: r.right, y: r.bottom + 6 });
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="5" cy="12" r="2" fill="currentColor" />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
                <circle cx="19" cy="12" r="2" fill="currentColor" />
              </svg>
            </button>
          </div>
          {scrollOpts && (
            <Menu
              x={scrollOpts.x}
              y={scrollOpts.y}
              label="Scroll options"
              onClose={() => setScrollOpts(null)}
              items={[
                { heading: "While scrolling" },
                { label: "Click on every beat", checked: click, stay: true, onSelect: () => onClick(!click) },
                { label: "Count two bars in", checked: countIn, stay: true, onSelect: () => onCountIn(!countIn) },
                { separator: true },
                { heading: "Light up" },
                { label: "Chord by chord", checked: follow === "chords", stay: true, onSelect: () => onFollow("chords") },
                { label: "Line by line", checked: follow === "lines", stay: true, onSelect: () => onFollow("lines") },
                { label: "None: the words glide", checked: follow === "glide", stay: true, onSelect: () => onFollow("glide") },
              ]}
            />
          )}
          {listen && (
            <Menu
              x={listen.x}
              y={listen.y}
              label="Listen"
              onClose={() => setListen(null)}
              items={[
                { heading: `Find “${song.title}” on` },
                { label: "Apple Music", onSelect: () => listenTo("apple") },
                { label: "YouTube", onSelect: () => listenTo("youtube") },
                ...startSongs(),
              ]}
            />
          )}
          {more && (
            <Menu
              x={more.x}
              y={more.y}
              alignRight
              label="More"
              onClose={() => setMore(null)}
              items={[
                {
                  label: inSet ? `Take out of ${setName ?? "the set"}` : setName ? `Add to ${setName}` : "Add to today's set",
                  onSelect: onToggleSet,
                },
                ...(phone
                  ? [
                      {
                        label: "Add a section",
                        onSelect: () => (setEditing(true), setAddAt({ x: more.x - 240, y: more.y, n: (addAt?.n ?? 0) + 1 })),
                      },
                    ]
                  : []),
                { label: song.note ? "Change the note" : "Add a note", onSelect: () => setNoting(true) },
                { separator: true },
                { heading: "Share the song" },
                { label: "Copy as text", onSelect: () => void copyText() },
                { label: "Save as ChordPro file", onSelect: saveChordPro },
                ...(canShareFile() ? [{ label: "Share…", onSelect: () => void share() }] : []),
                { separator: true },
                { label: "Delete song", danger: true, onSelect: onDelete },
              ]}
            />
          )}
        </div>
      )}
      {editing && !stage && (
        <p className="note edit-note">
          Drag a chord to move it, or <span className="fine">click</span>
          <span className="coarse">tap</span> it to change it. <span className="fine">Click</span>
          <span className="coarse">Tap</span> a letter to add a chord, or past the words for one at the end of the line. The icons at the
          end of a line change its words, copy it, delete it, or (the dots) drag it up or down. <b>Key</b> sets the key the chords are in,
          without moving them.
        </p>
      )}
      {swipeHint && !editing && !stage && <p className="note swipe-hint">Swipe across the words to change song.</p>}
      <div
        ref={peekEl}
        className={`swipe-peek${peek ? " on" : ""}${peek?.armed ? " armed" : ""}${peek?.side === -1 ? " before" : ""}`}
        aria-hidden="true"
      >
        {peek?.title ? (
          <>
            <span>{peek.side === 1 ? "Next" : "Before"}</span>
            <b>{peek.title}</b>
          </>
        ) : (
          peek && <span>{peek.side === 1 ? "The last song" : "The first song"}</span>
        )}
      </div>
      {song.order.length ? (
        <Sheet
          song={song}
          current={current}
          now={now}
          editing={editing}
          size={size}
          oneColumn={stage}
          follow={follow}
          glide={running && !counting && follow === "glide"}
          noting={noting}
          onNoting={setNoting}
          onChange={(s, label, announce) => onChange(s, label, announce)}
          onCurrent={setCurrent}
          foot={
            !editing && !playing && (prev || after) ? (
              <nav className="song-steps" aria-label="Other songs">
                {prev && (
                  <button className="song-step" onClick={() => step(prev)}>
                    <span>Before</span>
                    <b>{prev.title}</b>
                  </button>
                )}
                {after && (
                  <button className="song-step next" onClick={() => step(after)}>
                    <span>Next</span>
                    <b>{after.title}</b>
                  </button>
                )}
              </nav>
            ) : undefined
          }
        />
      ) : (
        <div className="empty">This song has no sections in its order. Use Add a section to put one back.</div>
      )}
    </main>
  );
}
