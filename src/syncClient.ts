// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// A tablet's side of sync with Songloft on the Mac (src/sync.ts merges; the Mac's sync.rs and
// syncHost.ts answer). The Mac is found over Bonjour (MainActivity's discover, or on iOS the
// songloft-native plugin's), paired once with the code
// it shows, and synced with at start, on coming forward, every five minutes while open, a few seconds
// after a change here, and from the Sync dialog. Two-edged-sword's mobile/src/phoneSync.ts, for songs.
import { invoke } from "@tauri-apps/api/core";
import { onIOS } from "./links";
import { useSyncExternalStore } from "react";
import { checkPayload, clientMerge, itemsOf, libraryFrom, payload, type Payload } from "./sync";
import { library, noted, settled, whenChanged } from "./syncLocal";
import { lastLine } from "./syncStatus";
import { storage } from "./storage";

/** The Mac paired with: its name, where it was last found, and this device's id there and the key
 *  agreed when it paired. */
export interface Paired {
  name: string;
  host: string;
  port: number;
  id: string;
  key: string;
}

export interface Found {
  name: string;
  host: string;
  port: number;
}

export interface SyncState {
  paired: Paired | null;
  /** When it last synced (ms), and how that went. */
  last: number;
  sent: number;
  received: number;
  error: string | null;
  errAt: number;
  busy: boolean;
  /** The Mac no longer knows this tablet: it must be paired again. */
  needsPairing: boolean;
}

export const DEFAULT_PORT = 47616;

const saved = <T>(k: string, d: T): T => {
  try {
    const t = storage.getItem(`songloft.sync.${k}`);
    return t === null ? d : (JSON.parse(t) as T);
  } catch {
    return d;
  }
};
const save = (k: string, v: unknown) => {
  try {
    storage.setItem(`songloft.sync.${k}`, JSON.stringify(v));
  } catch {
    // Storage full: the library's own warning says so.
  }
};

const fail0 = saved<{ error: string; at: number } | null>("fail", null);
let state: SyncState = {
  paired: saved<Paired | null>("paired", null),
  last: saved("last", 0),
  ...saved("stats", { sent: 0, received: 0 }),
  error: fail0?.error ?? null,
  errAt: fail0?.at ?? 0,
  busy: false,
  needsPairing: false,
};
const watchers = new Set<() => void>();
const set = (s: Partial<SyncState>) => {
  state = { ...state, ...s };
  watchers.forEach((w) => w());
};
export const useSync = () =>
  useSyncExternalStore(
    (f) => {
      watchers.add(f);
      return () => watchers.delete(f);
    },
    () => state,
  );

/** The last sync as a line. */
export const syncLine = (s: SyncState, now = Date.now()) =>
  lastLine({ ok: s.last, sent: s.sent, received: s.received, err: s.error ?? "", errAt: s.errAt }, now);

/** What this device is called on the Mac. */
export const deviceName = () => {
  const ua = navigator.userAgent;
  const big = Math.min(screen.width, screen.height) >= 600;
  if (/Android/.test(ua)) return big ? "Android tablet" : "Android phone";
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "iPad";
  if (/iPhone/.test(ua)) return "iPhone";
  return "Tablet";
};

// ---------- finding the Mac ----------

let asks = 0;
const discoverOnce = (): Promise<Found[]> =>
  onIOS()
    ? // An iPhone or iPad: the songloft-native plugin's NWBrowser.
      invoke<Found[] | { list: Found[] }>("plugin:songloft-native|discover")
        .then((r) => (Array.isArray(r) ? r : (r?.list ?? [])))
        .catch(() => [] as Found[])
    : fromAndroid();
const fromAndroid = (): Promise<Found[]> =>
  new Promise((resolve) => {
    const bridge = window.SongloftAndroid;
    if (!bridge?.discover) return resolve([]);
    const id = String(++asks);
    const prev = window.songloftFound;
    const timer = window.setTimeout(() => resolve([]), 15_000);
    window.songloftFound = (got, list) => {
      if (got !== id) return prev?.(got, list);
      window.clearTimeout(timer);
      resolve(Array.isArray(list) ? list : []);
    };
    bridge.discover(id);
  });

/** Macs on this Wi-Fi with Songloft open, found over Bonjour; looked for twice if need be (the first
 *  search can be lost to a permission prompt). */
export const discover = async () => {
  const f = await discoverOnce();
  return f.length ? f : discoverOnce();
};

const url = (f: { host: string; port: number }) => `http://${f.host.includes(":") ? `[${f.host}]` : f.host}:${f.port}`;

/** A network error in plain words: the Mac couldn't be reached (its own errors are already plain). */
export function plain(e: unknown, f: { host: string }): string {
  const m = String(e).replace(/^Error: /, "");
  if (/os error|Connection|connect|timed out|Network|dns|resolve|error sending request/i.test(m))
    return `Couldn't reach the computer at ${f.host}. Check that Songloft is open on it and that both are on the same Wi-Fi.`;
  return m;
}

const FORGOTTEN = "The computer no longer knows this tablet. Tap Pair again.";

/** Pairs with a Mac found, with the code it shows: a key is agreed with it, and kept. */
export async function pair(f: Found, code: string) {
  const r = await invoke<{ id: string; key: string; name: string }>("sync_pair", {
    url: url(f),
    code: code.trim(),
    name: deviceName(),
  }).catch((e) => {
    throw new Error(plain(e, f));
  });
  const paired: Paired = { name: r.name || f.name, host: f.host, port: f.port, id: r.id, key: r.key };
  save("paired", paired);
  save("fail", null);
  set({ paired, error: null, errAt: 0, needsPairing: false });
  await syncNow();
}

export function unpair() {
  save("paired", null);
  save("last", 0);
  save("fail", null);
  set({ paired: null, last: 0, error: null, errAt: 0, needsPairing: false });
}

// ---------- syncing ----------

let soon: number | undefined;
let running: Promise<void> | null = null;
/** Asked for while one was under way: one more after it. */
let again = false;

export function syncNow(): Promise<void> {
  if (!state.paired) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      window.setTimeout(() => void syncNow(), 500);
    }
  });
  return running;
}

/** Starts syncing (boot.tsx, on a tablet): now, on each change here, on coming forward, and every five
 *  minutes while open. */
export function startSync() {
  whenChanged(() => {
    window.clearTimeout(soon);
    soon = window.setTimeout(() => void syncNow(), 4000);
  });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void syncNow());
  window.setInterval(() => document.visibilityState === "visible" && void syncNow(), 5 * 60_000);
  void syncNow();
}

/** Each request's counter, higher every time (the Mac refuses one it has seen). */
function nextCtr() {
  const n = Math.max(Date.now(), saved("ctr", 0) + 1);
  save("ctr", n);
  return n;
}

const call = <T>(at: Paired, path: "/hello" | "/sync", body: unknown) =>
  invoke<T>("sync_call", { url: url(at), id: at.id, key: at.key, ctr: nextCtr(), path, body });

/** The Mac paired with, looked for again: one found over Bonjour (by its name first) that proves it has
 *  this pairing's key, before anything else is sent to it. */
async function findAgain(p: Paired): Promise<Paired | null> {
  const found = await discover();
  for (const f of [...found.filter((x) => x.name === p.name), ...found.filter((x) => x.name !== p.name)]) {
    const at = { ...p, host: f.host, port: f.port };
    try {
      await call(at, "/hello", {});
      return at;
    } catch (e) {
      if (f.name === p.name && String(e).includes("not paired")) throw e;
    }
  }
  return null;
}

async function run() {
  const p = state.paired;
  if (!p) return;
  set({ busy: true });
  try {
    const lib = await library();
    const ledger = noted(lib.get());
    if (!ledger) throw new Error("!This tablet's sync records couldn't be read, so nothing was synced.");
    const sentAt = Date.now();
    const mine: Payload = {
      ...payload(ledger, itemsOf(lib.get().songs, lib.get().sets)),
      from: deviceName(),
      ...(state.last ? {} : { first: true as const }),
    };
    let reply: unknown;
    try {
      reply = await call(p, "/sync", mine);
    } catch (e) {
      if (String(e).includes("not paired")) throw e;
      // Not where it was: looked for again, and only used once it has shown it's the one paired with.
      const moved = await findAgain(p);
      if (!moved) throw new Error(`${p.name} isn't on this Wi-Fi, or Songloft isn't open on it.`, { cause: e });
      reply = await call(moved, "/sync", mine);
      save("paired", moved);
      set({ paired: moved });
    }
    const checked = checkPayload(reply);
    if (!checked) throw new Error("The computer's answer couldn't be read.");
    apply(lib, mine, checked.payload, sentAt);
    const last = Date.now();
    // The Mac counts from its side: what it sent is what this tablet received.
    const stats = { sent: checked.payload.stats?.received ?? 0, received: checked.payload.stats?.sent ?? 0 };
    save("last", last);
    save("stats", stats);
    save("fail", null);
    set({ last, ...stats, error: null, errAt: 0, busy: false, needsPairing: false });
  } catch (e) {
    const raw = String(e).replace(/^Error: /, "");
    const msg = raw.replace(/^!/, "");
    const forgotten = msg.includes("not paired");
    const error = forgotten ? FORGOTTEN : plain(msg, p);
    const at = Date.now();
    save("fail", { error, at });
    set({ busy: false, error, errAt: at, needsPairing: forgotten });
  }
}

/** The merged result, kept here: the library replaced, and the ledger matched to it so nothing is taken
 *  for a change. What changed here while the sync was under way is kept over it, and synced next. */
function apply(lib: Awaited<ReturnType<typeof library>>, sent: Payload, reply: Payload, sentAt: number) {
  const cur = lib.get();
  const before = noted(cur) ?? {};
  const { refused, late, now, ledger } = clientMerge(itemsOf(cur.songs, cur.sets), before, sent, reply, sentAt);
  if (refused.size) console.error(`sync: would remove many ${[...refused].join(", ")}; kept`);
  const next = libraryFrom(now, cur);
  lib.apply(next);
  settled(ledger, next);
  if (late) {
    window.clearTimeout(soon);
    soon = window.setTimeout(() => void syncNow(), 4000);
  }
}
