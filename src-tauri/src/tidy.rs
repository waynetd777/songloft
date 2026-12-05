// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Tidying an imported song with the Claude CLI (`claude -p`), as the dev server did (`server/tidy.ts`).
//! Code has read the sheet and placed the chords; Claude takes out what isn't the song, names the
//! sections, folds repeats and fills in what the page said about key and tempo, and hands back ChordPro.
//! A Mac or a PC only: a tablet has no Claude CLI, and the front end doesn't offer it there.

use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
// read only on the Mac
#[cfg_attr(mobile, allow(dead_code))]
pub struct TidyInput {
    chordpro: String,
    page_text: Option<String>,
    title: Option<String>,
    artist: Option<String>,
    url: Option<String>,
}

#[derive(Serialize)]
#[cfg_attr(mobile, allow(dead_code))]
pub struct Tidied {
    chordpro: String,
    model: String,
    seconds: u64,
}

#[cfg(desktop)]
mod mac {
    use super::*;
    use std::path::PathBuf;
    use std::process::Stdio;
    use std::time::{Duration, Instant};
    use tokio::io::AsyncWriteExt;

    const TIMEOUT: Duration = Duration::from_secs(150);
    const MAX_INPUT: usize = 40_000;

    const SYSTEM: &str = r#"You clean up song chord sheets for a songbook app. You receive a song in ChordPro, read automatically from a web page or pasted text, and maybe the page's text too. Reply with only the cleaned song in ChordPro: no commentary, no code fences.

Output format:
- First {title: …}, {artist: …}, {key: …}. Add {tempo: N} only if the source states a tempo or BPM; {time: 3/4} only if it states a time signature, or the song is clearly in 3/4 or 6/8.
- Each section as {start_of_verse: Verse 1} … {end_of_verse}, {start_of_chorus: Chorus} … {end_of_chorus}, {start_of_bridge: Bridge} … {end_of_bridge}; any other section (Intro, Pre-Chorus, Interlude, Tag, Outro, Instrumental) as {start_of_part: Pre-Chorus} … {end_of_part}.
- Chords inline in square brackets, immediately before the syllable they fall on: "A[G]mazing [G7]grace". A line of chords with no words (an intro, an instrumental) keeps the chords with spaces between: "[G] [C] [G] [D]".
- When a section is played again with the same words, don't write it out again: write {repeat: Chorus} with its exact label. "x2", "repeat chorus", "(Chorus)" and the like become {repeat: …} lines in the right place.

Rules:
- Keep every chord exactly on the syllable it is on in the input. Never move, add, drop or change a chord, except to remove chord diagrams, fingerings and tab notation.
- Keep the words exactly as written, except to fix obvious damage from the web page (broken characters, words run together by the page's layout).
- Remove everything that isn't the song: site names, menus, ads, ratings, comments, "chords by", tab legends, strumming patterns, capo and tuning notes, copyright and CCLI lines, links, and blank or junk sections.
- Name sections Verse 1, Verse 2 …, Chorus, Pre-Chorus, Bridge, Intro, Interlude, Tag, Outro. Keep the source's numbering; number verses that aren't.
- The key is the key the chords are written in, from the chords themselves; a key the page states is only a hint.
- Use the title and artist the page gives (the hints say what was found); fix their capitalisation. Leave artist empty if unknown."#;

    fn clip(s: &str) -> &str {
        match s.char_indices().nth(MAX_INPUT) {
            Some((i, _)) => &s[..i],
            None => s,
        }
    }

    fn prompt(t: &TidyInput) -> String {
        let mut p = String::new();
        if t.title.is_some() || t.artist.is_some() || t.url.is_some() {
            p += &format!(
                "Hints: title \"{}\", artist \"{}\", from {}\n\n",
                t.title.as_deref().unwrap_or(""),
                t.artist.as_deref().unwrap_or(""),
                t.url.as_deref().unwrap_or("pasted text")
            );
        }
        p += &format!("Song as read:\n{}\n", clip(&t.chordpro));
        if let Some(page) = t.page_text.as_deref().filter(|s| !s.is_empty()) {
            p += &format!(
                "\nThe page's text, for anything the reading missed:\n{}\n",
                clip(page)
            );
        }
        p
    }

    /// An app opened from the Finder gets a bare PATH, so the places the CLI is installed are added
    /// (on Windows, its installer's folder under the user's own).
    fn search_path() -> std::ffi::OsString {
        let home = PathBuf::from(
            std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
                .unwrap_or_default(),
        );
        let mut dirs = vec![
            home.join(".local").join("bin"),
            home.join(".claude").join("local"),
        ];
        if !cfg!(windows) {
            dirs.push("/opt/homebrew/bin".into());
            dirs.push("/usr/local/bin".into());
        }
        dirs.extend(std::env::split_paths(
            &std::env::var_os("PATH").unwrap_or_default(),
        ));
        std::env::join_paths(dirs).unwrap_or_default()
    }

    fn claude(path: &std::ffi::OsStr) -> Option<PathBuf> {
        if let Ok(c) = std::env::var("SONGLOFT_CLAUDE") {
            return Some(c.into());
        }
        let name = if cfg!(windows) {
            "claude.exe"
        } else {
            "claude"
        };
        std::env::split_paths(path)
            .map(|d| d.join(name))
            .find(|p| p.is_file())
    }

    pub async fn tidy(input: TidyInput) -> Result<Tidied, String> {
        let started = Instant::now();
        let model = std::env::var("SONGLOFT_TIDY_MODEL").unwrap_or_else(|_| "sonnet".into());
        let path = search_path();
        let bin = claude(&path).ok_or("The Claude CLI isn't installed (no `claude` found).")?;
        // An empty folder, and no settings, MCP servers or tools: the CLI does one answer and nothing else.
        let cwd = tempfile::tempdir().map_err(|e| e.to_string())?;
        let mut command = tokio::process::Command::new(bin);
        // No console window flashing up behind the app (CREATE_NO_WINDOW).
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let mut child = command
            .args([
                "-p",
                "--model",
                &model,
                "--output-format",
                "json",
                "--tools",
                "",
                "--strict-mcp-config",
            ])
            .args([
                "--setting-sources",
                "",
                "--no-session-persistence",
                "--system-prompt",
                SYSTEM,
            ])
            .current_dir(cwd.path())
            .env("PATH", &path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut stdin = child.stdin.take().ok_or("No stdin")?;
        let text = prompt(&input);
        // The time allowed covers writing the song too: a claude that never reads it would hang there.
        let out = tokio::time::timeout(TIMEOUT, async {
            stdin.write_all(text.as_bytes()).await?;
            drop(stdin);
            child.wait_with_output().await
        })
        .await
        .map_err(|_| "Claude took too long to tidy the song.")?
        .map_err(|e| e.to_string())?;
        let fail = |m: String| {
            let m = format!("Claude couldn't tidy the song: {m}");
            m.chars().take(400).collect::<String>()
        };
        let res: serde_json::Value = serde_json::from_slice(&out.stdout).map_err(|e| {
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            fail(if stderr.is_empty() {
                e.to_string()
            } else {
                stderr
            })
        })?;
        let result = res["result"].as_str().unwrap_or("");
        if !out.status.success() || res["is_error"].as_bool() == Some(true) || result.is_empty() {
            return Err(fail(if result.is_empty() {
                format!("claude exited with {}", out.status)
            } else {
                result.into()
            }));
        }
        static FENCE_OPEN: std::sync::LazyLock<regex::Regex> =
            std::sync::LazyLock::new(|| regex::Regex::new(r"(?i)^\s*```[a-z]*\n").unwrap());
        static FENCE_CLOSE: std::sync::LazyLock<regex::Regex> =
            std::sync::LazyLock::new(|| regex::Regex::new(r"\n```\s*$").unwrap());
        let chordpro = FENCE_CLOSE
            .replace(&FENCE_OPEN.replace(result, ""), "")
            .trim()
            .to_string();
        Ok(Tidied {
            chordpro,
            model,
            seconds: started.elapsed().as_secs(),
        })
    }
}

/// The song tidied by Claude.
#[tauri::command]
pub async fn tidy_song(input: TidyInput) -> Result<Tidied, String> {
    #[cfg(desktop)]
    return mac::tidy(input).await;
    #[cfg(not(desktop))]
    {
        let _ = input;
        Err("Tidying with Claude needs a Mac or a PC.".into())
    }
}
