// The user guide (docs/using.md) in a tray on the right: the same text, so the two never drift apart.
// Each ## section folds; one is open at a time. Typing searches every section. ? or the top-right
// button opens and closes it; Esc or × closes it. It stays open while you use the song beside it.
import guide from "../docs/using.md?raw";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SearchInput } from "./ui";

type Section = { title: string; body: string[] };

/** The guide's ## sections, each with its lines. */
function sections(md: string): Section[] {
  const out: Section[] = [];
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("# ")) continue;
    if (line.startsWith("## ")) out.push({ title: line.slice(3), body: [] });
    else if (out.length) out[out.length - 1].body.push(line);
  }
  return out;
}
const SECTIONS = sections(guide);

/** Bold, and `keys`, in a line of the guide. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <kbd key={i}>{part.slice(1, -1)}</kbd>;
    return part;
  });
}

/** A section's text: paragraphs and - lists. That's all the guide uses. */
function render(lines: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      out.push(
        <ul key={out.length}>
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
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
    if (line) out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return out;
}

function Fold({ s, open, onToggle }: { s: Section; open: boolean; onToggle: (open: boolean) => void }) {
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
        {s.title}
      </summary>
      <div className="help-text">{render(s.body)}</div>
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
      <SearchInput className="search" value={q} onChange={setQ} placeholder="Search the help" aria-label="Search the help" />
      <div className="help-body">
        {hits.map((s) => (
          <Fold
            key={s.title}
            s={s}
            open={query ? true : openTitle === s.title}
            onToggle={(o) => !query && setOpenTitle(o ? s.title : null)}
          />
        ))}
        {hits.length === 0 && <p className="note">Nothing in the help matches “{q}”.</p>}
      </div>
    </aside>
  );
}
