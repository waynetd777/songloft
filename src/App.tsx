import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTray } from "./Help";
import { ImportDialog } from "./ImportDialog";
import { SongScreen } from "./SongScreen";
import { transposeKey } from "./chords";
import { useLibrary } from "./store";
import { SearchInput, Toast } from "./ui";
import type { Song } from "./song";

type Theme = "dark" | "light";

const STATE_NAMES = { played: "Played", now: "Playing now", next: "Next up", later: "Later in the set" } as const;

/** A song's tooltip in the list: what the row has no room for. */
function songTip(s: Song, state?: keyof typeof STATE_NAMES): string {
  const key = transposeKey(s.key, s.transpose);
  const parts = [
    `${s.title}${s.artist ? `, by ${s.artist}` : ""}`,
    `Key of ${key}${s.transpose ? ` (written in ${s.key})` : ""}${s.bpm ? `, ${s.bpm} BPM` : ""}, ${s.beats}/${s.beats === 6 ? 8 : 4}`,
  ];
  if (state) parts.push(STATE_NAMES[state]);
  return parts.join(". ") + ".";
}

function Logo() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path d="M4 20h8l6-12h6" stroke="var(--chorus)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="20" r="4" fill="var(--text)" stroke="var(--rail)" strokeWidth="2" />
    </svg>
  );
}

export function App() {
  const { songs, set, add, update, remove, setSet, undo, redo, notice, clearNotice } = useLibrary();
  const [help, setHelp] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const songsRef = useRef(songs);
  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);
  const [openId, setOpenId] = useState<string | null>(() => localStorage.getItem("songloft.open"));
  const [filter, setFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [theme, setTheme] = useState<Theme>(
    () =>
      (localStorage.getItem("songloft.theme") as Theme | null) ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"),
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("songloft.theme", theme);
  }, [theme]);
  useEffect(() => {
    if (openId) localStorage.setItem("songloft.open", openId);
  }, [openId]);

  // ⌘Z and ⇧⌘Z undo and redo (in a text box they're the box's own); / or ⌘K goes to the search;
  // ? opens the guide.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = !!t.closest?.("input, textarea, select, [contenteditable]");
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((mod && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault();
        setDrawer(true);
        search.current?.focus();
      } else if (e.key === "?" && !typing) {
        e.preventDefault();
        setHelp((h) => !h);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo]);

  const sorted = useMemo(() => [...songs].sort((a, b) => a.title.localeCompare(b.title)), [songs]);
  const shown = sorted.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(filter.toLowerCase()));
  const open = songs.find((s) => s.id === openId) ?? sorted[0];
  const setSongs = set.map((id) => songs.find((s) => s.id === id)).filter((s): s is Song => !!s);
  const at = open ? set.indexOf(open.id) : -1;
  const nextInSet = at >= 0 ? setSongs[at + 1] : undefined;
  const openSong = (id: string) => {
    setOpenId(id);
    setDrawer(false);
  };

  const songButton = (s: Song, state?: "played" | "now" | "next" | "later") => (
    <button
      key={s.id}
      className={`song-item${open?.id === s.id ? " on" : ""}${state ? ` ${state}` : ""}`}
      onClick={() => openSong(s.id)}
      data-tip-place="right"
      data-tip={songTip(s, state)}
    >
      <span className="dot" />
      <span>
        <span className="title">{s.title}</span>
        <small>
          {[s.artist || "Unknown artist", s.bpm ? `${s.bpm} BPM` : "", s.transpose ? `from ${s.key}` : ""].filter(Boolean).join(" · ")}
        </small>
      </span>
      <span className="k">{transposeKey(s.key, s.transpose)}</span>
    </button>
  );

  const menuButton = (
    <button className="icon-btn menu-toggle" aria-label="Songs" data-tip="Your songs" onClick={() => setDrawer(true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M4 6.5h16M4 12h16M4 17.5h16" />
      </svg>
    </button>
  );

  const actions = (
    <>
      <button
        className="icon-btn"
        aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
        data-tip={theme === "dark" ? "Porcelain, the light theme" : "Graphite, the dark theme"}
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {theme === "dark" ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </>
          ) : (
            <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
          )}
        </svg>
      </button>
      <button
        className={`icon-btn${help ? " on" : ""}`}
        aria-label="How to use Songloft"
        aria-expanded={help}
        data-tip="How to use Songloft"
        data-key="?"
        onClick={() => setHelp(!help)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
      </button>
    </>
  );

  return (
    <div className={`app${help ? " helping" : ""}`}>
      {drawer && <div className="drawer-scrim" onClick={() => setDrawer(false)} />}
      <aside className={`rail${drawer ? " open" : ""}`}>
        <div className="rail-top">
          <div className="brand">
            <Logo />
            Songloft
            <button className="icon-btn drawer-close" aria-label="Close the song list" onClick={() => setDrawer(false)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <SearchInput
            ref={search}
            className="search"
            value={filter}
            onChange={setFilter}
            placeholder="Search your songs"
            aria-label="Search your songs"
            data-tip="Search your songs"
            data-key="/"
          />
        </div>
        <div className="songs">
          {setSongs.length === 0 && !filter && (
            <section className="set" aria-label="Today's set">
              <h2 className="group">Today's set</h2>
              <p className="note set-empty">Nothing in it yet. Add a song from its More menu, the three dots.</p>
            </section>
          )}
          {setSongs.length > 0 && !filter && (
            <SetList
              songs={setSongs}
              openId={open?.id ?? null}
              button={songButton}
              onReorder={(ids) => setSet(ids, "Set reordered")}
              onClear={() => setSet([], "Set cleared")}
            />
          )}
          <h2 className="group">
            Library <span>{songs.length}</span>
          </h2>
          {shown.map((s) => songButton(s))}
          {shown.length === 0 && (
            <p className="note" style={{ padding: "8px 12px" }}>
              No songs match “{filter}”.
            </p>
          )}
        </div>
        <div className="rail-foot">
          <button className="btn wide" onClick={() => setImporting(true)}>
            Add a song
          </button>
        </div>
      </aside>
      {open ? (
        <SongScreen
          key={open.id}
          song={open}
          onChange={update}
          onDelete={() => remove(open.id)}
          menuButton={menuButton}
          actions={actions}
          inSet={set.includes(open.id)}
          onToggleSet={() =>
            set.includes(open.id)
              ? setSet(
                  set.filter((id) => id !== open.id),
                  "Taken out of today's set",
                )
              : setSet([...set, open.id], "Added to today's set")
          }
          next={nextInSet ? { title: nextInSet.title, open: () => openSong(nextInSet.id) } : null}
        />
      ) : (
        <main className="main">
          <div className="empty">
            {menuButton}
            Your library is empty. Use Add a song to find one on the web, or paste a chord sheet.
          </div>
          <div className="top-actions empty-actions">{actions}</div>
        </main>
      )}
      {help && <HelpTray onClose={() => setHelp(false)} />}
      {notice && <Toast key={notice.n} n={notice.n} text={notice.label} onUndo={() => undo()} onDone={clearNotice} />}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onAdd={(s, tempo) => {
            add(s);
            setOpenId(s.id);
            // Added before the tempo was found: set it when it is, unless one has been typed in by then.
            void tempo
              ?.then((t) => {
                const now = songsRef.current.find((x) => x.id === s.id);
                if (t.bpm && now && !now.bpm) update({ ...now, bpm: t.bpm }, "Tempo found");
              })
              .catch(() => null);
          }}
        />
      )}
    </div>
  );
}

/** Today's set, in the order it's played: done, now, next, and the rest, as stations on a line.
 *  Drag a song up or down to move it. */
function SetList({
  songs,
  openId,
  button,
  onReorder,
  onClear,
}: {
  songs: Song[];
  openId: string | null;
  button: (s: Song, state: "played" | "now" | "next" | "later") => React.ReactNode;
  onReorder: (ids: string[]) => void;
  onClear: () => void;
}) {
  const at = songs.findIndex((s) => s.id === openId);
  // A press becomes a drag only once it has moved, so a plain click still opens the song.
  const [drag, setDrag] = useState<{ from: number; to: number; y: number; h: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const shown = [...songs];
  if (drag?.moved) shown.splice(drag.to, 0, shown.splice(drag.from, 1)[0]);
  const state = (i: number) => (at < 0 ? "later" : i < at ? "played" : i === at ? "now" : i === at + 1 ? "next" : "later");
  return (
    <section className="set" aria-label="Today's set">
      <h2 className="group">
        Today's set <span>{songs.length}</span>
        <button className="link" onClick={onClear} data-tip="Empty today's set; the songs stay in the library">
          Clear
        </button>
      </h2>
      <div className="set-line">
        {shown.map((s) => {
          const i = songs.indexOf(s);
          return (
            <div
              key={s.id}
              className={`set-item${drag?.moved && drag.from === i ? " lifted" : ""}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                setDrag({ from: i, to: i, y: e.clientY, h: (e.currentTarget as HTMLElement).offsetHeight, moved: false });
              }}
              onPointerMove={(e) => {
                if (!drag || !e.buttons) return;
                const dy = e.clientY - drag.y;
                if (!drag.moved && Math.abs(dy) < 6) return;
                if (!drag.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                const to = Math.min(songs.length - 1, Math.max(0, drag.from + Math.round(dy / drag.h)));
                setDrag({ ...drag, to, moved: true });
              }}
              onPointerUp={() => {
                dragged.current = !!drag?.moved;
                if (drag?.moved && drag.to !== drag.from) onReorder(shown.map((x) => x.id));
                setDrag(null);
              }}
              onClickCapture={(e) => {
                // The click that ends a drag doesn't open the song.
                if (dragged.current) e.stopPropagation();
                dragged.current = false;
              }}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                e.preventDefault();
                const to = i + (e.key === "ArrowUp" ? -1 : 1);
                if (to < 0 || to >= songs.length) return;
                const ids = songs.map((x) => x.id);
                [ids[i], ids[to]] = [ids[to], ids[i]];
                onReorder(ids);
              }}
            >
              {button(s, state(i))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
