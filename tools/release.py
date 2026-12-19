# Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

"""Publishes a release in one go: bumps the version (tools/bump_version.py, once the current one
has a release), builds the Mac app and its disk image, has Apple notarise both and staples the
tickets (tools/notarize.py), commits the bump as "Songloft <version>",
pushes, and creates the GitHub release with the disk image, the signed update package and latest.json
(what installed copies read to update themselves; tools/update_files.py). The Windows installer is
built, signed and added, with its entry in latest.json, by .github/workflows/windows-release.yml
when the release is published. Then installs the app in
/Applications (not with INSTALL=0).

    make release NOTES="What's new"
    make release NOTES="…" INSTALL=0      # without installing it here
    make release NOTES="…" DRY_RUN=1      # print the steps, change nothing

Refuses to start without NOTES, without signing.local's Developer ID certificate and notarytool
profile, or while the working tree has changes other than a bump left by an earlier try, so what's
released is what's committed. After a failure, run it again: a version with no release yet is kept,
so it carries on with the same one.
"""

import json
import os
import shlex
import subprocess
import sys
from pathlib import Path

from bump_version import released

ROOT = Path(__file__).resolve().parent.parent
NAME = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text(encoding="utf-8"))["productName"]
OUT = "src-tauri/target/release/bundle/dmg"
FILES = [f"{OUT}/{NAME}.dmg", f"{OUT}/{NAME}.app.tar.gz", f"{OUT}/latest.json"]
# What tools/bump_version.py changes, and all the release commits.
BUMPED = [
    "src-tauri/tauri.conf.json",
    "package.json",
    "package-lock.json",
    "src-tauri/Cargo.toml",
    "src-tauri/Cargo.lock",
]
DRY_RUN = os.environ.get("DRY_RUN", "") not in ("", "0")
# Under each release's notes, for someone downloading it: how to install, and Windows' first-run warning.
FIRST_RUN = f"""
### Installing

**Mac** (Apple silicon, macOS 13 or later): open `{NAME}.dmg` and drag the app onto Applications. It's signed and notarised by Apple, so it opens like any other Mac app.

**Windows** (10 or 11, 64-bit): run `{NAME}_x64-setup.exe` (added a few minutes after the release is published). If Windows says it protected your PC, click **More info**, then **Run anyway**: the installer isn't code-signed. It installs for you alone, with no administrator password.

**Android, iPhone and iPad**: built from the source for now; the README says how.
"""


def run(*cmd):
    print("+", shlex.join(cmd), flush=True)
    if not DRY_RUN:
        subprocess.run(cmd, cwd=ROOT, check=True)


def output(*cmd):
    return subprocess.run(cmd, cwd=ROOT, check=True, capture_output=True, text=True).stdout


def version():
    old = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text(encoding="utf-8"))["version"]
    if not DRY_RUN:
        return old
    major, minor, patch = old.split(".")  # what make app's bump would make it
    return f"{major}.{minor}.{int(patch) + 1}" if released(old) else old


def main():
    notes = os.environ.get("NOTES", "").strip()
    if not notes:
        sys.exit('release: say what\'s new: make release NOTES="…" (the release shows it)')
    changed = [line[3:] for line in output("git", "status", "--porcelain").splitlines() if line[3:] not in BUMPED]
    if changed:
        sys.exit(
            "release: commit or stash these first, so what's released is what's committed:\n  " + "\n  ".join(changed)
        )
    run("python3", "tools/notarize.py", "check")  # before the bump, so a missing profile stops nothing half-done
    run("make", "--no-print-directory", "app")
    run("python3", "tools/notarize.py", "app")  # stapled before make dmg packs it for the updater
    run("make", "--no-print-directory", "dmg")  # which gives NOTES to tools/update_files.py
    run("python3", "tools/notarize.py", "dmg")
    v = version()
    title = f"{NAME} {v}"
    if DRY_RUN or output("git", "status", "--porcelain", "--", *BUMPED):
        run("git", "commit", "-q", "-m", title, "--", *BUMPED)
    run("git", "push", "-q", "origin", "HEAD")
    head = "HEAD" if DRY_RUN else output("git", "rev-parse", "HEAD").strip()
    run("gh", "release", "create", f"v{v}", *FILES, "--target", head, "--title", title, "--notes", notes + "\n" + FIRST_RUN)
    if os.environ.get("INSTALL", "1") != "0":
        run("make", "--no-print-directory", "-o", "app", "install-app")
    print(f"released {title}")


if __name__ == "__main__":
    main()
