import { TAU } from '../core/math.js';
import { drawGlow } from '../core/canvas.js';
import { audio } from '../core/audio.js';

export class Bolt {
  // kind: undefined for ordinary shots, or a boss bullet: 'shell', 'needle' or 'wave'.
  constructor(x, y, angle, speed, owner, damage, kind) {
    this.x = x;
    this.y = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.owner = owner; // 'player' | 'enemy'
    this.damage = damage;
    this.life = owner === 'player' ? 0.75 : 2.6;
    this.r = owner === 'player' ? 6 : 7;
    this.dead = false;
    this.angle = angle;
    this.kind = kind || null;
    this.t = 0;
    if (kind === 'shell') { this.r = 15; this.life = 3.6; }
    else if (kind === 'needle') { this.r = 5; }
    else if (kind === 'wave') { this.r = 9; this.life = 3.2; }
    // the line a weaving bullet follows; it sways sideways from it
    this.baseX = x; this.baseY = y;
    this.waveOff = 0;
  }

  update(dt, level) {
    const steps = 3;
    const sdt = dt / steps;
    for (let i = 0; i < steps && !this.dead; i++) {
      this.t += sdt;
      if (this.kind === 'wave') {
        // travel along the aim line, swaying up to 26px to either side of it
        this.baseX += this.vx * sdt;
        this.baseY += this.vy * sdt;
        const sp = Math.hypot(this.vx, this.vy) || 1;
        const off = Math.sin(this.t * 7) * 26;
        this.x = this.baseX - (this.vy / sp) * off;
        this.y = this.baseY + (this.vx / sp) * off;
      } else {
        this.x += this.vx * sdt;
        this.y += this.vy * sdt;
      }
      if (level.map.isSolid(Math.floor(this.x / 48), Math.floor(this.y / 48))) {
        this.die(level, true);
        return;
      }
      if (this.owner === 'player') level.boltHits(this);
      else {
        const p = level.player;
        if (!p.dead && this.x > p.x - this.r && this.x < p.x + p.w + this.r && this.y > p.y - this.r && this.y < p.y + p.h + this.r) {
          if (p.hurt(this.damage, this.x - this.vx * 0.01, level)) this.die(level, false);
          else if (p.invuln > 0) { /* pass through while invulnerable */ }
        }
      }
    }
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
    if (this.y > level.map.pxH + 100 || this.y < -400) this.dead = true;
  }

  die(level, wall) {
    if (this.dead) return;
    this.dead = true;
    const col = this.owner === 'player' ? '#9ff7ff' : '#ffb347';
    level.particles.burst(this.x, this.y, wall ? 6 : 4, { speed: 180, color: col, life: 0.22, size: 3, type: 'spark' });
    if (wall && this.owner === 'player') audio.play('block');
  }

  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    if (this.owner === 'player') {
      drawGlow(ctx, x, y, 26, 'rgba(60,230,255,0.9)', 0.9);
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - this.vx * 0.022, y - this.vy * 0.022);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(80,240,255,0.8)';
      ctx.lineWidth = 9;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - this.vx * 0.03, y - this.vy * 0.03);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (this.kind === 'shell') {
      // big slow orb with a dark core
      const pulse = 1 + Math.sin(this.t * 14) * 0.08;
      drawGlow(ctx, x, y, 46, 'rgba(255,60,40,0.9)', 0.85);
      ctx.fillStyle = '#ff5a3a';
      ctx.beginPath(); ctx.arc(x, y, 14 * pulse, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3a0d08';
      ctx.beginPath(); ctx.arc(x, y, 7 * pulse, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffd6a0';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 14 * pulse, 0, TAU); ctx.stroke();
    } else if (this.kind === 'needle') {
      // thin fast dart with a long streak
      drawGlow(ctx, x, y, 20, 'rgba(200,90,255,0.9)', 0.8);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(190,90,255,0.7)';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - this.vx * 0.05, y - this.vy * 0.05); ctx.stroke();
      ctx.strokeStyle = '#f6e6ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x + this.vx * 0.008, y + this.vy * 0.008); ctx.lineTo(x - this.vx * 0.03, y - this.vy * 0.03); ctx.stroke();
    } else if (this.kind === 'wave') {
      // glowing green orb with a fading tail
      drawGlow(ctx, x, y, 34, 'rgba(90,255,140,0.9)', 0.85);
      ctx.fillStyle = '#d8ffe2';
      ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#4fe07a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, TAU); ctx.stroke();
    } else {
      drawGlow(ctx, x, y, 24, 'rgba(255,120,40,0.9)', 0.9);
      ctx.fillStyle = '#fff2c0';
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,140,50,0.7)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - this.vx * 0.04, y - this.vy * 0.04);
      ctx.stroke();
    }
  }
}
