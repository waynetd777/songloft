// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { useEffect, useMemo, useRef, useState } from "react";
import { cleanUp } from "./cleanup";
import { HelpTray } from "./Help";
import { ImportDialog } from "./ImportDialog";
import { SetsScreen } from "./SetsScreen";
import { DEFAULT_SIZE, MAX_SIZE, MIN_SIZE, PHONE_SIZE, SongScreen } from "./SongScreen";
import { transposeKey } from "./chords";
import { useLibrary } from "./store";
import { isSortBy, SORTS, sortSongs, type SortBy } from "./sort";
import { useTempoFinder } from "./tempos";
import { dayName, setTitle } from "./sets";
import { Menu, overlayOpen, ReorderList, SearchInput, Toast, useConfirm } from "./ui";
import { makeBackup, readBackup, saveFile } from "./share";
import type { Song } from "./song";
import { accepts, barsFor } from "./device";
import type { Follow } from "./Sheet";
import { shortcut } from "./links";
import { inApp, isPhone, onDesktop, useTouch } from "./platform";
import { SyncButton, SyncDialog, TabletsDialog } from "./SyncDialog";
import { UpdateDialog } from "./Update";
import { WindowControls } from "./WindowControls";
import { inFiles, storage } from "./storage";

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
  const {
    songs,
    sets,
    current,
    add,
    addMany,
    setTempos,
    replaceAll,
    tidyAll,
    saveFailed,
    update,
    remove,
    setSet,
    saveSet,
    removeSet,
    chooseSet,
    undo,
    redo,
    canUndo,
    canRedo,
    notice,
    clearNotice,
  } = useLibrary();
  const set = useMemo(() => current?.songs ?? [], [current]);
  const tempos = useTempoFinder(setTempos);
  const confirm = useConfirm();
  const touch = useTouch();
  // Undo and Redo as buttons (the song's toolbar in edit mode) and in the Library menu: a finger has no ⌘Z.
  const history = { undo: () => void undo(), redo: () => void redo(), canUndo, canRedo };
  // Sync's dialog: Tablets on a computer, Sync with your computer on a tablet (SyncDialog.tsx).
  const [syncing, setSyncing] = useState(false);
  const [libMenu, setLibMenu] = useState<{ x: number; y: number } | null>(null);
  const [sortMenu, setSortMenu] = useState<{ x: number; y: number } | null>(null);
  // The song list's order, kept from one visit to the next.
  const [sortBy, setSortBy] = useState<SortBy>(() => {
    const saved = storage.getItem("songloft.sort");
    return isSortBy(saved) ? saved : "title";
  });
  useEffect(() => storage.setItem("songloft.sort", sortBy), [sortBy]);
  const restoreInput = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<{ text: string; n: number } | null>(null);
  const say = (text: string) => {
    clearNotice();
    setSaid((s) => ({ text, n: (s?.n ?? 0) + 1 }));
  };
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const backUp = () => {
    const day = new Date().toISOString().slice(0, 10);
    saveFile(
      `Songloft ${day}.songloft`,
      JSON.stringify(makeBackup(songs, sets, current?.id ?? null)),
      "application/json",
      "Songloft backup",
    ).then(
      (where) => where && say(`Backed up: ${plural(songs.length, "song")} and ${plural(sets.length, "set")}, in ${where}`),
      (e: unknown) => say(`The backup couldn't be saved: ${e instanceof Error ? e.message : String(e)}`),
    );
  };
  const restore = async (file: File) => {
    try {
      const b = readBackup(await file.text());
      const saved = b.saved ? new Date(b.saved).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" }) : "at an unknown time";
      const yes = await confirm({
        title: "Restore from this backup?",
        body: (
          <p>
            {file.name} has{" "}
            {[plural(b.songs.length, "song"), b.sets.length ? plural(b.sets.length, "set") : ""].filter(Boolean).join(" and ")}, saved{" "}
            {saved}. It replaces your library now (
            {[plural(songs.length, "song"), sets.length ? plural(sets.length, "set") : ""].filter(Boolean).join(" and ")}
            ). Undo brings yours back.
          </p>
        ),
        ok: "Restore",
        danger: true,
      });
      if (!yes) return;
      replaceAll(b.songs, b.sets, b.current, `Restored ${plural(b.songs.length, "song")} and ${plural(b.sets.length, "set")}`);
      // The song on screen stays, if the backup has it.
      setOpenId(open && b.songs.some((s) => s.id === open.id) ? open.id : null);
    } catch (e) {
      say(e instanceof Error ? e.message : String(e));
    }
  };
  // Songs tidying would change (badly imported sheets): offered beside the library's name when there are any.
  const messy = useMemo(() => songs.filter((s) => cleanUp(s).changes.length).length, [songs]);
  const tidyUp = () => {
    const n = messy;
    if (!n) return say("Every song is tidy already");
    tidyAll(`Tidied ${plural(n, "song")}`);
  };
  const noTempo = songs.filter((s) => !s.bpm);
  const [view, setView] = useState<"song" | "sets">("song");
  // How the song being opened arrives: started at once, waiting on the stage (the set's next song), or
  // full screen to read (stepped to from a song that was full screen).
  const [arrive, setArrive] = useState<{ id: string; how: "play" | "ready" | "read" } | null>(null);
  // Used once, as the song opens: the same song opened again later (after an Undo, say) just opens.
  useEffect(() => {
    if (arrive) setArrive(null);
  }, [arrive]);
  // The beat's click and the bar counted in: kept from song to song, so a set plays the same throughout.
  const [click, setClick] = useState(() => storage.getItem("songloft.click") === "on");
  const [countIn, setCountIn] = useState(() => storage.getItem("songloft.countin") !== "off");
  // How Scroll follows the song: chord by chord, line by line, or gliding with nothing lit.
  const [follow, setFollow] = useState<Follow>(() => {
    const saved = storage.getItem("songloft.follow");
    return saved === "lines" || saved === "glide" ? saved : "chords";
  });
  // The route map above the words, or hidden for more room.
  // On a phone the route starts hidden and the words smaller: there's room for the words or the map.
  const phone = isPhone();
  const [route, setRoute] = useState(() => {
    const saved = storage.getItem("songloft.route");
    return saved ? saved !== "hidden" : !phone;
  });
  // The words' size, for every song: set once for the screen it's read from.
  const [size, setSize] = useState(() => {
    const n = Number(storage.getItem("songloft.size"));
    return n >= MIN_SIZE && n <= MAX_SIZE ? n : phone ? PHONE_SIZE : DEFAULT_SIZE;
  });
  useEffect(() => {
    storage.setItem("songloft.click", click ? "on" : "off");
    storage.setItem("songloft.countin", countIn ? "on" : "off");
    storage.setItem("songloft.size", String(size));
    storage.setItem("songloft.follow", follow);
    storage.setItem("songloft.route", route ? "shown" : "hidden");
  }, [click, countIn, size, follow, route]);
  const [help, setHelp] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const songsRef = useRef(songs);
  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);
  const [openId, setOpenId] = useState<string | null>(() => storage.getItem("songloft.open"));
  const [filter, setFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const [drawer, setDrawer] = useState(false);
  // Closing the drawer puts focus back on the button that opened it.
  const closeDrawer = () => {
    setDrawer(false);
    document.querySelector<HTMLElement>(".menu-toggle")?.focus();
  };
  const [theme, setTheme] = useState<Theme>(
    () => (storage.getItem("songloft.theme") as Theme | null) ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"),
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    barsFor(theme);
    storage.setItem("songloft.theme", theme);
  }, [theme]);
  useEffect(() => {
    if (openId) storage.setItem("songloft.open", openId);
  }, [openId]);

  // Songloft Help in the Mac's Help menu (lib.rs).
  useEffect(() => {
    if (!inApp()) return;
    const un = import("@tauri-apps/api/event").then(({ listen }) => listen("menu-help", () => setHelp(true)));
    return () => void un.then((f) => f());
  }, []);

  // ⌘Z and ⇧⌘Z undo and redo (in a text box they're the box's own); / or ⌘K goes to the search;
  // ? opens the guide.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = !!t.closest?.("input, textarea, select, [contenteditable]");
      const mod = e.metaKey || e.ctrlKey;
      // A dialog or menu that's open keeps the keys: nothing changes behind it.
      if (overlayOpen() && e.key !== "Escape") return;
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
      } else if (e.key === "Escape" && drawer) {
        setDrawer(false);
        document.querySelector<HTMLElement>(".menu-toggle")?.focus();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo, drawer]);

  const sorted = useMemo(() => sortSongs(songs, sortBy), [songs, sortBy]);
  const shown = sorted.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(filter.toLowerCase()));
  const open = songs.find((s) => s.id === openId) ?? sorted[0];
  const setSongs = set.map((id) => songs.find((s) => s.id === id)).filter((s): s is Song => !!s);
  const at = open ? set.indexOf(open.id) : -1;
  const nextInSet = at >= 0 ? setSongs[at + 1] : undefined;
  // Where each song in the set stands against the open one: done, now, next and the rest.
  // A swipe steps through the set when the open song is in it, otherwise through the library as listed.
  const steps = at >= 0 ? setSongs : shown;
  const stepAt = open ? steps.findIndex((s) => s.id === open.id) : -1;
  const stepTo = (d: number) => {
    const s = stepAt >= 0 ? steps[stepAt + d] : undefined;
    // Stepped to from full screen, the song opens full screen too.
    return s ? { title: s.title, open: (how?: "read") => openSong(s.id, how) } : undefined;
  };
  const setState = (i: number) => (at < 0 ? "later" : i < at ? "played" : i === at ? "now" : i === at + 1 ? "next" : "later");
  const openSong = (id: string, how?: "play" | "ready" | "read") => {
    setArrive(how ? { id, how } : null);
    setOpenId(id);
    setView("song");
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
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" strokeLinejoin="round" />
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
      {drawer && <div className="drawer-scrim" onClick={closeDrawer} />}
      <aside className={`rail${drawer ? " open" : ""}`}>
        <div className="rail-top">
          <div className="brand">
            <Logo />
            Songloft
            <button className="icon-btn drawer-close" aria-label="Close the song list" onClick={closeDrawer}>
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
          {!filter && (
            <section className="set" aria-label={current ? setTitle(current) : "Set"}>
              <h2 className="group">
                {current ? setTitle(current) : "Today's set"} {setSongs.length > 0 && <span>{setSongs.length}</span>}
                <button
                  className={`link${view === "sets" ? " on" : ""}`}
                  onClick={() => {
                    setView("sets");
                    setDrawer(false);
                  }}
                  data-tip="Every set, coming up and past"
                >
                  All sets
                </button>
              </h2>
              {current?.name.trim() && <p className="note set-date-line">{dayName(current.date)}</p>}
              {setSongs.length === 0 ? (
                <p className="note set-empty">
                  {current ? "Nothing in it yet." : "No set in use."} Add songs from a song's More menu, or in All sets.
                </p>
              ) : (
                <ReorderList
                  className="set-line"
                  items={setSongs}
                  row={(s, i) => songButton(s, setState(i))}
                  onReorder={(list) =>
                    setSet(
                      list.map((x) => x.id),
                      "Set reordered",
                    )
                  }
                />
              )}
            </section>
          )}
          <h2 className="group">
            <button
              className={`group-menu${libMenu ? " on" : ""}`}
              aria-haspopup="menu"
              data-tip="Back up, restore or tidy the library"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setLibMenu(libMenu ? null : { x: r.left, y: r.bottom + 4 });
              }}
            >
              Library <span>{filter ? `${shown.length} of ${songs.length}` : songs.length}</span>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {songs.length > 1 && (
              <button
                className={`link sort-btn${sortMenu ? " on" : ""}`}
                aria-label={`Sort the songs: ${SORTS.find((o) => o.by === sortBy)?.label}`}
                aria-haspopup="menu"
                data-tip="Sort the songs"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setSortMenu(sortMenu ? null : { x: r.right, y: r.bottom + 4 });
                }}
              >
                {SORTS.find((o) => o.by === sortBy)?.short}
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path
                    d="M3 4.5l3 3 3-3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
          </h2>
          {sortMenu && (
            <Menu
              x={sortMenu.x}
              y={sortMenu.y}
              alignRight
              label="Sort the songs"
              onClose={() => setSortMenu(null)}
              items={[
                { heading: "Sort the songs by" },
                ...SORTS.map((o) => ({ label: o.label, checked: o.by === sortBy, onSelect: () => setSortBy(o.by) })),
              ]}
            />
          )}
          {/* what the library could do with now: songs with no tempo, songs imported untidily */}
          {!filter && ((noTempo.length > 0 && !tempos.run?.running) || messy > 0) && (
            <p className="note lib-hints">
              {noTempo.length > 0 && !tempos.run?.running && (
                <button
                  className="link"
                  onClick={() => void tempos.start(noTempo)}
                  data-tip={`Look up the tempo of the ${noTempo.length === 1 ? "song" : `${noTempo.length} songs`} with none`}
                >
                  Find {noTempo.length === 1 ? "1 tempo" : `${noTempo.length} tempos`}
                </button>
              )}
              {messy > 0 && (
                <button className="link" onClick={tidyUp} data-tip="Fix headings, repeats and stray symbols left by importing">
                  Tidy {messy === 1 ? "1 song" : `${messy} songs`}
                </button>
              )}
            </p>
          )}
          {tempos.run && (
            <p className="note tempo-run" role="status">
              {tempos.run.running ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>
                    Finding tempos: {tempos.run.done} of {tempos.run.total}
                  </span>
                  <button className="link" onClick={tempos.stop}>
                    Stop
                  </button>
                </>
              ) : (
                <>
                  <span>
                    {tempos.run.found
                      ? `Tempos found for ${tempos.run.found} of ${tempos.run.total}. Some may be counted double: check them against a recording.`
                      : `No tempos found for ${tempos.run.total === 1 ? "the song" : `the ${tempos.run.total} songs`}.`}
                    {tempos.run.refused && " SongBPM asked Songloft to slow down, so it stopped. Try the rest in half an hour."}
                  </span>
                  <button className="icon-btn" aria-label="Close" onClick={tempos.clear}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </>
              )}
            </p>
          )}
          {shown.map((s) => songButton(s))}
          {shown.length === 0 && <p className="note set-empty">No songs match “{filter}”.</p>}
        </div>
        <div className="rail-foot">
          <button className="btn wide ghost" onClick={() => setImporting(true)}>
            Add a song
          </button>
          <SyncButton onOpen={() => setSyncing(true)} />
          <input
            ref={restoreInput}
            type="file"
            accept={accepts(".songloft,application/json")}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void restore(f);
            }}
          />
          {libMenu && (
            <Menu
              x={libMenu.x}
              y={libMenu.y}
              label="Library"
              onClose={() => setLibMenu(null)}
              items={[
                // Undo and Redo for a finger: ⌘Z needs a keyboard, and the notice's Undo doesn't stay.
                ...(canUndo ? [{ label: "Undo the last change", hint: touch ? undefined : shortcut("⌘Z"), onSelect: history.undo }] : []),
                ...(canRedo ? [{ label: "Redo", hint: touch ? undefined : shortcut("⇧⌘Z"), onSelect: history.redo }] : []),
                ...(canUndo || canRedo ? [{ separator: true as const }] : []),
                { label: "Back up the library", onSelect: backUp },
                { label: "Restore from a backup…", onSelect: () => restoreInput.current?.click() },
                { label: "Tidy up the songs", onSelect: tidyUp },
                ...(noTempo.length && !tempos.run?.running
                  ? [
                      {
                        label: `Find tempos for ${noTempo.length === 1 ? "1 song" : `${noTempo.length} songs`}`,
                        onSelect: () => void tempos.start(noTempo),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
      </aside>
      {view === "sets" ? (
        <SetsScreen
          sets={sets}
          current={current}
          songs={songs}
          onSave={saveSet}
          onRemove={removeSet}
          onChoose={chooseSet}
          onOpenSong={openSong}
          menuButton={menuButton}
          actions={actions}
        />
      ) : open ? (
        <SongScreen
          key={open.id}
          say={say}
          song={open}
          onChange={update}
          onDelete={() => remove(open.id)}
          history={history}
          menuButton={menuButton}
          actions={actions}
          inSet={set.includes(open.id)}
          setName={current ? setTitle(current) : null}
          onToggleSet={() =>
            set.includes(open.id)
              ? setSet(
                  set.filter((id) => id !== open.id),
                  `Taken out of ${current ? setTitle(current) : "the set"}`,
                  true,
                )
              : setSet([...set, open.id], `Added to ${current ? setTitle(current) : "today's set"}`, true)
          }
          prev={stepTo(-1)}
          after={stepTo(1)}
          next={nextInSet ? { title: nextInSet.title, open: () => openSong(nextInSet.id, "play") } : null}
          onEnd={nextInSet ? () => openSong(nextInSet.id, "ready") : undefined}
          arrive={arrive?.id === open.id ? arrive.how : undefined}
          click={click}
          onClick={setClick}
          countIn={countIn}
          onCountIn={setCountIn}
          size={size}
          onSize={setSize}
          route={route}
          onRoute={setRoute}
          follow={follow}
          onFollow={setFollow}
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
      {syncing && (onDesktop() ? <TabletsDialog onClose={() => setSyncing(false)} /> : <SyncDialog onClose={() => setSyncing(false)} />)}
      {help && <HelpTray onClose={() => setHelp(false)} />}
      <UpdateDialog />
      <WindowControls />
      {said && !notice && <Toast key={said.n} n={said.n} text={said.text} onDone={() => setSaid(null)} />}
      {saveFailed && (
        <div className="save-failed" role="alert">
          <strong>Your changes aren't saved.</strong>{" "}
          {inFiles()
            ? "Songloft couldn't write its files (is the disk full?). Your next change tries again."
            : `This browser's storage is full. Undo the last change (${shortcut("⌘Z")}), or delete songs you don't need, and they'll save again. The app has no such limit.`}
        </div>
      )}
      {notice && <Toast key={notice.n} n={notice.n} text={notice.label} onUndo={() => undo()} onDone={clearNotice} />}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          library={songs}
          sets={sets}
          onAddMany={(many, sets, dated) => {
            addMany(many, sets, dated);
            if (many[0]) setOpenId(many[0].id);
            // Songs from a backup mostly have no tempo, and Play needs one: look them up straight away.
            void tempos.start(many.filter((s) => !s.bpm));
          }}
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
