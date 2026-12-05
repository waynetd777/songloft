// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// The website tutorials: the theme switch (the product page's, kept in the same place), the step
// being read marked on the route across the top and on the line, and on a phone each picture
// starting at the part its step is about.
(() => {
  const root = document.documentElement;

  const themeBtn = document.getElementById("theme");
  const showTheme = () => {
    const light = root.dataset.theme === "light";
    themeBtn.setAttribute("aria-label", light ? "Use the dark theme" : "Use the light theme");
    document.querySelector('meta[name="theme-color"]').content = light ? "#f4f1ea" : "#121417";
  };
  themeBtn.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
    try {
      localStorage.setItem("songloft.site.theme", root.dataset.theme);
    } catch {
      // Private browsing: the choice lasts for this page.
    }
    showTheme();
  });
  showTheme();

  // The step being read.
  const links = [...document.querySelectorAll(".t-stops a")];
  const steps = links.map((a) => document.querySelector(a.getAttribute("href")));
  if (links.length && steps.every(Boolean)) {
    let waiting = false;
    const mark = () => {
      waiting = false;
      const mid = window.innerHeight * 0.4;
      let at = -1;
      steps.forEach((s, i) => {
        if (s.getBoundingClientRect().top < mid) at = i;
      });
      links.forEach((a, i) => a.classList.toggle("here", i === at));
      steps.forEach((s, i) => s.classList.toggle("here", i === at));
    };
    const ask = () => {
      if (!waiting) {
        waiting = true;
        requestAnimationFrame(mark);
      }
    };
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    mark();
  }

  // On a phone a picture scrolls sideways: start it at the part the step is about.
  const place = () => {
    document.querySelectorAll(".t-shot[data-x]").forEach((f) => {
      const over = f.scrollWidth - f.clientWidth;
      if (over > 0) f.scrollLeft = over * Number(f.dataset.x);
    });
  };
  place();
  window.addEventListener("load", place);
})();
