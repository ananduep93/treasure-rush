import { TILE, VIEW_W, VIEW_H } from '../config.js';
import { T } from '../art/tiles.js';
import { TAU, rgba } from '../core/math.js';
import { drawGlow } from '../core/canvas.js';

export class TileMap {
  constructor(w, h, grid) {
    this.w = w;
    this.h = h;
    this.grid = grid; // Uint8Array w*h
    this.pxW = w * TILE;
    this.pxH = h * TILE;
    this.masks = new Uint8Array(w * h);
    this.variants = new Uint8Array(w * h);
    this.fakeAlpha = new Float32Array(w * h).fill(1);
    this.fakeGroup = new Int16Array(w * h).fill(-1);
    this.computeMasks();
  }

  get(x, y) {
    if (x < 0 || x >= this.w) return T.SOLID; // side walls
    if (y < 0) return T.EMPTY;
    if (y >= this.h) return T.EMPTY;
    return this.grid[y * this.w + x];
  }

  isSolid(x, y) {
    const t = this.get(x, y);
    return t === T.SOLID || t === T.CRATE;
  }

  // Blocks bullets / line of sight (fake walls block sight but not movement).
  blocksShot(x, y) {
    const t = this.get(x, y);
    return t === T.SOLID || t === T.CRATE || t === T.FAKE;
  }

  computeMasks() {
    const looksSolid = (x, y) => {
      if (x < 0 || x >= this.w || y >= this.h) return true;
      if (y < 0) return false;
      const t = this.grid[y * this.w + x];
      return t === T.SOLID || t === T.FAKE;
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        const t = this.grid[i];
        let m = 0;
        if (t === T.SOLID || t === T.FAKE) {
          if (!looksSolid(x, y - 1)) m |= 1;
          if (!looksSolid(x + 1, y)) m |= 2;
          if (!looksSolid(x, y + 1)) m |= 4;
          if (!looksSolid(x - 1, y)) m |= 8;
        } else if (t === T.ONEWAY) {
          if (this.get(x + 1, y) !== T.ONEWAY) m |= 2;
          if (this.get(x - 1, y) !== T.ONEWAY) m |= 8;
        }
        this.masks[i] = m;
        this.variants[i] = (x * 7 + y * 13 + ((x * y) % 5)) % 4;
      }
    }
  }

  // ---- collision against tiles. Bodies: {x,y,w,h,vx,vy}. ----
  // Returns corrected x or null.
  sweepX(b, dx) {
    const top = Math.floor(b.y / TILE);
    const bot = Math.floor((b.y + b.h - 0.01) / TILE);
    if (dx > 0) {
      const col = Math.floor((b.x + b.w) / TILE);
      for (let r = top; r <= bot; r++) if (this.isSolid(col, r)) return col * TILE - b.w - 0.001;
    } else if (dx < 0) {
      const col = Math.floor(b.x / TILE);
      for (let r = top; r <= bot; r++) if (this.isSolid(col, r)) return (col + 1) * TILE + 0.001;
    }
    return null;
  }

  // Returns {y, ground} or null.
  sweepY(b, dy, prevBottom, dropThrough) {
    const left = Math.floor((b.x + 1) / TILE);
    const right = Math.floor((b.x + b.w - 1) / TILE);
    if (dy > 0) {
      const row = Math.floor((b.y + b.h) / TILE);
      for (let c = left; c <= right; c++) {
        const t = this.get(c, row);
        if (t === T.SOLID || t === T.CRATE) return { y: row * TILE - b.h, ground: true };
        if (t === T.ONEWAY && !dropThrough && prevBottom <= row * TILE + 0.5) return { y: row * TILE - b.h, ground: true };
      }
    } else if (dy < 0) {
      const row = Math.floor(b.y / TILE);
      for (let c = left; c <= right; c++) if (this.isSolid(c, row)) return { y: (row + 1) * TILE + 0.001, ground: false };
    }
    return null;
  }

  // Tile type at world point
  at(px, py) {
    return this.get(Math.floor(px / TILE), Math.floor(py / TILE));
  }

  // first standable surface at/under world y for a column, used for shadows & spawning
  surfaceBelow(px, py, maxRows = 12) {
    const c = Math.floor(px / TILE);
    let r = Math.max(0, Math.floor(py / TILE));
    for (let i = 0; i < maxRows && r < this.h; i++, r++) {
      const t = this.get(c, r);
      if (t === T.SOLID || t === T.CRATE || t === T.ONEWAY) return r * TILE;
    }
    return null;
  }

  lineOfSight(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 16);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.blocksShot(Math.floor((x0 + dx * t) / TILE), Math.floor((y0 + dy * t) / TILE))) return false;
    }
    return true;
  }

  draw(ctx, art, camX, camY, time, liquid) {
    const rc0 = Math.floor(camX / TILE) - 1, rc1 = Math.floor((camX + VIEW_W) / TILE) + 1;
    const c0 = Math.max(0, rc0), c1 = Math.min(this.w - 1, rc1);
    const r0 = Math.max(0, Math.floor(camY / TILE) - 1), r1 = Math.min(this.h - 1, Math.floor((camY + VIEW_H) / TILE) + 1);
    // The side walls beyond the map's edges (shown when the phone camera looks past an edge so
    // the hero stays clear of the corner buttons).
    if (rc0 < 0 || rc1 >= this.w) {
      for (let r = r0; r <= r1; r++) {
        for (let c = rc0; c <= rc1; c++) {
          if (c >= 0 && c < this.w) continue;
          let m = 0;
          if (r === 0) m |= 1;
          if (c === -1 && !this.isSolid(0, r)) m |= 2;
          if (c === this.w && !this.isSolid(this.w - 1, r)) m |= 8;
          const v = (((c * 7 + r * 13) % 4) + 4) % 4;
          art.draw(ctx, T.SOLID, m, v, c * TILE - camX, r * TILE - camY);
        }
      }
    }
    // liquids behind
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.w + c;
        if (this.grid[i] !== T.LIQUID) continue;
        const x = c * TILE - camX, y = r * TILE - camY;
        const surface = this.get(c, r - 1) !== T.LIQUID;
        ctx.fillStyle = rgba(liquid.color, liquid.kind === 'quicksand' ? 1 : 0.88);
        if (surface) {
          const w0 = Math.sin(time * 2.4 + c * 0.9) * 3 + 8;
          ctx.fillRect(x, y + w0, TILE, TILE - w0);
          ctx.fillStyle = liquid.top;
          ctx.fillRect(x, y + w0 - 2, TILE, 4);
          if (liquid.glow && (c + r) % 2 === 0) drawGlow(ctx, x + TILE / 2, y + w0, 40, liquid.kind === 'lava' ? 'rgba(255,120,30,0.6)' : liquid.kind === 'toxic' ? 'rgba(140,255,60,0.5)' : 'rgba(80,200,255,0.4)', 0.8);
          if (liquid.kind === 'lava' || liquid.kind === 'toxic') {
            const bp = (time * 0.7 + c * 0.37) % 1;
            ctx.fillStyle = liquid.top;
            ctx.beginPath();
            ctx.arc(x + ((c * 17) % 40) + 4, y + w0 + 14 - bp * 16, 3 * (1 - bp) + 1, 0, TAU);
            ctx.fill();
          }
        } else {
          ctx.fillRect(x, y, TILE, TILE);
        }
      }
    }
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.w + c;
        const t = this.grid[i];
        if (t === T.EMPTY || t === T.LIQUID) continue;
        const x = c * TILE - camX, y = r * TILE - camY;
        if (t === T.FAKE) {
          const a = this.fakeAlpha[i];
          if (a <= 0.02) continue;
          ctx.globalAlpha = a;
          art.draw(ctx, t, this.masks[i], this.variants[i], x, y);
          ctx.globalAlpha = 1;
        } else {
          art.draw(ctx, t, this.masks[i], this.variants[i], x, y);
        }
      }
    }
  }
}
