// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The main window's own minimise, maximise and close buttons on Windows, where it has no native
// title bar (src-tauri/src/lib.rs, setup). They sit at the top right, where Windows puts its own,
// as wide as those, in a strip kept clear above the song (styles.css, .win), over every screen and
// dialog; not on the stage, which is full screen. Close goes through the window's close request,
// the same path as the native X. Nothing renders on a Mac, which keeps its traffic lights, or on a
// tablet or phone.
//
// Windows 11 offers its snap layouts over the maximise button only to a window that answers the
// system's hit-test there, which the page can't: src-tauri/src/snap_win.rs puts a window of its own
// over the button, told where it is here, reports when the pointer is on it (the page gets no hover
// of its own there) and does the click.

import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { onWindows } from "./platform";

const Glyph = ({ d }: { d: string }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" shapeRendering="crispEdges">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1" />
  </svg>
);

/** Where the maximise button is, in the window's physical pixels (null: not shown), for snap_win.rs. */
const maxButton = (rect: [number, number, number, number] | null) => invoke("window_max_button", { rect }).catch(() => {});

export function WindowControls() {
  const [maximised, setMaximised] = useState(false);
  const [hover, setHover] = useState(false);
  const max = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!onWindows()) return;
    const w = getCurrentWindow();
    // The snap-layout window goes over the button, in the window's physical pixels.
    const place = () => {
      const b = max.current?.getBoundingClientRect();
      const r = window.devicePixelRatio || 1;
      void maxButton(b ? [Math.round(b.left * r), Math.round(b.top * r), Math.round(b.width * r), Math.round(b.height * r)] : null);
    };
    const read = () => {
      void w.isMaximized().then(setMaximised, () => {});
      place();
    };
    read();
    window.addEventListener("resize", read);
    // The button's own size changes too (the page's zoom) without the window's.
    const sized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (max.current) sized?.observe(max.current);
    const off = [w.onResized(read), w.onScaleChanged(read), listen<boolean>("window-controls-hover", (e) => setHover(e.payload))].map((o) =>
      o.catch(() => () => {}),
    );
    return () => {
      sized?.disconnect();
      window.removeEventListener("resize", read);
      off.forEach((o) => void o.then((f) => f()));
      void maxButton(null);
    };
  }, []);
  if (!onWindows()) return null;
  const w = () => getCurrentWindow();
  return (
    <div className="winctl" role="group" aria-label="Window">
      <button type="button" tabIndex={-1} title="Minimise" aria-label="Minimise" onClick={() => void w().minimize()}>
        <Glyph d="M0 5.5h10" />
      </button>
      <button
        ref={max}
        type="button"
        tabIndex={-1}
        className={hover ? "hover" : undefined}
        title={maximised ? "Restore" : "Maximise"}
        aria-label={maximised ? "Restore" : "Maximise"}
        onClick={() => void w().toggleMaximize()}
      >
        {maximised ? <Glyph d="M0.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" /> : <Glyph d="M0.5 0.5h9v9h-9z" />}
      </button>
      <button type="button" tabIndex={-1} className="close" title="Close" aria-label="Close" onClick={() => void w().close()}>
        <Glyph d="M0 0l10 10M10 0L0 10" />
      </button>
    </div>
  );
}
