// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The song screen's play/pause button, for the recording Listen started: Music on the Mac (lib.rs's
// music_state, music_toggle and music_pause), whatever plays on Android (MainActivity's musicActive and
// mediaKey), Music on an iPhone or iPad (the plugin's music). It shows once Listen has been used, while the recording plays or is paused. Another song
// opened, the recording pauses, and Play then starts the new song's (as Listen did the last).
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { onIOS, onMac } from "./links";
import { storage } from "./storage";

export type PlayerState = "playing" | "paused" | null;

/** When Listen was last used, kept: Android can start the page again (after the screen sleeps, say), and
 *  the button should still be there. For six hours. */
const LISTENED = "songloft.listened";
const listenedLately = () => Date.now() - Number(storage.getItem(LISTENED) ?? 0) < 6 * 3600_000;
/** Android can't tell paused from stopped, and is slow to say music stopped or started: what this button
 *  last did, and when, is believed for a few seconds, and a pause it made is kept after that. */
let pressed: { play: boolean; at: number } | null = null;
/** The song the recording is of, and where Listen found it: kept, as the time is. */
export type Source = "apple" | "youtube";
const FOR = "songloft.listenedFor";
const listenedFor = (): { id: string; where: Source } | null => {
  try {
    return JSON.parse(storage.getItem(FOR) ?? "null") as { id: string; where: Source } | null;
  } catch {
    return null;
  }
};
const watchers = new Set<() => void>();

/** Listen was used (on the Mac, with Apple Music: YouTube plays in the browser, out of reach). */
export function listenedTo(id: string, where: Source) {
  pressed = null;
  try {
    storage.setItem(LISTENED, String(Date.now()));
    storage.setItem(FOR, JSON.stringify({ id, where }));
  } catch {
    // Storage full: the button shows until the page starts again.
  }
  watchers.forEach((w) => w());
}

/** Music on an iPhone or iPad: its state after the action. */
const ios = (action: "state" | "pause" | "toggle") =>
  invoke<{ state: string }>("plugin:songloft-native|music", { action })
    .then((r) => r.state)
    .catch(() => "off");

async function read(): Promise<PlayerState> {
  const android = window.SongloftAndroid;
  if (android?.musicActive) {
    if (pressed && Date.now() - pressed.at < 4000) return pressed.play ? "playing" : "paused";
    if (android.musicActive()) {
      pressed = null;
      return "playing";
    }
    return pressed && !pressed.play ? "paused" : null;
  }
  if (onIOS()) {
    const r = await ios("state");
    return r === "playing" ? "playing" : r === "paused" ? "paused" : null;
  }
  if (!onMac()) return null;
  const s = await invoke<string>("music_state").catch(() => "off");
  return s === "playing" ? "playing" : s === "paused" ? "paused" : null;
}

async function pause() {
  const android = window.SongloftAndroid;
  if (android?.mediaKey) {
    android.mediaKey(false);
    pressed = { play: false, at: Date.now() };
  } else if (onIOS()) await ios("pause");
  else if (onMac()) await invoke("music_pause").catch(() => {});
}

/** The button's state and its press, on the song `id` open; `listen` starts a song's recording afresh. */
export function usePlayer(id: string, listen: (where: Source) => void) {
  const [state, setState] = useState<PlayerState>(null);
  const [on, setOn] = useState(listenedLately);
  useEffect(() => {
    const w = () => setOn(true);
    watchers.add(w);
    return () => void watchers.delete(w);
  }, []);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const tick = () => {
      if (document.visibilityState === "visible") void read().then((s) => live && setState(s));
    };
    tick();
    const t = window.setInterval(tick, 2000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      live = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [on]);
  // Another song opened: the last one's recording pauses.
  useEffect(() => {
    const was = listenedFor();
    if (!was || was.id === id) return;
    void read().then((s) => {
      if (s !== "playing") return;
      void pause();
      setState("paused");
    });
  }, [id]);
  const flip = async () => {
    const was = listenedFor();
    // Paused on another song's recording: this song's is found and started.
    if (state !== "playing" && was && was.id !== id) {
      listen(was.where);
      if (window.SongloftAndroid?.mediaKey) pressed = { play: true, at: Date.now() };
      setState("playing");
      return;
    }
    const next = state === "playing" ? "paused" : "playing";
    const android = window.SongloftAndroid;
    if (android?.mediaKey) {
      android.mediaKey(next === "playing");
      pressed = { play: next === "playing", at: Date.now() };
    } else if (onIOS()) await ios("toggle");
    else if (onMac()) await invoke("music_toggle").catch(() => {});
    setState(next);
  };
  return { state, flip };
}
