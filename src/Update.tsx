// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Updates on a Mac or a PC: the app looks at its latest GitHub release a little after it opens and
// once a day (tauri.conf.json, plugins.updater), and offers a newer version with its notes: Install
// and restart, Later, or Skip this version. It never asks while a song is on the stage or another
// dialog is open: it waits and tries again. Check for updates in the help tray's foot asks now, and
// says so when there's nothing newer. Tablets and phones are updated by installing a new build.

import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import { render } from "./Help";
import { onDesktop } from "./platform";
import { settled, storage } from "./storage";
import { Dialog, overlayOpen } from "./ui";

type Found = import("@tauri-apps/plugin-updater").Update;
type Shown =
  | { kind: "checking" }
  | { kind: "message"; title: string; text: string }
  | { kind: "offer"; update: Found; progress?: { got: number; total?: number; stage: "downloading" | "installing" } };

const SKIP = "songloft.update.skip";
const FIRST = 20_000;
const DAILY = 24 * 60 * 60 * 1000;
const BUSY_RETRY = 10 * 60 * 1000;

/** Whether this copy can update itself: a release build of the Mac or Windows app. */
export const canUpdate = () => onDesktop() && import.meta.env.PROD;

let ask: (() => void) | null = null;
/** Check for updates now, and say what was found (the help tray's foot). */
export const checkForUpdates = () => ask?.();

const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;

/** A release's notes, written like the guide: paragraphs, - lists, **bold**, and a heading as a line
 *  that's all bold or starts with #. */
function notes(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let lines: string[] = [];
  const flush = () => {
    if (lines.length) out.push(<div key={out.length}>{render(lines)}</div>);
    lines = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const head = /^#+\s+(.+)$/.exec(line) ?? /^\*\*([^*]+)\*\*:?$/.exec(line);
    if (!head) {
      lines.push(line.replace(/^[*•]\s+/, "- "));
      continue;
    }
    flush();
    out.push(<h3 key={out.length}>{head[1]}</h3>);
  }
  flush();
  return out;
}

export function UpdateDialog() {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!canUpdate()) return;
    let timer = 0;
    let gone = false;
    const look = async (asked: boolean) => {
      if (asked) setShown({ kind: "checking" });
      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        const update = await check({ timeout: 30_000 });
        if (gone) return;
        if (!update) {
          if (asked)
            setShown({ kind: "message", title: "Songloft is up to date", text: `You have the latest version, ${__APP_VERSION__}.` });
          return;
        }
        if (!asked && storage.getItem(SKIP) === update.version) return;
        setShown((cur) => (asked || !cur ? { kind: "offer", update } : cur));
      } catch (e) {
        console.warn("update check failed", e);
        if (asked && !gone)
          setShown({
            kind: "message",
            title: "Couldn't check for updates",
            text: "Songloft couldn't reach its releases on GitHub. Check your connection and try again.",
          });
      }
    };
    // Never over a song that's playing or another dialog, nor behind another app: wait and try again.
    const auto = () => {
      const busy = document.body.classList.contains("stage") || overlayOpen() || !document.hasFocus();
      if (!busy) void look(false);
      timer = window.setTimeout(auto, busy ? BUSY_RETRY : DAILY);
    };
    timer = window.setTimeout(auto, FIRST);
    ask = () => void look(true);
    // Check for Updates… in the Mac's app menu (lib.rs).
    const menu = import("@tauri-apps/api/event").then(({ listen }) => listen("menu-check-updates", () => ask?.()));
    return () => {
      gone = true;
      ask = null;
      void menu.then((un) => un());
      window.clearTimeout(timer);
    };
  }, []);

  if (!shown) return null;
  const close = () => setShown(null);

  if (shown.kind === "checking")
    return (
      <Dialog title="Checking for updates…" className="confirm update" onClose={close}>
        <div className="dialog-body" role="status">
          Looking at the latest release.
        </div>
      </Dialog>
    );

  if (shown.kind === "message")
    return (
      <Dialog
        title={shown.title}
        className="confirm update"
        onClose={close}
        foot={
          <button className="btn" data-autofocus onClick={close}>
            OK
          </button>
        }
      >
        <div className="dialog-body">{shown.text}</div>
      </Dialog>
    );

  const { update, progress } = shown;
  const install = async () => {
    setShown({ kind: "offer", update, progress: { got: 0, stage: "downloading" } });
    try {
      let got = 0;
      let total: number | undefined;
      await update.download((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? undefined;
        if (e.event === "Progress") got += e.data.chunkLength;
        setShown({ kind: "offer", update, progress: { got, total, stage: e.event === "Finished" ? "installing" : "downloading" } });
      });
      setShown({ kind: "offer", update, progress: { got, total, stage: "installing" } });
      // Every change is on disk before the app is replaced and started again.
      await settled();
      await invoke("before_update").catch(() => {});
      await update.install();
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      console.warn("update failed", e);
      setShown({
        kind: "message",
        title: "The update didn't install",
        text: "Songloft is unchanged and your songs are safe. Try again later, or download the new version from the website.",
      });
    }
  };
  const date = update.date ? new Date(update.date.replace(" ", "T").replace(/ ?\+00:00:00$/, "Z")) : null;
  const released =
    date && !isNaN(+date) ? `, released ${date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}` : "";
  const pct = progress?.total ? Math.min(100, (progress.got / progress.total) * 100) : null;
  return (
    <Dialog
      title={`Songloft ${update.version} is available`}
      className="confirm update"
      // While it downloads there's nothing to dismiss: closing wouldn't stop it.
      onClose={() => !progress && close()}
      foot={
        progress ? (
          <span className="note">Your songs are saved before it restarts.</span>
        ) : (
          <>
            <button
              className="btn ghost update-skip"
              onClick={() => {
                storage.setItem(SKIP, update.version);
                close();
              }}
            >
              Skip this version
            </button>
            <button className="btn ghost" onClick={close}>
              Later
            </button>
            <button className="btn" data-autofocus onClick={() => void install()}>
              Install and restart
            </button>
          </>
        )
      }
    >
      <div className="dialog-body">
        <p className="update-have">
          You have {update.currentVersion}
          {released}.
        </p>
        {update.body?.trim() && <div className="update-notes">{notes(update.body.trim())}</div>}
        {progress && (
          <div className="update-progress">
            <div
              className={`update-bar${pct === null ? " busy" : ""}`}
              role="progressbar"
              aria-label="Update"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct === null ? undefined : Math.round(pct)}
            >
              <i style={pct === null ? undefined : { width: `${pct}%` }} />
            </div>
            <span role="status">
              {progress.stage === "installing"
                ? "Installing…"
                : progress.total
                  ? `Downloading… ${mb(progress.got)} of ${mb(progress.total)}`
                  : "Downloading…"}
            </span>
          </div>
        )}
      </div>
    </Dialog>
  );
}
