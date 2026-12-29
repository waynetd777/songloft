# Songloft

**Chords, words and time, kept together.**

A songbook for lyrics and chord charts, made for playing live. Free for Mac and Windows, with iPhone, iPad and Android tablets and phones running the same app and syncing with it.

**[songloft: the website](https://songloft.davies.co.za/)** · **[Download for Mac](https://github.com/waynetd777/songloft/releases/latest/download/Songloft.dmg)** · **[Download for Windows](https://github.com/waynetd777/songloft/releases/latest/download/Songloft_x64-setup.exe)** · **[iPhone and iPad](https://testflight.apple.com/join/u1yUhSrF)** · **[Android](https://github.com/waynetd777/songloft/releases/download/android/Songloft.apk)**

![Songloft's song screen](docs/images/song-screen.png)

## Contents

- [What it does](#what-it-does)
- [Install](#install)
- [Getting started](#getting-started)
- [Commands](#commands)
- [Project layout](#project-layout)
- [Docs](#docs)
- [Licence](#licence)

## What it does

- **On your tablet and phone, too**: iPad, iPhone and Android, made for the music stand, with the same songs, keys, tempos and order as the computer. → [Install](#install)
- **Add songs** from chord sites, links, files, pasted text or by typing, or a whole OnSong library. Claude can tidy them up. → [Adding songs](docs/guide/adding-songs.md)
- **Scroll in time** full screen, with the chord or line lit (or just the words gliding), a click and a count-in. → [Playing](docs/guide/playing.md)
- **Change the key and tempo**, add a note, and listen to a recording. → [The song screen](docs/guide/song-screen.md)
- **Rearrange a song** by dragging sections along the route map, and edit chords and words in place. → [Editing a song](docs/guide/editing.md)
- **Plan sets** for services and rehearsals, and play straight through them. → [Sets](docs/guide/sets.md)
- **Share and back up** songs as text, ChordPro or a `.songloft` backup. → [Your library](docs/guide/library.md)
- **Sync** the library between your Mac or PC and your tablets and phones over Wi-Fi, with no account or server. → [Your library](docs/guide/library.md#sync-with-a-phone-or-tablet)

## Install

- **Mac** (Apple silicon, macOS 13 or later): open [Songloft.dmg](https://github.com/waynetd777/songloft/releases/latest/download/Songloft.dmg) and drag the app to Applications. It's signed and notarised by Apple, so it opens like any other Mac app.
- **Windows** (10 or 11, 64-bit): run [Songloft_x64-setup.exe](https://github.com/waynetd777/songloft/releases/latest/download/Songloft_x64-setup.exe). The installer isn't code-signed: if Windows says it protected your PC, click **More info**, then **Run anyway**. To sync tablets, allow Songloft on private networks when Windows asks.
- **iPhone and iPad** (iOS and iPadOS 16 or later): install Apple's free [TestFlight](https://apps.apple.com/app/testflight/id899247664) app, then open [the Songloft TestFlight link](https://testflight.apple.com/join/u1yUhSrF) on your iPhone or iPad and tap **Accept** and **Install**. TestFlight keeps it up to date.
- **Android** (9 or later): Google Play Protect blocks apps that aren't from the Play Store, so first pause it: in the Play Store, tap your profile picture › the settings cog › **Play Protect** › **Pause**. Then, on your phone or tablet, download [Songloft.apk](https://github.com/waynetd777/songloft/releases/download/android/Songloft.apk) and open it. Android asks once to allow installing apps from your browser; allow it, then tap **Install**. Turn Play Protect back on afterwards. For a new version, do the same again: it installs over the old one.

To build any of them yourself, see [Getting started](#getting-started).

## Getting started

```sh
npm install
make dev      # the browser prototype at http://localhost:5181
```

The Mac and Windows apps and the Android and iOS builds need Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/); Android also needs the SDK and `adb`, iOS needs Xcode and an Apple team (a free personal one works). On Windows, `npx tauri build` makes the installer.

## Commands

| Command | What it does |
| --- | --- |
| `make dev` | Browser prototype, with the dev server's fetch proxy |
| `make app-dev` | Mac app on the dev server |
| `make app` | Bump the version (once the current one is released) and build `Songloft.app` |
| `make install-app` | Build and replace `/Applications/Songloft.app` |
| `make android-tablet` | Build and install on every Android device on `adb` (`DEVICE=<serial>` for one) |
| `make ios-device TEAM=<team id>` | Build and install on every iPhone and iPad paired with this Mac (`DEVICE=<udid>` for one) |
| `make ios-register TEAM=<team id>` | Add a new iPhone or iPad to the team's profile, once each |
| `make release NOTES="…"` | Build, tag and publish a release; the Windows installer is added by a workflow |
| `make ios-testflight` | An App Store build for iPhone and iPad, uploaded to TestFlight |
| `make android-release` | The website's APK, `src-tauri/target/Songloft.apk`, signed with the release key |
| `make android-publish` | Put that APK on the GitHub release `android`, which the website links to |
| `make check` | TypeScript and the unit tests |
| `make lint` | rustfmt, clippy, ktlint, Prettier, ESLint, ruff and SwiftLint, no warnings; runs on every commit |

## Project layout

| Path | What's there |
| --- | --- |
| `src/` | The React front end, shared by every platform |
| `src-tauri/` | The Tauri app (Mac, Windows, Android and iOS) and its Rust commands |
| `plugins/songloft-native/` | What iOS needs natively (Swift): finding the computer for sync, the screen kept on |
| `server/` | The dev server's fetch proxy for the browser prototype |
| `tests/` | Vitest unit tests |
| `tools/drive.mjs` | Drives the browser prototype in WebKit and takes screenshots |
| `site/` | The product page, published to GitHub Pages |
| `docs/` | User guide (also the in-app help) and project notes |
| `PRODUCT.md`, `DESIGN.md` | Product facts and the design system |

## Docs

Start at the [docs index](docs/README.md).

## Licence

Songloft is free software under the [GNU General Public License, version 3 or later](LICENSE). The sample songs are public-domain hymns.
