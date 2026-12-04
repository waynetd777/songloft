# The browser prototype, and what goes when the app arrives

Songloft starts as a browser prototype (`make dev`), so the song screen can be tried and changed quickly. The front end is the app's own: React and TypeScript, as two-edged-sword's is. The full app wraps it in Tauri, with Rust, the tablet app and sync. This note lists what the prototype has that the app replaces, so it can be taken out in one go.

## Remove or replace

| What | Where | Replaced by |
| --- | --- | --- |
| The dev server's fetch proxy | `server/proxy.ts`, the `fetchProxy` plugin in `vite.config.ts` | Rust commands for fetching a page, LRCLIB, the tempo (SongBPM, then Deezer) and the chord-page search (same calls, same private-address checks). The search reads DuckDuckGo's HTML page, which answers Node's `fetch` with a bot check: use a plain HTTPS client in Rust too |
| `fetch("/api/…")` calls | `src/api.ts` | `invoke()` of those commands; keep the function names so callers don't change |
| The library and the sets in `localStorage` | `src/store.ts` (`load`, `loadSets`, the `useEffect` that saves; `songloft.sets.v1`, `songloft.sets.current`, and the old `songloft.set.v1` read once to carry today's set over) | The library and sets kept on the Mac by the Rust side, with backups, synced to tablets (which set is in use may be per device) |
| Other `localStorage` keys | `songloft.open`, `songloft.theme`, `songloft.click`, `songloft.countin`, `songloft.size`, `songloft.follow` in `src/App.tsx`; `songloft.hint.route` in `src/RouteMap.tsx` | The app's settings store |
| Tidying with the Claude CLI | `server/tidy.ts` (`POST /api/tidy`) | A Rust command that runs `claude -p` the same way (no tools, no MCP, no settings, an empty folder). On the Mac only: tablets get songs already tidied, by sync. Decide whether a missing CLI hides the tick box or explains it |
| Reading OnSong backups on the dev server | `server/onsong.ts` (`POST /api/onsong-backup`: the ZIP read by hand, `OnSong.sqlite3` with `node:sqlite`) | A Rust command doing the same (the `zip` and `rusqlite` crates), given the file's path rather than its bytes. `src/onsong.ts`, which turns what it returns into songs and sets, stays |
| The room left in `localStorage` | `LIBRARY_ROOM` in `src/onsong.ts`, and the import's "doesn't fit" note; `saveFailed` in `src/store.ts` and its warning in `src/App.tsx` | Nothing: the Mac has room for any library. Take the limit and the notes out, but keep a warning for a save that fails (a full disk) |
| Saving files as downloads, and the browser's share sheet | `download` in `src/share.ts` (Save as ChordPro, Back up); `navigator.share` and `navigator.clipboard` in `src/SongScreen.tsx`; the hidden file input for Restore in `src/App.tsx` | The save and open dialogs (the dialog plugin) so the user chooses where; the share sheet on the Mac and iPad; the clipboard plugin. The text written stays `src/share.ts`'s |
| Port 5181 / 5182 | `vite.config.ts`, `Makefile` | The Tauri dev URL (a fixed port, like two-edged-sword's) |
| Browser full screen while playing or reading (`requestFullscreen`) | `play`, `stop`, `read` and `leave` in `src/SongScreen.tsx` | The window's own full screen (`setFullscreen`), so the title bar and Dock go too |
| Keeping the screen on while playing (`navigator.wakeLock`) | the wake-lock effect in `src/SongScreen.tsx` | The platform's own: `isIdleTimerDisabled` on iPad, `FLAG_KEEP_SCREEN_ON` on Android, an IOKit power assertion on the Mac (the webview's wake lock isn't reliable in every Tauri webview) |
| Opening Listen's searches in a new tab (`window.open`) | `listenTo` in `src/SongScreen.tsx` | The opener plugin: Apple Music as `music://` so the Music app opens on the Mac and iPad, YouTube in the default browser |
| The Playwright driver | `tools/drive.mjs`, the `playwright` dev dependency | Screenshot mode in the app, as two-edged-sword has it (`tools/screenshots.py`, scenes) |

## Keep

Everything else in `src/` is the app's: the song model (`song.ts`), chords and transposing (`chords.ts`), parsing (`parse.ts`), the metronome, the route map, the sheet and the import dialog, and the tests in `tests/`.

## Bring over from two-edged-sword when the app shell goes in

- `make lint` in full: rustfmt and clippy with `-D warnings`, for desktop and the tablet app, beside Prettier and ESLint.
- The release build settings: path remapping, the lld workaround for macOS 27's linker, signing from `signing.local`, the version bump.
- Sync as two-edged-sword does it: Bonjour, SPAKE2 pairing with a six-digit code, AES-GCM, a ledger where the newer change wins and removals spread, and its guards against mass deletion (backups before a sync writes, a cap on removals, an empty side never taken for deletions).
- Screenshot mode for checking screens, and the help drawer built from `docs/`.
- `panic = "unwind"` in the release profile, so the tablet app survives WebKit's dropped-request exception.
