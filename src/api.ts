// Reaching the web through the dev server's fetch proxy (server/proxy.ts). The Tauri app will answer
// the same questions from Rust.

async function ask<T>(path: string, params: Record<string, string>): Promise<T> {
  const r = await fetch(`${path}?${new URLSearchParams(params)}`);
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status}).`);
  return body;
}

export type FetchedPage = { url: string; contentType: string; body: string };
export type LyricsHit = { id: number; title: string; artist: string; album: string; duration: number; lyrics: string };

export const fetchPage = (url: string) => ask<FetchedPage>("/api/page", { url });
export const searchLyrics = (q: string) => ask<LyricsHit[]>("/api/lyrics", { q });
export const lookUpTempo = (title: string, artist: string) =>
  ask<{ bpm: number | null; source: string | null }>("/api/tempo", { title, artist });

export type SongHit = { title: string; url: string; site: string; snippet: string; kind: "chords" | "tab" | "page" };
export const searchSongs = (q: string) => ask<SongHit[]>("/api/search", { q });

export type TidyInput = { chordpro: string; pageText?: string; title?: string; artist?: string; url?: string };
/** The song tidied by the Claude CLI on the dev server: junk out, sections named, repeats folded. */
export async function tidySong(input: TidyInput): Promise<{ chordpro: string; model: string; seconds: number }> {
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
};
export type BackupSet = { name: string; date: string | null; songs: string[] };
/** The songs and sets in an OnSong backup, read on the dev server (server/onsong.ts). */
export async function readOnSongBackup(file: File): Promise<{ songs: BackupSong[]; sets: BackupSet[] }> {
  const r = await fetch("/api/onsong-backup", { method: "POST", headers: { "Content-Type": "application/zip" }, body: file });
  const body = (await r.json()) as { songs: BackupSong[]; sets: BackupSet[]; error?: string };
  if (!r.ok) throw new Error(body.error ?? `The backup couldn't be read (${r.status}).`);
  return body;
}
