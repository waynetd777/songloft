# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The desktop app is a Tauri webview app for macOS and Windows. The tablet app is the same Tauri app on Android tablets and phones, iPads and iPhones, sharing its front end with the desktop, as [two-edged-sword](https://github.com/waynetd777/two-edged-sword) does. Both render web UI, so web is the design language on every device.

## Stack

Tauri 2, React, TypeScript and Vite, the same tooling and layout as two-edged-sword (one front end in `src/` and one crate in `src-tauri/` for the Mac, Windows, Android and iOS).

## Users

- A musician playing at home: practising and playing along on guitar or keys, reading chords and lyrics from the Mac or a tablet.
- A church worship team: leading or playing in the band, reading songs from a tablet on a music stand during rehearsal and services.

## Product Purpose

A songbook for lyrics and chord charts. Songs are found on the web, pasted in, or imported, then kept in one library on the computer (a Mac or a Windows PC) that syncs to the user's tablets. Songs can be rearranged, re-keyed and played in time. Success: the right song in the right key, with the beat visible, on the stand when it's needed.

## Positioning

Chords, words and time, kept together: a song carries its chords placed on the lyrics, its arrangement, its key and its tempo, and every one of them can be changed directly, by dragging, rather than by editing text.

## Operating Context

- Building the library on the Mac: search the web for a song, paste a chord sheet, or import a file; tidy it up; set its key and tempo.
- Playing: the tablet on a stand or the Mac on a desk, often hands busy with an instrument. Text must read at a distance; page turns and controls must be quick.
- Sync: the computer (a Mac or a Windows PC) is the primary device. Tablets pair with it and keep the same library, like two-edged-sword's sync (local network, Bonjour, pairing code).

## Capabilities and Constraints

- Sources: search the web for a song (lyrics, chords and tempo), paste or type a chord sheet, import files (ChordPro, OnSong, text; PDF not yet). Capture from a photo or scan comes later, not in the first version.
- Editing: drag a chord along the lyrics to move it; drag sections (verse, chorus, bridge and so on) to reorder the arrangement.
- Key: choose any key and every chord transposes; one action returns to the song's original key.
- Tempo: the song's tempo is downloaded where available and editable; a simple metronome shows the beat, with an optional click.
- Must work on the Mac and on tablets in portrait and landscape.
- Set lists: many sets, each with a date and an optional name; one is in use and shows in the song list. A song plays in its own key in every set (no per-set keys).
- Undecided: sharing songs with the rest of the worship team, and which web sources are searched.

## Brand Commitments

- Name: Songloft. Tagline: "chords, words and time, kept together".
- Plain, short, practical wording in the UI and docs.

## Evidence on Hand

No users or testimonials exist yet. Don't invent any. Sample songs in designs should be public-domain hymns.

## Product Principles

- The song is the screen: chords and words come first, everything else steps back while playing.
- Direct manipulation: chords, sections, key and tempo are changed by touching them, not through forms.
- Always a way back: transposing and rearranging can be undone, and the original key is one action away.
- Readable from the stand: sizes, contrast and controls work at arm's length, on a dim stage.
- The Mac is home: the library lives on the Mac; tablets are faithful copies.
