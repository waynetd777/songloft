# Songloft docs

How to use Songloft, one short page per part of the app. The same pages are the in-app help (the **?** button).

## Contents

**Using Songloft**

1. [Adding songs](guide/adding-songs.md): find, paste or type a song; bring in an OnSong library; tidy up
2. [Your library](guide/library.md): search, sort, share, back up and restore, sync with a phone or tablet, delete
3. [The song screen](guide/song-screen.md): key, tempo, notes, recordings
4. [Playing](guide/playing.md): play in time, read full screen, phones and tablets
5. [Sets](guide/sets.md): the set in use, planning sets ahead
6. [Editing a song](guide/editing.md): the order, sections, chords and words, undo
7. [Help and shortcuts](guide/help-and-shortcuts.md): the help tray, keyboard shortcuts

**Working on Songloft**

- [Where things stand, and what's next](next.md)
- [The browser prototype, and what the app does instead](prototype.md)

## Writing these docs

- One `##` section per task. Each becomes a fold in the in-app help.
- Short sentences and bullets. No walls of text.
- Keep the contents list between `<!-- toc -->` and `<!-- /toc -->`. The help leaves out that list, screenshots (`![…]`), tables, HTML lines and the "All docs" link. It also drops the page title and anything above the first `##`, and shows a numbered list as plain lines.
- A new page needs adding to `src/Help.tsx` and the list above.
- Screenshots live in `images/`. Take them with `node tools/drive.mjs` (see CLAUDE.md), 1440×900 unless showing a tablet or phone; those need `TOUCH=1` too, or they show the mouse layout.
