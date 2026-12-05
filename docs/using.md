# Using Songloft

## Add a song

Press **Add a song** at the bottom of the song list.

- **Find a song:** type the title (and the artist, if you know it) and press **Search**. Pick one of the chord pages found; Ultimate Guitar and other chord sites come first. To try another, press **Back to results**.
- **From a link:** paste the address of a page with the song's chords, such as Ultimate Guitar or another chord site, or a ChordPro file, then press **Fetch**.
- **Lyrics only:** type the title and press **Search**, then pick a result. These lyrics have no chords; add them on the song screen.
- **File:** choose a ChordPro, OnSong or plain-text chord sheet, or drop one on the box. PDFs can't be read yet: copy the song's text and use **Paste**. A whole OnSong backup can come in here too: see Bring in an OnSong library.
- **Paste:** paste a chord sheet (chords on the line above the words) or ChordPro, then press **Read it**.
- **Type it in:** give the title (and the artist, if you like) and press **Start the song**. It opens empty in edit mode with Verse 1, ready for **Add a line**. The tempo is looked up as for other songs.

With **Tidy with Claude** ticked, Claude then cleans up what was read: it takes out what isn't the song (site names, ads, tab notes, copyright lines), names the sections and folds repeats. This takes up to half a minute and needs Claude Code installed on this Mac. To skip the wait, press **Add without tidying**. The chords stay where the page had them; if Claude's version has fewer, a note says so. Untick it to keep the song exactly as read. On a tablet it's off and can't be ticked: tidying needs the Mac.

Before adding, check the title, artist, key and tempo. **Show the sheet** shows the whole song. The tempo is looked up on SongBPM (or Deezer) when the source has none; if you add the song before it's found, it's set on the song when it is. These often count slow songs at double time: if it feels twice as fast as the recording, press **Halve**.

## Bring in an OnSong library

In OnSong, make a backup (Utilities, then Backup), and copy the `.backup` file to this Mac. Then press **Add a song**, choose **File**, and choose the backup or drop it on the box.

- Before anything is added, you see how many songs and sets are in it. **Show the songs** lists them.
- Songs come in with their sections, chords, key, and the order OnSong plays them in (its Flow). OnSong's sticky notes become the song's note (see Add a note): those on the song, and those put on it in a set, each once. Songs with a tempo in OnSong keep it; for the rest, the tempos are looked up straight after (see Set the tempo).
- A song already in your library, with the same title and artist, is left out, and the sets use the one you have. Its OnSong notes are added to its note, so bringing a backup in again brings in notes it didn't have. A set that's already there isn't brought in twice. A song that's in the backup twice comes in once.
- Sets come in with their names, dates and songs, in order. Untick **Bring in the sets too** to bring in just the songs. A set with no date is dated today.
- Songs are tidied as they come in (see Tidy up the songs).
- Songs OnSong deleted, and songs with no words or chords, are left out.
- Press **Undo** (or ⌘Z) straight after to take the whole lot out again.
- This prototype keeps your library in the browser, which holds about a thousand songs. If a backup has more than fits, the songs in sets come first, and a note says how many were left out.

## Find a song in your library

Type in **Search your songs** at the top of the list. Press × or Esc to clear it. This works in every search box.

On a tablet, swipe across the words to change song: left for the next one, right for the one before. In a set it goes through the set; otherwise through the library as it's listed. It doesn't while the song is playing or in edit mode.

## Get help

Rest the pointer on a control to see what it does, and its shortcut if it has one. Press the **?** button at the top right (or the ? key) to open this help beside the song; press it again, or Esc, to close it. Click a heading to open its section, or type in **Search the help** to find every section that mentions a word. Each match is marked; press Enter for the next one and Shift-Enter for the one before.

The button to its left switches between the dark and light themes.

## Undo a change

Press ⌘Z to undo the last change, and ⇧⌘Z to redo it. When a section, a chord or a song is taken out, a message at the bottom offers **Undo** too.

## Change the key

Choose a key from **Key**, or press [ and ] to go down or up a semitone. Every chord moves to the new key. **Back to** returns to the song's original key; it shows once the key has changed.

## Set the tempo

Type the beats per minute in **Tempo**, or use − and + to nudge it. **Tap** along with a recording to set it from your taps. **Time** is the beats in a bar.

Play needs a tempo. When songs in your library have none, **Find tempos** shows beside **Library** in the song list: it looks each one up (on SongBPM, or Deezer), a few at a time, with how far it's got and **Stop**. The tempos found are set together, and **Undo** takes them all back. Songs it can't find, such as your own, keep none: set those by hand. Some may be counted double: check them against a recording.

## Play in time

Press **Play** (or the space bar) to play from the section you've chosen. The screen goes full screen, and everything but the key, the beat and **Stop** is put away. The words stay the size you chose with A− and A+.

- **Count-in**, when it's on, counts two bars in before the song starts: each bar's beats are numbered in the dots as they go by. Turn it off to start on the song's first beat.
- **Sound**, **Count-in**, **Chords** or **Lines**, and the size of the words (A− and A+) stay as you set them from song to song.
- **Chords** and **Lines** set how the sheet follows you. With **Chords**, the chord being played is lit, the line is on a soft band, and the sheet moves up a line at a time. With **Lines**, only the line is lit, and the sheet glides up smoothly in time with the beat, so the next line is always coming into view.
- The strip at the top shows where you are, which bar of the section, and the next stop (or Last, on the last one).
- Each chord lasts a bar unless you've given it another length (see Edit the chords and words), and a line of words with no chords lasts two bars.
- **Sound**, when it's on, adds a click on every beat.
- The screen stays on while the song plays.
- Press **Stop**, the space bar or Esc to stop. Playing stops by itself at the end of the song.

## Sets

A set is the songs for a service or a rehearsal, in the order they're played. Each set has a date, and a name if you want one; without a name it's called by its date, like Sunday 6 December.

One set is in use. It shows at the top of the song list, as a line: the songs done, the one you're on, and the next.

- To add the song you're looking at, press the **More** button (the three dots) and choose **Add to** the set. With no set in use, this starts one for today.
- Drag a song up or down the set to move it (the dots at the right of each row are the handle), or press Alt with the up or down arrow.
- While playing, **Next** opens the next song in the set and starts it straight away.
- When a song in the set ends, the next one opens full screen and waits. Press **Play** or the space bar when you're ready, or **×** (or Esc) to stop. After the last song, playing stops.

## Plan sets ahead

Press **All sets** at the top of the song list to see every set: those coming up, soonest first, and past ones.

- **New set** starts one for today, or for a week today if today has one.
- Choose a set to change its name, its date and its songs. Add songs from your library on the right; drag them to put them in order; press × to take one out (it stays in the library).
- **Use this set** puts it in the song list, ready to play. **Open the first song** then starts it.
- **Copy for next week** makes the same set a week later, so next Sunday's starts from this Sunday's.
- **Delete** removes the set at once; press **Undo** or ⌘Z to bring it back. The songs stay in the library.

## Change the order

The line across the top is the song's order. Each stop on it is one time a section is played, with a short name: V1 for Verse 1, Ch for Chorus, R for Refrain, Br for Bridge. Tap a stop to go to that section. The order changes only in edit mode: press **Edit** first (**Add a section** turns it on for you).

- **Route** in the toolbar hides the line, for more room for the words, and shows it again. It stays hidden for every song until you turn it back on, editing or not: show it to move sections around.
- Drag a stop left or right to move it.
- Drag a stop down into the box that appears below the line to take it out.
- **Add a section** plays a section again, at the end. On a tablet it's in the **More** menu (⋯).
- Right-click a stop (or press and hold on a tablet) to add a section after it, move it, or take it out.
- A line under the map says how it works, until you've dragged a stop once.

## Copy or delete a section

- To start a new, empty section, press **Add a section** (or right-click a stop) and choose **New section…**, then type its name, like Bridge 2, and press Enter. It's added to the order, coloured by its name, and edit mode opens so you can **Add a line**.

- Right-click a stop (or press and hold on a tablet), or press **Edit** and the ⋯ beside a section's name.
- **Copy as a new section** makes a copy with the next free name (Verse 3 becomes Verse 4), played straight after. Change its words with **Edit**.
- **Delete** removes the section's words and chords, and every time it's played. Press **Undo** or ⌘Z to bring it back.
- Taking one stop out (above) only stops playing it there; the section is kept.
- Click a stop to go to it. The up and down arrow keys move between sections. With a stop selected, the left and right arrows move it, and Delete takes it out.

## Edit the chords and words

- Press **Edit**, then drag a chord to another letter, on the same line or any other. In edit mode each chord is outlined, to show it can be picked up. Outside edit mode chords can't be moved or changed, so a stray finger can't shift one.
- In edit mode, click a chord to change it or take it out. **Lasts** sets how long it plays: a bar unless you choose otherwise, or a number of beats, or two bars; picking one changes the chord straight away. In edit mode a chord that isn't a bar long shows its beats beside it.
- Press **Edit**, then click a letter to add a chord there. Press **Edit** again when you've finished.
- With the keyboard: press **Edit**, Tab to a chord, then the left and right arrows move it, Enter changes it and Delete takes it out.
- To change a line's words, press **Edit**, then the pencil at the end of the line. The chords stay over their syllables. Enter keeps the words and goes on to the next line; Esc leaves the line as it was. Clear a line with no chords to take it out.
- **Add a line** at the end of a section adds words after its last line; Enter after the last line adds another.
- In edit mode the song's title and artist, at the top, can be changed in place too.
- In edit mode a section's name can be changed in place. Naming it Verse, Chorus, Bridge and the like sets its colour.

## Read full screen

Press **Full screen** beside **Play** (or `F`) to see just the words and chords, filling the screen, as when playing but without the beat. The arrows go from section to section. Press **Play** (or `Space`) to play from there; stopping comes back to reading. Press **×** at the top right, `F` or `Esc` to go back.

On a phone, the header keeps the key, the tempo, **Play** and full screen (the square button); set the time and tap a tempo on the Mac or a tablet. The toolbar keeps to one row: show the route, change the words' size and listen from **⋯**. Scroll down the words and the key, tempo and toolbar tuck away; scroll up a little to bring them back. A phone stays upright; a tablet turns.

The screen stays on while a song plays, waits to start or is full screen, so a tablet on a stand doesn't dim. On an Android tablet, **Back** leaves full screen and closes the song list, a menu or a box, as `Esc` does.

## Add a note

A note is for playing the song: who starts, a capo, a cue, the way you do the ending. It shows above the words, and stays there while playing.

- Press the **More** button (the three dots) and choose **Add a note**, or press **Edit** and then **Add a note** at the top of the song. Enter starts a new line; ⌘Enter, or clicking away, keeps it. Esc leaves it as it was.
- To change it, choose **Change the note** from **More**, or press **Edit** and the pencil beside it. Clear it to take it out.

## Listen to a recording

Press **Listen** in the toolbar (the headphones), then **Apple Music** or **YouTube**. It searches there for the song's title and artist, in its own app if you have it; pick the recording you want to hear. On an Android tablet Apple Music goes straight to its best match for the title.

## Share a song

Press the **More** button (the three dots) on the song. Under **Share the song**:

- **Copy as text** copies the song with the chords over the words, ready to paste into a message or an email.
- **Save as ChordPro file** saves it as a `.cho` file, in your Downloads, that OnSong and most other chord apps open.
- **Share…**, where your browser can, opens the device's share sheet with that file, for Messages, Mail or AirDrop.

It's shared in the key you play it in, with every section written out in the order it's played, and the song's note at the top.

## Back up and restore your library

Press the three dots beside **Add a song**.

- **Back up the library** saves every song, set and note to one `.songloft` file, in your Downloads, named with today's date. Keep it somewhere safe, like iCloud Drive.
- **Restore from a backup…** reads a `.songloft` file and, once you've said yes, replaces your library and sets with what's in it. Press **Undo** (or ⌘Z) straight after to have yours back.

## Tidy up the songs

Press the three dots beside **Add a song**, then **Tidy up the songs**. Songs from an OnSong backup are tidied this way as they come in. Press **Undo** (or ⌘Z) straight after to put them back as they were.

- A cue in the words, like "(Chorus)", "(Repeat chorus 1)" or "(x2)" at the end of a section, goes into the order: the section is played again there, and the cue line comes out. A section that's only a cue becomes the section it names.
- A heading left in the words, like "Ending Part:" or "Verse 1 (2x):", becomes the section's name.
- Two sections with the same name that are always played one after the other become one.
- A line of chords kept as words becomes chords.
- Copyright lines, the site a song came from, and "END" come out. A capo line moves to the note.
- In the note, a tempo ("Tempo 120", "90 bpm") sets the song's tempo and comes out; if there are two, the last counts. Only the last "Transpose" line stays, a line written twice is kept once, and OnSong's "Turn on scroll!" comes out. A note left empty goes.
- Cues for one line, like "(x2)" after a single line, stay as they are.

## Delete a song

Press the **More** button (the three dots) and choose **Delete song**. It goes at once; press **Undo** on the notice, or ⌘Z, to bring it back.

## Keyboard shortcuts

- `Space`: play or stop, even just after clicking a button. A button reached with Tab takes Space for itself.
- `F`: full screen to read, without playing; again to leave.
- `[` and `]`: the key down or up a semitone.
- `⌘+` and `⌘−`: bigger or smaller words, for every song; `⌘0` puts them back to the usual size.
- Up and down arrows, or `Page Up` and `Page Down`: the previous or next section.
- `/` or `⌘K`: search your songs.
- `⌘Z` and `⇧⌘Z`: undo and redo.
- `?`: open or close the help.
- `Esc`: stop playing or leave full screen, clear a search box, or close the help or a dialog.
