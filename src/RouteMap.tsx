// The arrangement drawn as a metro line: each time a section is played is a station, at the height of its
// kind's line. Drag a station along the line to move it, or down off the line to take it out.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { KIND_NAMES, type Section, type SectionKind, type Song } from "./song";

export const KIND_COLOUR: Record<SectionKind, string> = {
  verse: "var(--verse)",
  chorus: "var(--chorus)",
  bridge: "var(--bridge)",
  pre: "var(--pre)",
  intro: "var(--other)",
  outro: "var(--other)",
  tag: "var(--other)",
  other: "var(--other)",
};
export const KIND_INK: Record<SectionKind, string> = {
  verse: "var(--verse-ink)",
  chorus: "var(--chorus-ink)",
  bridge: "var(--bridge-ink)",
  pre: "var(--pre-ink)",
  intro: "var(--other-ink)",
  outro: "var(--other-ink)",
  tag: "var(--other-ink)",
  other: "var(--other-ink)",
};

// Choruses run along the top, bridges and pre-choruses through the middle, verses and the rest along the bottom.
const ROW: Record<SectionKind, number> = { chorus: 46, bridge: 72, pre: 72, verse: 98, intro: 98, outro: 98, tag: 98, other: 98 };
const PAD = 56;
const MIN_STEP = 96;
const REMOVE_DY = 56;

type Props = {
  /** Bumped by the Add a section button outside the map, to open its menu. */
  addRequest: number;
  song: Song;
  current: number;
  pulse: boolean;
  onSelect: (index: number) => void;
  onOrder: (order: string[]) => void;
};

type Drag = { from: number; to: number; startX: number; startY: number; dx: number; dy: number; moved: boolean };

function path(points: { x: number; y: number }[], step: number): string[] {
  // Each station owns the line from halfway back to halfway on, changing height on a 45° diagonal.
  return points.map((p, i) => {
    const prev = points[i - 1];
    const next = points[i + 1];
    const half = step / 2;
    let d = "";
    if (prev) {
      const dy = p.y - prev.y;
      const mid = p.x - half;
      if (dy) d += `M${mid} ${prev.y + dy / 2} L${mid + Math.abs(dy) / 2} ${p.y} `;
      else d += `M${mid} ${p.y} `;
    } else d += `M${p.x - 18} ${p.y} `;
    d += `L${p.x} ${p.y} `;
    if (next) {
      const dy = next.y - p.y;
      const mid = p.x + half;
      if (dy) d += `L${mid - Math.abs(dy) / 2} ${p.y} L${mid} ${p.y + dy / 2}`;
      else d += `L${mid} ${p.y}`;
    } else d += `L${p.x + 18} ${p.y}`;
    return d;
  });
}

export function RouteMap({ addRequest, song, current, pulse, onSelect, onOrder }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; at: number | null } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (addRequest) setMenu({ x: Math.max(0, (box.current?.clientWidth ?? 400) - 230), y: 10, at: null });
  }, [addRequest]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => !(e.target as Element).closest(".menu") && setMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  const byId = new Map(song.sections.map((s) => [s.id, s]));
  const stops = song.order.map((id) => byId.get(id)).filter((s): s is Section => !!s);
  const n = stops.length;
  const step = Math.max(MIN_STEP, n > 1 ? (width - PAD * 2 - 60) / (n - 1) : 0);
  const inner = Math.max(width, PAD * 2 + 60 + step * Math.max(0, n - 1));

  // While dragging, the stations show the order they'd have if dropped now.
  const shown = stops.map((s, i) => ({ s, i }));
  if (drag && drag.moved && drag.dy < REMOVE_DY) {
    const moving = shown.splice(drag.from, 1)[0];
    shown.splice(drag.to, 0, moving);
  }
  const points = shown.map(({ s }, k) => ({ x: PAD + k * step, y: ROW[s.kind] }));
  const paths = path(points, step);

  const down = (e: React.PointerEvent, i: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = Math.max(0, e.clientY - drag.startY);
    const moved = drag.moved || Math.abs(dx) > 6 || dy > 12;
    const to = Math.min(n - 1, Math.max(0, Math.round(drag.from + dx / step)));
    setDrag({ ...drag, dx, dy, to, moved });
  };
  const up = (e: React.PointerEvent) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) {
      onSelect(d.from);
      return;
    }
    const order = [...song.order];
    if (d.dy >= REMOVE_DY) {
      order.splice(d.from, 1);
      onOrder(order);
      if (current >= order.length) onSelect(Math.max(0, order.length - 1));
      return;
    }
    const [id] = order.splice(d.from, 1);
    order.splice(d.to, 0, id);
    onOrder(order);
    if (d.from === current) onSelect(d.to);
    e.preventDefault();
  };
  const contextMenu = (e: React.MouseEvent, at: number | null) => {
    e.preventDefault();
    const r = box.current!.getBoundingClientRect();
    setMenu({ x: Math.min(e.clientX - r.left, r.width - 220), y: e.clientY - r.top, at });
  };

  const insert = (id: string, at: number | null) => {
    const order = [...song.order];
    order.splice(at === null ? order.length : at + 1, 0, id);
    onOrder(order);
    setMenu(null);
  };

  return (
    <div className="route" ref={box} onContextMenu={(e) => contextMenu(e, null)}>
      <div className="route-inner" style={{ width: inner }}>
        <svg width={inner} height={150} aria-hidden="true">
          {paths.map((d, k) => (
            <path
              key={k}
              d={d}
              fill="none"
              stroke={KIND_COLOUR[shown[k].s.kind]}
              strokeWidth={12}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
        {shown.map(({ s, i }, k) => {
          const dragging = drag?.from === i && drag.moved;
          const removing = dragging && drag.dy >= REMOVE_DY;
          const x = dragging ? PAD + drag.from * step + drag.dx : points[k].x;
          const y = dragging ? ROW[s.kind] + Math.min(drag.dy, 90) : points[k].y;
          const above = s.kind === "chorus";
          return (
            <button
              key={`${s.id}-${i}`}
              className={`station${i === current ? " now" : ""}${i === current && pulse ? " pulse" : ""}${dragging ? " dragging" : ""}${removing ? " removing" : ""}`}
              style={{ left: x, top: y }}
              aria-label={`${s.label}, ${KIND_NAMES[s.kind]}, position ${i + 1} of ${n}`}
              aria-current={i === current ? "step" : undefined}
              onPointerDown={(e) => down(e, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => setDrag(null)}
              onContextMenu={(e) => {
                e.stopPropagation();
                contextMenu(e, i);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  const to = i + (e.key === "ArrowLeft" ? -1 : 1);
                  if (to < 0 || to >= n) return;
                  const order = [...song.order];
                  [order[i], order[to]] = [order[to], order[i]];
                  onOrder(order);
                  onSelect(to);
                  e.preventDefault();
                } else if (e.key === "Backspace" || e.key === "Delete") {
                  onOrder(song.order.filter((_, j) => j !== i));
                }
              }}
            >
              <span className="disc" />
              <span className={`name ${above ? "above" : "below"}`} style={removing ? { color: "var(--danger)" } : undefined}>
                {removing ? "Release to take out" : s.label}
              </span>
            </button>
          );
        })}
      </div>
      {menu && (
        <div className="menu" style={{ left: menu.x, top: Math.min(menu.y, 40) }}>
          {song.sections.map((s) => (
            <button key={s.id} onClick={() => insert(s.id, menu.at)}>
              <span className="swatch" style={{ background: KIND_COLOUR[s.kind] }} />
              {menu.at === null ? "Play " : "Then "}
              {s.label}
            </button>
          ))}
          {menu.at !== null && (
            <>
              <hr />
              <button
                onClick={() => {
                  onOrder(song.order.filter((_, j) => j !== menu.at));
                  setMenu(null);
                }}
              >
                Take this one out
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
