import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { DialogHost, Tips } from "./ui";

// WebKit (Safari, and Tauri on the Mac) tabs only to text fields unless a control asks for the focus,
// so every button, select and link is given tabindex 0 and the whole app works from the keyboard.
const TABBABLE = "button:not([tabindex]), select:not([tabindex]), summary:not([tabindex]), a[href]:not([tabindex])";
const tabbable = (root: ParentNode) => root.querySelectorAll(TABBABLE).forEach((el) => el.setAttribute("tabindex", "0"));
new MutationObserver((changes) => {
  for (const c of changes)
    c.addedNodes.forEach((n) => n instanceof Element && (n.matches(TABBABLE) ? n.setAttribute("tabindex", "0") : tabbable(n)));
}).observe(document.body, { childList: true, subtree: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DialogHost>
      <App />
      <Tips />
    </DialogHost>
  </StrictMode>,
);
