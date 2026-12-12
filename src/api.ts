// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Reaching the web, reading backups and tidying: in the app, Rust commands (src-tauri/src); in the
// browser prototype, the dev server's routes (server/proxy.ts), which answer the same questions.
import { invoke } from "@tauri-apps/api/core";
import { inApp } from "./platform";

/** A command's failure arrives as its message; it becomes an Error, as a failed route's does. */
async function command<T>(name: string, args?: Record<string, unknown> | Uint8Array): Promise<T> {
  try {
    return await invoke<T>(name, args);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : e instanceof Error ? e.message : String(e), { cause: e });
  }
}

async function ask<T>(path: string, params: Record<string, string>, name: string): Promise<T> {
  if (inApp()) return command<T>(name, params);
  const r = await fetch(`${path}?${new URLSearchParams(params)}`);
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status}).`);
  return body;
}

export type FetchedPage = { url: string; contentType: string; body: string };
export type LyricsHit = { id: number; title: string; artist: string; album: string; duration: number; lyrics: string };

export const fetchPage = (url: string) => ask<FetchedPage>("/api/page", { url }, "fetch_page");
export const searchLyrics = (q: string) => ask<LyricsHit[]>("/api/lyrics", { q }, "search_lyrics");
export const lookUpTempo = (title: string, artist: string) =>
  ask<{ bpm: number | null; source: string | null }>("/api/tempo", { title, artist }, "look_up_tempo");

export type SongHit = { title: string; url: string; site: string; snippet: string; kind: "chords" | "tab" | "page" };
export const searchSongs = (q: string) => ask<SongHit[]>("/api/search", { q }, "search_songs");

export type TidyInput = { chordpro: string; pageText?: string; title?: string; artist?: string; url?: string };
/** The song tidied by the Claude CLI on the Mac: junk out, sections named, repeats folded. */
export async function tidySong(input: TidyInput): Promise<{ chordpro: string; model: string; seconds: number }> {
  if (inApp()) return command("tidy_song", { input });
  const r = await fetch("/api/tidy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  const body = (await r.json()) as { chordpro: string; model: string; seconds: number; error?: string };
  if (!r.ok) throw new Error(body.error ?? `Tidying failed (${r.status}).`);
  return body;
}

export type BackupSong = {
  id: string;
  title: string;
  artist: string;
  key: string;
  content: string;
  flow?: string;
  file?: string;
  notes?: string[];
  /** When the song went into the OnSong library: an ISO time. */
  added?: string;
};
export type BackupSet = { name: string; date: string | null; songs: string[] };
/** The songs and sets in an OnSong backup, read in Rust (src-tauri/src/onsong.rs) or on the dev server. */
export async function readOnSongBackup(file: File): Promise<{ songs: BackupSong[]; sets: BackupSet[] }> {
  if (inApp()) return command("read_onsong_backup", new Uint8Array(await file.arrayBuffer()));
  const r = await fetch("/api/onsong-backup", { method: "POST", headers: { "Content-Type": "application/zip" }, body: file });
  const body = (await r.json()) as { songs: BackupSong[]; sets: BackupSet[]; error?: string };
  if (!r.ok) throw new Error(body.error ?? `The backup couldn't be read (${r.status}).`);
  return body;
}
