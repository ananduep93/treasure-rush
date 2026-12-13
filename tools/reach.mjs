// Reachability check: from the start, explores every place the hero can stand using the
// real player physics and a set of jump/walk inputs. Reports whether the chest, relic,
// checkpoints and secret areas can be reached without taking damage.
// Run: node tools/reach.mjs [levelNumber]
import './shim.mjs';
import { Level } from '../js/world/level.js';
import { Player } from '../js/entities/player.js';
import { Spring, Chest, Checkpoint, Pickup } from '../js/entities/objects.js';
import { LEVEL_COUNT, TILE } from '../js/config.js';

const DT = 1 / 120;
const only = process.argv[2] ? [parseInt(process.argv[2], 10) - 1] : [...Array(LEVEL_COUNT).keys()];

class Prog {
  constructor(dir, runup, hold, airDir, airAfter, jump = true) { Object.assign(this, { dir, runup, hold, airDir, airAfter, jump }); }
}
const PROGS = [];
for (const dir of [-1, 1]) {
  for (const runup of [0, 0.12, 0.3]) for (const hold of [0.04, 0.12, 0.22, 9]) PROGS.push(new Prog(dir, runup, hold, dir, 99));
  PROGS.push(new Prog(dir, 0, 9, 0, 0.18)); // jump then stop moving
  PROGS.push(new Prog(dir, 0, 9, -dir, 0.3)); // jump then reverse in the air
  PROGS.push(new Prog(0, 0, 9, dir, 0.25)); // straight up, then drift
  PROGS.push(new Prog(dir, 0, 0, dir, 99, false)); // walk off a ledge
  PROGS.push(new Prog(dir, 0.3, 0, dir, 99, false));
}
PROGS.push(new Prog(0, 0, 9, 0, 99));

function run(index) {
  const level = new Level(index, {}, { hud() {}, toast() {}, complete() {}, gameover() {} }, 'low');
  const map = level.map;
  const springs = level.objects.filter((o) => o instanceof Spring);
  const chest = level.objects.find((o) => o instanceof Chest);
  const relic = level.objects.find((o) => o instanceof Pickup && o.kind === 'relic');
  const cps = level.objects.filter((o) => o instanceof Checkpoint);
  // static stand-ins for moving/crumbling platforms: start and end positions
  const plats = [];
  for (const p of level.platforms) {
    if (p.ex !== undefined) {
      // a mover: stand-ins along its path (the player can wait for it)
      for (let k = 0; k <= 4; k++) plats.push({ x: p.x0 + p.ex * k / 4, y: p.y0 + p.ey * k / 4, w: p.w, solid: true });
    } else plats.push({ x: p.x, y: p.y, w: p.w, solid: true });
  }
  const fake = {
    map, platforms: plats, theme: level.theme, camX: 0, camY: 0, enemies: [], bolts: [], objects: [],
    particles: { burst() {}, add() {}, text() {}, ring() {} },
    stats: { damage: 0, shots: 0 }, events: { hud() {} },
    shake() {}, flash() {}, spawnBolt() {}, findAimTarget() { return null; },
    playerFell() { fake.bad = true; }, onPlayerDeath() { fake.bad = true; },
  };
  const visitedCells = new Set();
  const stand = new Map();
  const queue = [];
  const key = (c, r) => c + ',' + r;
  const edges = new Map(); // node -> set of nodes it can reach directly
  const nodeHits = new Map(); // node -> cells touched by its moves
  const push = (fx, fy, from) => {
    const c = Math.floor(fx / TILE), r = Math.round(fy / TILE);
    const k = key(c, r);
    if (from) { if (!edges.has(from)) edges.set(from, new Set()); edges.get(from).add(k); }
    if (stand.has(k)) return;
    stand.set(k, { fx, fy });
    queue.push(k);
  };
  push(level.player.feetX, level.player.feetY);
  const inp = { left: false, right: false, down: false, jumpHeld: false, shootHeld: false, aimMode: 'facing', isTouch: false, mouse: { x: 0, y: 0 }, stick: { active: false, x: 0, y: 0 }, edge: false, consumeJump() { const e = this.edge; this.edge = false; return e; } };
  let sims = 0;
  while (queue.length) {
    const k = queue.shift();
    const { fx, fy } = stand.get(k);
    for (const prog of PROGS) {
      const p = new Player(fx, fy, {});
      p.onGround = true;
      p.hurt = () => { fake.bad = true; return true; };
      fake.bad = false;
      const path = [];
      let t = 0, jumped = false, left = false;
      for (let s = 0; s < 120 * 3; s++) {
        let d = prog.dir;
        if (t >= prog.runup && (jumped || !prog.jump)) d = t - prog.runup > prog.airAfter ? prog.airDir : prog.dir;
        if (prog.dir === 0 && jumped) d = t > prog.airAfter ? prog.airDir : 0;
        inp.left = d < 0; inp.right = d > 0;
        if (prog.jump && !jumped && t >= prog.runup) { inp.edge = true; jumped = true; inp.jumpHeld = true; }
        if (jumped && t - prog.runup > prog.hold) inp.jumpHeld = false;
        for (const sp of springs) if (p.vy >= 0 && Math.abs(p.feetX - sp.x) < 36 && p.feetY > sp.y - 18 && p.feetY < sp.y + 6) { p.vy = -1280; p.onGround = false; }
        p.update(DT, inp, fake);
        sims++;
        t += DT;
        if (fake.bad) break;
        if (s % 4 === 0) path.push([p.cx, p.cy]);
        if (!p.onGround) left = true;
        if (left && p.onGround && p.vy === 0) break;
        if (!prog.jump && !left && t > prog.runup + 0.6) break;
      }
      inp.jumpHeld = false;
      if (fake.bad) continue;
      if (!nodeHits.has(k)) nodeHits.set(k, new Set());
      for (const [x, y] of path) { const ck = key(Math.floor(x / TILE), Math.floor(y / TILE)); visitedCells.add(ck); nodeHits.get(k).add(ck); }
      if (p.onGround) push(p.feetX, p.feetY, k);
    }
  }
  const near = (x, y, r = 1) => {
    const c = Math.floor(x / TILE), rr = Math.floor(y / TILE);
    for (let dc = -r; dc <= r; dc++) for (let dr = -r; dr <= r; dr++) if (visitedCells.has(key(c + dc, rr + dr))) return true;
    return false;
  };
  let maxC = 0;
  for (const k of stand.keys()) maxC = Math.max(maxC, +k.split(',')[0]);
  const secretOk = [];
  const groups = new Map();
  for (let i = 0; i < map.fakeGroup.length; i++) {
    const g = map.fakeGroup[i];
    if (g < 0) continue;
    if (!groups.has(g)) groups.set(g, false);
    const c = i % map.w, r = Math.floor(i / map.w);
    if (visitedCells.has(key(c, r))) groups.set(g, true);
  }
  for (const v of groups.values()) secretOk.push(v);
  // spots from which the chest can no longer be reached = soft-lock traps
  const chestCells = new Set();
  if (chest) { const c = Math.floor(chest.x / TILE), r = Math.floor((chest.y - 30) / TILE); for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) chestCells.add(key(c + dc, r + dr)); }
  const good = new Set();
  for (const [n, hits] of nodeHits) for (const h of hits) if (chestCells.has(h)) { good.add(n); break; }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [n, outs] of edges) {
      if (good.has(n)) continue;
      for (const o of outs) if (good.has(o)) { good.add(n); changed = true; break; }
    }
  }
  const traps = [...stand.keys()].filter((n) => !good.has(n));
  return {
    traps,
    name: level.theme.name,
    chest: chest ? near(chest.x, chest.y - 30) : false,
    relic: relic ? near(relic.x, relic.y) : false,
    checkpoints: cps.map((c) => near(c.x, c.y - 30)),
    secrets: secretOk,
    farthest: Math.round(((maxC + 1) / map.w) * 100),
    nodes: stand.size,
    sims,
    stand,
  };
}

let bad = false;
for (const i of only) {
  const r = run(i);
  const ok = r.chest && r.relic && r.checkpoints.every(Boolean) && r.secrets.every(Boolean) && !r.traps.length;
  if (!ok) bad = true;
  console.log(`Level ${i + 1} ${r.name.padEnd(18)} chest ${r.chest ? 'yes' : 'NO '}  relic ${r.relic ? 'yes' : 'NO '}  checkpoints ${r.checkpoints.map((c) => (c ? 'y' : 'N')).join('')}  secrets ${r.secrets.map((c) => (c ? 'y' : 'N')).join('')}  farthest col ${r.farthest}%  (${r.nodes} spots)${r.traps.length ? '  TRAPS at ' + r.traps.join(' ') : '  no traps'}`);
  if (process.env.DUMP) {
    const cols = [...r.stand.keys()].map((k) => k.split(',').map(Number));
    cols.sort((a, b) => a[0] - b[0]);
    console.log(cols.map((c) => c.join(':')).join(' '));
  }
}
process.exit(bad ? 1 : 0);
