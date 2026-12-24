// Thin, defensive wrapper around the official Poki SDK (loaded from Poki's CDN in index.html).
// Every call is safe when the SDK is missing (local dev, ad blockers, offline): the game stays playable.
const sdk = () => (typeof window !== 'undefined' ? window.PokiSDK : undefined);

function safe(fn) {
  try { return fn(); } catch (e) { console.warn('[Poki]', e); return undefined; }
}

// Ad calls: give up if no ad has started after `ms`. Once an ad is on screen, wait for it to end,
// however long it takes, so the game never carries on (or sends events) underneath it.
function adWithTimeout(call, ms, fallback, onStart) {
  return new Promise((resolve) => {
    let t = 0, done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    t = setTimeout(() => finish(fallback), ms);
    const started = () => {
      if (done) return;
      clearTimeout(t);
      if (onStart) onStart();
    };
    Promise.resolve(safe(() => call(started))).then(finish, () => finish(fallback));
  });
}

// The SDK script loads on its own (async), often after the game's code. Wait for it to arrive,
// fail (ad blocker, offline) or take too long.
function sdkReady(ms) {
  const tag = document.getElementById('poki-sdk');
  if (sdk() || !tag || tag.dataset.done) return Promise.resolve(!!sdk());
  const loaded = new Promise((resolve) => {
    tag.addEventListener('load', () => resolve(!!sdk()));
    tag.addEventListener('error', () => resolve(false));
  });
  return withTimeout(loaded, ms, false);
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

/* dev:start (everything between dev marks is left out of the Poki build) */
// ?devads=1 simulates ads locally so ad flows can be tested without the SDK.
const DEV_ADS = typeof location !== 'undefined' && /[?&]devads=1/.test(location.search);
/* dev:end */

export const Poki = {
  available: false,
  initialized: false,
  inGameplay: false,
  loadingDone: false,

  async init() {
    if (!(await sdkReady(5000))) {
      console.info('[Poki] SDK not found - running without ads.');
      return false;
    }
    this.available = true;
    const ok = await withTimeout(Promise.resolve(safe(() => sdk().init().then(() => true))), 5000, false);
    // init() rejects when an ad blocker is active; the SDK is still callable afterwards.
    this.initialized = !!ok;
    // Phones: move Poki's pill below our hearts and above the arrow buttons.
    if (sdk().movePill) safe(() => sdk().movePill(30, 0));
    /* dev:start */
    if (/[?&]pokiDebug=1/.test(location.search)) safe(() => sdk().setDebug(true));
    /* dev:end */
    return this.initialized;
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
    /* dev:start */
    if (DEV_ADS) return devAd(onStart, 1200).then(() => undefined);
    /* dev:end */
    if (!sdk()) return Promise.resolve();
    return adWithTimeout((started) => sdk().commercialBreak(started), 60000, undefined, onStart);
  },

  // Opt-in rewarded ad. Resolves true only if the player should get the reward.
  rewardedBreak(onStart) {
    this.gameplayStop();
    /* dev:start */
    if (DEV_ADS) return devAd(onStart, 1500).then(() => true);
    /* dev:end */
    if (!sdk()) return Promise.resolve(false);
    return adWithTimeout((started) => sdk().rewardedBreak(started), 90000, false, onStart).then((s) => s === true);
  },

  get adsPossible() {
    /* dev:start */
    if (DEV_ADS) return true;
    /* dev:end */
    return this.available;
  },
};

/* dev:start */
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
/* dev:end */
