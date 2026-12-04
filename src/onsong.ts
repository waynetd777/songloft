// An OnSong backup's songs and sets, as Songloft songs and sets. The backup itself is read on the dev
// server (server/onsong.ts); here each song's OnSong text is read, songs already in the library are
// left out (sets use the one already there), and no more is taken than the prototype's storage holds.
import type { BackupSet, BackupSong } from "./api";
import { cleanUp, tidyNote } from "./cleanup";
import { parseOnSong } from "./parse";
import { isoDay, newSet, type Setlist } from "./sets";
import { fromDraft } from "./store";
import type { Song } from "./song";

export type FromBackup = {
  songs: Song[];
  sets: Setlist[];
  /** Already in the library. */
  skipped: number;
  /** Songs already in the library, with OnSong's notes added to theirs: changed in place. */
  noted: Song[];
  /** In the backup more than once (the same title and artist): brought in once. */
  twins: number;
  /** Nothing in them could be read. */
  unread: number;
  /** Left out for want of room. */
  full: number;
};

/** localStorage holds about five million characters; the library keeps this much of it. */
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
  // Backup song id to the Songloft song it became, or the one already in the library.
  const ids = new Map<string, string>();
  const read: { from: string; song: Song }[] = [];
  let skipped = 0;
  const noted = new Map<string, Song>();
  let twins = 0;
  let unread = 0;
  for (const s of b.songs) {
    const d = parseOnSong(s.content, { title: s.title, artist: s.artist, key: s.key, flow: s.flow });
    if (d.title === "Untitled" && s.file) d.title = s.file;
    if (!d.sections.length) {
      unread++;
      continue;
    }
    const who = identity(d.title, d.artist);
    const existing = have.get(who);
    if (existing) {
      ids.set(s.id, existing);
      // The same song twice in the backup: its notes go to the one brought in.
      const twin = read.find((r) => r.song.id === existing);
      if (twin) twin.song.note = joinNotes(twin.song.note, s.notes);
      if (inLibrary.has(who)) {
        skipped++;
        // Already here: OnSong's notes are added to its note, so bringing a library in again brings them.
        const mine = noted.get(existing) ?? library.find((x) => x.id === existing)!;
        const note = joinNotes(mine.note, s.notes);
        if (note !== mine.note) noted.set(existing, { ...mine, note });
      } else twins++;
      continue;
    }
    const song = fromDraft(d, "OnSong backup");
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
  return { songs, sets, skipped, noted: [...noted.values()].map((s) => tidyNote(s).song), twins, unread, full };
}
