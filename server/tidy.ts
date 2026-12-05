// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Tidying an imported song with the Claude CLI (`claude -p`). Code reads the sheet and places the chords
// (exactly, from the columns they were written in); Claude then takes out what isn't the song, names the
// sections, folds repeats and fills in what the page said about key and tempo, and hands back ChordPro.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLAUDE = process.env.SONGLOFT_CLAUDE ?? "claude";
const MODEL = process.env.SONGLOFT_TIDY_MODEL ?? "sonnet";
const TIMEOUT_MS = 150_000;
const MAX_INPUT = 40_000;

const SYSTEM = `You clean up song chord sheets for a songbook app. You receive a song in ChordPro, read automatically from a web page or pasted text, and maybe the page's text too. Reply with only the cleaned song in ChordPro: no commentary, no code fences.

Output format:
- First {title: …}, {artist: …}, {key: …}. Add {tempo: N} only if the source states a tempo or BPM; {time: 3/4} only if it states a time signature, or the song is clearly in 3/4 or 6/8.
- Each section as {start_of_verse: Verse 1} … {end_of_verse}, {start_of_chorus: Chorus} … {end_of_chorus}, {start_of_bridge: Bridge} … {end_of_bridge}; any other section (Intro, Pre-Chorus, Interlude, Tag, Outro, Instrumental) as {start_of_part: Pre-Chorus} … {end_of_part}.
- Chords inline in square brackets, immediately before the syllable they fall on: "A[G]mazing [G7]grace". A line of chords with no words (an intro, an instrumental) keeps the chords with spaces between: "[G] [C] [G] [D]".
- When a section is played again with the same words, don't write it out again: write {repeat: Chorus} with its exact label. "x2", "repeat chorus", "(Chorus)" and the like become {repeat: …} lines in the right place.

Rules:
- Keep every chord exactly on the syllable it is on in the input. Never move, add, drop or change a chord, except to remove chord diagrams, fingerings and tab notation.
- Keep the words exactly as written, except to fix obvious damage from the web page (broken characters, words run together by the page's layout).
- Remove everything that isn't the song: site names, menus, ads, ratings, comments, "chords by", tab legends, strumming patterns, capo and tuning notes, copyright and CCLI lines, links, and blank or junk sections.
- Name sections Verse 1, Verse 2 …, Chorus, Pre-Chorus, Bridge, Intro, Interlude, Tag, Outro. Keep the source's numbering; number verses that aren't.
- The key is the key the chords are written in, from the chords themselves; a key the page states is only a hint.
- Use the title and artist the page gives (the hints say what was found); fix their capitalisation. Leave artist empty if unknown.`;

export type TidyInput = { chordpro: string; pageText?: string; title?: string; artist?: string; url?: string };

function prompt(t: TidyInput): string {
  let p = "";
  if (t.title || t.artist || t.url) p += `Hints: title "${t.title ?? ""}", artist "${t.artist ?? ""}", from ${t.url ?? "pasted text"}\n\n`;
  p += `Song as read:\n${t.chordpro.slice(0, MAX_INPUT)}\n`;
  if (t.pageText) p += `\nThe page's text, for anything the reading missed:\n${t.pageText.slice(0, MAX_INPUT)}\n`;
  return p;
}

export function tidy(input: TidyInput): Promise<{ chordpro: string; model: string; seconds: number }> {
  const started = Date.now();
  // An empty folder, and no settings, MCP servers or tools: the CLI does one answer and nothing else.
  const cwd = mkdtempSync(join(tmpdir(), "songloft-tidy-"));
  const args = [
    "-p",
    "--model",
    MODEL,
    "--output-format",
    "json",
    "--tools",
    "",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--system-prompt",
    SYSTEM,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Claude took too long to tidy the song."));
    }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      reject(new Error(e.code === "ENOENT" ? "The Claude CLI isn't installed (no `claude` on the PATH)." : e.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      rmSync(cwd, { recursive: true, force: true });
      try {
        const res = JSON.parse(out) as { result?: string; is_error?: boolean };
        if (code !== 0 || res.is_error || !res.result) throw new Error(res.result || err.trim() || `claude exited with ${code}`);
        const chordpro = res.result
          .replace(/^\s*```[a-z]*\n/i, "")
          .replace(/\n```\s*$/, "")
          .trim();
        resolve({ chordpro, model: MODEL, seconds: Math.round((Date.now() - started) / 1000) });
      } catch (e) {
        reject(new Error(`Claude couldn't tidy the song: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400)));
      }
    });
    child.stdin.end(prompt(input));
  });
}
