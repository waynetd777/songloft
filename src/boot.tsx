// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import "./device";
import { hideSplash } from "./splash";
import { inApp, onDesktop, onHandheld } from "./platform";
import { hostSync } from "./syncHost";
import { startSync } from "./syncClient";
import { DialogHost, Tips } from "./ui";

// The app, once its files are read (main.tsx).

// In the app, right-click gives the web view's own menu (Reload, and Inspect in a debug build) unless
// stopped. The app's own menus (a route stop's) still open, and text fields and selected words keep
// Cut, Copy and Paste.
if (inApp())
  document.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element).closest("input, textarea, [contenteditable]:not([contenteditable=false])") && !getSelection()?.toString())
      e.preventDefault();
  });

// WebKit (Safari, and Tauri on the Mac) tabs only to text fields unless a control asks for the focus,
// so every button, select and link is given tabindex 0 and the whole app works from the keyboard.
const TABBABLE = "button:not([tabindex]), select:not([tabindex]), summary:not([tabindex]), a[href]:not([tabindex])";
const tabbable = (root: ParentNode) => root.querySelectorAll(TABBABLE).forEach((el) => el.setAttribute("tabindex", "0"));
new MutationObserver((changes) => {
  for (const c of changes)
    c.addedNodes.forEach((n) => n instanceof Element && (n.matches(TABBABLE) ? n.setAttribute("tabindex", "0") : tabbable(n)));
}).observe(document.body, { childList: true, subtree: true });

// Sync: the computer answers its tablets; a tablet syncs with its computer.
if (onDesktop()) hostSync();
else if (onHandheld()) startSync();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DialogHost>
      <App />
      <Tips />
    </DialogHost>
  </StrictMode>,
);

// The first screen has drawn after two frames; then the splash goes.
requestAnimationFrame(() => requestAnimationFrame(hideSplash));
