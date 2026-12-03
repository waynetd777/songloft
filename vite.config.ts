import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { proxy } from "./server/proxy";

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
  clearScreen: false,
  server: { port: 5181, strictPort: true },
  preview: { port: 5182, strictPort: true },
});
