import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { parseOnSong } from "../src/parse";
import { fromBackup } from "../src/onsong";
import { fromDraft } from "../src/store";
import { dayOf, decodeText, readBackup, stickyNotes } from "../server/onsong";

const labels = (d: { sections: { id: string; label: string }[]; order: string[] }) =>
  d.order.map((id) => d.sections.find((s) => s.id === id)!.label);

const GRACE = `Amazing Grace
John Newton
Key: G
Tempo: 80
Time: 3/4
Flow: V1 C V2 C

Verse 1:
[G]Amazing [G7]grace, how [C]sweet the [G]sound

Chorus:
G          D
Through many dangers

Verse 2:
[G]'Twas grace that [G7]taught my heart`;

describe("OnSong text", () => {
  it("reads the header, sections, chords and flow", () => {
    const d = parseOnSong(GRACE);
    expect([d.title, d.artist, d.key, d.bpm, d.beats]).toEqual(["Amazing Grace", "John Newton", "G", 80, 3]);
    expect(labels(d)).toEqual(["Verse 1", "Chorus", "Verse 2", "Chorus"]);
    const v1 = d.sections.find((s) => s.label === "Verse 1")!;
    expect(v1.lines[0].text).toBe("Amazing grace, how sweet the sound");
    expect(v1.lines[0].chords.map((c) => c.chord)).toEqual(["G", "G7", "C", "G"]);
    expect(d.sections.find((s) => s.label === "Chorus")!.lines[0].chords.map((c) => c.chord)).toEqual(["G", "D"]);
  });
  it("lets what OnSong's database says win over the text", () => {
    const d = parseOnSong(GRACE, { title: "Grace", artist: "Newton" });
    expect([d.title, d.artist]).toEqual(["Grace", "Newton"]);
  });
  it("keeps the sections' own order when the flow names one that isn't there", () => {
    const d = parseOnSong(GRACE.replace("Flow: V1 C V2 C", "Flow: V1 C V9"));
    expect(labels(d)).toEqual(["Verse 1", "Chorus", "Verse 2"]);
  });
  it("reads a song kept in ChordPro", () => {
    const d = parseOnSong("{title: Be Thou My Vision}\n{start_of_verse}\n[D]Be thou my [G]vision\n{end_of_verse}");
    expect(d.title).toBe("Be Thou My Vision");
    expect(d.sections[0].lines[0].chords).toHaveLength(2);
  });
});

/** A ZIP of the given files, deflated, as OnSong's backups are. */
function zip(files: Record<string, Buffer>): Buffer {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(at, 42);
    parts.push(local, n, packed);
    dir.push(central, n);
    at += 30 + n.length + packed.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}

describe("OnSong backup", () => {
  it("reads the songs and sets in OnSong's database, and song files, but not deleted songs", () => {
    const dir = mkdtempSync(join(tmpdir(), "songloft-test-"));
    try {
      const dbPath = join(dir, "OnSong.sqlite3");
      const db = new DatabaseSync(dbPath);
      db.exec(`CREATE TABLE Song (ID TEXT, title TEXT, byline TEXT, key TEXT, content TEXT, deleted INTEGER, filepath TEXT);
        CREATE TABLE SongSet (ID TEXT, title TEXT, date REAL);
        CREATE TABLE SongSetItem (setID TEXT, songID TEXT, orderIndex INTEGER);
        INSERT INTO Song VALUES ('a', 'Amazing Grace', 'John Newton', 'G', 'Amazing Grace\nVerse 1:\n[G]Amazing grace', 0, 'Amazing Grace.onsong');
        INSERT INTO Song VALUES ('b', 'It Is Well', 'Horatio Spafford', 'C', 'It Is Well\n[C]When peace', 0, NULL);
        INSERT INTO Song VALUES ('d', 'Holy Holy Holy', 'Reginald Heber', 'D', NULL, 0, 'Holy Holy Holy.onsong');
        INSERT INTO Song VALUES ('c', 'Gone', '', '', 'Gone', 1, NULL);
        INSERT INTO SongSet VALUES ('s1', 'Sunday', 786283200);
        INSERT INTO SongSetItem VALUES ('s1', 'a', 2), ('s1', 'b', 1), ('s1', 'c', 3);`);
      db.close();
      const backup = join(dir, "20261204.backup");
      writeFileSync(
        backup,
        zip({
          "OnSong/OnSong.sqlite3": readFileSync(dbPath),
          "OnSong/Holy Holy Holy.onsong": Buffer.from("Holy Holy Holy\nReginald Heber\n\n[D]Holy, holy"),
          "OnSong/Amazing Grace.onsong": Buffer.from("a copy the database has"),
          "OnSong/Stray.onsong": Buffer.from("Stray\n\n[C]A file the database doesn't use"),
        }),
      );
      const b = readBackup(backup);
      expect(b.songs.map((s) => s.title || s.file)).toEqual(["Amazing Grace", "It Is Well", "Holy Holy Holy"]);
      expect(b.sets).toEqual([{ name: "Sunday", date: "2025-12-01", songs: ["b", "a"] }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("reads Mac Roman text and OnSong's dates", () => {
    expect(decodeText(Buffer.from([0x43, 0x8e, 0x6c, 0x8e]))).toBe("Célé");
    expect(dayOf(786283200)).toBe("2025-12-01");
    expect(dayOf(1764590400)).toBe("2025-12-01");
    expect(dayOf("2025-12-01")).toBe("2025-12-01");
    expect(dayOf(0)).toBeNull();
  });
});

describe("a backup into the library", () => {
  const song = (id: string, title: string, artist = "") => ({ id, title, artist, key: "G", content: `${title}\n\n[G]Words of ${title}` });
  const backup = {
    songs: [
      song("1", "Amazing Grace", "John Newton"),
      song("2", "Holy Holy Holy"),
      song("3", "Be Thou My Vision"),
      { ...song("4", "Empty"), content: "Empty" },
    ],
    sets: [
      { name: "Sunday", date: null, songs: ["2", "1"] },
      { name: "Gone", date: "2025-01-05", songs: ["4"] },
    ],
  };
  const library = [fromDraft(parseOnSong("Amazing Grace\nJohn Newton\n\n[G]Amazing"))];

  it("leaves out songs already there, and sets use the one there", () => {
    const b = fromBackup(backup, library, 1e9, "2026-12-06");
    expect(b.songs.map((s) => s.title)).toEqual(["Be Thou My Vision", "Holy Holy Holy"]);
    expect([b.skipped, b.twins, b.unread, b.full]).toEqual([1, 0, 1, 0]);
    expect(b.sets).toHaveLength(1);
    expect(b.sets[0].date).toBe("2026-12-06");
    expect(b.sets[0].songs).toEqual([b.songs.find((s) => s.title === "Holy Holy Holy")!.id, library[0].id]);
  });
  it("takes songs in sets first when there isn't room for all", () => {
    const all = fromBackup(backup, library, 1e9);
    const room = JSON.stringify(library).length + JSON.stringify(all.songs.find((s) => s.title === "Holy Holy Holy")).length + 10;
    const b = fromBackup(backup, library, room);
    expect(b.songs.map((s) => s.title)).toEqual(["Holy Holy Holy"]);
    expect(b.full).toBe(1);
  });
});

describe("sticky notes", () => {
  it("reads a song's, kept as JSON, and a set's, kept as a property list", () => {
    expect(stickyNotes('{"chords":{},"stickyNotes":[{"x":0.7,"contents":"Tempo 110"},{"contents":" "}]}')).toEqual(["Tempo 110"]);
    const plist = `<?xml version="1.0"?><plist><dict><key>stickyNotes</key><array><dict><key>color</key><string>F5F5A0</string>
      <key>contents</key><string>Start with the chorus &amp; hold</string></dict></array></dict></plist>`;
    expect(stickyNotes(plist)).toEqual(["Start with the chorus & hold"]);
    expect(stickyNotes("<plist><array/></plist>")).toEqual([]);
    expect(stickyNotes(null)).toEqual([]);
  });
  it("become the song's note, each once, with a twin's notes joined in", () => {
    const content = "Holy Holy Holy\n\n[D]Holy, holy";
    const b = fromBackup(
      {
        songs: [
          { id: "1", title: "Holy Holy Holy", artist: "", key: "D", content, notes: ["Capo 2", "All join on V2"] },
          { id: "2", title: "Holy Holy Holy", artist: "", key: "D", content, notes: ["capo 2", "Slow ending"] },
        ],
        sets: [],
      },
      [],
    );
    expect(b.songs).toHaveLength(1);
    expect(b.songs[0].note).toBe("Capo 2\nAll join on V2\nSlow ending");
  });
});

describe("bringing the same backup in again", () => {
  it("adds only OnSong's notes to the songs there, and no set twice", () => {
    const content = "Holy Holy Holy\n\n[D]Holy, holy";
    const backup = {
      songs: [{ id: "1", title: "Holy Holy Holy", artist: "", key: "D", content, notes: ["Capo 2"] }],
      sets: [{ name: "Sunday", date: "2025-01-05", songs: ["1"] }],
    };
    const first = fromBackup({ ...backup, songs: [{ ...backup.songs[0], notes: [] }] }, []);
    expect(first.songs[0].note).toBeUndefined();
    const again = fromBackup(backup, first.songs, undefined, undefined, first.sets);
    expect([again.songs.length, again.sets.length, again.skipped]).toEqual([0, 0, 1]);
    expect(again.noted.map((s) => [s.id, s.note])).toEqual([[first.songs[0].id, "Capo 2"]]);
    expect(fromBackup(backup, again.noted, undefined, undefined, first.sets).noted).toEqual([]);
  });
});
