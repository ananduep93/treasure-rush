// Cached tile sprites per theme: stone/earth blocks with a 2.5D top surface, platforms, crates, spikes.
import { makeCanvas, roundRect } from '../core/canvas.js';
import { rng, shade, mix, rgba, TAU } from '../core/math.js';
import { TILE } from '../config.js';

export const T = {
  EMPTY: 0,
  SOLID: 1,
  ONEWAY: 2,
  SPIKES: 3,
  FAKE: 4, // looks solid, is passable (secret walls)
  LIQUID: 5,
  CRATE: 6,
};

const PAD = 10; // sprite padding around a tile for lips/overhangs

export class TileArt {
  constructor(theme) {
    this.theme = theme;
    this.scale = 0;
    this.cache = new Map();
  }

  setScale(scale) {
    const s = Math.max(0.5, Math.min(2, scale));
    if (Math.abs(s - this.scale) < 0.01) return;
    this.scale = s;
    this.cache.clear();
  }

  _make(key, painter) {
    let c = this.cache.get(key);
    if (c) return c;
    const size = TILE + PAD * 2;
    c = makeCanvas(size * this.scale, size * this.scale);
    const ctx = c.getContext('2d');
    ctx.scale(this.scale, this.scale);
    ctx.translate(PAD, PAD);
    painter(ctx);
    this.cache.set(key, c);
    return c;
  }

  draw(ctx, kind, mask, variant, x, y) {
    const key = kind + ':' + mask + ':' + variant;
    let sprite = this.cache.get(key);
    if (!sprite) {
      sprite = this._make(key, (c) => {
        if (kind === T.SOLID || kind === T.FAKE) this.paintSolid(c, mask, variant);
        else if (kind === T.ONEWAY) this.paintPlatform(c, mask, variant);
        else if (kind === T.CRATE) this.paintCrate(c, variant);
        else if (kind === T.SPIKES) this.paintSpikes(c, variant);
      });
    }
    const size = TILE + PAD * 2;
    ctx.drawImage(sprite, x - PAD, y - PAD, size, size);
  }

  // mask bits: 1 = top open, 2 = right open, 4 = bottom open, 8 = left open
  paintSolid(ctx, mask, variant) {
    const th = this.theme.tile;
    const r = rng(variant * 97 + mask * 13 + 5);
    const S = TILE;
    const topOpen = mask & 1, rightOpen = mask & 2, botOpen = mask & 4, leftOpen = mask & 8;
    // face with vertical shading
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, th.face);
    g.addColorStop(1, shade(th.face, -0.18));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // bricks / strata
    ctx.fillStyle = th.mortar;
    const rows = 2, bh = S / rows;
    for (let row = 0; row < rows; row++) {
      ctx.fillRect(0, row * bh, S, 2);
      const off = (row + variant) % 2 ? S / 2 : 0;
      for (let x = off; x < S + 1; x += S / 2 + (row === 1 && variant === 3 ? 8 : 0)) ctx.fillRect(x % S, row * bh, 2, bh);
    }
    // brick bevel highlights
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    for (let row = 0; row < rows; row++) ctx.fillRect(0, row * bh + 2, S, 2);
    // speckles and cracks
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(r.range(2, S - 6), r.range(2, S - 6), r.range(2, 5), r.range(2, 4));
    }
    if (r() < 0.25) {
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const cx = r.range(8, S - 8);
      ctx.moveTo(cx, r.range(4, 14));
      ctx.lineTo(cx + r.range(-6, 6), r.range(18, 26));
      ctx.lineTo(cx + r.range(-8, 8), r.range(30, 40));
      ctx.stroke();
    }
    // side shading (3D sides)
    if (leftOpen) {
      const sg = ctx.createLinearGradient(0, 0, 10, 0);
      sg.addColorStop(0, rgba(th.faceDark, 0.85));
      sg.addColorStop(1, rgba(th.faceDark, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, 10, S);
    }
    if (rightOpen) {
      const sg = ctx.createLinearGradient(S, 0, S - 12, 0);
      sg.addColorStop(0, rgba(th.faceDark, 0.9));
      sg.addColorStop(1, rgba(th.faceDark, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(S - 12, 0, 12, S);
    }
    if (botOpen) {
      ctx.fillStyle = rgba(th.faceDark, 0.7);
      ctx.fillRect(0, S - 6, S, 6);
      // ragged underside
      ctx.fillStyle = th.faceDark;
      for (let x = 0; x < S; x += 8) ctx.fillRect(x, S - 2, 6, 2 + (r() * 5) | 0);
    }
    if (!topOpen) {
      // deep tiles are darker for depth
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(0, 0, S, S);
      return;
    }
    this.paintLip(ctx, th, r, leftOpen, rightOpen, variant);
  }

  paintLip(ctx, th, r, leftOpen, rightOpen, variant) {
    const S = TILE;
    const ext0 = leftOpen ? -4 : 0, ext1 = rightOpen ? S + 4 : S;
    // 2.5D top surface strip
    const topH = 12;
    const tg = ctx.createLinearGradient(0, -6, 0, topH);
    tg.addColorStop(0, shade(th.top, 0.12));
    tg.addColorStop(1, th.topDark);
    ctx.fillStyle = tg;
    switch (th.lip) {
      case 'grass':
      case 'moss': {
        ctx.beginPath();
        ctx.moveTo(ext0, topH);
        ctx.lineTo(ext0, -2);
        ctx.quadraticCurveTo(S / 2, -8, ext1, -2);
        ctx.lineTo(ext1, topH);
        // drooping fringe
        for (let x = ext1; x > ext0; x -= 6) ctx.lineTo(x - 3, topH + 4 + r() * 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = shade(th.top, 0.25);
        for (let i = 0; i < 7; i++) {
          const x = r.range(ext0 + 2, ext1 - 2);
          ctx.beginPath();
          ctx.moveTo(x - 3, -2);
          ctx.lineTo(x, -8 - r() * 6);
          ctx.lineTo(x + 3, -2);
          ctx.fill();
        }
        // hanging vines
        if (r() < 0.45) {
          ctx.strokeStyle = th.moss;
          ctx.lineWidth = 2.5;
          const vx = r.range(6, S - 6), len = r.range(16, 40);
          ctx.beginPath();
          ctx.moveTo(vx, topH);
          ctx.quadraticCurveTo(vx + 5, topH + len / 2, vx - 2, topH + len);
          ctx.stroke();
          ctx.fillStyle = shade(th.moss, 0.15);
          for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(vx + (k % 2 ? 3 : -3), topH + (len * (k + 1)) / 4, 3.5, 2, 0.5, 0, TAU); ctx.fill(); }
        }
        if (th.lip === 'grass' && r() < 0.3) {
          // flower
          ctx.fillStyle = r() < 0.5 ? '#ffd34d' : '#ff7aa8';
          const fx = r.range(6, S - 6);
          ctx.beginPath(); ctx.arc(fx, -6, 3, 0, TAU); ctx.fill();
        }
        break;
      }
      case 'sand': {
        ctx.beginPath();
        ctx.moveTo(ext0, topH);
        ctx.lineTo(ext0, -1);
        ctx.quadraticCurveTo(S * 0.3, -6, S * 0.6, -2);
        ctx.quadraticCurveTo(S * 0.85, 1, ext1, -2);
        ctx.lineTo(ext1, topH);
        ctx.quadraticCurveTo(S / 2, topH + 6, ext0, topH);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.moveTo(r.range(2, 20), 3 + k * 4); ctx.lineTo(r.range(26, 44), 3 + k * 4); ctx.stroke(); }
        break;
      }
      case 'snow': {
        ctx.fillStyle = th.top;
        ctx.beginPath();
        ctx.moveTo(ext0, topH);
        ctx.lineTo(ext0, 0);
        ctx.quadraticCurveTo(ext0, -8, 10, -8);
        ctx.lineTo(S - 10, -8);
        ctx.quadraticCurveTo(ext1, -8, ext1, 0);
        ctx.lineTo(ext1, topH);
        for (let x = ext1; x > ext0; x -= 8) ctx.quadraticCurveTo(x - 4, topH + 7, x - 8, topH);
        ctx.fill();
        ctx.fillStyle = th.topDark;
        ctx.fillRect(ext0, topH - 3, ext1 - ext0, 3);
        // icicles
        ctx.fillStyle = 'rgba(200,235,255,0.9)';
        for (let k = 0; k < 2; k++) {
          if (r() < 0.6) {
            const ix = r.range(4, S - 4), il = r.range(8, 18);
            ctx.beginPath(); ctx.moveTo(ix - 3, topH); ctx.lineTo(ix, topH + il); ctx.lineTo(ix + 3, topH); ctx.fill();
          }
        }
        break;
      }
      case 'metal': {
        ctx.fillStyle = th.top;
        ctx.fillRect(ext0, -6, ext1 - ext0, topH + 6);
        ctx.fillStyle = shade(th.top, 0.25);
        ctx.fillRect(ext0, -6, ext1 - ext0, 3);
        ctx.fillStyle = th.topDark;
        ctx.fillRect(ext0, topH - 2, ext1 - ext0, 3);
        ctx.fillStyle = shade(th.top, -0.35);
        for (let x = 6; x < S; x += 18) { ctx.beginPath(); ctx.arc(x, 2, 2, 0, TAU); ctx.fill(); }
        if (variant === 2) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, topH + 1, S, 7);
          ctx.clip();
          ctx.fillStyle = '#f0b020';
          ctx.fillRect(0, topH + 1, S, 7);
          ctx.fillStyle = '#222';
          for (let x = -8; x < S; x += 14) { ctx.beginPath(); ctx.moveTo(x, topH + 8); ctx.lineTo(x + 7, topH + 1); ctx.lineTo(x + 13, topH + 1); ctx.lineTo(x + 6, topH + 8); ctx.fill(); }
          ctx.restore();
        }
        if (th.moss && r() < 0.4) {
          ctx.fillStyle = rgba(th.moss, 0.6);
          ctx.fillRect(r.range(0, 30), topH, r.range(6, 14), r.range(6, 20));
        }
        break;
      }
      case 'rock':
      default: {
        ctx.beginPath();
        ctx.moveTo(ext0, topH);
        ctx.lineTo(ext0, -1);
        for (let x = ext0; x <= ext1; x += 8) ctx.lineTo(x, -4 + r() * 5);
        ctx.lineTo(ext1, topH);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(ext0, -1, ext1 - ext0, 2);
        if (th.moss && r() < 0.5) {
          ctx.fillStyle = th.moss;
          for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(r.range(2, S - 2), r.range(-3, 3), r.range(2, 4), 0, TAU); ctx.fill(); }
        }
        break;
      }
    }
  }

  paintPlatform(ctx, mask, variant) {
    const p = this.theme.plat;
    const S = TILE;
    const leftEnd = mask & 8, rightEnd = mask & 2;
    const h = 16;
    const r = rng(variant * 31 + 7);
    if (p.kind === 'wood') {
      ctx.fillStyle = shade(p.color, -0.35);
      if (leftEnd) ctx.fillRect(6, h, 6, 26);
      if (rightEnd) ctx.fillRect(S - 12, h, 6, 26);
      ctx.fillStyle = p.color;
      roundRect(ctx, leftEnd ? 1 : -1, 0, S + (leftEnd ? -1 : 1) + (rightEnd ? -1 : 1), h, leftEnd || rightEnd ? 4 : 0);
      ctx.fill();
      ctx.fillStyle = shade(p.color, 0.18);
      ctx.fillRect(0, 0, S, 3);
      ctx.fillStyle = shade(p.color, -0.3);
      ctx.fillRect(0, h - 3, S, 3);
      ctx.fillRect(r.range(10, 38), 4, 2, h - 7);
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath(); ctx.arc(8, h / 2, 1.6, 0, TAU); ctx.arc(S - 8, h / 2, 1.6, 0, TAU); ctx.fill();
    } else if (p.kind === 'metal') {
      ctx.fillStyle = shade(p.color, -0.3);
      ctx.fillRect(0, 0, S, h);
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, S, 5);
      ctx.strokeStyle = shade(p.color, -0.05);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < S; x += 12) { ctx.moveTo(x, 5); ctx.lineTo(x + 12, h); }
      ctx.stroke();
      ctx.fillStyle = shade(p.color, 0.3);
      ctx.fillRect(0, 0, S, 2);
    } else if (p.kind === 'ice') {
      ctx.fillStyle = rgba(p.color, 0.92);
      roundRect(ctx, leftEnd ? 2 : 0, 0, S - (leftEnd ? 2 : 0) - (rightEnd ? 2 : 0), h, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(4, 2, S - 8, 3);
      ctx.fillStyle = 'rgba(200,240,255,0.9)';
      for (let k = 0; k < 2; k++) { const ix = r.range(6, S - 6); ctx.beginPath(); ctx.moveTo(ix - 3, h); ctx.lineTo(ix, h + r.range(6, 14)); ctx.lineTo(ix + 3, h); ctx.fill(); }
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, S, h);
      ctx.fillStyle = shade(p.color, 0.2);
      ctx.fillRect(0, 0, S, 4);
      ctx.fillStyle = shade(p.color, -0.3);
      ctx.fillRect(0, h - 3, S, 3);
      ctx.fillRect(variant % 2 ? 0 : S / 2, 4, 2, h - 7);
      if (leftEnd) { ctx.fillStyle = shade(p.color, -0.2); ctx.fillRect(0, 0, 4, h); }
      if (rightEnd) { ctx.fillStyle = shade(p.color, -0.2); ctx.fillRect(S - 4, 0, 4, h); }
    }
  }

  paintCrate(ctx, variant) {
    const S = TILE;
    const metal = this.theme.id === 'factory' || this.theme.id === 'outpost';
    const base = metal ? (this.theme.id === 'outpost' ? '#5b6650' : '#6b7178') : '#a8743c';
    ctx.fillStyle = shade(base, -0.35);
    ctx.fillRect(1, 1, S - 2, S - 2);
    ctx.fillStyle = base;
    ctx.fillRect(4, 4, S - 8, S - 8);
    ctx.strokeStyle = shade(base, -0.3);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(6, 6); ctx.lineTo(S - 6, S - 6);
    if (variant % 2) { ctx.moveTo(S - 6, 6); ctx.lineTo(6, S - 6); }
    ctx.stroke();
    ctx.fillStyle = shade(base, 0.2);
    ctx.fillRect(4, 4, S - 8, 3);
    if (metal) {
      ctx.fillStyle = '#e8c34a';
      ctx.fillRect(S / 2 - 7, S / 2 - 3, 14, 6);
    } else {
      ctx.fillStyle = shade(base, -0.45);
      for (const [cx, cy] of [[7, 7], [S - 7, 7], [7, S - 7], [S - 7, S - 7]]) { ctx.beginPath(); ctx.arc(cx, cy, 2, 0, TAU); ctx.fill(); }
    }
  }

  paintSpikes(ctx) {
    const S = TILE;
    const n = 4, w = S / n;
    for (let i = 0; i < n; i++) {
      const x = i * w;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, '#e9eef5');
      g.addColorStop(0.5, '#a9b2c0');
      g.addColorStop(1, '#5c6472');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x + 1, S);
      ctx.lineTo(x + w / 2, S - 26);
      ctx.lineTo(x + w - 1, S);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b8343a';
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 2, S - 22);
      ctx.lineTo(x + w / 2, S - 26);
      ctx.lineTo(x + w / 2 + 2, S - 22);
      ctx.fill();
    }
    ctx.fillStyle = '#3a3f4a';
    ctx.fillRect(0, S - 5, S, 5);
  }
}

export { mix };
