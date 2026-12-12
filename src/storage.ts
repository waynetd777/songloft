// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Where Songloft keeps its things (the library, the sets, the settings). In the app, files in its data
// folder through Rust (src-tauri/src/store.rs), read once before the first screen and written as they
// change; in the browser prototype, localStorage. Callers use it as they used localStorage: getItem and
// setItem answer at once, and the app's writes go on behind, in order.
import { invoke } from "@tauri-apps/api/core";
import { inApp } from "./platform";

/** Set once localStorage's keys have been moved into the app's files (the first run of this build). */
const MOVED = "songloft.store.moved";

let files: Map<string, string> | null = null;

// The app's writes: one at a time, and only the latest value of a key that changed while one was going.
const pending = new Map<string, string | null>();
let writing = false;
/** Keys whose last write failed, and the value that wasn't written: tried again with the next change. */
const failed = new Map<string, string | null>();
let failing = false;
const troubleListeners = new Set<(failing: boolean) => void>();

function report(now: boolean) {
  if (now === failing) return;
  failing = now;
  troubleListeners.forEach((f) => f(now));
}

async function drain() {
  if (writing) return;
  writing = true;
  while (pending.size) {
    const [key, value] = pending.entries().next().value as [string, string | null];
    pending.delete(key);
    try {
      if (value === null) await invoke("store_remove", { key });
      else await invoke("store_set", { key, value });
      failed.delete(key);
    } catch {
      // Not saved (a full disk, say): said on screen until every key is written; the next change
      // tries it again.
      failed.set(key, value);
    }
    report(failed.size > 0);
  }
  writing = false;
}

/** Every waiting write written (or failed): before the app starts again for an update. */
export async function settled(): Promise<void> {
  while (writing || pending.size) await new Promise((r) => setTimeout(r, 20));
}

function write(key: string, value: string | null) {
  for (const [k, v] of failed) if (!pending.has(k)) pending.set(k, v);
  pending.set(key, value);
  void drain();
}

export const storage = {
  getItem(key: string): string | null {
    return files ? (files.get(key) ?? null) : localStorage.getItem(key);
  },
  /** Throws in the browser when localStorage is full; in the app, a failed write is reported to onSaveTrouble. */
  setItem(key: string, value: string) {
    if (!files) return localStorage.setItem(key, value);
    if (files.get(key) === value) return;
    files.set(key, value);
    write(key, value);
  },
  removeItem(key: string) {
    if (!files) return localStorage.removeItem(key);
    if (!files.has(key)) return;
    files.delete(key);
    write(key, null);
  },
};

/** Told when the app's saving starts failing, and when it works again. */
export function onSaveTrouble(f: (failing: boolean) => void): () => void {
  troubleListeners.add(f);
  if (failing) f(true);
  return () => troubleListeners.delete(f);
}

/** Whether the library is in the app's files (no size limit) rather than localStorage. */
export const inFiles = () => files !== null;

/** In the app, reads its files before the first screen. The first time, localStorage's keys are copied
 *  in (and left where they were, as a spare copy). Throws if the files can't be read (after a second
 *  try): the app then doesn't start, rather than run on that old spare copy and lose what's changed in
 *  it at the next good start. */
export async function openStorage(): Promise<void> {
  if (!inApp()) return;
  const load = () => invoke<Record<string, string>>("store_load");
  {
    const got = new Map(Object.entries(await load().catch(() => new Promise((r) => setTimeout(r, 500)).then(load))));
    if (!got.has(MOVED)) {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith("songloft.") || got.has(key)) continue;
        const value = localStorage.getItem(key);
        if (value === null) continue;
        await invoke("store_set", { key, value });
        got.set(key, value);
      }
      const at = new Date().toISOString();
      await invoke("store_set", { key: MOVED, value: at });
      got.set(MOVED, at);
    }
    files = got;
  }
}
