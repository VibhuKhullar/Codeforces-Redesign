(function () {
  'use strict';

  const ext = globalThis.browser ?? globalThis.chrome;
  const { SNAPSHOT_KEY, getArenaState, applyArenaAttributes } = globalThis.CFArena;
  const root = document.documentElement;

  const DEFAULT_SETTINGS = {
    enabled: true,
    manualHandle: '',
    visitorMode: true,
    contestMode: false,
    autoContestMode: true,
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let currentUserState = null;
  let currentVisitorState = null;
  let currentPreviewRating = null;
  let lastFaviconKey = null;
  let originalFavicons = null;

  function storageGet(area, keys) {
    return new Promise((resolve) => {
      if (!area) return resolve({});
      try {
        area.get(keys, (res) => resolve(res || {}));
      } catch (_) {
        resolve({});
      }
    });
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      try {
        ext.runtime.sendMessage(msg, (res) => {
          if (ext.runtime && ext.runtime.lastError) {
            resolve(null);
          } else {
            resolve(res || null);
          }
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  function detectLoggedInHandle() {
    const link =
      document.querySelector('#header .lang-chooser a[href^="/profile/"]') ||
      document.querySelector('#header a[href^="/profile/"]');
    if (!link) return '';
    const href = link.getAttribute('href') || '';
    const match = href.match(/^\/profile\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  const RESERVED_BLOG_SEGMENTS = new Set([
    'entry',
    'recent',
    'new',
    'edit',
    'favourites',
    'favorites',
    'comments',
    'create',
  ]);

  function getProfilePageHandle() {
    const path = window.location.pathname;
    const patterns = [
      /^\/profile\/([^/?#]+)/,
      /^\/submissions\/([^/?#]+)/,
      /^\/teams\/with\/([^/?#]+)/,
      /^\/groups\/with\/([^/?#]+)/,
      /^\/contests\/with\/([^/?#]+)/,
      /^\/contests\/writer\/([^/?#]+)/,
      /^\/problemsetting\/with\/([^/?#]+)/,
    ];
    for (const re of patterns) {
      const match = path.match(re);
      if (match) return decodeURIComponent(match[1]);
    }
    const blogMatch = path.match(/^\/blog\/([^/?#]+)/);
    if (blogMatch) {
      const segment = decodeURIComponent(blogMatch[1]);
      if (!RESERVED_BLOG_SEGMENTS.has(segment.toLowerCase())) {
        return segment;
      }
    }
    return null;
  }

  function parseProfileDomRating() {
    const items = document.querySelectorAll('.info ul li');
    for (const li of items) {
      const text = li.textContent || '';
      if (/contest\s+rating\s*:/i.test(text)) {
        const firstSpan = li.querySelector('span');
        if (firstSpan) {
          const numMatch = (firstSpan.textContent || '').trim().match(/^-?\d+/);
          if (numMatch) {
            return { found: true, rating: Number(numMatch[0]) };
          }
        }
      }
    }
    const rankEl = document.querySelector('.info .user-rank');
    if (rankEl && /unrated/i.test(rankEl.textContent || '')) {
      return { found: true, rating: null };
    }
    return { found: false, rating: null };
  }

  function ensureProgressBar() {
    if (!document.body) return;
    if (!document.getElementById('cf-arena-progress-bar')) {
      const bar = document.createElement('div');
      bar.id = 'cf-arena-progress-bar';
      bar.setAttribute('aria-hidden', 'true');
      document.body.prepend(bar);
    }
  }

  function updateFavicon(state, enabled) {
    const key = enabled ? `${state.rank}:${state.subTier}` : 'disabled';
    if (key === lastFaviconKey) return;
    lastFaviconKey = key;

    if (!originalFavicons) {
      originalFavicons = Array.from(document.querySelectorAll('link[rel*="icon"]')).map((el) => ({
        rel: el.getAttribute('rel') || 'icon',
        href: el.getAttribute('href') || '',
        type: el.getAttribute('type') || '',
      }));
    }

    if (!enabled) {
      document.querySelectorAll('link[data-cf-arena-favicon="true"]').forEach((el) => el.remove());
      if (originalFavicons.length > 0 && document.head) {
        originalFavicons.forEach((orig) => {
          const link = document.createElement('link');
          link.rel = orig.rel;
          link.href = orig.href;
          if (orig.type) link.type = orig.type;
          document.head.appendChild(link);
        });
      }
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cx = 16;
      const cy = 16;
      const primary = state.primaryColor || '#64748b';
      const progressFrac = state.rank === 'guest' || state.rank === 'unrated'
        ? 0.25
        : Math.max(0.12, (state.subTierProgress || 0) / 100);

      // Dark obsidian circle
      ctx.beginPath();
      ctx.arc(cx, cy, 14.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0b0d10';
      ctx.fill();

      // Subtle track ring
      ctx.beginPath();
      ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Rank progress arc
      ctx.beginPath();
      ctx.arc(cx, cy, 11.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progressFrac);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Center core dot
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = primary;
      ctx.fill();

      const dataUrl = canvas.toDataURL('image/png');
      document.querySelectorAll('link[rel*="icon"]').forEach((el) => el.remove());

      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.href = dataUrl;
      link.setAttribute('data-cf-arena-favicon', 'true');
      (document.head || document.documentElement).appendChild(link);
    } catch (_) {
      // Ignore canvas/DOM errors
    }
  }

  let originalThemeColor = null;

  function mixHex(baseHex, tintHex, weight) {
    const parse = (hex) => {
      const h = (hex || '').replace('#', '');
      if (h.length !== 6) return [10, 12, 16];
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
      ];
    };
    const [br, bg, bb] = parse(baseHex);
    const [tr, tg, tb] = parse(tintHex);
    const w = Math.max(0, Math.min(1, weight));
    const r = Math.round(br * (1 - w) + tr * w);
    const g = Math.round(bg * (1 - w) + tg * w);
    const b = Math.round(bb * (1 - w) + tb * w);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }

  function updateBrowserThemeColor(state, enabled) {
    const head = document.head || document.documentElement;
    if (!head) return;

    let meta = document.querySelector('meta[name="theme-color"][data-cf-arena-theme="true"]');
    const existing = document.querySelector('meta[name="theme-color"]:not([data-cf-arena-theme="true"])');

    if (originalThemeColor === null && existing) {
      originalThemeColor = existing.getAttribute('content') || '';
    }

    if (!enabled) {
      if (meta) meta.remove();
      if (existing && originalThemeColor) {
        existing.setAttribute('content', originalThemeColor);
      }
      return;
    }

    const barColor = mixHex(
      '#0a0c10',
      state.primaryColor || '#64748b',
      (state.intensity ?? 0.2) * 0.14
    );

    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      meta.setAttribute('data-cf-arena-theme', 'true');
      head.appendChild(meta);
    }
    meta.setAttribute('content', barColor);
    if (existing) {
      existing.setAttribute('content', barColor);
    }

    let colorSchemeMeta = document.querySelector('meta[name="color-scheme"][data-cf-arena-scheme="true"]');
    if (!colorSchemeMeta) {
      colorSchemeMeta = document.createElement('meta');
      colorSchemeMeta.setAttribute('name', 'color-scheme');
      colorSchemeMeta.setAttribute('content', 'dark');
      colorSchemeMeta.setAttribute('data-cf-arena-scheme', 'true');
      head.appendChild(colorSchemeMeta);
    }
  }

  function saveSnapshot(state, settings) {
    try {
      const payload = {
        enabled: settings.enabled !== false,
        contestMode: Boolean(settings.contestMode),
        autoContestMode: settings.autoContestMode !== false,
        state,
        savedAt: Date.now(),
      };
      window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore localStorage quota/private mode errors
    }
  }

  function resolveActiveState() {
    if (currentPreviewRating !== null && currentPreviewRating !== undefined) {
      return getArenaState(currentPreviewRating, false);
    }
    if (currentSettings.visitorMode && currentVisitorState) {
      return currentVisitorState;
    }
    if (currentUserState && currentUserState.rank) {
      return currentUserState;
    }
    return getArenaState(null, true);
  }

  function render() {
    const enabled = currentSettings.enabled !== false;
    const isContestProblemUrl = /^\/(contest|gym)\/\d+\/problem\//.test(window.location.pathname);
    const contestMode = Boolean(
      currentSettings.contestMode ||
      (currentSettings.autoContestMode !== false && isContestProblemUrl)
    );

    const activeState = resolveActiveState();
    applyArenaAttributes(root, activeState, { enabled, contestMode });
    ensureProgressBar();
    updateFavicon(activeState, enabled);
    updateBrowserThemeColor(activeState, enabled);

    // Persist only the user's own state (never preview or visitor) to localStorage snapshot
    if (currentUserState && currentUserState.rank) {
      saveSnapshot(currentUserState, currentSettings);
    } else if (!enabled) {
      saveSnapshot(getArenaState(null, true), currentSettings);
    }
  }

  async function resolveVisitorIfApplicable(effectiveHandle) {
    if (!currentSettings.visitorMode) {
      currentVisitorState = null;
      return;
    }

    const profileHandle = getProfilePageHandle();
    if (!profileHandle) {
      currentVisitorState = null;
      return;
    }

    if (effectiveHandle && profileHandle.toLowerCase() === effectiveHandle.toLowerCase()) {
      currentVisitorState = null;
      return;
    }

    // Enable smooth cross-fade after first paint for visitor mode
    requestAnimationFrame(() => {
      if (!currentSettings.contestMode) {
        root.classList.add('cf-arena-animated');
      }
    });

    if (/^\/profile\/[^/?#]+/.test(window.location.pathname)) {
      const domParsed = parseProfileDomRating();
      if (domParsed.found) {
        currentVisitorState = getArenaState(domParsed.rating, false);
        render();
        return;
      }
    }

    const res = await sendMessage({ type: 'GET_VISITOR_USER', handle: profileHandle });
    if (res && res.ok && res.data) {
      currentVisitorState = res.data;
      render();
    }
  }

  function parseColorToRgb(colorStr) {
    if (!colorStr || colorStr === 'none' || colorStr === 'transparent') return null;
    const s = colorStr.trim().toLowerCase();
    const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (rgbMatch) {
      const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
      if (a < 0.05) return null;
      return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
    }
    const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (hexMatch) {
      const h = hexMatch[1];
      if (h.length === 3) {
        return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
      }
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    return null;
  }

  function classifyHeatmapCell(rgb) {
    if (!rgb) return null;
    const [r, g, b] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    // White / light-gray empty heatmap cell
    if (r >= 205 && g >= 205 && b >= 205 && max - min <= 30) {
      return '0';
    }
    // Green activity cell -> remap to 4-step rank intensity ramp
    if (g > r + 15 && g > b + 15) {
      // Darker / more saturated greens indicate higher activity on GitHub/CF heatmaps
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lum > 0.72) return '1';
      if (lum > 0.55) return '2';
      if (lum > 0.38) return '3';
      return '4';
    }
    return null;
  }

  function recolorHeatmaps() {
    if (currentSettings.enabled === false) return;
    const scope = document.getElementById('pageContent') || document.body;
    if (!scope) return;

    // 1. SVG heatmap rects (Codeforces native activity calendar & third-party SVG calendars)
    const rects = scope.querySelectorAll('rect');
    rects.forEach((rect) => {
      if (rect.hasAttribute('data-cf-arena-heat')) return;
      const w = parseFloat(rect.getAttribute('width') || '0');
      const h = parseFloat(rect.getAttribute('height') || '0');
      // Only target small square-ish calendar cells (skip large chart backgrounds)
      if ((w > 0 && w > 36) || (h > 0 && h > 36)) return;
      const rawFill = rect.getAttribute('fill') || getComputedStyle(rect).fill;
      const level = classifyHeatmapCell(parseColorToRgb(rawFill));
      if (level !== null) {
        rect.setAttribute('data-cf-arena-heat', level);
      }
    });

    // 2. HTML td/div cells inside heatmap/calendar containers
    const htmlCells = scope.querySelectorAll(
      '[class*="heatmap" i] td, [class*="heatmap" i] div, [class*="activity" i] td, [class*="calendar" i] td, [id*="heatmap" i] td, [id*="heatmap" i] div'
    );
    htmlCells.forEach((el) => {
      if (el.hasAttribute('data-cf-arena-heat')) return;
      if (el.children.length > 0) return;
      const box = el.getBoundingClientRect();
      if (box.width < 4 || box.height < 4 || box.width > 34 || box.height > 34) return;
      const level = classifyHeatmapCell(parseColorToRgb(getComputedStyle(el).backgroundColor));
      if (level !== null) {
        el.setAttribute('data-cf-arena-heat', level);
      }
    });

    // 3. Fix unreadable dark text inside SVG charts & heatmap titles
    const textNodes = scope.querySelectorAll(
      'svg text, [class*="heatmap" i] h1, [class*="heatmap" i] h2, [class*="heatmap" i] h3, [class*="heatmap" i] h4, [class*="heatmap" i] span, [class*="heatmap" i] p, [class*="activity" i] h3, [class*="activity" i] span'
    );
    textNodes.forEach((el) => {
      if (el.hasAttribute('data-cf-arena-chart-text')) return;
      const isSvgText = el.tagName.toLowerCase() === 'text';
      const rawColor = isSvgText
        ? (el.getAttribute('fill') || getComputedStyle(el).fill)
        : getComputedStyle(el).color;
      const rgb = parseColorToRgb(rawColor);
      if (!rgb) return;
      const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
      if (lum < 0.32) {
        el.setAttribute('data-cf-arena-chart-text', 'true');
      }
    });
  }

  let heatmapTimer = null;
  function scheduleHeatmapRecolor() {
    if (heatmapTimer) return;
    heatmapTimer = setTimeout(() => {
      heatmapTimer = null;
      recolorHeatmaps();
    }, 180);
  }

  function expandCommentsBelowSidebar() {
    if (!/^\/blog\/entry\//.test(window.location.pathname)) return;
    const sidebar = document.getElementById('sidebar');
    const commentsRoot = document.querySelector('#pageContent .comments');
    if (!sidebar || !commentsRoot) return;

    const sidebarRect = sidebar.getBoundingClientRect();
    const sidebarBottomDoc = sidebarRect.bottom + window.scrollY;
    const topLevelComments = commentsRoot.querySelectorAll('.comment');

    topLevelComments.forEach((comment) => {
      // Only expand top-level comment containers (not nested children inside an already-expanded comment)
      if (comment.parentElement && comment.parentElement.closest('.comment')) {
        comment.classList.remove('cf-arena-comment-wide');
        return;
      }
      if (currentSettings.enabled === false) {
        comment.classList.remove('cf-arena-comment-wide');
        return;
      }
      const rect = comment.getBoundingClientRect();
      const topDoc = rect.top + window.scrollY;
      if (topDoc > sidebarBottomDoc + 18) {
        comment.classList.add('cf-arena-comment-wide');
      } else {
        comment.classList.remove('cf-arena-comment-wide');
      }
    });
  }

  function startHeatmapObserver() {
    recolorHeatmaps();
    expandCommentsBelowSidebar();
    window.addEventListener('resize', () => {
      expandCommentsBelowSidebar();
    }, { passive: true });
    const scope = document.getElementById('pageContent') || document.body;
    if (!scope || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      scheduleHeatmapRecolor();
      expandCommentsBelowSidebar();
    });
    observer.observe(scope, { childList: true, subtree: true });
  }

  async function init() {
    const localData = await storageGet(ext.storage.local, ['userState', 'settings']);
    const sessionArea = ext.storage && ext.storage.session ? ext.storage.session : null;
    const sessionData = sessionArea ? await storageGet(sessionArea, ['previewRating']) : {};

    currentSettings = { ...DEFAULT_SETTINGS, ...(localData.settings || {}) };
    currentUserState = localData.userState || null;
    currentPreviewRating = sessionData.previewRating ?? null;

    render();
    startHeatmapObserver();

    const detectedHandle = detectLoggedInHandle();
    const effectiveHandle = detectedHandle || (currentSettings.manualHandle || '').trim();

    // Sync user state with background service worker
    const syncRes = await sendMessage({ type: 'SYNC_USER', handle: effectiveHandle });
    if (syncRes && syncRes.data) {
      currentUserState = syncRes.data;
      render();
    }

    await resolveVisitorIfApplicable(effectiveHandle);
  }

  if (ext.storage && ext.storage.onChanged) {
    ext.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local') {
        let shouldRecomputeVisitor = false;
        if (changes.settings) {
          currentSettings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
          shouldRecomputeVisitor = true;
        }
        if (changes.userState) {
          currentUserState = changes.userState.newValue || null;
        }
        render();
        if (shouldRecomputeVisitor) {
          const effectiveHandle = detectLoggedInHandle() || (currentSettings.manualHandle || '').trim();
          resolveVisitorIfApplicable(effectiveHandle);
        }
      } else if (areaName === 'session' && changes.previewRating) {
        currentPreviewRating = changes.previewRating.newValue ?? null;
        render();
      }
    });
  }

  if (ext.runtime && ext.runtime.onMessage) {
    ext.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'PREVIEW_UPDATE') {
        currentPreviewRating = msg.rating ?? null;
        render();
      }
    });
  }

  init();
})();
