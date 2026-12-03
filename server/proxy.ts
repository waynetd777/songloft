// The dev server's fetch proxy. A browser page can't read other sites (they don't send CORS headers),
// so the prototype asks the dev server, which fetches for it. In the Tauri app the Rust side does this.
//
//   /api/page?url=…            the page at a link the user pasted (http/https only, no private addresses)
//   /api/lyrics?q=…            LRCLIB search: plain lyrics
//   /api/tempo?title=…&artist=…  Deezer search, then the track's BPM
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
    return mapped ? isPrivateAddress(mapped[1]) : false;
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
    throw new Error("That isn't a web address.");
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

/** The tempo of the song from Deezer: the median BPM of the tracks whose title matches (Deezer leaves
 *  many at 0, and often counts ballads at double time, which the import screen lets the user halve). */
async function tempo(q: URLSearchParams) {
  const title = (q.get("title") ?? "").trim();
  const artist = (q.get("artist") ?? "").trim();
  if (!title) throw new Error("A title is needed to look up the tempo.");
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
  if (!bpms.length) return { bpm: null, tracks: matching.length };
  bpms.sort((a, b) => a - b);
  return { bpm: Math.round(bpms[Math.floor(bpms.length / 2)]), tracks: bpms.length };
}

const routes: Record<string, (q: URLSearchParams) => Promise<unknown>> = { "/api/page": page, "/api/lyrics": lyrics, "/api/tempo": tempo };

export function proxy(req: IncomingMessage, res: ServerResponse, next: Next) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const route = routes[url.pathname];
  if (!route) return next();
  route(url.searchParams).then(
    (body) => send(res, 200, body),
    (err: unknown) => send(res, 400, { error: err instanceof Error ? err.message : String(err) }),
  );
}
