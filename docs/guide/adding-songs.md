# Adding songs

Get songs into your library: one at a time, or a whole OnSong library at once.

<!-- toc -->

- [Add a song](#add-a-song)
- [Check it before adding](#check-it-before-adding)
- [Tidy with Claude](#tidy-with-claude)
- [Bring in an OnSong library](#bring-in-an-onsong-library)
- [Tidy up the songs](#tidy-up-the-songs)

<!-- /toc -->

## Add a song

![The Add a song dialog](../images/add-a-song.png)

Press **Add a song** at the bottom of the song list, then pick a tab:

- **Find a song:** type the title (and artist, if you know it) and press **Search**. Pick a chord page; Ultimate Guitar and other chord sites come first. **Back to results** tries another.
- **From a link:** paste the address of a chord page or a ChordPro file, then press **Fetch**.
- **Lyrics only:** type the title, press **Search** and pick a result. There are no chords; add them on the song screen.
- **File:** choose or drop a ChordPro, OnSong or plain-text chord sheet. PDFs can't be read yet: copy the text and use **Paste**.
- **Paste:** paste a chord sheet (chords on the line above the words) or ChordPro, then press **Read it**.
- **Type it in:** give the title (and artist) and press **Start the song**. It opens empty in edit mode, ready for **Add a line**.

## Check it before adding

![Checking a song before adding it](../images/add-check.png)

- Check the title, artist, key and tempo. **Show the sheet** shows the whole song.
- The tempo is looked up on SongBPM (or Deezer) when the source has none. If you add the song first, it's set when found.
- Slow songs are often counted at double time. If it feels twice as fast as the recording, press **Halve**.

## Tidy with Claude

With **Tidy with Claude** ticked, Claude cleans up what was read:

- It takes out what isn't the song: site names, ads, tab notes, copyright lines.
- It names the sections and folds repeats.
- The chords stay where the page had them. If Claude's version has noticeably fewer, a note says so.

It takes up to half a minute and needs Claude Code on this Mac or PC. **Add without tidying** skips the wait. Untick **Tidy with Claude** before reading a song to keep it exactly as read. On a tablet it's off: tidying needs a computer.

## Bring in an OnSong library

1. In OnSong, make a backup (Utilities, then Backup) and copy the `.backup` file to this device.
2. Press **Add a song**, choose **File**, and choose or drop the backup.
3. Check the count of songs and sets. **Show the songs** lists them.

What comes in:

- Songs with their sections, chords, key and OnSong's Flow (play order). Tempos too; missing ones are looked up straight after.
- OnSong's sticky notes become the song's note, each once.
- Each song keeps the date it went into OnSong, so **Newest first** sorts the library in the order it grew.
- Sets with their names, dates and songs. Untick **Bring in the sets too** for just the songs. A set with no date is dated today.
- Songs are tidied as they come in (see Tidy up the songs).

What's left out:

- A song you already have (same title and artist). Sets use yours, and your copy isn't changed: its words, chords, notes and tempo stay as you left them. The only thing it takes is the date OnSong first had it, if that's earlier.
- A set that's already there, songs OnSong deleted, and songs with no words or chords.

Press **Undo** (or ⌘Z) straight after to take the whole lot out again.

## Tidy up the songs

This is Songloft's own tidying; it doesn't need Claude. On a Mac or PC, when some songs could be tidied, a link under **Library** says how many ("Tidy 5 songs"); press it. On every device it's in the **Library** menu as **Tidy up the songs**. **Undo** (or ⌘Z) straight after puts them back.

- A cue like "(Chorus)" or "(x2)" at the end of a section goes into the order, and the cue line comes out.
- A heading left in the words, like "Verse 1 (2x):", becomes the section's name.
- Two same-named sections always played together become one.
- A line of chords kept as words becomes chords over the line under it. Bar lines, brackets and chords written together ("Dm7Am", "Gsus-G") are read too.
- A short heading ("V2", "PC:") is written out ("Verse 2", "Pre-chorus"). Verses are numbered in the order they're played.
- A run of one-line verses becomes verses of four lines.
- Copyright lines, the source site, "END", a leftover "Key G" and "chords by" lines come out. A capo line and a Bible reference move to the note.
- "AM" becomes "Am" when the sheet has no minor chords written with a small m.
- In the note, a tempo ("90 bpm") sets the song's tempo and comes out. Only the last "Transpose" line stays, repeated lines are kept once, and an empty note goes.
- Cues for one line, like "(x2)" after a single line, stay.

[← All docs](../README.md)
