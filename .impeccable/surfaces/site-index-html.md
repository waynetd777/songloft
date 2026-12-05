---
version: 1
slug: "site-index-html"
primary_target: "site/index.html"
related_targets: []
---

# The website

Scope: Songloft's product page, `site/`, published to GitHub Pages. Mode: Persuade.

Audience and job: a guitarist, keys player or worship-team musician who keeps chord charts and wants them playable. They should see what Songloft does that a chord sheet doesn't, and download it for Mac or Windows. Proof: the app's own song screen, working in the page, and real screenshots. Constraints: static HTML, CSS and JS, no build step, no trackers; sample songs are public-domain hymns; phones and tablets get the app by building it from source, said plainly.

Chosen direction: the page is a song being played. Memorable moment: the hymn at the top plays in time when the page opens, and the visitor changes its key and tempo themselves.

Unresolved: the site's address (github.io for now), and the licence, are the user's to confirm.

## Direction contract

THESIS: The first viewport is Songloft's song screen, live: a hymn scrolling in time, its route lit on the beat, with a key and tempo the visitor can change. Refuses the category default of a headline beside a static screenshot.

OWN-WORLD: Midnight Line as shipped (DESIGN.md): Graphite ground #121417, rail #1a1d21, hairline #30353c, porcelain text; verse blue, refrain red, bridge green, pre-chorus violet, orange for other parts; yellow only for where you are now; Route Blue for the one primary action; Overpass 800 for anything read while playing; pill buttons, round stations, 45° and 90° bends. Porcelain by the page's own theme button.

STORY: The visitor sees a song keep time by itself, changes its key, understands that arrangement, key and tempo travel with the words, reads how songs get in, how sets and sync work, and downloads it.

FIRST VIEWPORT: Bar: wordmark left, section links, theme button. Then the song header: the headline where a song's title sits (about 56px, 800), the tagline as its byline; right, fact tiles Key, Tempo, Time and the blue Download pill. Under it the route map panel full width, stations V1 R V2 R V3 R V4 R, the current one ringed yellow with its bar count. Under that the hymn's lines in two columns, chords in line colours, the playing chord lit yellow, beat dots, and Pause.

FORM: a playing song as the page (structure 7 of 7 on the ordered list, the dealt lead); signature interaction: transposing and re-timing the hymn in place; motion grammar: everything moves on the beat, nothing else animates. seed:aecb2636eebbdb56

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
