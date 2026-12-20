(function () {
  'use strict';

  const ext = globalThis.browser ?? globalThis.chrome;
  const { RANK_LABELS, TIER_ROMAN, getArenaState } = globalThis.CFArena;

  const DEFAULT_SETTINGS = {
    enabled: true,
    manualHandle: '',
    visitorMode: true,
    contestMode: false,
    autoContestMode: true,
  };

  const els = {
    popupRoot: document.getElementById('popupRoot'),
    toggleEnabled: document.getElementById('toggleEnabled'),
    toggleVisitor: document.getElementById('toggleVisitor'),
    toggleContest: document.getElementById('toggleContest'),
    handleText: document.getElementById('handleText'),
    previewPill: document.getElementById('previewPill'),
    rankLine: document.getElementById('rankLine'),
    ratingBadge: document.getElementById('ratingBadge'),
    progressWrap: document.getElementById('progressWrap'),
    progressLabel: document.getElementById('progressLabel'),
    milestoneLabel: document.getElementById('milestoneLabel'),
    errorBanner: document.getElementById('errorBanner'),
    manualHandleInput: document.getElementById('manualHandleInput'),
    saveHandleBtn: document.getElementById('saveHandleBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    previewSlider: document.getElementById('previewSlider'),
    previewReadout: document.getElementById('previewReadout'),
    resetPreviewBtn: document.getElementById('resetPreviewBtn'),
  };

  let settings = { ...DEFAULT_SETTINGS };
  let userState = null;
  let previewRating = null;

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

  function saveSettings(nextSettings) {
    settings = { ...settings, ...nextSettings };
    return new Promise((resolve) => {
      ext.storage.local.set({ settings }, () => resolve());
    });
  }

  function renderUI() {
    const enabled = settings.enabled !== false;
    els.toggleEnabled.checked = enabled;
    els.toggleVisitor.checked = settings.visitorMode !== false;
    els.toggleContest.checked = Boolean(settings.contestMode);
    els.popupRoot.classList.toggle('is-disabled', !enabled);

    const isPreview = previewRating !== null && previewRating !== undefined;
    const displayState = isPreview
      ? getArenaState(previewRating, false)
      : (userState && userState.rank ? userState : getArenaState(null, true));

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--arena-primary', displayState.primaryColor || '#64748b');
    rootStyle.setProperty('--arena-next', displayState.nextColor || '#808080');
    rootStyle.setProperty('--arena-intensity', String(displayState.intensity ?? 0.2));
    rootStyle.setProperty('--arena-progress', (displayState.subTierProgress || 0) + '%');

    if (isPreview) {
      els.handleText.textContent = 'Sandbox Preview';
      els.previewPill.hidden = false;
      els.previewReadout.textContent = `${displayState.label} · ${displayState.rating} (${Math.round(displayState.intensity * 100)}% aura)`;
      els.previewSlider.value = String(previewRating);
    } else {
      els.previewPill.hidden = true;
      els.handleText.textContent =
        userState && userState.handle ? userState.handle : 'Guest';
      els.previewReadout.textContent = 'Drag to test any rank aura';
      if (userState && typeof userState.rating === 'number') {
        els.previewSlider.value = String(Math.min(3500, Math.max(800, userState.rating)));
      }
    }

    const label = RANK_LABELS[displayState.rank] || displayState.label || 'Guest';
    const roman = displayState.tierRoman || TIER_ROMAN[(displayState.subTier || 1) - 1] || 'I';
    els.rankLine.textContent =
      displayState.rank === 'guest' || displayState.rank === 'unrated'
        ? label
        : `${label} · Tier ${roman}`;

    els.ratingBadge.textContent =
      typeof displayState.rating === 'number' ? String(displayState.rating) : '—';

    const showProgress = displayState.rank !== 'guest' && displayState.rank !== 'unrated';
    els.progressWrap.style.display = showProgress ? 'block' : 'none';
    if (showProgress) {
      els.progressLabel.textContent = `${displayState.subTierProgress}% in Tier ${roman}`;
      els.milestoneLabel.textContent = displayState.nextMilestone
        ? `Next: ${displayState.nextMilestone}`
        : '';
    }

    if (!isPreview && userState && userState.lastError) {
      els.errorBanner.hidden = false;
      els.errorBanner.textContent = `API fallback active (${userState.lastError})`;
    } else {
      els.errorBanner.hidden = true;
    }
  }

  async function loadInitialState() {
    const res = await sendMessage({ type: 'GET_STATE' });
    if (res && res.ok) {
      settings = { ...DEFAULT_SETTINGS, ...(res.settings || {}) };
      userState = res.userState || null;
      previewRating = res.previewRating ?? null;
      els.manualHandleInput.value = settings.manualHandle || '';
    }
    renderUI();
  }

  els.toggleEnabled.addEventListener('change', async () => {
    await saveSettings({ enabled: els.toggleEnabled.checked });
    renderUI();
  });

  els.toggleVisitor.addEventListener('change', async () => {
    await saveSettings({ visitorMode: els.toggleVisitor.checked });
  });

  els.toggleContest.addEventListener('change', async () => {
    await saveSettings({ contestMode: els.toggleContest.checked });
  });

  els.saveHandleBtn.addEventListener('click', async () => {
    const handle = els.manualHandleInput.value.trim();
    await saveSettings({ manualHandle: handle });
    els.saveHandleBtn.disabled = true;
    const res = await sendMessage({ type: 'SYNC_USER', handle, force: true });
    els.saveHandleBtn.disabled = false;
    if (res && res.data) {
      userState = res.data;
    }
    renderUI();
  });

  els.manualHandleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      els.saveHandleBtn.click();
    }
  });

  els.refreshBtn.addEventListener('click', async () => {
    const handle = els.manualHandleInput.value.trim() || (userState && userState.handle) || '';
    els.refreshBtn.disabled = true;
    const res = await sendMessage({ type: 'SYNC_USER', handle, force: true });
    els.refreshBtn.disabled = false;
    if (res && res.data) {
      userState = res.data;
    }
    renderUI();
  });

  els.previewSlider.addEventListener('input', async () => {
    previewRating = Number(els.previewSlider.value);
    renderUI();
    await sendMessage({ type: 'SET_PREVIEW', rating: previewRating });
  });

  els.resetPreviewBtn.addEventListener('click', async () => {
    previewRating = null;
    await sendMessage({ type: 'SET_PREVIEW', rating: null });
    renderUI();
  });

  loadInitialState();
})();
