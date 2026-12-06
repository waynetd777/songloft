// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Chord names: reading them, spelling them in a key, and transposing.

export const KEYS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"] as const;

const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Major keys written with flats. A minor key uses its relative major's spelling.
const FLAT_KEYS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb

export type Chord = { root: number; quality: string; bass: number | null };

const NOTE = "([A-G])([#b♯♭]?)";
const CHORD_RE = new RegExp(`^${NOTE}((?:maj|min|m|M|dim|aug|sus|add|°|ø|\\+|-|\\d|\\(|\\)|b|#|♭|♯|alt|no)*)(?:/${NOTE})?$`);

function pitch(letter: string, acc: string): number {
  let n = LETTER[letter];
  if (acc === "#" || acc === "♯") n += 1;
  if (acc === "b" || acc === "♭") n -= 1;
  return (n + 12) % 12;
}

/** Reads a chord name such as "F#m7/C#", or null when it isn't one. */
export function parseChord(text: string): Chord | null {
  const m = text.trim().match(CHORD_RE);
  if (!m) return null;
  return { root: pitch(m[1], m[2]), quality: m[3] ?? "", bass: m[4] ? pitch(m[4], m[5] ?? "") : null };
}

export function isChord(text: string): boolean {
  return parseChord(text) !== null;
}

/** The pitch class of a key name ("E♭", "Bb", "F#m"), and whether it is minor. */
export function parseKey(key: string): { tonic: number; minor: boolean } | null {
  const m = key.trim().match(/^([A-G])([#b♯♭]?)(m|min|minor)?$/);
  if (!m) return null;
  return { tonic: pitch(m[1], m[2]), minor: !!m[3] };
}

function spellsWithFlats(key: { tonic: number; minor: boolean }): boolean {
  const major = key.minor ? (key.tonic + 3) % 12 : key.tonic;
  return FLAT_KEYS.has(major);
}

function name(n: number, flats: boolean): string {
  const s = (flats ? FLAT : SHARP)[(n + 120) % 12];
  return s.replace("b", "♭").replace("#", "♯");
}

/** A chord's root in a key. A flat key spells every note with flats. A sharp key (or C) spells with
 *  sharps, but not the chords borrowed from a tone below the tonic and a minor third above it: B♭ and
 *  E♭ in C, not A♯ and D♯. In a major key the flat sixth is a flat too (A♭ in C); in a minor one that
 *  note is the leading tone (G♯ in A minor), so it stays a sharp. */
function spell(n: number, key: { tonic: number; minor: boolean }): string {
  if (spellsWithFlats(key)) return name(n, true);
  const major = key.minor ? (key.tonic + 3) % 12 : key.tonic;
  const degree = (n - major + 120) % 12;
  return name(n, degree === 3 || degree === 10 || (degree === 8 && !key.minor));
}

const LETTERS = "CDEFGAB";
// how many letters above the root a bass note is, by the semitones between them (a third is two letters on)
const STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];

/** A bass note, named from its chord rather than the key: E/G♯ (the chord's third), never E/A♭. The
 *  key's spelling is kept where that would need a double accidental or a name like E♯ or C♭. */
function bassName(root: string, rootPitch: number, bass: number, fallback: string): string {
  const letter = LETTERS[(LETTERS.indexOf(root[0]) + STEPS[(bass - rootPitch + 120) % 12]) % 7];
  const acc = ((bass - LETTER[letter] + 126) % 12) - 6;
  const named = acc === 0 ? letter : acc === 1 ? letter + "♯" : acc === -1 ? letter + "♭" : "";
  return !named || ["E♯", "B♯", "C♭", "F♭"].includes(named) ? fallback : named;
}

/** A key's name, spelled the way the key is usually written ("E♭", "F♯m"). */
export function keyName(tonic: number, minor = false): string {
  const flats = spellsWithFlats({ tonic, minor });
  return name(tonic, flats) + (minor ? "m" : "");
}

/** The chord moved by `semitones`, spelled for the key it lands in. Text that isn't a chord is kept. */
export function transposeChord(text: string, semitones: number, key: string): string {
  const c = parseChord(text);
  if (!c) return text;
  const k = parseKey(key);
  const target = k ? { tonic: (k.tonic + semitones + 120) % 12, minor: k.minor } : { tonic: 0, minor: false };
  const root = spell(c.root + semitones, target);
  const bass = c.bass === null ? "" : "/" + bassName(root, c.root + semitones, c.bass + semitones, spell(c.bass + semitones, target));
  return root + c.quality + bass;
}

/** The key `key` moved by `semitones`. */
export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key);
  if (!k) return key;
  return keyName((k.tonic + semitones + 120) % 12, k.minor);
}

/** Semitones from one key to another, the shorter way round (−5 … +6). */
export function interval(from: string, to: string): number {
  const a = parseKey(from);
  const b = parseKey(to);
  if (!a || !b) return 0;
  let d = (b.tonic - a.tonic + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}

/** A guess at a song's key from its chords: the first chord's root, minor if the chord is. */
export function guessKey(chords: string[]): string {
  for (const t of chords) {
    const c = parseChord(t);
    if (c) return keyName(c.root, /^m(?!aj)/.test(c.quality));
  }
  return "C";
}

// Chords that belong to a major key, as (semitones above the tonic, minor?): I ii iii IV V vi.
const DIATONIC: [number, boolean][] = [
  [0, false],
  [2, true],
  [4, true],
  [5, false],
  [7, false],
  [9, true],
];

function fit(chords: Chord[], tonic: number): number {
  let score = 0;
  for (const c of chords) {
    const minor = /^m(?!aj)/.test(c.quality);
    const deg = (c.root - tonic + 12) % 12;
    if (DIATONIC.some(([d, m]) => d === deg && m === minor)) score += 1;
    else if (DIATONIC.some(([d]) => d === deg)) score += 0.5;
  }
  if (chords[0] && chords[0].root === tonic) score += 1.5;
  if (chords.at(-1)?.root === tonic) score += 2;
  return score;
}

/** The key a song's chords are in: the major key they fit best, or its relative minor when the song
 *  starts and ends on that minor chord. A declared key wins when it fits as well as the best. */
export function estimateKey(names: string[], declared?: string): string {
  const chords = names.map(parseChord).filter((c): c is Chord => c !== null);
  if (!chords.length) return declared && parseKey(declared) ? transposeKey(declared, 0) : "C";
  const scores = Array.from({ length: 12 }, (_, t) => fit(chords, t));
  const best = Math.max(...scores);
  const d = declared ? parseKey(declared) : null;
  if (d) {
    const major = d.minor ? (d.tonic + 3) % 12 : d.tonic;
    // The declared key stands when its chords fit; its mode follows the chord the song ends on.
    if (scores[major] >= best) {
      const last = chords.at(-1);
      if (d.minor && last?.root === major) return keyName(major, false);
      return keyName(d.tonic, d.minor);
    }
  }
  const tonic = scores.indexOf(best);
  const rel = (tonic + 9) % 12;
  const isMinor = (c?: Chord) => !!c && c.root === rel && /^m(?!aj)/.test(c.quality);
  if (isMinor(chords.at(-1)) && (isMinor(chords[0]) || chords[0]?.root !== tonic)) return keyName(rel, true);
  return keyName(tonic, false);
}
