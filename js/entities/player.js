import { PLAYER, TILE } from '../config.js';
import { approach, clamp } from '../core/math.js';
import { moveBody } from './physics.js';
import { drawHumanoid, HERO_STYLE, muzzleOffset } from '../art/characters.js';
import { audio } from '../core/audio.js';
import { T } from '../art/tiles.js';

export class Player {
  constructor(x, y, upgrades) {
    this.w = PLAYER.w;
    this.h = PLAYER.h;
    this.x = x - this.w / 2;
    this.y = y - this.h;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.ground = null;
    this.facing = 1;
    this.maxHearts = PLAYER.baseHearts + (upgrades.hearts || 0);
    this.hearts = this.maxHearts;
    this.damage = 1 + 0.25 * (upgrades.power || 0);
    this.fireDelay = PLAYER.baseFireDelay * Math.pow(0.82, upgrades.rate || 0);
    this.energy = PLAYER.energyMax;
    this.overheat = 0;
    this.regenWait = 0;
    this.fireTimer = 0;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.jumping = false;
    this.jumpT = 0;
    this.invuln = 0;
    this.hurtT = 0;
    this.landT = 0;
    this.recoil = 0;
    this.runPhase = 0;
    this.t = 0;
    this.aim = 0;
    this.aiming = false;
    this.dead = false;
    this.deathT = 0;
    this.victory = false;
    this.dropThrough = false;
    this.checkpoint = { x: x, y: y };
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get feetX() { return this.x + this.w / 2; }
  get feetY() { return this.y + this.h; }

  update(dt, input, level) {
    this.t += dt;
    if (this.dead) {
      this.deathT += dt;
      this.vx = approach(this.vx, 0, 900 * dt);
      moveBody(this, level, dt);
      return;
    }
    if (this.victory) {
      this.vx = approach(this.vx, 0, 1500 * dt);
      moveBody(this, level, dt);
      this.aiming = false;
      return;
    }
    const fric = level.theme.friction ?? 1;

    // --- horizontal movement ---
    let move = 0;
    if (input.left) move -= 1;
    if (input.right) move += 1;
    const target = move * PLAYER.runSpeed;
    const accel = this.onGround ? (move ? PLAYER.accelGround : PLAYER.friction) * (move ? Math.max(0.45, fric) : fric) : PLAYER.accelAir;
    if (this.hurtT <= 0.15) this.vx = approach(this.vx, target, accel * dt);
    else this.vx = approach(this.vx, 0, 600 * dt);

    // --- jumping with coyote time & buffer ---
    if (this.onGround) this.coyote = PLAYER.coyote;
    else this.coyote -= dt;
    if (input.consumeJump()) this.jumpBuf = PLAYER.jumpBuffer;
    else this.jumpBuf -= dt;
    this.dropThrough = input.down && this.onGround;
    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.vy = -PLAYER.jumpVel;
      this.jumpBuf = 0;
      this.coyote = 0;
      this.jumping = true;
      this.jumpT = 0;
      this.onGround = false;
      this.ground = null;
      audio.play('jump');
      level.particles.burst(this.feetX, this.feetY, 6, { speed: 120, dir: -Math.PI / 2, spread: 2.4, color: 'rgba(230,220,200,0.8)', life: 0.35, size: 4, type: 'smoke' });
    }
    // A quick tap still gives a proper jump: the jump is only cut short after a minimum time
    // (longer on touch screens, where taps are short). Holding jumps higher, as before.
    if (this.jumping) this.jumpT += dt;
    const minJump = input.isTouch ? PLAYER.minJumpTimeTouch : PLAYER.minJumpTime;
    if (this.jumping && !input.jumpHeld && this.vy < 0 && this.jumpT >= minJump) {
      this.vy *= PLAYER.jumpCut;
      this.jumping = false;
    }
    if (this.vy >= 0) this.jumping = false;

    const airVy = this.vy;
    moveBody(this, level, dt);
    if (this.justLanded && airVy > 380) {
      this.landT = 0.14;
      audio.play('land');
      level.particles.burst(this.feetX, this.feetY, 8, { speed: 140, dir: -Math.PI / 2, spread: 3, color: 'rgba(230,220,200,0.7)', life: 0.4, size: 5, type: 'smoke' });
    }
    this.landT -= dt;
    this.hurtT -= dt;
    this.invuln -= dt;
    this.recoil = Math.max(0, this.recoil - dt * 8);

    // --- aiming ---
    const shX = this.feetX, shY = this.feetY - 50;
    this.aiming = true;
    if (input.aimMode === 'mouse') {
      const mx = input.mouse.x + level.camX, my = input.mouse.y + level.camY;
      this.aim = Math.atan2(my - shY, mx - shX);
      if (Math.abs(mx - shX) > 6) this.facing = mx > shX ? 1 : -1;
    } else if (input.aimMode === 'stick' && input.stick.active && Math.hypot(input.stick.x, input.stick.y) > 0.25) {
      this.aim = Math.atan2(input.stick.y, input.stick.x);
      if (Math.abs(input.stick.x) > 0.1) this.facing = input.stick.x > 0 ? 1 : -1;
    } else {
      if (move) this.facing = move;
      // aim assist: nearest visible enemy roughly in front
      const target = input.isTouch || input.aimMode === 'facing' ? level.findAimTarget(this) : null;
      this.aim = target ? Math.atan2(target.cy - shY, target.cx - shX) : (this.facing === 1 ? 0 : Math.PI);
      if (target) this.facing = target.cx > shX ? 1 : -1;
    }

    // --- energy & shooting ---
    this.fireTimer -= dt;
    if (this.overheat > 0) {
      this.overheat -= dt;
      if (this.overheat <= 0) this.energy = PLAYER.energyMax * 0.35;
    } else {
      this.regenWait -= dt;
      if (this.regenWait <= 0) this.energy = Math.min(PLAYER.energyMax, this.energy + PLAYER.energyRegen * dt);
    }
    if (input.shootHeld && this.fireTimer <= 0 && this.overheat <= 0 && this.hurtT < 0.2) {
      if (this.energy >= PLAYER.shotCost) {
        this.shoot(level);
      } else {
        this.overheat = PLAYER.overheatTime;
        audio.play('overheat');
        level.particles.burst(this.feetX, this.feetY - 50, 10, { speed: 90, dir: -Math.PI / 2, spread: 1.5, color: 'rgba(200,200,210,0.6)', life: 0.7, size: 6, type: 'smoke' });
      }
      if (input.clearShootEdge) input.clearShootEdge();
    } else if (this.overheat > 0 && input.clearShootEdge) {
      input.clearShootEdge();
    }

    // --- animation phase ---
    if (this.onGround && Math.abs(this.vx) > 20) {
      // run backwards if aiming opposite to movement
      const dir = Math.sign(this.vx) === this.facing ? 1 : -1;
      this.runPhase += dt * (8 + Math.abs(this.vx) / 40) * dir;
    }

    // --- hazards: spikes & liquids & pits ---
    const map = level.map;
    const fy = this.feetY - 1;
    for (const px of [this.x + 5, this.x + this.w - 5]) {
      const t = map.at(px, fy);
      if (t === T.SPIKES && ((fy % TILE) + TILE) % TILE > TILE - 24) this.hurt(1, this.cx - this.facing * 10, level, true);
      if (map.at(px, this.feetY - 10) === T.LIQUID) { level.playerFell(); return; }
    }
    if (this.y > map.pxH + 60) level.playerFell();
  }

  shoot(level) {
    const m = muzzleOffset(HERO_STYLE, this.aim, this.facing);
    const mx = this.feetX + m.x, my = this.feetY + m.y;
    // don't spawn a bolt inside a wall (prevents shooting through walls when hugging them)
    const sx = this.feetX, sy = this.feetY - 50;
    if (!level.map.lineOfSight(sx, sy, mx, my)) {
      level.particles.burst(mx, my, 4, { speed: 120, color: '#9ff7ff', life: 0.2, size: 2, type: 'spark' });
      this.fireTimer = this.fireDelay;
      return;
    }
    level.spawnBolt(mx, my, this.aim, this.damage);
    this.energy -= PLAYER.shotCost;
    this.regenWait = PLAYER.regenDelay;
    this.fireTimer = this.fireDelay;
    this.recoil = 1;
    audio.play('shoot');
    level.particles.burst(mx, my, 5, { speed: 260, dir: this.aim, spread: 0.8, color: '#9ff7ff', life: 0.15, size: 3, type: 'spark' });
  }

  hurt(amount, fromX, level, hazard = false) {
    if (this.invuln > 0 || this.dead || this.victory) return false;
    this.hearts -= amount;
    level.stats.damage += amount;
    this.invuln = PLAYER.invuln;
    this.hurtT = 0.35;
    const dir = this.cx >= fromX ? 1 : -1;
    this.vx = dir * 300;
    this.vy = hazard ? -620 : -380;
    this.onGround = false;
    this.ground = null;
    audio.play('hurt');
    level.shake(10);
    level.particles.burst(this.cx, this.cy, 12, { speed: 260, color: '#ff5a5a', life: 0.4, size: 4 });
    if (this.hearts <= 0) {
      this.hearts = 0;
      this.dead = true;
      this.deathT = 0;
      level.onPlayerDeath();
    }
    level.events.hud();
    return true;
  }

  heal(n) {
    this.hearts = Math.min(this.maxHearts, this.hearts + n);
  }

  respawnAt(x, y) {
    this.x = x - this.w / 2;
    this.y = y - this.h;
    this.vx = this.vy = 0;
    this.ground = null;
    this.invuln = 1.5;
    this.hurtT = 0;
  }

  get animState() {
    if (this.dead) return 'dead';
    if (this.victory) return 'victory';
    if (this.hurtT > 0) return 'hurt';
    if (!this.onGround) return this.vy < 0 ? 'jump' : 'fall';
    if (this.landT > 0) return 'land';
    if (Math.abs(this.vx) > 25) return 'run';
    return 'idle';
  }

  draw(ctx, camX, camY) {
    if (this.invuln > 0 && !this.dead && Math.floor(this.invuln * 14) % 2 === 0) return;
    const st = this.animState;
    drawHumanoid(ctx, this.feetX - camX, this.feetY - camY, {
      facing: this.facing,
      state: st,
      t: this.t,
      runPhase: this.runPhase,
      aim: st === 'dead' || st === 'victory' ? null : this.aim,
      recoil: this.recoil,
      flash: this.hurtT > 0.2 ? 0.6 : 0,
      deathT: clamp(this.deathT * 2.5, 0, 1),
      crouch: this.landT > 0 ? this.landT / 0.14 : 0,
    }, HERO_STYLE);
  }
}
