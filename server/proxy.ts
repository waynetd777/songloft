// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The dev server's fetch proxy. A browser page can't read other sites (they don't send CORS headers),
// so the prototype asks the dev server, which fetches for it. In the Tauri app the Rust side does this.
//
//   /api/page?url=…            the page at a link the user pasted (http/https only, no private addresses)
//   /api/lyrics?q=…            LRCLIB search: plain lyrics
//   /api/tempo?title=…&artist=…  the song's BPM, from SongBPM or Deezer
//   /api/search?q=…            chord pages for a song (server/search.ts)
//   POST /api/tidy             a song tidied by the Claude CLI (server/tidy.ts)
//   POST /api/onsong-backup    the songs and sets in an OnSong backup sent as the body (server/onsong.ts)
import { searchChords } from "./search";
import { tidy, type TidyInput } from "./tidy";
import { readBackup } from "./onsong";
import { createWriteStream, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const UA = "Songloft/0.1 (prototype)";
const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 12_000;

type Next = (err?: unknown) => void;

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

/** True for loopback, private, link-local and other addresses a pasted link must not reach. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd")) return true;
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    // Node writes a mapped address in hex ("::ffff:7f00:1" for 127.0.0.1).
    const hex = v.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!hex) return false;
    const [hi, lo] = [parseInt(hex[1], 16), parseInt(hex[2], 16)];
    return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

async function checkUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That isn't a web address. Paste the whole link, starting with https://");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https links can be fetched.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addrs.length === 0 || addrs.some(isPrivateAddress)) throw new Error("That address is on a private network.");
  return url;
}

async function get(url: URL | string, accept = "text/html,application/json;q=0.9,*/*;q=0.8"): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // Redirects are followed by hand so each hop is checked against private addresses too.
    let current = typeof url === "string" ? new URL(url) : url;
    for (let hop = 0; hop < 5; hop++) {
      const r = await fetch(current, { headers: { "User-Agent": UA, Accept: accept }, redirect: "manual", signal: ctrl.signal });
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        current = await checkUrl(new URL(loc, current).toString());
        continue;
      }
      return r;
    }
    throw new Error("Too many redirects.");
  } finally {
    clearTimeout(timer);
  }
}

async function readText(r: Response): Promise<string> {
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error("That page is too large.");
  return new TextDecoder().decode(buf);
}

async function page(q: URLSearchParams) {
  const url = await checkUrl(q.get("url") ?? "");
  const r = await get(url);
  if (!r.ok) throw new Error(`The site answered ${r.status}.`);
  return { url: url.toString(), contentType: r.headers.get("content-type") ?? "", body: await readText(r) };
}

type LrcLib = { id: number; trackName: string; artistName: string; albumName?: string; duration?: number; plainLyrics?: string | null };

async function lyrics(q: URLSearchParams) {
  const term = (q.get("q") ?? "").trim();
  if (!term) throw new Error("Type a song title to search for.");
  const r = await get(`https://lrclib.net/api/search?q=${encodeURIComponent(term)}`, "application/json");
  if (!r.ok) throw new Error(`LRCLIB answered ${r.status}.`);
  const items = (await r.json()) as LrcLib[];
  return items
    .filter((i) => i.plainLyrics)
    .slice(0, 12)
    .map((i) => ({
      id: i.id,
      title: i.trackName,
      artist: i.artistName,
      album: i.albumName ?? "",
      duration: i.duration ?? 0,
      lyrics: i.plainLyrics,
    }));
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const slug = (s: string) => norm(s).replace(/ /g, "-");
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/** The tempo from SongBPM: its page for the song (at /@artist/title, or else its own search), which
 *  states "Tempo (BPM) 128". Null when there's no page. */
async function songBpm(title: string, artist: string): Promise<number | null> {
  const read = async (url: string) => {
    const r = await fetch(url, { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    const text = (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const bpm = Number(text.match(/Tempo \(BPM\)\s*(\d{2,3})/)?.[1] ?? text.match(/with a tempo of\s*(\d{2,3})\s*BPM/)?.[1]);
    return bpm > 30 ? bpm : null;
  };
  if (artist) {
    const direct = await read(`https://songbpm.com/@${slug(artist)}/${slug(title)}`).catch(() => null);
    if (direct) return direct;
  }
  return songBpmSearch(title, artist);
}

/** SongBPM's own search (a form posted to /searches, which goes on to the results), not a web search:
 *  the search engines turn away a computer that searches often. The result with the title (or either
 *  half of "A - B"), by the artist given, the studio recording first. Throws when SongBPM refuses. */
async function songBpmSearch(title: string, artist: string): Promise<number | null> {
  const r = await fetch("https://songbpm.com/searches", {
    method: "POST",
    headers: { "User-Agent": BROWSER_UA, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ query: `${title} ${artist}`.trim() }).toString(),
    signal: AbortSignal.timeout(45_000),
  });
  if (r.status === 429 || r.status === 403) throw new Error("SongBPM is resting after turning Songloft away; try again in half an hour.");
  if (!r.ok) return null;
  const html = await r.text();
  const hits = html
    .split('href="/@')
    .slice(1)
    .flatMap((block) => {
      const names = block.match(/uppercase sm:text-base">\s*([\s\S]*?)\s*<\/p>\s*<p[^>]*>\s*([\s\S]*?)\s*<\/p>/);
      const bpm = Number(block.match(/>BPM<\/span>\s*<span[^>]*>\s*(\d{2,3})\s*<\/span>/)?.[1]);
      const unescape = (x: string) =>
        x
          .replace(/&amp;/g, "&")
          .replace(/&#39;|&#x27;/g, "'")
          .replace(/&quot;/g, '"');
      return names && bpm > 30 ? [{ artist: unescape(names[1]), title: unescape(names[2]), bpm }] : [];
    });
  const titles = [title, ...title.split(" - ")].map(norm).filter(Boolean);
  const squash = (x: string) => norm(x).replace(/ /g, "");
  const by = squash(artist);
  const ours = hits.filter((h) => {
    const t = norm(h.title);
    const a = squash(h.artist);
    return t && titles.some((n) => t.startsWith(n) || n.startsWith(t)) && (!by || a.includes(by) || by.includes(a));
  });
  return (ours.find((h) => !/\blive\b|acoustic|remix|instrumental|karaoke|spontaneous/i.test(h.title)) ?? ours[0])?.bpm ?? null;
}

/** The tempo of the song: SongBPM first, then Deezer (which leaves it at 0 for most recent songs). Both
 *  often count ballads at double time, which the import screen lets the user halve. Deezer's is the
 *  median of the tracks whose title matches. */
async function tempo(q: URLSearchParams) {
  const title = (q.get("title") ?? "").trim();
  const artist = (q.get("artist") ?? "").trim();
  if (!title) throw new Error("A title is needed to look up the tempo.");
  const sb = await songBpm(title, artist);
  if (sb) return { bpm: sb, source: "SongBPM" };
  const s = await get(`https://api.deezer.com/search?q=${encodeURIComponent(`${title} ${artist}`.trim())}&limit=10`, "application/json");
  const found = ((await s.json()) as { data?: { id: number; title: string; title_short?: string }[] }).data ?? [];
  const want = norm(title);
  const matching = found
    .filter((h) => norm(h.title_short ?? h.title).startsWith(want) || want.startsWith(norm(h.title_short ?? h.title)))
    .slice(0, 6);
  const bpms: number[] = [];
  await Promise.all(
    matching.map(async (h) => {
      const t = await get(`https://api.deezer.com/track/${h.id}`, "application/json");
      const track = (await t.json()) as { bpm?: number };
      if (track.bpm && track.bpm > 30) bpms.push(track.bpm);
    }),
  );
  if (!bpms.length) return { bpm: null, source: null };
  bpms.sort((a, b) => a - b);
  return { bpm: Math.round(bpms[Math.floor(bpms.length / 2)]), source: "Deezer" };
}

async function search(q: URLSearchParams) {
  const term = (q.get("q") ?? "").trim();
  if (!term) throw new Error("Type a song title to search for.");
  return searchChords(term);
}

const routes: Record<string, (q: URLSearchParams) => Promise<unknown>> = {
  "/api/page": page,
  "/api/lyrics": lyrics,
  "/api/tempo": tempo,
  "/api/search": search,
};

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (d) => {
      body += d;
      if (body.length > MAX_BYTES) reject(new Error("Too much text."));
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

/** A backup can be large (it may hold recordings), so it goes to a file rather than into memory. */
const MAX_BACKUP = 4_000_000_000;
function readBackupBody(req: IncomingMessage): Promise<unknown> {
  const dir = mkdtempSync(join(tmpdir(), "songloft-upload-"));
  const path = join(dir, "backup.zip");
  const done = () => rmSync(dir, { recursive: true, force: true });
  return new Promise<unknown>((resolve, reject) => {
    let got = 0;
    const out = createWriteStream(path);
    req.on("data", (d: Buffer) => {
      got += d.length;
      if (got > MAX_BACKUP) {
        req.destroy();
        reject(new Error("That backup is too large."));
      }
    });
    req.pipe(out);
    out.on("finish", () => {
      try {
        resolve(readBackup(path));
      } catch (e) {
        reject(e);
      }
    });
    out.on("error", reject);
    req.on("error", reject);
  }).finally(done);
}

export function proxy(req: IncomingMessage, res: ServerResponse, next: Next) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const fail = (err: unknown) => send(res, 400, { error: err instanceof Error ? err.message : String(err) });
  if (url.pathname === "/api/tidy" && req.method === "POST") {
    readBody(req)
      .then((b) => tidy(JSON.parse(b) as TidyInput))
      .then((body) => send(res, 200, body), fail);
    return;
  }
  if (url.pathname === "/api/onsong-backup" && req.method === "POST") {
    readBackupBody(req).then((body) => send(res, 200, body), fail);
    return;
  }
  const route = routes[url.pathname];
  if (!route) return next();
  route(url.searchParams).then((body) => send(res, 200, body), fail);
}
