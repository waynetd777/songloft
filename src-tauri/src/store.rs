// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Where the app keeps its things: the library, the sets and the settings, one file a key in the app's
//! data folder (`store/songloft.library.v1.json` and so on), instead of the web view's localStorage,
//! which has a size limit and can be cleared with the web view's data. The page reads them all once at
//! the start (`store_load`) and writes a key when it changes (`store_set`); see `src/storage.ts`.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Writes one at a time, so two saves never share a key's temporary file. Their order is the page's
/// (`drain` in `src/storage.ts`).
static WRITING: Mutex<()> = Mutex::new(());

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        // A debug build keeps another library (its page is http://localhost), as its backups do.
        .join(if cfg!(debug_assertions) {
            "store-debug"
        } else {
            "store"
        }))
}

/// A key as a file name: the app's keys are letters, digits, dots and dashes; anything else is refused,
/// so a key can't reach outside the folder.
fn file(app: &AppHandle, key: &str) -> Result<PathBuf, String> {
    let ok = !key.is_empty()
        && !key.starts_with('.')
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'));
    if !ok {
        return Err(format!("“{key}” can't be a key."));
    }
    Ok(dir(app)?.join(format!("{key}.json")))
}

/// Every key and its text. An empty map before anything is kept (the page then moves localStorage's in).
// Off the main thread (async), so slow disk never freezes the window.
#[tauri::command(async)]
pub fn store_load(app: AppHandle) -> Result<HashMap<String, String>, String> {
    let dir = dir(&app)?;
    let mut out = HashMap::new();
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Ok(out);
    };
    for e in entries.flatten() {
        let path = e.path();
        if !path.is_file() {
            continue;
        }
        let Some(key) = path
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|n| n.strip_suffix(".json"))
        else {
            continue;
        };
        let text = std::fs::read_to_string(&path).map_err(|e| format!("{key}: {e}"))?;
        out.insert(key.to_string(), text);
    }
    Ok(out)
}

// Off the main thread (async), so slow disk never freezes the window.
#[tauri::command(async)]
pub fn store_set(app: AppHandle, key: String, value: String) -> Result<(), String> {
    let path = file(&app, &key)?;
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    write_atomic(&path, &value)
}

// Off the main thread (async), so slow disk never freezes the window.
#[tauri::command(async)]
pub fn store_remove(app: AppHandle, key: String) -> Result<(), String> {
    let path = file(&app, &key)?;
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    match std::fs::remove_file(&path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// A rename, tried again a few times on Windows while something else (an antivirus scanner, the
/// search indexer, OneDrive) has the file open: access denied, or a sharing or lock violation.
fn rename_retrying(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    let mut wait = std::time::Duration::from_millis(20);
    let mut tries = 0;
    loop {
        match std::fs::rename(from, to) {
            Err(e)
                if cfg!(windows) && tries < 5 && matches!(e.raw_os_error(), Some(5 | 32 | 33)) =>
            {
                std::thread::sleep(wait);
                wait *= 2;
                tries += 1;
            }
            r => return r,
        }
    }
}

/// Written to a file beside it, then renamed over it, so a crash leaves the old file or the new one.
pub fn write_atomic(p: &std::path::Path, text: &str) -> Result<(), String> {
    use std::io::Write;
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = p.with_extension("tmp");
    let done = std::fs::File::create(&tmp)
        .and_then(|mut f| {
            f.write_all(text.as_bytes())?;
            f.sync_all()
        })
        .and_then(|_| rename_retrying(&tmp, p));
    if let Err(e) = done {
        let _ = std::fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    Ok(())
}
