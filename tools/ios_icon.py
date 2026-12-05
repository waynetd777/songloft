# Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

"""The iOS app icon, from design/icon.png (a macOS icon: a rounded square inside a transparent margin).
iOS draws its own rounded corners, and fills an icon's margin or transparency with white, so its icon is
the square's contents to the edges, with no alpha channel. Writes design/icon-ios.png; `make ios-icons`
turns that into every size. (two-edged-sword's tools/icons.py.)"""

from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent.parent
SIZE = 1024


def main():
    im = Image.open(HERE / "design" / "icon.png").convert("RGBA")
    w = im.width
    alpha = im.getchannel("A")
    # The rounded square's edges, along the middle row and column.
    row = [alpha.getpixel((x, w // 2)) for x in range(w)]
    col = [alpha.getpixel((w // 2, y)) for y in range(w)]
    left = next(i for i, v in enumerate(row) if v > 250)
    right = w - 1 - next(i for i, v in enumerate(reversed(row)) if v > 250)
    top = next(i for i, v in enumerate(col) if v > 250)
    bottom = w - 1 - next(i for i, v in enumerate(reversed(col)) if v > 250)
    bg = im.getpixel((w // 2, top + 20))[:3]
    square = im.crop((left, top, right + 1, bottom + 1)).resize((SIZE, SIZE), Image.LANCZOS)
    ios = Image.new("RGBA", (SIZE, SIZE), bg + (255,))
    ios.alpha_composite(square)  # the rounded corners' transparency filled with the background
    ios.convert("RGB").save(HERE / "design" / "icon-ios.png")


def finish():
    """After `tauri icon`: no alpha channel in any of the iOS icons."""
    for png in (HERE / "src-tauri" / "icons" / "ios").glob("*.png"):
        Image.open(png).convert("RGB").save(png)


if __name__ == "__main__":
    import sys

    finish() if sys.argv[1:] == ["finish"] else main()
