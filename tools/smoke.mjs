// Smoke test: builds and plays every level headlessly with a simple bot.
// Run: node tools/smoke.mjs   (exit code 1 on any exception or drawing problem)
import { problems, makeCanvasEl } from './shim.mjs';
import { Level } from '../js/world/level.js';
import { LEVEL_COUNT, TILE, setViewWidth, VIEW_MIN_W, VIEW_MAX_W, VIEW_BAR_MAX_W } from '../js/config.js';

const DT = 1 / 120;
const ctx = makeCanvasEl().getContext('2d');
let failed = false;

class BotInput {
  constructor() { this.l = false; this.r = false; this.j = false; this.jumpEdge = false; this.shoot = true; }
  get left() { return this.l; } get right() { return this.r; } get down() { return false; }
  get jumpHeld() { return this.j; } get shootHeld() { return this.shoot; }
  consumeJump() { const e = this.jumpEdge; this.jumpEdge = false; return e; }
  aimMode = 'facing'; isTouch = false; mouse = { x: 0, y: 0, down: false }; stick = { x: 0, y: 0, active: false };
}

for (let i = 0; i < LEVEL_COUNT; i++) {
  const ev = { completes: 0, overs: 0, toasts: [] };
  const events = { hud() {}, toast: (m) => ev.toasts.push(m), complete: (r) => { ev.completes++; ev.result = r; }, gameover: () => { ev.overs++; } };
  let level;
  try {
    // Cycle through narrow (4:3), standard (16:9), wide (~20:9) and phone-with-control-bar views.
    setViewWidth([VIEW_MIN_W, 1280, VIEW_MAX_W, VIEW_BAR_MAX_W][i % 4]);
    level = new Level(i, { hearts: 3, power: 3, rate: 3 }, events, i % 2 ? 'low' : 'high');
    // Every other level: phone camera that may look past the level's ends (side walls drawn).
    if (i % 2 === 0) { level.camPadL = 460; level.camPadR = 420; level.camera(1, true); }
    level.setScale(i % 3 === 0 ? 1.5 : 1);
  } catch (e) {
    console.error(`Level ${i + 1}: build failed`, e);
    failed = true;
    continue;
  }
  const inp = new BotInput();
  const p = level.player;
  let maxX = p.x, stuckT = 0, lastX = p.x, jumpT = 0, frames = 0, revives = 0;
  const steps = 120 * 240; // up to 4 minutes of game time
  try {
    for (let s = 0; s < steps; s++) {
      // bot: run right, jump at walls/gaps/when stuck, keep firing (auto-aim)
      inp.r = true; inp.l = false;
      const col = Math.floor((p.feetX + 30) / TILE), row = Math.floor((p.feetY + 4) / TILE);
      const wallAhead = level.map.isSolid(col, Math.floor((p.feetY - 10) / TILE));
      const gapAhead = !level.map.isSolid(col, row) && level.map.at(p.feetX + 30, p.feetY + 4) !== 2;
      if (p.onGround && (wallAhead || gapAhead || stuckT > 0.4) && jumpT <= 0) { inp.jumpEdge = true; inp.j = true; jumpT = 0.45; }
      jumpT -= DT;
      if (jumpT <= 0) inp.j = false;
      if (stuckT > 2.5) { inp.r = false; inp.l = true; }
      if (stuckT > 3.2) stuckT = 0;
      level.update(DT, inp);
      if (Math.abs(p.x - lastX) < 0.5) stuckT += DT; else stuckT = Math.max(0, stuckT - DT * 2);
      lastX = p.x;
      maxX = Math.max(maxX, p.x);
      if (s % 6 === 0) { level.draw(ctx); frames++; }
      if (level.state === 'done' || ev.completes) break;
      if (ev.overs > revives) { revives++; level.revive(); }
    }
  } catch (e) {
    console.error(`Level ${i + 1} (${level.theme.name}): exception`, e);
    failed = true;
    continue;
  }
  const pct = Math.round((maxX / level.map.pxW) * 100);
  console.log(`Level ${i + 1} ${level.theme.name.padEnd(18)} reached ${String(pct).padStart(3)}%  kills ${level.stats.kills}/${level.stats.enemiesTotal}  coins ${level.stats.coins}  deaths ${revives}  ${ev.completes ? 'COMPLETED score ' + ev.result.score : ''}  frames drawn ${frames}`);
}

if (problems.length) {
  failed = true;
  console.error('\nDrawing problems:');
  for (const p of problems.slice(0, 30)) console.error(' -', p);
}
console.log(failed ? '\nSMOKE TEST FAILED' : '\nSmoke test passed: no exceptions, no invalid drawing calls.');
process.exit(failed ? 1 : 0);
