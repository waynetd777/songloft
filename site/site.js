// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Songloft's product page: the hymn at the top plays in time, as the app's song screen does. Its key
// and tempo change, a stop on the line starts from there, and the page's own line lights the section
// being read. No libraries; nothing is loaded from anywhere else.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;

  // ---------- the theme: Graphite or Porcelain, as the app ----------
  const themeBtn = $("theme");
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
      // Private browsing: the choice lasts for this visit.
    }
    showTheme();
  });
  showTheme();

  // ---------- the download button: this computer's, when it's a Mac or a PC ----------
  const RELEASE = "https://github.com/waynetd777/songloft/releases/latest/download/";
  const ua = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 1;
  const get = $("get");
  const mine = /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) && !touch ? "Mac" : "";
  if (mine) {
    get.href = RELEASE + (mine === "Windows" ? "Songloft_x64-setup.exe" : "Songloft.dmg");
    get.querySelector("span").textContent = `Download for ${mine}`;
    // One blue button: this computer's download; the other is a plain one.
    document.querySelectorAll(".get .btn").forEach((b) => b.classList.toggle("primary", b.textContent.includes(mine)));
  }

  // ---------- the song ----------
  // It Is Well with My Soul (Spafford and Bliss, 1873 and 1876: public domain), as the app's sample has it.
  const VERSES = [
    [
      "When [C]peace like a [F]river at[C]tendeth my [G]way,",
      "When [C]sorrows like [F]sea billows [G]roll;",
      "What[C]ever my [F]lot, Thou hast [C]taught me to [Am]say,",
      "It is [C]well, it is [G]well with my [C]soul.",
    ],
    [
      "Though [C]Satan should [F]buffet, though [C]trials should [G]come,",
      "Let [C]this blest as[F]surance con[G]trol,",
      "That [C]Christ has re[F]garded my [C]helpless es[Am]tate,",
      "And hath [C]shed His own [G]blood for my [C]soul.",
    ],
    [
      "My [C]sin, oh, the [F]bliss of this [C]glorious [G]thought!",
      "My [C]sin, not in [F]part but the [G]whole,",
      "Is [C]nailed to the [F]cross, and I [C]bear it no [Am]more,",
      "Praise the [C]Lord, praise the [G]Lord, O my [C]soul!",
    ],
    [
      "And, [C]Lord, haste the [F]day when my [C]faith shall be [G]sight,",
      "The [C]clouds be rolled [F]back as a [G]scroll;",
      "The [C]trump shall re[F]sound, and the [C]Lord shall des[Am]cend,",
      "Even [C]so, it is [G]well with my [C]soul.",
    ],
  ];
  const REFRAIN = ["It is [G]well (it is well)", "with my [C]soul (with my soul),", "It is [F]well, it is [G]well with my [C]soul."];

  /** "When [C]peace" as pieces: a chord (or none) and the words under it. */
  const pieces = (line) => {
    const out = [];
    let m;
    const re = /(?:\[([^\]]+)\])?([^[]*)/g;
    while ((m = re.exec(line)) && (m[1] || m[2])) out.push({ chord: m[1] || "", text: m[2] });
    return out;
  };
  const section = (name, code, kind, lines) => {
    const ls = lines.map(pieces);
    return { name, code, kind, lines: ls, bars: ls.reduce((n, l) => n + l.filter((p) => p.chord).length, 0) };
  };
  // The order played: each verse, then the refrain.
  const ORDER = VERSES.flatMap((v, i) => [section(`Verse ${i + 1}`, `V${i + 1}`, "verse", v), section("Refrain", "R", "chorus", REFRAIN)]);
  const BEATS = 4;

  // ---------- the key ----------
  const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const FLAT_KEYS = new Set([1, 3, 5, 8, 10]);
  let key = 0;
  const names = () => (FLAT_KEYS.has(key) ? FLAT : SHARP);
  /** A chord written in C, in the key chosen. */
  const inKey = (chord) =>
    chord.replace(/^[A-G][#b]?/, (n) => {
      const at = SHARP.indexOf(n) >= 0 ? SHARP.indexOf(n) : FLAT.indexOf(n);
      return names()[(at + key) % 12];
    });

  // ---------- the route map ----------
  const map = $("map");
  const stops = [];
  function drawMap() {
    const w = map.clientWidth;
    const h = map.clientHeight;
    const narrow = w < 560;
    const pad = narrow ? 22 : 34;
    const gap = (w - 2 * pad) / (ORDER.length - 1);
    // Lines bend only at 45°: the climb between a verse and the refrain is as wide as it is tall.
    const rise = Math.max(18, Math.min(narrow ? 40 : 52, gap - 26));
    const low = h / 2 + rise / 2 + (narrow ? 0 : 2);
    const high = low - rise;
    const at = (i) => ({ x: pad + i * gap, y: ORDER[i].kind === "verse" ? low : high });
    let paths = "";
    for (let i = 0; i < ORDER.length - 1; i++) {
      const a = at(i);
      const b = at(i + 1);
      const flat = (gap - rise) / 2;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      paths += `<path d="M${a.x} ${a.y}H${a.x + flat}L${mid.x} ${mid.y}" stroke="var(--${ORDER[i].kind})"/>`;
      paths += `<path d="M${mid.x} ${mid.y}L${b.x - flat} ${b.y}H${b.x}" stroke="var(--${ORDER[i + 1].kind})"/>`;
    }
    map.querySelector("svg").innerHTML = paths;
    stops.forEach((el, i) => {
      const p = at(i);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    });
  }
  map.innerHTML = `<svg aria-hidden="true"></svg>`;
  ORDER.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `st ${s.kind === "verse" ? "lo" : "hi"}${i === 0 ? " first" : ""}${i === ORDER.length - 1 ? " last" : ""}`;
    b.innerHTML = `<i>${s.code}</i><b>${s.name}</b>`;
    b.setAttribute("aria-label", `Play from ${s.name}`);
    b.addEventListener("click", () => jump(i));
    map.append(b);
    stops.push(b);
  });
  drawMap();
  new ResizeObserver(drawMap).observe(map);

  // ---------- the sheet: the section playing, and the one after ----------
  const sheet = $("sheet");
  sheet.textContent = "";
  let chordEls = []; // the playing section's chords, in the order they're played
  function column(s, cls) {
    const col = document.createElement("div");
    col.className = `col ${cls} ${s.kind}-ink`;
    const h = document.createElement("h2");
    h.className = "sec";
    h.textContent = s.name;
    col.append(h);
    for (const line of s.lines) {
      const p = document.createElement("p");
      p.className = "line";
      // A word split by a chord ("at[C]tendeth") stays whole when the line wraps.
      let word = null;
      for (const piece of line) {
        if (!word) {
          word = document.createElement("span");
          word.className = "word";
          p.append(word);
        }
        const seg = document.createElement("span");
        seg.className = "seg";
        const ch = document.createElement("b");
        ch.className = "ch";
        ch.textContent = piece.chord ? inKey(piece.chord) : "";
        if (piece.chord) ch.dataset.chord = piece.chord;
        else ch.style.visibility = "hidden";
        seg.append(ch, document.createTextNode(piece.text));
        word.append(seg);
        if (/\s$/.test(piece.text)) word = null;
      }
      col.append(p);
    }
    return col;
  }
  function drawSheet(i) {
    const cur = column(ORDER[i], "cur");
    const next = column(ORDER[(i + 1) % ORDER.length], "next");
    next.setAttribute("aria-hidden", "true");
    sheet.replaceChildren(cur, next);
    chordEls = [...cur.querySelectorAll(".ch[data-chord]")];
  }

  // ---------- playing ----------
  let bpm = 72;
  let at = 0; // which stop
  let beat = 0; // beats into it, as a fraction
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let inView = true;
  let shown = { at: -1, bar: -1, beat: -1 };
  const status = $("status");
  const dots = [...$("beats").children];

  function show() {
    const s = ORDER[at];
    const bar = Math.min(s.bars - 1, Math.floor(beat / BEATS));
    const b = Math.floor(beat) % BEATS;
    if (shown.at !== at) {
      drawSheet(at);
      const scroller = map.parentElement;
      if (scroller.scrollWidth > scroller.clientWidth)
        scroller.scrollTo({ left: stops[at].offsetLeft - scroller.clientWidth / 2, behavior: "smooth" });
      stops.forEach((el, i) => {
        el.classList.toggle("now", i === at);
        if (i === at) el.setAttribute("aria-current", "step");
        else el.removeAttribute("aria-current");
      });
      shown.bar = -1;
    }
    if (shown.bar !== bar || shown.at !== at) {
      chordEls.forEach((el, i) => {
        el.classList.toggle("lit", i === bar);
        if (i === bar) el.closest(".line").classList.add("on");
        else if (el.closest(".line") !== chordEls[bar].closest(".line")) el.closest(".line").classList.remove("on");
      });
      const next = ORDER[(at + 1) % ORDER.length];
      status.innerHTML = `<b>It Is Well with My Soul</b> · ${s.name} · bar ${bar + 1} of ${s.bars} · Next: <b class="ink-${next.kind}">${next.name}</b>`;
    }
    if (shown.beat !== b || shown.bar !== bar) dots.forEach((d, i) => d.classList.toggle("on", playing && i === b));
    shown = { at, bar, beat: b };
  }

  function jump(i) {
    at = i;
    beat = 0;
    show();
    if (!playing) setPlaying(true);
  }

  // The click: a short tone on each beat, higher on the first of the bar. Off until asked for.
  let audio = null;
  let clicking = false;
  function tick(first) {
    if (!clicking || !audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = first ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }
  const clickBtn = $("click");
  clickBtn.addEventListener("click", () => {
    clicking = !clicking;
    clickBtn.setAttribute("aria-pressed", String(clicking));
    if (clicking) {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      void audio.resume();
    }
  });

  let last = 0;
  let frame = 0;
  function step(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const before = Math.floor(beat);
    beat += (dt * bpm) / 60;
    if (beat >= ORDER[at].bars * BEATS) {
      beat -= ORDER[at].bars * BEATS;
      at = (at + 1) % ORDER.length;
      tick(true);
    } else if (Math.floor(beat) !== before) tick(Math.floor(beat) % BEATS === 0);
    show();
    frame = requestAnimationFrame(step);
  }
  function run() {
    cancelAnimationFrame(frame);
    if (playing && inView && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(step);
    }
  }
  const playBtn = $("playPause");
  function setPlaying(on) {
    playing = on;
    playBtn.textContent = on ? "Pause" : "Play";
    shown.beat = -1;
    show();
    run();
  }
  playBtn.addEventListener("click", () => setPlaying(!playing));
  document.addEventListener("visibilitychange", run);
  // Out of sight, it waits: nothing runs behind the rest of the page.
  new IntersectionObserver(([e]) => ((inView = e.isIntersecting), run()), { threshold: 0.05 }).observe($("route"));

  // ---------- key and tempo ----------
  const keyOut = $("key");
  function setKey(k) {
    key = ((k % 12) + 12) % 12;
    keyOut.textContent = names()[key];
    sheet.querySelectorAll(".ch[data-chord]").forEach((el) => (el.textContent = inKey(el.dataset.chord)));
  }
  $("keyUp").addEventListener("click", () => setKey(key + 1));
  $("keyDown").addEventListener("click", () => setKey(key - 1));
  const bpmOut = $("bpm");
  function setBpm(n) {
    bpm = Math.max(40, Math.min(200, n));
    bpmOut.textContent = String(bpm);
  }
  $("bpmUp").addEventListener("click", () => setBpm(bpm + 4));
  $("bpmDown").addEventListener("click", () => setBpm(bpm - 4));

  setPlaying(playing);

  // ---------- the page's line: the section being read is the stop that's lit ----------
  const sections = [...document.querySelectorAll(".stop")];
  const links = [...document.querySelectorAll(".top nav a")];
  const here = () => {
    const mark = innerHeight * 0.4;
    let cur = null;
    for (const s of sections) if (s.getBoundingClientRect().top <= mark) cur = s;
    sections.forEach((s) => s.classList.toggle("here", s === cur));
    links.forEach((a) => a.classList.toggle("here", !!cur && a.getAttribute("href") === `#${cur.id}`));
  };
  addEventListener("scroll", here, { passive: true });
  addEventListener("resize", here);
  here();
})();
