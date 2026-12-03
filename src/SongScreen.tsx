// One song: its key and tempo, the route of its arrangement, and the sheet.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { interval, KEYS, parseKey, transposeKey } from "./chords";
import { tapTempo, useMetronome } from "./metronome";
import { RouteMap } from "./RouteMap";
import { Sheet } from "./Sheet";
import type { Song } from "./song";
import { momentAt, startOf, timeline } from "./timeline";
import { useConfirm } from "./ui";

type Props = { song: Song; onChange: (song: Song) => void; onDelete: () => void; menuButton: React.ReactNode };

export function SongScreen({ song, onChange, onDelete, menuButton }: Props) {
  const confirm = useConfirm();
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [click, setClick] = useState(false);
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useState(25);
  const [taps, setTaps] = useState<number[]>([]);
  const [addRequest, setAddRequest] = useState(0);
  const [startBeat, setStartBeat] = useState(0);
  const count = useMetronome(song.bpm, song.beats, playing, click);
  const beat = count < 0 ? -1 : count % song.beats;

  // Where the song is: the first bar is a count-in, then each chord takes its bar.
  const moments = useMemo(() => timeline(song), [song]);
  const counting = playing && count < song.beats;
  const now = playing && !counting ? momentAt(moments, startBeat + count - song.beats) : null;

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
  useEffect(() => {
    document.body.classList.toggle("stage", playing);
    return () => document.body.classList.remove("stage");
  }, [playing]);

  useEffect(() => {
    setCurrent(0);
    setPlaying(false);
    setEditing(false);
  }, [song.id]);

  // Space starts and stops the beat; the arrow keys go to the next or previous section.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " " && !t.closest("button")) {
        e.preventDefault();
        toggle();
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
  }, [song.order.length, toggle]);

  const minor = parseKey(song.key)?.minor ?? false;
  const played = transposeKey(song.key, song.transpose);
  const keyChoices = KEYS.map((k) => transposeKey(k + (minor ? "m" : ""), 0));
  const setKey = (k: string) => onChange({ ...song, transpose: interval(song.key, k) });

  const tap = () => {
    const now = performance.now();
    const recent = [...taps.filter((t) => now - t < 3000), now];
    setTaps(recent);
    const bpm = tapTempo(recent);
    if (bpm) onChange({ ...song, bpm });
  };

  return (
    <main className="main">
      <header className="song-head">
        <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          {menuButton}
          <div>
            <h1>{song.title}</h1>
            <div className="by">{song.artist || "Unknown artist"}</div>
          </div>
        </div>
        <div className="controls">
          <label className="fact" data-tip="Play it in another key: every chord moves with it">
            <span>Key</span>
            <select value={played} onChange={(e) => setKey(e.target.value)} aria-label="Key">
              {keyChoices.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn ghost"
            disabled={song.transpose === 0}
            data-tip={`The key it was written in`}
            onClick={() => onChange({ ...song, transpose: 0 })}
          >
            Back to {song.key}
          </button>
          <label className="fact" data-tip="Beats per minute">
            <span>Tempo</span>
            <input
              inputMode="numeric"
              value={song.bpm ?? ""}
              placeholder="–"
              aria-label="Tempo in beats per minute"
              onChange={(e) => onChange({ ...song, bpm: Math.min(300, parseInt(e.target.value) || 0) || null })}
            />
          </label>
          <label className="fact" data-tip="Beats in a bar">
            <span>Time</span>
            <select value={song.beats} onChange={(e) => onChange({ ...song, beats: Number(e.target.value) })} aria-label="Beats in a bar">
              {[2, 3, 4, 6].map((b) => (
                <option key={b} value={b}>
                  {b}/{b === 6 ? 8 : 4}
                </option>
              ))}
            </select>
          </label>
          <button className="btn ghost small" onClick={tap} data-tip="Tap along in time to set the tempo">
            Tap
          </button>
          <button
            className={`btn${playing ? " on" : ""}`}
            disabled={!song.bpm}
            onClick={toggle}
            data-tip={
              song.bpm ? (playing ? "Stop, and leave full screen" : "Play along, full screen, from this section") : "Set a tempo to play"
            }
            data-key={song.bpm ? "Space" : undefined}
          >
            {playing ? "Stop" : "Play"}
          </button>
          {counting && <span className="count-in">Count-in {beat + 1}</span>}
          <div className="beats" aria-hidden="true">
            {Array.from({ length: song.beats }, (_, i) => (
              <i key={i} className={`${beat === i ? "on" : ""}${i === 0 ? " one" : ""}`} />
            ))}
          </div>
        </div>
      </header>
      <RouteMap
        addRequest={addRequest}
        song={song}
        current={current}
        pulse={playing && beat === 0}
        onSelect={setCurrent}
        onOrder={(order) => onChange({ ...song, order })}
      />
      <div className="controls sheet-tools">
        <button
          className={`btn small${click ? " on" : " ghost"}`}
          onClick={() => setClick((c) => !c)}
          aria-pressed={click}
          data-tip="A click on every beat"
        >
          Click {click ? "on" : "off"}
        </button>
        <button
          className={`btn small${editing ? " on" : " ghost"}`}
          onClick={() => setEditing((v) => !v)}
          aria-pressed={editing}
          data-tip={editing ? "Stop editing chords" : "Click a syllable to add a chord, or a chord to change it"}
        >
          {editing ? "Done editing" : "Edit chords"}
        </button>
        <button
          className="btn ghost small"
          onClick={() => setSize((s) => Math.max(16, s - 2))}
          aria-label="Smaller text"
          data-tip="Smaller words"
        >
          A−
        </button>
        <button
          className="btn ghost small"
          onClick={() => setSize((s) => Math.min(44, s + 2))}
          aria-label="Larger text"
          data-tip="Larger words"
        >
          A+
        </button>
        <button className="btn ghost small" onClick={() => setAddRequest((n) => n + 1)} data-tip="Play a section again, or add a new one">
          Add a section
        </button>
        <span className="tools-hint">Drag a station to move it, or down to take it out. Drag a chord to move it.</span>
        <span style={{ flex: 1 }} />
        <button
          className="btn ghost small"
          style={{ color: "var(--danger)" }}
          data-tip="Remove it from this library"
          onClick={() =>
            void confirm({
              title: `Delete “${song.title}”?`,
              body: <p className="note">It goes from the library on this device. Its sections, chords and tempo can't be got back.</p>,
              ok: "Delete song",
              danger: true,
            }).then((yes) => yes && onDelete())
          }
        >
          Delete song
        </button>
      </div>
      {song.order.length ? (
        <Sheet
          song={song}
          current={current}
          now={now}
          editing={editing}
          size={playing ? size + 6 : size}
          onChange={onChange}
          onCurrent={setCurrent}
        />
      ) : (
        <div className="empty">This song has no sections in its order. Use Add a section on the route above.</div>
      )}
    </main>
  );
}
