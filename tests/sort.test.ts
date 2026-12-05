// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { isSortBy, sortSongs } from "../src/sort";
import type { Song } from "../src/song";

const song = (title: string, key: string, added: string, transpose = 0, artist = ""): Song => ({
  id: title + artist,
  title,
  artist,
  key,
  transpose,
  bpm: null,
  beats: 4,
  sections: [],
  order: [],
  added,
});

const grace = song("Amazing Grace", "G", "2026-12-01T10:00:00Z");
const well = song("It Is Well", "C", "2026-12-03T10:00:00Z");
const vision = song("Be Thou My Vision", "D", "2026-12-02T10:00:00Z", -2); // played in C
const minor = song("O Come, O Come", "Em", "2026-12-02T10:00:00Z");
const odd = song("Chant", "?", "2026-11-01T10:00:00Z");
const titles = (songs: Song[]) => songs.map((s) => s.title);

describe("sortSongs", () => {
  it("sorts by name, then artist", () => {
    const a = song("Same", "C", "2026-12-01", 0, "Zed");
    const b = song("Same", "C", "2026-12-01", 0, "Abe");
    expect(titles(sortSongs([well, vision, grace], "title"))).toEqual(["Amazing Grace", "Be Thou My Vision", "It Is Well"]);
    expect(sortSongs([a, b], "title").map((s) => s.artist)).toEqual(["Abe", "Zed"]);
  });

  it("puts the newest first, ties by name", () => {
    expect(titles(sortSongs([grace, minor, well, vision], "added"))).toEqual([
      "It Is Well",
      "Be Thou My Vision",
      "O Come, O Come",
      "Amazing Grace",
    ]);
  });

  it("sorts by the key it's played in, major before minor, unreadable keys last", () => {
    expect(titles(sortSongs([odd, grace, minor, well, vision], "key"))).toEqual([
      "Be Thou My Vision",
      "It Is Well",
      "O Come, O Come",
      "Amazing Grace",
      "Chant",
    ]);
  });

  it("leaves the list it was given alone", () => {
    const list = [well, grace];
    sortSongs(list, "title");
    expect(titles(list)).toEqual(["It Is Well", "Amazing Grace"]);
  });
});

describe("isSortBy", () => {
  it("knows the sorts", () => {
    expect(isSortBy("key")).toBe(true);
    expect(isSortBy("artist")).toBe(false);
    expect(isSortBy(null)).toBe(false);
  });
});
