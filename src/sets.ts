// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Set lists: the songs for a service or a rehearsal, in the order they're played, each set with a date
// and (if wanted) a name. One set is in use: it shows in the song list, and "Add to …" adds to it.
import { uid } from "./song";

export type Setlist = {
  id: string;
  /** Can be empty: the set is then called by its date. */
  name: string;
  /** The day it's for, YYYY-MM-DD in local time. */
  date: string;
  /** Song ids in playing order. */
  songs: string[];
};

/** A day as YYYY-MM-DD, in local time. */
export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** The day a number of days after another. */
export function addDays(day: string, n: number): string {
  const d = parseDay(day) ?? new Date();
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Sunday 7 December", with the year only when it isn't this year's. */
export function dayName(day: string, today = isoDay(new Date())): string {
  const d = parseDay(day);
  if (!d) return "No date";
  const name = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${d.getFullYear()}`;
}

/** "Today", "Tomorrow", "Yesterday", or nothing: said beside the date when it helps. */
export function dayNear(day: string, today = isoDay(new Date())): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  return "";
}

/** What a set is called: its name, or its date when it has none. */
export function setTitle(s: Setlist, today?: string): string {
  return s.name.trim() || dayName(s.date, today);
}

/** Sets from today on, soonest first; then the past ones, latest first. */
export function groupSets(sets: Setlist[], today = isoDay(new Date())): { coming: Setlist[]; past: Setlist[] } {
  const coming = sets.filter((s) => s.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const past = sets.filter((s) => s.date < today).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  return { coming, past };
}

export function newSet(date = isoDay(new Date()), songs: string[] = [], name = ""): Setlist {
  return { id: uid("set"), name, date, songs };
}

/** A copy for a week later, the same songs in the same order: next Sunday's set from this one. */
export function nextWeeks(s: Setlist): Setlist {
  return newSet(addDays(s.date, 7), [...s.songs], s.name);
}

/** Moves the song at one place in a list to another. */
export function move<T>(list: T[], from: number, to: number): T[] {
  const out = [...list];
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}
