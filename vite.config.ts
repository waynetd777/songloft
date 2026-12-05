// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { proxy } from "./server/proxy";
import { readFileSync } from "node:fs";

// The fetch proxy (server/proxy.ts) runs inside the dev server, so `npm run dev` is the whole prototype.
const fetchProxy: Plugin = {
  name: "songloft-fetch-proxy",
  configureServer(server) {
    server.middlewares.use(proxy);
  },
  configurePreviewServer(server) {
    server.middlewares.use(proxy);
  },
};

export default defineConfig({
  plugins: [react(), fetchProxy],
  // The app's version (tools/bump_version.py keeps package.json's in step), shown at the foot of the help.
  define: { __APP_VERSION__: JSON.stringify((JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version) },
  clearScreen: false,
  server: { port: 5181, strictPort: true },
  preview: { port: 5182, strictPort: true },
});
