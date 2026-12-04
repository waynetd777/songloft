// Opening a link out of Songloft: in the app, through the opener plugin, so it opens in its own app (YouTube,
// Music) or the browser, not in Songloft's web view; in the browser prototype, in a new tab.
import { openUrl } from "@tauri-apps/plugin-opener";

/** Whether this is the Tauri app rather than the browser prototype. */
export const inApp = () => "__TAURI_INTERNALS__" in window;

/** On the Mac, the Music app opens Apple Music's links given as music://. */
const isMac = () => /Macintosh/.test(navigator.userAgent) && !("ontouchend" in document);

export function openLink(url: string) {
  if (!inApp()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const out = isMac() ? url.replace(/^https:\/\/music\.apple\.com\//, "music://music.apple.com/") : url;
  void openUrl(out).catch(() => openUrl(url));
}
