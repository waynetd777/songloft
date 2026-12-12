# Your library

Find, share, back up, sync and delete songs.

<!-- toc -->

- [Find a song in your library](#find-a-song-in-your-library)
- [Sort the songs](#sort-the-songs)
- [Share a song](#share-a-song)
- [Back up and restore your library](#back-up-and-restore-your-library)
- [Sync with a phone or tablet](#sync-with-a-phone-or-tablet)
- [Delete a song](#delete-a-song)

<!-- /toc -->

## Find a song in your library

- Type in **Search your songs** at the top of the list. × or Esc clears it (in every search box).
- On a tablet or phone, swipe across the words to change song: left for the next, right for the one before. In a set it follows the set. It doesn't while playing or editing. From full screen, the other song opens full screen too.
- The words move with your finger and the other song's name shows at the edge. Let go once the name turns blue, or flick, and that song opens.
- **Before** and **Next** under a song's last line open the same two songs, on a computer too.
- The first few songs you open on a tablet or phone say that a swipe changes song, until you've done it once.

![Swiping to the next song](../images/swipe.png)

## Sort the songs

![Sorting the song list](../images/sort-menu.png)

Press the button beside **Library** (it says how the list is sorted, like **A–Z**) and choose:

- **Name:** A to Z by title.
- **Newest first:** the songs added most recently at the top.
- **Key:** by the key you play each song in, C to B, each major before its minor.

The list stays sorted that way until you change it. Swiping between songs on a phone or tablet follows the same order.

## Share a song

![The More menu](../images/more-menu.png)

Press **More** (the three dots) on the song. Under **Share the song**:

- **Copy as text:** chords over the words, ready for a message or email.
- **Save as ChordPro file:** a `.cho` file that OnSong and most chord apps open. On a Mac or PC you choose where; on Android it goes in Downloads; on an iPhone or iPad the share sheet opens (choose **Save to Files**).
- **Share…:** on a phone or tablet, the device's share sheet (Messages, Mail, AirDrop, Nearby Share), with the song as a ChordPro file.

It's shared in the key you play it in, with every section written out in play order and the note at the top.

## Back up and restore your library

![The library menu](../images/library-menu.png)

Press **Library** (the heading above your songs) to open its menu. It also has **Tidy up the songs** and, when some songs have no tempo, **Find tempos**. **Undo the last change** and **Redo** show at the top when there's something to undo or redo.

- **Back up the library** saves every song, set and note to one dated `.songloft` file. On a Mac or PC you choose where (Downloads to start); keep it somewhere safe, like iCloud Drive or OneDrive. On Android it goes in Downloads; on an iPhone or iPad the share sheet opens (choose **Save to Files**).
- **Restore from a backup…** reads a `.songloft` file and, once you say yes, replaces your library and sets. **Undo** on the notice (or ⌘Z, or **Undo the last change** in this menu) brings yours back.
- **Daily backups, on a Mac or PC:** the app also saves a backup by itself once a day, the first time it's open that day (and before a sync changes anything). The last 14 are kept, in `~/Library/Application Support/com.wayned.songloft/backups/` on a Mac and `%APPDATA%\com.wayned.songloft\backups\` on Windows. To use one, choose **Restore from a backup…** and paste that folder into the dialog (on a Mac, press ⇧⌘G first).

## Sync with a phone or tablet

Songs and sets stay the same on your computer (a Mac or a Windows PC) and your phones and tablets whenever they're on the same Wi-Fi and Songloft is open on the computer. Each device keeps its own set in use.

To pair a phone or tablet:

1. On the computer, press **Pair a phone or tablet** under **Add a song**, then **Pair a phone or tablet** again in the box. A six-digit code shows for 2 minutes.
2. On the phone or tablet, press **Sync with your computer** under **Add a song**, then **Find my computer**.
3. Enter the code. If it doesn't find the computer, type the address the computer shows under the code. On Windows, the first time, allow Songloft through the firewall on private networks when Windows asks.

Once paired, the line under **Add a song** says how the last sync went (red if it failed); press it for the details. The phone or tablet syncs on its own: when it opens, a few seconds after a change, and every five minutes. **Sync now** on it syncs straight away.

- When a song is changed on both, the later change wins. A deletion spreads to the other side.
- The sample songs a new phone or tablet starts with aren't added to the computer twice.
- A sync never deletes more than 10 songs or sets at once: they're kept and sent back.
- The computer saves its daily backup before a sync changes anything (see Back up and restore your library).
- A sync that changes something clears Undo on that device.
- **Forget** in the computer's **Phones and tablets** list unpairs one. **Unpair** on the phone or tablet does the same from its side, after asking. The songs on it stay.

## Delete a song

Press **More** and choose **Delete song**. It goes at once; **Undo** on the notice, or ⌘Z, brings it back (see Undo a change in Editing a song).

[← All docs](../README.md)
