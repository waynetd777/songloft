# The browser prototype, and what the app does instead

Songloft started as a browser prototype (`make dev`), so the song screen could be tried and changed quickly. The front end is the app's own: React and TypeScript, as two-edged-sword's is. The app wraps it in Tauri, with Rust, the tablet app and sync.

The move to the app is finished (2026-12-05). The browser prototype stays, by the user's choice: it's the quickest way to try a UI change, and the screenshot driver runs against it. So each row below is done in the app, while the browser keeps its own way (`inApp()` decides). Anything new that only the browser does goes in this table.

## What the app does instead

| What | Where | Replaced by |
| --- | --- | --- |
| The dev server's fetch proxy | `server/proxy.ts`, the `fetchProxy` plugin in `vite.config.ts` | **Done (2026-12-05):** `src-tauri/src/web.rs`, commands `src/api.ts` calls in the app (same calls, same private-address checks, redirects checked hop by hop). Its search asks Brave first (resolving each result's redirect page) and DuckDuckGo only if that fails, since some networks can't reach DuckDuckGo; the dev server still asks DuckDuckGo only. The routes stay for the browser prototype |
| `fetch("/api/…")` calls | `src/api.ts` | **Done (2026-12-05):** `ask` in `src/api.ts` invokes the command in the app and fetches on the dev server; the function names didn't change |
| The library and the sets in `localStorage` | `src/store.ts` (`load`, `loadSets`, the `useEffect` that saves) | **Done (2026-12-05):** `src/storage.ts`, read by `store.ts` and every other module that kept something in `localStorage`. In the app, one file a key in the data folder's `store/` (`src-tauri/src/store.rs`), read before the first screen (`main.tsx` loads the app once they're read) and written as they change, one at a time; the first run copied `localStorage` in and left it as a spare. The Mac keeps the library and syncs it to tablets; each device keeps its own copy and which set is in use |
| Other `localStorage` keys | `songloft.open`, `songloft.theme`, `songloft.click`, `songloft.countin`, `songloft.size`, `songloft.follow`, `songloft.route`, `songloft.sort` in `src/App.tsx`; `songloft.hint.route` in `src/RouteMap.tsx`; `songloft.sync.*` in `src/syncClient.ts` and `src/syncLocal.ts`; `songloft.listened*` in `src/player.ts` | **Done (2026-12-05):** the same `storage.ts` files |
| Tidying with the Claude CLI | `server/tidy.ts` (`POST /api/tidy`) | **Done (2026-12-05):** `src-tauri/src/tidy.rs`, on the Mac only (it finds `claude` in the usual install folders, since an app opened from the Finder has a bare PATH). On a tablet the tick box is off and disabled |
| Reading OnSong backups on the dev server | `server/onsong.ts` (`POST /api/onsong-backup`: the ZIP read by hand, `OnSong.sqlite3` with `node:sqlite`) | **Done (2026-12-05):** `src-tauri/src/onsong.rs` (`zip`, `rusqlite`), given the file's bytes, which it writes to a temporary file; it reads a real backup exactly as the server did. `src/onsong.ts` stays |
| The room left in `localStorage` | `LIBRARY_ROOM` in `src/onsong.ts`, and the import's "doesn't fit" note; `saveFailed` in `src/store.ts` and its warning in `src/App.tsx` | **Done (2026-12-05):** no limit in the app (`ImportDialog` passes `Infinity` when `inFiles()`); a failed write is reported (`onSaveTrouble`) and the warning says the files couldn't be written |
| Saving files as downloads, and the browser's share sheet | `download` in `src/share.ts` (Save as ChordPro, Back up); `navigator.share` and `navigator.clipboard` in `src/SongScreen.tsx`; the file inputs for Restore and import | **Done (2026-12-05):** `saveFile` in `src/share.ts`: the Mac's save dialog (`save_file` in `lib.rs`, the dialog plugin), the tablet's Downloads (`saveDownload` in `MainActivity.kt`, MediaStore). Opening stays a file input, which is the system's own picker in both apps. The clipboard works in both web views; Share… shows only where the web view can share files |
| Port 5182 (preview) | `vite.config.ts` (`npm run preview`) | Kept with the prototype; the Tauri app's dev URL is 5181, the same dev server (`src-tauri/tauri.conf.json`) |
| Browser full screen while playing or reading (`requestFullscreen`) | `play`, `stop`, `read` and `leave` in `src/SongScreen.tsx` | **Done (2026-12-05) on the Mac:** `fullScreen` in `src/device.ts` uses the window's own (`setFullscreen`); the browser's stays for the prototype. Android's app already fills the screen |
| Keeping the screen on while playing (`navigator.wakeLock`) | the wake-lock effect in `src/SongScreen.tsx` | **Done (2026-12-05):** `keepAwake` in `src/device.ts`: caffeinate on the Mac while playing or full screen (`lib.rs`), `FLAG_KEEP_SCREEN_ON` on Android whenever the app is open. `isIdleTimerDisabled` on an iPhone or iPad (the songloft-native plugin) |
| Opening Listen's searches in a new tab (`window.open`) | `listenTo` in `src/SongScreen.tsx` | **Done (2026-12-05):** `openLink` and `appleMusicSearch` in `src/links.ts`, through the opener plugin: Apple Music opens in Music, YouTube in the default browser |
| The Playwright driver | `tools/drive.mjs`, the `playwright` dev dependency | **Kept:** it drives the browser prototype, which stays for UI work. The apps are checked by building them (`make install-app`, `make android-tablet`) |

## Keep

Everything else in `src/` is the app's: the song model (`song.ts`), chords and transposing (`chords.ts`), parsing (`parse.ts`), the metronome, the route map, the sheet and the import dialog, and the tests in `tests/`.

## Brought over from two-edged-sword, and what's left

- Done (2026-12-05): rustfmt and clippy in `make lint`; the release build's path remapping and lld workaround; `panic = "unwind"`. Since brought: the version bump, and signing with a Developer ID certificate from `signing.local`, notarised on release (`tools/notarize.py`).
- Done (2026-12-05): sync as two-edged-sword does it: Bonjour, SPAKE2 pairing with a six-digit code, AES-GCM, a ledger where the newer change wins and removals spread, and its guards against mass deletion (backups before a sync writes, a cap on removals, an empty side never taken for deletions). Its ledger and pairing moved to the app's files with the library (2026-12-05).
- Done: the help tray built from `docs/guide/` (`src/Help.tsx`). Still to bring: screenshot mode for checking screens.
