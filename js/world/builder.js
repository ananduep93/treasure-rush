// Small level-building DSL. Coordinates are tile columns/rows.
// For things that stand on the ground, `row` is the row of the ground tile (feet at row * TILE).
// For floating things (coins, gems), `row` is the tile cell they float in.
import { TILE } from '../config.js';
import { T } from '../art/tiles.js';

export class Builder {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.grid = new Uint8Array(w * h);
    this.entities = [];
    this.secrets = [];
    this.startPos = { col: 2, row: h - 3 };
  }

  set(x, y, t) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.grid[y * this.w + x] = t;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return T.EMPTY;
    return this.grid[y * this.w + x];
  }
  fill(x0, y0, x1, y1, t) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, t);
    return this;
  }
  // solid ground from `top` to the bottom of the map
  ground(x0, x1, top) { return this.fill(x0, top, x1, this.h - 1, T.SOLID); }
  block(x0, y0, x1, y1) { return this.fill(x0, y0, x1, y1, T.SOLID); }
  clear(x0, y0, x1, y1) { return this.fill(x0, y0, x1, y1, T.EMPTY); }
  ceiling(x0, x1, bottom) { return this.fill(x0, 0, x1, bottom, T.SOLID); }
  plat(x0, x1, row) { return this.fill(x0, row, x1, row, T.ONEWAY); }
  spikes(x0, x1, row) { return this.fill(x0, row, x1, row, T.SPIKES); }
  crate(x, row) { this.set(x, row, T.CRATE); return this; }
  liquid(x0, x1, top, bottom = this.h - 1) { return this.fill(x0, top, x1, bottom, T.LIQUID); }
  // passable-looking-solid region that reveals a secret when entered
  secret(x0, y0, x1, y1) {
    this.fill(x0, y0, x1, y1, T.FAKE);
    this.secrets.push({ x0, y0, x1, y1 });
    return this;
  }

  // First standable row from the top for a column that has open space above it
  // (so ceilings and solid overhangs are skipped).
  top(col, from = 0) {
    const standable = (t) => t === T.SOLID || t === T.ONEWAY || t === T.CRATE;
    const blocks = (t) => t === T.SOLID || t === T.CRATE;
    for (let r = Math.max(1, from); r < this.h; r++) {
      if (standable(this.get(col, r)) && !blocks(this.get(col, r - 1))) return r;
    }
    return this.h;
  }

  start(col, row) { this.startPos = { col, row: row ?? this.top(col) }; return this; }

  ent(kind, col, row, props = {}) {
    this.entities.push({ kind, col, row, ...props });
    return this;
  }
  enemy(type, col, row, opts = {}) { return this.ent('enemy', col, row ?? this.top(col), { type, opts }); }
  coin(col, row) { return this.ent('coin', col, row); }
  coins(c0, c1, row, step = 1) { for (let c = c0; c <= c1; c += step) this.coin(c, row); return this; }
  // coin arc over a jump, peaking `height` tiles above `row`
  arc(c0, c1, row, height = 2) {
    const n = c1 - c0;
    for (let i = 0; i <= n; i++) {
      const k = n ? i / n : 0.5;
      this.ent('coin', c0 + i, row - height * 4 * k * (1 - k));
    }
    return this;
  }
  gem(col, row) { return this.ent('gem', col, row); }
  heart(col, row) { return this.ent('heart', col, row); }
  relic(col, row, name) { return this.ent('relic', col, row, { name }); }
  checkpoint(col, row) { return this.ent('checkpoint', col, row ?? this.top(col)); }
  sign(col, text, row, touchText) { return this.ent('sign', col, row ?? this.top(col), { text, touchText }); }
  torch(col, row) { return this.ent('torch', col, row ?? this.top(col)); }
  chest(col, row) { return this.ent('chest', col, row ?? this.top(col)); }
  mine(col, row) { return this.ent('mine', col, row ?? this.top(col)); }
  barrel(col, row) { return this.ent('barrel', col, row ?? this.top(col)); }
  spring(col, row) { return this.ent('spring', col, row ?? this.top(col)); }
  // flame jet on the floor (shoots up) or ceiling (dir 1, shoots down)
  flame(col, row, dir = -1, offset = 0) { return this.ent('flame', col, row ?? this.top(col), { dir, offset }); }
  // saw blade moving between two tile-centre points
  saw(c0, r0, c1 = c0, r1 = r0, speed = 0.5, r = 26) { return this.ent('saw', c0, r0, { c1, r1, speed, r }); }
  // icicle / stalactite hanging under the ceiling tile at `row - 1`
  icicle(col, row) { return this.ent('icicle', col, row); }
  mover(col, row, wTiles, dx, dy, speed = 0.35) { return this.ent('mover', col, row, { wTiles, dx, dy, speed }); }
  crumble(col, row, wTiles) { return this.ent('crumble', col, row, { wTiles }); }

  static px(col) { return col * TILE + TILE / 2; }
}
