# The browser prototype, and what goes when the app arrives

Songloft starts as a browser prototype (`make dev`), so the song screen can be tried and changed quickly. The front end is the app's own: React and TypeScript, as two-edged-sword's is. The full app wraps it in Tauri, with Rust, the tablet app and sync. This note lists what the prototype has that the app replaces, so it can be taken out in one go.

## Remove or replace

| What | Where | Replaced by |
| --- | --- | --- |
| The dev server's fetch proxy | `server/proxy.ts`, the `fetchProxy` plugin in `vite.config.ts` | **Done (2026-12-05):** `src-tauri/src/web.rs`, commands `src/api.ts` calls in the app (same calls, same private-address checks, redirects checked hop by hop). Its search asks Brave first (resolving each result's redirect page) and DuckDuckGo only if that fails, since some networks can't reach DuckDuckGo; the dev server still asks DuckDuckGo only. The routes stay for the browser prototype until it goes |
| `fetch("/api/…")` calls | `src/api.ts` | **Done (2026-12-05):** `ask` in `src/api.ts` invokes the command in the app and fetches on the dev server; the function names didn't change |
| The library and the sets in `localStorage` | `src/store.ts` (`load`, `loadSets`, the `useEffect` that saves; `songloft.sets.v1`, `songloft.sets.current`, and the old `songloft.set.v1` read once to carry today's set over) | The library and sets kept on the Mac by the Rust side, with backups, synced to tablets (which set is in use may be per device) |
| Other `localStorage` keys | `songloft.open`, `songloft.theme`, `songloft.click`, `songloft.countin`, `songloft.size`, `songloft.follow`, `songloft.route` in `src/App.tsx`; `songloft.hint.route` in `src/RouteMap.tsx` | The app's settings store |
| Tidying with the Claude CLI | `server/tidy.ts` (`POST /api/tidy`) | **Done (2026-12-05):** `src-tauri/src/tidy.rs`, on the Mac only (it finds `claude` in the usual install folders, since an app opened from the Finder has a bare PATH). On a tablet the tick box is off and disabled |
| Reading OnSong backups on the dev server | `server/onsong.ts` (`POST /api/onsong-backup`: the ZIP read by hand, `OnSong.sqlite3` with `node:sqlite`) | **Done (2026-12-05):** `src-tauri/src/onsong.rs` (`zip`, `rusqlite`), given the file's bytes, which it writes to a temporary file; it reads a real backup exactly as the server did. `src/onsong.ts` stays |
| The room left in `localStorage` | `LIBRARY_ROOM` in `src/onsong.ts`, and the import's "doesn't fit" note; `saveFailed` in `src/store.ts` and its warning in `src/App.tsx` | Nothing: the Mac has room for any library. Take the limit and the notes out, but keep a warning for a save that fails (a full disk) |
| Saving files as downloads, and the browser's share sheet | `download` in `src/share.ts` (Save as ChordPro, Back up); `navigator.share` and `navigator.clipboard` in `src/SongScreen.tsx`; the hidden file input for Restore in `src/App.tsx` | The save and open dialogs (the dialog plugin) so the user chooses where; the share sheet on the Mac and iPad; the clipboard plugin. The text written stays `src/share.ts`'s |
| Port 5182 (preview) | `vite.config.ts`, `Makefile` | Nothing: the Tauri app's dev URL is 5181, the same dev server (`src-tauri/tauri.conf.json`) |
| Browser full screen while playing or reading (`requestFullscreen`) | `play`, `stop`, `read` and `leave` in `src/SongScreen.tsx` | **Done (2026-12-05) on the Mac:** `fullScreen` in `src/device.ts` uses the window's own (`setFullscreen`); the browser's stays for the prototype. Android's app already fills the screen |
| Keeping the screen on while playing (`navigator.wakeLock`) | the wake-lock effect in `src/SongScreen.tsx` | **Done (2026-12-05):** `keepAwake` in `src/device.ts`: caffeinate on the Mac while playing or full screen (`lib.rs`), `FLAG_KEEP_SCREEN_ON` on Android whenever the app is open. `isIdleTimerDisabled` if an iPad app comes |
| Opening Listen's searches in a new tab (`window.open`) | `listenTo` in `src/SongScreen.tsx` | **Done (2026-12-05):** `openLink` and `appleMusicSearch` in `src/links.ts`, through the opener plugin: Apple Music opens in Music, YouTube in the default browser |
| The Playwright driver | `tools/drive.mjs`, the `playwright` dev dependency | Screenshot mode in the app, as two-edged-sword has it (`tools/screenshots.py`, scenes) |

## Keep

Everything else in `src/` is the app's: the song model (`song.ts`), chords and transposing (`chords.ts`), parsing (`parse.ts`), the metronome, the route map, the sheet and the import dialog, and the tests in `tests/`.

## Bring over from two-edged-sword when the app shell goes in

- Done (2026-12-05): rustfmt and clippy in `make lint`; the release build's path remapping and lld workaround; `panic = "unwind"`. Still to bring: signing from `signing.local` is read but no identity is set up, and the version bump.
- Done (2026-12-05): sync as two-edged-sword does it: Bonjour, SPAKE2 pairing with a six-digit code, AES-GCM, a ledger where the newer change wins and removals spread, and its guards against mass deletion (backups before a sync writes, a cap on removals, an empty side never taken for deletions). Its ledger and pairing are in `localStorage` (`songloft.sync.*`) like the library: move them with it when the library goes on disk.
- Screenshot mode for checking screens, and the help drawer built from `docs/`.
