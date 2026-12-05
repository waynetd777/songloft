// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Drives the prototype in WebKit (the engine the Tauri app uses on the Mac) and saves screenshots.
// node tools/drive.mjs <script.mjs> [--out dir]: the script exports default async ({ page, shot }) => {}.
// W, H and THEME=light set the window and theme; TOUCH=1 makes it a touch screen. The dev server must be running (make dev). Each run starts from a fresh library (the samples).
import { webkit } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [script, ...rest] = process.argv.slice(2);
const out = rest[rest.indexOf("--out") + 1] && rest.includes("--out") ? rest[rest.indexOf("--out") + 1] : "shots";
const width = Number(process.env.W ?? 1440);
const height = Number(process.env.H ?? 900);
mkdirSync(out, { recursive: true });

const browser = await webkit.launch();
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: Number(process.env.DPR ?? 1),
  colorScheme: process.env.THEME === "light" ? "light" : "dark",
  // TOUCH=1: a touch screen (pointer: coarse), as on a tablet or phone, where some controls move into menus.
  ...(process.env.TOUCH ? { hasTouch: true, isMobile: true } : {}),
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(process.env.URL ?? "http://localhost:5181/");
// The page starts once (it reads its storage, then loads the app) before its storage is cleared.
await page.waitForSelector(".sheet, .empty");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector(".sheet, .empty");
let n = 0;
const shot = async (name) => page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png` });
try {
  const mod = await import(pathToFileURL(resolve(script)).href);
  await mod.default({ page, shot });
} finally {
  if (errors.length) console.log("page errors:\n" + errors.join("\n"));
  await browser.close();
}
