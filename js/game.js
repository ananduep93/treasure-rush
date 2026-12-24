// Game shell: canvas sizing, main loop, state machine, Poki flow, saving.
import { VIEW_W, VIEW_H, VIEW_MIN_W, VIEW_MAX_W, setViewWidth, LEVEL_COUNT, UPGRADES } from './config.js';
import { Input } from './core/input.js';
import { audio } from './core/audio.js';
import { Poki } from './core/poki.js';
import { loadSave, writeSave, resetSave } from './core/save.js';
import { Level } from './world/level.js';
import { THEMES, MENU_SONG } from './world/themes.js';
import { Background } from './art/background.js';
import { UI } from './ui/ui.js';

const STEP = 1 / 120; // fixed physics step
const MAX_FRAME = 0.1;

export class Game {
  constructor() {
    this.stage = document.getElementById('stage');
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.input = new Input(this.canvas, document.getElementById('touch'));
    this.ui = new UI(this);
    this.save = loadSave();
    this.state = 'boot';
    this.level = null;
    this.levelIndex = 0;
    this.lastResult = null;
    this.doubled = false;
    this.revived = false;
    this.adRunning = false; // an ad is on screen
    this.adPending = false; // an ad was asked for and hasn't finished; buttons and keys wait
    this.hasPlayed = false; // no ad before the very first play
    this.scale = 1;
    this.acc = 0;
    this.menuBg = new Background(THEMES[0], 7);
    this.menuT = 0;
    this.fpsSamples = [];
    this.autoLow = false;

    this.input.onFirstGesture = () => {
      audio.unlock();
      this.applyAudioSettings();
      if (this.state === 'menu' && !audio.paused) audio.playSong(MENU_SONG);
    };
    this.input.autoFireStick = this.save.settings.autofire;
    this.applyTouchSize();

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 150));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });
    window.addEventListener('blur', () => this.autoPause());
    // Keep the page itself from scrolling or zooming on mobile.
    document.addEventListener('touchmove', (e) => { if (e.target.closest && !e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
    document.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && e.target === document.body) e.preventDefault();
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.state !== 'playing' && !e.repeat) {
        e.stopPropagation(); // keep the same key press from re-pausing right after a resume
        if (e.code === 'Escape' || this.state === 'paused') this.onEscapeInMenu();
      }
    });

    this.resize();
  }

  // ---------------- boot ----------------
  async boot() {
    this.ui.loading('Loading...');
    this.ui.showHud(false);
    await Poki.init(); // resolves even without the SDK or with an ad blocker
    this.applyAudioSettings();
    this.toMenu();
    Poki.loadingFinished();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  sfx(name) { audio.play(name); }

  applyAudioSettings() {
    audio.setVolumes(this.save.settings.music, this.save.settings.sfx);
  }

  quality() {
    const q = this.save.settings.quality;
    if (q === 'auto') return this.autoLow ? 'low' : 'high';
    return q;
  }

  // ---------------- canvas sizing ----------------
  // Phones and tablets: while a level is on screen the game fills the whole screen and the big
  // controls float on top in the bottom corners (see #touch in style.css). The camera keeps the
  // hero in the clear middle of the screen, between the arrows and FIRE/JUMP.
  wantsControlBar() {
    return !!(this.input && this.input.isTouch) && window.innerHeight <= window.innerWidth &&
      ['starting', 'playing', 'paused', 'complete', 'gameover'].includes(this.state);
  }

  // Button size in CSS pixels: grows with the screen, times the "Button size" setting.
  touchButtonSize() {
    const tu = window.innerHeight / VIEW_H;
    const ts = { normal: 1, large: 1.15, xl: 1.3 }[this.save.settings.touchSize] || 1;
    return Math.round(Math.min(110, Math.max(58, 140 * tu)) * ts);
  }

  layoutControls() {
    const on = this.wantsControlBar();
    document.body.classList.toggle('touch-layout', on);
    const t = document.getElementById('touch');
    if (on && t) t.style.setProperty('--bh', this.touchButtonSize() + 'px');
    return on;
  }

  // Phones: how far (in level units) the camera may look past each end of the level, so the hero
  // starts and finishes in the clear middle, not under the arrows or FIRE/JUMP.
  applyCamPad() {
    if (!this.level) return;
    if (!this.barOn) { this.level.camPadL = 0; this.level.camPadR = 0; return; }
    const b = this.touchButtonSize();
    const k = VIEW_H / Math.max(1, this.stage.clientHeight || window.innerHeight);
    this.level.camPadL = Math.round((18 + 2 * b + 14 + 16) * k);
    this.level.camPadR = Math.round((18 + 1.8 * b + 18 + 16) * k);
  }

  resize() {
    this.barOn = this.layoutControls();
    const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
    // The view is always 720 logical units tall. Its width follows the screen shape between
    // 4:3 and ~20:9 (wider still above the phone control bar), so the screen is filled without black bars.
    // Shapes outside that range get thin bars on the sides (very wide) or top and bottom (tall).
    const aspect = vw / vh;
    const maxW = VIEW_MAX_W;
    const logicalW = Math.round(Math.min(maxW, Math.max(VIEW_MIN_W, VIEW_H * aspect)) / 2) * 2;
    let h = vh, w = vh * logicalW / VIEW_H;
    if (w > vw) { w = vw; h = vw * VIEW_H / logicalW; }
    w = Math.floor(w); h = Math.floor(h);
    this.stage.style.width = w + 'px';
    this.stage.style.height = h + 'px';
    document.documentElement.style.setProperty('--u', (h / VIEW_H).toString());
    document.documentElement.style.setProperty('--gu', (h / VIEW_H).toString());
    document.documentElement.style.setProperty('--su', (window.innerHeight / VIEW_H).toString());
    const dprCap = this.quality() === 'low' ? 1 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const ch = Math.max(180, Math.round(h * dpr));
    const scale = ch / VIEW_H;
    const cw = Math.round(logicalW * scale);
    if (this.canvas.width !== cw || this.canvas.height !== ch || VIEW_W !== logicalW) {
      setViewWidth(logicalW);
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.scale = scale;
      this.menuBg.build(this.scale);
      if (this.level) this.level.setScale(this.scale);
    }
    const upright = window.innerHeight > window.innerWidth;
    document.body.classList.toggle('portrait', upright);
    this.applyCamPad();
    // The rotate prompt covers the game on phones held upright, so pause instead of playing blind.
    if (upright && this.input && this.input.isTouch) this.autoPause();
  }

  // ---------------- main loop ----------------
  frame(t) {
    if (this.wantsControlBar() !== !!this.barOn) this.resize();
    let dt = (t - this.last) / 1000;
    this.last = t;
    if (!(dt > 0)) dt = 0;
    this.trackPerf(dt);
    if (dt > MAX_FRAME) dt = MAX_FRAME;

    if (this.state === 'playing' && this.level && !this.adRunning) {
      if (this.input.consumePause()) {
        this.pause();
      } else {
        // Poki: gameplayStart fires on the player's first input, not when the level appears.
        if (this.input.consumeAny() && !Poki.inGameplay && this.level.state === 'play') Poki.gameplayStart();
        this.acc += dt;
        let n = 0;
        while (this.acc >= STEP && n < 12) {
          this.level.update(STEP, this.input);
          this.acc -= STEP;
          n++;
          if (this.state !== 'playing') break;
        }
        if (this.acc > STEP * 4) this.acc = 0;
        // Play has stopped the moment the hero falls or the chest opens, not when the panel shows.
        if (this.level && this.level.state !== 'play') Poki.gameplayStop();
      }
    } else {
      this.input.consumePause();
      this.menuT += dt;
    }
    this.render();
    requestAnimationFrame((tt) => this.frame(tt));
  }

  // Drop to low quality automatically when frames are slow (Auto setting only).
  trackPerf(dt) {
    if (this.save.settings.quality !== 'auto' || this.autoLow || this.state !== 'playing') return;
    if (dt <= 0 || dt > 0.25) return;
    this.fpsSamples.push(dt);
    if (this.fpsSamples.length >= 180) {
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.fpsSamples.length = 0;
      if (avg > 1 / 42) {
        this.autoLow = true;
        this.applyQuality();
      }
    }
  }

  applyQuality() {
    const q = this.quality();
    this.canvas.width = 0; // force a rebuild at the new pixel ratio
    this.resize();
    if (this.level) {
      this.level.quality = q;
      this.level.particles.setQuality(q);
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    if (this.level && (this.state === 'playing' || this.state === 'paused' || this.state === 'complete' || this.state === 'gameover')) {
      this.level.draw(ctx);
      if (this.state === 'playing') this.ui.updateHud(this.level);
    } else {
      this.drawMenuBg(ctx);
    }
  }

  drawMenuBg(ctx) {
    const camX = this.menuT * 40;
    this.menuBg.drawSky(ctx, this.menuT, 0, VIEW_H);
    this.menuBg.drawLayers(ctx, camX, 0, VIEW_H, this.menuT);
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, 'rgba(10,8,30,0.15)');
    g.addColorStop(1, 'rgba(10,8,30,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // ---------------- states ----------------
  toMenu() {
    Poki.gameplayStop();
    this.state = 'menu';
    this.level = null;
    this.ui.showHud(false);
    this.ui.main(this.save);
    this.input.setEnabled(false);
    audio.playSong(MENU_SONG);
  }

  toLevels() {
    Poki.gameplayStop();
    this.state = 'menu';
    this.level = null;
    this.ui.showHud(false);
    this.ui.levels(this.save);
    this.input.setEnabled(false);
    audio.playSong(MENU_SONG);
  }

  // First unlocked level not yet completed, or null once every level is done.
  nextLevel() {
    const max = Math.min(this.save.unlocked, LEVEL_COUNT);
    for (let i = 0; i < max; i++) if (!this.save.levels[i]) return i;
    return null;
  }

  levelEvents() {
    return {
      hud: () => {},
      toast: (m) => this.ui.toast(m),
      complete: (r) => this.onComplete(r),
      gameover: () => this.onGameOver(),
    };
  }

  // Ads only ever run here, between levels, never in the middle of play. The first level of a
  // visit starts with no ad call (Poki's order: gameLoadingFinished, then gameplayStart).
  async startLevel(index) {
    if (index >= this.save.unlocked || index >= LEVEL_COUNT) return;
    Poki.gameplayStop();
    this.ui.hide();
    this.ui.showHud(false);
    this.state = 'loading';
    this.input.setEnabled(false);
    if (this.hasPlayed) await this.runAd(() => Poki.commercialBreak(() => this.adStarted()));
    this.hasPlayed = true;
    this.levelIndex = index;
    this.revived = false;
    this.doubled = false;
    this.lastResult = null;
    // Lay out the phone controls for play before the level's art is built.
    this.level = null;
    this.state = 'starting';
    this.resize();
    this.level = new Level(index, this.save.upgrades, this.levelEvents(), this.quality());
    this.level.shakeEnabled = this.save.settings.shake;
    this.level.isTouch = this.input.isTouch; // signs explain the touch buttons on phones
    this.level.setScale(this.scale);
    this.applyCamPad();
    this.level.camera(1, true);
    this.ui.resetHud();
    this.ui.showHud(true);
    this.ui.banner(index);
    this.acc = 0;
    this.state = 'playing';
    this.input.clear();
    this.input.setEnabled(true);
    this.input.autoFireStick = this.save.settings.autofire;
    audio.playSong(THEMES[index].music);
    // gameplayStart is sent from frame() on the first key, click or touch.
  }

  adStarted() {
    // Mute and freeze input the moment an ad actually begins.
    this.adRunning = true;
    audio.setMuted(true);
    this.input.setEnabled(false);
    document.body.classList.add('ad-playing');
  }

  async runAd(fn) {
    let result;
    this.adPending = true;
    try { result = await fn(); } finally {
      this.adPending = false;
      this.adRunning = false;
      audio.setMuted(false);
      document.body.classList.remove('ad-playing');
      this.last = performance.now();
    }
    return result;
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    Poki.gameplayStop();
    this.input.setEnabled(false);
    audio.paused = true;
    audio.setMuted(true);
    this.ui.showHud(false);
    this.ui.pause(this.level);
  }

  autoPause() {
    if (this.state === 'playing' && !this.adRunning) this.pause();
  }

  async resume() {
    if (this.state !== 'paused' || !this.level || this.resuming) return;
    this.resuming = true;
    this.ui.hide();
    // Poki flow for unpausing: gameplayStop (sent on pause) -> commercialBreak -> gameplayStart.
    // Poki decides whether an ad actually shows; most of the time it returns at once.
    await this.runAd(() => Poki.commercialBreak(() => this.adStarted()));
    this.resuming = false;
    if (this.state !== 'paused' || !this.level) return;
    this.ui.showHud(true);
    this.ui.resetHud();
    audio.paused = false;
    audio.setMuted(false);
    this.state = 'playing';
    this.acc = 0;
    this.last = performance.now();
    this.input.clear();
    this.input.setEnabled(true);
    // gameplayStart is sent from frame() on the next input.
  }

  onEscapeInMenu() {
    if (this.adPending) return;
    const c = this.ui.current;
    if (this.state === 'paused' && c === 'pause') this.resume();
    else if (c === 'settings' || c === 'confirm') this.onAction('back', { from: this.settingsFrom });
    else if (c === 'levels' || c === 'armory') this.toMenu();
  }

  onComplete(r) {
    Poki.gameplayStop();
    this.state = 'complete';
    this.input.setEnabled(false);
    this.ui.showHud(false);
    const s = this.save;
    const i = r.index;
    const prev = s.levels[i] || { best: 0, stars: 0, relic: false, secrets: 0 };
    r.newBest = r.score > (prev.best || 0);
    s.levels[i] = {
      best: Math.max(prev.best || 0, r.score),
      stars: Math.max(prev.stars || 0, r.stars),
      relic: !!(prev.relic || r.relic),
      secrets: Math.max(prev.secrets || 0, r.secrets),
    };
    s.unlocked = Math.min(LEVEL_COUNT, Math.max(s.unlocked, i + 2));
    s.coins += r.coins;
    writeSave(s);
    this.lastResult = r;
    audio.stopSong();
    this.ui.complete(r, s, Poki.adsPossible && !this.doubled, i === LEVEL_COUNT - 1);
  }

  onGameOver() {
    Poki.gameplayStop();
    this.state = 'gameover';
    this.input.setEnabled(false);
    this.ui.showHud(false);
    audio.stopSong();
    this.ui.gameover(this.level, Poki.adsPossible && !this.revived);
  }

  // ---------------- UI actions ----------------
  async onAction(action, data = {}) {
    if (this.adPending) return; // one ad at a time, and nothing else while it runs
    switch (action) {
      case 'play': {
        // Straight into the next unplayed level; the level map is one tap away under "Levels".
        const n = this.nextLevel();
        if (n === null) this.toLevels(); else this.startLevel(n);
        break;
      }
      case 'levels': this.toLevels(); break;
      case 'start': this.startLevel(parseInt(data.level, 10)); break;
      case 'armory':
        this.ui.armory(this.save, Poki.adsPossible);
        break;
      case 'settings':
        this.settingsFrom = data.from || (this.state === 'paused' ? 'pause' : 'main');
        this.ui.settings(this.save, this.settingsFrom, this.input.isTouch);
        break;
      case 'back':
        if (data.from === 'pause' || (this.ui.current === 'settings' && this.state === 'paused')) this.ui.pause(this.level);
        else this.toMenu();
        break;
      case 'pause': this.pause(); break;
      case 'resume': this.resume(); break;
      case 'restart':
        audio.paused = false;
        audio.setMuted(false);
        this.startLevel(this.levelIndex);
        break;
      case 'map':
        audio.paused = false;
        audio.setMuted(false);
        this.toLevels();
        break;
      case 'next':
        this.startLevel(Math.min(LEVEL_COUNT - 1, this.levelIndex + 1));
        break;
      case 'finale':
        Poki.gameplayStop();
        this.ui.finale(this.save);
        break;
      case 'buy': this.buy(data.key); break;
      case 'resetAsk': this.ui.confirmReset(); break;
      case 'resetYes':
        this.save = resetSave();
        this.applyAudioSettings();
        this.ui.toast('Progress reset');
        this.toMenu();
        break;
      case 'double': await this.doubleCoins(); break;
      case 'revive': await this.revive(); break;
      case 'checkpoint': await this.continueFromCheckpoint(); break;
      case 'bonusCoins': await this.bonusCoins(); break;
    }
  }

  onSetting(key, value) {
    const s = this.save.settings;
    s[key] = value;
    writeSave(this.save);
    if (key === 'music' || key === 'sfx') {
      this.applyAudioSettings();
      if (key === 'sfx') audio.play('coin');
    } else if (key === 'quality') {
      this.autoLow = false;
      this.applyQuality();
    } else if (key === 'shake' && this.level) {
      this.level.shakeEnabled = value;
    } else if (key === 'autofire') {
      this.input.autoFireStick = value;
    } else if (key === 'touchSize') {
      this.applyTouchSize();
    }
  }

  // "Button size" setting for the phone controls.
  applyTouchSize() {
    const k = { normal: 1, large: 1.15, xl: 1.3 }[this.save.settings.touchSize] || 1;
    const t = document.getElementById('touch');
    if (t) t.style.setProperty('--ts', String(k));
    if (this.barOn) { this.layoutControls(); this.applyCamPad(); } // resize the buttons
  }

  buy(key) {
    const u = UPGRADES[key];
    if (!u) return;
    const lvl = this.save.upgrades[key] || 0;
    if (lvl >= u.max) return;
    const cost = u.costs[lvl];
    if (this.save.coins < cost) return;
    this.save.coins -= cost;
    this.save.upgrades[key] = lvl + 1;
    writeSave(this.save);
    audio.play('buy');
    this.ui.armory(this.save, Poki.adsPossible);
  }

  // ---------------- optional rewarded ads ----------------
  async doubleCoins() {
    if (this.doubled || !this.lastResult) return;
    const ok = await this.runAd(() => Poki.rewardedBreak(() => this.adStarted()));
    const r = this.lastResult;
    if (ok) {
      this.doubled = true;
      this.save.coins += r.coins;
      r.coins *= 2;
      writeSave(this.save);
      audio.play('chest');
      this.ui.toast(`+${r.coins / 2} bonus coins!`);
    }
    this.ui.complete(r, this.save, false, r.index === LEVEL_COUNT - 1);
  }

  // Game over -> back to the last checkpoint with full hearts (free). Poki's flow for going
  // back into play after a game over: commercialBreak first, gameplayStart on the next input.
  async continueFromCheckpoint() {
    if (this.state !== 'gameover' || !this.level || this.continuing) return;
    this.continuing = true;
    this.ui.hide();
    await this.runAd(() => Poki.commercialBreak(() => this.adStarted()));
    this.continuing = false;
    if (this.state !== 'gameover' || !this.level) return;
    this.backIntoPlay('checkpoint');
  }

  // Rewarded ad: revive on the spot instead of at the checkpoint (once per attempt).
  async revive() {
    if (this.revived || !this.level) return;
    const ok = await this.runAd(() => Poki.rewardedBreak(() => this.adStarted()));
    if (!ok) {
      this.revived = true;
      this.ui.gameover(this.level, false);
      return;
    }
    this.revived = true;
    this.backIntoPlay('here');
  }

  backIntoPlay(where) {
    this.level.revive(where);
    this.ui.hide();
    this.ui.showHud(true);
    this.ui.resetHud();
    this.state = 'playing';
    this.acc = 0;
    this.last = performance.now();
    this.input.clear();
    this.input.setEnabled(true);
    audio.playSong(THEMES[this.levelIndex].music);
    // gameplayStart is sent from frame() on the next input.
  }

  async bonusCoins() {
    const ok = await this.runAd(() => Poki.rewardedBreak(() => this.adStarted()));
    if (ok) {
      this.save.coins += 100;
      writeSave(this.save);
      audio.play('chest');
      this.ui.toast('+100 coins!');
    }
    this.ui.armory(this.save, Poki.adsPossible);
  }
}
