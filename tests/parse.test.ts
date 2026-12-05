// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { isChordLine, parseChordPro, parseLyrics, parsePage, parseText, toChordPro } from "../src/parse";
import { SAMPLES } from "../src/samples";

const labels = (d: { sections: { id: string; label: string }[]; order: string[] }) =>
  d.order.map((id) => d.sections.find((s) => s.id === id)!.label);

describe("parsing", () => {
  it("spots chord lines", () => {
    expect(isChordLine("G          G7       C       G")).toBe(true);
    expect(isChordLine("| G  D | Em  C |")).toBe(true);
    expect(isChordLine("Amazing grace how sweet")).toBe(false);
  });

  it("reads ChordPro, repeating {chorus}", () => {
    const d = parseChordPro(SAMPLES[0]);
    expect(d.title).toBe("It Is Well with My Soul");
    expect(d.key).toBe("C");
    expect(d.bpm).toBe(72);
    expect(labels(d)).toEqual(["Verse 1", "Refrain", "Verse 2", "Refrain", "Verse 3", "Refrain", "Verse 4", "Refrain"]);
    const v1 = d.sections[0].lines[0];
    expect(v1.text).toBe("When peace like a river attendeth my way,");
    expect(v1.chords.map((c) => [c.at, c.chord])).toEqual([
      [5, "C"],
      [18, "F"],
      [26, "C"],
      [37, "G"],
    ]);
  });

  it("reads chords written over the words", () => {
    const d = parseText(`Amazing Grace - John Newton

[Verse 1]
G          G7       C       G
Amazing grace, how sweet the sound
         Em        D
That saved a wretch like me

[Chorus]
C              G
Praise the Lord

[Verse 2]
G
'Twas grace

[Chorus]`);
    expect(d.title).toBe("Amazing Grace");
    expect(d.artist).toBe("John Newton");
    expect(d.key).toBe("G");
    expect(labels(d)).toEqual(["Verse 1", "Chorus", "Verse 2", "Chorus"]);
    expect(d.sections[0].lines[0].chords.map((c) => c.at)).toEqual([0, 11, 20, 28]);
  });

  it("reads a long title - artist line as the title", () => {
    const d = parseText(`Be Thou My Vision of the Everlasting Morning Light Beyond All Telling - Traditional Irish

[Verse 1]
D        G
Be thou my vision`);
    expect(d.title).toBe("Be Thou My Vision of the Everlasting Morning Light Beyond All Telling");
    expect(d.artist).toBe("Traditional Irish");
    expect(labels(d)).toEqual(["Verse 1"]);
  });

  it("finds the chorus in plain lyrics", () => {
    const d = parseLyrics("one\ntwo\n\nsing it\nagain\n\nthree\nfour\n\nsing it\nagain", { title: "T", artist: "A" });
    expect(labels(d)).toEqual(["Verse 1", "Chorus", "Verse 2", "Chorus"]);
  });

  it("reads Ultimate Guitar's page data", () => {
    const store = {
      store: {
        page: {
          data: {
            tab: { song_name: "Test Song", artist_name: "Someone", tonality_name: "D" },
            tab_view: {
              wiki_tab: {
                content: "[Verse 1]\n[tab][ch]D[/ch]       [ch]G[/ch]\nHello there friend[/tab]\n\n[Chorus]\n[tab][ch]A[/ch]\nSing[/tab]",
              },
            },
          },
        },
      },
    };
    const html = `<html><body><div class="js-store" data-content="${JSON.stringify(store).replace(/"/g, "&quot;")}"></div></body></html>`;
    const d = parsePage(html, "text/html", "https://tabs.ultimate-guitar.com/tab/x");
    expect(d.format).toBe("Ultimate Guitar");
    expect(d.title).toBe("Test Song");
    expect(d.key).toBe("D");
    expect(labels(d)).toEqual(["Verse 1", "Chorus"]);
    expect(d.sections[0].lines[0].chords.map((c) => [c.at, c.chord])).toEqual([
      [0, "D"],
      [8, "G"],
    ]);
  });

  it("reads a sheet in a page's <pre>", () => {
    const html = `<html><head><title>Be Thou My Vision Chords | Site</title></head><body><nav>Home</nav><pre>[Verse 1]
D        G     D
Be Thou my Vision
</pre></body></html>`;
    const d = parsePage(html, "text/html", "https://example.com/x");
    expect(d.title).toBe("Be Thou My Vision");
    expect(d.sections).toHaveLength(1);
  });
});

describe("lyrics in one run", () => {
  it("splits into verses of four lines", () => {
    const d = parseLyrics(Array.from({ length: 8 }, (_, i) => `line ${i}`).join("\n"), { title: "T" });
    expect(labels(d)).toEqual(["Verse 1", "Verse 2"]);
  });
});

describe("toChordPro", () => {
  it("writes each section once, with {repeat:} where it's played again, and reads back the same", () => {
    const d = parseChordPro(SAMPLES[0]);
    const text = toChordPro(d);
    expect(text).toMatch(/\{repeat: [^}]+\}/);
    const back = parseChordPro(text);
    expect(back.order.length).toBe(d.order.length);
    expect(back.sections.map((s) => s.label)).toEqual(d.sections.map((s) => s.label));
    const chords = (x: typeof d) => x.sections.flatMap((s) => s.lines.flatMap((l) => l.chords.map((c) => `${c.at}:${c.chord}`)));
    expect(chords(back)).toEqual(chords(d));
    expect(back.key).toBe(d.key);
  });
});

describe("chord tokens from messy sheets", () => {
  it("strips brackets and bars, and splits glued and dashed chords", async () => {
    const { tokenChords } = await import("../src/parse");
    expect(tokenChords("(G")).toEqual(["G"]);
    expect(tokenChords("|D.")).toEqual(["D"]);
    expect(tokenChords("C(add9)")).toEqual(["C(add9)"]);
    expect(tokenChords("G/b")).toEqual(["G/B"]);
    expect(tokenChords("Gsus-G")).toEqual(["Gsus", "G"]);
    expect(tokenChords("Dm7Am")).toEqual(["Dm7", "Am"]);
    expect(tokenChords("grace")).toBeNull();
  });

  it("takes a line of chords with a stray word for chords", () => {
    expect(isChordLine("G      C/G    G   D")).toBe(true);
    expect(isChordLine("Intro:  G  C  D  G")).toBe(true);
    expect(isChordLine("| G  C | D  G |")).toBe(true);
    expect(isChordLine("Amazing grace how sweet the sound")).toBe(false);
  });

  it("puts a chord line over the words under it", () => {
    const d = parseText("Verse 1:\nG          C        G\nAmazing grace how sweet the sound\n");
    expect(d.sections[0].lines).toHaveLength(1);
    expect(d.sections[0].lines[0].chords.map((c) => [c.at, c.chord])).toEqual([
      [0, "G"],
      [11, "C"],
      [20, "G"],
    ]);
  });
});
