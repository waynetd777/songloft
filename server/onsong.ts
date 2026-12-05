// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Reading an OnSong backup: a ZIP of OnSong's library folder (named .backup), holding the OnSong.sqlite3
// database and, from older versions, song files. Songs are rows of the Song table (title, byline, key,
// and the song's text in content); sets are SongSet rows, their songs in SongSetItem by orderIndex.
// The song text is returned as it is, for the browser's OnSong reader. The Tauri app does this in Rust (src-tauri/src/onsong.rs).
import { closeSync, openSync, readSync, fstatSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";

/** title, artist and key are OnSong's own, and may be empty; file is the name of a song kept as a file. */
/** notes: the text of the song's sticky notes, and of those on it in sets, each once. */
export type BackupSong = {
  id: string;
  title: string;
  artist: string;
  key: string;
  content: string;
  flow?: string;
  file?: string;
  notes?: string[];
  /** When the song went into the OnSong library: an ISO time. */
  added?: string;
};
export type BackupSet = { name: string; date: string | null; songs: string[] };
export type Backup = { songs: BackupSong[]; sets: BackupSet[] };
/** Songs whose words are in a file beside the database (OnSong's "use file"), by that file's name. */
type Database = Backup & { byFile: Map<string, BackupSong> };

type Entry = { name: string; method: number; size: number; packed: number; offset: number };

const SONG_FILE = /\.(onsong|chopro|chordpro|cho|crd|pro|txt)$/i;
/** More than this unpacked, an entry isn't a song or a song database. */
const MAX_ENTRY = 512_000_000;

function read(fd: number, at: number, n: number): Buffer {
  const b = Buffer.alloc(n);
  const got = readSync(fd, b, 0, n, at);
  return got === n ? b : b.subarray(0, got);
}

/** The ZIP's table of contents, from its end: the central directory, with ZIP64 sizes and offsets. */
export function zipEntries(fd: number): Entry[] {
  const size = fstatSync(fd).size;
  const tailLen = Math.min(size, 65_557);
  const tail = read(fd, size - tailLen, tailLen);
  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("That isn't an OnSong backup: it can't be opened as a ZIP.");
  let count = tail.readUInt16LE(eocd + 10);
  let dirSize = tail.readUInt32LE(eocd + 12);
  let dirAt = tail.readUInt32LE(eocd + 16);
  // ZIP64: the real numbers are in the ZIP64 end record, which a locator just before this one points to.
  const loc = eocd - 20;
  if (loc >= 0 && tail.readUInt32LE(loc) === 0x07064b50) {
    const at = Number(tail.readBigUInt64LE(loc + 8));
    const rec = read(fd, at, 56);
    if (rec.readUInt32LE(0) === 0x06064b50) {
      count = Number(rec.readBigUInt64LE(32));
      dirSize = Number(rec.readBigUInt64LE(40));
      dirAt = Number(rec.readBigUInt64LE(48));
    }
  }
  const dir = read(fd, dirAt, dirSize);
  const out: Entry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= dir.length; i++) {
    if (dir.readUInt32LE(p) !== 0x02014b50) break;
    const flags = dir.readUInt16LE(p + 8);
    const method = dir.readUInt16LE(p + 10);
    let packed = dir.readUInt32LE(p + 20);
    let usize = dir.readUInt32LE(p + 24);
    const nameLen = dir.readUInt16LE(p + 28);
    const extraLen = dir.readUInt16LE(p + 30);
    const commentLen = dir.readUInt16LE(p + 32);
    let offset = dir.readUInt32LE(p + 42);
    const rawName = dir.subarray(p + 46, p + 46 + nameLen);
    // Bit 11: the name is UTF-8; otherwise it's the old DOS code page, near enough Latin-1 for file names.
    const name = rawName.toString(flags & 0x800 ? "utf8" : "latin1");
    // The ZIP64 extra field holds, in order, whichever of the sizes and the offset didn't fit.
    let x = p + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = dir.readUInt16LE(x);
      const len = dir.readUInt16LE(x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (usize === 0xffffffff) {
          usize = Number(dir.readBigUInt64LE(q));
          q += 8;
        }
        if (packed === 0xffffffff) {
          packed = Number(dir.readBigUInt64LE(q));
          q += 8;
        }
        if (offset === 0xffffffff) offset = Number(dir.readBigUInt64LE(q));
      }
      x += 4 + len;
    }
    if (!name.endsWith("/")) out.push({ name, method, size: usize, packed, offset });
    p = xEnd + commentLen;
  }
  return out;
}

export function unzipEntry(fd: number, e: Entry): Buffer {
  if (e.size > MAX_ENTRY) throw new Error(`${e.name} is too large to read.`);
  const head = read(fd, e.offset, 30);
  if (head.readUInt32LE(0) !== 0x04034b50) throw new Error(`The backup is damaged at ${e.name}.`);
  const start = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  const packed = read(fd, start, e.packed);
  if (e.method === 0) return packed;
  if (e.method === 8) return inflateRawSync(packed);
  throw new Error(`${e.name} is packed in a way that can't be read (method ${e.method}).`);
}

/** Text as OnSong wrote it: UTF-8 nowadays, Mac Roman from older versions. */
export function decodeText(b: Buffer): string {
  const utf8 = new TextDecoder("utf-8").decode(b);
  return utf8.includes("�") ? new TextDecoder("macintosh").decode(b) : utf8;
}

/** A date as YYYY-MM-DD from what OnSong keeps: Apple's seconds since 2001, Unix seconds or ms, or text. */
export function dayOf(v: unknown): string | null {
  let d: Date | null = null;
  if (typeof v === "number" || typeof v === "bigint") {
    const n = Number(v);
    if (n <= 0) return null;
    d = new Date(n > 1e12 ? n : n > 1.2e9 ? n * 1000 : (n + 978_307_200) * 1000);
  } else if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (!isNaN(n)) return dayOf(n);
    const t = Date.parse(v);
    if (!isNaN(t)) d = new Date(t);
  }
  if (!d || isNaN(d.getTime()) || d.getFullYear() < 1990 || d.getFullYear() > 2100) return null;
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The words on OnSong's sticky notes. A song keeps them as JSON ({"stickyNotes": [{"contents": …}]});
 *  a song in a set as an Apple property list, with each note's words under a "contents" key. */
export function stickyNotes(v: unknown): string[] {
  const s = typeof v === "string" ? v : v instanceof Uint8Array ? decodeText(Buffer.from(v)) : "";
  if (!s.trim()) return [];
  let found: string[];
  if (s.trimStart().startsWith("{")) {
    try {
      const notes = (JSON.parse(s) as { stickyNotes?: { contents?: unknown }[] }).stickyNotes ?? [];
      found = notes.map((n) => (typeof n.contents === "string" ? n.contents : ""));
    } catch {
      return [];
    }
  } else {
    found = [...s.matchAll(/<key>contents<\/key>\s*<string>([\s\S]*?)<\/string>/g)].map((m) =>
      m[1].replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) =>
        e[0] === "#"
          ? ((cp) => (cp <= 0x10ffff ? String.fromCodePoint(cp) : all))(parseInt(e.slice(e[1] === "x" ? 2 : 1), e[1] === "x" ? 16 : 10))
          : (XML_ENTITIES[e] ?? all),
      ),
    );
  }
  return found.map((t) => t.trim()).filter(Boolean);
}

/** When OnSong took the song in, as an ISO time: from Unix ms, Unix seconds, or Apple's seconds since 2001. */
function timeOf(v: unknown): string | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() && !isNaN(Number(v)) ? Number(v) : NaN;
  const ms = isNaN(n)
    ? typeof v === "string"
      ? Date.parse(v)
      : NaN
    : n <= 0
      ? NaN
      : n > 1e12
        ? n
        : n > 1.2e9
          ? n * 1000
          : (n + 978_307_200) * 1000;
  if (isNaN(ms)) return undefined;
  const d = new Date(ms);
  return d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100 ? d.toISOString() : undefined;
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();

function readDatabase(path: string): Database {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const cols = (table: string) => new Set((db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((c) => c.name));
    const songCols = cols("Song");
    if (!songCols.has("content")) throw new Error("The backup's database has no songs in it that can be read.");
    const pick = (have: Set<string>, ...names: string[]) => names.find((n) => have.has(n));
    const q = (n: string | undefined) => (n ? `"${n}"` : "NULL");
    const deleted = songCols.has("deleted") ? `AND ("deleted" IS NULL OR "deleted" = 0 OR "deleted" = '0')` : "";
    const rows = db
      .prepare(
        `SELECT ${q(pick(songCols, "ID", "id"))} AS id, ${q(pick(songCols, "title"))} AS title,
                ${q(pick(songCols, "byline", "artist"))} AS artist, ${q(pick(songCols, "key"))} AS key, "content" AS content,
                ${q(pick(songCols, "flow"))} AS flow, ${q(pick(songCols, "filepath", "filename"))} AS file,
                ${q(pick(songCols, "notes"))} AS notes, ${q(pick(songCols, "created", "dateCreated"))} AS created
           FROM "Song" WHERE 1 ${deleted}`,
      )
      .all() as Record<string, unknown>[];
    const songs: BackupSong[] = [];
    const byFile = new Map<string, BackupSong>();
    for (const r of rows) {
      const s: BackupSong = {
        id: str(r.id),
        title: str(r.title),
        artist: str(r.artist),
        key: str(r.key),
        content: r.content == null ? "" : typeof r.content === "string" ? r.content : decodeText(Buffer.from(r.content as Uint8Array)),
        flow: str(r.flow) || undefined,
        notes: stickyNotes(r.notes),
        added: timeOf(r.created),
      };
      if (s.content.trim()) songs.push(s);
      else if (str(r.file)) byFile.set((str(r.file).split("/").pop() ?? "").toLowerCase(), s);
    }

    const sets: BackupSet[] = [];
    const setCols = cols("SongSet");
    const itemCols = cols("SongSetItem");
    if (setCols.size && itemCols.has("setID") && itemCols.has("songID")) {
      // Songs whose words are in a file count too (as onsong.rs).
      const have = new Set([...songs, ...byFile.values()].map((s) => s.id));
      const dateCol = pick(setCols, "datetime", "date", "dateTime", "scheduled", "scheduledDate", "modified", "created");
      const setRows = db
        .prepare(
          `SELECT ${q(pick(setCols, "ID", "id"))} AS id, ${q(pick(setCols, "title", "name"))} AS name, ${q(dateCol)} AS date FROM "SongSet"`,
        )
        .all() as Record<string, unknown>[];
      const items = db.prepare(
        `SELECT "songID" AS song, ${q(pick(itemCols, "notes"))} AS notes FROM "SongSetItem" WHERE "setID" = ?
          ORDER BY ${itemCols.has("orderIndex") ? `"orderIndex"` : "rowid"}`,
      );
      // A note put on a song in a set is the song's note: OnSong copies the song's notes into each set
      // it's added to, and they're often only kept there. Each is brought to the song, once.
      const byId = new Map([...songs, ...byFile.values()].map((s) => [s.id, s]));
      for (const s of setRows) {
        const rows = items.all(str(s.id)) as { song: unknown; notes: unknown }[];
        for (const r of rows) {
          const song = byId.get(str(r.song));
          if (!song) continue;
          for (const n of stickyNotes(r.notes)) if (!song.notes?.includes(n)) song.notes = [...(song.notes ?? []), n];
        }
        const ids = rows.map((i) => str(i.song)).filter((id) => have.has(id));
        if (ids.length) sets.push({ name: str(s.name), date: dayOf(s.date), songs: ids });
      }
    }
    return { songs, sets, byFile };
  } finally {
    db.close();
  }
}

/** Everything that can be read from the backup at `path`: the database's songs and sets, and song files. */
export function readBackup(path: string): Backup {
  const fd = openSync(path, "r");
  const work = mkdtempSync(join(tmpdir(), "songloft-onsong-"));
  try {
    const entries = zipEntries(fd);
    const name = (e: Entry) => e.name.split("/").pop() ?? e.name;
    const dbEntry = entries.find((e) => name(e).toLowerCase() === "onsong.sqlite3");
    let db: Database | null = null;
    if (dbEntry) {
      const dbPath = join(work, "OnSong.sqlite3");
      writeFileSync(dbPath, unzipEntry(fd, dbEntry));
      db = readDatabase(dbPath);
    }
    const backup: Backup = { songs: db?.songs ?? [], sets: db?.sets ?? [] };
    // Song files. With a database, OnSong keeps a copy of each song as a file too: only those whose words
    // the database leaves to the file are read. Without one (an old backup), every song file is a song.
    for (const e of entries) {
      const base = name(e);
      if (!SONG_FILE.test(base) || base.startsWith(".") || e.size > 1_000_000 || /(^|\/)(help|__macosx)\//i.test(e.name)) continue;
      const known = db?.byFile.get(base.toLowerCase());
      if (db && !known) continue;
      const content = decodeText(unzipEntry(fd, e));
      if (!content.trim()) continue;
      const file = base.replace(/\.[^.]+$/, "");
      backup.songs.push(known ? { ...known, content, file } : { id: `file:${e.name}`, title: "", artist: "", key: "", content, file });
    }
    if (!dbEntry && !backup.songs.length) throw new Error("No songs were found in that file. Is it an OnSong backup?");
    // A set keeps only the songs that were read (one whose file was missing or empty wasn't).
    const read = new Set(backup.songs.map((s) => s.id));
    backup.sets = backup.sets.map((s) => ({ ...s, songs: s.songs.filter((id) => read.has(id)) })).filter((s) => s.songs.length);
    return backup;
  } finally {
    closeSync(fd);
    rmSync(work, { recursive: true, force: true });
  }
}
