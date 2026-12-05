# Where things stand, and what's next

The plan, from the README and `docs/prototype.md`: get the song screen right in the browser prototype, then wrap it in the Tauri app (Mac and tablets, like two-edged-sword), with sync.

## Where it stands (2026-12-05)

- The song screen prototype works end to end: library rail with the set in use, a Sets screen (named, dated sets, coming up and past; copy for next week), search, import (find a song, a link, lyrics only, a file, paste, a whole OnSong backup with its sets, tidied as it comes in (cues into the order, tempos out of notes, chord lines kept as words, short headings, one-line verses; Tidy up the songs does the library, and the library was re-tidied and hand-fixed on 2026-12-05); tidying with the Claude CLI), the route map you drag to rearrange, transposing, tempo and tap tempo, the metronome, playing full screen with the lit chord and line and the next stop named in the strip, an optional two-bar count-in, sets that play through (Next starts the next song; at a song's end the next one waits for Play), editing in place (chords outlined to drag, a line's words and a section's name; chords stay over their syllables), drag grips on set rows, typing a song in from nothing, editing title and artist, chords that last other than a bar, full screen reading, following while playing chord by chord or line by line (gliding at the song's pace), Listen (Apple Music, YouTube), help in a tray with marked matches, undo.
- Two Impeccable polish rounds and a finish review are done and committed. Their decisions are in `.impeccable/surfaces/src-songscreen-tsx.md` ("Decided in build", "Decided in polish").
- `DESIGN.md` (and its sidecar `.impeccable/design.json`) records the design system as shipped: Graphite and Porcelain tokens, Overpass, the route map, the rules (one yellow, one blue button, the line carries the chord). Keep it current when tokens or components change.

- The Tauri app shell is in (2026-12-05): `src-tauri/`, one crate for the Mac app and the Android tablet app, the same front end. `make app` builds `Songloft.app`; `make android-tablet` builds and installs on the tablet connected to adb (a Galaxy Tab A9+). Both run the UI and keep the library in the webview's storage. The dev server's routes (search, a link, lyrics, tempo, OnSong backups, tidying) are Rust commands in `src-tauri/src` (2026-12-05), so they work in a built app; tidying is the Mac's only. The app-shell behaviour two-edged-sword settled is in too: the Mac window keeps its size and place, one copy runs, no white flash, the screen stays on while playing or full screen (caffeinate on the Mac, FLAG_KEEP_SCREEN_ON on Android), and on Android Back closes what's open, the bars' icons follow the theme, and pinch zoom and the system font size are off. The Mac app has no title bar (the traffic lights over the rail), a splash, and full screen is the window's own; phones get their own layout, upright.

- Sync (2026-12-05): two-edged-sword's protocol. The Mac app runs a small server (`src-tauri/src/sync.rs`, port 47616, Bonjour `_songloft._tcp`) only while a tablet is paired or a code is showing, answering only home-network addresses; pairing is SPAKE2 on a six-digit code, then AES-256-GCM with a replay counter (`sync_crypto.rs`, copied from two-edged-sword). The tablet finds the Mac with Android's NsdManager (`discover` in `MainActivity.kt`, answering `window.songloftFound`) and calls it through `sync_client.rs`. Merging is `src/sync.ts`: items `song|id` and `set|id`, a ledger in `localStorage` (`songloft.sync.ledger`), newest wins, removals spread, the mass-removal and vanished guards, and a new tablet's untouched samples dropped by title. The Mac's page answers (`syncHost.ts`, after a daily backup to `backups/` in its data folder); the tablet's is `syncClient.ts`; `syncLocal.ts` binds both to `useLibrary`, whose Undo history a sync clears. The dialogs are `SyncDialog.tsx`, from the library's ⋯ menu. Tests in `tests/sync.test.ts`. Which set is in use isn't synced.

## Next, in order

1. **Finish the move to the Tauri app**, following `docs/prototype.md`: the library on disk instead of `localStorage`, the save/open dialogs.
2. **Sync** is in (2026-12-05), as two-edged-sword does it (above). Still to do: try it end to end between the Mac app and the tablet; a status dot when a tablet's syncs keep failing (two-edged-sword's `syncStatus` levels); iPad discovery (NWBrowser) if an iPad app comes.
3. **Close the song screen's open items** (the brief's "Unresolved" line): anything still unsettled in edit-mode chord dragging is the user's to name.

Set lists were settled on 2026-12-04: named, dated sets; one in use shows in the rail; a song's key stays the song's, not the set's. Still undecided in PRODUCT.md: sharing songs with the rest of the worship team, and which web sources are searched.

## Working notes

- Run the app with `make dev` (port 5181), and look at it with `node tools/drive.mjs <script> --out <dir>` in WebKit, not by guessing. Scripts and screenshots go in the scratchpad.
- Impeccable's finish reviewer can't take screenshots. Capture them for it into `.impeccable/review/`, which git ignores.
- In driver scripts, prefer CSS selectors to `text=`: `text=Add a song` also matches the empty set's hint.
- Overpass draws `·` with no width. `styles.css` takes that one character from the system font, so separators in any text are fine.
- Run `make check` before committing; the pre-commit hook runs `make lint`. The repo commits straight to `main` (no CI, no pull requests).
