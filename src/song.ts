// A song: its sections (each kept once), the order they're played in, its key and its tempo.

export type SectionKind = "verse" | "chorus" | "bridge" | "pre" | "intro" | "outro" | "tag" | "other";

/** A chord placed on a lyric line, at a character position (may be past the end of the words), and how
 *  many beats it lasts while playing (a bar when not set). */
export type Placed = { id: string; at: number; chord: string; beats?: number };

/** The lengths a chord can be given, in beats: single beats up to a bar (in halves of a 6/8 bar), and two bars. */
export function chordLengths(bar: number): number[] {
  const within = bar > 4 ? [bar / 3, bar / 2].filter(Number.isInteger) : Array.from({ length: bar - 1 }, (_, i) => i + 1);
  return [...within, bar, bar * 2];
}
export type Line = { text: string; chords: Placed[] };
export type Section = { id: string; kind: SectionKind; label: string; lines: Line[] };

export type Song = {
  id: string;
  title: string;
  artist: string;
  /** The key the song was written in, as imported; "Back to …" returns here. */
  key: string;
  /** Semitones from the original key to the key it's played in. */
  transpose: number;
  bpm: number | null;
  /** Beats in a bar. */
  beats: number;
  sections: Section[];
  /** Section ids in playing order; a section can appear more than once. */
  order: string[];
  source?: string;
  added: string;
  /** A note for whoever plays it ("Wayne solo on V1, then all join"), shown above the words. */
  note?: string;
};

let n = 0;
export function uid(prefix = "x"): string {
  n += 1;
  return `${prefix}${Date.now().toString(36)}${n.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Works out a section's kind from a heading like "Verse 2", "CHORUS", "Pre-Chorus" or "Bridge". */
export function kindOf(label: string): SectionKind {
  const l = label.toLowerCase();
  if (/pre[- ]?chorus/.test(l)) return "pre";
  if (/chorus|chrous|refrain|refrein/.test(l)) return "chorus";
  if (/bridge|brigde/.test(l)) return "bridge";
  if (/intro/.test(l)) return "intro";
  if (/outro|ending|end/.test(l)) return "outro";
  if (/tag|coda/.test(l)) return "tag";
  if (/verse|^v\d/.test(l)) return "verse";
  return "other";
}

export const KIND_NAMES: Record<SectionKind, string> = {
  verse: "Verse",
  chorus: "Chorus",
  bridge: "Bridge",
  pre: "Pre-chorus",
  intro: "Intro",
  outro: "Outro",
  tag: "Tag",
  other: "Section",
};

/** The short name shown on a station: "V1", "Ch", "R", "Br". Never a lone A–G, which would read as a chord. */
export function shortLabel(s: Section): string {
  const num = s.label.match(/\d+/)?.[0] ?? "";
  const chorus = /^refr[ae]in/i.test(s.label) ? "R" : "Ch";
  const letter = { verse: "V", chorus, bridge: "Br", pre: "P", intro: "In", outro: "Out", tag: "T", other: "S" }[s.kind];
  return letter + num;
}

export function allChords(song: Song): string[] {
  return song.sections.flatMap((s) => s.lines.flatMap((l) => [...l.chords].sort((a, b) => a.at - b.at).map((c) => c.chord)));
}

export function playedKey(song: Song, transposeKey: (k: string, n: number) => string): string {
  return transposeKey(song.key, song.transpose);
}

/** A copy of the song with one section's line replaced. */
export function withLine(song: Song, sectionId: string, lineIndex: number, line: Line): Song {
  return {
    ...song,
    sections: song.sections.map((s) => (s.id === sectionId ? { ...s, lines: s.lines.map((l, i) => (i === lineIndex ? line : l)) } : s)),
  };
}

/** A copy of the song with one section's line doubled: the copy, with its chords, goes just after it. */
export function duplicateLine(song: Song, sectionId: string, lineIndex: number): Song {
  return {
    ...song,
    sections: song.sections.map((s) => {
      if (s.id !== sectionId || !s.lines[lineIndex]) return s;
      const l = s.lines[lineIndex];
      const copy: Line = { text: l.text, chords: l.chords.map((c) => ({ ...c, id: uid("c") })) };
      return { ...s, lines: [...s.lines.slice(0, lineIndex + 1), copy, ...s.lines.slice(lineIndex + 1)] };
    }),
  };
}

/** A copy of the song with one of a section's lines taken out, chords and all. */
export function deleteLine(song: Song, sectionId: string, lineIndex: number): Song {
  return {
    ...song,
    sections: song.sections.map((s) => (s.id === sectionId ? { ...s, lines: s.lines.filter((_, i) => i !== lineIndex) } : s)),
  };
}

/** A copy of the song with one of a section's lines moved to another place in it. */
export function moveLine(song: Song, sectionId: string, from: number, to: number): Song {
  return {
    ...song,
    sections: song.sections.map((s) => {
      if (s.id !== sectionId || from === to || !s.lines[from] || to < 0 || to >= s.lines.length) return s;
      const lines = s.lines.filter((_, i) => i !== from);
      lines.splice(to, 0, s.lines[from]);
      return { ...s, lines };
    }),
  };
}

/** A line with new words, its chords kept over the same syllables: a chord before the change stays put,
 *  one after it moves with the words, and one on words that were changed stays where the change starts. */
export function retext(line: Line, text: string): Line {
  const old = line.text;
  let pre = 0;
  while (pre < old.length && pre < text.length && old[pre] === text[pre]) pre++;
  let post = 0;
  while (post < old.length - pre && post < text.length - pre && old[old.length - 1 - post] === text[text.length - 1 - post]) post++;
  const oldEnd = old.length - post;
  const delta = text.length - old.length;
  const taken = new Set<number>();
  const chords = [...line.chords]
    .sort((a, b) => a.at - b.at)
    .map((c) => {
      let at = c.at < pre ? c.at : c.at >= oldEnd ? c.at + delta : Math.min(c.at, pre);
      while (taken.has(at)) at++;
      taken.add(at);
      return { ...c, at };
    });
  return { text, chords };
}

/** The name for a copy of a section: the next free number ("Verse 3" → "Verse 4", "Chorus" → "Chorus 2"). */
export function nextLabel(song: Song, label: string): string {
  const taken = new Set(song.sections.map((s) => s.label.toLowerCase()));
  const m = label.match(/^(.*?)\s*(\d+)$/);
  const base = m ? m[1] : label;
  let n = m ? Number(m[2]) + 1 : 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/** A copy of a section, with its own name, played straight after the given stop in the order. */
export function duplicateSection(song: Song, sectionId: string, afterStop: number): Song {
  const src = song.sections.find((s) => s.id === sectionId);
  if (!src) return song;
  const copy: Section = {
    ...src,
    id: uid("s"),
    label: nextLabel(song, src.label),
    lines: src.lines.map((l) => ({ text: l.text, chords: l.chords.map((c) => ({ ...c, id: uid("c") })) })),
  };
  const at = song.sections.indexOf(src) + 1;
  const order = [...song.order];
  order.splice(Math.min(afterStop + 1, order.length), 0, copy.id);
  return { ...song, sections: [...song.sections.slice(0, at), copy, ...song.sections.slice(at)], order };
}

/** The song without a section: its words and chords, and every time it's played. */
export function deleteSection(song: Song, sectionId: string): Song {
  return { ...song, sections: song.sections.filter((s) => s.id !== sectionId), order: song.order.filter((id) => id !== sectionId) };
}

/** A new, empty section with the given name, played after the given stop (or at the end). */
export function addSection(song: Song, label: string, afterStop: number | null): Song {
  const kind = kindOf(label);
  const sec: Section = { id: uid("s"), kind, label: label.trim(), lines: [] };
  const order = [...song.order];
  order.splice(afterStop === null ? order.length : afterStop + 1, 0, sec.id);
  return { ...song, sections: [...song.sections, sec], order };
}
