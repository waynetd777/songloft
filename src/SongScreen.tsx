// One song: its key and tempo, the route of its arrangement, and the sheet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { interval, KEYS, parseKey, transposeKey } from "./chords";
import { tapTempo, useMetronome } from "./metronome";
import { RouteMap } from "./RouteMap";
import { Sheet } from "./Sheet";
import type { Song } from "./song";
import { momentAt, startOf, timeline } from "./timeline";
import { below, Menu, useConfirm } from "./ui";

type Props = {
  song: Song;
  onChange: (song: Song, label?: string, announce?: boolean) => void;
  onDelete: () => void;
  menuButton: React.ReactNode;
  /** The theme and help buttons, at the end of the header's row. */
  actions: React.ReactNode;
  /** Whether the song is in today's set, and the next song in the set after it. */
  inSet: boolean;
  onToggleSet: () => void;
  next: { title: string; open: () => void } | null;
};

const MIN_BPM = 30;
const MAX_BPM = 300;

export function SongScreen({ song, onChange, onDelete, menuButton, actions, inSet, onToggleSet, next }: Props) {
  const confirm = useConfirm();
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [click, setClick] = useState(false);
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useState(25);
  const [taps, setTaps] = useState<number[]>([]);
  const [addAt, setAddAt] = useState<{ x: number; y: number; n: number } | null>(null);
  const [more, setMore] = useState<{ x: number; y: number } | null>(null);
  const [startBeat, setStartBeat] = useState(0);
  const count = useMetronome(song.bpm, song.beats, playing, click);
  const beat = count < 0 ? -1 : count % song.beats;

  // Where the song is: the first bar is a count-in, then each chord takes its bar.
  const moments = useMemo(() => timeline(song), [song]);
  const counting = playing && count < song.beats;
  const position = startBeat + count - song.beats;
  const now = playing && !counting ? momentAt(moments, position) : null;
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
  const play = useCallback(() => {
    setStartBeat(startOf(moments, currentRef.current));
    setEditing(false);
    setPlaying(true);
    // Full screen while playing. The Tauri app will use the window's own full screen instead.
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  }, [moments]);
  const stop = useCallback(() => {
    setPlaying(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, []);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const toggle = useCallback(() => (playingRef.current ? stop() : play()), [play, stop]);

  // Leaving full screen (Esc) stops the song, and so does reaching its end.
  useEffect(() => {
    const left = () => !document.fullscreenElement && playingRef.current && setPlaying(false);
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, []);
  const ended = playing && !counting && now === null && count >= 0;
  useEffect(() => {
    if (ended) stop();
  }, [ended, stop]);
  useEffect(() => {
    if (now && now.order !== currentRef.current) setCurrent(now.order);
  }, [now]);
  // The screen stays on while playing (a tablet on a stand must not lock mid-song). The lock is let go
  // when the page is hidden, so it's asked for again on coming back.
  useEffect(() => {
    if (!playing || !("wakeLock" in navigator)) return;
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
  }, [playing]);
  useEffect(() => {
    document.body.classList.toggle("stage", playing);
    return () => document.body.classList.remove("stage");
  }, [playing]);

  useEffect(() => {
    setCurrent(0);
    setPlaying(false);
    setEditing(false);
  }, [song.id]);

  const songRef = useRef(song);
  songRef.current = song;
  const shiftKey = useCallback(
    (by: number) => {
      const s = songRef.current;
      onChange({ ...s, transpose: ((((s.transpose + by + 6) % 12) + 12) % 12) - 6 }, "Key changed");
    },
    [onChange],
  );

  // Space starts and stops the beat; [ and ] move the key down and up; the arrow keys go to the next or previous section.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " " && !t.closest("button")) {
        e.preventDefault();
        toggle();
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
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [song.order.length, toggle, shiftKey]);

  const minor = parseKey(song.key)?.minor ?? false;
  const played = transposeKey(song.key, song.transpose);
  const keyChoices = KEYS.map((k) => transposeKey(k + (minor ? "m" : ""), 0));
  const setKey = (k: string) => onChange({ ...song, transpose: interval(song.key, k) }, "Key changed");
  const setBpm = (bpm: number | null) => onChange({ ...song, bpm: bpm && Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) }, "Tempo changed");

  const tap = () => {
    const t = performance.now();
    const recent = [...taps.filter((x) => t - x < 3000), t];
    setTaps(recent);
    const bpm = tapTempo(recent);
    if (bpm) setBpm(bpm);
  };

  const askDelete = () =>
    void confirm({
      title: `Delete “${song.title}”?`,
      body: <p className="note">It's taken out of the library. You can undo this straight after.</p>,
      ok: "Delete song",
      danger: true,
    }).then((yes) => yes && onDelete());

  const status = counting ? `Count-in, beat ${beat + 1}` : now ? song.sections.find((x) => x.id === song.order[now.order])?.label : "";

  return (
    <main className={`main${playing ? " playing" : ""}`}>
      <header className="song-head">
        <div className="title-block">
          {menuButton}
          <div>
            <h1>{song.title}</h1>
            <div className="by">{song.artist || "Unknown artist"}</div>
          </div>
        </div>
        <div className="controls head-controls">
          <label className="fact" data-tip="Play it in another key: every chord moves with it" data-key="[ ]">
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
          {!playing && (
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
                    placeholder="–"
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
                </span>
              </div>
              <label className="fact">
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
              <button className="fact-btn" onClick={tap} data-tip="Tap along in time to set the tempo">
                <span>Set tempo</span>
                Tap
              </button>
            </>
          )}
          <div className={`beats${playing ? " live" : ""}`} aria-hidden="true">
            {Array.from({ length: song.beats }, (_, i) => (
              <i key={i} className={`${beat === i ? "on" : ""}${i === 0 ? " one" : ""}`} />
            ))}
          </div>
          <span className="count-in" aria-hidden="true">
            {counting ? `Count-in ${beat + 1}` : ""}
          </span>
          <span className="sr-only" role="status">
            {status}
          </span>
          <button
            className={`btn play${playing ? " stop" : ""}`}
            disabled={!song.bpm}
            onClick={toggle}
            data-tip={
              song.bpm ? (playing ? "Stop, and leave full screen" : "Play along, full screen, from this section") : "Set a tempo to play"
            }
            data-key={song.bpm ? "Space" : undefined}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              {playing ? (
                <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
              ) : (
                <path d="M5 3.2v9.6L13 8z" fill="currentColor" />
              )}
            </svg>
            {playing ? "Stop" : "Play"}
          </button>
          {playing && next && (
            <button className="btn ghost next-song" onClick={next.open} data-tip="The next song in today's set">
              Next: {next.title}
            </button>
          )}
          {!playing && <div className="top-actions">{actions}</div>}
        </div>
      </header>
      <RouteMap
        addAt={addAt}
        song={song}
        current={current}
        pulse={playing && beat === 0}
        compact={playing}
        progress={progress}
        onSelect={setCurrent}
        onOrder={(order, label, announce) => onChange({ ...song, order }, label, announce)}
      />
      {!playing && (
        <div className="controls sheet-tools">
          <button
            className={`btn small${click ? "" : " ghost"}`}
            onClick={() => setClick((c) => !c)}
            aria-pressed={click}
            data-tip={click ? "Turn the beat's sound off" : "Hear a click on every beat as it plays"}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="ico">
              <path d="M2.5 6h2.5l3.5-3v10L5 10H2.5z" fill="currentColor" />
              {click ? (
                <path
                  d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.6a6 6 0 0 1 0 8.8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              ) : (
                <path d="M11 6l3.5 4M14.5 6L11 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              )}
            </svg>
            Sound {click ? "on" : "off"}
          </button>
          <button
            className={`btn small${editing ? "" : " ghost"}`}
            onClick={() => setEditing((v) => !v)}
            aria-pressed={editing}
            data-tip={editing ? "Stop editing chords" : "Click a letter to add a chord, or a chord to change it"}
          >
            {editing ? "Done editing" : "Edit chords"}
          </button>
          <span className="segmented" role="group" aria-label="Text size">
            <button onClick={() => setSize((x) => Math.max(16, x - 2))} aria-label="Smaller words" data-tip="Smaller words">
              A−
            </button>
            <button onClick={() => setSize((x) => Math.min(44, x + 2))} aria-label="Larger words" data-tip="Larger words">
              A+
            </button>
          </span>
          <button
            className="btn ghost small"
            onClick={(e) => setAddAt({ ...below(e.currentTarget), n: (addAt?.n ?? 0) + 1 })}
            data-tip="Play a section again"
          >
            Add a section
          </button>
          <span style={{ flex: 1 }} />
          <button
            className="icon-btn"
            aria-label="More"
            aria-haspopup="menu"
            data-tip="More"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMore({ x: r.right - 220, y: r.bottom + 6 });
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="5" cy="12" r="2" fill="currentColor" />
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <circle cx="19" cy="12" r="2" fill="currentColor" />
            </svg>
          </button>
          {more && (
            <Menu
              x={more.x}
              y={more.y}
              label="More"
              onClose={() => setMore(null)}
              items={[
                { label: inSet ? "Take out of today's set" : "Add to today's set", onSelect: onToggleSet },
                { separator: true },
                { label: "Delete song…", danger: true, onSelect: askDelete },
              ]}
            />
          )}
        </div>
      )}
      {song.order.length ? (
        <Sheet
          song={song}
          current={current}
          now={now}
          editing={editing}
          size={playing ? size + 6 : size}
          fit={playing}
          onChange={(s, label, announce) => onChange(s, label, announce)}
          onCurrent={setCurrent}
        />
      ) : (
        <div className="empty">This song has no sections in its order. Use Add a section to put one back.</div>
      )}
    </main>
  );
}
