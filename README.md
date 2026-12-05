# Songloft

**Chords, words and time, kept together.**

A songbook for lyrics and chord charts, made for playing live. Mac first, with Android tablets and phones running the same app.

![Songloft's song screen](docs/images/song-screen.png)

## Contents

- [What it does](#what-it-does)
- [Getting started](#getting-started)
- [Commands](#commands)
- [Project layout](#project-layout)
- [Docs](#docs)

## What it does

- **Add songs** from chord sites, links, files, pasted text or by typing, or a whole OnSong library. Claude can tidy them up. → [Adding songs](docs/guide/adding-songs.md)
- **Scroll in time** full screen, with the chord or line lit (or just the words gliding), a click and a count-in. → [Playing](docs/guide/playing.md)
- **Change the key and tempo**, add a note, and listen to a recording. → [The song screen](docs/guide/song-screen.md)
- **Rearrange a song** by dragging sections along the route map, and edit chords and words in place. → [Editing a song](docs/guide/editing.md)
- **Plan sets** for services and rehearsals, and play straight through them. → [Sets](docs/guide/sets.md)
- **Share and back up** songs as text, ChordPro or a `.songloft` backup. → [Your library](docs/guide/library.md)
- **Sync** the library between the Mac and your tablets over Wi-Fi. → [Your library](docs/guide/library.md#sync-with-a-tablet)

## Getting started

```sh
npm install
make dev      # the browser prototype at http://localhost:5181
```

The Mac app and Android builds need Rust and the Tauri prerequisites; Android also needs the SDK and `adb`.

## Commands

| Command | What it does |
| --- | --- |
| `make dev` | Browser prototype, with the dev server's fetch proxy |
| `make app-dev` | Mac app on the dev server |
| `make app` | Build `Songloft.app` |
| `make install-app` | Build and replace `/Applications/Songloft.app` |
| `make android-tablet` | Build and install on every Android device on `adb` (`DEVICE=<serial>` for one) |
| `make check` | TypeScript and the unit tests |
| `make lint` | rustfmt, clippy, ktlint, Prettier and ESLint, no warnings; runs on every commit |

## Project layout

| Path | What's there |
| --- | --- |
| `src/` | The React front end, shared by every platform |
| `src-tauri/` | The Tauri app (Mac and Android) and its Rust commands |
| `server/` | The dev server's fetch proxy for the browser prototype |
| `tests/` | Vitest unit tests |
| `tools/drive.mjs` | Drives the browser prototype in WebKit and takes screenshots |
| `docs/` | User guide (also the in-app help) and project notes |
| `PRODUCT.md`, `DESIGN.md` | Product facts and the design system |

## Docs

Start at the [docs index](docs/README.md).
