(function () {
  'use strict';

  const { SNAPSHOT_KEY, getArenaState, applyArenaAttributes } = globalThis.CFArena;
  const root = document.documentElement;

  let snapshot = null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (raw) {
      snapshot = JSON.parse(raw);
    }
  } catch (_) {
    snapshot = null;
  }

  const enabled = snapshot ? snapshot.enabled !== false : true;
  if (!enabled) {
    applyArenaAttributes(root, null, { enabled: false });
    return;
  }

  const isContestProblemUrl = /^\/(contest|gym)\/\d+\/problem\//.test(window.location.pathname);
  const contestMode = Boolean(
    (snapshot && snapshot.contestMode) ||
    ((!snapshot || snapshot.autoContestMode !== false) && isContestProblemUrl)
  );

  const state =
    snapshot && snapshot.state && snapshot.state.rank
      ? snapshot.state
      : getArenaState(null, true);

  applyArenaAttributes(root, state, { enabled: true, contestMode });
})();
