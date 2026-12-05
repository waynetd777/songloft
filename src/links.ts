// Opening a link out of Songloft: in the app, through the opener plugin, so it opens in its own app (YouTube,
// Music) or the browser, not in Songloft's web view; in the browser prototype, in a new tab.
import { openUrl } from "@tauri-apps/plugin-opener";

/** Whether this is the Tauri app rather than the browser prototype. */
export const inApp = () => "__TAURI_INTERNALS__" in window;

/** Whether this is the app on a tablet (Android, or an iPad, which calls itself a Mac but has touch). */
export const onTablet = () => inApp() && (/Android/.test(navigator.userAgent) || "ontouchend" in document);

/** Tidying runs the Claude CLI, which only the Mac has. */
export const canTidy = () => !onTablet();

/** Whether this is the Mac app. */
export const onMac = () => inApp() && isMac();

/** On the Mac, the Music app opens Apple Music's links given as music://. */
const isMac = () => /Macintosh/.test(navigator.userAgent) && !("ontouchend" in document);

/** The Android app's own bridge (MainActivity.kt), for what a link can't do. */
declare global {
  interface Window {
    SongloftAndroid?: {
      mediaSearch(pkg: string, query: string): boolean;
      keepAwake(on: boolean): void;
      lightBars(light: boolean): void;
    };
    songloftBack?: () => boolean;
  }
}

/** Find a song in Apple Music. Its Android app drops a search link's term, so there it's asked directly,
 *  by title only: it opens its best match, and a writer's name (a hymn's, often) can leave it none. */
export function appleMusicSearch(title: string, query: string) {
  if (window.SongloftAndroid?.mediaSearch("com.apple.android.music", title)) return;
  openLink(`https://music.apple.com/search?term=${encodeURIComponent(query)}`);
}

export function openLink(url: string) {
  if (!inApp()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const out = isMac() ? url.replace(/^https:\/\/music\.apple\.com\//, "music://music.apple.com/") : url;
  void openUrl(out).catch(() => openUrl(url));
}
