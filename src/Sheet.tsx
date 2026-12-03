// The song's words with their chords, in playing order. Drag a chord to another syllable (on any line);
// with Edit chords on, click a letter to add one. Click a chord to change or remove it.
import { useEffect, useRef, useState } from "react";
import { transposeChord, transposeKey } from "./chords";
import { KIND_COLOUR, KIND_INK } from "./RouteMap";
import { uid, type Line, type Placed, type Section, type Song } from "./song";
import type { Moment } from "./timeline";

type Spot = { section: string; line: number; at: number };
type Props = {
  song: Song;
  current: number;
  /** The chord (or line) playing now, while the song plays. */
  now: Moment | null;
  editing: boolean;
  size: number;
  onChange: (song: Song) => void;
  onCurrent: (i: number) => void;
};

const TAIL = 6; // spaces after the words, so a chord can go past the last syllable

function segments(line: Line) {
  const chords = [...line.chords].sort((a, b) => a.at - b.at);
  const end = Math.max(line.text.length, ...chords.map((c) => c.at + 1)) + TAIL;
  const text = line.text.padEnd(end, " ");
  const cuts = [0, ...chords.map((c) => c.at)].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
  return cuts.map((start, k) => ({
    start,
    end: cuts[k + 1] ?? end,
    text,
    chords: chords.filter((c) => c.at === start),
  }));
}

function spotAt(x: number, y: number): Spot | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const ch = (el as HTMLElement).closest?.("[data-at]") as HTMLElement | null;
    if (ch) {
      const line = ch.closest("[data-line]") as HTMLElement;
      return { section: line.dataset.section!, line: Number(line.dataset.line), at: Number(ch.dataset.at) };
    }
  }
  return null;
}

/** The letter under a point on the chord row: looked up just below it, on the words. */
function spotBelow(x: number, y: number): Spot | null {
  return spotAt(x, y) ?? spotAt(x, y + 22) ?? spotAt(x, y + 36);
}

export function Sheet({ song, current, now, editing, size, onChange, onCurrent }: Props) {
  const played = transposeKey(song.key, song.transpose);
  const show = (c: string) => transposeChord(c, song.transpose, song.key);
  const toOriginal = (c: string) => transposeChord(c, -song.transpose, played);

  const [drag, setDrag] = useState<{
    id: string;
    label: string;
    x: number;
    y: number;
    moved: boolean;
    startX: number;
    startY: number;
  } | null>(null);
  const [target, setTarget] = useState<Spot | null>(null);
  const [pop, setPop] = useState<{ x: number; y: number; spot: Spot; id: string | null; value: string } | null>(null);
  const refs = useRef<(HTMLElement | null)[]>([]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!now) refs.current[current]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [current, now]);

  // While playing, the line being played is kept in the upper part of the screen.
  const nowOrder = now?.order;
  const nowLine = now?.line;
  useEffect(() => {
    if (nowOrder === undefined || !box.current) return;
    const el = box.current.querySelector(`[data-occ="${nowOrder}"][data-line="${nowLine}"]`) as HTMLElement | null;
    if (!el) return;
    const view = box.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top = r.top - view.top;
    if (top < view.height * 0.12 || r.bottom - view.top > view.height * 0.55) {
      box.current.scrollTo({ top: box.current.scrollTop + top - view.height * 0.25, behavior: "smooth" });
    }
  }, [nowOrder, nowLine]);

  const byId = new Map(song.sections.map((s) => [s.id, s]));
  const seen = new Set<string>();

  const edit = (fn: (sections: Section[]) => Section[]) => onChange({ ...song, sections: fn(song.sections) });

  const moveChord = (id: string, to: Spot) =>
    edit((sections) => {
      let chord: Placed | null = null;
      const lifted = sections.map((s) => ({
        ...s,
        lines: s.lines.map((l) => {
          const found = l.chords.find((c) => c.id === id);
          if (!found) return l;
          chord = found;
          return { ...l, chords: l.chords.filter((c) => c.id !== id) };
        }),
      }));
      if (!chord) return sections;
      const moved: Placed = { ...(chord as Placed), at: to.at };
      return lifted.map((s) =>
        s.id !== to.section
          ? s
          : {
              ...s,
              lines: s.lines.map((l, i) => (i === to.line ? { ...l, chords: [...l.chords.filter((c) => c.at !== to.at), moved] } : l)),
            },
      );
    });

  const setChord = (spot: Spot, id: string | null, value: string) =>
    edit((sections) =>
      sections.map((s) =>
        s.id !== spot.section
          ? s
          : {
              ...s,
              lines: s.lines.map((l, i) => {
                if (i !== spot.line) return l;
                const rest = l.chords.filter((c) => c.id !== id && (id !== null || c.at !== spot.at));
                return {
                  ...l,
                  chords: value.trim() ? [...rest, { id: id ?? uid("c"), at: spot.at, chord: toOriginal(value.trim()) }] : rest,
                };
              }),
            },
      ),
    );

  const chordDown = (e: React.PointerEvent, c: Placed) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: c.id, label: show(c.chord), x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false });
  };
  const chordMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
    if (moved) setTarget(spotBelow(e.clientX, e.clientY));
  };
  const chordUp = (e: React.PointerEvent, c: Placed, spot: Spot) => {
    const d = drag;
    setDrag(null);
    setTarget(null);
    if (!d) return;
    if (!d.moved) {
      setPop({ x: e.clientX, y: e.clientY, spot: { ...spot, at: c.at }, id: c.id, value: show(c.chord) });
      return;
    }
    const to = spotBelow(e.clientX, e.clientY);
    if (to) moveChord(c.id, to);
  };

  return (
    <div
      ref={box}
      className={`sheet${editing ? " editing" : ""}${drag?.moved ? " dragging" : ""}${now ? " following" : ""}`}
      style={{ ["--lyric-size" as string]: `${size}px` }}
    >
      <div className="sheet-cols">
        {song.order.map((id, i) => {
          const s = byId.get(id);
          if (!s) return null;
          const repeat = seen.has(id);
          seen.add(id);
          return (
            <section
              key={`${id}-${i}`}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className={`sec${i === current ? " now" : ""}${repeat ? " repeat" : ""}`}
              style={{ ["--ink" as string]: KIND_INK[s.kind] }}
              onClick={() => onCurrent(i)}
            >
              <div className="sec-label">
                <i style={{ background: KIND_COLOUR[s.kind] }} />
                {s.label}
                {repeat ? " (again)" : ""}
              </div>
              <div className="lines">
                {s.lines.map((line, li) => (
                  <div
                    className={`line${now?.order === i && now.line === li ? " playing" : ""}`}
                    key={li}
                    data-section={s.id}
                    data-line={li}
                    data-occ={i}
                  >
                    {segments(line).map((seg) => (
                      <span className="seg" key={seg.start}>
                        <span className="chord-row">
                          {seg.chords.length ? (
                            seg.chords.map((c) => (
                              <span
                                key={c.id}
                                className={`chord${drag?.id === c.id && drag.moved ? " lifted" : ""}${now?.order === i && now.chord === c.id ? " playing" : ""}`}
                                onPointerDown={(e) => chordDown(e, c)}
                                onPointerMove={chordMove}
                                onPointerUp={(e) => chordUp(e, c, { section: s.id, line: li, at: c.at })}
                                onPointerCancel={() => setDrag(null)}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {show(c.chord)}
                              </span>
                            ))
                          ) : (
                            <span className="chord" />
                          )}
                        </span>
                        <span>
                          {[...seg.text.slice(seg.start, seg.end)].map((ch, k) => {
                            const at = seg.start + k;
                            const isTarget = target && target.section === s.id && target.line === li && target.at === at;
                            return (
                              <span
                                key={k}
                                className={`ch${isTarget ? " target" : ""}`}
                                data-at={at}
                                onClick={(e) => {
                                  if (!editing) return;
                                  e.stopPropagation();
                                  setPop({ x: e.clientX, y: e.clientY, spot: { section: s.id, line: li, at }, id: null, value: "" });
                                }}
                              >
                                {ch}
                              </span>
                            );
                          })}
                        </span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {drag?.moved && (
        <div className="ghost-chord" style={{ left: drag.x, top: drag.y }}>
          {drag.label}
        </div>
      )}
      {pop && <ChordPopover pop={pop} onClose={() => setPop(null)} onSave={(v) => (setChord(pop.spot, pop.id, v), setPop(null))} />}
    </div>
  );
}

function ChordPopover({
  pop,
  onClose,
  onSave,
}: {
  pop: { x: number; y: number; id: string | null; value: string };
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(pop.value);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [onClose]);
  return (
    <div className="popover" ref={box} style={{ left: Math.min(pop.x - 20, window.innerWidth - 300), top: pop.y + 16 }}>
      <input
        autoFocus
        value={value}
        placeholder="Chord"
        aria-label="Chord"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSave(value);
          if (e.key === "Escape") onClose();
        }}
      />
      <button className="btn small" onClick={() => onSave(value)}>
        {pop.id ? "Change" : "Add"}
      </button>
      {pop.id && (
        <button className="btn ghost small" onClick={() => onSave("")}>
          Remove
        </button>
      )}
    </div>
  );
}
