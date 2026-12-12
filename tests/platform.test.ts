// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// One front end is built into the Mac, Windows, Android and iOS apps. What differs by device is asked
// of src/platform.ts, so the screens can't drift apart one check at a time: these tests fail when a
// module works out the device for itself.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");
const files = readdirSync(SRC)
  .filter((f) => /\.tsx?$/.test(f) && f !== "platform.ts")
  .map((f) => ({ name: f, text: readFileSync(join(SRC, f), "utf8") }));
const using = (re: RegExp) => files.filter((f) => re.test(f.text)).map((f) => f.name);

describe("what device this is", () => {
  it("is read from the user agent only in platform.ts", () => {
    expect(using(/navigator\.userAgent|maxTouchPoints|ontouchend/)).toEqual([]);
  });

  it("is asked of the screen (a phone's width, a finger) only through platform.ts", () => {
    expect(using(/matchMedia\(\s*["'`]\((max-width|min-width|pointer|hover)/)).toEqual([]);
  });

  it("is the Tauri app or the prototype only by platform.ts's inApp", () => {
    expect(using(/__TAURI_INTERNALS__/)).toEqual([]);
  });

  it("keeps the phone's width the same in the styles as in platform.ts", () => {
    const platform = readFileSync(join(SRC, "platform.ts"), "utf8");
    const phone = /PHONE = "\((max-width: \d+px)\)"/.exec(platform)?.[1];
    expect(phone).toBeTruthy();
    expect(readFileSync(join(SRC, "styles.css"), "utf8")).toContain(`@media (${phone})`);
  });
});
