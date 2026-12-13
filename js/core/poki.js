// Thin, defensive wrapper around the official Poki SDK (loaded from Poki's CDN in index.html).
// Every call is safe when the SDK is missing (local dev, ad blockers, offline): the game stays playable.
const sdk = () => (typeof window !== 'undefined' ? window.PokiSDK : undefined);

function safe(fn) {
  try { return fn(); } catch (e) { console.warn('[Poki]', e); return undefined; }
}

function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(fallback); } }, ms);
    Promise.resolve(promise).then(
      (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } },
      () => { if (!done) { done = true; clearTimeout(t); resolve(fallback); } },
    );
  });
}

// ?devads=1 simulates ads locally so ad flows can be tested without the SDK.
const DEV_ADS = typeof location !== 'undefined' && /[?&]devads=1/.test(location.search);

export const Poki = {
  available: false,
  initialized: false,
  inGameplay: false,
  loadingDone: false,

  async init() {
    if (!sdk()) {
      console.info('[Poki] SDK not found - running without ads.');
      return false;
    }
    this.available = true;
    const ok = await withTimeout(sdk().init().then(() => true), 5000, false);
    // init() rejects when an ad blocker is active; the SDK is still callable afterwards.
    this.initialized = ok;
    if (/[?&]pokiDebug=1/.test(location.search)) safe(() => sdk().setDebug(true));
    return ok;
  },

  loadingFinished() {
    if (this.loadingDone) return;
    this.loadingDone = true;
    if (sdk()) safe(() => sdk().gameLoadingFinished());
  },

  gameplayStart() {
    if (this.inGameplay) return;
    this.inGameplay = true;
    if (sdk()) safe(() => sdk().gameplayStart());
  },

  gameplayStop() {
    if (!this.inGameplay) return;
    this.inGameplay = false;
    if (sdk()) safe(() => sdk().gameplayStop());
  },

  // Interstitial at natural breaks only. Resolves when the ad is finished (or skipped/unavailable).
  commercialBreak(onStart) {
    this.gameplayStop();
    if (DEV_ADS) return devAd(onStart, 1200).then(() => undefined);
    if (!sdk()) return Promise.resolve();
    const p = safe(() => sdk().commercialBreak(() => onStart && onStart()));
    return withTimeout(p, 60000, undefined);
  },

  // Opt-in rewarded ad. Resolves true only if the player should get the reward.
  rewardedBreak(onStart) {
    this.gameplayStop();
    if (DEV_ADS) return devAd(onStart, 1500).then(() => true);
    if (!sdk()) return Promise.resolve(false);
    const p = safe(() => sdk().rewardedBreak({ size: 'medium', onStart: () => onStart && onStart() }));
    return withTimeout(Promise.resolve(p).then((s) => !!s), 90000, false);
  },

  get adsPossible() {
    return DEV_ADS || this.available;
  },
};

function devAd(onStart, ms) {
  return new Promise((resolve) => {
    if (onStart) onStart();
    const el = document.createElement('div');
    el.className = 'dev-ad';
    el.textContent = 'Simulated ad (dev mode)';
    document.body.appendChild(el);
    setTimeout(() => { el.remove(); resolve(); }, ms);
  });
}
