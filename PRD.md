# PRD: CF Arena — Visual Rank Identity Browser Extension

## 1. Overview & Product Vision
* **Product Name:** CF Arena
* **Type:** Chrome & Firefox Browser Extension (Manifest V3)
* **Target Domain:** `https://codeforces.com/*` (with optional mirror support `https://m1.codeforces.com/*`, `https://m2.codeforces.com/*`, `https://m3.codeforces.com/*`)
* **Tech Stack:** Vanilla JavaScript, Pure CSS (Custom Properties + `color-mix()`), HTML. Zero runtime frameworks.
* **Build Tooling:** Optional ultra-light `esbuild` bundler (1 devDependency, 0 runtime dependencies) to compile ES modules from `src/` into classic IIFE content scripts in `dist/`, keeping the total injected bundle `< 50KB`. *(If avoiding any build step, content scripts must be written as classic scripts without `import`/`export`.)*

**Vision:**
Codeforces limits rank identity to the hex color of a username. **CF Arena** transforms the entire viewport—background atmosphere, borders, card surfaces, header aura, progress indicators, and favicon—into the visual identity of the user's current rank ("the arena you are in").

**Sub-Rank Progression (100-Point Increments):**
Every rank is subdivided into **100-rating-point sub-tiers**. As the user climbs each 100-point step, the arena's visual aura intensifies noticeably—deeper ambient washes, sharper borders, and stronger luminance—while preserving crisp readability and verdict muscle memory during live contests.

---

## 2. Architecture & Manifest V3 Design

### 2.1 Permissions (Minimal Footprint)
* `permissions`: `["storage"]`
* `host_permissions`: `["https://codeforces.com/*"]`
* **Cross-Browser MV3 Note:** Use `const ext = globalThis.browser ?? globalThis.chrome;` for API calls, and include `browser_specific_settings.gecko.id` in `manifest.json` for Firefox MV3 compatibility (with `background.service_worker` for Chrome and `background.scripts` fallback if targeting Firefox < 121).

### 2.2 Project File Structure
```text
cf-arena/
├── manifest.json
├── src/
│   ├── utils/
│   │   └── arena.js              # Rank matrix, getArenaState(), color tokens
│   ├── background/
│   │   └── service-worker.js     # Codeforces API fetching, caching, TTL management
│   ├── content/
│   │   ├── bootstrap.js          # run_at: document_start (sync localStorage -> <html> attrs)
│   │   ├── main.js               # run_at: document_idle (handle detection, visitor mode, favicon, progress bar)
│   │   └── arena.css             # run_at: document_start (dark base + rank custom properties)
│   └── popup/
│       ├── popup.html
│       ├── popup.css
│       └── popup.js              # Status card, manual handle/refresh, Visitor/Contest toggles, Live Preview slider
└── assets/
    └── icons/                    # Extension toolbar icons (16, 48, 128)
```

---

## 3. Core Functional Requirements

### 3.1 True Zero-FOUC State & Data Pipeline
Because `chrome.storage.local.get()` is **asynchronous** and yields to the event loop, relying on it alone at `document_start` causes a white flash (FOUC). CF Arena uses a **two-layer sync + async pipeline**:

1. **Layer 1 — Synchronous Boot (`src/content/bootstrap.js` + `arena.css` at `document_start`):**
   * `arena.css` is injected via `manifest.json` at `document_start` and immediately applies the dark obsidian base (`#0b0d10`) to `html` and `body` when `data-cf-arena="enabled"` (or by default unless explicitly disabled).
   * `bootstrap.js` synchronously reads a lightweight JSON snapshot from `window.localStorage.getItem('cf_arena_snapshot_v1')`.
   * Before first paint, it sets attributes and CSS variables on `document.documentElement` (`<html>`):
     * `data-cf-rank` (e.g., `"expert"`, `"unrated"`, `"guest"`)
     * `data-cf-tier` (e.g., `"2"`)
     * `data-cf-contest-mode` (`"true"` | `"false"`)
     * `--arena-intensity` (e.g., `"0.55"`)
     * `--arena-primary`, `--arena-next`, `--arena-progress`
2. **Layer 2 — DOM Handle Detection & Background API Sync (`main.js` -> `service-worker.js`):**
   * At `DOMContentLoaded` / `document_idle`, `main.js` inspects `#header .lang-chooser` for `a[href^="/profile/"]`.
   * **Logged-Out / Guest Handling:** If no profile link exists, check if the user set a `manualHandle` in the popup; otherwise set state to `guest` (neutral dark obsidian theme, no fake Newbie progress bar).
   * `main.js` sends `{ type: 'SYNC_USER', handle }` to `service-worker.js`.
   * `service-worker.js` checks `chrome.storage.local` cache (`TTL = 1 hour`). If stale or handle changed, it fetches:
     `https://codeforces.com/api/user.info?handles={handle}`
   * **API Resilience:** Codeforces API has a 1 req / 2 sec limit and returns 503/FAILED during contests. On network/API failure, keep the last valid cached rating and record `lastError` without overwriting rank state.
   * **Unrated Users:** If `result[0].rating === undefined`, store `{ rank: 'unrated', rating: null, ... }` rather than coercing `undefined` to `0`.
   * Whenever `chrome.storage.local` updates, `main.js` (via `chrome.storage.onChanged`) updates both `<html>` attributes and `localStorage.setItem('cf_arena_snapshot_v1', ...)` so the next page load is instant.

---

### 3.2 Rank & 100-Point Sub-Rank Matrix
Each rank explicitly defines its 100-point sub-tiers and exact normalized `--arena-intensity` values (`0.25` to `1.00`) so the spec and implementation match 1:1.

| Rank | Key (`data-cf-rank`) | Rating Range | 100-pt Sub-Tiers | Base Hex | Intensity Steps (`--arena-intensity`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Guest / Unrated** | `guest` / `unrated` | `—` | `—` | `#64748b` | `0.20` |
| **Newbie** | `newbie` | `< 1200` | `<1000` (I), `1000–1099` (II), `1100–1199` (III) | `#808080` | `0.25` → `0.55` → `0.85` |
| **Pupil** | `pupil` | `1200–1399` | `1200–1299` (I), `1300–1399` (II) | `#00a859` | `0.35` → `0.85` |
| **Specialist** | `specialist` | `1400–1599` | `1400–1499` (I), `1500–1599` (II) | `#03a89e` | `0.35` → `0.85` |
| **Expert** | `expert` | `1600–1899` | `1600–1699` (I), `1700–1799` (II), `1800–1899` (III) | `#3b82f6` | `0.25` → `0.55` → `0.90` |
| **Candidate Master** | `candidate-master` | `1900–2099` | `1900–1999` (I), `2000–2099` (II) | `#a855f7` | `0.35` → `0.85` |
| **Master** | `master` | `2100–2299` | `2100–2199` (I), `2200–2299` (II) | `#f59e0b` | `0.35` → `0.85` |
| **Int. Master** | `international-master` | `2300–2399` | `2300–2399` (I) | `#ff8c00` | `1.00` |
| **Grandmaster** | `grandmaster` | `2400–2599` | `2400–2499` (I), `2500–2599` (II) | `#ef4444` | `0.40` → `0.90` |
| **Int. Grandmaster** | `international-grandmaster` | `2600–2999` | `2600–2699` (I), `2700–2799` (II), `2800–2899` (III), `2900–2999` (IV) | `#dc2626` | `0.30` → `0.52` → `0.75` → `1.00` |
| **Legendary GM** | `legendary-grandmaster` | `3000+` | `3000–3099` (I), `3100–3199` (II), `3200+` (III) | `#ff1e1e` | `0.50` → `0.78` → `1.00` |

---

### 3.3 Visual System & CSS Token Implementation
* **Dark-Mode First:** Obsidian base `#0b0d10`, elevated surface `#12161c`.
* **Dynamic Tinting via `color-mix()` (Chrome 111+ / Firefox 113+):**
  * `--arena-bg: color-mix(in srgb, var(--arena-primary) calc(var(--arena-intensity) * 6%), #0b0d10);`
  * `--arena-surface: color-mix(in srgb, var(--arena-primary) calc(var(--arena-intensity) * 8%), #12161c);`
  * `--arena-border: color-mix(in srgb, var(--arena-primary) calc(16% + var(--arena-intensity) * 34%), transparent);`
  * `--arena-glow: 0 0 calc(20px * var(--arena-intensity)) color-mix(in srgb, var(--arena-primary) calc(var(--arena-intensity) * 28%), transparent);`
  * `--arena-pattern-opacity: calc(var(--arena-intensity) * 0.08);`

---

### 3.4 Required UI Elements & Codeforces DOM Safeguards
1. **Full-Viewport Environmental Chrome:**
   * Style `body`, `#header`, `.menu-box`, `.roundbox` (including legacy `.lt`/`.rt`/`.lb`/`.rb` corner elements), `.datatable`, `.bottom-links`, inputs, buttons, and tabs.
   * **Problem Diagram & MathJax Protection:** Transparent PNG diagrams inside `.ttypography img` (black ink on transparent background) become unreadable on `#0b0d10`. Apply a subtle light backing or `background: #f8fafc; padding: 6px; border-radius: 6px;` for non-avatar content images inside `.ttypography`, while leaving `.avatar img` and MathJax SVG/HTML untouched.
   * **Rated Username Preservation:** Do not override `.rated-user` / `.user-*` classes so rank colors of other users in comments/standings remain authentic.
2. **Top-Edge 100-pt Progress Bar:**
   * `position: fixed; top: 0; left: 0; height: 3px; width: var(--arena-progress); z-index: 99999; pointer-events: none;`
   * Linear gradient from `var(--arena-primary)` to `var(--arena-next)`.
   * Hidden when `data-cf-rank` is `guest` or `unrated`.
3. **Verdict Preservation (Critical):**
   * Explicitly protect `.verdict-accepted`, `.verdict-rejected`, `.verdict-waiting`, `.verdict-format-judged`, and submission status table cells with high-contrast, untouched semantic colors (`#22c55e` AC, `#ef4444` WA/RE, `#f59e0b` TLE/MLE).
4. **Dynamic Favicon:**
   * Render a crisp `32x32` vector badge (dark ring + `--arena-primary` core/arc) on an offscreen `<canvas>` and replace existing `link[rel*="icon"]` tags. Update only when rank/tier changes (avoid thrashing).
5. **Dual-Arena Mode (Popup Toggle):**
   * **My Arena (default):** Uses the logged-in (or manually set) user's rank.
   * **Visitor Mode:** On `/profile/{otherHandle}`, parse `{otherHandle}`'s rating directly from the profile page DOM (falling back to the API only if unavailable), and smoothly cross-fade (`html.cf-arena-animated`, applied *after* first paint with `300ms ease`) into that user's rank aura. Reverts to My Arena on non-profile pages.
6. **Live Preview Sandbox (Popup):**
   * Rating slider (`800` to `3500`, step `10`) + "Reset to My Rank" button.
   * Stored in `chrome.storage.session` (or ephemeral tab message) so it **never overwrites** the cached user profile and auto-clears if the browser closes.
7. **Contest-Safe / Focus Mode:**
   * Popup toggle + optional auto-detect on `/contest/*/problem/*` and `/gym/*/problem/*`.
   * Sets `data-cf-contest-mode="true"` to disable background patterns, radial glows, and CSS transitions while keeping clean rank accent borders and readable typography.
8. **Master Enable/Disable Toggle (Popup):**
   * Allows instant toggling of CF Arena off/on without uninstalling the extension.

---

## 4. Core Logic Specification (`src/utils/arena.js`)

```javascript
export const RANKS = [
  { name: 'newbie', min: -Infinity, max: 1199, color: '#808080', nextColor: '#00a859', intensities: [0.25, 0.55, 0.85] },
  { name: 'pupil', min: 1200, max: 1399, color: '#00a859', nextColor: '#03a89e', intensities: [0.35, 0.85] },
  { name: 'specialist', min: 1400, max: 1599, color: '#03a89e', nextColor: '#3b82f6', intensities: [0.35, 0.85] },
  { name: 'expert', min: 1600, max: 1899, color: '#3b82f6', nextColor: '#a855f7', intensities: [0.25, 0.55, 0.90] },
  { name: 'candidate-master', min: 1900, max: 2099, color: '#a855f7', nextColor: '#f59e0b', intensities: [0.35, 0.85] },
  { name: 'master', min: 2100, max: 2299, color: '#f59e0b', nextColor: '#ff8c00', intensities: [0.35, 0.85] },
  { name: 'international-master', min: 2300, max: 2399, color: '#ff8c00', nextColor: '#ef4444', intensities: [1.00] },
  { name: 'grandmaster', min: 2400, max: 2599, color: '#ef4444', nextColor: '#dc2626', intensities: [0.40, 0.90] },
  { name: 'international-grandmaster', min: 2600, max: 2999, color: '#dc2626', nextColor: '#ff1e1e', intensities: [0.30, 0.52, 0.75, 1.00] },
  { name: 'legendary-grandmaster', min: 3000, max: Infinity, color: '#ff1e1e', nextColor: '#ff1e1e', intensities: [0.50, 0.78, 1.00] },
];

export function getArenaState(rating) {
  if (rating === null || rating === undefined || Number.isNaN(Number(rating))) {
    return {
      rank: 'unrated',
      rating: null,
      subTier: 1,
      totalTiers: 1,
      intensity: 0.20,
      subTierProgress: 0,
      nextMilestone: null,
      primaryColor: '#64748b',
      nextColor: '#808080',
    };
  }

  const numericRating = Math.round(Number(rating));
  const rank = RANKS.find((r) => numericRating >= r.min && numericRating <= r.max) || RANKS[0];
  const totalTiers = rank.intensities.length;

  const baseFloor = rank.name === 'newbie' ? 900 : rank.min;
  const rawTier = Math.floor((numericRating - baseFloor) / 100) + 1;
  const subTier = Math.min(totalTiers, Math.max(1, rawTier));
  const intensity = rank.intensities[subTier - 1];

  const subTierProgress =
    numericRating < 900
      ? Math.max(0, Math.min(99, Math.round((numericRating / 1000) * 100)))
      : ((numericRating % 100) + 100) % 100;

  const nextMilestone =
    numericRating < 900 ? 1000 : (Math.floor(numericRating / 100) + 1) * 100;

  return {
    rank: rank.name,
    rating: numericRating,
    subTier,
    totalTiers,
    intensity,
    subTierProgress,
    nextMilestone,
    primaryColor: rank.color,
    nextColor: rank.nextColor,
  };
}
```

---

## 5. Implementation Milestones & Verification Checklist
1. **Scaffold & Build:** `manifest.json`, `src/utils/arena.js`, `esbuild` config (or classic-script setup), load unpacked in Chrome & Firefox.
2. **Zero-FOUC & Base Dark Theme:** Verify `localStorage` snapshot + `arena.css` at `document_start` produces zero white flash on hard reload (`Cmd+Shift+R`).
3. **API Pipeline & Edge Cases:** Verify logged-in user, logged-out guest, unrated user, and simulated API 503 fallback.
4. **Codeforces DOM Audit:** Test on `/`, `/problemset`, `/contest/*/problem/*`, `/contest/*/status`, and `/profile/*` (verify verdicts, MathJax, transparent problem images, and `.roundbox` corners).
5. **Interactive Features:** Test Visitor Mode cross-fade, Live Preview slider + reset, Dynamic Favicon, and Contest-Safe Mode.
