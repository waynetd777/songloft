// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Turning what was downloaded or pasted into a song: ChordPro, chords written over the words (as most
// chord sites and Ultimate Guitar show them), Ultimate Guitar's page data, other web pages, and plain lyrics.
import { estimateKey, isChord } from "./chords";
import { removeAll } from "./html";
import { KIND_NAMES, kindOf, uid, type Line, type Placed, type Section, type SectionKind, type Song } from "./song";

export type Draft = Omit<Song, "id" | "added" | "transpose"> & { format: string };

type Block = { label: string | null; lines: Line[] };

const DIRECTIVE = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i;
const HEADING =
  /^\s*(?:\[\s*([^\]]{1,40}?)\s*\]|((?:verse|chorus|refrain|bridge|pre[- ]?chorus|intro|outro|ending|tag|coda|interlude|instrumental)(?:\s*\d+)?)\s*:?)\s*$/i;
const NON_CHORD_TOKENS = new Set(["|", "||", "-", "/", "(", ")", "x2", "x3", "x4", "2x", "3x", "4x", "n.c.", "nc", "n.c", "%", "..."]);

function placed(at: number, chord: string): Placed {
  return { id: uid("c"), at, chord };
}

function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/\u00a0/g, " ");
}

/** The chords a token on a chord line stands for: "G", "(Am7)", "E(4)", "D/f#" (D/F#), "G/", "Gsus-G" and
 *  "Dm7Am" (two each), "CDG" (three); null when it isn't chords. */
export function tokenChords(token: string): string[] | null {
  let bare = token
    .replace(/^[([|,]+/, "")
    .replace(/[\]|.,:;]+$/, "")
    .replace(/\/$/, "");
  // A ")" is the chord's own ("E(4)") unless there are more of them than "(": then it's a bracket around it.
  while (bare.endsWith(")") && (bare.match(/\(/g)?.length ?? 0) < (bare.match(/\)/g)?.length ?? 0)) bare = bare.slice(0, -1);
  if (!bare) return null;
  const upper = (c: string) => c.replace(/\/([a-g])([#b]?)$/, (_, n: string, a: string) => `/${n.toUpperCase()}${a}`);
  if (isChord(upper(bare))) return [upper(bare)];
  const dashed = bare.split("-").filter(Boolean).map(upper);
  if (dashed.length > 1 && dashed.every(isChord)) return dashed;
  const glued = bare.match(/[A-G][^A-G]*/g);
  if (glued && glued.length > 1 && glued.join("") === bare && glued.every(isChord)) return glued;
  return null;
}

/** Tokens on a chord line that are neither chords nor words: bar lines, repeat marks, a stray lowercase note
 *  letter, and a label in front ("Intro:"). */
function neutral(t: string, first: boolean): boolean {
  return (
    NON_CHORD_TOKENS.has(t.toLowerCase()) ||
    /^\(?(x\s*\d+|\d+\s*x)\)?$/i.test(t) ||
    /^[a-g]$/.test(t) ||
    (first && /^[A-Za-z][A-Za-z ]{0,14}:$/.test(t))
  );
}

/** True when a line is chords (with bar lines, repeat marks and the like): every token, or all but one
 *  odd one in four or more ("Em7 D/F# G Em7 bD/"). */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  let chords = 0;
  let words = 0;
  tokens.forEach((t, i) => {
    if (tokenChords(t)) chords++;
    else if (!neutral(t, i === 0)) words++;
  });
  return chords > 0 && words <= Math.floor(chords / 4);
}

/** The chords on a chord line, each where it's written. */
export function chordsOf(line: string, make: (at: number, chord: string) => Placed = placed): Placed[] {
  const out: Placed[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    const parts = tokenChords(m[0]);
    if (!parts) continue;
    let from = 0;
    for (const c of parts) {
      // Where the chord's letter is in the token ("(Am" at 1; a lowercase bass is written as it was).
      const at = m[0].indexOf(c[0], from);
      out.push(make(m.index + Math.max(0, at), c));
      from = Math.max(0, at) + 1;
    }
  }
  return out;
}

/** A line with chords in brackets ("[G]Lord I [C]lift"): every bracket chords, glued ones ("[CDG]") too. */
export function inlineChords(line: string): boolean {
  const all = [...line.matchAll(/\[([^\]]+)\]/g)];
  return all.length > 0 && all.every((m) => tokenChords(m[1].trim()));
}

/** A ChordPro line with inline chords ("A[G]mazing [G7]grace") as words and placed chords. */
function inlineLine(src: string): Line {
  let text = "";
  const chords: Placed[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  for (const m of src.matchAll(re)) {
    text += src.slice(last, m.index);
    const c = m[1].trim();
    // "[CDG]": chords played in a run, a place apart.
    if (c) (isChord(c) ? [c] : (tokenChords(c) ?? [c])).forEach((x, i) => chords.push(placed(text.length + i, x)));
    last = m.index + m[0].length;
  }
  text += src.slice(last);
  return { text: text.replace(/\s+$/, ""), chords };
}

function headingOf(line: string): string | null {
  const m = line.match(HEADING);
  if (!m) return null;
  const label = (m[1] ?? m[2]).trim();
  // "[G]" alone is a chord, not a heading.
  if (m[1] && isChord(m[1])) return null;
  return label;
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Splits text into blocks at headings and blank lines, reading chords written above the words. */
function blocksFromText(text: string): Block[] {
  const lines = cleanText(text).split("\n");
  const blocks: Block[] = [];
  let cur: Block = { label: null, lines: [] };
  const flush = () => {
    if (cur.lines.length || cur.label) blocks.push(cur);
    cur = { label: null, lines: [] };
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/\s+$/, "");
    if (!raw.trim()) {
      if (cur.lines.length) flush();
      continue;
    }
    const heading = headingOf(raw);
    if (heading) {
      flush();
      cur.label = titleCase(heading);
      continue;
    }
    if (isChordLine(raw)) {
      const next = lines[i + 1]?.replace(/\s+$/, "") ?? "";
      if (next.trim() && !isChordLine(next) && !headingOf(next)) {
        cur.lines.push({ text: next, chords: chordsOf(raw) });
        i++;
      } else {
        cur.lines.push({ text: "", chords: chordsOf(raw) });
      }
      continue;
    }
    if (inlineChords(raw)) {
      cur.lines.push(inlineLine(raw));
      continue;
    }
    cur.lines.push({ text: raw, chords: [] });
  }
  flush();
  return blocks;
}

/** Trims the common leading spaces off a block's lines, keeping chords over their syllables. */
function dedent(lines: Line[]): Line[] {
  let min = Infinity;
  for (const l of lines) {
    const lead = l.text.trim() ? l.text.length - l.text.trimStart().length : Infinity;
    const chordLead = l.chords.length ? Math.min(...l.chords.map((c) => c.at)) : Infinity;
    min = Math.min(min, l.text.trim() ? Math.min(lead, chordLead) : chordLead);
  }
  if (!isFinite(min) || min === 0) return lines;
  return lines.map((l) => ({
    text: l.text.slice(Math.min(min, l.text.length - l.text.trimStart().length)),
    chords: l.chords.map((c) => ({ ...c, at: Math.max(0, c.at - min) })),
  }));
}

type Meta = { title?: string; artist?: string; key?: string; bpm?: number | null; beats?: number };

/** The same words line for line; a line of chords alone counts by its chords (two instrumentals differ). */
function sameWords(a: Line[], b: Line[]): boolean {
  const words = (ls: Line[]) => ls.map((l) => l.text.trim().toLowerCase() || l.chords.map((c) => c.chord).join(" ")).join("\n");
  return a.length > 0 && words(a) === words(b);
}

/** Turns blocks into sections and a playing order. Repeated blocks, and headings with no lines that
 *  name an earlier section ("[Chorus]"), are played again rather than copied. */
function assemble(blocks: Block[], meta: Meta, format: string): Draft {
  const sections: Section[] = [];
  const order: string[] = [];
  const counts: Partial<Record<SectionKind, number>> = {};
  const unlabelled = blocks.filter((b) => !b.label && b.lines.length);
  const repeated = new Set<Block>();
  for (const b of unlabelled) if (unlabelled.some((o) => o !== b && sameWords(o.lines, b.lines))) repeated.add(b);

  for (const b of blocks) {
    if (!b.lines.length) {
      if (!b.label) continue;
      const again =
        [...sections].reverse().find((s) => s.label.toLowerCase() === b.label!.toLowerCase()) ??
        [...sections].reverse().find((s) => s.kind === kindOf(b.label!));
      if (again) order.push(again.id);
      continue;
    }
    const twin = sections.find(
      (s) => sameWords(s.lines, b.lines) && (!b.label || s.label.toLowerCase() === b.label.toLowerCase() || s.kind === kindOf(b.label)),
    );
    if (twin) {
      order.push(twin.id);
      continue;
    }
    let label = b.label;
    let kind: SectionKind;
    if (label) kind = kindOf(label);
    else {
      kind = repeated.has(b) ? "chorus" : "verse";
    }
    counts[kind] = (counts[kind] ?? 0) + 1;
    if (!label) label = kind === "verse" ? `Verse ${counts[kind]}` : KIND_NAMES[kind];
    const s: Section = { id: uid("s"), kind, label, lines: dedent(b.lines) };
    sections.push(s);
    order.push(s.id);
  }
  // A lone "Verse" with no number reads better as "Verse 1" when there are more verses.
  const verses = sections.filter((s) => s.kind === "verse");
  if (verses.length > 1) verses.forEach((s, i) => /\d/.test(s.label) || (s.label = `Verse ${i + 1}`));

  const draft: Draft = {
    title: meta.title?.trim() || "Untitled",
    artist: meta.artist?.trim() ?? "",
    key: "C",
    bpm: meta.bpm ?? null,
    beats: meta.beats ?? 4,
    sections,
    order,
    format,
  };
  // The key is the opening's: sheets often modulate later on. Enough sections to have a few chords.
  const opening: string[] = [];
  for (const id of order) {
    opening.push(...sections.find((s) => s.id === id)!.lines.flatMap((l) => [...l.chords].sort((a, b) => a.at - b.at).map((c) => c.chord)));
    if (opening.length >= 6) break;
  }
  draft.key = estimateKey(opening, meta.key);
  return draft;
}

export function parseChordPro(text: string): Draft {
  const meta: Meta = {};
  const blocks: Block[] = [];
  let cur: Block = { label: null, lines: [] };
  const flush = () => {
    if (cur.lines.length || cur.label) blocks.push(cur);
    cur = { label: null, lines: [] };
  };
  for (const raw of cleanText(text).split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const d = line.trim().match(DIRECTIVE);
    if (d) {
      const name = d[1].toLowerCase();
      const value = d[2] ?? "";
      if (name === "title" || name === "t") meta.title = value;
      else if (name === "artist" || name === "subtitle" || name === "st") meta.artist ||= value;
      else if (name === "key") meta.key = value;
      else if (name === "tempo") meta.bpm = parseInt(value) || null;
      else if (name === "time") meta.beats = parseInt(value) || 4;
      else if (/^(start_of_\w+|so[a-z])$/.test(name)) {
        flush();
        const kind = name.replace(/^start_of_|^so/, "");
        cur.label = value || titleCase({ c: "chorus", v: "verse", b: "bridge" }[kind] ?? kind);
      } else if (/^(end_of_\w+|eo[a-z])$/.test(name)) flush();
      else if (name === "chorus" || name === "repeat") {
        // {chorus} and {repeat: Verse 1}: play that section again.
        flush();
        blocks.push({ label: value || "Chorus", lines: [] });
      } else if (name === "comment" || name === "c" || name === "ci" || name === "comment_italic") {
        if (kindOf(value) !== "other") {
          flush();
          cur.label = value;
        }
      }
      continue;
    }
    if (!line.trim()) {
      if (cur.lines.length) flush();
      continue;
    }
    const heading = headingOf(line);
    if (heading && !/\[[^\]]+\]\S/.test(line)) {
      flush();
      cur.label = titleCase(heading);
      continue;
    }
    cur.lines.push(inlineLine(line));
  }
  flush();
  return assemble(blocks, meta, "ChordPro");
}

export function parseChordSheet(text: string, meta: Meta = {}, format = "Chord sheet"): Draft {
  return assemble(blocksFromText(text), meta, format);
}

// OnSong's own format: the title, then the artist, then lines like "Key: G" and "Tempo: 80"; sections
// headed "Verse 1:"; chords inline in brackets or written over the words; and "Flow: V1 C V2 C" for
// the order the sections are played in.
const ONSONG_META =
  /^\s*(title|artist|author|by|key|original key|tempo|bpm|time|time signature|capo|copyright|ccli|ccli number|ccli song number|flow|book|books|keywords|topic|topics|duration|number|album|year|composer|lyricist|notes|theme|themes|midi|transpose|tuning|metronome)\s*:\s*(.*)$/i;
const ONSONG_HEADING = /^\s*([A-Za-z][^:[\]{}]{0,30}?)\s*:\s*$/;

function readOnSongMeta(name: string, value: string, meta: Meta & { flow?: string }) {
  const n = name.toLowerCase();
  const v = value.trim();
  if (!v) return;
  if (n === "title") meta.title ||= v;
  else if (n === "artist" || n === "author" || n === "by") meta.artist ||= v;
  else if (n === "key") meta.key ||= v;
  else if (n === "tempo" || n === "bpm") meta.bpm ||= parseInt(v) || null;
  else if (n === "time" || n === "time signature") meta.beats = parseInt(v) || meta.beats;
  else if (n === "flow") meta.flow = v;
}

/** The section a Flow token names: "V1" Verse 1, "C" the chorus, "PC" the pre-chorus, or a section's own name. */
function flowSection(sections: Section[], token: string): Section | undefined {
  const t = token.toLowerCase().replace(/[.,;]+$/, "");
  const byLabel = sections.find((s) => s.label.toLowerCase() === t);
  if (byLabel) return byLabel;
  const m = t.match(/^([a-z]+?)(\d*)$/);
  if (!m) return undefined;
  const kinds: Record<string, SectionKind> = {
    v: "verse",
    vs: "verse",
    verse: "verse",
    c: "chorus",
    ch: "chorus",
    cho: "chorus",
    chorus: "chorus",
    r: "chorus",
    ref: "chorus",
    b: "bridge",
    br: "bridge",
    bridge: "bridge",
    pc: "pre",
    p: "pre",
    pre: "pre",
    i: "intro",
    in: "intro",
    intro: "intro",
    o: "outro",
    out: "outro",
    outro: "outro",
    e: "outro",
    end: "outro",
    ending: "outro",
    t: "tag",
    tag: "tag",
    coda: "tag",
  };
  const kind = kinds[m[1]];
  if (!kind) return undefined;
  const of = sections.filter((s) => s.kind === kind);
  if (m[2]) return of.find((s) => (s.label.match(/\d+/)?.[0] ?? "1") === m[2]) ?? (of.length === 1 && m[2] === "1" ? of[0] : undefined);
  return of[0];
}

/** An OnSong song. `known` is what OnSong's database says (title, artist, key); it wins over the text. */
export function parseOnSong(text: string, known: Meta & { flow?: string } = {}): Draft {
  // A song kept in ChordPro is read as ChordPro.
  if (/^\s*\{\s*(title|t|start_of_|soc|sov)\b/im.test(text)) {
    const d = parseChordPro(text);
    return { ...d, title: known.title || d.title, artist: known.artist || d.artist, format: "OnSong" };
  }
  const meta: Meta & { flow?: string } = { ...Object.fromEntries(Object.entries(known).filter(([, v]) => v)) };
  const lines = cleanText(text).split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  // The header: title and artist on their own lines, and metadata, up to the first gap or section.
  let named = 0;
  for (; i < lines.length && lines[i].trim(); i++) {
    const l = lines[i].trim();
    const m = l.match(ONSONG_META);
    if (m) {
      readOnSongMeta(m[1], m[2], meta);
      continue;
    }
    // "Key G", without the colon.
    const k = l.match(/^key\s+([A-G][#b]?m?)$/i);
    if (k) {
      meta.key ||= k[1];
      continue;
    }
    if (ONSONG_HEADING.test(l) || headingOf(l) || isChordLine(l) || /\[[^\]]+\]/.test(l)) break;
    if (named === 0) meta.title ||= l;
    else if (named === 1) meta.artist ||= l;
    else break;
    named++;
  }
  const body: string[] = [];
  for (; i < lines.length; i++) {
    const l = lines[i];
    const m = l.match(ONSONG_META);
    if (m) {
      readOnSongMeta(m[1], m[2], meta);
      continue;
    }
    const h = l.match(ONSONG_HEADING);
    // "Verse 1:" becomes "[Verse 1]", which the chord-sheet reader takes as a heading. A line under
    // chords, or a long one, is words that end in a colon ("Behold the King of glory pass:").
    // Only the line directly above: a heading after a gap below an intro's chords is still a heading.
    const prev = body[body.length - 1];
    const heading =
      h && !isChord(h[1]) && !(prev?.trim() && isChordLine(prev)) && (kindOf(h[1]) !== "other" || h[1].split(/\s+/).length <= 3);
    body.push(heading ? `[${h[1]}]` : l);
  }
  const d = assemble(blocksFromText(body.join("\n")), meta, "OnSong");
  if (meta.flow) {
    const tokens = meta.flow.split(/[\s,]+/).filter((t) => t && !/^x?\d+x?$/i.test(t));
    const order = tokens.map((t) => flowSection(d.sections, t)?.id);
    if (order.length && order.every(Boolean)) d.order = order as string[];
  }
  return d;
}

/** Plain lyrics (LRCLIB): stanzas become sections, and a stanza that repeats is the chorus. */
export function parseLyrics(text: string, meta: Meta): Draft {
  let blocks = blocksFromText(text);
  // Some lyrics come as one long run with no gaps between verses: hymns mostly go in fours.
  if (blocks.length === 1 && blocks[0].lines.length >= 8 && blocks[0].lines.length % 4 === 0) {
    const lines = blocks[0].lines;
    blocks = Array.from({ length: lines.length / 4 }, (_, i) => ({ label: null, lines: lines.slice(i * 4, i * 4 + 4) }));
  }
  return assemble(blocks, meta, "Lyrics");
}

function looksLikeChordPro(text: string): boolean {
  return /^\s*\{\s*(title|t|start_of_|soc|sov|key|artist)\b/im.test(text) || (text.match(/\[[A-G][^\]\s]{0,8}\]\S/g)?.length ?? 0) >= 4;
}

/** Text the user pasted: ChordPro or a chord sheet. */
export function parseText(text: string): Draft {
  if (looksLikeChordPro(text)) return parseChordPro(text);
  const lines = cleanText(text).split("\n");
  // A first line that isn't a heading, chords or lyrics-looking is often the title.
  const meta: Meta = {};
  const first = lines.findIndex((l) => l.trim());
  if (first >= 0) {
    const l = lines[first].trim();
    const byMatch = l.match(/^(.+?)\s+(?:-|–|—|by)\s+(.+)$/i);
    // "Title - Artist" can run long; a bare line that long is more likely the words.
    if (!isChordLine(l) && !headingOf(l) && l.length < (byMatch ? 140 : 70) && lines[first + 1]?.trim() === "") {
      if (byMatch) {
        meta.title = byMatch[1];
        meta.artist = byMatch[2];
      } else meta.title = l;
      lines.splice(first, 1);
    }
  }
  return parseChordSheet(lines.join("\n"), meta, "Pasted text");
}

/** A draft as ChordPro: each section written once, in playing order, and {repeat: …} where it's
 *  played again. What the Claude tidy-up reads and writes. */
export function toChordPro(d: Draft): string {
  const out = [`{title: ${d.title}}`];
  if (d.artist) out.push(`{artist: ${d.artist}}`);
  out.push(`{key: ${d.key}}`);
  if (d.bpm) out.push(`{tempo: ${d.bpm}}`);
  if (d.beats !== 4) out.push(`{time: ${d.beats}/4}`);
  const written = new Set<string>();
  for (const id of d.order) {
    const s = d.sections.find((x) => x.id === id);
    if (!s) continue;
    out.push("");
    if (written.has(id)) {
      out.push(`{repeat: ${s.label}}`);
      continue;
    }
    written.add(id);
    const env = s.kind === "verse" || s.kind === "chorus" || s.kind === "bridge" ? s.kind : "part";
    out.push(`{start_of_${env}: ${s.label}}`);
    for (const l of s.lines) out.push(inlineText(l));
    out.push(`{end_of_${env}}`);
  }
  return out.join("\n") + "\n";
}

function inlineText(l: Line): string {
  const chords = [...l.chords].sort((a, b) => a.at - b.at);
  if (!l.text.trim()) return chords.map((c) => `[${c.chord}]`).join(" ");
  let text = l.text.padEnd(chords.length ? chords[chords.length - 1].at : 0);
  for (const c of [...chords].reverse()) text = `${text.slice(0, c.at)}[${c.chord}]${text.slice(c.at)}`;
  return text.replace(/\s+$/, "");
}

/** The words on a page, for the tidy-up to check what the reading missed (tempo, key, a lost line). */
export function pageText(body: string, contentType: string): string {
  if (!/html/i.test(contentType) && !/<html|<body|<div/i.test(body.slice(0, 2000))) return body;
  const html = removeAll(body, /<(script|style|noscript|svg|head|nav|footer)[\s\S]*?<\/\1>/gi);
  return stripTags(html)
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l, i, all) => l.trim() || all[i - 1]?.trim())
    .join("\n");
}

// --- Web pages ---------------------------------------------------------------------------------

function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      // A number that's no character is left as written rather than thrown on.
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return named[e.toLowerCase()] ?? m;
  });
}

function stripTags(html: string): string {
  return decodeEntities(removeAll(html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d|tr)>/gi, "\n"), /<[^>]+>/g));
}

type UgTab = { song_name?: string; artist_name?: string; tonality_name?: string; type?: string };
type UgStore = {
  store?: {
    page?: { data?: { tab?: UgTab; tab_view?: { wiki_tab?: { content?: string }; meta?: { tonality?: string; capo?: number } } } };
  };
};

/** Ultimate Guitar keeps the sheet in the page as JSON, with chords marked [ch]G[/ch]. */
function fromUltimateGuitar(html: string): Draft | null {
  const m = html.match(/class="js-store"\s+data-content="([^"]+)"/);
  if (!m) return null;
  let data: UgStore;
  try {
    data = JSON.parse(decodeEntities(m[1])) as UgStore;
  } catch {
    return null;
  }
  const page = data.store?.page?.data;
  const content = page?.tab_view?.wiki_tab?.content;
  if (!content) return null;
  const text = content.replace(/\[\/?tab\]/g, "").replace(/\[ch\]([^[]*)\[\/ch\]/g, "$1");
  const tab = page?.tab ?? {};
  return parseChordSheet(
    text,
    { title: tab.song_name, artist: tab.artist_name, key: tab.tonality_name || page?.tab_view?.meta?.tonality },
    "Ultimate Guitar",
  );
}

function titleFromHtml(html: string): Meta {
  const og = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1];
  const t = decodeEntities(og ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim();
  // "Amazing Grace Chords by John Newton | Site" and the like.
  const clean = t.replace(/\s*[|·–—-]\s*[^|·–—-]*$/, "").replace(/\s+(chords|lyrics|tabs?|ukulele)\b.*$/i, "");
  const by = t.match(/(?:chords|lyrics|tabs?)\s+by\s+([^|·–—-]+)/i)?.[1];
  return { title: clean || t, artist: by?.trim() };
}

/** Reads a downloaded page: Ultimate Guitar's data, a ChordPro file, or the chord sheet in its text. */
export function parsePage(body: string, contentType: string, url: string): Draft {
  if (!/html/i.test(contentType) && !/<html|<body|<div/i.test(body.slice(0, 2000)))
    return looksLikeChordPro(body) ? parseChordPro(body) : parseText(body);
  const ug = fromUltimateGuitar(body);
  if (ug) return ug;
  const meta = titleFromHtml(body);
  const html = removeAll(body, /<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi);
  // Chord sites mostly put the sheet in <pre>; take the one with the most chord lines.
  const pres = [...html.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/gi)].map((m) => stripTags(m[1]));
  const score = (t: string) => t.split("\n").filter(isChordLine).length;
  const best = pres.sort((a, b) => score(b) - score(a))[0];
  const text = best && score(best) >= 2 ? best : stripTags(html);
  const host = new URL(url).hostname.replace(/^www\./, "");
  const draft = looksLikeChordPro(text) ? parseChordPro(text) : parseChordSheet(text, meta, host);
  if (draft.title === "Untitled" && meta.title) draft.title = meta.title;
  return trimNoise(draft);
}

/** A page's text has menus and footers around the song: keep the stretch of sections with chords. */
function trimNoise(d: Draft): Draft {
  const has = d.sections.map((s) => s.lines.some((l) => l.chords.length));
  const first = has.indexOf(true);
  const last = has.lastIndexOf(true);
  if (first < 0) return d;
  const keep = new Set(d.sections.slice(first, last + 1).map((s) => s.id));
  return { ...d, sections: d.sections.filter((s) => keep.has(s.id)), order: d.order.filter((id) => keep.has(id)) };
}
