// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The splash index.html paints before the app starts, faded out once the first screen is there. In
// the apps only: the browser prototype goes straight to the app.
import { inApp } from "./platform";

/** Long enough that a fast start reads as an opening, not a flicker. */
const MIN_MS = 900;
const shownAt = performance.now();

export function hideSplash() {
  const el = document.getElementById("splash");
  if (!el || el.dataset.going) return;
  if (!inApp()) {
    el.remove();
    return;
  }
  el.dataset.going = "1";
  setTimeout(
    () => {
      el.classList.add("gone");
      setTimeout(() => el.remove(), 300);
    },
    Math.max(0, MIN_MS - (performance.now() - shownAt)),
  );
}
