// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Getting songs in: search for a song and pick a chord page, a link, a lyrics search, a file, or pasted text.
// Whatever comes in is read by code (which places the chords exactly), then tidied by Claude (junk out,
// sections named, repeats folded), and shown before it's added, with the tempo looked up if none was given.
import { useRef, useState } from "react";
import { canTidy } from "./links";
import { fetchPage, lookUpTempo, readOnSongBackup, searchLyrics, searchSongs, tidySong, type LyricsHit, type SongHit } from "./api";
import { pageText, parseChordPro, parseLyrics, parseOnSong, parsePage, parseText, toChordPro, type Draft } from "./parse";
import { fromBackup, type FromBackup } from "./onsong";
import { keyName, parseKey } from "./chords";
import { KIND_COLOUR } from "./RouteMap";
import { fromDraft } from "./store";
import { uid, type Song } from "./song";
import type { Setlist } from "./sets";
import { Dialog, SearchInput } from "./ui";
import { accepts } from "./device";
import { inFiles } from "./storage";

type Tab = "find" | "link" | "lyrics" | "file" | "paste" | "blank";
type Tempo = Awaited<ReturnType<typeof lookUpTempo>>;
/** `tempo` is a lookup still running when the song was added: the library sets the song's tempo when it answers. */
type Props = {
  onClose: () => void;
  onAdd: (song: Song, tempo?: Promise<Tempo>) => void;
  /** The library as it is, so a backup's songs already in it are left out. */
  library: Song[];
  /** The sets there already, so a backup's sets aren't brought in twice. */
  sets: Setlist[];
  /** Many songs at once, and sets of them, from an OnSong backup: one change, one Undo. */
  /** dated: songs already here that take the date OnSong first had them. */
  onAddMany: (songs: Song[], sets: Setlist[], dated: { id: string; added: string }[]) => void;
};
type Origin = { source: string; pageText?: string; url?: string };

const TABS: [Tab, string][] = [
  ["find", "Find a song"],
  ["link", "From a link"],
  ["lyrics", "Lyrics only"],
  ["file", "File"],
  ["paste", "Paste"],
  ["blank", "Type it in"],
];
/** A phone has room for only a short hint in a search box. */
const phone = matchMedia("(max-width: 600px)").matches;
const KIND_NAME = { chords: "Chords", tab: "Tab", page: "Page" } as const;
const MAX_PAGE_TEXT = 15_000;
const MAX_FILE = 2_000_000;
// Every key, major and minor, spelled as the app spells it.
const KEY_CHOICES = [...Array.from({ length: 12 }, (_, i) => keyName(i)), ...Array.from({ length: 12 }, (_, i) => keyName(i, true))];
const normalKey = (k: string) => {
  const p = parseKey(k.replace("♭", "b").replace("♯", "#"));
  return p ? keyName(p.tonic, p.minor) : "C";
};

const longDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
/** "Bring in the 291 sets too, from 15 September 2013 to 9 April 2023". */
function setsSpan(sets: Setlist[]): string {
  const days = sets.map((s) => s.date).sort();
  const one = sets.length === 1;
  const span = days[0] === days.at(-1) ? `, for ${longDay(days[0])}` : `, from ${longDay(days[0])} to ${longDay(days.at(-1)!)}`;
  return `Bring in ${one ? "the set" : `the ${sets.length} sets`} too${span}`;
}

const chordsIn = (d: Draft) => d.sections.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.chords.length, 0), 0);
// Chords as played, so folding a repeat into {repeat: …} doesn't look like chords lost.
const chordsPlayed = (d: Draft) =>
  d.order.reduce((n, id) => n + (d.sections.find((s) => s.id === id)?.lines.reduce((m, l) => m + l.chords.length, 0) ?? 0), 0);

export function ImportDialog({ onClose, onAdd, library, sets, onAddMany }: Props) {
  const [tab, setTab] = useState<Tab>("find");
  const [url, setUrl] = useState("");
  const [query, setQuery] = useState("");
  const [paste, setPaste] = useState("");
  const [blank, setBlank] = useState({ title: "", artist: "" });
  const [songHits, setSongHits] = useState<SongHit[] | null>(null);
  const [lyricHits, setLyricHits] = useState<LyricsHit[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [source, setSource] = useState("");
  const [tidyOn, setTidyOn] = useState(canTidy());
  const [tidyNote, setTidyNote] = useState("");
  const [tempoNote, setTempoNote] = useState("");
  const [backup, setBackup] = useState<(FromBackup & { file: string }) | null>(null);
  const [withSets, setWithSets] = useState(true);
  // Each import gets a number, so a slow answer for an earlier one is ignored.
  const job = useRef(0);
  // The tempo lookup for a title and artist, started as soon as a song is read so it runs while Claude tidies.
  const tempoLookup = useRef<{ key: string; p: Promise<Tempo> } | null>(null);
  const lookUp = (d: Draft) => {
    const key = `${d.title}\n${d.artist}`;
    if (tempoLookup.current?.key !== key) tempoLookup.current = { key, p: lookUpTempo(d.title, d.artist) };
    return tempoLookup.current.p;
  };

  // Only the latest run says it's busy or failed: one left behind (Back to results, another song
  // chosen) finishes unseen.
  const runs = useRef(0);
  const run = async (label: string, fn: () => Promise<void>) => {
    const mine = ++runs.current;
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (mine === runs.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mine === runs.current) setBusy("");
    }
  };

  const withTempo = async (d: Draft, n: number) => {
    setTempoNote("");
    if (d.bpm) return;
    setTempoNote("Looking up the tempo…");
    try {
      const t = await lookUp(d);
      if (n !== job.current) return;
      if (t.bpm) {
        setDraft((cur) => (cur && !cur.bpm ? { ...cur, bpm: t.bpm } : cur));
        setTempoNote(`Tempo from ${t.source}. Check it against the recording you play to: it may be counted double.`);
      } else setTempoNote("No tempo found. Type one in, or tap it on the song screen.");
    } catch {
      if (n === job.current) setTempoNote("The tempo couldn't be looked up.");
    }
  };

  /** Shows what code read, then (if on) asks Claude to tidy it, and shows that instead. */
  const prepare = async (d: Draft, origin: Origin) => {
    if (!d.sections.length) throw new Error("No chords or lyrics were found there. Try another result, or copy the sheet and paste it.");
    const n = ++job.current;
    setSource(origin.source);
    setDraft(d);
    setTidyNote("");
    if (!d.bpm) void lookUp(d).catch(() => null);
    if (!tidyOn) {
      void withTempo(d, n);
      return;
    }
    setBusy("Tidying with Claude…");
    try {
      const t = await tidySong({
        chordpro: toChordPro(d),
        pageText: origin.pageText?.slice(0, MAX_PAGE_TEXT),
        title: d.title,
        artist: d.artist,
        url: origin.url,
      });
      if (n !== job.current) return;
      const tidied = parseChordPro(t.chordpro);
      if (!tidied.sections.length) throw new Error("Claude's answer had no sections in it.");
      // The tidy-up may fill in a tempo from the page; otherwise keep any the reading found.
      tidied.bpm ??= d.bpm;
      tidied.format = `${d.format}, tidied by Claude (${t.seconds}s)`;
      const lost = chordsPlayed(d) - chordsPlayed(tidied);
      setTidyNote(
        lost > 4 ? `Claude's version has ${lost} fewer chords than the page. Check it, or turn off tidying and read it again.` : "",
      );
      setDraft(tidied);
      void withTempo(tidied, n);
    } catch (e) {
      if (n !== job.current) return;
      setTidyNote(`Not tidied: ${e instanceof Error ? e.message : String(e)} This is the song as read.`);
      void withTempo(d, n);
    }
  };

  const fromUrl = async (link: string) => {
    setBusy("Fetching the page…");
    const page = await fetchPage(link);
    await prepare(parsePage(page.body, page.contentType, page.url), {
      source: page.url,
      url: page.url,
      pageText: pageText(page.body, page.contentType),
    });
  };

  const findSongs = () => run("Searching…", async () => setSongHits(await searchSongs(query.trim())));
  const pickSong = (h: SongHit) => run("Fetching the page…", () => fromUrl(h.url));
  const fromLink = () => run("Fetching the page…", () => fromUrl(url.trim()));
  const findLyrics = () => run("Searching…", async () => setLyricHits(await searchLyrics(query.trim())));
  const pickLyrics = (h: LyricsHit) =>
    run("Reading…", () => prepare(parseLyrics(h.lyrics, { title: h.title, artist: h.artist }), { source: `LRCLIB lyrics #${h.id}` }));
  const fromPaste = () => run("Reading…", () => prepare(parseText(paste), { source: "Pasted", pageText: paste }));

  const fromFile = (file: File) =>
    /\.(backup|zip)$/i.test(file.name)
      ? run("Reading the backup…", async () => {
          const b = fromBackup(await readOnSongBackup(file), library, inFiles() ? Infinity : undefined, undefined, sets);
          if (!b.songs.length && !b.skipped) throw new Error("No songs were found in that backup.");
          setBackup({ ...b, file: file.name });
        })
      : run("Reading…", async () => {
          if (/\.pdf$/i.test(file.name) || file.type === "application/pdf")
            throw new Error("PDFs can't be read yet. Open it, copy the song's text, and use Paste.");
          if (file.size > MAX_FILE) throw new Error("That file is too large to be a song.");
          const text = await file.text();
          const d = /\.onsong$/i.test(file.name) ? parseOnSong(text) : parseText(text);
          if (d.title === "Untitled") d.title = file.name.replace(/\.[^.]+$/, "");
          await prepare(d, { source: file.name, pageText: text });
        });

  const switchTab = (id: Tab) => {
    setTab(id);
    setError("");
    // The words typed carry over: search with them straight away.
    if (query.trim() && !busy) {
      if (id === "find" && !songHits) void findSongs();
      if (id === "lyrics" && !lyricHits) void findLyrics();
    }
  };

  const startAgain = () => {
    job.current++;
    runs.current++;
    setDraft(null);
    setTidyNote("");
    setTempoNote("");
    setBusy("");
  };

  const searchForm = (onSubmit: () => void, placeholder: string) => (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim()) onSubmit();
      }}
    >
      <SearchInput
        autoFocus
        value={query}
        onChange={setQuery}
        onClear={() => (tab === "find" ? setSongHits(null) : setLyricHits(null))}
        placeholder={placeholder}
        aria-label="Song to look for"
      />
      <button className="btn" disabled={!!busy || !query.trim()}>
        Search
      </button>
    </form>
  );

  const tidying = busy === "Tidying with Claude…";

  return (
    <Dialog
      title="Add a song"
      className="import"
      onClose={onClose}
      foot={
        <>
          {(draft || backup) && (
            <button
              className="btn ghost"
              onClick={() => {
                setBackup(null);
                startAgain();
              }}
            >
              {tab === "find" && songHits ? "Back to results" : "Start again"}
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          {/* every tab's main button in the same place: the foot, after Cancel */}
          {!draft && !backup && tab === "paste" && (
            <button className="btn" disabled={!paste.trim() || !!busy} onClick={() => void fromPaste()}>
              Read it
            </button>
          )}
          {!draft && !backup && tab === "blank" && (
            <button className="btn" form="blank-form" disabled={!blank.title.trim()}>
              Start the song
            </button>
          )}
          {backup && (
            <button
              className="btn"
              disabled={!backup.songs.length && !(withSets && backup.sets.length) && !backup.dated.length}
              onClick={() => {
                onAddMany(backup.songs, withSets ? backup.sets : [], backup.dated);
                onClose();
              }}
            >
              {backup.songs.length
                ? backup.songs.length === 1
                  ? "Add 1 song"
                  : `Add ${backup.songs.length} songs`
                : !(withSets && backup.sets.length)
                  ? "Set the dates"
                  : backup.dated.length
                    ? "Add the sets and dates"
                    : "Add the sets"}
            </button>
          )}
          {draft && (
            <button
              className="btn"
              data-tip={tidying ? "Add the song as it was read, without waiting for Claude" : undefined}
              onClick={() => {
                job.current++;
                // A tempo typed out of range is brought into the song screen's own (30 to 300).
                const bpm = draft.bpm ? Math.min(300, Math.max(30, draft.bpm)) : draft.bpm;
                onAdd(fromDraft({ ...draft, bpm }, source), draft.bpm ? undefined : lookUp(draft));
                onClose();
              }}
            >
              {tidying ? "Add without tidying" : "Add to library"}
            </button>
          )}
        </>
      }
    >
      <div className="tabs" role="tablist">
        {TABS.map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => switchTab(id)}>
            {name}
          </button>
        ))}
      </div>
      <div className="dialog-body">
        {!draft && !backup && tab === "find" && (
          <>
            {searchForm(() => void findSongs(), phone ? "Title, and the artist" : "Song title, and the artist if you know it")}
            {!songHits && <p className="note">Finds chord sheets on Ultimate Guitar and other chord sites. Pick one to read it in.</p>}
            {songHits && (
              <div className="results">
                {songHits.length === 0 && <p className="note">No chord pages found. Try fewer words, or the artist's name.</p>}
                {songHits.map((h) => (
                  <button key={h.url} className="result hit" disabled={!!busy} onClick={() => void pickSong(h)}>
                    <strong>{h.title}</strong>
                    <span className={`kind ${h.kind}`}>{KIND_NAME[h.kind]}</span>
                    <small className="site">{h.site}</small>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {!draft && !backup && tab === "link" && (
          <>
            <form
              className="field"
              onSubmit={(e) => {
                e.preventDefault();
                if (url.trim()) void fromLink();
              }}
            >
              <input
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={phone ? "https://…" : "https://… a page with the song's chords"}
                aria-label="Link"
              />
              <button className="btn" disabled={!!busy || !url.trim()}>
                Fetch
              </button>
            </form>
            <p className="note">Works with Ultimate Guitar, most chord sites, and ChordPro files.</p>
          </>
        )}
        {!draft && !backup && tab === "lyrics" && (
          <>
            {searchForm(() => void findLyrics(), phone ? "Title, and the artist" : "Song title, and the artist if you know it")}
            <p className="note">Words only, from a free lyrics library. Add the chords on the song screen.</p>
            {lyricHits && (
              <div className="results">
                {lyricHits.length === 0 && <p className="note">Nothing found. Try fewer words, or the artist's name.</p>}
                {lyricHits.map((h) => (
                  <button key={h.id} className="result" disabled={!!busy} onClick={() => void pickLyrics(h)}>
                    <strong>{h.title}</strong>
                    <small>
                      {h.duration ? `${Math.floor(h.duration / 60)}:${String(Math.round(h.duration % 60)).padStart(2, "0")}` : ""}
                    </small>
                    <small>
                      {h.artist}
                      {h.album ? ` · ${h.album}` : ""}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {!draft && !backup && tab === "file" && (
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void fromFile(f);
            }}
          >
            <input
              type="file"
              accept={accepts(".cho,.chopro,.chordpro,.crd,.pro,.onsong,.txt,.backup,.zip,text/plain")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void fromFile(f);
                e.target.value = "";
              }}
            />
            <strong>Choose a file, or drop one here</strong>
            <span className="note">ChordPro, OnSong or a plain-text chord sheet, or a whole OnSong backup (a .backup file).</span>
          </label>
        )}
        {!draft && !backup && tab === "paste" && (
          <>
            <textarea
              autoFocus
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              aria-label="Song text"
              placeholder={
                "Paste a chord sheet or ChordPro.\n\nAmazing Grace - John Newton\n\n[Verse 1]\nG          G7       C       G\nAmazing grace, how sweet the sound"
              }
            />
          </>
        )}
        {!draft && !backup && tab === "blank" && (
          <form
            id="blank-form"
            className="blank-form"
            onSubmit={(e) => {
              e.preventDefault();
              const title = blank.title.trim();
              if (!title) return;
              const artist = blank.artist.trim();
              const verse = { id: uid("s"), kind: "verse" as const, label: "Verse 1", lines: [] };
              const song: Song = {
                id: uid("song"),
                title,
                artist,
                key: "C",
                transpose: 0,
                bpm: null,
                beats: 4,
                sections: [verse],
                order: [verse.id],
                source: "Typed in",
                added: new Date().toISOString(),
              };
              onAdd(song, lookUpTempo(title, artist));
              onClose();
            }}
          >
            <p className="note">Start an empty song and type its words and chords in. It opens in edit mode, with Verse 1 ready.</p>
            <label className="field-label">
              Title
              <input autoFocus value={blank.title} onChange={(e) => setBlank({ ...blank, title: e.target.value })} />
            </label>
            <label className="field-label">
              Artist
              <input value={blank.artist} placeholder="Optional" onChange={(e) => setBlank({ ...blank, artist: e.target.value })} />
            </label>
          </form>
        )}
        {!draft && !backup && tab !== "blank" && (
          <label className={`check${canTidy() ? "" : " off"}`}>
            <input type="checkbox" checked={tidyOn} disabled={!canTidy()} onChange={(e) => setTidyOn(e.target.checked)} />
            <span>
              Tidy with Claude: take out ads and notes, name the sections, and mark the repeats
              {!canTidy() && " (on a Mac or PC only)"}
            </span>
          </label>
        )}
        {busy && (
          <p className="note busy" role="status">
            <span className="spinner" aria-hidden="true" />
            {busy}
            {tidying && " This takes up to half a minute."}
          </p>
        )}
        {error && <p className="error">{error}</p>}
        {backup && (
          <div className="preview backup">
            <p>
              {backup.songs.length || backup.sets.length ? (
                <>
                  <strong>
                    {backup.songs.length === 1 ? "1 song" : `${backup.songs.length} songs`}
                    {backup.sets.length ? ` and ${backup.sets.length === 1 ? "1 set" : `${backup.sets.length} sets`}` : ""}
                  </strong>{" "}
                  from {backup.file}.
                </>
              ) : (
                <>
                  <strong>No new songs or sets</strong> in {backup.file}
                  {backup.dated.length ? ", only when songs you have were first added." : ": it's all in your library already."}
                </>
              )}
            </p>
            {backup.skipped > 0 && (
              <p className="note">
                {backup.skipped === 1 ? "1 is" : `${backup.skipped} are`} already in your library (the same title and artist), so{" "}
                {backup.skipped === 1 ? "it's" : "they're"} left out; the sets use the one you have.
                {" Your copies aren't changed"}
                {backup.dated.length > 0
                  ? `, except that ${backup.dated.length === 1 ? "1 of them takes" : `${backup.dated.length} of them take`} the date OnSong first had ${backup.dated.length === 1 ? "it" : "them"}, for Newest first.`
                  : "."}
              </p>
            )}
            {backup.twins > 0 && (
              <p className="note">
                {backup.twins === 1 ? "1 song is" : `${backup.twins} songs are`} in the backup twice (the same title and artist), and come
                in once.
              </p>
            )}
            {backup.unread > 0 && (
              <p className="note warn">
                {backup.unread === 1 ? "1 song has" : `${backup.unread} songs have`} no words or chords that could be read, and{" "}
                {backup.unread === 1 ? "is" : "are"} left out.
              </p>
            )}
            {backup.full > 0 && (
              <p className="note warn">
                {backup.full === 1 ? "1 song doesn't" : `${backup.full} songs don't`} fit in this prototype's storage, and{" "}
                {backup.full === 1 ? "is" : "are"} left out. Songs in sets come first.
              </p>
            )}
            {backup.sets.length > 0 && (
              <label className="check">
                <input type="checkbox" checked={withSets} onChange={(e) => setWithSets(e.target.checked)} />
                {setsSpan(backup.sets)}
              </label>
            )}
            {backup.songs.length > 0 && (
              <p className="note">Songs are tidied as they come in, and missing tempos are looked up straight after.</p>
            )}
            {backup.songs.length > 0 && (
              <details className="sheet-peek">
                <summary>Show the songs</summary>
                <ul className="backup-songs">
                  {backup.songs.map((s) => (
                    <li key={s.id}>
                      {s.title}
                      {s.artist && <small> · {s.artist}</small>}
                      <small> · {s.key}</small>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
        {draft && (
          <div className={`preview${tidying ? " pending" : ""}`}>
            <div className="preview-grid">
              <label>
                Title
                <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </label>
              <label>
                Artist
                <input value={draft.artist} onChange={(e) => setDraft({ ...draft, artist: e.target.value })} />
              </label>
              <label>
                Key
                <select value={normalKey(draft.key)} onChange={(e) => setDraft({ ...draft, key: e.target.value })}>
                  {KEY_CHOICES.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                BPM
                <input
                  inputMode="numeric"
                  value={draft.bpm ?? ""}
                  onChange={(e) => setDraft({ ...draft, bpm: parseInt(e.target.value) || null })}
                />
              </label>
            </div>
            <div className="preview-secs">
              {draft.order.map((id, i) => {
                const s = draft.sections.find((x) => x.id === id)!;
                return (
                  <span className="chip" key={i}>
                    <span className="swatch" style={{ background: KIND_COLOUR[s.kind] }} />
                    {s.label}
                  </span>
                );
              })}
            </div>
            {draft.bpm && !tidying && (
              <div className="controls">
                <span className="note">Tempo counted at double or half time?</span>
                <button className="btn ghost small" onClick={() => setDraft({ ...draft, bpm: Math.round(draft.bpm! / 2) })}>
                  Halve to {Math.round(draft.bpm / 2)}
                </button>
                <button className="btn ghost small" onClick={() => setDraft({ ...draft, bpm: Math.min(300, draft.bpm! * 2) })}>
                  Double to {Math.min(300, draft.bpm * 2)}
                </button>
              </div>
            )}
            {tidyNote && <p className="note warn">{tidyNote}</p>}
            <p className="note">
              {draft.format} · {draft.sections.length} section{draft.sections.length === 1 ? "" : "s"} · {chordsIn(draft)} chord
              {chordsIn(draft) === 1 ? "" : "s"}
              {tempoNote ? ` · ${tempoNote}` : ""}
            </p>
            <details className="sheet-peek">
              <summary>Show the sheet</summary>
              <pre>{toChordPro(draft)}</pre>
            </details>
          </div>
        )}
      </div>
    </Dialog>
  );
}
