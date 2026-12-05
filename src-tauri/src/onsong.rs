// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Reading an OnSong backup, as the dev server did (`server/onsong.ts`): a ZIP of OnSong's library
//! folder holding the OnSong.sqlite3 database and, from older versions, song files. Songs are rows of
//! the Song table (title, byline, key, and the song's text in content); sets are SongSet rows, their
//! songs in SongSetItem by orderIndex. The song text is returned as it is, for the front end's reader.

use chrono::{DateTime, Datelike, Local, NaiveDate, NaiveDateTime, TimeZone};
use regex::Regex;
use rusqlite::types::Value;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::LazyLock;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Clone, Default)]
pub struct BackupSong {
    id: String,
    title: String,
    artist: String,
    key: String,
    content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    flow: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    file: Option<String>,
    notes: Vec<String>,
    /// When the song went into the OnSong library (its `created`), as an RFC 3339 time.
    #[serde(skip_serializing_if = "Option::is_none")]
    added: Option<String>,
}

#[derive(Serialize)]
pub struct BackupSet {
    name: String,
    date: Option<String>,
    songs: Vec<String>,
}

#[derive(Serialize, Default)]
pub struct Backup {
    songs: Vec<BackupSong>,
    sets: Vec<BackupSet>,
}

/// The database's songs and sets, and the songs whose words are in a file beside it (OnSong's "use
/// file"), by that file's name.
struct Database {
    backup: Backup,
    by_file: HashMap<String, BackupSong>,
}

static SONG_FILE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\.(onsong|chopro|chordpro|cho|crd|pro|txt)$").unwrap());
static SKIP_DIR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)(^|/)(help|__macosx)/").unwrap());
/// More than this unpacked, an entry isn't a song database.
const MAX_ENTRY: u64 = 512_000_000;

/// Text as OnSong wrote it: UTF-8 nowadays, Mac Roman from older versions.
pub fn decode_text(b: &[u8]) -> String {
    match std::str::from_utf8(b) {
        Ok(s) if !s.contains('\u{FFFD}') => s.to_string(),
        _ => encoding_rs::MACINTOSH.decode(b).0.into_owned(),
    }
}

fn day(d: DateTime<Local>) -> Option<String> {
    (1990..=2100)
        .contains(&d.year())
        .then(|| d.format("%Y-%m-%d").to_string())
}

/// Milliseconds since 1970 from a number OnSong keeps: Unix ms, Unix seconds, or Apple's seconds since 2001.
fn millis_of_number(n: f64) -> Option<i64> {
    if n <= 0.0 {
        return None;
    }
    let ms = if n > 1e12 {
        n
    } else if n > 1.2e9 {
        n * 1000.0
    } else {
        (n + 978_307_200.0) * 1000.0
    };
    Some(ms as i64)
}

fn day_of_number(n: f64) -> Option<String> {
    day(Local.timestamp_millis_opt(millis_of_number(n)?).single()?)
}

/// A moment as an RFC 3339 time (UTC), from a number or text OnSong keeps; none outside 1990 to 2100.
pub fn time_of(v: &Value) -> Option<String> {
    let ms = match v {
        Value::Integer(n) => millis_of_number(*n as f64)?,
        Value::Real(n) => millis_of_number(*n)?,
        Value::Text(t) => match t.trim().parse::<f64>() {
            Ok(n) => millis_of_number(n)?,
            Err(_) => DateTime::parse_from_rfc3339(t.trim())
                .ok()?
                .timestamp_millis(),
        },
        _ => return None,
    };
    let d = chrono::Utc.timestamp_millis_opt(ms).single()?;
    (1990..=2100)
        .contains(&d.year())
        .then(|| d.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
}

/// A date as YYYY-MM-DD from what OnSong keeps: Apple's seconds since 2001, Unix seconds or ms, or text.
pub fn day_of(v: &Value) -> Option<String> {
    match v {
        Value::Integer(n) => day_of_number(*n as f64),
        Value::Real(n) => day_of_number(*n),
        Value::Text(t) => {
            let t = t.trim();
            if t.is_empty() {
                return None;
            }
            if let Ok(n) = t.parse::<f64>() {
                return day_of_number(n);
            }
            if let Ok(d) = DateTime::parse_from_rfc3339(t) {
                return day(d.with_timezone(&Local));
            }
            for f in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"] {
                if let Ok(d) = NaiveDateTime::parse_from_str(t, f) {
                    return day(Local.from_local_datetime(&d).single()?);
                }
            }
            let d = NaiveDate::parse_from_str(t, "%Y-%m-%d").ok()?;
            (1990..=2100)
                .contains(&d.year())
                .then(|| d.format("%Y-%m-%d").to_string())
        }
        _ => None,
    }
}

static PLIST_NOTE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)<key>contents</key>\s*<string>(.*?)</string>").unwrap());
static ENTITY: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)&(#x?[0-9a-f]+|[a-z]+);").unwrap());

fn unescape(s: &str) -> String {
    ENTITY
        .replace_all(s, |c: &regex::Captures| {
            let e = &c[1];
            let ch = if let Some(hex) = e.strip_prefix("#x").or_else(|| e.strip_prefix("#X")) {
                u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
            } else if let Some(dec) = e.strip_prefix('#') {
                dec.parse().ok().and_then(char::from_u32)
            } else {
                match e {
                    "amp" => Some('&'),
                    "lt" => Some('<'),
                    "gt" => Some('>'),
                    "quot" => Some('"'),
                    "apos" => Some('\''),
                    _ => None,
                }
            };
            ch.map(String::from).unwrap_or_else(|| c[0].to_string())
        })
        .into_owned()
}

/// The words on OnSong's sticky notes. A song keeps them as JSON ({"stickyNotes": [{"contents": …}]});
/// a song in a set as an Apple property list, with each note's words under a "contents" key.
pub fn sticky_notes(v: &Value) -> Vec<String> {
    let s = match v {
        Value::Text(t) => t.clone(),
        Value::Blob(b) => decode_text(b),
        _ => return vec![],
    };
    if s.trim().is_empty() {
        return vec![];
    }
    let found: Vec<String> = if s.trim_start().starts_with('{') {
        match serde_json::from_str::<serde_json::Value>(&s) {
            Ok(j) => j["stickyNotes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .map(|n| n["contents"].as_str().unwrap_or("").to_string())
                        .collect()
                })
                .unwrap_or_default(),
            Err(_) => return vec![],
        }
    } else {
        PLIST_NOTE
            .captures_iter(&s)
            .map(|m| unescape(&m[1]))
            .collect()
    };
    found
        .into_iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect()
}

/// A value as text, the way the prototype's String() gave it.
fn text(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::Integer(n) => n.to_string(),
        Value::Real(n) if n.fract() == 0.0 && n.abs() < 1e15 => (*n as i64).to_string(),
        Value::Real(n) => n.to_string(),
        Value::Text(t) => t.trim().to_string(),
        Value::Blob(b) => decode_text(b).trim().to_string(),
    }
}

fn read_database(path: &Path) -> Result<Database, String> {
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| e.to_string())?;
    let cols = |table: &str| -> HashSet<String> {
        let Ok(mut st) = db.prepare(&format!("PRAGMA table_info(\"{table}\")")) else {
            return HashSet::new();
        };
        st.query_map([], |r| r.get::<_, String>(1))
            .map(|rows| rows.flatten().collect())
            .unwrap_or_default()
    };
    let pick = |have: &HashSet<String>, names: &[&str]| {
        names
            .iter()
            .find(|n| have.contains(**n))
            .map(|n| n.to_string())
    };
    let q = |n: Option<String>| {
        n.map(|n| format!("\"{n}\""))
            .unwrap_or_else(|| "NULL".into())
    };
    let sql = |e: rusqlite::Error| e.to_string();

    let song_cols = cols("Song");
    if !song_cols.contains("content") {
        return Err("The backup's database has no songs in it that can be read.".into());
    }
    let deleted = if song_cols.contains("deleted") {
        r#"AND ("deleted" IS NULL OR "deleted" = 0 OR "deleted" = '0')"#
    } else {
        ""
    };
    let query = format!(
        r#"SELECT {} , {}, {}, {}, "content", {}, {}, {}, {} FROM "Song" WHERE 1 {deleted}"#,
        q(pick(&song_cols, &["ID", "id"])),
        q(pick(&song_cols, &["title"])),
        q(pick(&song_cols, &["byline", "artist"])),
        q(pick(&song_cols, &["key"])),
        q(pick(&song_cols, &["flow"])),
        q(pick(&song_cols, &["filepath", "filename"])),
        q(pick(&song_cols, &["notes"])),
        q(pick(&song_cols, &["created", "dateCreated"])),
    );
    let mut st = db.prepare(&query).map_err(sql)?;
    let rows: Vec<Vec<Value>> = st
        .query_map([], |r| (0..9).map(|i| r.get::<_, Value>(i)).collect())
        .map_err(sql)?
        .collect::<Result<_, _>>()
        .map_err(sql)?;
    let mut songs: Vec<BackupSong> = Vec::new();
    let mut by_file: HashMap<String, BackupSong> = HashMap::new();
    for r in rows {
        let content = match &r[4] {
            Value::Text(t) => t.clone(),
            Value::Blob(b) => decode_text(b),
            _ => String::new(),
        };
        let flow = text(&r[5]);
        let s = BackupSong {
            id: text(&r[0]),
            title: text(&r[1]),
            artist: text(&r[2]),
            key: text(&r[3]),
            content,
            flow: (!flow.is_empty()).then_some(flow),
            file: None,
            notes: sticky_notes(&r[7]),
            added: time_of(&r[8]),
        };
        let file = text(&r[6]);
        if !s.content.trim().is_empty() {
            songs.push(s);
        } else if !file.is_empty() {
            by_file.insert(file.rsplit('/').next().unwrap_or("").to_lowercase(), s);
        }
    }

    let mut sets: Vec<BackupSet> = Vec::new();
    let set_cols = cols("SongSet");
    let item_cols = cols("SongSetItem");
    if !set_cols.is_empty() && item_cols.contains("setID") && item_cols.contains("songID") {
        // Songs whose words are in a file count too; read_backup drops any whose file isn't there.
        let have: HashSet<String> = songs
            .iter()
            .chain(by_file.values())
            .map(|s| s.id.clone())
            .collect();
        let date_col = pick(
            &set_cols,
            &[
                "datetime",
                "date",
                "dateTime",
                "scheduled",
                "scheduledDate",
                "modified",
                "created",
            ],
        );
        let set_query = format!(
            r#"SELECT {}, {}, {} FROM "SongSet""#,
            q(pick(&set_cols, &["ID", "id"])),
            q(pick(&set_cols, &["title", "name"])),
            q(date_col)
        );
        let set_rows: Vec<Vec<Value>> = db
            .prepare(&set_query)
            .map_err(sql)?
            .query_map([], |r| (0..3).map(|i| r.get::<_, Value>(i)).collect())
            .map_err(sql)?
            .collect::<Result<_, _>>()
            .map_err(sql)?;
        let order = if item_cols.contains("orderIndex") {
            "\"orderIndex\""
        } else {
            "rowid"
        };
        let mut items = db
            .prepare(&format!(
                r#"SELECT "songID", {} FROM "SongSetItem" WHERE "setID" = ? ORDER BY {order}"#,
                q(pick(&item_cols, &["notes"]))
            ))
            .map_err(sql)?;
        for s in set_rows {
            let rows: Vec<(Value, Value)> = items
                .query_map([text(&s[0])], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(sql)?
                .collect::<Result<_, _>>()
                .map_err(sql)?;
            // A note put on a song in a set is the song's note: OnSong copies the song's notes into each
            // set it's added to, and they're often only kept there. Each is brought to the song, once.
            for (song, notes) in &rows {
                let id = text(song);
                let target = songs
                    .iter_mut()
                    .chain(by_file.values_mut())
                    .find(|x| x.id == id);
                if let Some(target) = target {
                    for n in sticky_notes(notes) {
                        if !target.notes.contains(&n) {
                            target.notes.push(n);
                        }
                    }
                }
            }
            let ids: Vec<String> = rows
                .iter()
                .map(|(song, _)| text(song))
                .filter(|id| have.contains(id))
                .collect();
            if !ids.is_empty() {
                sets.push(BackupSet {
                    name: text(&s[1]),
                    date: day_of(&s[2]),
                    songs: ids,
                });
            }
        }
    }
    Ok(Database {
        backup: Backup { songs, sets },
        by_file,
    })
}

/// Everything that can be read from the backup at `path`: the database's songs and sets, and song files.
/// `tmp` is a folder the database can be unpacked into (the app's cache: Android has no shared one).
pub fn read_backup(path: &Path, tmp: &Path) -> Result<Backup, String> {
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|_| "That isn't an OnSong backup: it can't be opened as a ZIP.".to_string())?;
    let work = tempfile::tempdir_in(tmp).map_err(|e| e.to_string())?;
    let base = |name: &str| name.rsplit('/').next().unwrap_or(name).to_string();
    let names: Vec<String> = zip.file_names().flatten().map(String::from).collect();

    let mut db: Option<Database> = None;
    if let Some(name) = names
        .iter()
        .find(|n| base(n).eq_ignore_ascii_case("onsong.sqlite3"))
    {
        let mut entry = zip.by_name(name).map_err(|e| e.to_string())?;
        if entry.size() > MAX_ENTRY {
            return Err(format!("{name} is too large to read."));
        }
        let db_path = work.path().join("OnSong.sqlite3");
        let mut out = std::fs::File::create(&db_path).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut out)
            .map_err(|_| format!("The backup is damaged at {name}."))?;
        out.flush().map_err(|e| e.to_string())?;
        drop(out);
        db = Some(read_database(&db_path)?);
    }
    let had_db = db.is_some();
    let (mut backup, by_file) = match db {
        Some(d) => (d.backup, d.by_file),
        None => (Backup::default(), HashMap::new()),
    };
    // Song files. With a database, OnSong keeps a copy of each song as a file too: only those whose words
    // the database leaves to the file are read. Without one (an old backup), every song file is a song.
    for name in &names {
        let b = base(name);
        if name.ends_with('/')
            || !SONG_FILE.is_match(&b)
            || b.starts_with('.')
            || SKIP_DIR.is_match(name)
        {
            continue;
        }
        let known = by_file.get(&b.to_lowercase());
        if had_db && known.is_none() {
            continue;
        }
        let mut entry = zip.by_name(name).map_err(|e| e.to_string())?;
        if entry.size() > 1_000_000 {
            continue;
        }
        let mut bytes = Vec::new();
        entry
            .read_to_end(&mut bytes)
            .map_err(|_| format!("The backup is damaged at {name}."))?;
        let content = decode_text(&bytes);
        if content.trim().is_empty() {
            continue;
        }
        let stem = match b.rfind('.') {
            Some(i) => b[..i].to_string(),
            None => b.clone(),
        };
        backup.songs.push(match known {
            Some(k) => BackupSong {
                content,
                file: Some(stem),
                ..k.clone()
            },
            None => BackupSong {
                id: format!("file:{name}"),
                content,
                file: Some(stem),
                ..Default::default()
            },
        });
    }
    if !had_db && backup.songs.is_empty() {
        return Err("No songs were found in that file. Is it an OnSong backup?".into());
    }
    // A set keeps only the songs that were read (one whose file was missing or empty wasn't).
    let read: HashSet<&str> = backup.songs.iter().map(|s| s.id.as_str()).collect();
    for set in &mut backup.sets {
        set.songs.retain(|id| read.contains(id.as_str()));
    }
    backup.sets.retain(|s| !s.songs.is_empty());
    Ok(backup)
}

/// The songs and sets in an OnSong backup, sent as the request's raw body. It goes to a file first: a
/// backup can be large, and SQLite reads its database from one.
#[tauri::command]
pub async fn read_onsong_backup(app: AppHandle, request: Request<'_>) -> Result<Backup, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The backup wasn't sent.".into());
    };
    let bytes = bytes.clone();
    let tmp = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
        let mut file = tempfile::NamedTempFile::new_in(&tmp).map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        file.flush().map_err(|e| e.to_string())?;
        read_backup(file.path(), &tmp)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A backup with no database: each song file in the ZIP is a song.
    #[test]
    fn reads_song_files_from_a_zip() {
        use zip::write::SimpleFileOptions;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("backup.backup");
        let mut w = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        w.start_file("Songs/Amazing Grace.onsong", SimpleFileOptions::default())
            .unwrap();
        w.write_all(b"Amazing Grace\nJohn Newton\n\nVerse 1:\n[G]Amazing grace, how [C]sweet the [G]sound\n")
            .unwrap();
        w.finish().unwrap();
        let backup = read_backup(&path, dir.path()).unwrap();
        assert_eq!(backup.songs.len(), 1);
        assert!(read_backup(&dir.path().join("missing"), dir.path()).is_err());
    }

    #[test]
    fn dates() {
        assert_eq!(
            day_of(&Value::Text("2024-03-10".into())).as_deref(),
            Some("2024-03-10")
        );
        assert!(day_of(&Value::Integer(0)).is_none());
        // Apple's seconds since 2001: 700,000,000 is in 2023.
        assert!(day_of(&Value::Integer(700_000_000))
            .unwrap()
            .starts_with("2023-"));
    }

    #[test]
    fn added_times() {
        // OnSong's created, in Unix seconds as the Song table keeps it
        assert_eq!(
            time_of(&Value::Real(1_335_608_958.741_044)).as_deref(),
            Some("2012-04-28T10:29:18.741Z")
        );
        // Apple's seconds since 2001
        assert!(time_of(&Value::Integer(700_000_000))
            .unwrap()
            .starts_with("2023-"));
        assert!(time_of(&Value::Null).is_none());
        assert!(time_of(&Value::Integer(0)).is_none());
    }

    #[test]
    fn notes() {
        let json =
            Value::Text(r#"{"stickyNotes":[{"contents":" All join "},{"contents":""}]}"#.into());
        assert_eq!(sticky_notes(&json), vec!["All join"]);
        let plist =
            Value::Text("<dict><key>contents</key><string>Slow &amp; soft</string></dict>".into());
        assert_eq!(sticky_notes(&plist), vec!["Slow & soft"]);
    }

    #[test]
    fn mac_roman() {
        assert_eq!(decode_text(&[0x8e]), "é");
        assert_eq!(decode_text("Grâce".as_bytes()), "Grâce");
    }
}
