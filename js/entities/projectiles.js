import { TAU } from '../core/math.js';
import { drawGlow } from '../core/canvas.js';
import { audio } from '../core/audio.js';

export class Bolt {
  constructor(x, y, angle, speed, owner, damage) {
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
  }

  update(dt, level) {
    const steps = 3;
    const sdt = dt / steps;
    for (let i = 0; i < steps && !this.dead; i++) {
      this.x += this.vx * sdt;
      this.y += this.vy * sdt;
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
