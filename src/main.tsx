// The first thing run: the app's files are read (storage.ts) before any module that keeps settings or
// the library is loaded, so none of them reads a stale copy; then the app starts (boot.tsx).
import { openStorage } from "./storage";

void openStorage().then(() => import("./boot"));
