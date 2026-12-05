// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The Sets screen: every set, coming up and past, and the one chosen: its name, its date and its songs
// in order, with the library beside it to add from.
import { useState, type ReactNode } from "react";
import { transposeKey } from "./chords";
import { addDays, dayName, dayNear, groupSets, isoDay, newSet, nextWeeks, setTitle, type Setlist } from "./sets";
import type { Song } from "./song";
import { ReorderList, SearchInput } from "./ui";

type Props = {
  sets: Setlist[];
  current: Setlist | null;
  songs: Song[];
  onSave: (s: Setlist, label: string, announce?: boolean) => void;
  onRemove: (id: string) => void;
  onChoose: (id: string | null) => void;
  onOpenSong: (id: string) => void;
  menuButton: ReactNode;
  actions: ReactNode;
};

const count = (n: number) => `${n} song${n === 1 ? "" : "s"}`;

export function SetsScreen({ sets, current, songs, onSave, onRemove, onChoose, onOpenSong, menuButton, actions }: Props) {
  const today = isoDay(new Date());
  const { coming, past } = groupSets(sets, today);
  const [pick, setPick] = useState<string | null>(() => current?.id ?? coming[0]?.id ?? past[0]?.id ?? null);
  const chosen = sets.find((s) => s.id === pick) ?? coming[0] ?? past[0] ?? null;
  const [filter, setFilter] = useState("");
  // A phone shows the list or one set, not both: a set pressed (or started) opens on its own, with a way back.
  const [alone, setAlone] = useState(false);

  const start = () => {
    // A new set is for today, unless today has one already: then the same day next week.
    const date = sets.some((s) => s.date === today) ? addDays(today, 7) : today;
    const s = newSet(date);
    onSave(s, "Set added");
    setPick(s.id);
    setAlone(true);
  };

  const row = (s: Setlist) => {
    const near = dayNear(s.date, today);
    return (
      <button
        key={s.id}
        className={`set-row${chosen?.id === s.id ? " on" : ""}`}
        aria-current={chosen?.id === s.id ? "true" : undefined}
        onClick={() => {
          setPick(s.id);
          setAlone(true);
        }}
      >
        <span className="set-row-title">{setTitle(s, today)}</span>
        <small>
          {[s.name.trim() ? dayName(s.date, today) : near, count(s.songs.length), current?.id === s.id ? "In use" : ""]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </button>
    );
  };

  return (
    <main className="main sets-screen">
      <header className="song-head">
        <div className="title-block">
          {menuButton}
          <div>
            <h1>Sets</h1>
            <div className="by">The songs for a service or a rehearsal, in order.</div>
          </div>
        </div>
        <div className="controls">
          <button className={`btn${chosen ? " ghost" : ""}`} onClick={start}>
            New set
          </button>
          <div className="top-actions">{actions}</div>
        </div>
      </header>
      <div className={`sets-body${alone && chosen ? " alone" : ""}`}>
        <nav className={`sets-list${sets.length ? "" : " none"}`} aria-label="Your sets">
          {sets.length === 0 && <p className="note set-empty">No sets yet. New set starts one for today.</p>}
          {coming.length > 0 && (
            <>
              <h2 className="group">
                Coming up <span>{coming.length}</span>
              </h2>
              {coming.map(row)}
            </>
          )}
          {past.length > 0 && (
            <>
              <h2 className="group">
                Past <span>{past.length}</span>
              </h2>
              {past.map(row)}
            </>
          )}
        </nav>
        {chosen && (
          <SetDetail
            key={chosen.id}
            set={chosen}
            inUse={current?.id === chosen.id}
            songs={songs}
            filter={filter}
            onFilter={setFilter}
            onSave={onSave}
            onRemove={() => {
              onRemove(chosen.id);
              setAlone(false);
            }}
            onBack={() => setAlone(false)}
            onChoose={onChoose}
            onOpenSong={onOpenSong}
            onCopy={() => {
              const n = nextWeeks(chosen);
              onSave(n, "Set copied for next week");
              setPick(n.id);
            }}
            today={today}
          />
        )}
      </div>
    </main>
  );
}

function SetDetail({
  set,
  inUse,
  songs,
  filter,
  onFilter,
  onSave,
  onRemove,
  onChoose,
  onOpenSong,
  onCopy,
  onBack,
  today,
}: {
  onBack: () => void;
  set: Setlist;
  inUse: boolean;
  songs: Song[];
  filter: string;
  onFilter: (f: string) => void;
  onSave: (s: Setlist, label: string, announce?: boolean) => void;
  onRemove: () => void;
  onChoose: (id: string | null) => void;
  onOpenSong: (id: string) => void;
  onCopy: () => void;
  today: string;
}) {
  const inSet = set.songs.map((id) => songs.find((s) => s.id === id)).filter((s): s is Song => !!s);
  const rest = [...songs]
    .filter((s) => !set.songs.includes(s.id) && `${s.title} ${s.artist}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => a.title.localeCompare(b.title));
  const near = dayNear(set.date, today);

  const songRow = (s: Song) => (
    <div className="set-song">
      <button className="song-item" onClick={() => onOpenSong(s.id)} data-tip="Open the song; drag to move it in the set">
        <span className="dot" />
        <span>
          <span className="title">{s.title}</span>
          <small>{[s.artist || "Unknown artist", s.bpm ? `${s.bpm} BPM` : ""].filter(Boolean).join(" · ")}</small>
        </span>
        <span className="k">{transposeKey(s.key, s.transpose)}</span>
      </button>
      <button
        className="icon-btn"
        data-no-drag
        aria-label={`Take “${s.title}” out of the set`}
        data-tip="Take out of the set; it stays in the library"
        onClick={() => onSave({ ...set, songs: set.songs.filter((x) => x !== s.id) }, "Taken out of the set", true)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M7 7l10 10M17 7L7 17" />
        </svg>
      </button>
    </div>
  );

  return (
    <section className="set-detail" aria-label={setTitle(set, today)}>
      <button className="link set-back" onClick={onBack}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M7.5 3l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        All sets
      </button>
      <div className="set-facts">
        <label className="set-name">
          <span className="sr-only">Name</span>
          <input
            value={set.name}
            placeholder={dayName(set.date, today)}
            onChange={(e) => onSave({ ...set, name: e.target.value }, "Set renamed")}
            data-tip="The set's name; left empty, it's called by its date"
          />
        </label>
        <div className="set-actions">
          <label className="fact">
            <span>{near ? `Date · ${near}` : "Date"}</span>
            <input
              type="date"
              className="set-date"
              value={set.date}
              onChange={(e) => e.target.value && onSave({ ...set, date: e.target.value }, "Set date changed")}
            />
          </label>
          {inUse ? (
            <button className="btn" disabled={!inSet.length} onClick={() => inSet[0] && onOpenSong(inSet[0].id)}>
              Open the first song
            </button>
          ) : (
            <button className="btn" onClick={() => onChoose(set.id)} data-tip="Show this set in the song list, for playing">
              Use this set
            </button>
          )}
          <button className="btn ghost" onClick={onCopy} data-tip="A copy a week later, with the same songs">
            Copy for next week
          </button>
          <button className="btn ghost danger-text" onClick={onRemove} data-tip="Delete the set; the songs stay in the library">
            Delete
          </button>
        </div>
        {inUse && <p className="note">In use: this set is in your song list, and a song's More menu adds to it.</p>}
      </div>
      <div className="set-cols">
        <div>
          <h2 className="group">
            In the set <span>{inSet.length}</span>
          </h2>
          {inSet.length === 0 ? (
            <p className="note set-empty">No songs yet. Add them from your library.</p>
          ) : (
            <ReorderList
              className="set-line"
              items={inSet}
              row={songRow}
              onReorder={(list) => onSave({ ...set, songs: list.map((s) => s.id) }, "Set reordered")}
            />
          )}
        </div>
        <div>
          <h2 className="group">Add from your library</h2>
          <SearchInput
            className="search"
            value={filter}
            onChange={onFilter}
            placeholder="Search your songs"
            aria-label="Search your songs to add"
          />
          <div className="set-add">
            {rest.map((s) => (
              <button
                key={s.id}
                className="song-item add"
                onClick={() => onSave({ ...set, songs: [...set.songs, s.id] }, "Added to the set")}
                data-tip="Add to the end of the set"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 6v12M6 12h12" />
                </svg>
                <span>
                  <span className="title">{s.title}</span>
                  <small>{s.artist || "Unknown artist"}</small>
                </span>
                <span className="k">{transposeKey(s.key, s.transpose)}</span>
              </button>
            ))}
            {rest.length === 0 && (
              <p className="note set-empty">{filter ? `No songs match “${filter}”.` : "Every song in the library is in this set."}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
