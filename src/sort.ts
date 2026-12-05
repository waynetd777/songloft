// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The orders the song list can be in: by name, newest first, or by the key each song is played in.
import { parseKey, transposeKey } from "./chords";
import type { Song } from "./song";

export type SortBy = "title" | "added" | "key";

export const SORTS: { by: SortBy; label: string; short: string }[] = [
  { by: "title", label: "Name", short: "A–Z" },
  { by: "added", label: "Newest first", short: "Newest" },
  { by: "key", label: "Key", short: "Key" },
];

export function isSortBy(v: unknown): v is SortBy {
  return SORTS.some((s) => s.by === v);
}

const byTitle = (a: Song, b: Song) => a.title.localeCompare(b.title) || a.artist.localeCompare(b.artist);

/** Where a song's played key falls: C to B, each major before its minor; a key that can't be read goes last. */
function keyRank(s: Song): number {
  const k = parseKey(transposeKey(s.key, s.transpose));
  return k ? k.tonic * 2 + (k.minor ? 1 : 0) : 99;
}

/** The songs in that order, ties by name. The list given is left as it was. */
export function sortSongs(songs: Song[], by: SortBy): Song[] {
  const out = [...songs];
  if (by === "added") return out.sort((a, b) => b.added.localeCompare(a.added) || byTitle(a, b));
  if (by === "key") return out.sort((a, b) => keyRank(a) - keyRank(b) || byTitle(a, b));
  return out.sort(byTitle);
}
