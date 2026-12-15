// Procedurally painted parallax backgrounds, one recipe per environment.
import { makeCanvas, drawGlow } from '../core/canvas.js';
import { rng, mix, shade, rgba, TAU } from '../core/math.js';
import { VIEW_W, VIEW_H } from '../config.js';

const LW = 1600; // logical width of one horizontally tiling layer

// Periodic noise-like profile in [-1, 1] that wraps seamlessly over LW.
function profile(r, harmonics = 6, rough = 1) {
  const comps = [];
  let sum = 0;
  for (let k = 1; k <= harmonics; k++) {
    const a = (0.4 + r()) / Math.pow(k, 1 / rough);
    comps.push({ k: k + (k > 2 ? r.int(0, 2) : 0), a, p: r() * TAU });
    sum += a;
  }
  return (x) => {
    let v = 0;
    for (const c of comps) v += c.a * Math.sin((TAU * c.k * x) / LW + c.p);
    return v / sum;
  };
}

function ridge(ctx, f, baseY, amp, fill, bottom, sharp = false) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, bottom);
  for (let x = 0; x <= LW; x += 6) {
    let v = f(x);
    if (sharp) v = 1 - Math.abs(v) * 2.2;
    ctx.lineTo(x, baseY - v * amp);
  }
  ctx.lineTo(LW, bottom);
  ctx.closePath();
  ctx.fill();
}

// Draw a shape at x, and wrapped copies if it crosses a layer edge.
function wrap(x, halfW, fn) {
  fn(x);
  if (x - halfW < 0) fn(x + LW);
  if (x + halfW > LW) fn(x - LW);
}

function mountains(ctx, r, { baseY, amp, color, bottom, snow, rough = 2.4, harm = 9 }) {
  const f = profile(r, harm, rough);
  ctx.save();
  ridge(ctx, f, baseY, amp, color, bottom, true);
  if (snow) {
    // re-trace as clip, then paint the snow band on the peaks
    ctx.beginPath();
    ctx.moveTo(0, bottom);
    for (let x = 0; x <= LW; x += 6) ctx.lineTo(x, baseY - (1 - Math.abs(f(x)) * 2.2) * amp);
    ctx.lineTo(LW, bottom);
    ctx.closePath();
    ctx.clip();
    const g = ctx.createLinearGradient(0, baseY - amp, 0, baseY - amp * 0.35);
    g.addColorStop(0, snow);
    g.addColorStop(0.75, snow);
    g.addColorStop(1, rgba(snow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, baseY - amp * 1.1, LW, amp * 0.8);
    // shaded flanks
    ctx.fillStyle = 'rgba(0,0,40,0.12)';
    for (let x = 0; x < LW; x += 6) {
      const d = f(x + 6) - f(x);
      if (d > 0) ctx.fillRect(x, baseY - amp, 6, amp * 2);
    }
  }
  ctx.restore();
}

function tree(ctx, x, y, s, leaf, trunk) {
  ctx.fillStyle = trunk;
  ctx.fillRect(x - 5 * s, y - 60 * s, 10 * s, 60 * s);
  const blobs = [[0, -95, 42], [-34, -72, 30], [34, -74, 32], [-14, -120, 30], [18, -112, 28]];
  ctx.fillStyle = shade(leaf, -0.2);
  for (const [bx, by, br] of blobs) { ctx.beginPath(); ctx.arc(x + bx * s, y + by * s + 6 * s, br * s, 0, TAU); ctx.fill(); }
  ctx.fillStyle = leaf;
  for (const [bx, by, br] of blobs) { ctx.beginPath(); ctx.arc(x + bx * s, y + by * s, br * s * 0.92, 0, TAU); ctx.fill(); }
  ctx.fillStyle = shade(leaf, 0.18);
  for (const [bx, by, br] of blobs.slice(0, 3)) { ctx.beginPath(); ctx.arc(x + bx * s - br * s * 0.25, y + by * s - br * s * 0.3, br * s * 0.45, 0, TAU); ctx.fill(); }
}

function pine(ctx, x, y, s, color, snow) {
  ctx.fillStyle = shade(color, -0.3);
  ctx.fillRect(x - 3 * s, y - 20 * s, 6 * s, 20 * s);
  for (let i = 0; i < 4; i++) {
    const w = (34 - i * 7) * s, top = y - (30 + i * 22) * s;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, top - 30 * s);
    ctx.lineTo(x + w, top + 10 * s);
    ctx.lineTo(x - w, top + 10 * s);
    ctx.closePath();
    ctx.fill();
    if (snow) {
      ctx.fillStyle = snow;
      ctx.beginPath();
      ctx.moveTo(x, top - 30 * s);
      ctx.lineTo(x + w * 0.45, top - 12 * s);
      ctx.lineTo(x - w * 0.45, top - 12 * s);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function palm(ctx, x, y, s, color, trunk, r) {
  ctx.strokeStyle = trunk;
  ctx.lineWidth = 7 * s;
  ctx.lineCap = 'round';
  const lean = r.range(-30, 30) * s;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.2, y - 70 * s, x + lean, y - 130 * s);
  ctx.stroke();
  const tx = x + lean, ty = y - 130 * s;
  ctx.fillStyle = color;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.55 + r.range(-0.1, 0.1);
    const len = r.range(55, 75) * s;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.6 + len * 0.35;
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.5, ty + Math.sin(a) * len * 0.9 - 10 * s, ex, ey);
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.5, ty + Math.sin(a) * len * 0.5, tx, ty + 6 * s);
    ctx.fill();
  }
}

function pillar(ctx, x, y, w, h, color, r) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w / 2, y - h);
  const cuts = 4;
  for (let i = 0; i <= cuts; i++) ctx.lineTo(x - w / 2 + (w * i) / cuts, y - h - (i % 2 ? r.range(4, 16) : r.range(-10, 4)));
  ctx.lineTo(x + w / 2, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, -0.18);
  for (let yy = y - h + 20; yy < y; yy += 26) ctx.fillRect(x - w / 2, yy, w, 3);
  ctx.fillRect(x + w / 2 - w * 0.22, y - h, w * 0.22, h);
  // capital
  ctx.fillStyle = shade(color, 0.08);
  ctx.fillRect(x - w / 2 - 6, y - h + 6, w + 12, 10);
}

function arch(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(x - w / 2, y - h, w, h);
  ctx.moveTo(x + w * 0.3, y);
  ctx.arc(x, y - h * 0.45, w * 0.3, 0, Math.PI, true);
  ctx.lineTo(x - w * 0.3, y);
  ctx.fill('evenodd');
  ctx.fillStyle = shade(color, -0.2);
  ctx.fillRect(x - w / 2, y - h, w, 8);
}

function carvedHead(ctx, x, y, s, color, eye) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 60 * s, y);
  ctx.lineTo(x - 64 * s, y - 120 * s);
  ctx.lineTo(x - 48 * s, y - 170 * s);
  ctx.lineTo(x + 48 * s, y - 170 * s);
  ctx.lineTo(x + 64 * s, y - 120 * s);
  ctx.lineTo(x + 60 * s, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, -0.25);
  ctx.fillRect(x - 46 * s, y - 128 * s, 34 * s, 10 * s);
  ctx.fillRect(x + 12 * s, y - 128 * s, 34 * s, 10 * s);
  ctx.fillRect(x - 8 * s, y - 112 * s, 16 * s, 40 * s);
  ctx.fillRect(x - 30 * s, y - 52 * s, 60 * s, 10 * s);
  ctx.fillStyle = eye;
  ctx.fillRect(x - 40 * s, y - 112 * s, 22 * s, 8 * s);
  ctx.fillRect(x + 18 * s, y - 112 * s, 22 * s, 8 * s);
}

function pyramid(ctx, x, y, w, h, color) {
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const sw = w * (1 - i / steps), sh = h / steps;
    ctx.fillStyle = i % 2 ? color : shade(color, -0.06);
    ctx.fillRect(x - sw / 2, y - (i + 1) * sh, sw, sh + 1);
  }
  ctx.fillStyle = shade(color, -0.2);
  ctx.fillRect(x - w * 0.06, y - h * 0.32, w * 0.12, h * 0.32);
  ctx.fillRect(x - w * 0.1, y - h - 18, w * 0.2, 18);
}

function building(ctx, x, y, w, h, color, win, r) {
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = shade(color, 0.08);
  ctx.fillRect(x - w / 2, y - h, w, 6);
  for (let yy = y - h + 18; yy < y - 20; yy += 26) {
    for (let xx = x - w / 2 + 10; xx < x + w / 2 - 14; xx += 22) {
      ctx.fillStyle = r() < 0.18 ? win : shade(color, -0.25);
      ctx.fillRect(xx, yy, 12, 14);
    }
  }
}

function stack(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = shade(color, -0.2);
  for (let yy = y - h + 14; yy < y; yy += 40) ctx.fillRect(x - w / 2 - 3, yy, w + 6, 6);
  ctx.fillStyle = shade(color, 0.1);
  ctx.fillRect(x - w / 2 - 4, y - h, w + 8, 8);
}

function lattice(ctx, x, y, w, h, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w / 6, y - h);
  ctx.lineTo(x + w / 6, y - h);
  ctx.lineTo(x + w / 2, y);
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    const lx = x - w / 2 + (w / 3) * t, rx = x + w / 2 - (w / 3) * t, yy = y - h * t;
    ctx.moveTo(lx, yy);
    ctx.lineTo(rx, yy);
    ctx.lineTo(x - w / 2 + (w / 3) * (t + 1 / 7), yy - h / 7);
  }
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 4, y - h - 26, w / 2, 26);
}

function crystal(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  const shards = [[-10, 46, -0.25], [0, 70, 0], [12, 52, 0.3], [22, 30, 0.5]];
  for (const [ox, h, a] of shards) {
    ctx.save();
    ctx.translate(x + ox * s, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-7 * s, 0);
    ctx.lineTo(-7 * s, -h * s * 0.75);
    ctx.lineTo(0, -h * s);
    ctx.lineTo(7 * s, -h * s * 0.75);
    ctx.lineTo(7 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-5 * s, -h * s * 0.7, 3 * s, h * s * 0.6);
    ctx.fillStyle = color;
    ctx.restore();
  }
}

function waterfall(ctx, x, top, w, h, color) {
  const g = ctx.createLinearGradient(0, top, 0, top + h);
  g.addColorStop(0, rgba('#ffffff', 0.75));
  g.addColorStop(1, rgba(color, 0.4));
  ctx.fillStyle = g;
  ctx.fillRect(x - w / 2, top, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 4; i++) ctx.fillRect(x - w / 2 + (w / 4) * i + 2, top, 2, h);
}

function cloudPuffs(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  const p = [[0, 0, 40], [40, 8, 32], [-40, 10, 30], [16, -18, 30], [-18, -12, 26], [70, 16, 22], [-70, 18, 20]];
  for (const [px, py, pr] of p) { ctx.beginPath(); ctx.arc(x + px * s, y + py * s, pr * s, 0, TAU); ctx.fill(); }
}

// Each recipe paints one layer: (ctx, r, theme, layerIndex) with layer box (0..LW, 0..H).
const RECIPES = {
  forest(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      mountains(ctx, r, { baseY: H - 120, amp: 190, color: mix('#5b3f86', fog, 0.45), bottom: H, rough: 2 });
      mountains(ctx, r, { baseY: H - 60, amp: 120, color: mix('#4a3a78', fog, 0.25), bottom: H, rough: 1.6 });
    } else if (i === 1) {
      const c = mix('#5d5872', fog, 0.35);
      for (let k = 0; k < 6; k++) {
        const x = r.range(0, LW), h = r.range(160, 300), w = r.range(50, 90);
        wrap(x, w, (xx) => pillar(ctx, xx, H, w, h, c, r));
        if (r() < 0.6) {
          const wx = x + w / 2 + 30;
          wrap(wx, 30, (xx) => waterfall(ctx, xx, H - h + 40, 26, h - 40, '#7fd3ff'));
        }
      }
      wrap(LW * 0.62, 70, (xx) => carvedHead(ctx, xx, H - 150, 1.2, mix('#6d6880', fog, 0.25), 'rgba(90,220,255,0.9)'));
      ctx.fillStyle = c;
      ctx.fillRect(LW * 0.62 - 90, H - 150, 180, 150);
      for (let k = 0; k < 14; k++) {
        const x = r.range(0, LW);
        wrap(x, 60, (xx) => tree(ctx, xx, H, r.range(0.5, 0.8), mix('#3f6b3a', fog, 0.35), mix('#3b2c3a', fog, 0.3)));
      }
    } else {
      const f = profile(r, 5, 1.2);
      ridge(ctx, f, H - 70, 40, '#2c4a30', H);
      for (let k = 0; k < 18; k++) {
        const x = r.range(0, LW);
        wrap(x, 90, (xx) => tree(ctx, xx, H - 40, r.range(0.8, 1.2), '#2f5a2e', '#2a1f22'));
      }
    }
  },
  desert(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      const f = profile(r, 4, 1);
      ridge(ctx, f, H - 140, 60, mix('#c77a4a', fog, 0.5), H);
      for (let k = 0; k < 3; k++) {
        const x = r.range(0, LW), w = r.range(260, 380);
        wrap(x, w / 2, (xx) => pyramid(ctx, xx, H - 120, w, w * 0.55, mix('#c98850', fog, 0.45)));
      }
    } else if (i === 1) {
      const f = profile(r, 5, 1.1);
      ridge(ctx, f, H - 80, 50, mix('#d99a5a', fog, 0.25), H);
      const c = mix('#b77a48', fog, 0.25);
      for (let k = 0; k < 7; k++) {
        const x = r.range(0, LW);
        if (r() < 0.5) wrap(x, 80, (xx) => arch(ctx, xx, H - 60, r.range(110, 160), r.range(150, 210), c));
        else wrap(x, 40, (xx) => pillar(ctx, xx, H - 60, r.range(36, 56), r.range(120, 230), c, r));
      }
    } else {
      const f = profile(r, 6, 1.4);
      ridge(ctx, f, H - 50, 34, '#a8693a', H);
      for (let k = 0; k < 10; k++) {
        const x = r.range(0, LW), s = r.range(0.7, 1.1);
        wrap(x, 30, (xx) => {
          ctx.fillStyle = '#5f7a3a';
          ctx.fillRect(xx - 8 * s, H - 120 * s - 30, 16 * s, 120 * s);
          ctx.fillRect(xx - 30 * s, H - 90 * s - 30, 10 * s, 40 * s);
          ctx.fillRect(xx - 30 * s, H - 60 * s - 30, 30 * s, 10 * s);
          ctx.fillRect(xx + 20 * s, H - 110 * s - 30, 10 * s, 50 * s);
          ctx.fillRect(xx + 8 * s, H - 70 * s - 30, 22 * s, 10 * s);
        });
      }
    }
  },
  frozen(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      mountains(ctx, r, { baseY: H - 150, amp: 280, color: mix('#4d6a9a', fog, 0.5), bottom: H, snow: '#eef6ff', rough: 2.6 });
    } else if (i === 1) {
      mountains(ctx, r, { baseY: H - 70, amp: 200, color: mix('#3c5784', fog, 0.25), bottom: H, snow: '#e3f0ff', rough: 2.2 });
      for (let k = 0; k < 22; k++) {
        const x = r.range(0, LW);
        wrap(x, 40, (xx) => pine(ctx, xx, H - r.range(0, 30), r.range(0.6, 0.9), mix('#24405e', fog, 0.3), '#e8f3ff'));
      }
    } else {
      const f = profile(r, 5, 1.3);
      ridge(ctx, f, H - 50, 30, '#dfeefc', H);
      for (let k = 0; k < 20; k++) {
        const x = r.range(0, LW);
        wrap(x, 45, (xx) => pine(ctx, xx, H - 40, r.range(0.9, 1.3), '#1c344f', '#f2f8ff'));
      }
    }
  },
  factory(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      for (let k = 0; k < 16; k++) {
        const x = r.range(0, LW), w = r.range(80, 160), h = r.range(140, 320);
        wrap(x, w / 2, (xx) => building(ctx, xx, H, w, h, mix('#3c3036', fog, 0.5), 'rgba(255,190,110,0.8)', r));
      }
    } else if (i === 1) {
      const c = mix('#3a2e2e', fog, 0.25);
      for (let k = 0; k < 6; k++) {
        const x = r.range(0, LW);
        wrap(x, 30, (xx) => stack(ctx, xx, H, r.range(34, 52), r.range(260, 400), c));
      }
      for (let k = 0; k < 8; k++) {
        const x = r.range(0, LW), w = r.range(160, 260), h = r.range(120, 220);
        wrap(x, w / 2, (xx) => building(ctx, xx, H, w, h, c, 'rgba(255,150,70,0.6)', r));
      }
      ctx.strokeStyle = shade(c, -0.1);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, H - 250);
      ctx.lineTo(LW, H - 250);
      ctx.stroke();
      for (let x = 0; x < LW; x += 40) { ctx.beginPath(); ctx.moveTo(x, H - 250); ctx.lineTo(x + 20, H - 230); ctx.lineTo(x + 40, H - 250); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#231b1c';
      ctx.fillRect(0, H - 70, LW, 70);
      for (let k = 0; k < 10; k++) {
        const x = r.range(0, LW);
        wrap(x, 40, (xx) => {
          ctx.fillStyle = '#2a2122';
          ctx.fillRect(xx - 6, H - 260, 12, 200);
          ctx.fillRect(xx - 40, H - 260, 80, 10);
        });
      }
      ctx.strokeStyle = '#2a2122';
      ctx.lineWidth = 10;
      ctx.beginPath();
      for (let x = 0; x <= LW; x += 200) { ctx.moveTo(x, H - 180); ctx.quadraticCurveTo(x + 100, H - 130, x + 200, H - 180); }
      ctx.stroke();
    }
  },
  caves(ctx, r, t, i, H) {
    const fog = t.fog;
    const base = i === 0 ? mix('#1e2c3c', fog, 0.4) : i === 1 ? '#18222e' : '#0e151d';
    const f = profile(r, 7, 1.6);
    ridge(ctx, f, H - (i === 0 ? 160 : i === 1 ? 100 : 50), i === 0 ? 120 : 70, base, H, i === 0);
    // ceiling
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= LW; x += 8) ctx.lineTo(x, 40 + (i + 1) * 30 + f((x + 400) % LW) * 50);
    ctx.lineTo(LW, 0);
    ctx.closePath();
    ctx.fill();
    for (let k = 0; k < 18 - i * 4; k++) {
      const x = r.range(0, LW), len = r.range(40, 160) * (1 - i * 0.2);
      wrap(x, 20, (xx) => {
        ctx.beginPath();
        ctx.moveTo(xx - 14, 60 + i * 30);
        ctx.lineTo(xx, 60 + i * 30 + len);
        ctx.lineTo(xx + 14, 60 + i * 30);
        ctx.fill();
      });
    }
    if (i < 2) {
      const cols = ['#4fe0c8', '#8f6bff', '#4fb4ff'];
      for (let k = 0; k < 8; k++) {
        const x = r.range(0, LW);
        wrap(x, 30, (xx) => crystal(ctx, xx, H - (i === 0 ? 150 : 90) + r.range(0, 30), r.range(0.6, 1), mix(r.pick(cols), fog, 0.35 - i * 0.2)));
      }
    }
  },
  temple(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      const f = profile(r, 5, 1.2);
      ridge(ctx, f, H - 110, 70, mix('#2c5a3a', fog, 0.5), H);
      wrap(LW * 0.4, 260, (xx) => pyramid(ctx, xx, H - 90, 520, 330, mix('#7a7048', fog, 0.5)));
    } else if (i === 1) {
      const c = mix('#7a6a44', fog, 0.25);
      for (let k = 0; k < 6; k++) {
        const x = r.range(0, LW);
        wrap(x, 50, (xx) => pillar(ctx, xx, H - 40, r.range(44, 64), r.range(180, 300), c, r));
      }
      wrap(LW * 0.8, 80, (xx) => carvedHead(ctx, xx, H - 40, 1.4, c, 'rgba(255,200,80,0.9)'));
      for (let k = 0; k < 12; k++) {
        const x = r.range(0, LW);
        wrap(x, 70, (xx) => tree(ctx, xx, H, r.range(0.6, 0.9), mix('#2f6a34', fog, 0.25), '#3b2a1e'));
      }
    } else {
      ctx.fillStyle = '#183a22';
      const f = profile(r, 5, 1.2);
      ridge(ctx, f, H - 60, 30, '#183a22', H);
      for (let k = 0; k < 14; k++) {
        const x = r.range(0, LW);
        wrap(x, 90, (xx) => tree(ctx, xx, H - 30, r.range(0.9, 1.3), '#1f4a26', '#1b130e'));
      }
      // hanging vines
      ctx.strokeStyle = '#24502a';
      ctx.lineWidth = 4;
      for (let k = 0; k < 30; k++) {
        const x = r.range(0, LW), len = r.range(60, 200);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.quadraticCurveTo(x + 10, len / 2, x - 4, len);
        ctx.stroke();
      }
    }
  },
  outpost(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      const f = profile(r, 4, 1);
      ridge(ctx, f, H - 130, 80, mix('#1a2440', fog, 0.4), H);
      for (let k = 0; k < 4; k++) {
        const x = r.range(0, LW);
        wrap(x, 40, (xx) => lattice(ctx, xx, H - 120, 60, r.range(180, 260), mix('#1c2640', fog, 0.3)));
      }
    } else if (i === 1) {
      const f = profile(r, 5, 1.2);
      ridge(ctx, f, H - 80, 40, '#1a2236', H);
      for (let k = 0; k < 6; k++) {
        const x = r.range(0, LW), w = r.range(140, 240), h = r.range(80, 140);
        wrap(x, w / 2, (xx) => building(ctx, xx, H - 60, w, h, '#1d2537', 'rgba(255,220,140,0.85)', r));
      }
      for (let k = 0; k < 3; k++) {
        const x = r.range(0, LW);
        wrap(x, 35, (xx) => lattice(ctx, xx, H - 60, 50, 220, '#1d2537'));
      }
    } else {
      ctx.fillStyle = '#121828';
      ctx.fillRect(0, H - 60, LW, 60);
      ctx.strokeStyle = '#121828';
      ctx.lineWidth = 3;
      for (let x = 0; x < LW; x += 60) {
        ctx.fillRect(x, H - 130, 5, 70);
        ctx.beginPath();
        ctx.moveTo(x, H - 120); ctx.lineTo(x + 60, H - 120);
        ctx.moveTo(x, H - 100); ctx.lineTo(x + 60, H - 100);
        ctx.moveTo(x, H - 80); ctx.lineTo(x + 60, H - 80);
        ctx.stroke();
      }
    }
  },
  island(ctx, r, t, i, H) {
    const fog = t.fog;
    if (i === 0) {
      // sea + distant islands
      const g = ctx.createLinearGradient(0, H - 200, 0, H);
      g.addColorStop(0, mix('#4a6fb0', fog, 0.5));
      g.addColorStop(1, '#244e86');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 200, LW, 200);
      ctx.fillStyle = 'rgba(255,220,170,0.35)';
      for (let k = 0; k < 60; k++) ctx.fillRect(r.range(0, LW), H - r.range(10, 195), r.range(20, 70), 2);
      for (let k = 0; k < 4; k++) {
        const x = r.range(0, LW), w = r.range(120, 260);
        wrap(x, w / 2, (xx) => {
          ctx.fillStyle = mix('#5a4a7a', fog, 0.5);
          ctx.beginPath();
          ctx.ellipse(xx, H - 200, w / 2, r.range(30, 70), 0, Math.PI, 0);
          ctx.fill();
        });
      }
    } else if (i === 1) {
      const f = profile(r, 5, 1.4);
      ridge(ctx, f, H - 120, 90, mix('#3d6a4a', fog, 0.3), H);
      wrap(LW * 0.3, 70, (xx) => carvedHead(ctx, xx, H - 150, 1.0, mix('#7a6a60', fog, 0.35), 'rgba(120,255,220,0.8)'));
      for (let k = 0; k < 10; k++) {
        const x = r.range(0, LW);
        wrap(x, 60, (xx) => palm(ctx, xx, H - 60 - r.range(0, 60), r.range(0.7, 1), mix('#2f6a3a', fog, 0.3), mix('#5a4030', fog, 0.3), r));
      }
    } else {
      for (let k = 0; k < 9; k++) {
        const x = r.range(0, LW);
        wrap(x, 80, (xx) => palm(ctx, xx, H, r.range(1.1, 1.5), '#1f4a2a', '#3a2a1e', r));
      }
    }
  },
};

const LAYER_SPECS = [
  { par: 0.1, top: 120, h: 600 },
  { par: 0.28, top: 160, h: 560 },
  { par: 0.55, top: 300, h: 420 },
];

export class Background {
  constructor(theme, seed) {
    this.theme = theme;
    this.seed = seed;
    this.layers = [];
    this.scale = 0;
    const r = rng(seed * 7 + 3);
    this.clouds = [];
    for (let k = 0; k < 7; k++) {
      this.clouds.push({ x: r.range(0, LW * 1.5), y: r.range(40, 260), s: r.range(0.5, 1.2), v: r.range(6, 18), a: r.range(0.35, 0.75) });
    }
    this.stars = [];
    for (let k = 0; k < 90; k++) this.stars.push({ x: r.range(0, 1), y: r.range(0, VIEW_H * 0.6), s: r.range(0.6, 2), p: r.range(0, TAU) });
    this.skyGrad = null;
  }

  // (Re)paint layers at the current device scale; called on resize.
  build(scale) {
    const s = Math.max(0.5, Math.min(1.5, scale * 0.8));
    if (Math.abs(s - this.scale) < 0.01 && this.layers.length) return;
    this.scale = s;
    this.layers = [];
    const recipe = RECIPES[this.theme.id];
    LAYER_SPECS.forEach((spec, i) => {
      const c = makeCanvas(LW * s, spec.h * s);
      const ctx = c.getContext('2d');
      ctx.scale(s, s);
      const r = rng(this.seed * 131 + i * 977 + 17);
      recipe(ctx, r, this.theme, i, spec.h);
      this.layers.push({ canvas: c, ...spec });
    });
  }

  drawSky(ctx, time, camY, levelH) {
    const t = this.theme;
    if (!this.skyGrad) {
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      t.sky.forEach((c, i) => g.addColorStop(i / (t.sky.length - 1), c));
      this.skyGrad = g;
    }
    ctx.fillStyle = this.skyGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const vOff = this.vOffset(camY, levelH, 0.12);
    if (t.stars || t.aurora || t.id === 'frozen') {
      for (const st of this.stars) {
        const a = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.3 + st.p));
        ctx.fillStyle = `rgba(255,255,255,${(a * 0.8).toFixed(2)})`;
        ctx.fillRect(st.x * VIEW_W, st.y + vOff, st.s, st.s);
      }
    }
    if (t.aurora) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = b === 1 ? 'rgba(120,255,200,0.07)' : 'rgba(90,180,255,0.06)';
        ctx.beginPath();
        ctx.moveTo(0, 60 + vOff);
        for (let x = 0; x <= VIEW_W; x += 40) {
          ctx.lineTo(x, 80 + b * 30 + vOff + Math.sin(x * 0.006 + time * 0.4 + b) * 40);
        }
        for (let x = VIEW_W; x >= 0; x -= 40) {
          ctx.lineTo(x, 200 + b * 30 + vOff + Math.sin(x * 0.005 + time * 0.3 + b * 2) * 50);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    if (t.sun) {
      const sx = t.sun.x * VIEW_W, sy = t.sun.y * VIEW_H + vOff;
      drawGlow(ctx, sx, sy, t.sun.r * 4.2, t.sun.glow, 0.9);
      ctx.fillStyle = t.sun.color;
      ctx.beginPath();
      ctx.arc(sx, sy, t.sun.r, 0, TAU);
      ctx.fill();
      if (t.sun.moon) {
        ctx.fillStyle = 'rgba(150,160,200,0.35)';
        ctx.beginPath(); ctx.arc(sx - 10, sy - 6, 8, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(sx + 12, sy + 10, 5, 0, TAU); ctx.fill();
      }
    }
    if (t.id !== 'caves') {
      const cc = t.id === 'outpost' ? 'rgba(60,70,110,0.5)' : t.id === 'factory' ? 'rgba(80,60,70,0.55)' : mix(t.sky[2], '#ffffff', 0.45);
      for (const c of this.clouds) {
        const x = ((c.x + time * c.v) % (VIEW_W + 400)) - 200;
        ctx.globalAlpha = c.a;
        cloudPuffs(ctx, x, c.y + vOff, c.s, cc.startsWith('#') ? cc : cc);
      }
      ctx.globalAlpha = 1;
    }
  }

  vOffset(camY, levelH, par) {
    const bottomCam = Math.max(0, levelH - VIEW_H);
    return (bottomCam - camY) * par;
  }

  drawLayers(ctx, camX, camY, levelH, time) {
    for (const L of this.layers) {
      const off = -((((camX * L.par) % LW) + LW) % LW); // also right for a camera left of 0
      const y = L.top + this.vOffset(camY, levelH, L.par * 0.5);
      for (let x = off; x < VIEW_W; x += LW) ctx.drawImage(L.canvas, x, y, LW, L.h);
      if (y > 0 && L === this.layers[this.layers.length - 1]) {
        // fill below the nearest layer for tall levels
        ctx.fillStyle = '#000';
      }
    }
    if (this.theme.searchlights) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 2; k++) {
        const bx = 300 + k * 600 - ((camX * 0.28) % 1200), ang = -Math.PI / 2 + Math.sin(time * 0.5 + k * 2) * 0.5;
        const g = ctx.createLinearGradient(bx, VIEW_H, bx + Math.cos(ang) * 700, VIEW_H + Math.sin(ang) * 700);
        g.addColorStop(0, 'rgba(255,250,200,0.22)');
        g.addColorStop(1, 'rgba(255,250,200,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(bx, VIEW_H - 100);
        ctx.lineTo(bx + Math.cos(ang - 0.08) * 900, VIEW_H - 100 + Math.sin(ang - 0.08) * 900);
        ctx.lineTo(bx + Math.cos(ang + 0.08) * 900, VIEW_H - 100 + Math.sin(ang + 0.08) * 900);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
