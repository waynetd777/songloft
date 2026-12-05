# Songloft

A songbook for lyrics and chord charts: Mac first, tablets synced from it. Product facts are in `PRODUCT.md`; the song screen's design direction is in `.impeccable/surfaces/src-songscreen-tsx.md` (Midnight Line: Graphite dark, Porcelain light).

This is the browser prototype stage. `docs/prototype.md` lists what the Tauri app will replace; keep it current when adding anything prototype-only.

`docs/next.md` says where things stand and what's next; read it first in a new session, and update it when an item is done or the plan changes.

## Commands

- `make dev`: the prototype at http://localhost:5181 (the dev server also runs the fetch proxy in `server/proxy.ts`).
- `make app-dev`: the Mac app on the dev server. `make app`: build `Songloft.app`; `make install-app` puts it in /Applications. `make android-tablet`: build and install on every Android device connected to adb (the tablet, a phone) (`make android-init` made `src-tauri/gen/android` once).
- `make check`: TypeScript and the unit tests (`tests/`, Vitest). `make lint`: rustfmt, clippy, Prettier and ESLint, no warnings allowed. Run both before committing.

## Seeing the app

Use the WebKit driver rather than guessing: with `make dev` running, `node tools/drive.mjs <script.mjs> --out <dir>` opens the prototype in WebKit (the engine Tauri uses on the Mac) on a fresh library of the sample songs, runs the script (`export default async ({ page, shot }) => {}`) and saves screenshots. `W`, `H` and `THEME=light` set the window and theme; 834×1194 is an iPad in portrait. Write scripts and screenshots to the scratchpad, not the repo.

## Docs

When a feature is added or changed, update its page in `docs/guide/` in the same change: short plain sentences and bullets, a `##` section per task, the facts needed to use it. Those pages are also the in-app help (`src/Help.tsx`), so follow the rules in `docs/README.md`. Retake a screenshot in `docs/images/` when the screen it shows has changed.

## Content

Sample and test songs are public-domain hymns. Never commit a downloaded chord sheet or a copyrighted song's words.
