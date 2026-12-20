# CF Arena — What We Built (Post Reference)

A lightweight **Manifest V3** browser extension (Chrome & Firefox, zero runtime dependencies, ~27 KB injected) that transforms Codeforces into a dark obsidian theme tinted dynamically by your rank.

---

## Core Features
- **Rank-Based Visual Identity:** Full viewport aura, borders, card accents, top progress bar, and dynamic canvas favicon adapt to all 10 Codeforces ranks (plus `guest` and `unrated` states).
- **100-Point Sub-Tier Progression:** Every rank scales its glow and tint intensity in 100-point increments as you climb.
- **Zero-FOUC Boot:** Synchronous `localStorage` snapshot (`bootstrap.js` + `arena.css` at `document_start`) prevents any white flash on reload, backed by a 1-hour cached API sync (`service-worker.js`) with rate-limiting and error fallback.
- **Rank-Colored Heatmaps:** Automatically remaps white empty cells to dark obsidian and green activity squares to a 4-step rank-tinted ramp across SVG and HTML calendars.
- **Dual-Arena Visitor Mode:** Visiting another user's `/profile/*` smoothly cross-fades the page into their rank's aura.
- **Live Preview Sandbox:** Popup slider (`800–3500`) to preview any rank/tier live without touching your cached rating.
- **Contest-Safe / Focus Mode:** Strips ambient glows and patterns (auto-detects `/contest/*/problem/*` and `/gym/*/problem/*`).
- **Browser Bar Theming:** Dynamically updates `<meta name="theme-color">` and sets dark `color-scheme` to match your rank.

---

## Visual Polish & Codeforces Fixes
- **Visual Hierarchy:** Soft top-down radial aura (no full-page grid), calm card borders, and rank glow reserved for hero surfaces (`.userbox`, `.menu-box`, `#footer`).
- **No White Eyesores:** Fixed the active LavaLamp tab pill (`PROFILE` / `PROBLEMS`), search bar, `.roundbox` legacy corner sprites (`lt`/`rt`/`lb`/`rb`), sample test borders, alternating multi-test-case stripes, and blog spoiler boxes.
- **Blended Assets:** Dark-blended the Codeforces logo and default placeholder avatars; protected problem diagrams and kept MathJax/LaTeX crisp and bright.
- **Readable Rank Handles & Content:** Fixed invisible LGM first letters (including `::first-letter`), lifted Expert/CM/Admin handles for dark contrast, fixed dark markdown headings (`h1`–`h6`), blog tables, and chart/heatmap labels.
- **Modern Blog Comments:** Replaced dashed 2005 comment tables with rounded dark cards, thread guide lines, fixed the `Show archived` label/checkbox, and expanded top-level comments below `#sidebar` to use the empty right column.
- **Elevated Footer:** Rank-gradient top hairline, soft bottom aura, `CF ARENA` signature pill, and framed Telegram badge.
- **Verdict & Username Safeguards:** Preserved authentic `.rated-user` colors and high-contrast AC / WA / TLE / MLE verdicts.

---

## Quick Stats
- **Stack:** Vanilla JS, Pure CSS (`color-mix()`), HTML (Manifest V3)
- **Dependencies:** 0 runtime, 0 build step required
- **Permissions:** Minimal (`storage` + Codeforces host permissions)
- **Repo:** https://github.com/VibhuKhullar/Codeforces-Redesign
