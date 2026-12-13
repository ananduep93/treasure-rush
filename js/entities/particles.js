import { TAU } from '../core/math.js';
import { drawGlow } from '../core/canvas.js';

// Lightweight particle system with a hard cap (lowered on "low" quality).
export class Particles {
  constructor() {
    this.list = [];
    this.max = 600;
  }

  setQuality(q) {
    this.max = q === 'low' ? 220 : 600;
  }

  add(p) {
    if (this.list.length >= this.max) this.list.shift();
    p.age = 0;
    p.life = p.life || 0.5;
    this.list.push(p);
    return p;
  }

  burst(x, y, n, opts) {
    const { speed = 200, spread = TAU, dir = 0, color = '#fff', life = 0.5, size = 3, gravity = 0, type = 'dot', drag = 0.9, additive = false } = opts;
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const sp = speed * (0.35 + Math.random() * 0.65);
      this.add({
        type, x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        color, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8),
        gravity, drag, additive, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12,
      });
    }
  }

  text(x, y, str, color = '#ffe066', size = 18) {
    this.add({ type: 'text', x, y, vx: 0, vy: -60, str, color, size, life: 0.9, drag: 1, gravity: 0 });
  }

  ring(x, y, color, maxR = 60, life = 0.35) {
    this.add({ type: 'ring', x, y, vx: 0, vy: 0, color, maxR, life, drag: 1, gravity: 0 });
  }

  update(dt) {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy += (p.gravity || 0) * dt;
      const d = Math.pow(p.drag ?? 0.9, dt * 60);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
      L[w++] = p;
    }
    L.length = w;
  }

  draw(ctx, camX, camY) {
    for (const p of this.list) {
      const k = 1 - p.age / p.life;
      const x = p.x - camX, y = p.y - camY;
      if (x < -80 || x > 1360 || y < -80 || y > 800) continue;
      switch (p.type) {
        case 'spark': {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = k;
          ctx.lineWidth = p.size * 0.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - p.vx * 0.03, y - p.vy * 0.03);
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'smoke': {
          ctx.globalAlpha = k * 0.5;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, p.size * (1.5 - k), 0, TAU);
          ctx.fill();
          break;
        }
        case 'debris': {
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
          ctx.restore();
          break;
        }
        case 'text': {
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.font = `900 ${p.size}px "Trebuchet MS", "Arial Black", sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(30,15,5,0.85)';
          ctx.strokeText(p.str, x, y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.str, x, y);
          break;
        }
        case 'ring': {
          ctx.globalAlpha = k;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4 * k + 1;
          ctx.beginPath();
          ctx.arc(x, y, p.maxR * (1 - k * k), 0, TAU);
          ctx.stroke();
          break;
        }
        case 'glow': {
          ctx.globalAlpha = 1;
          drawGlow(ctx, x, y, p.size * (0.5 + k), p.color, k);
          break;
        }
        default: {
          ctx.globalAlpha = Math.min(1, k * 1.5);
          if (p.additive) ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, p.size * (0.4 + 0.6 * k)), 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
