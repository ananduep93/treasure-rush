import { TILE } from '../config.js';
import { approach, clamp, mix, shade } from '../core/math.js';
import { roundRect } from '../core/canvas.js';
import { moveBody } from './physics.js';
import { drawHumanoid, muzzleOffset } from '../art/characters.js';
import { audio } from '../core/audio.js';
import { T } from '../art/tiles.js';

// Five behaviours: stationary guards, patrols, pursuers (rushers), cover-takers and elites.
export const ENEMY_TYPES = {
  guard: { hp: 3, speed: 0, range: 560, fireDelay: 1.8, burst: 1, gun: 'rifle', coins: 2, color: null },
  patrol: { hp: 3, speed: 78, range: 500, fireDelay: 2.0, burst: 1, gun: 'rifle', coins: 2, color: '#7a5a3a' },
  rusher: { hp: 4, speed: 245, range: 440, fireDelay: 0, burst: 0, gun: 'none', coins: 3, color: '#a33a2e', melee: true },
  cover: { hp: 4, speed: 0, range: 640, fireDelay: 0, burst: 3, gun: 'rifle', coins: 3, color: '#5b4a82' },
  elite: { hp: 15, speed: 62, range: 680, fireDelay: 2.2, burst: 3, gun: 'heavy', coins: 10, color: '#2d3038', size: 1.3, elite: true, melee: true },
};

// Boss volleys: always a single line of bullets, but a different kind each time.
//  shell  - one big, slow orb: easy to read, jump over it or step back.
//  needle - three quick thin darts, one behind the other on the same line.
//  wave   - two glowing orbs that weave gently up and down as they fly.
export const BOSS_VOLLEYS = {
  shell: { count: 1, gap: 0.2, speed: 0.62 },
  needle: { count: 3, gap: 0.13, speed: 1.25 },
  wave: { count: 2, gap: 0.42, speed: 0.85 },
};
const BOSS_ORDER = ['shell', 'needle', 'wave'];

export class Enemy {
  constructor(type, x, y, opts, level) {
    const cfg = ENEMY_TYPES[type];
    const d = level.difficulty;
    this.type = type;
    this.cfg = cfg;
    const size = cfg.size || 1;
    this.w = 30 * size;
    this.h = 62 * size;
    this.x = x - this.w / 2;
    this.y = y - this.h;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.ground = null;
    this.facing = opts.facing || -1;
    this.maxHp = Math.round(cfg.hp * (1 + d * 0.13));
    this.hp = this.maxHp;
    this.fireDelay = cfg.fireDelay / (1 + d * 0.07);
    this.bulletSpeed = 360 + d * 20;
    this.homeX = this.x;
    this.patrol = opts.patrol ?? 4;
    this.t = Math.random() * 3;
    this.shootT = 0.8 + Math.random() * 1.2;
    this.telegraph = 0;
    this.burstLeft = 0;
    this.burstT = 0;
    this.volley = null;
    this.volleyN = Math.floor(Math.random() * 3);
    this.volleyAim = 0;
    this.seeT = 0;
    this.canSee = false;
    this.alert = false;
    this.flash = 0;
    this.dead = false;
    this.deathT = 0;
    this.remove = false;
    this.runPhase = 0;
    this.meleeCd = 0;
    this.hidden = type === 'cover';
    this.coverT = 1 + Math.random();
    this.turnT = 2 + Math.random() * 2;
    this.aim = this.facing === 1 ? 0 : Math.PI;
    this.showBar = cfg.elite;
    const th = level.theme.enemy;
    const coat = cfg.color ? mix(cfg.color, th.coat, 0.35) : th.coat;
    this.style = {
      mask: th.mask, hood: shade(coat, -0.35), coat, coat2: shade(coat, -0.2), shirt: shade(coat, -0.1),
      pants: '#2b2c33', boots: '#1b1b20', accent: th.accent, gun: cfg.gun, eye: cfg.elite ? '#ffd23b' : '#ff3b3b',
      belt: '#3a2a1a', glove: '#232327', size, accentStripe: true,
      armor: cfg.elite ? '#8a909c' : null, helmet: cfg.elite || type === 'cover' ? shade(coat, -0.15) : null,
      hoodTrim: level.theme.id === 'frozen' ? '#f4f7fb' : null,
      bootTrim: cfg.elite ? '#e8c34a' : null,
    };
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get feetX() { return this.x + this.w / 2; }
  get feetY() { return this.y + this.h; }

  update(dt, level) {
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.dead) {
      this.deathT += dt;
      this.vx = approach(this.vx, 0, 400 * dt);
      moveBody(this, level, dt);
      if (this.deathT > 1.3 || this.y > level.map.pxH + 200) this.remove = true;
      return;
    }
    const p = level.player;
    const dx = p.cx - this.cx;
    const dy = p.cy - this.cy;
    const dist = Math.hypot(dx, dy);
    // periodic sight check (line of sight is the expensive part)
    this.seeT -= dt;
    if (this.seeT <= 0) {
      this.seeT = 0.15;
      this.canSee = !p.dead && dist < this.cfg.range && Math.abs(dy) < 320 &&
        level.map.lineOfSight(this.cx, this.y + 14, p.cx, p.cy);
      if (this.canSee) this.alert = true;
      else if (dist > this.cfg.range * 1.5) this.alert = false;
    }
    if (this.canSee || (this.alert && dist < 900)) this.showBar = true;
    this.meleeCd -= dt;

    switch (this.type) {
      case 'guard': this.updateGuard(dt, level, dx, dist); break;
      case 'patrol': this.updatePatrol(dt, level, dx, dist); break;
      case 'rusher': this.updateRusher(dt, level, dx, dist); break;
      case 'cover': this.updateCover(dt, level, dx, dist); break;
      case 'elite': this.updateElite(dt, level, dx, dist); break;
    }

    if (this.cfg.melee && !p.dead && this.meleeCd <= 0) {
      const pad = 4;
      if (p.x < this.x + this.w + pad && p.x + p.w > this.x - pad && p.y < this.y + this.h && p.y + p.h > this.y) {
        if (p.hurt(1, this.cx, level)) this.meleeCd = 0.9;
      }
    }
    moveBody(this, level, dt);
    if (this.y > level.map.pxH + 60) { this.dead = true; this.remove = true; }
    if (Math.abs(this.vx) > 10 && this.onGround) this.runPhase += dt * (6 + Math.abs(this.vx) / 30) * (Math.sign(this.vx) === this.facing ? 1 : -1);
  }

  faceToward(dx) {
    if (Math.abs(dx) > 8) this.facing = dx > 0 ? 1 : -1;
  }

  aimAt(level) {
    const p = level.player;
    const m = muzzleOffset(this.style, this.aim, this.facing);
    const target = Math.atan2(p.cy - (this.feetY + m.y), p.cx - (this.feetX + m.x));
    this.aim = target;
  }

  // Shoot cycle with a telegraph (gun glows red before firing).
  tryShoot(dt, level) {
    if (this.burstLeft > 0) {
      this.burstT -= dt;
      if (this.burstT <= 0) {
        this.fire(level);
        this.burstLeft--;
        this.burstT = this.volley ? BOSS_VOLLEYS[this.volley].gap : 0.2;
      }
      return;
    }
    this.shootT -= dt;
    if (this.shootT <= 0.4 && this.shootT > 0) this.telegraph = 1 - this.shootT / 0.4;
    else this.telegraph = 0;
    if (this.shootT <= 0) {
      if (this.cfg.elite) {
        // Boss: every volley flies along one line, locked when it starts, and the bullet
        // type changes from volley to volley so each one asks for a different dodge.
        this.volley = BOSS_ORDER[this.volleyN++ % BOSS_ORDER.length];
        this.volleyAim = this.aim;
        this.burstLeft = BOSS_VOLLEYS[this.volley].count;
      } else {
        this.burstLeft = this.cfg.burst;
      }
      this.burstT = 0;
      this.shootT = this.fireDelay * (0.85 + Math.random() * 0.3);
      this.telegraph = 0;
    }
  }

  fire(level) {
    const boss = !!this.volley;
    const aim = boss ? this.volleyAim : this.aim;
    const m = muzzleOffset(this.style, aim, this.facing);
    const mx = this.feetX + m.x, my = this.feetY + m.y;
    if (!level.map.lineOfSight(this.cx, this.y + 16, mx, my)) return;
    if (boss) {
      const v = BOSS_VOLLEYS[this.volley];
      level.spawnEnemyBullet(mx, my, aim, this.bulletSpeed * v.speed, this.volley);
    } else {
      const inacc = (Math.random() - 0.5) * 0.06;
      level.spawnEnemyBullet(mx, my, aim + inacc, this.bulletSpeed);
    }
    audio.play('enemyShoot');
    level.particles.burst(mx, my, 4, { speed: 200, dir: aim, spread: 0.7, color: '#ffcf70', life: 0.15, size: 3, type: 'spark' });
  }

  updateGuard(dt, level, dx) {
    this.vx = 0;
    if (this.canSee) {
      this.faceToward(dx);
      this.aimAt(level);
      this.tryShoot(dt, level);
    } else {
      this.telegraph = 0;
      this.turnT -= dt;
      if (this.turnT <= 0) { this.facing *= -1; this.turnT = 2.5 + Math.random() * 2; }
      this.aim = this.facing === 1 ? 0.15 : Math.PI - 0.15;
    }
  }

  groundAhead(level, dir) {
    const fx = dir > 0 ? this.x + this.w + 4 : this.x - 4;
    const below = level.map.at(fx, this.feetY + 4);
    const wall = level.map.at(fx, this.feetY - 10);
    const solidBelow = below === T.SOLID || below === T.CRATE || below === T.ONEWAY;
    const blocked = wall === T.SOLID || wall === T.CRATE;
    return { ok: solidBelow && !blocked && level.map.at(fx, this.feetY - 2) !== T.SPIKES, wall: blocked, gap: !solidBelow };
  }

  updatePatrol(dt, level, dx) {
    if (this.canSee && Math.sign(dx) === this.facing || (this.canSee && this.alert)) {
      this.vx = approach(this.vx, 0, 900 * dt);
      this.faceToward(dx);
      this.aimAt(level);
      this.tryShoot(dt, level);
      return;
    }
    this.telegraph = 0;
    this.aim = this.facing === 1 ? 0.2 : Math.PI - 0.2;
    if (!this.onGround) return;
    const ahead = this.groundAhead(level, this.facing);
    const range = this.patrol * TILE;
    if (!ahead.ok || (this.facing > 0 && this.x > this.homeX + range) || (this.facing < 0 && this.x < this.homeX - range)) {
      this.facing *= -1;
      this.vx = 0;
    } else {
      this.vx = approach(this.vx, this.facing * this.cfg.speed, 600 * dt);
    }
  }

  updateRusher(dt, level, dx, dist) {
    this.aim = null;
    if (this.alert && dist < 900) {
      this.faceToward(dx);
      if (Math.abs(dx) < 20) { this.vx = approach(this.vx, 0, 1200 * dt); return; }
      const ahead = this.groundAhead(level, this.facing);
      if (this.onGround) {
        if (ahead.wall) this.vy = -720;
        else if (ahead.gap) {
          // leap small gaps, stop at big ones
          const far = level.map.at(this.facing > 0 ? this.x + this.w + TILE * 2.5 : this.x - TILE * 2.5, this.feetY + 4);
          if (far === T.SOLID || far === T.ONEWAY || far === T.CRATE) this.vy = -700;
          else { this.vx = 0; return; }
        }
      }
      this.vx = approach(this.vx, this.facing * this.cfg.speed, 1400 * dt);
    } else {
      // idle shuffle
      this.vx = approach(this.vx, 0, 800 * dt);
      this.turnT -= dt;
      if (this.turnT <= 0) { this.facing *= -1; this.turnT = 2 + Math.random() * 2; }
    }
  }

  updateCover(dt, level, dx, dist) {
    this.vx = 0;
    const playerBehind = Math.sign(dx) !== this.facing && Math.abs(dx) > 30;
    if (!this.alert || dist > this.cfg.range) {
      this.hidden = true;
      this.telegraph = 0;
      return;
    }
    if (playerBehind) {
      // flanked: turn and fight in the open
      this.hidden = false;
      this.faceToward(dx);
      this.aimAt(level);
      this.tryShoot(dt, level);
      return;
    }
    this.coverT -= dt;
    if (this.hidden) {
      this.telegraph = 0;
      if (this.coverT <= 0) { this.hidden = false; this.coverT = 1.3; this.burstLeft = 0; this.shootT = 0.45; }
    } else {
      this.aimAt(level);
      if (this.canSee) this.tryShoot(dt, level);
      if (this.coverT <= 0 && this.burstLeft === 0) { this.hidden = true; this.coverT = 1.4 + Math.random() * 0.8; }
    }
  }

  updateElite(dt, level, dx, dist) {
    if (!this.alert) {
      this.vx = approach(this.vx, 0, 600 * dt);
      this.aim = this.facing === 1 ? 0.1 : Math.PI - 0.1;
      return;
    }
    this.faceToward(dx);
    this.aimAt(level);
    // keep a fighting distance
    const want = Math.abs(dx) > 320 ? this.facing : Math.abs(dx) < 160 ? -this.facing : 0;
    const ahead = this.groundAhead(level, want || this.facing);
    if (want && ahead.ok) this.vx = approach(this.vx, want * this.cfg.speed, 500 * dt);
    else this.vx = approach(this.vx, 0, 800 * dt);
    if (this.canSee) this.tryShoot(dt, level);
    else this.telegraph = 0;
  }

  // Returns true if the bolt was consumed.
  hitBy(bolt, level) {
    if (this.dead) return false;
    const fromFront = Math.sign(bolt.vx) === -this.facing;
    if (this.type === 'cover' && this.hidden && fromFront) {
      audio.play('block');
      level.particles.burst(bolt.x, bolt.y, 6, { speed: 220, color: '#ffffff', life: 0.2, size: 2, type: 'spark' });
      return true;
    }
    let dmg = bolt.damage;
    if (this.cfg.elite && fromFront) dmg *= 0.8; // armoured front
    this.hp -= dmg;
    this.flash = 1;
    this.alert = true;
    this.showBar = true;
    if (!this.cfg.elite) this.vx += Math.sign(bolt.vx) * 90;
    audio.play('hit');
    level.particles.burst(bolt.x, bolt.y, 6, { speed: 200, dir: Math.atan2(bolt.vy, bolt.vx) + Math.PI, spread: 1.6, color: '#ffd28a', life: 0.25, size: 3, type: 'spark' });
    if (this.hp <= 0) this.kill(level, bolt.vx);
    return true;
  }

  kill(level, dirX = 0) {
    if (this.dead) return;
    this.dead = true;
    this.deathT = 0;
    this.vy = -360;
    this.vx = Math.sign(dirX || -this.facing) * 160;
    this.facing = dirX > 0 ? -1 : 1;
    level.onEnemyKilled(this);
  }

  draw(ctx, camX, camY) {
    const x = this.feetX - camX, y = this.feetY - camY;
    let state = 'idle';
    if (this.dead) state = 'dead';
    else if (!this.onGround) state = this.vy < 0 ? 'jump' : 'fall';
    else if (this.type === 'cover' && this.hidden) state = 'crouch';
    else if (Math.abs(this.vx) > 15) state = 'run';
    drawHumanoid(ctx, x, y, {
      facing: this.facing,
      state,
      t: this.t,
      runPhase: this.runPhase,
      aim: this.dead || this.type === 'rusher' || (this.type === 'cover' && this.hidden) ? null : this.aim,
      flash: this.flash,
      telegraph: this.telegraph,
      deathT: clamp(this.deathT * 3, 0, 1),
      alpha: clamp(1.6 - this.deathT * 1.4, 0, 1),
      crouch: 1,
    }, this.style);
    if (!this.dead && this.showBar) {
      const bw = this.cfg.elite ? 64 : 40;
      const by = y - this.h - 16;
      ctx.fillStyle = 'rgba(20,12,10,0.75)';
      roundRect(ctx, x - bw / 2 - 2, by - 2, bw + 4, 10, 4);
      ctx.fill();
      const k = clamp(this.hp / this.maxHp, 0, 1);
      ctx.fillStyle = this.cfg.elite ? '#ffc93b' : k > 0.5 ? '#ff4d3d' : '#ff2d2d';
      roundRect(ctx, x - bw / 2, by, Math.max(2, bw * k), 6, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x - bw / 2 + 2, by + 1, Math.max(0, bw * k - 4), 2);
      if (this.cfg.elite) {
        ctx.fillStyle = '#ffc93b';
        ctx.font = '900 12px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ELITE', x, by - 5);
      }
    }
    if (this.alert && !this.dead && this.t % 1 < 0.5 && this.type === 'rusher' && Math.abs(this.vx) > 100) {
      ctx.fillStyle = '#ff4d3d';
      ctx.font = '900 18px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', x, y - this.h - 22);
    }
  }
}
