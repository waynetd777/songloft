// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Opening a link out of Songloft: in the app, through the opener plugin, so it opens in its own app (YouTube,
// Music) or the browser, not in Songloft's web view; in the browser prototype, in a new tab.
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

/** Whether this is the Tauri app rather than the browser prototype. */
export const inApp = () => "__TAURI_INTERNALS__" in window;

/** Whether this is the app on a tablet (Android, or an iPad, which calls itself a Mac but has touch). */
export const onTablet = () => inApp() && (/Android/.test(navigator.userAgent) || "ontouchend" in document);

/** Whether this is the app on an iPhone or iPad (an iPad calls itself a Mac but has touch). */
export const onIOS = () =>
  inApp() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && "ontouchend" in document));

/** Tidying runs the Claude CLI, which only a computer has. */
export const canTidy = () => !onTablet();

/** Whether this is the Mac app. */
export const onMac = () => inApp() && isMac();

/** Whether this is the Windows app. */
export const onWindows = () => inApp() && isWindows();

/** Whether this is the app on a computer (a Mac or a Windows PC): it keeps the daily backups, saves
 *  files where the save dialog says, and is what tablets and phones sync with. */
export const onDesktop = () => onMac() || onWindows();

const isWindows = () => /Windows/.test(navigator.userAgent);

/** What the app's words call the computer it's on. */
export const MACHINE = isWindows() ? "PC" : "Mac";

const MODS: Record<string, string> = { "⌃": "Ctrl", "⌘": "Ctrl", "⌥": "Alt", "⇧": "Shift" };
const ORDER = ["Ctrl", "Alt", "Shift"];
const NAMES: Record<string, string> = { "+": "Plus", "−": "Minus", "↩": "Enter" };

/** A shortcut as it's written for the Mac ("⇧⌘Z", "⌘+", "⌘Enter"), in Windows' words there
 *  ("Ctrl+Shift+Z", "Ctrl+Plus", "Ctrl+Enter"); unchanged anywhere else. Text around it is left alone. */
export function shortcut(s: string): string {
  if (!isWindows()) return s;
  return s.replace(/([⌃⌥⇧⌘]+)(Enter|[^\s)·,.;:⌃⌥⇧⌘-])?/g, (_, mods: string, key?: string) => {
    const names = ORDER.filter((n) => [...mods].some((m) => MODS[m] === n));
    return [...names, ...(key ? [NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key)] : [])].join("+");
  });
}

/** On the Mac, the Music app opens Apple Music's links given as music://. */
const isMac = () => /Macintosh/.test(navigator.userAgent) && !("ontouchend" in document);

/** The Android app's own bridge (MainActivity.kt), for what a link can't do. */
declare global {
  interface Window {
    SongloftAndroid?: {
      mediaSearch(pkg: string, query: string): boolean;
      /** A link opened in the app given, not the browser; false when it isn't there. */
      openIn?(pkg: string, url: string): boolean;
      /** The app started on the song, through notification access; false without it. */
      playIn?(pkg: string, url: string): boolean;
      playAccess?(): boolean;
      askPlayAccess?(): void;
      /** The play/pause button (player.ts): whether music is playing, and the play/pause key. */
      musicActive?(): boolean;
      mediaKey?(play: boolean): void;
      /** A file written to the tablet's Downloads (share.ts); false when it couldn't be. */
      saveDownload?(name: string, mime: string, text: string): boolean;
      keepAwake(on: boolean): void;
      lightBars(light: boolean): void;
      /** Sync: Macs found over Bonjour, answered through songloftFound (syncClient.ts). */
      discover?(id: string): void;
    };
    songloftBack?: () => boolean;
    songloftFound?: (id: string, list: { name: string; host: string; port: number }[]) => void;
  }
}

/** Find a song in Apple Music, by the artist named. Its apps drop a search link's term, so the song is
 *  looked up first (web.rs's apple_music_song). On the Mac it's played in Music, from the library if it's
 *  there (lib.rs's music_play); on Android Apple Music is started on it, given notification access
 *  (MainActivity's playIn), or else its page opens there; on an iPhone or iPad it plays in Music, from the
 *  library or by its Apple Music id (the plugin's playSong), or else its page opens. Not found: Android's
 *  Apple Music is asked for the title (it opens its best match), the others search. */
export async function appleMusicSearch(title: string, artist: string) {
  const android = window.SongloftAndroid;
  // The store is the region's: en-ZA's is za.
  const country = /-([A-Za-z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] ?? "us";
  const lookUp = () => invoke<{ url: string; name: string } | null>("apple_music_song", { title, artist, country }).catch(() => null);
  if (android) {
    const found = await lookUp();
    if (found && android.playIn?.("com.apple.android.music", found.url)) return;
    if (found && android.openIn?.("com.apple.android.music", found.url)) return;
    if (android.mediaSearch("com.apple.android.music", title)) return;
  } else if (onIOS()) {
    const found = await lookUp();
    const storeId = found ? /\/(\d+)(?:[?#]|$)/.exec(found.url)?.[1] : undefined;
    const r = await invoke<{ how: string }>("plugin:songloft-native|play_song", { title, artist, storeId }).catch(() => null);
    if (r && r.how !== "none") return;
    if (found) return openLink(found.url);
  } else if (onMac()) {
    const play = (url = "", name = "") => invoke<string>("music_play", { title, artist, url, name }).catch(() => "none");
    if ((await play()) !== "none") return;
    const found = await lookUp();
    if (found && (await play(found.url, found.name)) !== "none") return;
    if (found) return openLink(found.url);
  }
  const query = [title, artist].filter(Boolean).join(" ");
  openLink(`https://music.apple.com/search?term=${encodeURIComponent(query)}`);
}

export function openLink(url: string) {
  if (!inApp()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const out = isMac() ? url.replace(/^https:\/\/music\.apple\.com\//, "music://music.apple.com/") : url;
  void openUrl(out)
    .catch(() => openUrl(url))
    .catch((e: unknown) => console.error("open link", e));
}

/** Android: whether Listen can start songs in Apple Music by itself (it needs notification access), and
 *  the settings to give it. */
export const canStartSongs = () => window.SongloftAndroid?.playAccess?.() ?? true;
export const askToStartSongs = () => window.SongloftAndroid?.askPlayAccess?.();
