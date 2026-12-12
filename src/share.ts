// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Getting songs out: one song shared with someone (as text, or as ChordPro that OnSong and other chord
// apps read), and the whole library backed up to one file and restored from it.
import { transposeChord, transposeKey } from "./chords";
import type { Setlist } from "./sets";
import type { Line, Section, Song } from "./song";
import { invoke } from "@tauri-apps/api/core";
import { HANDHELD, onDesktop, onIOS } from "./platform";

/** The song as it's played: its chords and key moved to the key chosen, so the team plays it there. */
export function asPlayed(song: Song): Song {
  if (!song.transpose) return song;
  const t = (c: string) => transposeChord(c, song.transpose, song.key);
  return {
    ...song,
    key: transposeKey(song.key, song.transpose),
    transpose: 0,
    sections: song.sections.map((s) => ({
      ...s,
      lines: s.lines.map((l) => ({ ...l, chords: l.chords.map((c) => ({ ...c, chord: t(c.chord) })) })),
    })),
  };
}

/** Each section in playing order, written out every time it's played: other apps don't know Songloft's repeats. */
function played(song: Song): Section[] {
  return song.order.map((id) => song.sections.find((s) => s.id === id)).filter((s): s is Section => !!s);
}

const facts = (song: Song) =>
  [`Key: ${song.key}`, song.bpm ? `Tempo: ${song.bpm}` : "", song.beats !== 4 ? `Time: ${song.beats}/4` : ""].filter(Boolean);

/** ChordPro, with the chords inline ("[G]Amazing [G7]grace"). The note goes in as comments at the top. */
export function songAsChordPro(original: Song): string {
  const song = asPlayed(original);
  const out = [`{title: ${song.title}}`];
  if (song.artist) out.push(`{artist: ${song.artist}}`);
  out.push(`{key: ${song.key}}`);
  if (song.bpm) out.push(`{tempo: ${song.bpm}}`);
  if (song.beats !== 4) out.push(`{time: ${song.beats}/4}`);
  for (const l of song.note?.split("\n") ?? []) if (l.trim()) out.push(`{comment: ${l.trim()}}`);
  for (const s of played(song)) {
    out.push("");
    const env = s.kind === "verse" || s.kind === "chorus" || s.kind === "bridge" ? s.kind : null;
    out.push(env ? `{start_of_${env}: ${s.label}}` : `{comment: ${s.label}}`);
    for (const l of s.lines) out.push(inline(l));
    if (env) out.push(`{end_of_${env}}`);
  }
  return out.join("\n") + "\n";
}

export function inline(l: Line): string {
  const chords = [...l.chords].sort((a, b) => a.at - b.at);
  // A chord past the last letter (over a held note) is written after spaces to reach it.
  const words = l.text.padEnd(Math.max(l.text.length, ...chords.map((c) => c.at)), " ");
  let out = "";
  let at = 0;
  for (const c of chords) {
    out += words.slice(at, c.at) + `[${c.chord}]`;
    at = c.at;
  }
  return (out + words.slice(at)).replace(/\s+$/, "");
}

/** Chords over the words, in a fixed-width font's columns, as a message or a printed sheet has them. */
export function songAsText(original: Song): string {
  const song = asPlayed(original);
  const out = [song.title];
  if (song.artist) out.push(song.artist);
  out.push(facts(song).join(" · "));
  if (song.note) out.push("", ...song.note.split("\n").map((l) => `Note: ${l}`));
  for (const s of played(song)) {
    out.push("", `[${s.label}]`);
    for (const l of s.lines) out.push(...overWords(l));
  }
  return out.join("\n") + "\n";
}

/** A line as two: the chords, each over its letter (pushed right if the one before is in the way), then the words. */
export function overWords(l: Line): string[] {
  if (!l.chords.length) return [l.text];
  let chords = "";
  for (const c of [...l.chords].sort((a, b) => a.at - b.at)) {
    const at = Math.max(c.at, chords.length ? chords.length + 1 : 0);
    chords = chords.padEnd(at, " ") + c.chord;
  }
  return l.text.trim() ? [chords, l.text] : [chords];
}

/** A file name from a title: what the Mac and the iPad allow, and short enough to read. */
export const fileName = (title: string) =>
  title
    .replace(/[/\\:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "Song";

// --- The library backed up ------------------------------------------------------------------------

export type Backup = { songloft: 1; saved: string; songs: Song[]; sets: Setlist[]; current: string | null };

export function makeBackup(songs: Song[], sets: Setlist[], current: string | null, now = new Date()): Backup {
  return { songloft: 1, saved: now.toISOString(), songs, sets, current };
}

/** The computer's daily backup (sync.rs `daily_backup`): a `.songloft` file in the app's data folder, written
 *  once a day, when the app is open that day and before a sync changes the library. Elsewhere, nothing. */
export async function dailyBackup(songs: Song[], sets: Setlist[], current: string | null): Promise<void> {
  if (!onDesktop()) return;
  await invoke("daily_backup", { text: JSON.stringify(makeBackup(songs, sets, current)) });
}

/** A backup read back, checked enough that a wrong file can't break the library. Throws, in words, if it isn't one. */
export function readBackup(text: string): Backup {
  let b: Partial<Backup>;
  try {
    b = JSON.parse(text) as Partial<Backup>;
  } catch {
    throw new Error("That isn't a Songloft backup: it can't be read.");
  }
  if (!b || b.songloft !== 1 || !Array.isArray(b.songs) || !Array.isArray(b.sets))
    throw new Error("That isn't a Songloft backup. Choose a .songloft file made with Back up.");
  const songOk = (s: Song) =>
    s && typeof s.id === "string" && typeof s.title === "string" && Array.isArray(s.sections) && Array.isArray(s.order);
  if (!b.songs.every(songOk)) throw new Error("That backup is damaged: some of its songs can't be read.");
  const ids = new Set(b.songs.map((s) => s.id));
  const sets = b.sets
    .filter((s) => s && typeof s.id === "string" && typeof s.date === "string" && Array.isArray(s.songs))
    .map((s) => ({ ...s, name: s.name ?? "", songs: s.songs.filter((id) => ids.has(id)) }));
  const current = sets.some((s) => s.id === b.current) ? (b.current as string) : null;
  return { songloft: 1, saved: typeof b.saved === "string" ? b.saved : "", songs: b.songs, sets, current };
}

/** Saves a file: on a Mac or PC, where the save dialog says (the folder's name, or null if cancelled); on
 *  Android, into the device's Downloads (MainActivity.kt); on an iPhone or iPad, through the share sheet;
 *  in the browser, as a download. */
export async function saveFile(name: string, text: string, type: string, kind: string): Promise<string | null> {
  const android = window.SongloftAndroid;
  if (android?.saveDownload) {
    if (!android.saveDownload(name, type, text)) throw new Error(`the ${HANDHELD}'s Downloads couldn't be written`);
    return "Downloads";
  }
  if (onIOS()) {
    // An iPhone or iPad: the share sheet, where Save to Files keeps it (a web view there has no downloads).
    try {
      await navigator.share({ files: [new File([text], name, { type })] });
      return "the place you chose";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return null;
      throw e;
    }
  }
  if (!onDesktop()) {
    download(name, text, type);
    return "Downloads";
  }
  const path = await invoke<string | null>("save_file", { name, text, kind });
  return path ? (path.split(/[\\/]/).slice(-2, -1)[0] ?? path) : null;
}

/** Whether the device's share sheet takes a file: Android's through the app's bridge (MainActivity.kt),
 *  elsewhere the web view's own (an iPhone, an iPad, Safari). Not on a Mac or PC: Save does it there. */
export function canShareFile(): boolean {
  if (window.SongloftAndroid?.shareFile) return true;
  return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File(["x"], "song.cho", { type: "text/plain" })] });
}

/** Opens the share sheet on a file (Messages, Mail, AirDrop, Nearby). Closing the sheet isn't a failure. */
export async function shareFile(name: string, text: string, type: string, title: string): Promise<void> {
  const android = window.SongloftAndroid;
  if (android?.shareFile) {
    if (!android.shareFile(name, type, text, title)) throw new Error("the share sheet couldn't be opened");
    return;
  }
  try {
    await navigator.share({ title, files: [new File([text], name, { type })] });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    throw e;
  }
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
