// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Finding chord pages for a song: a DuckDuckGo search (its plain HTML page), keeping the results from
// chord sites, best first. The user picks one; the page is then fetched like a pasted link.
import https from "node:https";

export type Hit = { title: string; url: string; site: string; snippet: string; kind: "chords" | "tab" | "page" };

// Sites whose pages hold a chord sheet as text, roughly best first. Others still show, after these.
const CHORD_SITES = [
  "ultimate-guitar.com",
  "worshipchords.com",
  "worshipchords.net",
  "pnwchords.com",
  "e-chords.com",
  "psalmnote.com",
  "free-chords.com",
  "chordsequence.com",
  "worshiptogether.com",
  "chordie.com",
  "azchords.com",
  "guitartabsexplorer.com",
  "songsterr.com",
  "lacuerda.net",
  "cifraclub.com",
];
// Pages that never hold a sheet as text: videos, streams, chord-detection from audio, sellers.
const SKIP = [
  "youtube.com",
  "youtu.be",
  "spotify.com",
  "apple.com",
  "chordify.net",
  "chordu.com",
  "praisecharts.com",
  "songselect.ccli.com",
  "musicnotes.com",
  "facebook.com",
  "pinterest.",
];

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/** Whether a host is this site or a subdomain of it: "notexample.com" isn't "example.com". */
export function onSite(host: string, site: string): boolean {
  return host === site || host.endsWith(`.${site}`);
}

// As in src/html.ts, which the server's own TypeScript project can't import.
function removeAll(s: string, re: RegExp): string {
  let before: string;
  do {
    before = s;
    s = s.replace(re, "");
  } while (s !== before);
  return s;
}

function decode(s: string): string {
  return (
    removeAll(s, /<[^>]+>/g)
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      // Last, so "&amp;lt;" reads as "&lt;" rather than being decoded twice.
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function realUrl(href: string): string | null {
  // Results link through duckduckgo.com/l/?uddg=<the real address>.
  try {
    const u = new URL(href, "https://duckduckgo.com");
    const target = u.searchParams.get("uddg");
    return target ?? (onSite(u.hostname, "duckduckgo.com") ? null : u.toString());
  } catch {
    return null;
  }
}

// Site names and labels a result's title carries besides the song: "… (Chords) - Ultimate-Guitar.Com".
const SITE_WORDS =
  /ultimate[- ]?guitar(\.com)?|worship ?chords|worship together|pnwchords|e-chords|psalmnote|chordie|cifra club|chords easy|guitaretab|reawaken hymns|essential worship/i;

/** A result's title as a song name: the site name and "(Chords)" taken off, and "Artist - Title" turned round. */
export function cleanTitle(raw: string): string {
  // Site names after a spaced separator at the end: " - Ultimate-Guitar.Com", " | E-CHORDS".
  const parts = raw.split(/\s+[-|–—·]\s+/);
  while (parts.length > 1 && (SITE_WORDS.test(parts[parts.length - 1]) || /^ver(sion)? ?\d+$/i.test(parts[parts.length - 1]))) parts.pop();
  const t = parts
    .join(" - ")
    .replace(/\s*\((chords?|acordes|tabs?|ver(sion)? ?\d+)\)/gi, "")
    .replace(/\s+(chords?(\s*(&|and)\s*lyrics)?|lyrics and chords|tabs?)\b/gi, "")
    .replace(/\s+-\s+ver(sion)? ?\d+$/i, "")
    .trim();
  return t || raw;
}

function rank(site: string): number {
  const i = CHORD_SITES.findIndex((s) => site === s || site.endsWith("." + s));
  return i < 0 ? CHORD_SITES.length : i;
}

/** A plain HTTPS POST. Node's fetch adds headers that DuckDuckGo answers with a bot check. */
function post(url: string, body: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "POST",
        timeout: 12_000,
        headers: {
          "User-Agent": BROWSER_UA,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "*/*",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (d) => (text += d));
        res.on("end", () =>
          res.statusCode === 200 ? resolve(text) : reject(new Error(`The search answered ${res.statusCode}; try again in a minute.`)),
        );
      },
    );
    req.on("timeout", () => req.destroy(new Error("The search took too long.")));
    req.on("error", reject);
    req.end(body);
  });
}

export async function searchChords(query: string): Promise<Hit[]> {
  const q = `${query} chords`;
  const html = await post("https://html.duckduckgo.com/html/", new URLSearchParams({ q }).toString());
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (const block of html.split(/<div class="result results_links/).slice(1)) {
    const a = block.match(/class="result__a" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const url = realUrl(a[1].replace(/&amp;/g, "&"));
    if (!url || seen.has(url)) continue;
    if (!URL.canParse(url)) continue;
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (SKIP.some((s) => host.includes(s)) || /\.pdf($|\?)/i.test(url)) continue;
    // Ultimate Guitar's paid "Pro" and "Official" versions aren't readable.
    if (onSite(host, "ultimate-guitar.com") && !/\/tab\//.test(url)) continue;
    // Translated copies of a site ("es.ultimate-guitar.com") hold the same sheet with foreign labels.
    if (/^(es|de|fr|pt|it|ru|pl|ja|ko|zh)\./.test(host)) continue;
    seen.add(url);
    const snippet = decode(block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "");
    const kind = /-chords-\d+|\/chords?\b|chords/i.test(url) ? "chords" : /-tabs?-\d+|\/tabs?\//i.test(url) ? "tab" : "page";
    hits.push({ title: cleanTitle(decode(a[2])), url, site: host, snippet, kind });
  }
  // Chord sheets before tabs, and known chord sites before the rest; otherwise the search's order.
  return hits
    .map((h, i) => ({ h, i }))
    .sort((a, b) => (a.h.kind === "tab" ? 1 : 0) - (b.h.kind === "tab" ? 1 : 0) || rank(a.h.site) - rank(b.h.site) || a.i - b.i)
    .map(({ h }) => h)
    .slice(0, 15);
}
