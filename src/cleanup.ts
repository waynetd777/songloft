// Cleaning up a song as chord sheets write it: cues in the words that are really the arrangement.
// "(Chorus)" or "(Repeat chorus 1)" is that section played again; "(x2)" at the end of a section is the
// section played twice; a section that's only such a cue is the section it names. These go into the
// playing order, and the cue lines come out of the words. Chords written as words (a line like
// "G  D  A (x4)") become chords. Cues the order can't show ("(x2)" after one line, "(verse chords -
// quiet)") stay as they are: they're notes for the player.
import { isChord } from "./chords";
import { isChordLine } from "./parse";
import { kindOf, type Line, type Placed, type Section, type Song } from "./song";

const SECTION_CUE =
  /^\s*[([]?\s*(?:repeat\s+|rpt\s+|back\s+to\s+(?:the\s+)?)?(chorus|refrain|bridge|verse|pre[- ]?chorus|tag|intro|outro)\s*(\d*)\s*(?:,?\s*\(?\s*x\s*(\d)\s*\)?|\(?\s*(\d)\s*x\s*\)?)?\s*[)\]]?\s*:?\s*$/i;
const TIMES_CUE = /^\s*[([]?\s*(?:x\s*(\d)|(\d)\s*x|(repeat|rpt))\s*[)\]]?\s*$/i;

type Cue = { kind: "section"; name: string; n: string; times: number } | { kind: "times"; times: number };

export function cueOf(text: string): Cue | null {
  const s = text.match(SECTION_CUE);
  if (s) return { kind: "section", name: s[1].toLowerCase(), n: s[2], times: Number(s[3] ?? s[4] ?? 1) };
  const t = text.match(TIMES_CUE);
  if (t) return { kind: "times", times: t[3] ? 2 : Number(t[1] ?? t[2]) };
  return null;
}

let n = 0;
const newId = () => `c${Date.now().toString(36)}${(n++).toString(36)}`;

/** Chords from a line of chord names, each where it's written. */
function chordsIn(text: string): Placed[] {
  const out: Placed[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const bare = m[0].replace(/^[([|]+|[)\]|.,]+$/g, "");
    if (isChord(bare)) out.push({ id: newId(), at: m.index + m[0].indexOf(bare), chord: bare });
  }
  return out;
}

/** Chord lines kept as words become chords: over the next line's words when it has none, else a line of their own. */
function chordLines(lines: Line[]): { lines: Line[]; fixed: number } {
  const out: Line[] = [];
  let fixed = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.chords.length || !l.text.trim() || !isChordLine(l.text)) {
      out.push(l);
      continue;
    }
    fixed++;
    const chords = chordsIn(l.text);
    const next = lines[i + 1];
    if (next && !next.chords.length && next.text.trim() && !isChordLine(next.text) && !cueOf(next.text)) {
      out.push({ text: next.text, chords });
      i++;
    } else out.push({ text: "", chords });
  }
  return { lines: out, fixed };
}

/** Lines that aren't the song: a copyright or licence line, the site it came from, an "END" mark. */
const JUNK = /©|\(c\)\s*\d{4}|\bccli\b|ultimate-?guitar|this file is the author'?s|^\s*end\.?\s*$|^\s*\|.*[a-z]{3}.*\|\s*$/i;
/** A capo is for the player: it belongs in the note. */
const CAPO = /^\s*\(?\s*capo\b/i;
/** A heading left in the words ("Ending Part:", "Outro/Ending"): a section of its own. */
const STUCK_HEADING =
  /^\s*(intro|outro|ending|end(?:ing)? part|outro\s*\/\s*ending|instrumental|interlude|tag|coda|post[- ]?chorus)\s*:?\s*$/i;
/** A heading with a repeat ("Verse 1 (2x):") opening a section: the section's name, and how often it's played. */
const REPEAT_HEADING = /^\s*((?:verse|chorus|bridge|pre[- ]?chorus|tag)\s*\d*)\s*\(\s*(?:x\s*(\d)|(\d)\s*x)\s*\)\s*:?\s*$/i;

/** A tempo written in the note ("Tempo 120", "90 bpm 2/4"): its bpm, and its beats if it gives a time. */
const NOTE_TEMPO = /^\s*(?:tempo\s*:?\s*(\d{2,3})\s*(?:bpm)?|(\d{2,3})\s*bpm)\s*(?:(\d{1,2})\s*\/\s*\d{1,2})?\s*$/i;
const NOTE_TRANSPOSE = /^\s*transpose\b/i;
/** OnSong's reminder to turn on its autoscroll: Songloft plays the song instead. */
const NOTE_SCROLL = /^\s*turn\s+o?n?\s*scroll\b/i;

/** The note tidied: a tempo in it sets the song's tempo and comes out, a line written twice is kept once, the last
 *  transpose line is the one that counts, and a note left empty goes. */
export function tidyNote(song: Song): { song: Song; changes: string[] } {
  if (!song.note) return { song, changes: [] };
  const changes: string[] = [];
  let bpm = song.bpm;
  let beats = song.beats;
  const lines = song.note.split("\n");
  const transposes = lines.filter((l) => NOTE_TRANSPOSE.test(l));
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const l of lines) {
    const t = l.match(NOTE_TEMPO);
    if (t) {
      bpm = Number(t[1] ?? t[2]);
      if (t[3]) beats = Number(t[3]);
      changes.push(`note: “${l.trim()}” is the tempo`);
      continue;
    }
    if (NOTE_SCROLL.test(l)) {
      changes.push(`note: “${l.trim()}” taken out (Songloft plays the song)`);
      continue;
    }
    if (NOTE_TRANSPOSE.test(l) && l !== transposes[transposes.length - 1]) {
      changes.push(`note: “${l.trim()}” taken out (the last transpose line counts)`);
      continue;
    }
    const key = l.trim().toLowerCase().replace(/\s+/g, " ");
    if (key && seen.has(key)) {
      changes.push(`note: “${l.trim()}” was there twice`);
      continue;
    }
    seen.add(key);
    kept.push(l);
  }
  if (!changes.length) return { song, changes };
  const note = kept.join("\n").replace(/^\s+|\s+$/g, "");
  if (!note) changes.push("note: nothing left, so it goes");
  if (bpm !== song.bpm) changes.push(`tempo: ${bpm}${beats !== song.beats ? `, ${beats}/4` : ""}`);
  const out: Song = { ...song, bpm, beats, note: note || undefined };
  if (!note) delete out.note;
  return { song: out, changes };
}

export type Cleaned = { song: Song; changes: string[] };

export function cleanUp(original: Song): Cleaned {
  const changes: string[] = [];
  let sections = original.sections.map((s) => ({ ...s, lines: [...s.lines] }));
  let order = [...original.order];
  const byId = () => new Map(sections.map((s) => [s.id, s]));
  let note = original.note;

  // 0. Lines that aren't the song come out; a capo goes into the note.
  for (const s of sections) {
    const kept = s.lines.filter((l) => {
      if (l.chords.length) return true;
      if (JUNK.test(l.text)) {
        changes.push(`${s.label}: “${l.text.trim().slice(0, 40)}” taken out`);
        return false;
      }
      if (CAPO.test(l.text)) {
        note = [note, l.text.trim()].filter(Boolean).join("\n");
        changes.push(`${s.label}: “${l.text.trim()}” moved to the note`);
        return false;
      }
      return true;
    });
    if (kept.length !== s.lines.length) s.lines = kept;
  }

  // 0b. A heading as a section's first line is its name; further down, it starts a section of its own.
  const real = (l: Line) => !!(l.text.trim() || l.chords.length);
  for (const s of sections) {
    const first = s.lines.findIndex(real);
    const l = s.lines[first];
    if (!l || l.chords.length || s.lines.slice(first + 1).every((x) => !real(x))) continue;
    const r = l.text.match(REPEAT_HEADING);
    if (!r && !STUCK_HEADING.test(l.text)) continue;
    const label = (r ? r[1] : l.text).trim().replace(/:$/, "").replace(/\s+/g, " ");
    const name = label.replace(/^./, (c) => c.toUpperCase());
    const times = r ? Number(r[2] ?? r[3]) : 1;
    changes.push(`${s.label}: “${l.text.trim()}” is its name${times > 1 ? `, played ×${times}` : ""}`);
    s.label = name;
    s.kind = kindOf(name);
    s.lines = s.lines.slice(first + 1);
    if (times > 1) order = order.flatMap((id) => (id === s.id ? Array(times).fill(id) : [id]));
  }
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const at = s.lines.findIndex((l, j) => j > 0 && !l.chords.length && STUCK_HEADING.test(l.text));
    if (at < 0) continue;
    const label = s.lines[at].text.trim().replace(/:$/, "");
    const rest: Section = { id: newId(), kind: kindOf(label), label, lines: s.lines.slice(at + 1) };
    s.lines = s.lines.slice(0, at);
    while (s.lines.length && !s.lines[s.lines.length - 1].text.trim() && !s.lines[s.lines.length - 1].chords.length) s.lines.pop();
    sections.splice(i + 1, 0, rest);
    order = order.flatMap((id) => (id === s.id ? [id, rest.id] : [id]));
    changes.push(`${s.label}: “${label}” is a section of its own`);
  }

  // 0c. A section a blank line split in two (two sections, one label, always played together) is one again.
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    if (a.label !== b.label) continue;
    const together = order.every((id, j) => (id === a.id ? order[j + 1] === b.id : id === b.id ? order[j - 1] === a.id : true));
    if (!together || !order.includes(a.id)) continue;
    a.lines = [...a.lines, { text: "", chords: [] }, ...b.lines];
    sections.splice(i + 1, 1);
    order = order.filter((id) => id !== b.id);
    changes.push(`${a.label}: its two parts are one section again`);
    i--;
  }
  // Empty sections (all their lines were taken out) go.
  const empty = new Set(
    sections
      .filter(
        (s) => !s.lines.some((l) => l.text.trim() || l.chords.length) && original.sections.some((o) => o.id === s.id && o.lines.length),
      )
      .map((s) => s.id),
  );
  if (empty.size) {
    sections = sections.filter((s) => !empty.has(s.id));
    order = order.filter((id) => !empty.has(id));
  }

  // 1. Chords kept as words.
  for (const s of sections) {
    const { lines, fixed } = chordLines(s.lines);
    if (fixed) {
      s.lines = lines;
      changes.push(`${s.label}: ${fixed === 1 ? "a line of chords" : `${fixed} lines of chords`} read as chords`);
    }
  }

  /** The section a cue names, as it would be played at order position `at`: the last one so named before it, or the first after. */
  const named = (cue: Extract<Cue, { kind: "section" }>, at: number, not: string): Section | undefined => {
    const map = byId();
    const kind = kindOf(cue.name);
    const fits = (s: Section) => s.id !== not && s.lines.some((l) => l.text.trim() || l.chords.length) && kindOf(s.label) === kind;
    const exact = (s: Section) => fits(s) && (cue.n ? (s.label.match(/\d+/)?.[0] ?? "1") === cue.n : true);
    const seq = order.map((id) => map.get(id)!).filter(Boolean);
    const before = seq.slice(0, at).reverse();
    const after = seq.slice(at);
    if (cue.n) return [...seq, ...sections].find(exact);
    return before.find(fits) ?? after.find(fits) ?? sections.find(fits);
  };

  // 2. Cues, section by section through the order. Each section's cue lines are looked at once.
  const done = new Set<string>();
  for (let at = 0; at < order.length; at++) {
    const s = byId().get(order[at]);
    if (!s || done.has(s.id)) continue;
    done.add(s.id);
    const before: string[] = [];
    const after: string[] = [];
    let times = 1;
    const kept: Line[] = [];
    const real = s.lines.filter((l) => l.text.trim() || l.chords.length);
    const onlyCues = real.length > 0 && real.every((l) => !l.chords.length && cueOf(l.text));
    real.forEach((l) => {
      const cue = !l.chords.length ? cueOf(l.text) : null;
      const i = real.indexOf(l);
      const atEnd = real.slice(i + 1).every((x) => !x.chords.length && cueOf(x.text));
      const atStart = real.slice(0, i).every((x) => !x.chords.length && cueOf(x.text));
      if (cue?.kind === "section" && (atEnd || atStart)) {
        const target = named(cue, at, s.id);
        if (target) {
          const ids = Array(cue.times).fill(target.id);
          if (atStart && !atEnd) before.push(...ids);
          else after.push(...ids);
          changes.push(
            `${s.label}: “${l.text.trim()}” is ${target.label}${cue.times > 1 ? ` ×${cue.times}` : ""}, played ${atStart && !onlyCues && !atEnd ? "before" : "after"}`,
          );
          return;
        }
      }
      if (cue?.kind === "times" && atEnd && i > 0) {
        times = cue.times;
        changes.push(`${s.label}: “${l.text.trim()}” plays it ×${cue.times}`);
        return;
      }
      kept.push(l);
    });
    // A section that's only a cue ("Verse 4: (Chorus x2)") is the section it names.
    if (onlyCues && before.length + after.length > 0 && !kept.length) {
      // Every time it's played: a cue section can be in the order more than once.
      order = order.flatMap((id) => (id === s.id ? [...before, ...after] : [id]));
      at += before.length + after.length - 1;
      continue;
    }
    // "Chorus: (x2)", a heading with only a repeat mark: the section it names, played that often.
    if (real.length === 1 && cueOf(real[0].text)?.kind === "times" && !kept.length) {
      const target = named({ kind: "section", name: s.label, n: "", times: 1 }, at, s.id);
      const t = cueOf(real[0].text)!.times;
      const prev = target ?? byId().get(order[at - 1]);
      if (prev) {
        const ids = Array(target ? t : t - 1).fill(prev.id);
        order = target ? order.flatMap((id) => (id === s.id ? ids : [id])) : [...order.slice(0, at), ...ids, ...order.slice(at + 1)];
        changes.push(`${s.label}: “${real[0].text.trim()}” is ${prev.label} ×${t}`);
        at += (target ? t : t - 1) - 1;
        continue;
      }
    }
    if (kept.length !== real.length) s.lines = kept;
    // Every time this section is played, its cues come with it.
    const out: string[] = [];
    for (let j = 0; j < order.length; j++) {
      if (order[j] !== s.id) {
        out.push(order[j]);
        continue;
      }
      out.push(...before, ...Array(times).fill(s.id), ...after);
    }
    const grew = out.length - order.length;
    const firstHere = order.indexOf(s.id);
    order = out;
    if (firstHere >= 0 && firstHere < at) at += grew;
  }

  // 3. A section that was only a cue isn't played any more: it goes. (One never played stays as it was.)
  const played = new Set(order);
  const wasPlayed = new Set([...original.order, ...sections.filter((s) => !original.sections.some((o) => o.id === s.id)).map((s) => s.id)]);
  sections = sections.filter((s) => played.has(s.id) || !wasPlayed.has(s.id));

  // 4. Verses numbered in a run again when a cue that was a verse ("Verse 4: (Chorus)") leaves a gap.
  const verses = sections.filter((s) => /^verse\s*\d+$/i.test(s.label));
  const nums = verses.map((s) => Number(s.label.match(/\d+/)![0]));
  const inOrder = [...verses].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (verses.length && nums.length === new Set(nums).size && Math.max(...nums) > verses.length) {
    inOrder.forEach((s, i) => {
      const label = `Verse ${i + 1}`;
      if (s.label !== label) {
        changes.push(`${s.label} is now ${label}`);
        s.label = label;
      }
    });
  }

  const cleaned: Song = changes.length ? { ...original, sections, order, note } : original;
  if (changes.length && !note) delete cleaned.note;
  const tidied = tidyNote(cleaned);
  changes.push(...tidied.changes);
  return { song: changes.length ? tidied.song : original, changes };
}
