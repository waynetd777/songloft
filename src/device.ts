// What the app asks of the device it runs on: keeping the screen on, the colour of Android's bars, and
// Android's Back. On the Mac through Rust commands, on Android through MainActivity's bridge; in the
// browser prototype these do nothing.
import { invoke } from "@tauri-apps/api/core";
import { inApp } from "./links";

/** Keep the screen (and the Mac) awake, or let it sleep again. */
export function keepAwake(on: boolean) {
  if (window.SongloftAndroid) window.SongloftAndroid.keepAwake(on);
  else if (inApp()) void invoke("keep_awake", { on }).catch(() => {});
}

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
