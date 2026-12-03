// Getting songs in: a link to a chord page, a search for lyrics, or text pasted in. Each shows what was
// read before it's added, with the tempo looked up when the source didn't give one.
import { useEffect, useState } from "react";
import { chordSearchUrl, fetchPage, lookUpTempo, searchLyrics, type LyricsHit } from "./api";
import { parseLyrics, parsePage, parseText, type Draft } from "./parse";
import { KIND_COLOUR } from "./RouteMap";
import { fromDraft } from "./store";
import type { Song } from "./song";

type Tab = "link" | "search" | "paste";
type Props = { onClose: () => void; onAdd: (song: Song) => void };

export function ImportDialog({ onClose, onAdd }: Props) {
  const [tab, setTab] = useState<Tab>("link");
  const [url, setUrl] = useState("");
  const [query, setQuery] = useState("");
  const [paste, setPaste] = useState("");
  const [hits, setHits] = useState<LyricsHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [source, setSource] = useState("");
  const [tempoNote, setTempoNote] = useState("");

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const withTempo = async (d: Draft) => {
    setDraft(d);
    setTempoNote("");
    if (d.bpm) return;
    setTempoNote("Looking up the tempo…");
    try {
      const t = await lookUpTempo(d.title, d.artist);
      if (t.bpm) {
        setDraft((cur) => (cur && cur.title === d.title ? { ...cur, bpm: t.bpm } : cur));
        setTempoNote("Tempo from Deezer. Check it against the recording you play to.");
      } else setTempoNote("No tempo found. Type one in, or tap it on the song screen.");
    } catch {
      setTempoNote("The tempo couldn't be looked up.");
    }
  };

  const fromLink = () =>
    run(async () => {
      const page = await fetchPage(url.trim());
      const d = parsePage(page.body, page.contentType, page.url);
      if (!d.sections.length) throw new Error("No chords or lyrics were found on that page. Try copying the sheet and pasting it instead.");
      setSource(page.url);
      await withTempo(d);
    });

  const search = () =>
    run(async () => {
      setHits(await searchLyrics(query));
    });

  const pick = (h: LyricsHit) =>
    run(async () => {
      setSource(`LRCLIB #${h.id}`);
      await withTempo(parseLyrics(h.lyrics, { title: h.title, artist: h.artist }));
    });

  const fromPaste = () =>
    run(async () => {
      const d = parseText(paste);
      if (!d.sections.length) throw new Error("Nothing to read there yet.");
      setSource("Pasted");
      await withTempo(d);
    });

  const chordCount = draft?.sections.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.chords.length, 0), 0) ?? 0;

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="dialog-head">
          <h2 id="import-title">Add a song</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="tabs" role="tablist">
          {(
            [
              ["link", "From a link"],
              ["search", "Search lyrics"],
              ["paste", "Paste"],
            ] as const
          ).map(([id, name]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? "on" : ""}
              onClick={() => {
                setTab(id);
                setError("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="dialog-body">
          {tab === "link" && (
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
                  placeholder="https://… a page with the song's chords"
                  aria-label="Link"
                />
                <button className="btn" disabled={busy || !url.trim()}>
                  {busy ? "Fetching…" : "Fetch"}
                </button>
              </form>
              <p className="note">
                Works with Ultimate Guitar, most chord sites, and ChordPro files. Don't have a link?{" "}
                <a
                  href={chordSearchUrl(query || "worship song", "")}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "var(--verse-ink)" }}
                >
                  Search the web for chords
                </a>{" "}
                and paste the page's address here.
              </p>
            </>
          )}
          {tab === "search" && (
            <>
              <form
                className="field"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim()) void search();
                }}
              >
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Song title, and the artist if you know it"
                  aria-label="Search"
                />
                <button className="btn" disabled={busy || !query.trim()}>
                  {busy ? "Searching…" : "Search"}
                </button>
              </form>
              <p className="note">
                Lyrics come from LRCLIB, without chords; add the chords on the song screen, or{" "}
                <a href={chordSearchUrl(query, "")} target="_blank" rel="noreferrer" style={{ color: "var(--verse-ink)" }}>
                  find a chord page
                </a>{" "}
                and use From a link.
              </p>
              {hits && !draft && (
                <div className="results">
                  {hits.length === 0 && <p className="note">Nothing found. Try fewer words, or the artist's name.</p>}
                  {hits.map((h) => (
                    <button key={h.id} className="result" onClick={() => void pick(h)}>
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
          {tab === "paste" && (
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
              <div>
                <button className="btn" disabled={!paste.trim() || busy} onClick={() => void fromPaste()}>
                  Read it
                </button>
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
          {draft && (
            <div className="preview">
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
                  <input value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value })} />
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
              {draft.bpm && (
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
              <p className="note">
                {draft.format} · {draft.sections.length} sections · {chordCount} chords
                {tempoNote ? ` · ${tempoNote}` : ""}
              </p>
            </div>
          )}
        </div>
        <div className="dialog-foot">
          {draft && (
            <button className="btn ghost" onClick={() => setDraft(null)}>
              Start again
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn"
            disabled={!draft}
            onClick={() => {
              if (!draft) return;
              onAdd(fromDraft(draft, source));
              onClose();
            }}
          >
            Add to library
          </button>
        </div>
      </div>
    </div>
  );
}
