// Procedural Web Audio: all sound effects and music are synthesized, no audio files.
const SCALES = {
  minorPent: [0, 3, 5, 7, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  majorPent: [0, 2, 4, 7, 9],
  harmMinor: [0, 2, 3, 5, 7, 8, 11],
};

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.55;
    this.sfxVol = 0.8;
    this.muted = false; // muted for ads
    this.paused = false;
    this.song = null;
    this._noise = null;
    this._lastPlay = {};
  }

  // Must be called from a user gesture (browser autoplay policy).
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.muted) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = this.sfxVol;
    this.sfxBus.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.gain.value = this.musicVol * 0.5;
    this.musicBus.connect(this.master);
    // shared white-noise buffer
    const len = c.sampleRate;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noise = buf;
    if (this._pendingSong) {
      const s = this._pendingSong;
      this._pendingSong = null;
      this.playSong(s);
    }
  }

  setVolumes(music, sfx) {
    this.musicVol = music;
    this.sfxVol = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02);
    if (m) this.ctx.suspend?.();
    else this.ctx.resume?.();
  }

  // ---------- SFX primitives ----------
  _tone({ type = 'square', f0 = 440, f1 = f0, dur = 0.1, vol = 0.3, attack = 0.004, delay = 0 }) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _noiseBurst({ dur = 0.2, vol = 0.3, f0 = 3000, f1 = 300, q = 0.8, delay = 0, type = 'lowpass' }) {
    const c = this.ctx;
    if (!c || !this._noise) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this._noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    // light rate limiting so overlapping identical sounds don't clip
    const now = this.ctx.currentTime;
    const minGap = name === 'coin' ? 0.035 : 0.025;
    if (this._lastPlay[name] && now - this._lastPlay[name] < minGap) return;
    this._lastPlay[name] = now;
    const r = 1 + (Math.random() - 0.5) * 0.08;
    switch (name) {
      case 'shoot':
        this._tone({ type: 'square', f0: 1300 * r, f1: 380, dur: 0.09, vol: 0.12 });
        this._tone({ type: 'sine', f0: 2400 * r, f1: 900, dur: 0.05, vol: 0.08 });
        break;
      case 'enemyShoot':
        this._tone({ type: 'sawtooth', f0: 620 * r, f1: 160, dur: 0.13, vol: 0.08 });
        this._noiseBurst({ dur: 0.08, vol: 0.06, f0: 4000, f1: 800 });
        break;
      case 'hit':
        this._noiseBurst({ dur: 0.09, vol: 0.22, f0: 5000, f1: 900, type: 'bandpass', q: 1.5 });
        this._tone({ type: 'triangle', f0: 260 * r, f1: 120, dur: 0.08, vol: 0.12 });
        break;
      case 'block':
        this._tone({ type: 'square', f0: 2100 * r, f1: 1800, dur: 0.06, vol: 0.06 });
        break;
      case 'enemyDie':
        this._tone({ type: 'square', f0: 420 * r, f1: 60, dur: 0.3, vol: 0.12 });
        this._noiseBurst({ dur: 0.25, vol: 0.18, f0: 2500, f1: 200 });
        break;
      case 'coin':
        this._tone({ type: 'square', f0: 988, dur: 0.06, vol: 0.07 });
        this._tone({ type: 'square', f0: 1319, dur: 0.16, vol: 0.07, delay: 0.055 });
        break;
      case 'gem':
        [1047, 1319, 1568, 2093].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.2, vol: 0.12, delay: i * 0.05 }));
        break;
      case 'jump':
        this._tone({ type: 'square', f0: 260 * r, f1: 560, dur: 0.12, vol: 0.07 });
        break;
      case 'land':
        this._noiseBurst({ dur: 0.08, vol: 0.12, f0: 900, f1: 120 });
        break;
      case 'hurt':
        this._tone({ type: 'sawtooth', f0: 480, f1: 90, dur: 0.3, vol: 0.16 });
        this._noiseBurst({ dur: 0.15, vol: 0.15, f0: 2000, f1: 300 });
        break;
      case 'explode':
        this._noiseBurst({ dur: 0.7, vol: 0.45, f0: 1800, f1: 60, q: 0.6 });
        this._tone({ type: 'sine', f0: 120, f1: 30, dur: 0.5, vol: 0.35 });
        break;
      case 'overheat':
        this._noiseBurst({ dur: 0.45, vol: 0.12, f0: 6000, f1: 2000, type: 'highpass' });
        break;
      case 'checkpoint':
        [659, 784, 988].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.12, delay: i * 0.08 }));
        break;
      case 'secret':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone({ type: 'sine', f0: f, dur: 0.35, vol: 0.12, delay: i * 0.07 }));
        break;
      case 'heart':
        [784, 1047].forEach((f, i) => this._tone({ type: 'sine', f0: f, dur: 0.25, vol: 0.14, delay: i * 0.09 }));
        break;
      case 'chest':
        this._noiseBurst({ dur: 0.3, vol: 0.15, f0: 600, f1: 200 });
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) =>
          this._tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.13, delay: 0.25 + i * 0.075 }));
        break;
      case 'win':
        [392, 523, 659, 784, 1047].forEach((f, i) => this._tone({ type: 'square', f0: f, dur: 0.25, vol: 0.06, delay: i * 0.1 }));
        break;
      case 'lose':
        [392, 349, 311, 262].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.14, delay: i * 0.18 }));
        break;
      case 'click':
        this._tone({ type: 'square', f0: 880, f1: 1200, dur: 0.05, vol: 0.06 });
        break;
      case 'mine':
        this._tone({ type: 'square', f0: 1760, dur: 0.06, vol: 0.08 });
        break;
      case 'crumble':
        this._noiseBurst({ dur: 0.35, vol: 0.14, f0: 700, f1: 150 });
        break;
      case 'saw':
        this._tone({ type: 'sawtooth', f0: 180, f1: 220, dur: 0.15, vol: 0.03 });
        break;
      case 'flame':
        this._noiseBurst({ dur: 0.5, vol: 0.1, f0: 1200, f1: 400, type: 'bandpass', q: 0.7 });
        break;
      case 'buy':
        [880, 1175, 1568].forEach((f, i) => this._tone({ type: 'square', f0: f, dur: 0.12, vol: 0.06, delay: i * 0.06 }));
        break;
      default:
        break;
    }
  }

  // ---------- Music: tiny step sequencer with lookahead scheduling ----------
  playSong(def) {
    if (!def) { this.stopSong(); return; }
    if (!this.ctx) { this._pendingSong = def; return; }
    if (this.song && this.song.def === def) return;
    this.stopSong();
    const steps = 16;
    const scale = SCALES[def.scale] || SCALES.minorPent;
    // Build a seeded pattern so each level has its own tune.
    let s = def.seed || 1;
    const rand = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const chords = def.chords || [0, 3, 4, 2];
    const lead = [];
    for (let bar = 0; bar < chords.length; bar++) {
      for (let i = 0; i < steps; i++) {
        const on = i % 2 === 0 ? rand() < 0.62 : rand() < 0.22;
        lead.push(on ? chords[bar] + Math.floor(rand() * 5) : null);
      }
    }
    this.song = { def, scale, chords, lead, step: 0, next: this.ctx.currentTime + 0.1, timer: null };
    const tick = () => {
      if (!this.song) return;
      const sp = this.song;
      const spb = 60 / (def.bpm || 110) / 4; // 16th notes
      while (sp.next < this.ctx.currentTime + 0.25) {
        if (!this.paused) this._scheduleStep(sp, sp.next);
        sp.next += spb;
        sp.step = (sp.step + 1) % (steps * chords.length);
      }
      sp.timer = setTimeout(tick, 60);
    };
    tick();
  }

  _note(deg, octave, scale, root) {
    const len = scale.length;
    const o = Math.floor(deg / len);
    const idx = ((deg % len) + len) % len;
    const semis = scale[idx] + 12 * (o + octave);
    return root * Math.pow(2, semis / 12);
  }

  _voice(type, freq, t, dur, vol, dest) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _scheduleStep(sp, t) {
    const def = sp.def;
    const root = def.root || 110;
    const bar = Math.floor(sp.step / 16);
    const i = sp.step % 16;
    const chord = sp.chords[bar];
    const spb = 60 / (def.bpm || 110) / 4;
    // bass on quarters with offbeat pickup
    if (i % 4 === 0 || i === 14) {
      this._voice('triangle', this._note(chord, 0, sp.scale, root), t, spb * 3, 0.22, this.musicBus);
    }
    // soft pad on bar start
    if (i === 0) {
      [0, 2, 4].forEach((d) => this._voice('sine', this._note(chord + d, 1, sp.scale, root), t, spb * 15, 0.045, this.musicBus));
    }
    // lead
    const n = sp.lead[sp.step];
    if (n !== null && n !== undefined) {
      this._voice(def.leadType || 'square', this._note(n, 2, sp.scale, root), t, spb * 1.6, 0.04, this.musicBus);
    }
    // percussion
    if (i % 8 === 4) this._perc(t, 0.12, 2500, 'hat');
    if (i % 4 === 2) this._perc(t, 0.03, 9000, 'hat');
    if (i % 8 === 0) this._perc(t, 0.25, 150, 'kick');
  }

  _perc(t, vol, f, kind) {
    const c = this.ctx;
    if (kind === 'kick') {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(this.musicBus);
      o.start(t);
      o.stop(t + 0.2);
      return;
    }
    const s = c.createBufferSource();
    s.buffer = this._noise;
    const flt = c.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    s.connect(flt).connect(g).connect(this.musicBus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + 0.08);
  }

  stopSong() {
    if (this.song && this.song.timer) clearTimeout(this.song.timer);
    this.song = null;
  }
}

export const audio = new AudioEngine();
