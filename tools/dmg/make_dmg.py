#!/usr/bin/env python3
# Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.
"""Packs the release build into a DMG laid out like other Mac installers: the app on the left,
an arrow to Applications on the right, on a background in the product page's look: its mark, name,
a route and a hint. As two-edged-sword's.

    python3 tools/dmg/make_dmg.py        # after make app; writes the DMG next to the .app bundle

Finder lays out the window, so the first run asks to let the terminal control Finder.
"""

import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
APP = ROOT / "src-tauri/target/release/bundle/macos/Songloft.app"
OUT = ROOT / "src-tauri/target/release/bundle/dmg/Songloft.dmg"
VOLUME = "Songloft"
W, H = 660, 400
# The icons' centres, level with the background's arrow (background.html .arrow, at 230).
ICON_Y = 230


def run(*cmd, **kw):
    return subprocess.run(cmd, check=True, text=True, capture_output=True, **kw).stdout


def background(tmp: Path) -> Path:
    """background.tiff, at 1x and 2x so it's sharp on Retina screens."""
    page = tmp / "background.html"
    shutil.copy(HERE / "background.html", page)
    # The page uses the site's fonts, at the same path as in site/.
    shutil.copytree(ROOT / "site/fonts", tmp / "fonts")
    pngs = []
    for scale in (1, 2):
        png = tmp / f"background@{scale}x.png"
        run("swift", str(HERE / "snapshot.swift"), str(page), str(png), str(W), str(H), str(scale))
        pngs.append(str(png))
    tiff = tmp / "background.tiff"
    run("tiffutil", "-cathidpicheck", *pngs, "-out", str(tiff))
    return tiff


LAYOUT = """
tell application "Finder"
  tell disk "{volume}"
    open
    set w to container window
    set current view of w to icon view
    set toolbar visible of w to false
    set statusbar visible of w to false
    set pathbar visible of w to false
    set sidebar width of w to 0
    delay 1
    set the bounds of w to {{200, 120, {right}, {bottom}}}
    set o to the icon view options of w
    set arrangement of o to not arranged
    set icon size of o to 112
    set text size of o to 13
    set background picture of o to file ".background:background.tiff"
    set position of item "{app}" of w to {{165, {y}}}
    set position of item "Applications" of w to {{495, {y}}}
    set extension hidden of item "{app}" of w to true
    -- macOS 27's Finder draws the hidden items too, flags and all, and moves the icons down to make room
    -- for them: they're put out of the window's sight.
    repeat with n in {{".background", ".fseventsd", ".VolumeIcon.icns"}}
      try
        set position of item n of w to {{{x_out}, 160}}
      end try
    end repeat
    set the bounds of w to {{200, 120, {right}, {bottom}}}
    update without registering applications
    delay 2
    close
  end tell
end tell
"""


def main():
    if not APP.is_dir():
        sys.exit(f"no app at {APP.relative_to(ROOT)}: run make app first")
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        stage = tmp / "stage"
        stage.mkdir()
        run("ditto", str(APP), str(stage / APP.name))
        os.symlink("/Applications", stage / "Applications")
        (stage / ".background").mkdir()
        shutil.copy(background(tmp), stage / ".background/background.tiff")
        shutil.copy(APP / "Contents/Resources/icon.icns", stage / ".VolumeIcon.icns")
        rw = tmp / "rw.dmg"
        run(
            "hdiutil",
            "create",
            "-volname",
            VOLUME,
            "-srcfolder",
            str(stage),
            "-fs",
            "HFS+",
            "-format",
            "UDRW",
            "-ov",
            str(rw),
        )
        # Detach anything left mounted under the same name, or Finder lays out the wrong window.
        if Path(f"/Volumes/{VOLUME}").exists():
            subprocess.run(["hdiutil", "detach", f"/Volumes/{VOLUME}", "-force"], capture_output=True, check=False)
        dev = run("hdiutil", "attach", "-readwrite", "-noverify", "-noautoopen", str(rw)).split()[0]
        try:
            mount = Path(f"/Volumes/{VOLUME}")
            run("SetFile", "-a", "C", str(mount))
            # Hidden by their flag as well as their dot, and the app's .app hidden (unless the viewer shows
            # every extension): macOS 27's Finder shows dot-named items in a disk image's window.
            for item in (".background", ".VolumeIcon.icns", ".fseventsd"):
                if (mount / item).exists():
                    run("SetFile", "-a", "V", str(mount / item))
            run("SetFile", "-a", "E", str(mount / APP.name))
            time.sleep(1)
            run(
                "osascript",
                "-e",
                LAYOUT.format(volume=VOLUME, app=APP.name, right=200 + W, bottom=120 + H + 28, y=ICON_Y, x_out=W + 400),
            )
            # macOS 27's Finder, laying the window out, takes the disk's own icon away (the file and the flag
            # on the disk that says it has one): it's put back once Finder has finished.
            icon = mount / ".VolumeIcon.icns"
            if not icon.exists():
                shutil.copy(APP / "Contents/Resources/icon.icns", icon)
                run("SetFile", "-a", "V", str(icon))
            run("SetFile", "-a", "C", str(mount))
            run("sync")
        finally:
            run("hdiutil", "detach", dev)
        OUT.parent.mkdir(parents=True, exist_ok=True)
        # LZMA (ULMO, macOS 10.15 and later; the app needs 13): smaller than with zlib.
        run("hdiutil", "convert", str(rw), "-format", "ULMO", "-ov", "-o", str(OUT))
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
