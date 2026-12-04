# Where things stand, and what's next

The plan, from the README and `docs/prototype.md`: get the song screen right in the browser prototype, then wrap it in the Tauri app (Mac and tablets, like two-edged-sword), with sync.

## Where it stands (2026-12-04)

- The song screen prototype works end to end: library rail with today's set, search, import (find a song, a link, lyrics only, a file, paste; tidying with the Claude CLI), the route map you drag to rearrange, transposing, tempo and tap tempo, the metronome, playing full screen with the lit chord and line, editing chords, help in a tray, undo.
- Two Impeccable polish rounds and a finish review are done and committed. Their decisions are in `.impeccable/surfaces/src-songscreen-tsx.md` ("Decided in build", "Decided in polish").
- There is no `DESIGN.md` yet. The surface brief's FINISH line asks for one, written from the shipped code.

## Next, in order

1. **Write `DESIGN.md`** with Impeccable's `document` command, from the code as it is (`src/styles.css` holds the tokens: Graphite and Porcelain). The brief says the build isn't finished without it.
2. **Close the song screen's open items** (the brief's "Unresolved" line):
   - Set lists' own screen, for sets beyond today's. PRODUCT.md lists set lists as undecided, so settle the scope with Wayne first.
   - Edit-mode chord dragging details.
   - The finish review's idea: name the next station in the playing strip.
3. **Move to the Tauri app**, following `docs/prototype.md`: what to remove and replace, what to keep, and what to bring over from two-edged-sword (`/Users/wayned/Projects/two-edged-sword`).

Still undecided in PRODUCT.md: sharing songs with the rest of the worship team, and which web sources are searched.

## Working notes

- Run the app with `make dev` (port 5181), and look at it with `node tools/drive.mjs <script> --out <dir>` in WebKit, not by guessing. Scripts and screenshots go in the scratchpad.
- Impeccable's finish reviewer can't take screenshots. Capture them for it into `.impeccable/review/`, which git ignores.
- In driver scripts, prefer CSS selectors to `text=`: `text=Add a song` also matches the empty set's hint.
- Overpass draws `·` with no width. `styles.css` takes that one character from the system font, so separators in any text are fine.
- Run `make check` and `make lint` before committing. The repo commits straight to `main` (no CI, no pull requests).
