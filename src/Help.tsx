// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The user guide (docs/guide/*.md) in a tray on the right: the same text, so the two never drift apart.
// Each ## section folds; one is open at a time. Typing searches every section. ? or the top-right
// button opens and closes it; Esc or × closes it. It stays open while you use the song beside it.
// A search marks every match; Enter goes to the next one and Shift-Enter to the one before.
import adding from "../docs/guide/adding-songs.md?raw";
import library from "../docs/guide/library.md?raw";
import songScreen from "../docs/guide/song-screen.md?raw";
import playing from "../docs/guide/playing.md?raw";
import sets from "../docs/guide/sets.md?raw";
import editing from "../docs/guide/editing.md?raw";
import helpPage from "../docs/guide/help-and-shortcuts.md?raw";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { canUpdate, checkForUpdates } from "./Update";
import { shortcut } from "./links";
import { isTouch } from "./platform";
import { SearchInput } from "./ui";

type Section = { title: string; body: string[] };

/** The guide's ## sections, each with its lines. What only the docs on GitHub need is left out: the
 *  contents between the toc comments, screenshots, tables (markdown or HTML) and the link back to the docs. */
function sections(md: string): Section[] {
  const out: Section[] = [];
  let toc = false;
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line === "<!-- toc -->" || line === "<!-- /toc -->") {
      toc = line === "<!-- toc -->";
      continue;
    }
    if (
      toc ||
      line.startsWith("# ") ||
      line.startsWith("![") ||
      line.startsWith("|") ||
      line.startsWith("<") ||
      /^\[.*\]\(.*\)$/.test(line)
    )
      continue;
    // The guide writes shortcuts as the Mac has them; on Windows they read as Ctrl.
    if (line.startsWith("## ")) out.push({ title: line.slice(3), body: [] });
    else if (out.length) out[out.length - 1].body.push(shortcut(line));
  }
  return out;
}
const SECTIONS = [adding, library, songScreen, playing, sets, editing, helpPage].flatMap(sections);

/** Each match of the search in a piece of text, marked. */
function marked(text: string, q: string): ReactNode {
  if (!q) return text;
  const out: ReactNode[] = [];
  const low = text.toLowerCase();
  let at = 0;
  for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) {
    if (i > at) out.push(text.slice(at, i));
    out.push(
      <mark key={i} className="hit">
        {text.slice(i, i + q.length)}
      </mark>,
    );
    at = i + q.length;
  }
  if (!out.length) return text;
  if (at < text.length) out.push(text.slice(at));
  return out;
}

const PIECES = /(\*\*[^*]+\*\*|`[^`]+`)/;

/** How many marks a section gets: its title and each piece of its lines, as inline() splits them. */
function matches(s: Section, q: string): number {
  const inText = (t: string) => t.toLowerCase().split(q).length - 1;
  const pieces = s.body.flatMap((l) => (l.startsWith("- ") ? l.slice(2) : l).split(PIECES));
  return inText(s.title) + pieces.reduce((n, p) => n + inText(p.replace(/^\*\*|\*\*$|^`|`$/g, "")), 0);
}

/** Bold, and `keys`, in a line of the guide. */
function inline(text: string, q: string): ReactNode[] {
  return text.split(PIECES).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{marked(part.slice(2, -2), q)}</strong>;
    if (part.startsWith("`")) return <kbd key={i}>{marked(part.slice(1, -1), q)}</kbd>;
    return <span key={i}>{marked(part, q)}</span>;
  });
}

/** A section's text: paragraphs and - lists. That's all the guide uses (and a release's notes: Update.tsx). */
export function render(lines: string[], q = ""): ReactNode[] {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      out.push(
        <ul key={out.length}>
          {list.map((l, i) => (
            <li key={i}>{inline(l, q)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const line of lines) {
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (line) out.push(<p key={out.length}>{inline(line, q)}</p>);
  }
  flush();
  return out;
}

function Fold({ s, q, open, onToggle }: { s: Section; q: string; open: boolean; onToggle: (open: boolean) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      className="help-sec"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now === open) return;
        onToggle(now);
        if (now) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      }}
    >
      <summary>
        <svg className="help-chev" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>{marked(s.title, q)}</span>
      </summary>
      <div className="help-text">{render(s.body, q)}</div>
    </details>
  );
}

export function HelpTray({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [openTitle, setOpenTitle] = useState<string | null>(SECTIONS[0]?.title ?? null);
  const query = q.trim().toLowerCase();
  const hits = useMemo(
    () => (query ? SECTIONS.filter((s) => `${s.title}\n${s.body.join("\n")}`.toLowerCase().includes(query)) : SECTIONS),
    [query],
  );

  // The matches, counted the way they're marked, and the one you're on.
  const body = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const count = useMemo(() => (query ? hits.reduce((n, s) => n + matches(s, query), 0) : 0), [hits, query]);
  const now = count ? ((at % count) + count) % count : -1;
  useEffect(() => {
    const marks = body.current?.querySelectorAll("mark.hit");
    marks?.forEach((m, i) => m.classList.toggle("now", i === now));
    if (now >= 0) marks?.[now]?.scrollIntoView({ block: "center" });
  }, [now, query, count]);

  // Esc closes it, unless a dialog or a search box has used the Esc.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  return (
    <aside className="help-tray" aria-label="Help">
      <div className="help-head">
        <h2>How to use Songloft</h2>
        <button className="icon-btn" aria-label="Close help" data-tip="Close help" data-key="Esc" onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="help-find">
        <SearchInput
          autoFocus={!isTouch()}
          className="search"
          value={q}
          onChange={(v) => {
            setQ(v);
            setAt(0);
          }}
          placeholder="Search the help"
          aria-label="Search the help"
          data-tip="Enter for the next match, Shift-Enter for the one before"
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !count) return;
            e.preventDefault();
            setAt(now + (e.shiftKey ? -1 : 1));
          }}
        />
        <span className="help-count" aria-live="polite">
          {query ? (count ? `${now + 1} of ${count}` : "None") : ""}
        </span>
      </div>
      <div className="help-body" ref={body}>
        {hits.map((s) => (
          <Fold
            key={s.title}
            s={s}
            q={query}
            open={query ? true : openTitle === s.title}
            onToggle={(o) => !query && setOpenTitle(o ? s.title : null)}
          />
        ))}
        {hits.length === 0 && <p className="note">Nothing in the help matches “{q}”.</p>}
        {!query && (
          <p className="help-version">
            Songloft {__APP_VERSION__}
            {canUpdate() && (
              <button type="button" onClick={checkForUpdates}>
                Check for updates
              </button>
            )}
          </p>
        )}
      </div>
    </aside>
  );
}
