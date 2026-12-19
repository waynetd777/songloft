// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// What Songloft is running on, asked in one place so every screen answers the same way: which app it
// is (a Mac, a PC, Android, an iPhone or iPad, or the browser prototype), and what the screen is like
// (a phone's width, a finger rather than a mouse). Nothing else looks at the user agent or writes a
// media query in script: a screen that needs to differ by device asks here. The same two queries are
// the breakpoints in styles.css (600px and pointer: coarse); keep them in step.
import { useSyncExternalStore } from "react";

/** No page at all in the unit tests, which load the modules that import this one. */
const PAGE = typeof window !== "undefined";

/** Whether this is the Tauri app rather than the browser prototype. */
export const inApp = () => PAGE && "__TAURI_INTERNALS__" in window;

const UA = PAGE ? navigator.userAgent : "";
/** An iPad calls itself a Mac, but has touch. */
const TOUCH_MAC = PAGE && /Macintosh/.test(UA) && "ontouchend" in document;

/** The app this is: one of the four the same front end is built into, or the browser prototype. */
export type Platform = "mac" | "windows" | "android" | "ios" | "browser";
export const PLATFORM: Platform = !inApp()
  ? "browser"
  : /Android/.test(UA)
    ? "android"
    : /iPhone|iPad|iPod/.test(UA) || TOUCH_MAC
      ? "ios"
      : /Windows/.test(UA)
        ? "windows"
        : /Macintosh/.test(UA)
          ? "mac"
          : "browser";

/** Whether this is the Mac app. */
export const onMac = () => PLATFORM === "mac";
/** Whether this is the Windows app. */
export const onWindows = () => PLATFORM === "windows";
/** Whether this is the Android app, on a phone or a tablet. */
export const onAndroid = () => PLATFORM === "android";
/** Whether this is the app on an iPhone or iPad. */
export const onIOS = () => PLATFORM === "ios";

/** Whether this is the app on a computer (a Mac or a Windows PC): it keeps the daily backups, saves
 *  files where the save dialog says, updates itself, and is what phones and tablets sync with. */
export const onDesktop = () => onMac() || onWindows();
/** Whether this is the app on a phone or tablet (Android, an iPhone or an iPad): it syncs with a computer. */
export const onHandheld = () => onAndroid() || onIOS();

/** Tidying with Claude runs the Claude CLI, which only a computer has (the prototype's dev server too). */
export const canTidy = () => !onHandheld();

/** Whether a file picker filters by the types it's given. Android's and iOS's do, and know none of
 *  .songloft, .onsong, .backup or .cho, so they grey those files out (device.ts accepts). */
export const pickerKnowsTypes = () => !onHandheld() && !/Android/i.test(UA);

/** Windows' keys and words, in the app and in the prototype opened on a PC. */
export const WINDOWS = /Windows/.test(UA);
/** What the app's words call the computer it's on. */
export const MACHINE = WINDOWS ? "PC" : "Mac";
/** What the app's words call the phone or tablet it's on: a tablet is 600 across its narrow side, as
 *  Android counts it (MainActivity.kt turns those freely). */
export const HANDHELD = PAGE && Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet";

/** A phone's width (or a window as narrow): one column, the header on two rows, some controls in menus. */
export const PHONE = "(max-width: 600px)";
/** A finger rather than a mouse: bigger targets, no hover, a swipe changes song. */
export const TOUCH = "(pointer: coarse)";

export const isPhone = () => matchMedia(PHONE).matches;
export const isTouch = () => matchMedia(TOUCH).matches;
export const stillMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether a media query holds, kept current: a window resized, a tablet turned or put in a split view. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = matchMedia(query);
      m.addEventListener("change", changed);
      return () => m.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
}
export const usePhone = () => useMedia(PHONE);
export const useTouch = () => useMedia(TOUCH);

/** The Android app's own bridge (MainActivity.kt), for what the web view can't do. */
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
      /** A file written to the device's Downloads (share.ts); false when it couldn't be. */
      saveDownload?(name: string, mime: string, text: string): boolean;
      /** A file handed to Android's share sheet (share.ts); false when it couldn't be. */
      shareFile?(name: string, mime: string, text: string, title: string): boolean;
      keepAwake(on: boolean): void;
      lightBars(light: boolean): void;
      /** Sync: computers found over Bonjour, answered through songloftFound (syncClient.ts). With ask,
       *  Android 17's local network permission is asked for if need be; without, none is found. */
      discover?(id: string, ask: boolean): void;
    };
    songloftBack?: () => boolean;
    songloftFound?: (id: string, list: { name: string; host: string; port: number }[]) => void;
  }
}
