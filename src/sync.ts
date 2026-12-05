// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Sync between the Mac and the tablets: the songs and the sets. Shared by both sides (syncHost.ts on the
// Mac, syncClient.ts on a tablet), so they merge the same way. Two-edged-sword's src/sync.ts, for songs.
//
// Each side turns its library into items, one per thing that can change on its own: a song (`song|id`)
// and a set (`set|id`). Which set is in use stays each device's own. A ledger remembers each item's value
// as last seen and when it changed. An item is kept as removed (with when) only when it was deleted here
// on purpose, so a removal spreads too; one merely missing is unknown: its ledger entry stays as it was
// and nothing is sent for it. A sync sends the items, the Mac keeps the newer of each, and both take the
// result.

import type { Setlist } from "./sets";
import type { Song } from "./song";

/** One item as sent: its value, or that it was removed; and when that happened (ms since 1970). */
export interface Item {
  t: number;
  v?: unknown;
  del?: true;
}
export type Items = Record<string, Item>;

/** What a sync carries each way. */
export interface Payload {
  v: 1;
  /** From a tablet: what it's called. */
  from?: string;
  /** From a tablet that has never synced: its sample songs may be copies of the Mac's (dropSampleCopies). */
  first?: true;
  /** From the Mac: how many items its merge changed on the tablet (`sent`) and on the Mac (`received`). */
  stats?: { sent: number; received: number };
  items: Items;
}

/** What a side remembers between syncs: each item's value (as text, or a long one's hash) and when it
 *  last changed. */
export type Ledger = Record<string, { t: number; h?: string; del?: true }>;

/** JSON with object keys sorted, so the same value always reads the same. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/** A short fingerprint of a long text (cyrb53), so the ledger doesn't keep a copy of every song. */
function hash(s: string): string {
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + s.length.toString(36);
}

/** What the ledger keeps of a value to know it again. */
export function fingerprint(v: unknown): string {
  const s = stable(v);
  return s.length > 200 ? `#${hash(s)}` : s;
}

/** A removal is remembered this long, for a device that syncs rarely. */
const KEEP_REMOVED = 180 * 86_400_000;

/** The ledger brought up to date with what the side has now: a new or changed item is stamped `at`. Of
 *  the items gone, only those in `removed` (deleted here on purpose) are marked removed at `at`; any other
 *  is unknown, and its entry stays as it was. */
export function stamp(ledger: Ledger, now: Record<string, unknown>, removed: ReadonlySet<string> = new Set(), at = Date.now()): Ledger {
  const out: Ledger = {};
  for (const [k, v] of Object.entries(now)) {
    const h = fingerprint(v);
    const was = ledger[k];
    out[k] = was && !was.del && was.h === h ? was : { t: at, h };
  }
  for (const [k, was] of Object.entries(ledger)) {
    if (k in now) continue;
    if (was.del) {
      if (at - was.t < KEEP_REMOVED) out[k] = was;
    } else out[k] = removed.has(k) ? { t: at, del: true } : was;
  }
  return out;
}

/** What to send: each item's value, or that it was removed. An item the ledger knows but that isn't
 *  here now (unknown, not removed) isn't sent: the other side keeps its own. */
export function payload(ledger: Ledger, now: Record<string, unknown>): Payload {
  const items: Items = {};
  for (const [k, e] of Object.entries(ledger))
    if (e.del) items[k] = { t: e.t, del: true };
    else if (k in now) items[k] = { t: e.t, v: now[k] };
  return { v: 1, items };
}

/** The keys in `before` that aren't in `after`: what a change made here removed. */
export const removedKeys = (before: Record<string, unknown>, after: Record<string, unknown>): string[] =>
  Object.keys(before).filter((k) => !(k in after));

/** Items with no time later than `max`: a device whose clock is ahead can't make its changes win for ever. */
export function clamp(items: Items, max: number): Items {
  const out: Items = {};
  for (const [k, e] of Object.entries(items)) out[k] = e.t > max ? { ...e, t: max } : e;
  return out;
}

/** Two sides' items: the newer of each (the first side's on a tie). */
export function mergeItems(a: Items, b: Items): Items {
  const out: Items = { ...a };
  for (const [k, e] of Object.entries(b)) if (!out[k] || e.t > out[k].t) out[k] = e;
  return out;
}

export const merge = (a: Payload, b: Payload): Payload => ({ v: 1, items: mergeItems(a.items, b.items) });

// ---------- guards against a mistake spreading ----------
// A side that reads its library as empty by mistake would otherwise take every song for removed and
// spread that to every device. Both sides apply these.

/** The most items of one kind a sync may remove, or one side may find gone before taking it for empty. */
export const SYNC_LIMIT = 10;

/** An item's kind: song or set. */
export const groupOf = (k: string) => k.slice(0, k.indexOf("|"));

/** The kinds that are empty here now although the ledger knew more than SYNC_LIMIT of them: taken for
 *  unread or lost, not emptied on purpose. */
export function vanished(ledger: Ledger, now: Record<string, unknown>): Set<string> {
  const known = new Map<string, number>();
  for (const [k, e] of Object.entries(ledger)) if (!e.del) known.set(groupOf(k), (known.get(groupOf(k)) ?? 0) + 1);
  const here = new Set(Object.keys(now).map(groupOf));
  return new Set([...known].filter(([g, n]) => n > SYNC_LIMIT && !here.has(g)).map(([g]) => g));
}

/** The ledger with the given kinds forgotten: nothing in them is then taken for removed, and the other
 *  side sends them back. */
export const forget = (ledger: Ledger, groups: Set<string>): Ledger =>
  groups.size ? Object.fromEntries(Object.entries(ledger).filter(([k]) => !groups.has(groupOf(k)))) : ledger;

/** The kinds of which a sync's result would remove more than SYNC_LIMIT of the items here. */
export function overRemoved(here: Record<string, unknown>, next: Record<string, unknown>): Set<string> {
  const n = new Map<string, number>();
  for (const k of Object.keys(here)) if (!(k in next)) n.set(groupOf(k), (n.get(groupOf(k)) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c > SYNC_LIMIT).map(([g]) => g));
}

/** A sync's merged result with any mass removal refused: of each kind where it would remove more than
 *  SYNC_LIMIT of what's here, what's here goes back in, stamped now, so it wins and syncs back to the
 *  other side too. Answers the kinds refused. */
export function refuseMassRemoval(
  here: Record<string, unknown>,
  merged: Payload,
  at = Date.now(),
): { merged: Payload; refused: Set<string> } {
  const next = settle(merged).now;
  const refused = overRemoved(here, next);
  if (!refused.size) return { merged, refused };
  const items = { ...merged.items };
  for (const [k, v] of Object.entries(here)) if (refused.has(groupOf(k)) && !(k in next)) items[k] = { t: at, v };
  return { merged: { ...merged, items }, refused };
}

/** On the Mac, before merging the items of a tablet's first sync: a sample song the tablet started with
 *  whose title a song here already has is removed rather than added twice (one changed on the tablet is
 *  no longer marked a sample: store.ts). Only on a first sync: later,
 *  a sample the Mac doesn't know is one the tablet has kept (or another Mac's), not a fresh copy. Each device makes
 *  its own copies of the samples, with ids of its own. Answers the removals, stamped `at`. */
export function dropSampleCopies(mine: Record<string, unknown>, ledger: Ledger, theirs: Items, at = Date.now()): Items {
  const titles = new Set(
    Object.entries(mine)
      .filter(([k]) => k.startsWith("song|"))
      .map(([, v]) => (v as Song).title.toLowerCase()),
  );
  const out: Items = {};
  for (const [k, e] of Object.entries(theirs)) {
    if (!k.startsWith("song|") || e.del || k in ledger) continue;
    const s = e.v as Song;
    if (s.source === "Sample" && titles.has(s.title.toLowerCase())) out[k] = { t: at, del: true };
  }
  return out;
}

// ---------- what comes in is checked ----------
// Items from the other side are checked by kind before they're merged: one that isn't what its key says
// (a newer app's, a damaged one) is dropped rather than kept.

const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strs = (v: unknown) => Array.isArray(v) && v.every(isStr);

const validSection = (s: unknown) =>
  isObj(s) &&
  isStr(s.id) &&
  isStr(s.kind) &&
  isStr(s.label) &&
  Array.isArray(s.lines) &&
  s.lines.every(
    (l) => isObj(l) && isStr(l.text) && Array.isArray(l.chords) && l.chords.every((c) => isObj(c) && isNum(c.at) && isStr(c.chord)),
  );

/** Whether an item's value is what its key says it is. */
export function validValue(k: string, v: unknown): boolean {
  if (k.startsWith("song|"))
    return (
      isObj(v) &&
      v.id === k.slice(5) &&
      isStr(v.title) &&
      isStr(v.artist) &&
      isStr(v.key) &&
      isNum(v.transpose) &&
      (v.bpm === null || isNum(v.bpm)) &&
      isNum(v.beats) &&
      Array.isArray(v.sections) &&
      v.sections.every(validSection) &&
      strs(v.order) &&
      isStr(v.added)
    );
  if (k.startsWith("set|")) return isObj(v) && v.id === k.slice(4) && isStr(v.name) && isStr(v.date) && strs(v.songs);
  return false;
}

/** A payload from the other side with anything malformed dropped, and which; null if it isn't one. */
export function checkPayload(p: unknown): { payload: Payload; dropped: string[] } | null {
  if (!isObj(p) || p.v !== 1 || !isObj(p.items)) return null;
  const dropped: string[] = [];
  const items: Items = {};
  for (const [k, e] of Object.entries(p.items)) {
    const ok = isObj(e) && isNum(e.t) && e.t >= 0 && (e.del === true ? e.v === undefined : e.del === undefined && validValue(k, e.v));
    if (ok) items[k] = e.del ? { t: e.t as number, del: true } : { t: e.t as number, v: e.v };
    else dropped.push(k);
  }
  const out: Payload = { v: 1, items };
  if (isStr(p.from)) out.from = p.from.slice(0, 60);
  if (p.first === true) out.first = true;
  if (isObj(p.stats) && isNum(p.stats.sent) && isNum(p.stats.received)) out.stats = { sent: p.stats.sent, received: p.stats.received };
  return { payload: out, dropped };
}

/** After a sync: the values to keep (removed ones left out), and the ledger that matches them. */
export function settle(p: Payload): { now: Record<string, unknown>; ledger: Ledger } {
  const now: Record<string, unknown> = {};
  const ledger: Ledger = {};
  for (const [k, e] of Object.entries(p.items)) {
    if (e.del) ledger[k] = { t: e.t, del: true };
    else {
      now[k] = e.v;
      ledger[k] = { t: e.t, h: fingerprint(e.v) };
    }
  }
  return { now, ledger };
}

// ---------- the library as items, and back ----------

/** The library as items. */
export function itemsOf(songs: Song[], sets: Setlist[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of songs) out[`song|${s.id}`] = s;
  for (const s of sets) out[`set|${s.id}`] = s;
  return out;
}

/** The items back as a library: songs and sets in the order they were here, new ones after (songs by
 *  when they were added, sets by date). A set's songs that aren't in the library are left out. */
export function libraryFrom(now: Record<string, unknown>, was: { songs: Song[]; sets: Setlist[] }): { songs: Song[]; sets: Setlist[] } {
  const got = <T>(prefix: string) =>
    new Map(Object.entries(now).flatMap(([k, v]) => (k.startsWith(prefix) ? [[k.slice(prefix.length), v as T]] : [])));
  const songs = got<Song>("song|");
  const sets = got<Setlist>("set|");
  const inOrder = <T extends { id: string }>(old: T[], by: Map<string, T>, order: (a: T, b: T) => number) => [
    ...old.filter((x) => by.has(x.id)).map((x) => by.get(x.id)!),
    ...[...by.values()].filter((x) => !old.some((o) => o.id === x.id)).sort(order),
  ];
  const outSongs = inOrder(was.songs, songs, (a, b) => a.added.localeCompare(b.added));
  const ids = new Set(outSongs.map((s) => s.id));
  const outSets = inOrder(was.sets, sets, (a, b) => a.date.localeCompare(b.date)).map((s) =>
    s.songs.every((id) => ids.has(id)) ? s : { ...s, songs: s.songs.filter((id) => ids.has(id)) },
  );
  return { songs: outSongs, sets: outSets };
}

/** How many keys differ between two sets of items: what a sync changed. */
export const differ = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => stable(a[k]) !== stable(b[k]))).size;

// ---------- each side's step, as the Mac and a tablet take it ----------

/** The Mac's merge of a tablet's items with what's here (syncHost.ts): the merged items to send back,
 *  and what to keep here. */
export function hostMerge(now: Record<string, unknown>, ledger: Ledger, theirs: Items, at = Date.now(), first = false) {
  const mine = payload(ledger, now);
  // The samples a new tablet started with, already here: not added twice.
  const items = first ? mergeItems(theirs, dropSampleCopies(now, ledger, theirs, at)) : theirs;
  // A result that would remove many songs or sets here (a tablet that lost them) is refused, and they
  // go back to it.
  const { merged, refused } = refuseMassRemoval(now, merge(mine, { v: 1, items }), at);
  return { merged, refused, ...settle(merged) };
}

/** A tablet's take of the Mac's reply (syncClient.ts): `sent` is what it sent, `before` its ledger now
 *  and `here` its items now. What changed here after `sentAt` is kept over the reply, and many removals
 *  at once are refused. */
export function clientMerge(here: Record<string, unknown>, before: Ledger, sent: Payload, reply: Payload, sentAt: number, at = Date.now()) {
  // The reply wins a tie: it's the Mac's merge of what was sent, so both sides end up the same.
  const m0 = merge({ ...reply, items: clamp(reply.items, sentAt) }, sent);
  const late = Object.entries(before).filter(([, e]) => e.t > sentAt);
  const items = { ...m0.items };
  for (const [k, e] of late) items[k] = e.del ? { t: e.t, del: true } : k in here ? { t: e.t, v: here[k] } : items[k];
  const { merged, refused } = refuseMassRemoval(here, { ...m0, items }, at);
  return { merged, refused, late: late.length > 0, ...settle(merged) };
}
