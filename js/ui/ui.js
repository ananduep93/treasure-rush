// DOM menus, HUD, toasts and banners layered over the canvas.
import { THEMES } from '../world/themes.js';
import { UPGRADES, LEVEL_COUNT, PLAYER } from '../config.js';
import { drawPortrait } from '../art/characters.js';
import { Fullscreen } from '../core/fullscreen.js';

const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21.4l-1.4-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.6L12 21.4z"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0110 0v3h1.5c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-13C4.7 22 4 21.3 4 20.5v-9C4 10.7 4.7 10 5.5 10H7zm2 0h6V7a3 3 0 00-6 0v3z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.5"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.5"/></svg>';
const FS_ENTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6v2.5H5.5V9zM15 3h6v6h-2.5V5.5H15zM21 15v6h-6v-2.5h3.5V15zM9 21H3v-6h2.5v3.5H9z"/></svg>';
const FS_EXIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3H9v6H3V6.5h3.5zM15 3h2.5v3.5H21V9h-6zM21 15v2.5h-3.5V21H15v-6zM9 21H6.5v-3.5H3V15h6z"/></svg>';
// Poki rule: rewarded-ad buttons carry a clear video icon and are never green.
const AD = '<span class="ad-icon" aria-hidden="true">🎬</span>';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class UI {
  constructor(game) {
    this.game = game;
    this.screens = document.getElementById('screens');
    this.hud = document.getElementById('hud');
    this.toastEl = document.getElementById('toast');
    this.bannerEl = document.getElementById('banner');
    this.current = null;
    this.hudCache = {};
    this.buildHud();
    this.setupFullscreen();
    this.screens.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      this.game.sfx('click');
      this.game.onAction(btn.dataset.action, btn.dataset);
    });
    this.screens.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.setting) this.game.onSetting(el.dataset.setting, el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value);
    });
    this.screens.addEventListener('change', (e) => {
      const el = e.target;
      if (el.tagName === 'SELECT' && el.dataset.setting) this.game.onSetting(el.dataset.setting, el.value);
    });
  }

  // ---------------- HUD ----------------
  buildHud() {
    this.hud.innerHTML = `
      <div class="hud-left">
        <canvas class="portrait" width="128" height="128"></canvas>
        <div class="hud-stack">
          <div class="hearts"></div>
          <div class="energy"><div class="energy-fill"></div><span class="energy-label">BLASTER</span></div>
        </div>
      </div>
      <div class="hud-center"><div class="level-chip"></div></div>
      <div class="hud-right">
        <div class="coin-chip"><span class="coin-icon"></span><span class="coin-count">0</span></div>
        <div class="score-chip">0</div>
        <button class="icon-btn fs-btn" aria-label="Full screen">${FS_ENTER}</button>
        <button class="icon-btn pause-btn" aria-label="Pause">${PAUSE}</button>
      </div>`;
    const pc = this.hud.querySelector('.portrait');
    drawPortrait(pc.getContext('2d'), 128);
    this.heartsEl = this.hud.querySelector('.hearts');
    this.energyFill = this.hud.querySelector('.energy-fill');
    this.energyEl = this.hud.querySelector('.energy');
    this.coinEl = this.hud.querySelector('.coin-count');
    this.scoreEl = this.hud.querySelector('.score-chip');
    this.levelChip = this.hud.querySelector('.level-chip');
    this.hud.querySelector('.pause-btn').addEventListener('click', (e) => {
      e.preventDefault();
      e.currentTarget.blur();
      this.game.onAction('pause');
    });
  }

  // Fullscreen: one button in the HUD while playing, one in the corner on menus.
  setupFullscreen() {
    const corner = document.createElement('button');
    corner.className = 'icon-btn fs-btn fs-corner';
    corner.id = 'fs-corner';
    document.getElementById('stage').appendChild(corner);
    document.body.classList.toggle('no-fs', !Fullscreen.available);
    const sync = () => {
      const on = Fullscreen.active;
      document.body.classList.toggle('is-fs', on);
      for (const b of document.querySelectorAll('.fs-btn')) {
        b.innerHTML = on ? FS_EXIT : FS_ENTER;
        b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
        b.title = on ? 'Exit full screen' : 'Full screen';
      }
    };
    for (const b of document.querySelectorAll('.fs-btn')) {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.blur(); // so Space (jump) never presses it again
        this.game.sfx('click');
        Fullscreen.toggle();
      });
    }
    Fullscreen.onChange(sync);
    sync();
  }

  showHud(v) {
    this.hud.classList.toggle('hidden', !v);
    document.body.classList.toggle('in-game', v);
  }

  updateHud(level) {
    const p = level.player;
    const c = this.hudCache;
    const hk = p.hearts + '/' + p.maxHearts;
    if (c.hearts !== hk) {
      c.hearts = hk;
      let h = '';
      for (let i = 0; i < p.maxHearts; i++) h += `<span class="heart ${i < p.hearts ? 'full' : 'empty'}">${HEART}</span>`;
      this.heartsEl.innerHTML = h;
      if (c.heartsPrev !== undefined && p.hearts < c.heartsPrev) {
        this.heartsEl.classList.remove('hit');
        void this.heartsEl.offsetWidth;
        this.heartsEl.classList.add('hit');
      }
      c.heartsPrev = p.hearts;
    }
    const e = Math.round((p.energy / PLAYER.energyMax) * 100);
    const over = p.overheat > 0;
    if (c.energy !== e || c.over !== over) {
      c.energy = e;
      c.over = over;
      this.energyFill.style.transform = `scaleX(${over ? 1 - p.overheat / PLAYER.overheatTime : e / 100})`;
      this.energyEl.classList.toggle('overheat', over);
      this.energyEl.classList.toggle('low', !over && e < 25);
    }
    if (c.coins !== level.stats.coins) {
      c.coins = level.stats.coins;
      this.coinEl.textContent = level.stats.coins;
    }
    if (c.score !== level.stats.score) {
      c.score = level.stats.score;
      this.scoreEl.textContent = level.stats.score.toLocaleString();
    }
    const lk = level.index;
    if (c.level !== lk) {
      c.level = lk;
      this.levelChip.textContent = `${level.index + 1}. ${level.theme.name}`;
    }
  }

  resetHud() { this.hudCache = {}; }

  // ---------------- toasts & banners ----------------
  toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    this.toastEl.appendChild(el);
    setTimeout(() => el.classList.add('out'), 1700);
    setTimeout(() => el.remove(), 2200);
    while (this.toastEl.children.length > 3) this.toastEl.firstChild.remove();
  }

  banner(index) {
    const t = THEMES[index];
    this.bannerEl.innerHTML = `<div class="banner-in"><small>Level ${index + 1}</small><strong>${esc(t.name)}</strong><span>Find the treasure chest!</span></div>`;
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => this.bannerEl.classList.remove('show'), 2600);
  }

  // ---------------- screens ----------------
  show(name, html) {
    this.current = name;
    this.screens.innerHTML = `<div class="screen screen-${name}">${html}</div>`;
    this.screens.classList.add('open');
    document.body.classList.add('menu-open');
    const first = this.screens.querySelector('[data-focus]') || this.screens.querySelector('button:not([disabled])');
    if (first && !document.body.classList.contains('touch')) first.focus({ preventScroll: true });
  }

  hide() {
    this.current = null;
    this.screens.innerHTML = '';
    this.screens.classList.remove('open');
    document.body.classList.remove('menu-open');
  }

  coinsLine(save) {
    return `<div class="purse"><span class="coin-icon"></span>${save.coins.toLocaleString()}</div>`;
  }

  main(save) {
    const relics = Object.values(save.levels).filter((l) => l && l.relic).length;
    const stars = Object.values(save.levels).reduce((a, l) => a + ((l && l.stars) || 0), 0);
    const next = this.game.nextLevel();
    this.show('main', `
      <div class="logo"><span class="logo-top">TREASURE</span><span class="logo-bottom">RUSH</span></div>
      <p class="tagline">Blast raiders. Find hidden relics. Claim the treasure.</p>
      <div class="menu-col">
        <button class="btn btn-primary btn-big" data-action="play" data-focus>${next ? `Play level ${next + 1}` : 'Play'}</button>
        <div class="menu-row">
          <button class="btn" data-action="levels">Levels</button>
          <button class="btn" data-action="armory">Armory</button>
          <button class="btn" data-action="settings">Settings</button>
        </div>
      </div>
      <div class="main-stats">
        ${this.coinsLine(save)}
        <div class="purse">${STAR}<span>${stars} / ${LEVEL_COUNT * 3}</span></div>
        <div class="purse relic-mini"><span class="relic-icon"></span><span>${relics} / ${LEVEL_COUNT} relics</span></div>
      </div>
      <div class="controls-hint desktop-only">A/D move · Space jump · Mouse aim · Click shoot · Esc pause</div>
      ${Fullscreen.showIosTip ? '<div class="controls-hint ios-tip">For full screen on iPhone: tap Share, then Add to Home Screen, and play from there.</div>' : ''}`);
  }

  levels(save) {
    let cards = '';
    for (let i = 0; i < LEVEL_COUNT; i++) {
      const t = THEMES[i];
      const locked = i >= save.unlocked;
      const info = save.levels[i] || {};
      const stars = info.stars || 0;
      let st = '';
      for (let k = 0; k < 3; k++) st += `<span class="star ${k < stars ? 'on' : ''}">${STAR}</span>`;
      cards += `<button class="level-card theme-${t.card || t.id} ${locked ? 'locked' : ''}" data-action="start" data-level="${i}" ${locked ? 'disabled aria-label="Locked"' : ''}>
        <span class="lc-num">${i + 1}</span>
        <span class="lc-name">${esc(t.name)}</span>
        ${locked ? `<span class="lc-lock">${LOCK}</span>` : `<span class="lc-stars">${st}</span>
        <span class="lc-meta">${info.relic ? '<span class="relic-icon"></span>' : '<span class="relic-icon off"></span>'}${info.best ? `<span>${info.best.toLocaleString()}</span>` : '<span>New</span>'}</span>`}
      </button>`;
    }
    this.show('levels', `
      <div class="screen-head"><button class="btn btn-small" data-action="back">Back</button><h2>Choose a level</h2>${this.coinsLine(save)}</div>
      <div class="level-grid">${cards}</div>`);
  }

  armory(save, adsPossible) {
    let rows = '';
    for (const key of Object.keys(UPGRADES)) {
      const u = UPGRADES[key];
      const lvl = save.upgrades[key] || 0;
      const maxed = lvl >= u.max;
      const cost = maxed ? 0 : u.costs[lvl];
      let pips = '';
      for (let k = 0; k < u.max; k++) pips += `<span class="pip ${k < lvl ? 'on' : ''}"></span>`;
      rows += `<div class="upgrade up-${key}">
        <div class="up-icon"></div>
        <div class="up-text"><strong>${u.name}</strong><span>${u.desc}</span><div class="pips">${pips}</div></div>
        <button class="btn ${maxed ? '' : 'btn-primary'}" data-action="buy" data-key="${key}" ${maxed || save.coins < cost ? 'disabled' : ''}>
          ${maxed ? 'Maxed' : `<span class="coin-icon"></span>${cost}`}
        </button>
      </div>`;
    }
    this.show('armory', `
      <div class="screen-head"><button class="btn btn-small" data-action="back">Back</button><h2>Armory</h2>${this.coinsLine(save)}</div>
      <div class="panel upgrades">${rows}</div>
      <div class="menu-row">
        <button class="btn btn-continue" data-action="back">Done</button>
        ${adsPossible ? `<button class="btn btn-reward" data-action="bonusCoins">${AD} +100 coins</button>` : ''}
      </div>`);
  }

  settings(save, from, isTouch) {
    const s = save.settings;
    this.show('settings', `
      <div class="screen-head"><button class="btn btn-small" data-action="back" data-from="${from}">Back</button><h2>Settings</h2><span></span></div>
      <div class="panel settings">
        <label class="row"><span>Music</span><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-setting="music"></label>
        <label class="row"><span>Sound effects</span><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-setting="sfx"></label>
        <label class="row"><span>Graphics</span>
          <select data-setting="quality">
            <option value="auto" ${s.quality === 'auto' ? 'selected' : ''}>Auto</option>
            <option value="high" ${s.quality === 'high' ? 'selected' : ''}>High</option>
            <option value="low" ${s.quality === 'low' ? 'selected' : ''}>Low (faster)</option>
          </select></label>
        <label class="row"><span>Screen shake</span><input type="checkbox" ${s.shake ? 'checked' : ''} data-setting="shake"></label>
        ${isTouch ? `<label class="row"><span>Button size</span>
          <select data-setting="touchSize">
            <option value="normal" ${s.touchSize === 'normal' ? 'selected' : ''}>Normal</option>
            <option value="large" ${s.touchSize === 'large' ? 'selected' : ''}>Large</option>
            <option value="xl" ${s.touchSize === 'xl' ? 'selected' : ''}>Extra large</option>
          </select></label>` : ''}
        ${from === 'main' ? '<div class="row"><span>Progress</span><button class="btn btn-small btn-danger" data-action="resetAsk">Reset</button></div>' : ''}
      </div>`);
  }

  confirmReset() {
    this.show('confirm', `
      <div class="panel dialog">
        <h2>Reset all progress?</h2>
        <p>Levels, stars, relics, coins and upgrades will be erased.</p>
        <div class="menu-row">
          <button class="btn" data-action="settings" data-from="main" data-focus>Cancel</button>
          <button class="btn btn-danger" data-action="resetYes">Reset</button>
        </div>
      </div>`);
  }

  pause(level) {
    this.show('pause', `
      <div class="panel dialog">
        <h2>Paused</h2>
        <p class="muted">${level.index + 1}. ${esc(level.theme.name)} · ${level.stats.coins} coins · ${fmtTime(level.stats.time)}</p>
        <div class="menu-col">
          <button class="btn btn-primary" data-action="resume" data-focus>Resume</button>
          <button class="btn" data-action="restart">Restart level</button>
          <button class="btn" data-action="settings" data-from="pause">Settings</button>
          <button class="btn" data-action="map">Level map</button>
        </div>
      </div>`);
  }

  complete(r, save, canDouble, isLast) {
    let st = '';
    for (let k = 0; k < 3; k++) st += `<span class="star big ${k < r.stars ? 'on' : ''}" style="animation-delay:${0.25 + k * 0.25}s">${STAR}</span>`;
    this.show('complete', `
      <div class="panel dialog reward">
        <div class="chest-glow"></div>
        <h2>Treasure found!</h2>
        <div class="stars">${st}</div>
        <div class="stat-grid">
          <div><small>Score</small><strong>${r.score.toLocaleString()}</strong></div>
          <div><small>Coins earned</small><strong class="coins-earned"><span class="coin-icon"></span>${r.coins}</strong></div>
          <div><small>Time</small><strong>${fmtTime(r.time)}</strong></div>
          <div><small>Raiders</small><strong>${r.kills} / ${r.enemies}</strong></div>
          <div><small>Coins found</small><strong>${r.coinsPicked} / ${r.coinsPlaced}</strong></div>
          <div><small>Secrets</small><strong>${r.secrets} / ${r.secretsTotal}</strong></div>
        </div>
        <p class="relic-line ${r.relic ? 'got' : ''}"><span class="relic-icon ${r.relic ? '' : 'off'}"></span>${r.relic ? `Hidden treasure: ${esc(r.relicName)}` : 'A hidden relic is still out there...'}</p>
        ${r.newBest ? '<p class="new-best">New best score!</p>' : ''}
        <div class="menu-row">
          <button class="btn" data-action="map">Map</button>
          <button class="btn" data-action="restart">Replay</button>
          ${isLast ? '<button class="btn btn-primary btn-continue" data-action="finale" data-focus>Finish</button>' : '<button class="btn btn-primary btn-continue" data-action="next" data-focus>Next level</button>'}
        </div>
        ${canDouble ? `<button class="btn btn-reward" data-action="double">${AD} Double coins</button>` : ''}
      </div>`);
  }

  gameover(level, canRevive) {
    const cp = !!level.checkpointReached;
    this.show('gameover', `
      <div class="panel dialog">
        <h2 class="bad">Defeated!</h2>
        <p class="muted">The raiders got you in ${esc(level.theme.name)}.</p>
        <p class="go-note">${cp ? 'Your coins and treasure are safe. Carry on from your last checkpoint with full hearts.' : 'No checkpoint yet: you will start this level again with full hearts.'}</p>
        <div class="menu-col">
          <button class="btn btn-primary btn-continue" data-action="checkpoint" data-focus>${cp ? 'Continue from checkpoint' : 'Try again'}</button>
          <div class="menu-row">
            <button class="btn" data-action="map">Map</button>
            ${cp ? '<button class="btn" data-action="restart">Restart level</button>' : ''}
          </div>
        </div>
        ${canRevive ? `<button class="btn btn-reward" data-action="revive">${AD} Revive right here</button>` : ''}
      </div>`);
  }

  finale(save) {
    const relics = Object.values(save.levels).filter((l) => l && l.relic).length;
    this.show('finale', `
      <div class="panel dialog reward">
        <div class="chest-glow"></div>
        <h2>All treasures claimed!</h2>
        <p>You conquered all ${LEVEL_COUNT} lands.</p>
        <p class="relic-line got"><span class="relic-icon"></span>${relics} / ${LEVEL_COUNT} hidden relics found</p>
        ${relics < LEVEL_COUNT ? '<p class="muted">Replay levels to uncover the remaining relics.</p>' : '<p class="new-best">You are a true treasure hunter!</p>'}
        <div class="menu-row"><button class="btn btn-primary" data-action="map" data-focus>Level map</button></div>
      </div>`);
  }

  loading(msg = 'Loading...') {
    this.show('loading', `<div class="spinner"></div><p class="muted">${esc(msg)}</p>`);
  }
}
