import { useEffect, useMemo, useState } from "react";
import { ImportDialog } from "./ImportDialog";
import { SongScreen } from "./SongScreen";
import { transposeKey } from "./chords";
import { useLibrary } from "./store";
import { SearchInput } from "./ui";

type Theme = "dark" | "light";

function Logo() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path d="M4 20h8l6-12h6" stroke="var(--chorus)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="20" r="4" fill="var(--text)" stroke="var(--rail)" strokeWidth="2" />
    </svg>
  );
}

export function App() {
  const { songs, add, update, remove } = useLibrary();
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

  const sorted = useMemo(() => [...songs].sort((a, b) => a.title.localeCompare(b.title)), [songs]);
  const shown = sorted.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(filter.toLowerCase()));
  const open = songs.find((s) => s.id === openId) ?? sorted[0];

  const menuButton = (
    <button className="icon-btn menu-toggle" aria-label="Songs" data-tip="Your songs" onClick={() => setDrawer(true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
    </button>
  );

  return (
    <div className="app">
      {drawer && <div className="drawer-scrim" onClick={() => setDrawer(false)} />}
      <aside className={`rail${drawer ? " open" : ""}`}>
        <div className="rail-top">
          <div className="brand">
            <Logo />
            Songloft
          </div>
          <SearchInput
            className="search"
            value={filter}
            onChange={setFilter}
            placeholder="Search your songs"
            aria-label="Search your songs"
          />
        </div>
        <div className="songs">
          <div className="group">
            Library · {songs.length} {songs.length === 1 ? "song" : "songs"}
          </div>
          {shown.map((s) => (
            <button
              key={s.id}
              className={`song-item${open?.id === s.id ? " on" : ""}`}
              onClick={() => {
                setOpenId(s.id);
                setDrawer(false);
              }}
            >
              <span className="dot" />
              <span>
                {s.title}
                <small>
                  {s.bpm ? `${s.bpm} BPM · ` : ""}
                  {s.beats}/{s.beats === 6 ? 8 : 4}
                  {s.transpose ? ` · from ${s.key}` : ""}
                </small>
              </span>
              <span className="k">{transposeKey(s.key, s.transpose)}</span>
            </button>
          ))}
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
        </div>
      </aside>
      {open ? (
        <SongScreen
          key={open.id}
          song={open}
          onChange={update}
          onDelete={() => {
            remove(open.id);
            setOpenId(null);
          }}
          menuButton={menuButton}
        />
      ) : (
        <main className="main">
          <div className="empty">
            {menuButton}
            Your library is empty. Use Add a song to find one on the web, or paste a chord sheet.
          </div>
        </main>
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onAdd={(s) => {
            add(s);
            setOpenId(s.id);
          }}
        />
      )}
    </div>
  );
}
