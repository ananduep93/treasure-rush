// Fullscreen button support.
// - Uses the Fullscreen API (with the older webkit names for Safari on iPad and older Chrome).
// - On phones, also tries to lock the screen sideways once fullscreen starts (Android Chrome).
// - The button is hidden when the game runs inside another page (Poki's player, an iframe),
//   because the host page owns fullscreen there, and when the browser can't go fullscreen
//   (Safari on iPhone). iPhone players get an "Add to Home Screen" tip instead.

const doc = document;
const root = doc.documentElement;

function embedded() {
  try { return window.self !== window.top; } catch (e) { return true; }
}

function element() {
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

function apiAvailable() {
  if (!root.requestFullscreen && !root.webkitRequestFullscreen) return false;
  const enabled = doc.fullscreenEnabled !== undefined ? doc.fullscreenEnabled : doc.webkitFullscreenEnabled;
  return enabled !== false;
}

// Running as an installed home-screen app (already full screen).
function standalone() {
  return (window.matchMedia && (window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches)) ||
    window.navigator.standalone === true;
}

// Already filling the whole screen (a home-screen app opened in fullscreen mode, or the
// browser's own fullscreen). A home-screen app that still shows the phone's status bar
// (standalone) is not, so it keeps the button.
function alreadyFull() {
  return !!(window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) && !element();
}

function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPod/.test(ua) || (/iPad/.test(ua) && !root.requestFullscreen && !root.webkitRequestFullscreen);
}

export const Fullscreen = {
  // Show our own button only on our own page, when the browser supports it.
  get available() { return !embedded() && !alreadyFull() && apiAvailable(); },
  // iPhone Safari has no page fullscreen: suggest Add to Home Screen instead.
  get showIosTip() { return !embedded() && !standalone() && !apiAvailable() && isIOS(); },
  get active() { return !!element(); },

  async enter() {
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) { return false; }
    // Phones: keep the game sideways. Desktop browsers reject this, which is fine.
    try {
      if (screen.orientation && screen.orientation.lock && matchMedia('(pointer: coarse)').matches) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) { /* not supported */ }
    return true;
  },

  async exit() {
    try {
      if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    } catch (e) { /* ignore */ }
    try {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    } catch (e) { /* ignore */ }
  },

  toggle() { return this.active ? this.exit() : this.enter(); },

  onChange(cb) {
    doc.addEventListener('fullscreenchange', cb);
    doc.addEventListener('webkitfullscreenchange', cb);
  },
};
