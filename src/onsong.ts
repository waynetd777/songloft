// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// An OnSong backup's songs and sets, as Songloft songs and sets. The backup itself is read on the dev
// server (server/onsong.ts); here each song's OnSong text is read, songs already in the library are
// left out (sets use the one already there), and no more is taken than the prototype's storage holds.
import type { BackupSet, BackupSong } from "./api";
import { cleanUp } from "./cleanup";
import { parseOnSong } from "./parse";
import { isoDay, newSet, type Setlist } from "./sets";
import { fromDraft } from "./store";
import type { Song } from "./song";

export type FromBackup = {
  songs: Song[];
  sets: Setlist[];
  /** Already in the library. */
  skipped: number;
  /** Songs already in the library that OnSong took in earlier than Songloft says: only their added date
   *  is set, so nothing else about the song (words, chords, notes, tempo) is touched. */
  dated: { id: string; added: string }[];
  /** In the backup more than once (the same title and artist): brought in once. */
  twins: number;
  /** Nothing in them could be read. */
  unread: number;
  /** Left out for want of room. */
  full: number;
};

/** The browser prototype's localStorage holds about five million characters; the library keeps this much of
 *  it. The app's files have no such limit (ImportDialog passes Infinity there). */
export const LIBRARY_ROOM = 4_200_000;

const same = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Notes, one to a line, each once. */
function joinNotes(note: string | undefined, more: string[] = []): string | undefined {
  const lines = (note ? note.split("\n") : []).concat(more.flatMap((m) => m.split("\n")).map((l) => l.trim()));
  const seen = new Set<string>();
  const out = lines.filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
  return out.length ? out.join("\n") : undefined;
}
const identity = (title: string, artist: string) => `${same(title)}\n${same(artist)}`;

export function fromBackup(
  b: { songs: BackupSong[]; sets: BackupSet[] },
  library: Song[],
  room = LIBRARY_ROOM,
  today = isoDay(new Date()),
  /** The sets there already: one the same (its name, date and songs) isn't brought in again. */
  haveSets: Setlist[] = [],
): FromBackup {
  const have = new Map(library.map((s) => [identity(s.title, s.artist), s.id]));
  const inLibrary = new Set(have.keys());
  // A song whose artist has been corrected here (a typo, "Artist Name", a byline with Bible references)
  // is still the same song: matched by title alone when that title is in the library once and in the
  // backup once, so it isn't brought in twice.
  const count = (titles: string[]) => titles.reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>());
  const libTitles = count(library.map((s) => same(s.title)));
  const backupTitles = count(b.songs.map((s) => same(s.title)));
  const byTitle = new Map(library.filter((s) => libTitles.get(same(s.title)) === 1).map((s) => [same(s.title), s]));
  // Backup song id to the Songloft song it became, or the one already in the library.
  const ids = new Map<string, string>();
  const read: { from: string; song: Song }[] = [];
  let skipped = 0;
  const dated = new Map<string, string>();
  let twins = 0;
  let unread = 0;
  for (const s of b.songs) {
    const d = parseOnSong(s.content, { title: s.title, artist: s.artist, key: s.key, flow: s.flow });
    if (d.title === "Untitled" && s.file) d.title = s.file;
    if (!d.sections.length) {
      unread++;
      continue;
    }
    let who = identity(d.title, d.artist);
    const alone = !have.has(who) && backupTitles.get(same(s.title)) === 1 ? byTitle.get(same(d.title)) : undefined;
    if (alone) who = identity(alone.title, alone.artist);
    const existing = have.get(who);
    if (existing) {
      ids.set(s.id, existing);
      // The same song twice in the backup: its notes go to the one brought in.
      const twin = read.find((r) => r.song.id === existing);
      if (twin) twin.song.note = joinNotes(twin.song.note, s.notes);
      if (inLibrary.has(who)) {
        skipped++;
        // Already here, and maybe changed since: left as it is, except for when it was first added.
        const mine = library.find((x) => x.id === existing)!;
        const earliest = dated.get(existing) ?? mine.added;
        if (s.added && (!earliest || s.added < earliest)) dated.set(existing, s.added);
      } else twins++;
      continue;
    }
    const song = fromDraft(d, "OnSong backup");
    // When it went into OnSong, so Newest first puts the library in the order it grew.
    if (s.added) song.added = s.added;
    const note = joinNotes(undefined, s.notes);
    if (note) song.note = note;
    have.set(who, song.id);
    ids.set(s.id, song.id);
    read.push({ from: s.id, song });
  }

  // Songs in sets first, then by title, while there's room.
  const inSets = new Set(b.sets.flatMap((s) => s.songs));
  read.sort((x, y) => Number(inSets.has(y.from)) - Number(inSets.has(x.from)) || x.song.title.localeCompare(y.song.title));
  let used = JSON.stringify(library).length;
  const songs: Song[] = [];
  let full = 0;
  for (const r of read) {
    // Cleaned as it comes in: cues in the words go into the order, a tempo in the note sets the tempo.
    r.song = cleanUp(r.song).song;
    const size = JSON.stringify(r.song).length + 1;
    if (used + size > room) {
      full++;
      ids.delete(r.from);
      continue;
    }
    used += size;
    songs.push(r.song);
  }

  const sets: Setlist[] = [];
  const setKey = (s: Setlist) => `${s.name}\n${s.date}\n${s.songs.join(",")}`;
  const there = new Set(haveSets.map(setKey));
  for (const s of b.sets) {
    const songIds = s.songs.map((id) => ids.get(id)).filter((id): id is string => !!id);
    if (!songIds.length) continue;
    const set = newSet(s.date ?? today, songIds, s.name);
    if (there.has(setKey(set))) continue;
    there.add(setKey(set));
    sets.push(set);
  }
  songs.sort((x, y) => x.title.localeCompare(y.title));
  return { songs, sets, skipped, dated: [...dated].map(([id, added]) => ({ id, added })), twins, unread, full };
}
