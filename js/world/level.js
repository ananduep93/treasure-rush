// A running level: world, entities, camera, lighting and the win/lose rules.
import { TILE, VIEW_W, VIEW_H, PLAYER, SCORE } from '../config.js';
import { THEMES } from './themes.js';
import { buildLevel, LEVELS } from './levels.js';
import { TileMap } from './tilemap.js';
import { TileArt, T } from '../art/tiles.js';
import { Background } from '../art/background.js';
import { Particles } from '../entities/particles.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemies.js';
import { Bolt } from '../entities/projectiles.js';
import {
  Pickup, Checkpoint, Sign, Torch, Chest, Saw, FlameJet, Mine, Barrel, Icicle, Spring, MovingPlatform, CrumblePlatform,
} from '../entities/objects.js';
import { clamp, TAU } from '../core/math.js';
import { makeCanvas, drawGlow } from '../core/canvas.js';
import { audio } from '../core/audio.js';

const cx = (col) => col * TILE + TILE / 2;

let lightSprite = null;
function getLightSprite() {
  if (lightSprite) return lightSprite;
  lightSprite = makeCanvas(128, 128);
  const g = lightSprite.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return lightSprite;
}

export class Level {
  constructor(index, upgrades, events, quality = 'high') {
    this.index = index;
    this.def = LEVELS[index];
    this.theme = THEMES[index];
    this.events = events;
    this.quality = quality;
    this.difficulty = this.def.diff ?? index;
    const b = buildLevel(index);
    this.map = new TileMap(b.w, b.h, b.grid);
    this.art = new TileArt(this.theme);
    this.bg = new Background(this.theme, index + 1);
    this.particles = new Particles();
    this.particles.setQuality(quality);
    this.time = 0;
    this.enemies = [];
    this.objects = [];
    this.platforms = [];
    this.bolts = [];
    this.lights = [];
    this.stats = {
      coins: 0, coinsPicked: 0, coinsPlaced: 0, gems: 0, relic: false, kills: 0, enemiesTotal: 0,
      secrets: 0, secretsTotal: b.secrets.length, damage: 0, time: 0, score: 0, shots: 0,
    };
    this.state = 'play';
    this.endT = 0;
    this.shakeAmt = 0;
    this.flashAmt = 0;
    this.camX = 0;
    this.camY = 0;
    const sp = b.startPos;
    this.player = new Player(cx(sp.col), sp.row * TILE, upgrades);
    this.safe = { x: this.player.feetX, y: this.player.feetY };
    this.safeT = 0;

    // secrets
    this.secretFound = [];
    b.secrets.forEach((s, gid) => {
      this.secretFound.push(false);
      for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) this.map.fakeGroup[y * this.map.w + x] = gid;
    });

    this.spawnEntities(b.entities);
    this.weather = [];
    this.initWeather();
    this.camera(1, true);
  }

  spawnEntities(list) {
    const th = this.theme;
    for (const e of list) {
      const x = cx(e.col);
      const feet = e.row * TILE;
      const mid = e.row * TILE + TILE / 2;
      switch (e.kind) {
        case 'enemy': this.enemies.push(new Enemy(e.type, x, feet, e.opts || {}, this)); this.stats.enemiesTotal++; break;
        case 'coin': this.objects.push(new Pickup('coin', x, mid)); this.stats.coinsPlaced++; break;
        case 'gem': this.objects.push(new Pickup('gem', x, mid)); break;
        case 'heart': this.objects.push(new Pickup('heart', x, mid)); break;
        case 'relic': this.objects.push(new Pickup('relic', x, mid, { name: e.name })); break;
        case 'checkpoint': this.objects.push(new Checkpoint(x, feet)); break;
        case 'sign': this.objects.push(new Sign(x, feet, e.text, e.touchText)); break;
        case 'torch': { const t = new Torch(x, feet); this.objects.push(t); this.lights.push(t); break; }
        case 'chest': this.chest = new Chest(x, feet); this.objects.push(this.chest); break;
        case 'mine': this.objects.push(new Mine(x, feet)); break;
        case 'barrel': this.objects.push(new Barrel(x, feet)); break;
        case 'spring': this.objects.push(new Spring(x, feet)); break;
        case 'flame': {
          const f = new FlameJet(x, feet, e.dir, e.offset);
          if (e.dir > 0) f.len = 340;
          this.objects.push(f);
          break;
        }
        case 'saw': this.objects.push(new Saw(x, mid, cx(e.c1), e.r1 * TILE + TILE / 2, e.speed, e.r)); break;
        case 'icicle': this.objects.push(new Icicle(x, feet, th.id === 'frozen' ? '#cfefff' : '#8a7a6c')); break;
        case 'mover': this.platforms.push(new MovingPlatform(e.col * TILE, feet, e.wTiles, e.dx, e.dy, e.speed, th.plat.color)); break;
        case 'crumble': this.platforms.push(new CrumblePlatform(e.col * TILE, feet, e.wTiles, th.plat.color)); break;
      }
    }
  }

  // ---------------- game events ----------------
  addScore(n, x, y, show) {
    this.stats.score += n;
    if (show) this.particles.text(x, y - 20, '+' + n, '#fff3b0', 18);
  }
  shake(n) { if (this.shakeEnabled !== false) this.shakeAmt = Math.max(this.shakeAmt, n); }
  flash(a) { this.flashAmt = Math.max(this.flashAmt, a); }

  spawnBolt(x, y, aim, dmg) {
    this.bolts.push(new Bolt(x, y, aim, PLAYER.boltSpeed, 'player', dmg));
    this.stats.shots++;
  }
  spawnEnemyBullet(x, y, a, speed, kind) {
    this.bolts.push(new Bolt(x, y, a, speed, 'enemy', 1, kind));
  }

  boltHits(bolt) {
    const r = bolt.r;
    for (const e of this.enemies) {
      if (e.dead || e.sleeping) continue;
      if (bolt.x > e.x - r && bolt.x < e.x + e.w + r && bolt.y > e.y - r && bolt.y < e.y + e.h + r) {
        if (e.hitBy(bolt, this)) { bolt.die(this, false); return; }
      }
    }
    for (const o of this.objects) {
      if (!o.hitBy || o.remove) continue;
      const b = o.box;
      if (bolt.x > b.x - r && bolt.x < b.x + b.w + r && bolt.y > b.y - r && bolt.y < b.y + b.h + r) {
        if (o.hitBy(bolt, this)) { bolt.die(this, false); return; }
      }
    }
  }

  findAimTarget(p) {
    let best = null, bestD = 700 * 700;
    const sx = p.feetX, sy = p.feetY - 50;
    for (const e of this.enemies) {
      if (e.dead || e.sleeping) continue;
      if (e.type === 'cover' && e.hidden) continue;
      const dx = e.cx - sx, dy = e.cy - sy;
      if (Math.abs(dy) > 330) continue;
      let d = dx * dx + dy * dy;
      if (Math.sign(dx) !== p.facing) d *= 2.2; // prefer targets in front
      if (d < bestD && this.map.lineOfSight(sx, sy, e.cx, e.cy)) { best = e; bestD = d; }
    }
    return best;
  }

  onEnemyKilled(e) {
    this.stats.kills++;
    this.addScore(e.cfg.elite ? SCORE.elite : SCORE.enemy, e.cx, e.y, true);
    audio.play('enemyDie');
    this.shake(e.cfg.elite ? 12 : 5);
    this.particles.burst(e.cx, e.cy, 18, { speed: 280, color: e.cfg.elite ? '#ffd23b' : '#ff9f43', life: 0.5, size: 4, type: 'spark' });
    this.particles.burst(e.cx, e.cy, 8, { speed: 120, color: 'rgba(70,60,70,0.6)', life: 0.8, size: 12, type: 'smoke' });
    const n = e.cfg.coins + Math.floor(this.difficulty / 2);
    for (let i = 0; i < n; i++) {
      this.objects.push(new Pickup('coin', e.cx, e.cy - 10, { vx: (Math.random() - 0.5) * 340, vy: -380 - Math.random() * 300, physics: true, counted: false }));
    }
    if (e.cfg.elite) this.objects.push(new Pickup('gem', e.cx, e.cy - 20, { vx: 0, vy: -500, physics: true }));
    else if (Math.random() < 0.1) this.objects.push(new Pickup('heart', e.cx, e.cy - 20, { vx: 0, vy: -450, physics: true }));
    this.events.hud();
  }

  playerFell() {
    const p = this.player;
    if (p.dead || p.victory) return;
    p.invuln = 0;
    p.hurt(1, p.cx, this, true);
    if (!p.dead) {
      p.respawnAt(this.safe.x, this.safe.y);
      this.particles.ring(p.cx, p.cy, '#9ff7ff', 70, 0.4);
    } else {
      p.y = Math.min(p.y, this.map.pxH);
    }
  }

  onPlayerDeath() {
    this.state = 'dying';
    this.endT = 0;
    audio.play('lose');
  }

  onChestOpened() {
    const p = this.player;
    p.victory = true;
    this.state = 'won';
    this.endT = 0;
    this.addScore(SCORE.chest, this.chest.x, this.chest.y - 80, true);
    audio.play('win');
    this.flash(0.35);
  }

  // Back into the fight after a game over, with full hearts.
  // where = 'checkpoint': at the last checkpoint touched (the level start if none yet).
  // where = 'here': at the last safe spot the hero stood on before falling (rewarded ad).
  // Coins, gems, the relic, secrets and defeated raiders all stay as they were.
  revive(where = 'checkpoint') {
    const p = this.player;
    p.dead = false;
    p.deathT = 0;
    p.hearts = p.maxHearts;
    p.energy = PLAYER.energyMax;
    p.overheat = 0;
    const at = where === 'here' ? this.safe : p.checkpoint;
    p.respawnAt(at.x, at.y);
    p.invuln = 2.5;
    this.safe = { x: at.x, y: at.y };
    this.safeT = 0.5;
    this.state = 'play';
    this.endT = 0;
    // clear enemy bullets so the restart is fair
    for (const b of this.bolts) if (b.owner === 'enemy') b.dead = true;
    // raiders near the restart spot wait a moment before they open fire
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.burstLeft = 0;
      e.telegraph = 0;
      if (Math.abs(e.cx - at.x) < 900) e.shootT = Math.max(e.shootT, 1.2);
    }
    this.camera(1, true);
    this.events.hud();
  }

  result() {
    const s = this.stats;
    const coinRatio = s.coinsPlaced ? s.coinsPicked / s.coinsPlaced : 1;
    const stars = 1 + (coinRatio >= 0.7 ? 1 : 0) + (s.relic ? 1 : 0);
    const timeBonus = Math.max(0, Math.round(3000 - s.time * 12));
    const flawless = s.damage === 0 ? 1000 : 0;
    const score = s.score + timeBonus + flawless;
    const coins = s.coins + 40 + this.index * 15;
    return { index: this.index, stars, score, coins, relic: s.relic, relicName: this.def.relic, timeBonus, flawless, kills: s.kills, enemies: s.enemiesTotal, secrets: s.secrets, secretsTotal: s.secretsTotal, time: s.time, coinsPicked: s.coinsPicked, coinsPlaced: s.coinsPlaced };
  }

  // ---------------- update ----------------
  update(dt, input) {
    this.time += dt;
    const p = this.player;
    if (this.state === 'play') this.stats.time += dt;
    for (const pl of this.platforms) pl.update(dt, this);
    p.update(dt, input, this);

    // remember the last safe standing spot for pit respawns
    this.safeT -= dt;
    if (p.onGround && !p.dead && this.safeT <= 0) {
      const m = this.map;
      const okL = m.isSolid(Math.floor((p.x + 2) / TILE), Math.floor((p.feetY + 2) / TILE)) || m.at(p.x + 2, p.feetY + 2) === T.ONEWAY;
      const okR = m.isSolid(Math.floor((p.x + p.w - 2) / TILE), Math.floor((p.feetY + 2) / TILE)) || m.at(p.x + p.w - 2, p.feetY + 2) === T.ONEWAY;
      const spikes = m.at(p.x - 30, p.feetY - 4) === T.SPIKES || m.at(p.x + p.w + 30, p.feetY - 4) === T.SPIKES;
      if (okL && okR && !spikes && !p.ground) { this.safe.x = p.feetX; this.safe.y = p.feetY; this.safeT = 0.25; }
    }

    // enemies sleep when far from the camera
    const left = this.camX - VIEW_W * 0.6, right = this.camX + VIEW_W * 1.6;
    for (const e of this.enemies) {
      e.sleeping = e.cx < left || e.cx > right;
      if (!e.sleeping || e.dead) e.update(dt, this);
    }
    this.enemies = this.enemies.filter((e) => !e.remove);

    for (const b of this.bolts) b.update(dt, this);
    this.bolts = this.bolts.filter((b) => !b.dead);

    for (const o of this.objects) o.update(dt, this);
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const o = this.objects[i];
      if (o.remove) this.objects.splice(i, 1);
    }

    this.checkSecrets(dt);
    this.particles.update(dt);
    this.updateWeather(dt);
    this.camera(dt, false);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 40);
    this.flashAmt = Math.max(0, this.flashAmt - dt * 1.5);

    if (this.state === 'dying') {
      this.endT += dt;
      if (this.endT > 1.4) { this.state = 'over'; this.events.gameover(); }
    } else if (this.state === 'won') {
      this.endT += dt;
      if (this.endT > 2.2) { this.state = 'done'; this.events.complete(this.result()); }
    }
  }

  checkSecrets(dt) {
    const p = this.player;
    const m = this.map;
    const pts = [[p.cx, p.cy], [p.cx, p.y + 8], [p.cx, p.feetY - 8]];
    for (const [x, y] of pts) {
      const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
      if (c < 0 || r < 0 || c >= m.w || r >= m.h) continue;
      const g = m.fakeGroup[r * m.w + c];
      if (g >= 0 && !this.secretFound[g]) {
        this.secretFound[g] = true;
        this.stats.secrets++;
        this.addScore(SCORE.secret, p.cx, p.y, true);
        audio.play('secret');
        this.events.toast('Secret area found!');
      }
    }
    // fade revealed secret walls
    for (let i = 0; i < m.grid.length; i++) {
      const g = m.fakeGroup[i];
      if (g >= 0 && this.secretFound[g] && m.fakeAlpha[i] > 0.3) m.fakeAlpha[i] = Math.max(0.3, m.fakeAlpha[i] - dt * 2);
    }
  }

  camera(dt, snap) {
    const p = this.player;
    const m = this.map;
    this.look = this.look === undefined ? 0 : this.look;
    const lookT = p.facing * 110;
    this.look += (lookT - this.look) * Math.min(1, dt * 2.2);
    let tx = p.cx - VIEW_W * 0.45 + this.look;
    let ty = p.cy - VIEW_H * 0.55;
    // camPadL/R (phones): let the camera look past the map's edges by the width of the corner
    // buttons, so at the start and end of a level the hero isn't under the controls.
    const padL = this.camPadL || 0, padR = this.camPadR || 0;
    tx = clamp(tx, -padL, Math.max(-padL, m.pxW - VIEW_W + padR));
    ty = clamp(ty, 0, Math.max(0, m.pxH - VIEW_H));
    if (snap) { this.camX = tx; this.camY = ty; return; }
    this.camX += (tx - this.camX) * Math.min(1, dt * 7);
    this.camY += (ty - this.camY) * Math.min(1, dt * 4.5);
  }

  // ---------------- weather ----------------
  initWeather() {
    const kind = this.theme.weather;
    if (kind === 'none') return;
    const n = this.quality === 'low' ? 14 : 42;
    for (let i = 0; i < n; i++) this.weather.push(this.newFlake(true));
    this.lastCam = { x: this.camX, y: this.camY };
  }
  newFlake(anywhere) {
    const k = this.theme.weather;
    const f = { x: Math.random() * VIEW_W, y: anywhere ? Math.random() * VIEW_H : -20, t: Math.random() * TAU, s: 0.6 + Math.random() * 0.8 };
    switch (k) {
      case 'leaves': f.vx = -30 - Math.random() * 40; f.vy = 40 + Math.random() * 30; break;
      case 'sand': f.vx = -260 - Math.random() * 200; f.vy = 20 + Math.random() * 30; f.x = anywhere ? f.x : VIEW_W + 20; f.y = anywhere ? f.y : Math.random() * VIEW_H; break;
      case 'snow': f.vx = -20 - Math.random() * 30; f.vy = 50 + Math.random() * 50; break;
      case 'embers': f.vx = 10 + Math.random() * 20; f.vy = -40 - Math.random() * 50; f.y = anywhere ? f.y : VIEW_H + 20; break;
      case 'drips': f.vx = 0; f.vy = 500 + Math.random() * 200; break;
      case 'fireflies': f.vx = 0; f.vy = 0; break;
      case 'spray': f.vx = -40 - Math.random() * 30; f.vy = -10 + Math.random() * 20; f.x = anywhere ? f.x : VIEW_W + 20; f.y = anywhere ? f.y : Math.random() * VIEW_H; break;
    }
    return f;
  }
  updateWeather(dt) {
    if (!this.weather.length) return;
    const dcx = this.camX - this.lastCam.x, dcy = this.camY - this.lastCam.y;
    this.lastCam.x = this.camX; this.lastCam.y = this.camY;
    for (let i = 0; i < this.weather.length; i++) {
      const f = this.weather[i];
      f.t += dt;
      if (this.theme.weather === 'fireflies') { f.x += Math.cos(f.t * 0.7) * 20 * dt; f.y += Math.sin(f.t * 0.9) * 16 * dt; }
      f.x += f.vx * dt - dcx * f.s;
      f.y += f.vy * dt - dcy * f.s * 0.6;
      if (f.y > VIEW_H + 30 || f.y < -40 || f.x < -40 || f.x > VIEW_W + 40) {
        const nf = this.newFlake(false);
        if (f.x < -40) { nf.x = VIEW_W + 20; nf.y = Math.random() * VIEW_H; }
        else if (f.x > VIEW_W + 40) { nf.x = -20; nf.y = Math.random() * VIEW_H; }
        else if (f.y < -40 && this.theme.weather !== 'embers') { nf.y = VIEW_H + 10; }
        this.weather[i] = nf;
      }
    }
  }
  drawWeather(ctx) {
    const k = this.theme.weather;
    for (const f of this.weather) {
      switch (k) {
        case 'leaves':
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(Math.sin(f.t * 2) * 1.2);
          ctx.fillStyle = f.s > 1 ? '#e8833a' : '#c7d84a';
          ctx.beginPath(); ctx.ellipse(0, 0, 6 * f.s, 3 * f.s, 0, 0, TAU); ctx.fill();
          ctx.restore();
          break;
        case 'sand':
          ctx.fillStyle = 'rgba(255,225,170,0.45)';
          ctx.fillRect(f.x, f.y, 14 * f.s, 1.5);
          break;
        case 'snow':
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath(); ctx.arc(f.x + Math.sin(f.t * 2) * 6, f.y, 2.4 * f.s, 0, TAU); ctx.fill();
          break;
        case 'embers':
          ctx.fillStyle = `rgba(255,${120 + Math.floor(f.s * 60)},40,${0.5 + 0.4 * Math.sin(f.t * 5)})`;
          ctx.fillRect(f.x, f.y, 2.5 * f.s, 2.5 * f.s);
          break;
        case 'drips':
          ctx.fillStyle = 'rgba(150,210,255,0.5)';
          ctx.fillRect(f.x, f.y, 1.5, 9);
          break;
        case 'fireflies':
          drawGlow(ctx, f.x, f.y, 14 * f.s, 'rgba(220,255,120,0.9)', 0.5 + 0.5 * Math.sin(f.t * 3));
          break;
        case 'spray':
          ctx.fillStyle = 'rgba(230,250,255,0.35)';
          ctx.beginPath(); ctx.arc(f.x, f.y, 2 * f.s, 0, TAU); ctx.fill();
          break;
      }
    }
  }

  // ---------------- drawing ----------------
  setScale(s) {
    this.art.setScale(s);
    this.bg.build(s);
  }

  draw(ctx) {
    const sx = this.shakeAmt ? (Math.random() - 0.5) * this.shakeAmt : 0;
    const sy = this.shakeAmt ? (Math.random() - 0.5) * this.shakeAmt : 0;
    const camX = Math.round(this.camX + sx), camY = Math.round(this.camY + sy);
    const m = this.map;
    this.bg.drawSky(ctx, this.time, camY, m.pxH);
    this.bg.drawLayers(ctx, camX, camY, m.pxH, this.time);
    // atmospheric haze between background and play field
    if (!this.hazeGrad) {
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, this.theme.fog + '40');
      this.hazeGrad = g;
    }
    ctx.fillStyle = this.hazeGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // props behind characters
    for (const o of this.objects) if (!(o instanceof Pickup) && !(o instanceof Saw) && !(o instanceof FlameJet) && !(o instanceof Icicle)) o.draw(ctx, camX, camY);
    m.draw(ctx, this.art, camX, camY, this.time, this.theme.liquid);
    for (const pl of this.platforms) pl.draw(ctx, camX, camY);
    for (const o of this.objects) if (o instanceof Saw || o instanceof FlameJet || o instanceof Icicle) o.draw(ctx, camX, camY);
    for (const e of this.enemies) if (!e.sleeping || e.dead) e.draw(ctx, camX, camY);
    this.player.draw(ctx, camX, camY);
    for (const o of this.objects) if (o instanceof Pickup) o.draw(ctx, camX, camY);
    for (const b of this.bolts) b.draw(ctx, camX, camY);
    this.particles.draw(ctx, camX, camY);
    // redraw sign bubbles on top
    for (const o of this.objects) if (o instanceof Sign && o.show > 0.01) o.draw(ctx, camX, camY);

    if (this.theme.dark) this.drawDarkness(ctx, camX, camY);
    this.drawWeather(ctx);
    this.drawGrade(ctx);
    if (this.flashAmt > 0) {
      ctx.fillStyle = `rgba(255,250,230,${this.flashAmt.toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  drawDarkness(ctx, camX, camY) {
    const W = Math.ceil(VIEW_W / 2), H = VIEW_H / 2;
    if (!this.dark || this.dark.width !== W) { this.dark = makeCanvas(W, H); this.dctx = this.dark.getContext('2d'); }
    const d = this.dctx;
    const L = getLightSprite();
    d.globalCompositeOperation = 'source-over';
    d.fillStyle = 'rgba(4,6,16,0.9)';
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const light = (x, y, r, a = 1) => {
      const lx = (x - camX) / 2, ly = (y - camY) / 2, lr = r / 2;
      if (lx < -lr || lx > W + lr || ly < -lr || ly > H + lr) return;
      d.globalAlpha = a;
      d.drawImage(L, lx - lr, ly - lr, lr * 2, lr * 2);
    };
    const p = this.player;
    light(p.cx, p.cy, 330);
    for (const t of this.lights) light(t.x, t.y - 60, 300 + Math.sin(this.time * 9 + t.x) * 14);
    for (const b of this.bolts) light(b.x, b.y, b.owner === 'player' ? 150 : 110, 0.8);
    for (const o of this.objects) {
      if (o instanceof Pickup && (o.kind === 'gem' || o.kind === 'relic')) light(o.x, o.y, 130, 0.7);
      else if (o instanceof Chest) light(o.x, o.y - 40, 380);
    }
    for (const e of this.enemies) if (!e.dead && !e.sleeping) light(e.cx, e.y + 14, 70, 0.5);
    if (this.flashAmt > 0) { d.globalAlpha = Math.min(1, this.flashAmt * 3); d.fillRect(0, 0, W, H); }
    d.globalAlpha = 1;
    d.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.dark, 0, 0, VIEW_W, VIEW_H);
  }

  drawGrade(ctx) {
    if (!this.gradeGrad) {
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      g.addColorStop(0, this.theme.grade[0]);
      g.addColorStop(1, this.theme.grade[1]);
      this.gradeGrad = g;
      const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.72);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(10,5,20,0.42)');
      this.vignette = v;
    }
    ctx.fillStyle = this.gradeGrad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (this.quality !== 'low') {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }
}
