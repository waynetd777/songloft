// What the app asks of the device it runs on: keeping the screen on, the colour of Android's bars, and
// Android's Back. On the Mac through Rust commands, on Android through MainActivity's bridge; in the
// browser prototype these do nothing.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp, onMac } from "./links";

/** Keep the screen (and the Mac) awake, or let it sleep again. On Android the screen stays on the whole
 *  time Songloft is in front (the window's flag lapses when another app is), so it never sleeps mid-use. */
export function keepAwake(on: boolean) {
  if (window.SongloftAndroid) window.SongloftAndroid.keepAwake(true);
  else if (inApp()) void invoke("keep_awake", { on }).catch(() => {});
}
window.SongloftAndroid?.keepAwake(true);

/** Dark icons in Android's status and navigation bars over the light theme, light ones over dark. */
export function barsFor(theme: "light" | "dark") {
  window.SongloftAndroid?.lightBars(theme === "light");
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

/** Full screen for the stage: the Mac window's own (which hides the traffic lights over the page),
 *  or the browser's. Android's app already fills the screen. */
export function fullScreen(on: boolean) {
  if (onMac()) {
    void getCurrentWindow()
      .setFullscreen(on)
      .catch(() => {});
  } else if (on) {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

// The Mac app has no title bar: the traffic lights sit over the rail, and the empty parts of the
// headers move the window as a title bar would (a double click zooms it).
const DRAG =
  ".rail-top, .brand, .song-head, .title-block, .title-block > div, .song-head h1, .song-head .by, .song-head .by > span, .song-head .controls";
if (onMac()) {
  document.documentElement.classList.add("mac");
  window.addEventListener("mousedown", (e) => {
    const t = e.target as Element;
    if (e.button !== 0 || !t.matches?.(DRAG) || t.closest("[contenteditable=plaintext-only], [contenteditable=true]")) return;
    e.preventDefault();
    const w = getCurrentWindow();
    void (e.detail === 2 ? w.toggleMaximize() : w.startDragging()).catch(() => {});
  });
}

/** A file input's accept list, except on Android: its picker filters by MIME type and knows none of
 *  .songloft, .onsong, .backup or .cho, so it greys those files out. The file is checked once read. */
export function accepts(list: string): string | undefined {
  return window.SongloftAndroid || /Android/i.test(navigator.userAgent) ? undefined : list;
}
