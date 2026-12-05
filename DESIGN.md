---
name: Songloft
description: chords, words and time, kept together
colors:
  graphite-ground: "#121417"
  graphite-rail: "#1a1d21"
  graphite-raised: "#24282d"
  graphite-hair: "#30353c"
  graphite-text: "#f2f2ef"
  graphite-mute: "#a2a8b0"
  graphite-ghost: "#4d545c"
  graphite-verse: "#1aa3e8"
  graphite-verse-ink: "#7fd0ff"
  graphite-chorus: "#e8412c"
  graphite-chorus-ink: "#ff8a78"
  graphite-bridge: "#2ea866"
  graphite-bridge-ink: "#79dba3"
  graphite-pre: "#9b7bff"
  graphite-pre-ink: "#c3b1ff"
  graphite-other: "#e8892c"
  graphite-other-ink: "#ffb15c"
  graphite-now: "#ffd23f"
  graphite-press: "#1d6ad0"
  graphite-press-ink: "#ffffff"
  graphite-danger: "#ff6b5a"
  graphite-danger-ink: "#121417"
  porcelain-ground: "#f4f1ea"
  porcelain-rail: "#ebe6db"
  porcelain-raised: "#ddd6c6"
  porcelain-hair: "#cfc6b2"
  porcelain-text: "#0f1d3d"
  porcelain-mute: "#4a5470"
  porcelain-ghost: "#8c96ad"
  porcelain-verse: "#2257c4"
  porcelain-verse-ink: "#1f4fb3"
  porcelain-chorus: "#c41e35"
  porcelain-chorus-ink: "#b31b30"
  porcelain-bridge: "#1d7f48"
  porcelain-bridge-ink: "#176a3b"
  porcelain-pre: "#6a46d8"
  porcelain-pre-ink: "#5a39bf"
  porcelain-other: "#d0700f"
  porcelain-other-ink: "#b35a00"
  porcelain-now: "#d98a00"
  porcelain-now-ink: "#8a5000"
  porcelain-press: "#0f1d3d"
  porcelain-press-ink: "#f4f1ea"
  porcelain-danger: "#c41e35"
  porcelain-danger-ink: "#ffffff"
typography:
  display:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "38px"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
  fact:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1.15
  lyric:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "25px"
    fontWeight: 500
    lineHeight: 1.1
  chord:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "0.9em"
    fontWeight: 800
  body:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
  caption:
    fontFamily: "Overpass Variable, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 700
rounded:
  hint: "4px"
  chord: "5px"
  item: "8px"
  field: "10px"
  panel: "12px"
  drop: "14px"
  route: "16px"
  dialog: "18px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page: "40px"
  page-narrow: "20px"
components:
  button-primary:
    backgroundColor: "{colors.graphite-press}"
    textColor: "{colors.graphite-press-ink}"
    rounded: "{rounded.pill}"
    padding: "9px 16px"
    typography: "{typography.label}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
    padding: "9px 16px"
  button-toggle-on:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
  button-play:
    backgroundColor: "{colors.graphite-press}"
    textColor: "{colors.graphite-press-ink}"
    rounded: "{rounded.pill}"
    padding: "13px 24px 12px 20px"
  button-stop:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
    padding: "13px 24px 12px 20px"
  button-danger:
    backgroundColor: "{colors.graphite-danger}"
    textColor: "{colors.graphite-danger-ink}"
    rounded: "{rounded.pill}"
  icon-button:
    textColor: "{colors.graphite-mute}"
    rounded: "{rounded.pill}"
    size: "36px"
  fact-tile:
    backgroundColor: "{colors.graphite-rail}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.field}"
    padding: "6px 12px 5px"
    typography: "{typography.fact}"
  search-input:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
    padding: "9px 14px"
  text-field:
    backgroundColor: "{colors.graphite-rail}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.field}"
    padding: "10px 14px"
  song-item:
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.item}"
    padding: "8px 10px"
  song-item-on:
    backgroundColor: "{colors.graphite-raised}"
    rounded: "{rounded.item}"
  chip:
    backgroundColor: "{colors.graphite-raised}"
    rounded: "{rounded.pill}"
    padding: "3px 10px 2px"
  route-panel:
    backgroundColor: "{colors.graphite-rail}"
    rounded: "{rounded.route}"
  station-disc:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
    size: "30px"
  station-disc-now:
    backgroundColor: "{colors.graphite-text}"
    textColor: "{colors.graphite-ground}"
    rounded: "{rounded.pill}"
    size: "34px"
  menu:
    backgroundColor: "{colors.graphite-rail}"
    rounded: "{rounded.panel}"
    padding: "6px"
  dialog:
    backgroundColor: "{colors.graphite-ground}"
    rounded: "{rounded.dialog}"
  toast:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.graphite-text}"
    rounded: "{rounded.pill}"
    padding: "8px 8px 8px 18px"
---

# Design System: Songloft

## Overview

**Creative North Star: "The Midnight Line"**

A song's arrangement is a transit route. Each section is a station on a coloured line: verse sky blue, refrain red, bridge green, pre-chorus violet, intro, outro and tag orange. The player sees where they are the way a rider reads a metro map: a single lit station, a line running on, the next stop in reach. The world borrows highway and transit signage, not sheet music: one humanist signage face (Overpass) in heavy weights, pill buttons, round station markers, lines that bend only at 45° and 90°.

It is an Operate surface read at arm's length, often from a music stand with both hands on an instrument. Density is low and type is large: lyrics at 25px, chords and facts at 800 weight, every pressable thing at least 44px on touch. Two themes carry one system. Graphite is the dark ground for the stage; Porcelain is a warm paper light for daytime. Both use the same tokens by role, so a component never names a theme.

The system refuses the category default: a toolbar over a white chord sheet. Colour carries meaning (which line, where you are now), never decoration.

**Key Characteristics:**
- One typeface, Overpass, in heavy weights; size and weight do the hierarchy.
- Section colour runs through the route map's lines and the chords above the words.
- Yellow means "now" and nothing else.
- Flat tonal layers (ground, rail, raised) with hairline borders; shadow only on things that float.
- Pills and circles; no sharp-cornered buttons.

## Colors

Two palettes, one set of roles: a near-black graphite and a warm porcelain, each with five line colours and a single "now" yellow. Tokens are CSS custom properties in `src/styles.css`, set on `:root`/`[data-theme="dark"]` and `[data-theme="light"]`; components use the role names (`--ground`, `--verse`, `--now`), never a theme's hex.

### Primary
- **Route Blue** (graphite-press / porcelain-press): the one primary action per view: Scroll, a dialog's confirm. Add a song in the rail and the toast's Undo are ghost pills, so Scroll stays the only blue beside them. In Graphite it is the route's own blue, not a white slab; in Porcelain it is the navy of the text.

### Secondary (the lines)
- **Sky Line** (verse): verse stations, the verse line, and verse chords (its `-ink` variant, brighter in Graphite and deeper in Porcelain, is the chord text).
- **Signal Red** (chorus): the refrain line and its chords.
- **Branch Green** (bridge): bridge line and chords.
- **Violet Loop** (pre): pre-chorus line and chords.
- **Orange Spur** (other): intro, outro and tag.

### Tertiary
- **Now Yellow** (graphite-now / porcelain-now): the current station's ring, the current section's dot and stage bar, the playing chord, the beat, the set's current song. `porcelain-now-ink` is its text-safe form on paper.

### Neutral
- **Ground** (graphite-ground / porcelain-ground): the page and the song sheet.
- **Rail** (graphite-rail / porcelain-rail): the library rail, the route panel, fact tiles, menus, popovers, the help tray.
- **Raised** (graphite-raised / porcelain-raised): hover and selected rows, chips, the stop button, the toast.
- **Hairline** (graphite-hair / porcelain-hair): every 1px border and divider; the set line in the rail.
- **Text** (graphite-text / porcelain-text): words, station discs, focus rings, tab underlines.
- **On** (#6cb2ff Graphite / #1f5fd6 Porcelain): a toggle that is on: its 2px ring, its label, and a 20% tint behind.
- **Mute** (graphite-mute / porcelain-mute): bylines, labels, section headings not in play, played songs.
- **Ghost** (graphite-ghost / porcelain-ghost): ghost-button rings, dashed drop zones, idle beat dots.
- **Danger** (graphite-danger / porcelain-danger): delete in menus, a station being dragged off the line. In Graphite the coral is bright enough for text, so a filled danger button takes dark text (`graphite-danger-ink`).

### Named Rules

**The One Yellow Rule.** Yellow marks only where you are now. It is never a line colour, a focus ring, a toggle, a tab or a highlight. Intro, outro and tag are orange, a deeper red-orange than Now, so their chords stand apart from the words; amber, which reads as "now", is not used.

**The Line Carries the Chord Rule.** A chord takes its section's line colour (`--ink`, the `-ink` variant). Section headings carry no coloured dash; the chords under them carry the colour.

**The One Blue Button Rule.** Route Blue is the single primary action in a view. Everything else is a ghost pill; a toggle that is on is a 20% tint of On blue with a 2px On ring and On text, never a solid fill.

## Typography

**Display Font:** Overpass Variable (with system-ui, sans-serif)
**Body Font:** Overpass Variable
**Label/Mono Font:** Overpass for labels; ui-monospace (SF Mono, Menlo) only in the paste box, where raw chord sheets need their columns.

**Character:** A highway-signage humanist sans, legible at distance and confident at 800. One family, so weight and size carry every distinction.

The middle dot (U+00B7) is taken from the system sans via a `Songloft Dot` face, because Overpass draws it with no width. Separators in any text are safe.

### Hierarchy
- **Display** (800, 38px, line-height 1.05, -0.015em): the song title. 30px while playing.
- **Headline** (800, 22px): dialog titles; 20px for the help tray, 21px for the wordmark.
- **Fact** (800, 24px, line-height 1.15): key, tempo, time, Tap, inside fact tiles.
- **Lyric** (500, 25px by default via `--lyric-size`, line-height 1.1): the words. A long line wraps with a 1.2em hanging indent. Playing and full screen keep the chosen size, in one column.
- **Chord** (800, 0.9em of the lyric): above the syllable it falls on, in its line's ink.
- **Body** (400, 15px): rail rows, help text (14px, line-height 1.55), notes.
- **Label** (700, 14px): buttons, station names, section headings.
- **Caption** (700, 12.5px): fact-tile labels, bylines in the rail, group links, menu headings.

### Named Rules

**The Heavy Signal Rule.** Anything a player reads while playing (title, facts, chords, station codes) is 800. Words are 500 so the chords stand above them.

**The No Lone Letter Rule.** Station codes read V1, Ch, R, Br, P, In, Out, T: never a single A–G, which reads as a chord.

## Layout

A two-column shell: a 286px rail (wordmark, search, the set in use, the library with its heading's menu (Back up, Restore, Tidy, Find tempos) and a hints row under it when tempos are missing or songs need tidying, then Add a song and the sync line at the foot) and the main column. The main column stacks the song head (title, and the byline with Listen's headphones, left; key, tempo with Tap inside its stepper, time, and Scroll with its ▾, theme and help right; the beat dots join it only on the stage), the route map panel full width (about 150px tall), the sheet tools row (Route, A−/A+ and a ghost Full screen; then, at the right, Add a section, Edit and ⋯), then the sheet. The window never scrolls; the sheet does, with 60vh of room under the last line so it can scroll up while playing.

Page gutters are 40px (20px at 900px and below). The sheet sets sections in columns with a 64px gap; a section never breaks across columns. Spacing steps are 4, 8, 12, 16, 24 and 40px.

At 900px and below (iPad portrait, narrow windows) the rail becomes a 300px drawer from the left with a scrim, opened by a 48px song-list button beside the title. The facts wrap below the title. At 1240px and wider, the 420px help tray pushes the song over instead of covering it.

Playing (the stage view) hides the rail and sheet tools, sets the sheet in one column, shrinks the route to a compact strip with the bar count under the current station, and keeps only key, Pause and Stop, and the beat in the head. Paused, the sheet holds where it was and the beat stops.

On coarse pointers everything pressable is at least 44px; fact tiles are 56px and rail rows 52px.

A phone (600px and narrower, held upright: the Android app locks phones to portrait, tablets turn) gets the title on its own row and one row of controls under it: the key and tempo tiles without their labels, and Scroll with its ▾; Time is left to the larger screens. The toolbar is one row of 36px circles and pills (Route, A− and A+, an icon-only Full screen, then Edit and ⋯ at the right). Listen is the headphones beside the artist, as on every screen. Scrolling down the words tucks the controls row and toolbar away, and scrolling up 40px or reaching the top brings them back; the sheet scrolls by their height so the words don't jump. Gutters are 16px, the words start at 18px and the route starts hidden. Playing, the title sits over the key, Pause, Stop and the beat.

The Mac app has no title bar: the traffic lights sit at the rail's top left, level with the wordmark (which moves over for them), and the headers' empty parts move the window. Full screen there is the window's own. A splash (the mark drawing its line, the wordmark and the tagline, in Graphite or Porcelain by the system's appearance) covers the start for at least 0.9s, then fades. On a phone the mark stands still. Add a song fills a phone's screen, its tabs one line that scrolls sideways, with no Tidy option there.

## Elevation & Depth

Flat by default. Depth is tonal: ground, then rail, then raised, separated by 1px hairlines. Shadow appears only on things that float above the page: menus, popovers, dialogs, the drawer, a dragged station or chord, tooltips, the toast and the help tray.

### Shadow Vocabulary
- **Float** (`--shadow`: `0 14px 30px -12px rgba(0,0,0,0.7)` in Graphite, `0 14px 30px -14px rgba(15,29,61,0.35)` in Porcelain): menus, popovers, dialogs, the drawer, dragged items.
- **Tip** (`0 10px 24px -8px rgba(0,0,0,0.5)`): tooltips.
- **Notice** (`0 10px 28px -8px rgba(0,0,0,0.45)`): the undo toast.
- **Now Ring** (`0 0 0 3px var(--rail), 0 0 0 6px var(--now)`): the current station; the gap ring is the panel colour so the yellow reads as a separate halo. It widens to 9px on the beat.

### Named Rules

**The Float Only Rule.** A surface at rest has no shadow. Shadow means "this is above the page and will go away".

## Shapes

Round and pill-shaped. Buttons, search, toggles, segmented controls, chips and the toast are full pills (999px). Station markers and beat dots are circles. Containers step up in radius with size: kbd hints 4px, chords 5px, rows and menu items 8px, fields and fact tiles 10px, menus and popovers 12px, file drop 14px, the route panel 16px, dialogs 18px.

Route lines are 12px strokes (6px in the compact strip) and bend only at 45° and 90°, like a transit diagram. The set in the rail is drawn the same way: a 4px line through the song dots.

Dashed 2px borders in Ghost mean "drop here" (the route's remove zone, the file drop).

## Components

### Buttons
- **Shape:** full pill (999px), 700 weight, 14px; 9px 16px padding, 6px 12px when small.
- **Primary:** Route Blue with white (Graphite) or porcelain (Porcelain) text. One per view.
- **Ghost:** transparent with a 1.5px inset ring in Ghost; the ring goes to Mute on hover.
- **Toggle on** (`aria-pressed="true"`, and a segmented button that is on): a 20% tint of On, a 2px inset On ring and an On label, so it reads as pressed without a bright fill. A toggle keeps its label when it changes (Edit stays Edit), so nothing beside it moves. Under 900px the toolbar's Route and Full screen show their icons only (the words stay for screen readers), and on a touch screen Add a section moves into More, so the toolbar is always one row; theme and help sit at the top right of the title's row.
- **Scroll:** a larger primary pill (16px, 13px 24px 12px 20px) with a double-chevron glyph, split by a hairline from a ▾ half that opens Scroll's options (While scrolling: the click and the count-in; Light up: chord by chord, line by line, or none). On the stage it gives way to **Pause** (Raised, a Ghost ring; **Resume** in Route Blue while paused) and **Stop** (Raised), the same size; on a phone both are 44px circles with their glyphs only.
- **Danger:** Danger fill, Danger ink text; used for the one confirm that replaces the library (Restore).
- **Icon button:** a 36px circle (44px on touch), Mute icon, Text and Raised on hover.
- **Segmented:** one ghost pill (a 1.5px inset Ghost ring), its parts split by a 1.5px Ghost hairline; a part that is on takes the toggle-on tint and ring.
- **Focus:** a 2px Text outline, offset 3px, on everything. Pills and round buttons draw it as a ring that follows their shape, standing clear of them, so it never reads as a toggle's "on" ring, which sits inside. Never yellow.

### Chips
- **Style:** Raised pill, 13px 700, 3px 10px 2px. Used for detected sections and facts in import preview.

### Cards / Containers
- **Fact tile:** Rail fill, hairline border, 10px radius, a 12.5px Mute caption over a 24px 800 value. Fact buttons (Tap) are the same shape with no fill; the border goes to Mute on hover.
- **Song note:** above the words, Raised fill, 10px radius, the words' colour at 15px bold with a muted note icon, at most 46em wide; never yellow (that is only for now). Shown while playing. Changed in place with a ringed textarea, like a line's words.
- **Route panel:** Rail fill, hairline border, 16px radius (12px compact), scrolls sideways when the song is long.
- **Dialog:** Ground fill, hairline border, 18px radius, Float shadow; head, tabs, body and foot separated by hairlines. Opens with a 180ms rise.
- **Menu / popover:** Rail fill, hairline, 12px radius, Float shadow, 6px padding; items are 8px-radius rows that take Raised on hover and focus.

### Inputs / Fields
- **Search:** Ground fill inside the rail, hairline border, pill, 9px 14px, with a round clear button.
- **Text field / textarea:** Rail fill, hairline border, 10px radius, 10px 14px. The caret is the verse blue.
- **Focus:** the global 2px Text outline.

### Navigation
- **Rail rows:** 14px marker, title (two lines at most) with a 12.5px Mute byline, the key at the right in Mute 700. Hover is Raised at 60%; the open song is Raised with a filled Text dot.
- **The set in use:** the same rows strung on a 4px Hairline line: played songs Mute and filled Mute, the current song filled Text with the Now Ring, the next one ringed in Text.
- **Sets screen:** the sets listed at 280px beside the chosen set; rows are 8px-radius buttons (title 700, a 12.5px Mute line with the date, the song count and "In use"), Raised when chosen. The chosen set's name is a 28px 800 field with no box (a hairline under it on hover, Text under it on focus); its songs sit on the same 4px line as the rail's set.
- **Tabs:** 700 Mute labels; the active one is Text with a 3px Text underline.

### Route Map (signature)
The arrangement drawn as a metro line. Rows by kind: refrain on top, bridge and pre-chorus in the middle, verse and the rest below, 28px apart (9px compact); stations at least 76px apart. Each station is a 30px Ground disc with a 4px Text ring and its code at 11px 800; the name sits below or above at 14px 700 (19px 800 in the playing strip, read from a stand). The current station is a 34px Text disc with the Now Ring, pulsing on the beat. Drag a station along the line to reorder; drag it to the dashed zone to remove it (it turns Danger). Every station is at least 44px to press, and its focus ring circles the disc, not the press area.

### Beat dots
Shown only on the stage (playing, counting in, or a set's next song waiting), after Pause and Stop; stopped, the Time fact already says the beats in a bar. One 14px circle per beat, Raised with a 2px Ghost ring. The beat fills Now with a soft 4px halo; beat one also scales to 1.25. While counting in they grow to 30px and number their beats inside.

### Song sheet
Section label (800, 0.8 of the words' size and never under 18px, Mute; Text with an 8px Now dot when current), then lines of words with chords above. Every section's words are full Text, repeats included; only the chords carry the section's colour. While playing, the current section gets a 6px bar in its line colour at the left, the current line stays full Text, upcoming words fade toward the ground while chords keep their hue, and the playing chord is filled Now with dark text.

### Toast
A Raised pill at the bottom centre with an Undo action, rising in over 200ms. Delete happens at once; the toast and ⌘Z are the safety net, never a confirm.

## Do's and Don'ts

### Do:
- **Do** use role tokens (`var(--verse)`, `var(--now)`) so a component works in Graphite and Porcelain unchanged.
- **Do** colour chords with their section's `-ink` and keep section headings neutral.
- **Do** keep every pressable thing at least 44px on touch, and 56px for fact tiles.
- **Do** use 800 weight for anything read while playing.
- **Do** bend lines only at 45° and 90°.
- **Do** keep transitions short (60–200ms) with `cubic-bezier(0.2, 0.8, 0.3, 1)` and turn them off under reduced motion.

### Don't:
- **Don't** use yellow or amber for anything but "now": not a line, a focus ring, a toggle or a tab.
- **Don't** put a coloured dash or bar on section headings at rest.
- **Don't** use more than one Route Blue button in a view; toggles that are on are a tint with an On ring, never a solid blue.
- **Don't** label a station with a lone A–G.
- **Don't** add shadow to a surface at rest.
- **Don't** confirm a delete; do it and offer Undo.
- **Don't** add a second typeface beyond the monospace paste box.
