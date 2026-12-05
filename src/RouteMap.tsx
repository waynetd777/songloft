// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The arrangement drawn as a metro line: each time a section is played is a station, at the height of its
// kind's line. Drag a station along the line to move it, or down into the drop zone to take it out.
// While the song plays, the map shrinks to a strip that shows where you are.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { KIND_NAMES, addSection, deleteSection, duplicateSection, shortLabel, type Section, type SectionKind, type Song } from "./song";
import { Menu, type MenuItem } from "./ui";
import { storage } from "./storage";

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
const ROW: Record<SectionKind, number> = { chorus: 0, bridge: 1, pre: 1, verse: 2, intro: 2, outro: 2, tag: 2, other: 2 };
const GAP = 28;
const PAD = 48;
const MIN_STEP = 76;
const ZONE = 56;
const LONG_PRESS_MS = 550;

type Props = {
  song: Song;
  current: number;
  pulse: boolean;
  /** The strip shown while playing. */
  compact: boolean;
  /** Only in edit mode can the stations be moved, taken out or added; otherwise a tap goes to one. */
  editing: boolean;
  /** The bar playing in the current section, while playing. */
  progress: { bar: number; bars: number } | null;
  /** A request from the Add a section button to open the add menu at a point. */
  addAt: { x: number; y: number; n: number } | null;
  onSelect: (index: number) => void;
  onOrder: (order: string[], label: string, announce?: boolean) => void;
  /** A change to the sections themselves: a copy, or one deleted. */
  onSong: (song: Song, label: string, announce?: boolean) => void;
  /** After a new, empty section is added: so its words can be typed. */
  onCreated?: () => void;
  /** The add menu that addAt opened is done with: whether a section was added, or it was left. */
  onAddDone?: (added: boolean) => void;
};

const HINT_KEY = "songloft.hint.route";

type Drag = { from: number; to: number; startX: number; startY: number; dx: number; dy: number; moved: boolean; removing: boolean };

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
    } else d += `M${p.x} ${p.y} `;
    d += `L${p.x} ${p.y} `;
    if (next) {
      const dy = next.y - p.y;
      const mid = p.x + half;
      if (dy) d += `L${mid - Math.abs(dy) / 2} ${p.y} L${mid} ${p.y + dy / 2}`;
      else d += `L${mid} ${p.y}`;
    }
    return d;
  });
}

export function RouteMap({
  song,
  current,
  pulse,
  compact,
  editing,
  progress,
  addAt,
  onSelect,
  onOrder,
  onSong,
  onCreated,
  onAddDone,
}: Props) {
  const [naming, setNaming] = useState<{ x: number; y: number; at: number | null } | null>(null);
  // A line under the map says the stops drag, until the first time one has been dragged.
  const [hint, setHint] = useState(() => storage.getItem(HINT_KEY) !== "done");
  const learnt = () => {
    if (!hint) return;
    storage.setItem(HINT_KEY, "done");
    setHint(false);
  };
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  // The drag lives in a ref as well as state: pointer events can arrive before React has re-rendered,
  // and must see the drag as it is now (or gone), never a stale copy.
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const [menu, setMenu] = useState<{ x: number; y: number; at: number | null } | null>(null);
  const press = useRef(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Adding from the Add a section button: open until a section is added, or the menu (or the new
  // section's name box) is left, which is told once.
  const adding = useRef(false);
  const namingNew = useRef(false);
  const finishAdd = (added: boolean) => {
    namingNew.current = false;
    if (!adding.current) return;
    adding.current = false;
    onAddDone?.(added);
  };
  useEffect(() => {
    if (!addAt) return;
    adding.current = true;
    setMenu({ x: addAt.x, y: addAt.y, at: null });
  }, [addAt]);

  const byId = new Map(song.sections.map((s) => [s.id, s]));
  const stops = song.order.map((id) => byId.get(id)).filter((s): s is Section => !!s);
  const n = stops.length;
  const pad = compact ? 36 : PAD;
  const step = n > 1 ? Math.max(compact ? 24 : MIN_STEP, (width - pad * 2) / (n - 1)) : 0;
  const inner = Math.max(width, pad * 2 + step * Math.max(0, n - 1));

  // Only the lines the song uses take up height; labels sit above the top line and below the others.
  const rows = stops.map((s) => ROW[s.kind]);
  const minRow = Math.min(...rows, 2);
  const maxRow = Math.max(...rows, minRow);
  const gap = compact ? 9 : GAP;
  const top = compact ? 22 : minRow === 0 ? 50 : 26;
  const yOf = (k: SectionKind) => top + (ROW[k] - minRow) * gap;
  const lineBottom = top + (maxRow - minRow) * gap;
  const height = compact ? lineBottom + 48 : lineBottom + (stops.some((s) => s.kind !== "chorus") ? 56 : 30);

  // While dragging, the stations show the order they'd have if dropped now.
  const shown = stops.map((s, i) => ({ s, i }));
  if (drag && drag.moved && !drag.removing) {
    const moving = shown.splice(drag.from, 1)[0];
    shown.splice(drag.to, 0, moving);
  }
  const points = shown.map(({ s }, k) => ({ x: pad + k * step, y: yOf(s.kind) }));
  const paths = path(points, step);

  const remove = (i: number) => {
    const order = song.order.filter((_, j) => j !== i);
    onOrder(order, `${stops[i].label} taken out`, true);
    // The stop that was current stays current when one before it goes.
    if (i < current) onSelect(current - 1);
    else if (current >= order.length) onSelect(Math.max(0, order.length - 1));
  };
  const swap = (i: number, to: number) => {
    if (to < 0 || to >= n) return;
    const order = [...song.order];
    const [id] = order.splice(i, 1);
    order.splice(to, 0, id);
    onOrder(order, "Order changed");
    if (i === current) onSelect(to);
    else if (i < current && to >= current) onSelect(current - 1);
    else if (i > current && to <= current) onSelect(current + 1);
  };

  const down = (e: React.PointerEvent, i: number) => {
    if (e.button !== 0 || compact || !editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false, removing: false });
    // A long press on a touch screen opens the station's menu, as a right-click does.
    clearTimeout(press.current);
    if (e.pointerType !== "mouse") {
      const { clientX: x, clientY: y } = e;
      press.current = window.setTimeout(() => {
        if (dragRef.current && !dragRef.current.moved) {
          setDrag(null);
          setMenu({ x, y, at: i });
        }
      }, LONG_PRESS_MS);
    }
  };
  const move = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !e.buttons) return;
    const dx = e.clientX - d.startX;
    const dy = Math.max(0, e.clientY - d.startY);
    const moved = d.moved || Math.abs(dx) > 6 || dy > 10;
    if (moved) clearTimeout(press.current);
    const to = Math.min(n - 1, Math.max(0, Math.round(d.from + dx / (step || 1))));
    const rect = box.current!.getBoundingClientRect();
    const removing = moved && e.clientY - rect.top > height - 4;
    setDrag({ ...d, dx, dy, to, moved, removing });
  };
  const up = () => {
    clearTimeout(press.current);
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (!d.moved) return onSelect(d.from);
    learnt();
    if (d.removing) return remove(d.from);
    if (d.to !== d.from) swap(d.from, d.to);
  };
  const cancel = () => {
    clearTimeout(press.current);
    setDrag(null);
  };

  const menuItems = (at: number | null): MenuItem[] => {
    const insert = (id: string) => {
      const order = [...song.order];
      order.splice(at === null ? order.length : at + 1, 0, id);
      onOrder(order, "Section added");
      if (at !== null && at < current) onSelect(current + 1);
      finishAdd(true);
    };
    const items: MenuItem[] = [{ heading: at === null ? "Play again at the end" : "Then play" }];
    for (const s of song.sections) items.push({ label: s.label, swatch: KIND_COLOUR[s.kind], onSelect: () => insert(s.id) });
    items.push({
      label: "New section…",
      onSelect: () => {
        if (!menu) return;
        namingNew.current = true;
        setNaming({ x: menu.x, y: menu.y, at });
      },
    });
    if (at !== null) {
      items.push({ separator: true });
      if (at > 0) items.push({ label: "Move earlier", hint: "←", onSelect: () => swap(at, at - 1) });
      if (at < n - 1) items.push({ label: "Move later", hint: "→", onSelect: () => swap(at, at + 1) });
      items.push({ label: "Take this one out", hint: "⌫", onSelect: () => remove(at) });
      const sec = stops[at];
      const times = song.order.filter((id) => id === sec.id).length;
      items.push({ separator: true });
      items.push({
        label: "Copy as a new section",
        onSelect: () => {
          onSong(duplicateSection(song, sec.id, at), "Section copied");
          onSelect(at + 1);
        },
      });
      items.push({
        label: `Delete ${sec.label}${times > 1 ? ` (all ${times} times)` : ""}`,
        danger: true,
        onSelect: () => {
          const next = deleteSection(song, sec.id);
          onSong(next, `${sec.label} deleted`, true);
          onSelect(Math.max(0, Math.min(current, next.order.length - 1)));
        },
      });
    }
    return items;
  };

  const removingNow = drag?.moved && drag.removing;

  return (
    <div
      className={`route${compact ? " compact" : ""}${editing ? " editing" : ""}${drag?.moved ? " dragging" : ""}`}
      ref={box}
      role="group"
      aria-label={`Song order: ${stops.map((s) => s.label).join(", ")}`}
      onContextMenu={(e) => {
        if (compact || !editing) return;
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY, at: null });
      }}
    >
      <div className="route-inner" style={{ width: inner, height: height + (drag?.moved ? ZONE : 0) }}>
        <svg width={inner} height={height} aria-hidden="true">
          {paths.map((d, k) => (
            <path
              key={k}
              d={d}
              fill="none"
              stroke={KIND_COLOUR[shown[k].s.kind]}
              strokeWidth={compact ? 6 : 12}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
        {shown.map(({ s, i }, k) => {
          const dragging = drag?.from === i && drag.moved;
          const removing = dragging && drag.removing;
          const x = dragging ? pad + drag.from * step + drag.dx : points[k].x;
          const y = dragging ? yOf(s.kind) + Math.min(drag.dy, height + ZONE - yOf(s.kind) - 24) : points[k].y;
          const above = s.kind === "chorus";
          const isNow = i === current;
          const label = isNow && progress ? `${s.label} · bar ${progress.bar} of ${progress.bars}` : s.label;
          // While playing, the current station also names the next stop, as a train's display does.
          const nextStop = compact && isNow ? stops[i + 1] : undefined;
          // A long label near either end of the strip lines up with that end, so it isn't cut off.
          const edge =
            compact && isNow
              ? x < 170
                ? " start"
                : inner - x < 170
                  ? " end"
                  : ""
              : k === 0 && n > 1
                ? " start"
                : k === n - 1 && n > 1
                  ? " end"
                  : "";
          return (
            <button
              key={`${s.id}-${i}`}
              className={`station${isNow ? " now" : ""}${isNow && pulse ? " pulse" : ""}${dragging ? " dragging" : ""}${removing ? " removing" : ""}`}
              style={{ left: x, top: y, ["--line" as string]: KIND_COLOUR[s.kind] }}
              tabIndex={compact ? -1 : 0}
              aria-label={`${s.label}, ${KIND_NAMES[s.kind]}, ${i + 1} of ${n}`}
              aria-current={isNow ? "step" : undefined}
              data-tip={
                compact || drag || !editing
                  ? undefined
                  : "Drag to move it, or down to take it out. With the keys, ← and → move it. Right-click for more."
              }
              // the tip goes on the side away from the station's name, so the name stays readable
              data-tip-place={above && !compact ? "below" : "above"}
              onPointerDown={(e) => down(e, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={cancel}
              onLostPointerCapture={() => dragRef.current && up()}
              onClick={!editing ? () => onSelect(i) : undefined}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!compact && editing) setMenu({ x: e.clientX, y: e.clientY, at: i });
              }}
              onKeyDown={(e) => {
                if (!editing) return;
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  const to = i + (e.key === "ArrowLeft" ? -1 : 1);
                  swap(i, to);
                  // The stop keeps the focus in its new place, so the arrows can go on moving it.
                  const line = e.currentTarget.parentElement;
                  requestAnimationFrame(() => line?.querySelectorAll<HTMLElement>(".station")[to]?.focus());
                } else if (e.key === "Backspace" || e.key === "Delete") {
                  e.preventDefault();
                  remove(i);
                } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ x: r.left, y: r.bottom + 8, at: i });
                }
              }}
            >
              <span className="disc">{compact ? null : shortLabel(s)}</span>
              {(!compact || isNow) && (
                // Labels at the ends of the line line up with the end, so they're never cut off.
                <span className={`name ${above && !compact ? "above" : "below"}${edge}`}>
                  {label}
                  {nextStop && (
                    <span className="next-stop">
                      {" · Next: "}
                      <b style={{ color: KIND_INK[nextStop.kind] }}>{nextStop.label}</b>
                    </span>
                  )}
                  {compact && isNow && !nextStop && <span className="next-stop"> · Last</span>}
                </span>
              )}
            </button>
          );
        })}
        {drag?.moved && (
          <div className={`drop-zone${removingNow ? " over" : ""}`} style={{ top: height }}>
            {removingNow ? "Let go to take it out" : "Drag here to take it out"}
          </div>
        )}
      </div>
      {hint && !compact && editing && n > 1 && (
        <p className="route-hint">
          Drag a stop along the line to change the order. <span className="fine">Right-click it</span>
          <span className="coarse">Press and hold it</span> to copy or delete its section.
        </p>
      )}
      {naming && (
        <NamePopover
          x={naming.x}
          y={naming.y}
          suggest={song.sections.length ? "Bridge 2" : "Verse 1"}
          onClose={() => {
            setNaming(null);
            finishAdd(false);
          }}
          onSave={(name) => {
            const next = addSection(song, name, naming.at);
            onSong(next, `${name} added`);
            onSelect(naming.at === null ? next.order.length - 1 : naming.at + 1);
            setNaming(null);
            onCreated?.();
            finishAdd(true);
          }}
        />
      )}
      {menu && (
        <Menu
          x={menu.x}
          y={menu.y}
          label={menu.at === null ? "Add a section" : `${stops[menu.at]?.label ?? "Section"}`}
          items={menuItems(menu.at)}
          onClose={() => {
            setMenu(null);
            // a choice in the menu runs just after it closes: wait for it before calling the menu left
            window.setTimeout(() => !namingNew.current && finishAdd(false), 0);
          }}
        />
      )}
    </div>
  );
}

/** Names a new section: typed, then Add or Enter; Esc or a press outside leaves it. */
function NamePopover({
  x,
  y,
  suggest,
  onClose,
  onSave,
}: {
  x: number;
  y: number;
  suggest: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [onClose]);
  const save = () => name.trim() && onSave(name.trim());
  return (
    <div
      className="popover name-pop"
      ref={box}
      role="dialog"
      aria-label="New section"
      style={{ left: Math.max(8, Math.min(x, window.innerWidth - 330)), top: Math.max(8, Math.min(y, window.innerHeight - 80)) }}
    >
      <input
        autoFocus
        value={name}
        placeholder={`Name, like ${suggest}`}
        aria-label="The new section's name"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <button className="btn small" disabled={!name.trim()} onClick={save}>
        Add
      </button>
    </div>
  );
}
