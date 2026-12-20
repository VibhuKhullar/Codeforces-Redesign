(function (rootScope) {
  'use strict';

  const SNAPSHOT_KEY = 'cf_arena_snapshot_v1';

  const RANKS = [
    { name: 'newbie', label: 'Newbie', min: -Infinity, max: 1199, color: '#808080', nextColor: '#00a859', intensities: [0.25, 0.55, 0.85] },
    { name: 'pupil', label: 'Pupil', min: 1200, max: 1399, color: '#00a859', nextColor: '#03a89e', intensities: [0.35, 0.85] },
    { name: 'specialist', label: 'Specialist', min: 1400, max: 1599, color: '#03a89e', nextColor: '#3b82f6', intensities: [0.35, 0.85] },
    { name: 'expert', label: 'Expert', min: 1600, max: 1899, color: '#3b82f6', nextColor: '#a855f7', intensities: [0.25, 0.55, 0.90] },
    { name: 'candidate-master', label: 'Candidate Master', min: 1900, max: 2099, color: '#a855f7', nextColor: '#f59e0b', intensities: [0.35, 0.85] },
    { name: 'master', label: 'Master', min: 2100, max: 2299, color: '#f59e0b', nextColor: '#ff8c00', intensities: [0.35, 0.85] },
    { name: 'international-master', label: 'International Master', min: 2300, max: 2399, color: '#ff8c00', nextColor: '#ef4444', intensities: [1.00] },
    { name: 'grandmaster', label: 'Grandmaster', min: 2400, max: 2599, color: '#ef4444', nextColor: '#dc2626', intensities: [0.40, 0.90] },
    { name: 'international-grandmaster', label: 'International Grandmaster', min: 2600, max: 2999, color: '#dc2626', nextColor: '#ff1e1e', intensities: [0.30, 0.52, 0.75, 1.00] },
    { name: 'legendary-grandmaster', label: 'Legendary Grandmaster', min: 3000, max: Infinity, color: '#ff1e1e', nextColor: '#ff1e1e', intensities: [0.50, 0.78, 1.00] },
  ];

  const RANK_LABELS = {
    guest: 'Guest',
    unrated: 'Unrated',
    newbie: 'Newbie',
    pupil: 'Pupil',
    specialist: 'Specialist',
    expert: 'Expert',
    'candidate-master': 'Candidate Master',
    master: 'Master',
    'international-master': 'International Master',
    grandmaster: 'Grandmaster',
    'international-grandmaster': 'International Grandmaster',
    'legendary-grandmaster': 'Legendary Grandmaster',
  };

  const TIER_ROMAN = ['I', 'II', 'III', 'IV'];

  /**
   * Compute full Arena visual state for a given Codeforces rating.
   * @param {number|null|undefined} rating
   * @param {boolean} [isGuest=false]
   */
  function getArenaState(rating, isGuest) {
    if (isGuest || rating === null || rating === undefined || rating === '' || Number.isNaN(Number(rating))) {
      return {
        rank: isGuest ? 'guest' : 'unrated',
        label: isGuest ? 'Guest' : 'Unrated',
        rating: null,
        subTier: 1,
        totalTiers: 1,
        tierRoman: 'I',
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
      label: rank.label,
      rating: numericRating,
      subTier,
      totalTiers,
      tierRoman: TIER_ROMAN[subTier - 1] || String(subTier),
      intensity,
      subTierProgress,
      nextMilestone,
      primaryColor: rank.color,
      nextColor: rank.nextColor,
    };
  }

  /**
   * Apply Arena attributes & CSS custom properties onto a root element (<html>).
   * @param {HTMLElement} root
   * @param {ReturnType<typeof getArenaState>} state
   * @param {{ enabled?: boolean, contestMode?: boolean }} [options]
   */
  function applyArenaAttributes(root, state, options) {
    if (!root || !state) return;
    const opts = options || {};
    const enabled = opts.enabled !== false;
    const contestMode = Boolean(opts.contestMode);

    if (!enabled) {
      root.setAttribute('data-cf-arena', 'disabled');
      root.removeAttribute('data-cf-rank');
      root.removeAttribute('data-cf-tier');
      root.removeAttribute('data-cf-contest-mode');
      root.style.removeProperty('--arena-intensity');
      root.style.removeProperty('--arena-primary');
      root.style.removeProperty('--arena-next');
      root.style.removeProperty('--arena-progress');
      return;
    }

    root.setAttribute('data-cf-arena', 'enabled');
    root.setAttribute('data-cf-rank', state.rank);
    root.setAttribute('data-cf-tier', String(state.subTier));
    root.setAttribute('data-cf-contest-mode', contestMode ? 'true' : 'false');

    root.style.setProperty('--arena-intensity', String(state.intensity));
    root.style.setProperty('--arena-primary', state.primaryColor);
    root.style.setProperty('--arena-next', state.nextColor);
    root.style.setProperty('--arena-progress', state.subTierProgress + '%');
  }

  const api = {
    SNAPSHOT_KEY,
    RANKS,
    RANK_LABELS,
    TIER_ROMAN,
    getArenaState,
    applyArenaAttributes,
  };

  rootScope.CFArena = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
