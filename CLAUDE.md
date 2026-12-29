# Songloft

A songbook for lyrics and chord charts: a Mac or Windows PC first, tablets and phones synced from it. Product facts are in `PRODUCT.md`; the song screen's design direction is in `.impeccable/surfaces/src-songscreen-tsx.md` (Midnight Line: Graphite dark, Porcelain light).

The app (Tauri: Mac, Windows, Android and iOS) is the product. The product page is `site/` (plain HTML, CSS and JS, published to GitHub Pages by `.github/workflows/pages.yml`; its brief is `.impeccable/surfaces/site-index-html.md`; `site/tutorials/` holds five step-by-step tutorials written from `docs/guide/`, whose pictures in `site/img/tut/` are taken from the prototype with `tools/drive.mjs` at 1120×720, `DPR=2`: update a tutorial when its guide page changes). The browser prototype (`make dev`) stays for quick UI work; `docs/prototype.md` lists what the app does differently from it (storage, saving files, full screen). Keep it current when adding anything browser-only.

`docs/next.md` says where things stand and what's next; read it first in a new session, and update it when an item is done or the plan changes.

## Commands

- `make dev`: the prototype at http://localhost:5181 (the dev server also runs the fetch proxy in `server/proxy.ts`).
- `make app-dev`: the Mac app on the dev server. `make app`: build `Songloft.app`, bumping the version first if the current one has a release (`tools/bump_version.py`); `make release NOTES="…"` publishes one with the signed update package and `latest.json` (`tools/release.py`, `tools/update_files.py`), the app and disk image signed with the Developer ID certificate in `signing.local` and notarised by Apple (`tools/notarize.py`; `signing.local.example` says how), and `windows-release.yml` adds the signed Windows installer (installed copies update themselves from the latest release: `src/Update.tsx`); `make install-app` puts it in /Applications. `make android-tablet`: build and install on every Android device connected to adb (the tablet, a phone) (`make android-init` made `src-tauri/gen/android` once). `make ios-device TEAM=<team id>`: build and install on every iPhone and iPad paired with this Mac (`make ios-init` made `src-tauri/gen/apple` once; `make ios-register` adds a new device to the team's profile). The team id is never committed: give `TEAM=`, or keep it in the keychain item `songloft-apple-team-id`. A free personal team's install lasts 7 days.
- Windows: `npx tauri build` on a Windows PC makes the NSIS installer (`src-tauri/tauri.windows.conf.json`). Write a shortcut as the Mac has it and pass it through `shortcut()` (`src/links.ts`), which reads Ctrl on Windows.
- One front end for every device. What differs by device is asked of `src/platform.ts` and nowhere else: `onDesktop()` (a Mac or a PC, `onMac()` and `onWindows()` one of them), `onHandheld()` (`onAndroid()`, `onIOS()`), `usePhone()` and `useTouch()` for the screen (the same 600px and `pointer: coarse` as `styles.css`), `MACHINE` and `HANDHELD` for the words. `tests/platform.test.ts` fails when another module reads the user agent or writes its own media query. A feature is the same on a computer, a tablet and a phone unless the device can't do it; when a control has no room on a phone it moves (a menu, edit mode), it doesn't go, and the guide says where.
- `make check`: TypeScript and the unit tests (`tests/`, Vitest). `make lint`: rustfmt, clippy, ktlint (the Android Kotlin), Prettier, ESLint, ruff (`tools/`) and SwiftLint, no warnings allowed. The pre-commit hook (`.githooks/pre-commit.local`) runs `make lint`; run `make check` too before committing.

## Releasing the phone and tablet apps

The phone and tablet app's version is the desktop's (`src-tauri/tauri.conf.json`), so build after a desktop release to match it. It ships two ways:

- **iPhone and iPad, through TestFlight.** `make ios-testflight` makes an App Store build and uploads it with an App Store Connect API key: the `.p8` in `~/.appstoreconnect/private_keys/`, its key and issuer ids in the keychain items `asc-key-id` and `asc-issuer-id` (shared with two-edged-sword), and the paid team's id in `songloft-apple-team-id` (or `tes-apple-team-id`, the same team). The build number is the date and time. Xcode's export fails with Homebrew's rsync, so the target puts `/usr/bin` first; it puts back the gen files Tauri rewrites. In App Store Connect › TestFlight, add the build to the external group "Public" and submit it for beta review (about a day); the group's public link (testflight.apple.com/join/u1yUhSrF) is the one on the website and in the README. Later builds of an approved version go out without another full review. `src-tauri/Info.ios.plist` says the app uses no non-exempt encryption, so App Store Connect doesn't ask each time.
- **Android, from the website.** `make android-release` builds the APK and signs it with the release keystore, `~/.tauri/songloft-android-release.jks` (alias `songloft`, password in the keychain item `songloft-android-keystore`), into `src-tauri/target/Songloft.apk`. `make android-publish` uploads it to the GitHub release `android`, made with `--latest=false` so the desktop's download links don't move. Play Protect blocks it unless paused first (the website says how). An update signed with any other key won't install over it, so never lose the keystore. A build from `make android-tablet` is signed with the debug key and has to be uninstalled before the release installs.

**Keys to keep.** Keepr backs up `~/.tauri` (the Android keystore, the updater key, and `apple/`: the Developer ID certificate as a `.p12` and the App Store Connect `.p8`, which Apple won't let you download again). The passwords (keystore, `.p12`, notarytool) are in the password manager. On a new Mac: open the `.p12` into the login keychain, copy the `.p8` back to `~/.appstoreconnect/private_keys/`, and recreate the keychain items above with `security add-generic-password -a "$USER" -s <name> -w <value>`.

## Seeing the app

Use the WebKit driver rather than guessing: with `make dev` running, `node tools/drive.mjs <script.mjs> --out <dir>` opens the prototype in WebKit (the engine Tauri uses on the Mac) on a fresh library of the sample songs, runs the script (`export default async ({ page, shot }) => {}`) and saves screenshots. `W`, `H` and `THEME=light` set the window and theme; 834×1194 is an iPad in portrait. Add `TOUCH=1` for a tablet or phone (`pointer: coarse`: bigger targets, a swipe changes song); at a phone's width (600px or less) some controls move into menus. Write scripts and screenshots to the scratchpad, not the repo.

## Docs

When a feature is added or changed, update its page in `docs/guide/` in the same change: short plain sentences and bullets, a `##` section per task, the facts needed to use it. Those pages are also the in-app help (`src/Help.tsx`), so follow the rules in `docs/README.md`. Retake a screenshot in `docs/images/` when the screen it shows has changed.

## Content

Sample and test songs are public-domain hymns. Never commit a downloaded chord sheet or a copyrighted song's words.

<!-- sift:begin (generated — edits inside this block are overwritten on upgrade; add local notes below the end marker) -->
# sift

This repo uses sift, in `_sift/`. Read `_sift/conventions.md` once per session and follow it — the privacy rule in it is the part that matters.
Before reading unfamiliar code: `python3 _sift/bin/sift.py map <path>` — it gives you sizes and symbol ranges to read instead of whole files.
Before fixing a bug: `python3 _sift/bin/sift.py bug find "<error>"`. After: `sift bug add …`.
After a decision worth remembering: `sift decide "<title>" --context … --decision … --consequences …` (one command, written complete); `sift decisions` reads them back.
There are no subsystem pages here and none are to be written; `_sift/conventions.md` says why.
<!-- sift:end -->
