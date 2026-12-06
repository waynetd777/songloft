// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The song's words with their chords, in playing order. With Edit on, drag a chord to another syllable
// (on any line) and click a letter to add one. Under a finger the chord and its letter can't be seen, so a
// magnifier above the finger shows the line with the chord where it would land. Past the words a line has
// wide places for chords, and anywhere beyond them is the next free one. Click a chord to change or remove it; with the keyboard,
// Tab to a chord, then the arrow keys move it, Enter changes it and Delete takes it out.
// With Edit on, the words can be changed too: a section's name, and each line's words (the pencil
// at its end); the chords stay over their syllables. Enter goes on to the next line, or a new one at the end.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { transposeChord, transposeKey } from "./chords";
import { KIND_INK } from "./RouteMap";
import {
  chordLengths,
  deleteSection,
  deleteLine,
  duplicateLine,
  moveLine,
  duplicateSection,
  kindOf,
  retext,
  uid,
  type Line,
  type Placed,
  type Section,
  type Song,
} from "./song";
import type { Moment } from "./timeline";
import { useAutoscroll } from "./autoscroll";
import { Menu, TextInput } from "./ui";

type Spot = { section: string; line: number; at: number };
type Props = {
  song: Song;
  current: number;
  /** The chord (or line) playing now, while the song plays. */
  now: Moment | null;
  editing: boolean;
  size: number;
  /** On the stage (playing or full screen): one column, so the sheet reads straight down. */
  oneColumn: boolean;
  onChange: (song: Song, label: string, announce?: boolean) => void;
  onCurrent: (i: number) => void;
  /** How it follows while playing: the chord lit, or the line lit, a line at a time; or nothing lit and
   *  the words gliding up at the song's pace. */
  follow: Follow;
  /** Gliding now: playing, past the count-in, set to glide. */
  glide: boolean;
  /** The note being written or changed (from edit mode, or More's Add a note). */
  noting: boolean;
  onNoting: (on: boolean) => void;
  /** Under the last line, when reading: the songs before and after this one. */
  foot?: React.ReactNode;
};

export type Follow = "chords" | "lines" | "glide";
const GLIDE = { running: true, speed: 1 };

const TAIL = 6; // spaces after the words, so a chord can go past the last syllable
const SLOTS = 16; // a line of chords only: at least this many places to put one

/** `tail` is the first place past the line's words (none on a line of chords only: its places are all alike). */
type Seg = { start: number; end: number; text: string; chords: Placed[]; tail: number };

/** A line cut into words, and each word into pieces at its chords. A long line wraps between words,
 *  so a chord always stays over its syllable and a word is never split across lines. */
function words(line: Line, editing: boolean): Seg[][] {
  const chords = [...line.chords].sort((a, b) => a.at - b.at);
  // the empty places after the last chord are only for putting one there, so only edit mode has them
  const room = Math.max(line.text.length, ...chords.map((c) => c.at + 1)) + (editing ? TAIL : 0);
  const end = line.text.trim() ? room : Math.max(room, SLOTS);
  const text = line.text.padEnd(end, " ");
  const tail = line.text.trim() ? line.text.trimEnd().length : Infinity;
  const starts = new Set([0]);
  for (let i = 1; i < end; i++) if (text[i] !== " " && text[i - 1] === " ") starts.add(i);
  const cuts = [...new Set([...starts, ...chords.map((c) => c.at)])].sort((a, b) => a - b);
  const out: Seg[][] = [];
  cuts.forEach((start, k) => {
    const seg = { start, end: cuts[k + 1] ?? end, text, chords: chords.filter((c) => c.at === start), tail };
    if (starts.has(start) || !out.length) out.push([seg]);
    else out[out.length - 1].push(seg);
  });
  return out;
}

/** The longest line, in characters, for deciding whether two columns fit. */
function longest(song: Song): number {
  let n = 12;
  for (const s of song.sections) for (const l of s.lines) n = Math.max(n, l.text.trimEnd().length);
  return n;
}

/** Where a line's words end, and its first free place after them and after its last chord. */
function ends(line: Line): { tail: number; end: number } {
  const tail = line.text.trimEnd().length;
  return { tail, end: Math.max(tail, ...line.chords.map((c) => c.at + 1)) };
}

type Hit = { spot: Spot; el: HTMLElement };

function letterAt(x: number, y: number): Hit | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const ch = (el as HTMLElement).closest?.("[data-at]") as HTMLElement | null;
    const line = ch?.closest("[data-line]") as HTMLElement | null;
    if (ch && line) return { spot: { section: line.dataset.section!, line: Number(line.dataset.line), at: Number(ch.dataset.at) }, el: ch };
  }
  return null;
}

/** The place for a chord at a point: the letter there, or just below it (the point is often on the
 *  chord row). Off the letters but on a line, the nearest letter of that row; past the line's last
 *  place, its first free one after the words. `size` is the words' size. */
function spotAt(x: number, y: number, size: number): Hit | null {
  const hit = letterAt(x, y) ?? letterAt(x, y + size * 0.9) ?? letterAt(x, y + size * 1.5);
  if (hit) return hit;
  let line: HTMLElement | null = null;
  for (const el of document.elementsFromPoint(x, y)) if ((line = (el as HTMLElement).closest?.(".line[data-line]") ?? null)) break;
  if (!line) return null;
  let best: HTMLElement | null = null;
  let gap = Infinity;
  let past = false;
  for (const ch of line.querySelectorAll<HTMLElement>("[data-at]")) {
    const r = ch.getBoundingClientRect();
    if (y < r.top - size * 1.3 || y > r.bottom) continue;
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < gap) [best, gap, past] = [ch, d, x > r.right];
  }
  if (!best) return null;
  const end = Number(line.dataset.end);
  let at = Number(best.dataset.at);
  if (past && at >= end) {
    at = end;
    best = line.querySelector<HTMLElement>(`[data-at="${at}"]`) ?? best;
  }
  return { spot: { section: line.dataset.section!, line: Number(line.dataset.line), at }, el: best };
}

export function Sheet({ song, current, now, editing, size, oneColumn, onChange, onCurrent, follow, glide, noting, onNoting, foot }: Props) {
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
    /** where the chord's own corner was when it was picked up: it moves by as much as the pointer has */
    ox: number;
    oy: number;
    from: Spot;
    /** a finger, which hides what it's on: held a moment it shows the magnifier, before it has moved */
    touch: boolean;
    held: boolean;
  } | null>(null);
  const [target, setTarget] = useState<Spot | null>(null);
  const targetEl = useRef<HTMLElement | null>(null);
  const hold = useRef(0);
  const loupe = useRef<HTMLDivElement>(null);
  // A line being dragged by its grip to another place in its section: where it was, where it would
  // go (its place once taken out), how far the finger has moved, and where to draw the drop rule.
  const [lineDrag, setLineDrag] = useState<{
    occ: number;
    section: string;
    from: number;
    to: number;
    startY: number;
    dy: number;
    rule: number;
  } | null>(null);
  const lineDown = (e: React.PointerEvent<HTMLElement>, occ: number, section: string, li: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    // Words being typed on another line are kept first: the drag would otherwise leave them on the
    // wrong line.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    setLineDrag({ occ, section, from: li, to: li, startY: e.clientY, dy: 0, rule: -1 });
  };
  const lineMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!lineDrag) return;
    const list = e.currentTarget.closest(".lines") as HTMLElement | null;
    if (!list) return;
    const top = list.getBoundingClientRect().top;
    const others = [...list.querySelectorAll<HTMLElement>(":scope > .line")]
      .filter((el) => Number(el.dataset.line) !== lineDrag.from)
      .map((el) => el.getBoundingClientRect());
    const to = others.filter((r) => r.top + r.height / 2 < e.clientY).length;
    const rule = !others.length ? -1 : to < others.length ? others[to].top - top - 2 : others[others.length - 1].bottom - top + 2;
    setLineDrag({ ...lineDrag, to, dy: e.clientY - lineDrag.startY, rule });
  };
  const dragging = (occ: number, section: string, li: number) =>
    !!lineDrag && lineDrag.occ === occ && lineDrag.section === section && lineDrag.from === li;
  const lineUp = () => {
    const d = lineDrag;
    setLineDrag(null);
    if (d && d.to !== d.from) onChange(moveLine(song, d.section, d.from, d.to), "Line moved");
  };
  const lineKey = (e: React.KeyboardEvent, section: Section, li: number) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    const to = li + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= section.lines.length) return;
    onChange(moveLine(song, section.id, li, to), "Line moved");
    // the grip keeps the focus, on the line's new place, so the arrows can go on moving it
    const occ = (e.currentTarget as HTMLElement).closest("[data-occ]")?.getAttribute("data-occ");
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-occ="${occ}"][data-section="${section.id}"][data-line="${to}"] .line-grip`)?.focus(),
    );
  };
  // The line whose words are being typed: which time through the song, which section, which line
  // (one past the last is a new line). Only while editing.
  const [wording, setWording] = useState<{ occ: number; section: string; line: number } | null>(null);
  const typing = editing ? wording : null;
  const [secMenu, setSecMenu] = useState<{ x: number; y: number; occ: number; id: string } | null>(null);
  const [pop, setPop] = useState<{ x: number; y: number; spot: Spot; id: string | null; value: string; beats: number } | null>(null);
  const refs = useRef<(HTMLElement | null)[]>([]);

  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The words are the size chosen with A− and A+, on the stage too. Overpass runs at about half an em a character.
  const chars = longest(song);
  const lyricSize = size;
  // Two columns only when the longest line fits in one, so lines never wrap just to make columns.
  const lineWidth = chars * 0.52 * lyricSize + 40;
  const columns = !oneColumn && width - 80 >= lineWidth * 2 + 64 ? 2 : 1;

  // After a chord is moved with the keyboard, it keeps the focus in its new place.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    box.current?.querySelector<HTMLElement>(`[data-chord="${refocus.current}"]`)?.focus();
    refocus.current = null;
  });

  useAutoscroll(box, song, current, glide ? GLIDE : null, onCurrent, () => {}, now);
  // A section chosen is brought into view, unless the sheet is following the song.
  const scrolling = useRef(false);
  scrolling.current = glide;
  useEffect(() => {
    if (!now && !scrolling.current) refs.current[current]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [current, now]);

  // While playing chord by chord, the line being played is kept in the upper part of the screen.
  const nowOrder = now?.order;
  const nowLine = now?.line;
  useEffect(() => {
    if (nowOrder === undefined || !box.current || scrolling.current) return;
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

  const edit = (fn: (sections: Section[]) => Section[], label: string, announce = false) =>
    onChange({ ...song, sections: fn(song.sections) }, label, announce);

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
      return lifted.map((s) =>
        s.id !== to.section
          ? s
          : {
              ...s,
              lines: s.lines.map((l, i) => {
                if (i !== to.line) return l;
                // Dropped on another chord, it goes just after it: neither is lost.
                let at = to.at;
                while (l.chords.some((c) => c.at === at)) at++;
                return { ...l, chords: [...l.chords, { ...(chord as Placed), at }] };
              }),
            },
      );
    }, "Chord moved");

  /** Saves a line's words; empty words with no chords take the line out. Then goes on, if asked. */
  const saveWords = (occ: number, sec: Section, li: number, text: string, next: boolean) => {
    const old = sec.lines[li];
    const trimmed = text.replace(/\s+$/, "");
    const gone = !trimmed.trim() && !(old?.chords.length ?? 0);
    const lines = old
      ? gone
        ? sec.lines.filter((_, i) => i !== li)
        : sec.lines.map((l, i) => (i === li ? retext(l, trimmed) : l))
      : gone
        ? sec.lines
        : [...sec.lines, { text: trimmed, chords: [] }];
    const changed = old ? gone || old.text !== trimmed : !gone;
    if (changed)
      edit(
        (sections) => sections.map((x) => (x.id === sec.id ? { ...x, lines } : x)),
        !old ? "Line added" : gone ? "Line taken out" : "Words changed",
        gone,
      );
    // Enter goes to the next line; after the last one, to a new line, unless this one was left empty.
    setWording(next && !gone ? { occ, section: sec.id, line: li + 1 } : null);
  };

  const rename = (sec: Section, label: string) => {
    const l = label.trim();
    if (!l || l === sec.label) return;
    const kind = kindOf(l);
    edit(
      (sections) => sections.map((x) => (x.id === sec.id ? { ...x, label: l, kind: kind === "other" ? x.kind : kind } : x)),
      "Section renamed",
    );
  };

  const setChord = (spot: Spot, id: string | null, value: string, beats?: number) =>
    edit(
      (sections) =>
        sections.map((s) =>
          s.id !== spot.section
            ? s
            : {
                ...s,
                lines: s.lines.map((l, i) => {
                  if (i !== spot.line) return l;
                  const rest = l.chords.filter((c) => c.id !== id && (id !== null || c.at !== spot.at));
                  const len = beats ?? l.chords.find((c) => c.id === id)?.beats;
                  const chord: Placed = { id: id ?? uid("c"), at: spot.at, chord: toOriginal(value.trim()) };
                  if (len && len !== song.beats) chord.beats = len;
                  return { ...l, chords: value.trim() ? [...rest, chord] : rest };
                }),
              },
        ),
      !value.trim() ? "Chord taken out" : id ? "Chord changed" : "Chord added",
      !value.trim(),
    );

  const chordKey = (e: React.KeyboardEvent, c: Placed, spot: Spot) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      // One letter along, stepping over a chord in the way rather than replacing it.
      const step = e.key === "ArrowLeft" ? -1 : 1;
      const others = song.sections.find((s) => s.id === spot.section)?.lines[spot.line]?.chords ?? [];
      let at = c.at + step;
      while (others.some((o) => o.id !== c.id && o.at === at)) at += step;
      if (at < 0) return;
      refocus.current = c.id;
      moveChord(c.id, { ...spot, at });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      setPop({ x: r.left, y: r.top, spot: { ...spot, at: c.at }, id: c.id, value: show(c.chord), beats: c.beats ?? song.beats });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      setChord({ ...spot, at: c.at }, c.id, "");
    }
  };

  /** Where the chord being dragged would land with the pointer here: under its own left edge, not
   *  under the pointer, so it goes as far as it was moved wherever it was picked up. */
  const aim = (d: NonNullable<typeof drag>, x: number, y: number): Hit | null => {
    const hit = spotAt(d.ox + x - d.startX + 3, y, size);
    if (!hit) return null;
    // Past the end of its own line, the line's last chord stays where it is.
    const line = song.sections.find((s) => s.id === hit.spot.section)?.lines[hit.spot.line];
    const same = hit.spot.section === d.from.section && hit.spot.line === d.from.line;
    if (line && same && hit.spot.at === d.from.at + 1 && d.from.at >= ends(line).tail && hit.spot.at === ends(line).end) {
      const el = hit.el.closest(".line")?.querySelector<HTMLElement>(`[data-at="${d.from.at}"]`);
      return { spot: d.from, el: el ?? hit.el };
    }
    return hit;
  };
  const point = (hit: Hit | null) => {
    targetEl.current = hit?.el ?? null;
    // the same place keeps the same object, so the magnifier is redrawn only when the place changes
    const to = hit?.spot ?? null;
    setTarget((was) => (was && to && was.section === to.section && was.line === to.line && was.at === to.at ? was : to));
  };
  const drop = () => {
    clearTimeout(hold.current);
    setDrag(null);
    point(null);
  };
  const chordDown = (e: React.PointerEvent, c: Placed, from: Spot) => {
    // only edit mode drags or changes a chord; otherwise it's part of the words, and a finger scrolls from it
    if (e.button !== 0 || !editing) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const touch = e.pointerType === "touch";
    const d = {
      id: c.id,
      label: show(c.chord),
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      ox: r.left,
      oy: r.top,
      from,
      touch,
      held: false,
      moved: false,
    };
    setDrag(d);
    clearTimeout(hold.current);
    if (touch)
      hold.current = window.setTimeout(() => {
        setDrag((now) => (now && now.id === d.id && !now.moved ? { ...now, held: true } : now));
        point(aim(d, d.startX, d.startY));
      }, 160);
  };
  const chordMove = (e: React.PointerEvent) => {
    if (!drag || !editing) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > (drag.touch ? 8 : 4);
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
    if (moved) point(aim(drag, e.clientX, e.clientY));
  };
  const chordUp = (e: React.PointerEvent, c: Placed, spot: Spot) => {
    const d = drag;
    drop();
    if (!d) return;
    if (!d.moved) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setPop({ x: r.left, y: r.top, spot: { ...spot, at: c.at }, id: c.id, value: show(c.chord), beats: c.beats ?? song.beats });
      return;
    }
    const to = aim(d, e.clientX, e.clientY)?.spot;
    if (to && (to.section !== spot.section || to.line !== spot.line || to.at !== c.at)) moveChord(c.id, to);
  };
  useEffect(() => () => clearTimeout(hold.current), []);

  // The magnifier: a copy of the line the chord is over, set so the letter it would land on is in the
  // middle, where the chord is drawn.
  const magnified = !!drag?.touch && (drag.moved || drag.held);
  useLayoutEffect(() => {
    const view = loupe.current?.querySelector<HTMLElement>(".loupe-view");
    if (!view) return;
    const ch = target ? targetEl.current : null;
    const line = ch?.closest<HTMLElement>(".line");
    if (!ch || !line) return view.replaceChildren();
    const copy = line.cloneNode(true) as HTMLElement;
    const lr = line.getBoundingClientRect();
    const cr = ch.getBoundingClientRect();
    copy.style.cssText = `position:absolute;box-sizing:border-box;width:${lr.width}px;left:${view.clientWidth / 2 - (cr.left - lr.left)}px;top:${view.clientHeight - 10 - (cr.bottom - lr.top)}px`;
    copy.style.setProperty("--ink", getComputedStyle(line).getPropertyValue("--ink"));
    view.replaceChildren(copy);
  }, [magnified, target]);

  return (
    <div
      ref={box}
      className={`sheet${editing ? " editing" : ""}${drag?.moved ? " dragging" : ""}${now ? " following" : ""}${now && follow === "glide" ? " plain" : ""}`}
      style={{ ["--lyric-size" as string]: `${lyricSize}px` }}
    >
      {noting ? (
        <NoteInput
          value={song.note ?? ""}
          onDone={(v) => {
            onNoting(false);
            const note = v.trim() || undefined;
            if (note !== song.note)
              onChange({ ...song, note }, note ? (song.note ? "Note changed" : "Note added") : "Note taken out", !note);
          }}
          onCancel={() => onNoting(false)}
        />
      ) : song.note ? (
        <div className="song-note">
          <NoteIcon />
          <p>{song.note}</p>
          {editing && (
            <button className="line-edit" aria-label="Change the note" data-tip="Change the note" onClick={() => onNoting(true)}>
              <Pencil />
            </button>
          )}
        </div>
      ) : (
        editing && (
          <button className="btn ghost small add-note" onClick={() => onNoting(true)}>
            Add a note
          </button>
        )
      )}
      <div className="sheet-cols" style={{ columns }}>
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
                {editing ? (
                  <TextInput
                    key={s.label}
                    className="sec-name"
                    value={s.label}
                    label="Section name"
                    tip="The section's name; Verse, Chorus, Bridge and the like set its colour"
                    onDone={(v) => rename(s, v)}
                  />
                ) : (
                  s.label
                )}
                {repeat ? " (again)" : ""}
                {editing && (
                  <button
                    className="icon-btn sec-more"
                    aria-label={`${s.label}: more`}
                    aria-haspopup="menu"
                    data-tip="Copy or delete this section"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setSecMenu({ x: r.left, y: r.bottom + 6, occ: i, id: s.id });
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="5" cy="12" r="2" fill="currentColor" />
                      <circle cx="12" cy="12" r="2" fill="currentColor" />
                      <circle cx="19" cy="12" r="2" fill="currentColor" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="lines">
                {lineDrag && lineDrag.occ === i && lineDrag.section === s.id && lineDrag.to !== lineDrag.from && lineDrag.rule >= 0 && (
                  <div className="line-drop" style={{ top: lineDrag.rule }} aria-hidden="true" />
                )}
                {s.lines.map((line, li) =>
                  typing && typing.occ === i && typing.section === s.id && typing.line === li ? (
                    <TextInput
                      key={li}
                      className="line-words"
                      value={line.text}
                      label="Words"
                      autoFocus
                      onDone={(v, next) => saveWords(i, s, li, v, next)}
                      onCancel={() => setWording(null)}
                    />
                  ) : (
                    <div
                      className={`line${follow !== "glide" && now?.order === i && now.line === li ? " playing" : ""}${line.text.trim() ? "" : " bare"}${dragging(i, s.id, li) ? " dragged" : ""}`}
                      style={dragging(i, s.id, li) ? { transform: `translateY(${lineDrag!.dy}px)` } : undefined}
                      key={li}
                      data-section={s.id}
                      data-line={li}
                      data-occ={i}
                      data-end={ends(line).end}
                      onClick={(e) => {
                        // a click past the words, or between them: a chord at the nearest place
                        if (!editing || (e.target as HTMLElement).closest(".chord:not(:empty), .line-tools")) return;
                        const hit = spotAt(e.clientX, e.clientY, size);
                        if (!hit) return;
                        e.stopPropagation();
                        const r = hit.el.getBoundingClientRect();
                        setPop({ x: r.left, y: r.top, spot: hit.spot, id: null, value: "", beats: song.beats });
                      }}
                    >
                      {words(line, editing).map((word) =>
                        // Reading, a word with no chord over it is one element (its room for the chord row is
                        // padding), not five: most of a song is such words, and a slow phone lays them all out.
                        !editing && word.length === 1 && !word[0].chords.length && word[0].end <= word[0].tail ? (
                          <span className="word lyric" key={word[0].start}>
                            {word[0].text.slice(word[0].start, word[0].end)}
                          </span>
                        ) : (
                          <span className="word" key={word[0].start}>
                            {word.map((seg) => (
                              <span
                                // a chord past the words stands clear of them, and of the chord before it
                                className={`seg${seg.chords.length && seg.start >= seg.tail ? " after" : ""}`}
                                key={seg.start}
                              >
                                <span className="chord-row">
                                  {seg.chords.length ? (
                                    seg.chords.map((c) => (
                                      <span
                                        key={c.id}
                                        data-chord={c.id}
                                        className={`chord${drag?.id === c.id && (drag.moved || drag.held) ? " lifted" : ""}${pop?.id === c.id ? " picked" : ""}${follow === "chords" && now?.order === i && now.chord === c.id ? " playing" : ""}`}
                                        tabIndex={editing ? 0 : undefined}
                                        role={editing ? "button" : undefined}
                                        aria-label={
                                          editing
                                            ? `Chord ${show(c.chord)}: arrow keys move it, Enter changes it, Delete takes it out`
                                            : undefined
                                        }
                                        data-tip={editing ? "Drag to move it; click to change it" : undefined}
                                        data-beats={c.beats && c.beats !== song.beats ? c.beats : undefined}
                                        onKeyDown={editing ? (e) => chordKey(e, c, { section: s.id, line: li, at: c.at }) : undefined}
                                        onPointerDown={(e) => chordDown(e, c, { section: s.id, line: li, at: c.at })}
                                        onPointerMove={chordMove}
                                        onPointerUp={(e) => chordUp(e, c, { section: s.id, line: li, at: c.at })}
                                        onPointerCancel={drop}
                                        onClick={editing ? (e) => e.stopPropagation() : undefined}
                                      >
                                        {show(c.chord)}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="chord" />
                                  )}
                                </span>
                                <span>
                                  {/* Reading, the words are plain text: a letter is only its own element where a chord
                                    can be put on it (edit mode) or where it's a place of its own width (past the
                                    words, or on a line of chords only). A song opens much faster on a slow phone. */}
                                  {!editing && seg.tail !== Infinity && seg.text.slice(seg.start, Math.min(seg.end, seg.tail))}
                                  {[
                                    ...seg.text.slice(
                                      editing || seg.tail === Infinity ? seg.start : Math.max(seg.start, Math.min(seg.end, seg.tail)),
                                      seg.end,
                                    ),
                                  ].map((ch, k) => {
                                    const at =
                                      (editing || seg.tail === Infinity ? seg.start : Math.max(seg.start, Math.min(seg.end, seg.tail))) + k;
                                    const isTarget = target && target.section === s.id && target.line === li && target.at === at;
                                    return (
                                      <span
                                        key={k}
                                        className={`ch${isTarget ? " target" : ""}${at >= seg.tail ? " slot" : ""}`}
                                        data-at={at}
                                      >
                                        {ch}
                                      </span>
                                    );
                                  })}
                                </span>
                              </span>
                            ))}
                          </span>
                        ),
                      )}
                      {editing && (
                        // the line's tools stay together: on a narrow screen they wrap to the next row as one
                        <span className="line-tools">
                          <button
                            className="line-edit"
                            aria-label="Change the words"
                            data-tip="Change the words"
                            onClick={(e) => {
                              e.stopPropagation();
                              setWording({ occ: i, section: s.id, line: li });
                            }}
                          >
                            <Pencil />
                          </button>
                          <button
                            className="line-edit"
                            aria-label="Copy this line"
                            data-tip="Copy this line, with its chords, just below it"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChange(duplicateLine(song, s.id, li), "Line copied");
                            }}
                          >
                            <Copy />
                          </button>
                          <button
                            className="line-edit line-delete"
                            aria-label="Delete this line"
                            data-tip="Delete this line and its chords"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChange(deleteLine(song, s.id, li), "Line deleted", true);
                            }}
                          >
                            <Bin />
                          </button>
                          <button
                            className="line-edit line-grip"
                            aria-label="Move this line: the up and down arrows move it"
                            data-tip={lineDrag ? undefined : "Drag to move this line up or down"}
                            onPointerDown={(e) => lineDown(e, i, s.id, li)}
                            onPointerMove={lineMove}
                            onPointerUp={lineUp}
                            onPointerCancel={() => setLineDrag(null)}
                            onKeyDown={(e) => lineKey(e, s, li)}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Grip />
                          </button>
                        </span>
                      )}
                    </div>
                  ),
                )}
                {typing && typing.occ === i && typing.section === s.id && typing.line === s.lines.length && (
                  <TextInput
                    // a box of its own for each new line, so the last one's words don't stay in it
                    key={`new-${s.lines.length}`}
                    className="line-words"
                    value=""
                    label="A new line's words"
                    placeholder="A new line"
                    autoFocus
                    onDone={(v, next) => saveWords(i, s, s.lines.length, v, next)}
                    onCancel={() => setWording(null)}
                  />
                )}
                {editing && !(typing && typing.occ === i && typing.section === s.id) && (
                  <button
                    className="btn ghost small add-line"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWording({ occ: i, section: s.id, line: s.lines.length });
                    }}
                  >
                    Add a line
                  </button>
                )}
                {editing && !(typing && typing.occ === i && typing.section === s.id) && (
                  <button
                    className="btn ghost small add-line"
                    data-tip="A line with no words, for an intro, a turnaround or a solo: tap a place on it to put a chord"
                    onClick={(e) => {
                      e.stopPropagation();
                      edit(
                        (sections) => sections.map((x) => (x.id === s.id ? { ...x, lines: [...x.lines, { text: "", chords: [] }] } : x)),
                        "Chord line added",
                      );
                    }}
                  >
                    Add chords only
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {foot}
      {drag &&
        (drag.moved || drag.held) &&
        // on the page, not in the sheet: the sheet's fade at the top would cut them off
        createPortal(
          <div className="chord-drag editing" style={{ ["--lyric-size" as string]: `${lyricSize}px` }} aria-hidden="true">
            {drag.moved && (
              <div className="ghost-chord" style={{ left: drag.ox + drag.x - drag.startX, top: drag.oy + drag.y - drag.startY - 6 }}>
                {drag.label}
              </div>
            )}
            {magnified &&
              (() => {
                const w = Math.min(340, innerWidth - 16);
                const h = lyricSize * 2.5 + 20;
                return (
                  <div
                    ref={loupe}
                    className={`loupe${target ? "" : " off"}${target && targetEl.current?.classList.contains("slot") ? " after" : ""}`}
                    style={{
                      width: w,
                      height: h,
                      left: Math.max(8, Math.min(innerWidth - w - 8, drag.x - w / 2)),
                      top: Math.max(8, drag.y - h - 44),
                    }}
                  >
                    <div className="loupe-view" />
                    <span className="loupe-chord">{drag.label}</span>
                  </div>
                );
              })()}
          </div>,
          document.body,
        )}
      {secMenu &&
        (() => {
          const sec = byId.get(secMenu.id);
          if (!sec) return null;
          const times = song.order.filter((x) => x === sec.id).length;
          return (
            <Menu
              x={secMenu.x}
              y={secMenu.y}
              label={sec.label}
              onClose={() => setSecMenu(null)}
              items={[
                {
                  label: "Copy as a new section",
                  onSelect: () => {
                    onChange(duplicateSection(song, sec.id, secMenu.occ), "Section copied");
                    onCurrent(secMenu.occ + 1);
                  },
                },
                {
                  label: `Delete ${sec.label}${times > 1 ? ` (all ${times} times)` : ""}`,
                  danger: true,
                  onSelect: () => {
                    const next = deleteSection(song, sec.id);
                    onChange(next, `${sec.label} deleted`, true);
                    onCurrent(Math.max(0, Math.min(current, next.order.length - 1)));
                  },
                },
              ]}
            />
          );
        })()}
      {pop && (
        <ChordPopover
          pop={pop}
          bar={song.beats}
          onClose={() => setPop(null)}
          onSave={(v, beats) => (setChord(pop.spot, pop.id, v, beats), setPop(null))}
        />
      )}
    </div>
  );
}

function ChordPopover({
  pop,
  bar,
  onClose,
  onSave,
}: {
  pop: { x: number; y: number; id: string | null; value: string; beats: number };
  bar: number;
  onClose: () => void;
  onSave: (value: string, beats: number) => void;
}) {
  const [value, setValue] = useState(pop.value);
  const [beats, setBeats] = useState(pop.beats);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [onClose]);
  // Drawn over everything: inside the sheet, its faded edge would hide a popover near the top.
  return createPortal(
    <div
      className="popover chord-pop"
      ref={box}
      role="dialog"
      aria-label={pop.id ? "Change the chord" : "Add a chord"}
      // Esc closes it from any of its buttons, and only it (not the help or the stage behind).
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      // Above the syllable, so the line it's on and the one below stay in view (and clear of a tablet's keyboard).
      style={{ left: Math.max(8, Math.min(pop.x - 20, window.innerWidth - 340)), top: Math.max(8, pop.y - 112) }}
    >
      <div className="pop-row">
        <input
          autoFocus
          value={value}
          placeholder="Chord"
          aria-label="Chord"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSave(value, beats)}
        />
        <button className="btn small" onClick={() => onSave(value, beats)}>
          {pop.id ? "Change" : "Add"}
        </button>
        {pop.id && (
          <button className="btn ghost small" onClick={() => onSave("", beats)}>
            Remove
          </button>
        )}
      </div>
      <div className="pop-row lasts" role="group" aria-label="How long it lasts">
        <span>Lasts</span>
        <span className="segmented">
          {chordLengths(bar).map((n) => (
            <button
              key={n}
              aria-pressed={beats === n}
              className={beats === n ? "on" : ""}
              // a chord already there takes its new length at once; a new one when it's added
              onClick={() => (pop.id && value.trim() ? onSave(value, n) : setBeats(n))}
              data-tip={n === bar ? "A bar" : n === bar * 2 ? "Two bars" : `${n} beat${n === 1 ? "" : "s"}`}
            >
              {n === bar ? "Bar" : n === bar * 2 ? "2 bars" : n}
            </button>
          ))}
        </span>
      </div>
    </div>,
    document.body,
  );
}

/** The song's note, being written: Enter for a new line, ⌘Enter or leaving it to keep it, Esc to leave it as it was. */
function NoteInput({ value, onDone, onCancel }: { value: string; onDone: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    if (keep) onDone(v);
    else onCancel();
  };
  return (
    <div className="song-note writing">
      <NoteIcon />
      <textarea
        autoFocus
        className="note-words"
        aria-label="Note"
        placeholder="A note for playing it: who starts, a capo, a cue"
        rows={Math.max(1, v.split("\n").length)}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") finish(false);
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) finish(true);
        }}
        onBlur={() => finish(true)}
      />
    </div>
  );
}

function NoteIcon() {
  return (
    <svg
      className="note-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 4h14v10l-6 6H5z" />
      <path d="M13 20v-6h6" />
    </svg>
  );
}

function Grip() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

function Bin() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  );
}

function Copy() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </svg>
  );
}

function Pencil() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  );
}
