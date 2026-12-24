// Pickups, props and hazards. Every object: update(dt, level), draw(ctx, camX, camY), optional remove flag.
import { TILE, SCORE } from '../config.js';
import { TAU, clamp, shade, rgba } from '../core/math.js';
import { drawGlow, roundRect } from '../core/canvas.js';
import { audio } from '../core/audio.js';

const touches = (p, x, y, w, h) => p.x < x + w && p.x + p.w > x && p.y < y + h && p.y + p.h > y;

function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y - s * 0.1, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x - s * 0.1, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x + s * 0.1, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.1, x, y, x, y + s * 0.35);
  ctx.closePath();
}
export { heartPath };

export function drawCoin(ctx, x, y, r, spin) {
  const sx = Math.max(0.15, Math.abs(Math.cos(spin)));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, 1);
  ctx.fillStyle = '#b8740f';
  ctx.beginPath(); ctx.arc(0, 1.5, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffc928';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffe98a';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#e59a14';
  ctx.fillRect(-r * 0.14, -r * 0.4, r * 0.28, r * 0.8);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(x - r * 0.35 * sx, y - r * 0.4, r * 0.18, 0, TAU); ctx.fill();
}

// ---------------- Pickups ----------------
export class Pickup {
  constructor(kind, x, y, opts = {}) {
    this.kind = kind; // coin | gem | heart | relic
    this.x = x;
    this.y = y;
    this.vx = opts.vx || 0;
    this.vy = opts.vy || 0;
    this.physics = !!opts.physics;
    this.t = Math.random() * 6;
    this.remove = false;
    this.r = kind === 'coin' ? 11 : kind === 'relic' ? 22 : 15;
    this.counted = opts.counted !== false; // counts toward the level's coin total
    this.delay = opts.physics ? 0.35 : 0;
    this.relicName = opts.name;
  }

  update(dt, level) {
    this.t += dt;
    this.delay -= dt;
    const p = level.player;
    if (this.physics) {
      this.vy += 1600 * dt;
      this.x += this.vx * dt;
      const ny = this.y + this.vy * dt;
      if (this.vy > 0 && level.map.isSolid(Math.floor(this.x / TILE), Math.floor((ny + this.r) / TILE)) ||
          this.vy > 0 && level.map.at(this.x, ny + this.r) === 2 && this.y + this.r <= Math.floor((ny + this.r) / TILE) * TILE + 1) {
        this.y = Math.floor((ny + this.r) / TILE) * TILE - this.r;
        this.vy *= -0.35;
        this.vx *= 0.6;
        if (Math.abs(this.vy) < 60) { this.vy = 0; this.physics = false; this.baseY = this.y; }
      } else this.y = ny;
      if (level.map.isSolid(Math.floor(this.x / TILE), Math.floor(this.y / TILE))) this.vx *= -0.5;
      if (this.y > level.map.pxH + 50) this.remove = true;
    }
    if (p.dead || this.delay > 0) return;
    // magnet for coins
    const dx = p.cx - this.x, dy = p.cy - this.y;
    const d = Math.hypot(dx, dy);
    if ((this.kind === 'coin' || this.kind === 'gem') && d < 110) {
      const k = (1 - d / 110) * 900 * dt + 120 * dt;
      this.x += (dx / (d || 1)) * k;
      this.y += (dy / (d || 1)) * k;
      this.physics = false;
    }
    if (d < this.r + 26) this.collect(level);
  }

  collect(level) {
    this.remove = true;
    const s = level.stats;
    switch (this.kind) {
      case 'coin':
        s.coins++;
        if (this.counted) s.coinsPicked++;
        level.addScore(SCORE.coin, this.x, this.y, false);
        audio.play('coin');
        level.particles.burst(this.x, this.y, 6, { speed: 140, color: '#ffe066', life: 0.3, size: 3, type: 'spark' });
        break;
      case 'gem':
        s.coins += 5;
        s.gems++;
        level.addScore(SCORE.gem, this.x, this.y, true);
        audio.play('gem');
        level.particles.burst(this.x, this.y, 14, { speed: 220, color: '#7ef0ff', life: 0.45, size: 4, type: 'spark' });
        break;
      case 'heart':
        if (level.player.hearts >= level.player.maxHearts) { s.coins += 3; level.addScore(50, this.x, this.y, true); }
        else level.player.heal(1);
        audio.play('heart');
        level.particles.burst(this.x, this.y, 12, { speed: 160, color: '#ff6b81', life: 0.5, size: 4 });
        break;
      case 'relic':
        s.relic = true;
        s.coins += 25;
        level.addScore(SCORE.relic, this.x, this.y, true);
        audio.play('secret');
        level.particles.ring(this.x, this.y, '#ffe680', 120, 0.6);
        level.particles.burst(this.x, this.y, 30, { speed: 300, color: '#ffe680', life: 0.8, size: 5, type: 'spark' });
        level.events.toast(`Hidden treasure: ${this.relicName || 'Ancient Relic'}!`);
        break;
    }
    level.events.hud();
  }

  draw(ctx, camX, camY) {
    const bob = this.physics ? 0 : Math.sin(this.t * 3) * 3;
    const x = this.x - camX, y = this.y - camY + bob;
    if (x < -60 || x > 1340 || y < -60 || y > 780) return;
    switch (this.kind) {
      case 'coin':
        drawGlow(ctx, x, y, 22, 'rgba(255,200,60,0.55)', 0.6);
        drawCoin(ctx, x, y, this.r, this.t * 4);
        break;
      case 'gem': {
        drawGlow(ctx, x, y, 40, 'rgba(90,230,255,0.8)', 0.7 + Math.sin(this.t * 5) * 0.2);
        const r = this.r;
        ctx.fillStyle = '#1fb6d8';
        ctx.beginPath();
        ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.8, y - r * 0.2); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.8, y - r * 0.2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#9ff4ff';
        ctx.beginPath();
        ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.8, y - r * 0.2); ctx.lineTo(x, y - r * 0.05); ctx.lineTo(x - r * 0.8, y - r * 0.2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 3, y - r * 0.6, 3, 3);
        break;
      }
      case 'heart':
        drawGlow(ctx, x, y, 34, 'rgba(255,80,110,0.7)', 0.6);
        ctx.fillStyle = '#9e1d33';
        heartPath(ctx, x, y - 12, 26);
        ctx.fill();
        ctx.fillStyle = '#ff4d6d';
        heartPath(ctx, x, y - 14, 24);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(x - 6, y - 6, 3, 0, TAU); ctx.fill();
        break;
      case 'relic': {
        drawGlow(ctx, x, y, 90, 'rgba(255,220,110,0.8)', 0.7 + Math.sin(this.t * 3) * 0.25);
        // golden idol
        ctx.fillStyle = '#8a5a10';
        roundRect(ctx, x - 16, y + 8, 32, 12, 3); ctx.fill();
        ctx.fillStyle = '#ffcb3b';
        roundRect(ctx, x - 12, y - 18, 24, 28, 8); ctx.fill();
        ctx.fillStyle = '#ffe58a';
        ctx.beginPath(); ctx.arc(x, y - 20, 11, 0, TAU); ctx.fill();
        ctx.fillStyle = '#c4361d';
        ctx.beginPath(); ctx.arc(x, y - 3, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#5a3708';
        ctx.fillRect(x - 6, y - 22, 3, 3); ctx.fillRect(x + 3, y - 22, 3, 3);
        const sp = (this.t * 2) % 1;
        ctx.fillStyle = `rgba(255,255,255,${1 - sp})`;
        ctx.fillRect(x + 10, y - 30 + sp * 6, 3, 3);
        break;
      }
    }
  }
}

// ---------------- Props ----------------
export class Checkpoint {
  constructor(x, y) {
    this.x = x; this.y = y; // feet
    this.active = false;
    this.t = 0;
  }
  update(dt, level) {
    this.t += dt;
    const p = level.player;
    if (!this.active && !p.dead && touches(p, this.x - 26, this.y - 110, 52, 110)) {
      this.active = true;
      p.checkpoint = { x: this.x, y: this.y };
      level.checkpointReached = true;
      for (const c of level.objects) if (c instanceof Checkpoint && c !== this && c.x < this.x) c.active = true;
      audio.play('checkpoint');
      level.particles.ring(this.x, this.y - 70, '#7dffb0', 80, 0.5);
      level.particles.burst(this.x, this.y - 80, 16, { speed: 200, color: '#7dffb0', life: 0.6, size: 4, type: 'spark' });
      level.events.toast('Checkpoint');
    }
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -80 || x > 1360) return;
    ctx.fillStyle = '#4b3a2c';
    roundRect(ctx, x - 14, y - 10, 28, 10, 3); ctx.fill();
    ctx.fillStyle = '#6d5a48';
    ctx.fillRect(x - 3, y - 104, 6, 96);
    const col = this.active ? '#2fe08a' : '#c9473a';
    const wave = Math.sin(this.t * 6) * 4;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x + 3, y - 102);
    ctx.quadraticCurveTo(x + 22, y - 98 + wave, x + 42, y - 92 + wave * 0.5);
    ctx.lineTo(x + 3, y - 74);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade(col, -0.3);
    ctx.fillRect(x + 3, y - 102, 4, 28);
    if (this.active) drawGlow(ctx, x + 14, y - 90, 50, 'rgba(60,255,150,0.6)', 0.6 + Math.sin(this.t * 4) * 0.2);
  }
}

export class Sign {
  // touchText replaces text on phones and tablets (for signs that name keys or the mouse).
  constructor(x, y, text, touchText) {
    this.x = x; this.y = y; this.text = text; this.touchText = touchText; this.show = 0;
  }
  update(dt, level) {
    this.isTouch = !!level.isTouch;
    const p = level.player;
    const near = Math.abs(p.cx - this.x) < 120 && Math.abs(p.feetY - this.y) < 120;
    this.show = clamp(this.show + (near ? dt * 5 : -dt * 5), 0, 1);
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -300 || x > 1580) return;
    ctx.fillStyle = '#5a3c22';
    ctx.fillRect(x - 3, y - 40, 6, 40);
    ctx.fillStyle = '#a8743e';
    roundRect(ctx, x - 22, y - 56, 44, 26, 4); ctx.fill();
    ctx.fillStyle = '#7b5129';
    ctx.fillRect(x - 16, y - 48, 32, 3); ctx.fillRect(x - 16, y - 41, 24, 3);
    if (this.show > 0.01) {
      ctx.globalAlpha = this.show;
      ctx.font = '700 17px "Trebuchet MS", sans-serif';
      const lines = (this.isTouch && this.touchText ? this.touchText : this.text).split('\n');
      let w = 0;
      for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
      const bh = lines.length * 22 + 16, bw = w + 28;
      const by = y - 76 - bh - (1 - this.show) * 10;
      ctx.fillStyle = 'rgba(25,18,40,0.86)';
      roundRect(ctx, x - bw / 2, by, bw, bh, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,120,0.8)';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff6dd';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, x, by + 9 + i * 22));
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = 1;
    }
  }
}

// Decorative light source (torches, lamps). Also lights the dark caves.
export class Torch {
  constructor(x, y, color = '#ffb347') {
    this.x = x; this.y = y; this.color = color; this.t = Math.random() * 5;
    this.light = 190;
  }
  update(dt, level) {
    this.t += dt;
    if (Math.random() < dt * 8) level.particles.add({ type: 'glow', x: this.x + (Math.random() - 0.5) * 8, y: this.y - 52, vx: 0, vy: -50, color: 'rgba(255,170,60,0.8)', size: 6, life: 0.5, drag: 0.98 });
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -100 || x > 1380) return;
    ctx.fillStyle = '#3a2c22';
    ctx.fillRect(x - 4, y - 46, 8, 46);
    ctx.fillStyle = '#6a4c32';
    ctx.fillRect(x - 8, y - 50, 16, 8);
    const f = 1 + Math.sin(this.t * 17) * 0.1 + Math.sin(this.t * 7) * 0.08;
    drawGlow(ctx, x, y - 60, 90 * f, 'rgba(255,150,40,0.7)', 0.8);
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 50);
    ctx.quadraticCurveTo(x - 9, y - 64 * f, x, y - 74 * f);
    ctx.quadraticCurveTo(x + 9, y - 64 * f, x + 7, y - 50);
    ctx.fill();
    ctx.fillStyle = '#ffe17a';
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 50);
    ctx.quadraticCurveTo(x - 4, y - 60, x, y - 66 * f);
    ctx.quadraticCurveTo(x + 4, y - 60, x + 3, y - 50);
    ctx.fill();
  }
}

// The level's goal: a glowing treasure chest.
export class Chest {
  constructor(x, y) {
    this.x = x; this.y = y; this.open = false; this.t = 0; this.openT = 0;
  }
  update(dt, level) {
    this.t += dt;
    if (this.open) { this.openT += dt; return; }
    const p = level.player;
    if (!p.dead && touches(p, this.x - 40, this.y - 70, 80, 70)) {
      this.open = true;
      audio.play('chest');
      level.particles.ring(this.x, this.y - 40, '#ffe680', 160, 0.7);
      for (let i = 0; i < 18; i++) {
        level.objects.push(new Pickup('coin', this.x + (Math.random() - 0.5) * 20, this.y - 50, { vx: (Math.random() - 0.5) * 420, vy: -500 - Math.random() * 400, physics: true, counted: false }));
      }
      level.onChestOpened(this);
    }
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -200 || x > 1480) return;
    const pulse = 0.75 + Math.sin(this.t * 3) * 0.25;
    drawGlow(ctx, x, y - 40, 150, 'rgba(255,210,90,0.75)', this.open ? 1 : pulse);
    // rays
    if (this.open) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y - 50);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.22 + Math.sin(this.t + i) * 0.04;
        const len = Math.min(1, this.openT * 2) * 260;
        ctx.fillStyle = 'rgba(255,230,140,0.13)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - 0.06) * len, Math.sin(a - 0.06) * len);
        ctx.lineTo(Math.cos(a + 0.06) * len, Math.sin(a + 0.06) * len);
        ctx.fill();
      }
      ctx.restore();
    }
    // body
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y, 48, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6b3b18';
    roundRect(ctx, x - 40, y - 44, 80, 44, 6); ctx.fill();
    ctx.fillStyle = '#8f5124';
    roundRect(ctx, x - 36, y - 40, 72, 36, 4); ctx.fill();
    ctx.fillStyle = '#e0a52b';
    ctx.fillRect(x - 40, y - 26, 80, 6);
    ctx.fillRect(x - 28, y - 44, 6, 44); ctx.fillRect(x + 22, y - 44, 6, 44);
    if (this.open) {
      ctx.fillStyle = '#ffd94a';
      ctx.beginPath(); ctx.ellipse(x, y - 44, 34, 9, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#6b3b18';
      roundRect(ctx, x - 42, y - 92, 84, 24, 8); ctx.fill();
      ctx.fillStyle = '#e0a52b';
      ctx.fillRect(x - 28, y - 92, 6, 24); ctx.fillRect(x + 22, y - 92, 6, 24);
    } else {
      ctx.fillStyle = '#7a4320';
      ctx.beginPath();
      ctx.moveTo(x - 42, y - 42);
      ctx.quadraticCurveTo(x, y - 72, x + 42, y - 42);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e0a52b';
      ctx.fillRect(x - 28, y - 62, 6, 20); ctx.fillRect(x + 22, y - 62, 6, 20);
      ctx.fillStyle = '#ffd94a';
      roundRect(ctx, x - 8, y - 48, 16, 16, 3); ctx.fill();
      ctx.fillStyle = '#5a3008';
      ctx.fillRect(x - 2, y - 43, 4, 7);
    }
    const sp = (this.t * 0.8) % 1;
    ctx.fillStyle = `rgba(255,255,220,${(1 - sp).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(x - 30 + sp * 10, y - 70 - sp * 20, 3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 34 - sp * 6, y - 60 - sp * 26, 2, 0, TAU); ctx.fill();
  }
}

// ---------------- Hazards ----------------
export class Saw {
  constructor(x0, y0, x1 = x0, y1 = y0, speed = 0.5, r = 26) {
    this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1;
    this.speed = speed; this.r = r; this.t = Math.random(); this.x = x0; this.y = y0; this.rot = 0;
  }
  update(dt, level) {
    this.t += dt * this.speed;
    const k = 0.5 - Math.cos(this.t * Math.PI) * 0.5;
    this.x = this.x0 + (this.x1 - this.x0) * k;
    this.y = this.y0 + (this.y1 - this.y0) * k;
    this.rot += dt * 14;
    const p = level.player;
    const cx = clamp(this.x, p.x, p.x + p.w), cy = clamp(this.y, p.y, p.y + p.h);
    if ((cx - this.x) ** 2 + (cy - this.y) ** 2 < (this.r - 4) ** 2) p.hurt(1, this.x, level, true);
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (this.x1 !== this.x0 || this.y1 !== this.y0) {
      ctx.strokeStyle = 'rgba(30,25,30,0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(this.x0 - camX, this.y0 - camY);
      ctx.lineTo(this.x1 - camX, this.y1 - camY);
      ctx.stroke();
    }
    if (x < -60 || x > 1340) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.rot);
    ctx.fillStyle = '#c9ced8';
    ctx.beginPath();
    const n = 12;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const rr = i % 2 ? this.r * 0.78 : this.r;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a909c';
    ctx.beginPath(); ctx.arc(0, 0, this.r * 0.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d3423a';
    ctx.beginPath(); ctx.arc(0, 0, this.r * 0.22, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

export class FlameJet {
  constructor(x, y, dir = -1, offset = 0) {
    this.x = x; this.y = y; this.dir = dir; // -1 shoots up, 1 shoots down
    this.t = offset; this.cycle = 3.1; this.len = 150; this.wasOn = false;
  }
  phase() {
    const p = this.t % this.cycle;
    if (p < 1.5) return 0; // off
    if (p < 2.0) return 1; // warning
    return 2; // on
  }
  update(dt, level) {
    this.t += dt;
    const ph = this.phase();
    if (ph === 2) {
      if (!this.wasOn && Math.abs(level.player.cx - this.x) < 700) audio.play('flame');
      const y0 = this.dir < 0 ? this.y - this.len : this.y;
      if (touches(level.player, this.x - 16, y0, 32, this.len)) level.player.hurt(1, this.x, level, true);
      if (Math.random() < dt * 30) level.particles.add({ type: 'glow', x: this.x + (Math.random() - 0.5) * 16, y: this.y + this.dir * this.len * Math.random(), vx: 0, vy: this.dir * 200, color: 'rgba(255,140,40,0.8)', size: 10, life: 0.3, drag: 0.95 });
    }
    this.wasOn = ph === 2;
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -60 || x > 1340) return;
    ctx.fillStyle = '#3c3a40';
    roundRect(ctx, x - 16, this.dir < 0 ? y - 12 : y, 32, 12, 3); ctx.fill();
    ctx.fillStyle = '#1e1c22';
    ctx.fillRect(x - 8, this.dir < 0 ? y - 14 : y + 10, 16, 4);
    const ph = this.phase();
    if (ph === 1) {
      ctx.fillStyle = `rgba(255,120,40,${0.4 + 0.4 * Math.sin(this.t * 30)})`;
      ctx.beginPath(); ctx.arc(x, y + this.dir * 16, 7, 0, TAU); ctx.fill();
    } else if (ph === 2) {
      const L = this.len * (0.9 + Math.sin(this.t * 40) * 0.1);
      const tip = y + this.dir * L;
      drawGlow(ctx, x, y + this.dir * L * 0.5, L * 0.7, 'rgba(255,120,30,0.7)', 0.9);
      const g = ctx.createLinearGradient(0, y, 0, tip);
      g.addColorStop(0, '#fff7c2');
      g.addColorStop(0.35, '#ffb02e');
      g.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 12, y + this.dir * 12);
      ctx.quadraticCurveTo(x - 22, y + this.dir * L * 0.6, x, tip);
      ctx.quadraticCurveTo(x + 22, y + this.dir * L * 0.6, x + 12, y + this.dir * 12);
      ctx.fill();
    }
  }
}

export class Explosion {
  static at(level, x, y, radius, playerDmg = 1, enemyDmg = 6) {
    audio.play('explode');
    level.shake(16);
    level.particles.ring(x, y, '#ffd27a', radius * 1.1, 0.4);
    level.particles.burst(x, y, 26, { speed: 420, color: '#ffb347', life: 0.5, size: 6, type: 'spark' });
    level.particles.burst(x, y, 14, { speed: 160, color: 'rgba(80,70,70,0.7)', life: 1.1, size: 16, type: 'smoke', drag: 0.94 });
    level.flash(0.25);
    const p = level.player;
    if (Math.hypot(p.cx - x, p.cy - y) < radius + 14) p.hurt(playerDmg, x, level, true);
    for (const e of level.enemies) {
      if (!e.dead && Math.hypot(e.cx - x, e.cy - y) < radius + 18) {
        e.hp -= enemyDmg;
        e.flash = 1;
        e.alert = true;
        if (e.hp <= 0) e.kill(level, e.cx - x);
      }
    }
    for (const o of level.objects) {
      if ((o instanceof Barrel || o instanceof Mine) && !o.remove && !o.boom && Math.hypot(o.x - x, o.y - y) < radius + 20) o.fuse = Math.min(o.fuse ?? 0.15, 0.15) || 0.15;
    }
  }
}

export class Mine {
  constructor(x, y) {
    this.x = x; this.y = y; this.armed = false; this.fuse = null; this.t = Math.random() * 3; this.remove = false; this.boom = false;
  }
  update(dt, level) {
    this.t += dt;
    const p = level.player;
    if (this.fuse === null && !p.dead && Math.abs(p.cx - this.x) < 52 && Math.abs(p.feetY - this.y) < 50) {
      this.fuse = 0.45;
      audio.play('mine');
    }
    for (const e of level.enemies) {
      if (this.fuse === null && !e.dead && e.type === 'rusher' && Math.abs(e.cx - this.x) < 40 && Math.abs(e.feetY - this.y) < 40) this.fuse = 0.3;
    }
    if (this.fuse !== null) {
      this.fuse -= dt;
      if (this.fuse <= 0) this.detonate(level);
    }
  }
  hitBy(bolt, level) {
    if (this.fuse === null) this.fuse = 0.05;
    return true;
  }
  detonate(level) {
    if (this.boom) return;
    this.boom = true;
    this.remove = true;
    Explosion.at(level, this.x, this.y - 10, 95, 1, 8);
  }
  get box() { return { x: this.x - 18, y: this.y - 14, w: 36, h: 14 }; }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -40 || x > 1320) return;
    ctx.fillStyle = '#2f3328';
    ctx.beginPath(); ctx.ellipse(x, y - 5, 18, 8, 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 18, y - 5, 36, 5);
    const blink = this.fuse !== null ? Math.sin(this.t * 40) > 0 : Math.sin(this.t * 3) > 0.6;
    ctx.fillStyle = blink ? '#ff3b30' : '#5a1a16';
    ctx.beginPath(); ctx.arc(x, y - 11, 3.5, 0, TAU); ctx.fill();
    if (blink) drawGlow(ctx, x, y - 11, 22, 'rgba(255,50,40,0.8)', 0.8);
  }
}

export class Barrel {
  constructor(x, y) {
    this.x = x; this.y = y; this.hp = 2; this.fuse = null; this.remove = false; this.boom = false; this.flash = 0;
  }
  get box() { return { x: this.x - 18, y: this.y - 46, w: 36, h: 46 }; }
  update(dt, level) {
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.fuse !== null) {
      this.fuse -= dt;
      this.flash = Math.sin(this.fuse * 60) > 0 ? 1 : 0;
      if (this.fuse <= 0) this.detonate(level);
    }
  }
  hitBy(bolt, level) {
    this.hp -= bolt.damage;
    this.flash = 1;
    if (this.hp <= 0 && this.fuse === null) this.fuse = 0.12;
    return true;
  }
  detonate(level) {
    if (this.boom) return;
    this.boom = true;
    this.remove = true;
    Explosion.at(level, this.x, this.y - 24, 120, 1, 9);
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -40 || x > 1320) return;
    ctx.fillStyle = this.flash > 0.5 ? '#ffffff' : '#c2321f';
    roundRect(ctx, x - 18, y - 46, 36, 46, 6); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + 6, y - 46, 12, 46);
    ctx.fillStyle = '#3a3a40';
    ctx.fillRect(x - 18, y - 38, 36, 4); ctx.fillRect(x - 18, y - 12, 36, 4);
    ctx.fillStyle = '#ffd23b';
    ctx.beginPath(); ctx.moveTo(x - 4, y - 30); ctx.lineTo(x + 6, y - 30); ctx.lineTo(x - 1, y - 18); ctx.closePath(); ctx.fill();
  }
}

// Ceiling hazard: shakes then drops when the player walks underneath.
export class Icicle {
  constructor(x, y, color = '#cfefff') {
    this.x = x; this.y = y; this.vy = 0; this.state = 0; this.t = 0; this.remove = false; this.color = color;
  }
  update(dt, level) {
    const p = level.player;
    if (this.state === 0) {
      if (Math.abs(p.cx - this.x) < 70 && p.y > this.y && p.y - this.y < 520) { this.state = 1; this.t = 0.45; audio.play('crumble'); }
    } else if (this.state === 1) {
      this.t -= dt;
      if (this.t <= 0) this.state = 2;
    } else {
      this.vy += 2000 * dt;
      this.y += this.vy * dt;
      if (touches(p, this.x - 10, this.y, 20, 44)) { p.hurt(1, this.x, level); this.shatter(level); }
      if (level.map.isSolid(Math.floor(this.x / TILE), Math.floor((this.y + 44) / TILE)) || this.y > level.map.pxH) this.shatter(level);
    }
  }
  shatter(level) {
    this.remove = true;
    level.particles.burst(this.x, this.y + 40, 10, { speed: 220, dir: -Math.PI / 2, spread: 2.5, color: this.color, life: 0.5, size: 4, gravity: 1200, type: 'debris' });
  }
  draw(ctx, camX, camY) {
    const sh = this.state === 1 ? Math.sin(this.t * 80) * 2 : 0;
    const x = this.x - camX + sh, y = this.y - camY;
    if (x < -40 || x > 1320) return;
    ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y); ctx.lineTo(x, y + 46); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x - 2, y); ctx.lineTo(x - 2, y + 26); ctx.closePath(); ctx.fill();
  }
}

// Spring pad that launches the player high.
export class Spring {
  constructor(x, y) { this.x = x; this.y = y; this.t = 1; }
  update(dt, level) {
    this.t += dt;
    const p = level.player;
    if (p.vy >= 0 && !p.dead && touches(p, this.x - 22, this.y - 16, 44, 16)) {
      p.vy = -1280;
      p.onGround = false;
      p.ground = null;
      p.jumping = false;
      this.t = 0;
      audio.play('jump');
      level.particles.burst(this.x, this.y - 10, 10, { speed: 200, dir: -Math.PI / 2, spread: 1.2, color: '#9ff7ff', life: 0.35, size: 3, type: 'spark' });
    }
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x < -40 || x > 1320) return;
    const k = this.t < 0.25 ? 1 - this.t / 0.25 : 0;
    const top = y - 14 - k * 14;
    ctx.strokeStyle = '#8a909c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) ctx.lineTo(x + (i % 2 ? 12 : -12), y - 2 - (y - 2 - top) * (i / 4));
    ctx.stroke();
    ctx.fillStyle = '#2fc4c0';
    roundRect(ctx, x - 22, top - 6, 44, 8, 3); ctx.fill();
    ctx.fillStyle = '#3c3a40';
    roundRect(ctx, x - 20, y - 4, 40, 4, 2); ctx.fill();
  }
}

// ---------------- Dynamic platforms ----------------
export class MovingPlatform {
  constructor(x, y, wTiles, dxTiles, dyTiles, speed, color) {
    this.x0 = x; this.y0 = y; this.w = wTiles * TILE; this.h = 20;
    this.ex = dxTiles * TILE; this.ey = dyTiles * TILE;
    this.speed = speed; this.t = 0; this.x = x; this.y = y; this.dx = 0; this.dy = 0; this.solid = true; this.color = color;
  }
  update(dt) {
    this.t += dt * this.speed;
    const k = 0.5 - Math.cos(this.t * Math.PI) * 0.5;
    const nx = this.x0 + this.ex * k, ny = this.y0 + this.ey * k;
    this.dx = nx - this.x; this.dy = ny - this.y;
    this.x = nx; this.y = ny;
  }
  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (x > 1340 || x + this.w < -60) return;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, x + 4, y + 6, this.w, this.h, 6); ctx.fill();
    ctx.fillStyle = shade(this.color, -0.25);
    roundRect(ctx, x, y + 4, this.w, this.h, 6); ctx.fill();
    ctx.fillStyle = this.color;
    roundRect(ctx, x, y, this.w, this.h - 4, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(x + 6, y + 3, this.w - 12, 3);
    ctx.fillStyle = '#ffd23b';
    for (let i = 14; i < this.w - 10; i += 28) { ctx.beginPath(); ctx.arc(x + i, y + 10, 3, 0, TAU); ctx.fill(); }
  }
}

export class CrumblePlatform {
  constructor(x, y, wTiles, color) {
    this.hx = x; this.hy = y; this.x = x; this.y = y; this.w = wTiles * TILE; this.h = 20; this.color = color;
    this.state = 0; this.t = 0; this.solid = true; this.dx = 0; this.dy = 0; this.vy = 0;
  }
  onStand() {
    if (this.state === 0) { this.state = 1; this.t = 0.55; }
  }
  update(dt, level) {
    this.dy = 0;
    if (this.state === 1) {
      this.t -= dt;
      if (this.t <= 0) { this.state = 2; this.solid = false; this.t = 3; audio.play('crumble'); level.particles.burst(this.x + this.w / 2, this.y, 10, { speed: 160, color: shade(this.color, -0.2), life: 0.6, size: 5, gravity: 1200, type: 'debris' }); }
    } else if (this.state === 2) {
      this.vy += 1800 * dt;
      this.y += this.vy * dt;
      this.t -= dt;
      if (this.t <= 0) { this.state = 0; this.y = this.hy; this.vy = 0; this.solid = true; }
    }
  }
  draw(ctx, camX, camY) {
    if (this.state === 2 && this.t < 2.4) return;
    const sh = this.state === 1 ? Math.sin(this.t * 70) * 2 : 0;
    const x = this.x - camX + sh, y = this.y - camY;
    if (x > 1340 || x + this.w < -60) return;
    for (let i = 0; i < this.w; i += TILE / 2) {
      ctx.fillStyle = shade(this.color, (i / 24) % 2 ? -0.12 : 0);
      roundRect(ctx, x + i + 1, y, TILE / 2 - 2, this.h, 4); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + i + 6, y + 8, 8, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x + 2, y + 2, this.w - 4, 3);
  }
}

export { rgba };
