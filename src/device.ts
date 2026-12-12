// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// What the app asks of the device it runs on: keeping the screen on, the colour of Android's bars, and
// Android's Back. On the Mac through Rust commands, on Android through MainActivity's bridge, on an
// iPhone or iPad through the songloft-native plugin; in the browser prototype these do nothing.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp, onDesktop, onIOS, onMac, onWindows, pickerKnowsTypes } from "./platform";

/** Keep the screen (and the Mac) awake, or let it sleep again. On Android and iOS the screen stays on
 *  the whole time Songloft is in front (it lapses when another app is), so it never sleeps mid-use. */
const awakeOnIOS = () => void invoke("plugin:songloft-native|keep_awake", { on: true }).catch(() => {});
export function keepAwake(on: boolean) {
  if (window.SongloftAndroid) window.SongloftAndroid.keepAwake(true);
  else if (onIOS()) awakeOnIOS();
  else if (inApp()) void invoke("keep_awake", { on }).catch(() => {});
}
window.SongloftAndroid?.keepAwake(true);
if (onIOS()) awakeOnIOS();

/** Dark icons in Android's status and navigation bars over the light theme, light ones over dark (on an
 *  iPhone or iPad the status bar too, with iOS's own keyboard and sheets); on
 *  Windows, the window's title bar in the theme's colours. */
export function barsFor(theme: "light" | "dark") {
  window.SongloftAndroid?.lightBars(theme === "light");
  if (onIOS()) void invoke("plugin:songloft-native|bars", { light: theme === "light" }).catch(() => {});
  if (onWindows())
    void getCurrentWindow()
      .setTheme(theme)
      .catch(() => {});
}

// Things Back closes, as Esc does: the song list's drawer, a menu, a dialog or popover, help, full screen.
const OPEN = ".rail.open, [role=dialog], [role=menu], .popover, .app.helping, body.stage";

/** Android's Back (MainActivity.kt): close what's open, as Esc would, and say whether anything was. */
window.songloftBack = () => {
  if (!document.querySelector(OPEN)) return false;
  const at = (document.activeElement as HTMLElement | null) ?? document.body;
  at.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  return true;
};

/** Full screen for the stage: the Mac or Windows window's own (which hides the traffic lights or the title bar),
 *  or the browser's. Android's app already fills the screen, and so does an iPhone's or iPad's: the web
 *  view's own full screen there says "localhost is in full screen" and lays its × over the title. */
export function fullScreen(on: boolean) {
  if (onIOS()) return;
  if (onDesktop()) {
    void getCurrentWindow()
      .setFullscreen(on)
      .catch(() => {});
  } else if (on) {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

// The Mac and Windows apps have no title bar: the Mac's traffic lights sit over the rail, Windows'
// buttons are the page's own (WindowControls.tsx), and the empty parts of the headers move the
// window as a title bar would (a double click zooms it). On Windows the strip above the song, kept
// clear for those buttons, moves it too.
const DRAG =
  ".rail-top, .brand, .song-head, .title-block, .title-block > div, .song-head h1, .song-head .by, .song-head .by > span, .song-head .controls";
if (onMac() || onWindows()) {
  document.documentElement.classList.add(onMac() ? "mac" : "win");
  const drag = onMac() ? DRAG : `${DRAG}, .main, .help-tray, .help-head`;
  window.addEventListener("mousedown", (e) => {
    const t = e.target as Element;
    if (e.button !== 0 || !t.matches?.(drag) || t.closest("[contenteditable=plaintext-only], [contenteditable=true]")) return;
    // On Windows only the top of the main pane and the help tray is the title strip.
    if (!onMac() && t.matches(".main, .help-tray") && e.clientY > 32) return;
    e.preventDefault();
    const w = getCurrentWindow();
    void (e.detail === 2 ? w.toggleMaximize() : w.startDragging()).catch(() => {});
  });
}

/** A file input's accept list, except on Android and iOS: their pickers filter by type and know none of
 *  .songloft, .onsong, .backup or .cho, so they grey those files out. The file is checked once read. */
export function accepts(list: string): string | undefined {
  return pickerKnowsTypes() ? list : undefined;
}
