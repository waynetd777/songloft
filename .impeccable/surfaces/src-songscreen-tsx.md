---
version: 1
slug: "src-songscreen-tsx"
primary_target: "src/SongScreen.tsx"
related_targets: []
---

# Song screen

Scope: the song screen on Mac and tablet (library rail, song, arrangement map, key and tempo). Mode: Operate.

Audience and job: a home player or a worship-team musician reading a song from a desk or a music stand, hands often on an instrument. They play the song in time, in the chosen key, in the chosen order, and change any of those directly.

Constraints: legible at arm's length; portrait and landscape tablets; dark for the stage, light for daytime; sample songs are public-domain hymns.

Chosen direction: Midnight Line (catalog world wayfinding-cartography-signage-midnight-transit-diagram), Graphite palette for dark and Porcelain for light. Memorable moment: the arrangement drawn as a metro line that you drag stations along to reroute the song, with the station you're on lit on the beat.

Decided in build (2026-12-05): bridge is green and pre-chorus violet, intro, outro and tag slate; amber is not used for a line, because it reads as the yellow "now" marker. Yellow marks only the current station, the current section, the playing chord, the beat and today's current song; focus rings, toggles and tabs use the text colour. Primary buttons are the route blue in Graphite and navy in Porcelain. While playing, the map becomes a strip with the bar count under the current station, and the header keeps only the key, the beat and Stop. Today's set is in the rail, above the library.

Decided in polish (2026-12-04): section headings carry no coloured dash (the user didn't like it); the chords under them carry the line colour. Stations read V1, Ch, R (a section labelled Refrain), Br, P, In, Out, T: never a lone A–G, which reads as a chord. Delete song goes at once with Undo on the notice and ⌘Z, no confirm. Today's set always shows in the rail, with a line on how to add a song when it's empty. The count-in numbers its beats inside the beat dots. While playing, upcoming words fade toward the ground but chords keep their line's hue; the words keep the size chosen with A− and A+ (they used to grow to fill the width; the user found that too big, 2026-12-04). A filled danger button takes dark text in Graphite. Toggles that are on are Raised with a Text ring (2026-12-04: the user disliked white-filled toggles in Graphite). Edit mode changes nothing's size or place: the title and artist inputs sit exactly where the text was.

Built from the finish review (2026-12-04): the playing strip names the next stop after the current station's bar count ("Next: Refrain", the name in its line's ink; "Last" on the last stop); near either end of the strip the label lines up with that end.

Decided for sets (2026-12-04): a Sets screen in the main column (from All sets in the rail): sets listed coming up and past at 280px, the chosen set beside it with its name as a 28px heading you type into, the date in a fact tile, its songs on the same line as the rail's set, and the library beside them to add from. One blue button: Use this set, or Open the first song once it's in use.

Decided for playing a set (2026-12-04): Next while playing starts the next song at once. At a song's end in a set, the next song opens on the stage, waiting: key, beat dots, Play (the one blue button) and a ghost × to leave, with "Next in <set>. Press Play or Space when you're ready." under the byline in Text 700, never yellow. Count-in (two bars) is a toggle beside Sound, on by default; both carry from song to song.

Unresolved: nothing. Edit-mode chord dragging was settled in the build (2026-12-05): chords outlined in edit mode and fixed outside it, dragged to any letter on any line, clicked to change, lengthen or remove, a letter clicked to add one, and all of it from the keyboard.

## Direction contract

THESIS: A song's arrangement is a route. Sections are stations on coloured lines (verse, refrain, bridge, tag), and you reroute the song by dragging stations. Refuses the category default of a toolbar over a white chord sheet.

OWN-WORLD: Dark theme Graphite: near-black #121417 ground, #1a1d21 rail, hairline #30353c, porcelain text #f2f2ef; lines sky #1aa3e8 (verse) and red #e8412c (refrain), with amber and green held for bridge and tag; yellow #ffd23f marks only where you are now. Light theme Porcelain: #f4f1ea ground, navy #0f1d3d text, cobalt and scarlet lines, deep amber for now. Overpass, a highway-signage humanist sans, for everything; chords in heavy weight in their line's colour. Pill buttons, round station markers, 45° and 90° bends only.

STORY: The player sees the song, its key, tempo and where they are at a glance; plays along with the beat; drags a station to change the order; changes key and returns to the original in one press.

FIRST VIEWPORT: Left rail (286px): wordmark, search, today's set with played/current/next station dots, library. Top of main: title and byline left; key, Back to original key, tempo, time, Play/Stop pill right (the beat dots appear after it only while playing). Below: the route map panel full width (about 150px tall), current station ringed in yellow with "bar 3 of 16". Below: lyrics in two columns, chords above in line colours, about 24–26px text.

FORM: Midnight transit diagram, dealt in the bolder re-roll as a competitive challenger and chosen by the user over the leader; seed: ad1290ff7186100b.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Decided 2026-12-04: on the stage every header control is 44px tall (key, Play, ×), and the sheet tools are all 30px; leaving full screen is a 44px ringed ×, not a Leave button. The set's drag grips sit in the rail's right padding, clear of its edge.

Decided 2026-12-04: Scroll is gone. Play has a Follow setting instead, a Chords/Lines segmented control in the toolbar's first group: Chords lights the chord and moves a line at a time; Lines lights only the line, on its band, and glides the sheet in step with the beat. A lit segment's ring follows the pill's round ends.

Superseded since (see DESIGN.md): Play is now Scroll, with the click, the count-in and what's lit in its ▾ menu (chord by chord, line by line, or none); the stage has Pause and Stop; intro, outro and tag are orange; "today's set" is the set in use.
