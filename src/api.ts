// Reaching the web through the dev server's fetch proxy (server/proxy.ts). The Tauri app will answer
// the same three questions from Rust.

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
export const lookUpTempo = (title: string, artist: string) => ask<{ bpm: number | null }>("/api/tempo", { title, artist });

/** A web search for chord pages for a song, opened in the browser. */
export function chordSearchUrl(title: string, artist: string): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(`${title} ${artist} chords`.trim())}`;
}
