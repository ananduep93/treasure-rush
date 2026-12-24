import { VIEW_W, VIEW_H } from '../config.js';

const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const JUMP = ['Space', 'KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const SHOOT = ['KeyJ', 'KeyK', 'KeyF', 'Enter'];
const PAUSE = ['Escape', 'KeyP'];
const BLOCK_DEFAULT = new Set(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'PageUp', 'PageDown', 'Home', 'End']);

// Unified input: keyboard + mouse on desktop; on touch devices a movement pad plus
// Jump and Fire buttons (Fire aims at the nearest enemy by itself).
export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas;
    this.touchRoot = touchRoot;
    this.keys = new Set();
    this.enabled = true;
    this.mouse = { x: VIEW_W * 0.75, y: VIEW_H * 0.5, down: false };
    this.aimMode = 'facing'; // 'mouse' | 'stick' | 'facing'
    this.stick = { x: 0, y: 0, active: false };
    this.touch = { left: false, right: false, jump: false, shoot: false };
    this.autoFireStick = true;
    this.isTouch = false;
    this._jumpEdge = false;
    this._pauseEdge = false;
    this._shootEdge = false; // a quick click/tap always fires one shot
    this._anyEdge = false;
    this.onFirstGesture = null;
    this._bind();
  }

  _gesture() {
    if (this.onFirstGesture) {
      const f = this.onFirstGesture;
      this.onFirstGesture = null;
      f();
    }
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (BLOCK_DEFAULT.has(e.code)) e.preventDefault();
      this._gesture();
      if (!this.enabled) return;
      if (!this.keys.has(e.code)) {
        if (JUMP.includes(e.code)) this._jumpEdge = true;
        if (PAUSE.includes(e.code)) this._pauseEdge = true;
        if (SHOOT.includes(e.code)) { this.aimMode = 'facing'; this._shootEdge = true; }
        this._anyEdge = true;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.clear());
    window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

    const toLogical = (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * VIEW_W;
      this.mouse.y = ((e.clientY - r.top) / r.height) * VIEW_H;
    };
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      toLogical(e);
      this.aimMode = 'mouse';
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      this._gesture();
      if (e.pointerType !== 'mouse') return;
      toLogical(e);
      this.aimMode = 'mouse';
      if (e.button === 0) { this.mouse.down = true; if (this.enabled) { this._shootEdge = true; this._anyEdge = true; } }
    });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) this.mouse.down = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('touchstart', () => {
      if (!this.isTouch) {
        this.isTouch = true;
        document.body.classList.add('touch');
      }
      this._gesture();
    }, { passive: true });
    // ?touch=1 shows the touch layout on a desktop for testing (removed in the Poki build).
    const forceTouch = /[?&]touch=1/.test(location.search);
    if (forceTouch || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
      this.isTouch = true;
      document.body.classList.add('touch');
    }
    this._bindTouch();
  }

  _bindTouch() {
    if (!this.touchRoot) return;
    // No long-press menu or callout on the buttons.
    this.touchRoot.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const el of this.touchRoot.querySelectorAll('[data-btn]')) {
      const name = el.dataset.btn;
      const set = (v) => {
        if (v && name === 'jump' && !this.touch.jump) this._jumpEdge = true;
        if (v && name === 'shoot' && !this.touch.shoot) this._shootEdge = true;
        this.touch[name] = v;
        el.classList.toggle('active', v);
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._gesture();
        el.setPointerCapture(e.pointerId);
        if (this.enabled) { set(true); this._anyEdge = true; }
      });
      const up = (e) => { e.preventDefault(); set(false); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', () => set(false));
    }
    // Movement pad: the whole lower-left zone. Left or right of the pad's centre picks the
    // direction, and sliding the thumb across switches it without lifting.
    const zone = this.touchRoot.querySelector('.move-zone');
    const pad = zone && zone.querySelector('.move-pad');
    if (zone && pad) {
      const lEl = pad.querySelector('.mv-left'), rEl = pad.querySelector('.mv-right');
      let id = null;
      const setDir = (d) => {
        this.touch.left = d < 0;
        this.touch.right = d > 0;
        lEl.classList.toggle('active', d < 0);
        rEl.classList.toggle('active', d > 0);
      };
      const pick = (e) => {
        const r = pad.getBoundingClientRect();
        setDir(e.clientX < r.left + r.width / 2 ? -1 : 1);
      };
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._gesture();
        if (!this.enabled || id !== null) return;
        id = e.pointerId;
        zone.setPointerCapture(id);
        this._anyEdge = true;
        pick(e);
      });
      zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) pick(e); });
      const end = (e) => { if (e.pointerId !== id) return; id = null; setDir(0); };
      zone.addEventListener('pointerup', end);
      zone.addEventListener('pointercancel', end);
      zone.addEventListener('lostpointercapture', end);
    }
    const stickEl = this.touchRoot.querySelector('.stick');
    if (stickEl) {
      const knob = stickEl.querySelector('.knob');
      let id = null;
      const move = (e) => {
        const r = stickEl.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const max = r.width * 0.42;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
        this.stick.x = dx / max;
        this.stick.y = dy / max;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      };
      stickEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._gesture();
        if (!this.enabled) return;
        id = e.pointerId;
        this._anyEdge = true;
        stickEl.setPointerCapture(id);
        this.stick.active = true;
        this.aimMode = 'stick';
        stickEl.classList.add('active');
        move(e);
      });
      stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
      const end = () => {
        id = null;
        this.stick.active = false;
        this.stick.x = this.stick.y = 0;
        knob.style.transform = '';
        stickEl.classList.remove('active');
      };
      stickEl.addEventListener('pointerup', end);
      stickEl.addEventListener('pointercancel', end);
      stickEl.addEventListener('lostpointercapture', end);
    }
  }

  has(list) {
    for (const k of list) if (this.keys.has(k)) return true;
    return false;
  }
  get left() { return this.enabled && (this.has(LEFT) || this.touch.left); }
  get right() { return this.enabled && (this.has(RIGHT) || this.touch.right); }
  get down() { return this.enabled && this.has(DOWN); }
  get jumpHeld() { return this.enabled && (this.has(JUMP) || this.touch.jump); }
  get shootHeld() {
    if (!this.enabled) return false;
    if (this._shootEdge || this.has(SHOOT) || this.mouse.down || this.touch.shoot) return true;
    return this.autoFireStick && this.stick.active && Math.hypot(this.stick.x, this.stick.y) > 0.55;
  }
  consumeJump() { const j = this._jumpEdge; this._jumpEdge = false; return j && this.enabled; }
  consumePause() { const p = this._pauseEdge; this._pauseEdge = false; return p; }
  peekJump() { return this._jumpEdge; }
  clearShootEdge() { this._shootEdge = false; }
  // True once after any key, click or touch control press since the last call (first-input detection).
  consumeAny() { const a = this._anyEdge; this._anyEdge = false; return a && this.enabled; }

  clear() {
    this.keys.clear();
    this.mouse.down = false;
    for (const k in this.touch) this.touch[k] = false;
    this.stick.active = false;
    this.stick.x = this.stick.y = 0;
    this._jumpEdge = false;
    this._pauseEdge = false;
    this._shootEdge = false;
    this._anyEdge = false;
    if (this.touchRoot) for (const el of this.touchRoot.querySelectorAll('.active')) el.classList.remove('active');
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) this.clear();
  }
}
