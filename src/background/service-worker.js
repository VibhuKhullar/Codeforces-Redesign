'use strict';

if (typeof importScripts === 'function' && typeof globalThis.CFArena === 'undefined') {
  importScripts('../utils/arena.js');
}

const ext = globalThis.browser ?? globalThis.chrome;
const { getArenaState } = globalThis.CFArena;

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MIN_API_INTERVAL_MS = 2100; // Codeforces API limit: 1 req / 2 sec

const DEFAULT_SETTINGS = {
  enabled: true,
  manualHandle: '',
  visitorMode: true,
  contestMode: false,
  autoContestMode: true,
};

let lastApiCallAt = 0;
const visitorCache = new Map();

function storageGet(area, keys) {
  return new Promise((resolve) => {
    try {
      area.get(keys, (res) => resolve(res || {}));
    } catch (_) {
      resolve({});
    }
  });
}

function storageSet(area, items) {
  return new Promise((resolve) => {
    try {
      area.set(items, () => resolve());
    } catch (_) {
      resolve();
    }
  });
}

function getSessionArea() {
  return ext.storage && ext.storage.session ? ext.storage.session : null;
}

async function fetchCodeforcesUser(handle) {
  const now = Date.now();
  const elapsed = now - lastApiCallAt;
  if (elapsed < MIN_API_INTERVAL_MS) {
    await new Promise((r) => setTimeout(r, MIN_API_INTERVAL_MS - elapsed));
  }
  lastApiCallAt = Date.now();

  const url = `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (!payload || payload.status !== 'OK' || !Array.isArray(payload.result) || payload.result.length === 0) {
    throw new Error((payload && payload.comment) || 'Codeforces API returned FAILED');
  }
  return payload.result[0];
}

async function handleSyncUser(handle, force) {
  const cleanHandle = typeof handle === 'string' ? handle.trim() : '';
  const { userState: existing } = await storageGet(ext.storage.local, ['userState']);

  if (!cleanHandle) {
    const guestState = {
      handle: null,
      isGuest: true,
      ...getArenaState(null, true),
      updatedAt: Date.now(),
      lastError: null,
    };
    await storageSet(ext.storage.local, { userState: guestState });
    return { ok: true, data: guestState, fromCache: false };
  }

  const sameHandle =
    existing &&
    typeof existing.handle === 'string' &&
    existing.handle.toLowerCase() === cleanHandle.toLowerCase();

  const isFresh =
    sameHandle &&
    !existing.isGuest &&
    typeof existing.updatedAt === 'number' &&
    existing.updatedAt > 0 &&
    Date.now() - existing.updatedAt < CACHE_TTL_MS;

  if (isFresh && !force) {
    return { ok: true, data: existing, fromCache: true };
  }

  try {
    const user = await fetchCodeforcesUser(cleanHandle);
    const hasRating = user.rating !== undefined && user.rating !== null;
    const arenaState = getArenaState(hasRating ? user.rating : null, false);

    const nextState = {
      handle: user.handle || cleanHandle,
      isGuest: false,
      ...arenaState,
      maxRating: user.maxRating ?? null,
      cfRank: user.rank || (hasRating ? arenaState.label.toLowerCase() : 'unrated'),
      avatar: user.titlePhoto || user.avatar || null,
      updatedAt: Date.now(),
      lastError: null,
    };

    await storageSet(ext.storage.local, { userState: nextState });
    return { ok: true, data: nextState, fromCache: false };
  } catch (err) {
    const errorMessage = err && err.message ? err.message : 'Network error';

    if (sameHandle && existing) {
      // Preserve last valid cached rating/rank on API failure
      const preserved = {
        ...existing,
        lastError: errorMessage,
        lastAttemptAt: Date.now(),
      };
      await storageSet(ext.storage.local, { userState: preserved });
      return { ok: false, data: preserved, error: errorMessage, preserved: true };
    }

    const fallbackState = {
      handle: cleanHandle,
      isGuest: false,
      ...getArenaState(null, false),
      updatedAt: 0,
      lastAttemptAt: Date.now(),
      lastError: errorMessage,
    };
    await storageSet(ext.storage.local, { userState: fallbackState });
    return { ok: false, data: fallbackState, error: errorMessage, preserved: false };
  }
}

async function handleGetVisitorUser(handle) {
  const cleanHandle = typeof handle === 'string' ? handle.trim() : '';
  if (!cleanHandle) {
    return { ok: false, error: 'Missing handle' };
  }
  const key = cleanHandle.toLowerCase();
  const cached = visitorCache.get(key);
  if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
    return { ok: true, data: cached, fromCache: true };
  }
  try {
    const user = await fetchCodeforcesUser(cleanHandle);
    const hasRating = user.rating !== undefined && user.rating !== null;
    const arenaState = getArenaState(hasRating ? user.rating : null, false);
    const data = {
      handle: user.handle || cleanHandle,
      isGuest: false,
      ...arenaState,
      updatedAt: Date.now(),
    };
    visitorCache.set(key, data);
    return { ok: true, data, fromCache: false };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Visitor fetch failed' };
  }
}

ext.runtime.onInstalled.addListener(async () => {
  const stored = await storageGet(ext.storage.local, ['settings']);
  if (!stored.settings) {
    await storageSet(ext.storage.local, { settings: DEFAULT_SETTINGS });
  }
});

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  (async () => {
    switch (message.type) {
      case 'SYNC_USER': {
        const res = await handleSyncUser(message.handle, Boolean(message.force));
        sendResponse(res);
        break;
      }
      case 'GET_VISITOR_USER': {
        const res = await handleGetVisitorUser(message.handle);
        sendResponse(res);
        break;
      }
      case 'GET_STATE': {
        const localData = await storageGet(ext.storage.local, ['userState', 'settings']);
        const sessionArea = getSessionArea();
        const sessionData = sessionArea ? await storageGet(sessionArea, ['previewRating']) : {};
        sendResponse({
          ok: true,
          userState: localData.userState || null,
          settings: { ...DEFAULT_SETTINGS, ...(localData.settings || {}) },
          previewRating: sessionData.previewRating ?? null,
        });
        break;
      }
      case 'SET_PREVIEW': {
        const sessionArea = getSessionArea();
        const rating = message.rating === null || message.rating === undefined ? null : Number(message.rating);
        if (sessionArea) {
          if (rating === null || Number.isNaN(rating)) {
            await new Promise((r) => sessionArea.remove(['previewRating'], r));
          } else {
            await storageSet(sessionArea, { previewRating: rating });
          }
        }
        sendResponse({ ok: true, previewRating: rating });
        break;
      }
      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })();

  return true; // keep message channel open for async response
});
