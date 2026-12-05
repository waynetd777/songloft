// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The first thing run: the app's files are read (storage.ts) before any module that keeps settings or
// the library is loaded, so none of them reads a stale copy; then the app starts (boot.tsx).
import { openStorage } from "./storage";

void openStorage().then(
  () => import("./boot"),
  (e: unknown) => {
    // Said in place of the splash: nothing has been changed, and the next start reads them again.
    const p = document.createElement("p");
    p.setAttribute("role", "alert");
    p.style.cssText =
      "position:fixed;inset:0;z-index:9999;margin:0;padding:15vh 10vw;font:17px/1.5 system-ui;background:#121417;color:#f2f2ef";
    p.textContent = `Songloft couldn't read its library files, so it hasn't started. Your songs haven't been changed. Quit Songloft and open it again. (${String(e)})`;
    document.body.append(p);
  },
);
