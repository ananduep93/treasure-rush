// Procedural 2D rig for the hero and the Rust Raider enemies. Origin = feet centre.
import { TAU, clamp, mix } from '../core/math.js';
import { drawGlow, roundRect } from '../core/canvas.js';

export const RIG = {
  hipY: -28,
  shoulderY: -50,
  shoulderX: 3,
  arm: 17,
  gunLen: { blaster: 24, rifle: 30, heavy: 34, none: 0 },
};

export const HERO_STYLE = {
  skin: '#f1c49b', hair: '#2b1d1a', coat: '#e2702c', coat2: '#b84f1c', shirt: '#fbe9c8',
  pants: '#36405a', boots: '#6b4528', accent: '#2fc4c0', gun: 'blaster', scarf: '#2fc4c0',
  backpack: '#8a5a32', goggles: true, size: 1,
};

// World-space muzzle position relative to the feet for a given aim.
export function muzzleOffset(style, aim, facing, crouch = 0) {
  const s = style.size || 1;
  const la = localAim(aim, facing);
  const sx = RIG.shoulderX * s, sy = (RIG.shoulderY + crouch * 10) * s;
  const reach = (RIG.arm + (RIG.gunLen[style.gun] || 0)) * s;
  const lx = sx + Math.cos(la) * reach, ly = sy + Math.sin(la) * reach - 3 * s;
  return { x: lx * facing, y: ly };
}

export function localAim(aim, facing) {
  let la = facing === 1 ? aim : Math.PI - aim;
  // normalise to [-PI, PI]
  la = Math.atan2(Math.sin(la), Math.cos(la));
  return clamp(la, -1.45, 1.45);
}

function limb(ctx, x0, y0, x1, y1, w, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function legPose(pose, which) {
  // returns [thighAngle, kneeBend] (radians, 0 = straight down, +forward)
  const st = pose.state;
  const off = which === 0 ? 0 : Math.PI;
  switch (st) {
    case 'run': {
      const p = pose.runPhase + off;
      const swing = Math.sin(p) * 0.85;
      const bend = 0.25 + Math.max(0, -Math.cos(p)) * 1.25;
      return [swing, bend];
    }
    case 'jump': return which === 0 ? [0.75, 1.4] : [-0.25, 0.6];
    case 'fall': return which === 0 ? [0.35, 0.5] : [-0.2, 0.35];
    case 'land':
    case 'crouch': return which === 0 ? [0.7, 1.4] : [-0.2, 1.1];
    case 'hurt': return which === 0 ? [0.4, 0.4] : [-0.3, 0.3];
    case 'victory': return which === 0 ? [0.5, 1.0] : [-0.1, 0.4];
    default: return which === 0 ? [0.1, 0.06] : [-0.12, 0.08];
  }
}

export function drawHumanoid(ctx, x, y, pose, style) {
  const s = style.size || 1;
  const f = pose.facing || 1;
  const fl = pose.flash || 0;
  const C = fl > 0 ? (c) => mix(c, '#ffffff', fl) : (c) => c;
  const t = pose.t || 0;

  ctx.save();
  ctx.translate(x, y);
  if (pose.state === 'dead') {
    const k = clamp(pose.deathT || 0, 0, 1);
    ctx.translate(-f * 22 * s * k, 0);
    ctx.rotate(-f * (Math.PI / 2) * k);
    ctx.globalAlpha *= pose.alpha ?? 1;
  }
  ctx.scale(f * s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const crouch = pose.state === 'land' || pose.state === 'crouch' ? (pose.crouch ?? 1) : 0;
  let bob = 0;
  if (pose.state === 'run') bob = -Math.abs(Math.sin(pose.runPhase)) * 3;
  else if (pose.state === 'idle' || !pose.state) bob = Math.sin(t * 3) * 1;
  else if (pose.state === 'victory') bob = -Math.abs(Math.sin(t * 6)) * 6;
  const hipY = RIG.hipY + crouch * 10 + bob;
  const lean = pose.state === 'run' ? 0.12 : pose.state === 'hurt' ? -0.25 : 0;

  // --- legs (back leg first) ---
  const thigh = 13, shin = 14;
  const drawLeg = (which, dark) => {
    const [a1, bend] = legPose(pose, which);
    const hx = which === 0 ? 3 : -3;
    const kx = hx + Math.sin(a1) * thigh, ky = hipY + Math.cos(a1) * thigh;
    const a2 = a1 - bend;
    const fx = kx + Math.sin(a2) * shin, fy = ky + Math.cos(a2) * shin;
    const pc = dark ? C(mixDark(style.pants)) : C(style.pants);
    limb(ctx, hx, hipY, kx, ky, 9, pc);
    limb(ctx, kx, ky, fx, fy, 8, pc);
    // boot
    ctx.fillStyle = dark ? C(mixDark(style.boots)) : C(style.boots);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a2 * 0.3);
    roundRect(ctx, -5, -3, 15, 8, 3);
    ctx.fill();
    if (style.bootTrim) { ctx.fillStyle = C(style.bootTrim); ctx.fillRect(-5, 3, 15, 2); }
    ctx.restore();
  };
  drawLeg(1, true);

  // --- torso pivot ---
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(lean);
  const torsoH = 24;

  // backpack / cape behind
  if (style.backpack) {
    ctx.fillStyle = C(style.backpack);
    roundRect(ctx, -16, -torsoH + 2, 10, 20, 3);
    ctx.fill();
    ctx.fillStyle = C(mixDark(style.backpack));
    ctx.fillRect(-16, -torsoH + 10, 10, 3);
  }
  if (style.scarf) {
    // trailing scarf
    const wave = Math.sin(t * 9) * 3;
    ctx.fillStyle = C(style.scarf);
    ctx.beginPath();
    ctx.moveTo(-2, -torsoH - 2);
    ctx.quadraticCurveTo(-14, -torsoH + 2 + wave, -24, -torsoH + 6 - wave);
    ctx.lineTo(-22, -torsoH + 12 - wave);
    ctx.quadraticCurveTo(-12, -torsoH + 8 + wave, -2, -torsoH + 4);
    ctx.closePath();
    ctx.fill();
  }

  // back arm (support hand or swinging)
  const aiming = pose.aim !== null && pose.aim !== undefined && style.gun !== 'none' && pose.state !== 'dead';
  const la = aiming ? localAim(pose.aim, f) : 0;
  const shX = RIG.shoulderX, shY = -torsoH + 4;
  const recoil = (pose.recoil || 0) * 4;
  const armCol = C(style.coat2 || style.coat);
  if (aiming) {
    const gx = shX + Math.cos(la) * (RIG.arm + 4 - recoil), gy = shY + Math.sin(la) * (RIG.arm + 4 - recoil);
    limb(ctx, -4, shY + 1, gx, gy + 2, 7, armCol);
  } else {
    const sw = pose.state === 'run' ? Math.sin(pose.runPhase) * 0.9 : pose.state === 'victory' ? -2.6 : pose.state === 'hurt' ? -2 : 0.15;
    limb(ctx, -4, shY + 1, -4 + Math.sin(sw) * 15, shY + 1 + Math.cos(sw) * 15, 7, armCol);
  }

  // torso
  ctx.fillStyle = C(style.coat);
  roundRect(ctx, -11, -torsoH, 22, torsoH + 4, 6);
  ctx.fill();
  ctx.fillStyle = C(style.shirt || style.coat2);
  ctx.fillRect(-2, -torsoH + 2, 6, torsoH - 2);
  ctx.fillStyle = C(style.coat2 || style.coat);
  ctx.fillRect(-11, -4, 22, 5);
  if (style.belt) { ctx.fillStyle = C(style.belt); ctx.fillRect(-11, -3, 22, 4); }
  if (style.armor) {
    ctx.fillStyle = C(style.armor);
    roundRect(ctx, -12, -torsoH - 2, 24, 14, 5);
    ctx.fill();
    ctx.fillStyle = C(style.accent);
    ctx.fillRect(-12, -torsoH + 9, 24, 2);
  }
  if (style.accentStripe) { ctx.fillStyle = C(style.accent); ctx.fillRect(-11, -torsoH + 6, 22, 3); }

  // head
  const headY = -torsoH - 14;
  ctx.save();
  ctx.translate(2, headY);
  if (aiming) ctx.rotate(la * 0.18);
  if (style.mask) {
    // Rust Raider: hooded mask with glowing eyes
    ctx.fillStyle = C(style.hood || style.mask);
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = C(style.mask);
    roundRect(ctx, -6, -6, 20, 14, 5);
    ctx.fill();
    ctx.fillStyle = '#1a0a0a';
    ctx.fillRect(1, -3, 12, 5);
    ctx.fillStyle = style.eye || '#ff3b3b';
    ctx.fillRect(3, -2, 3, 3);
    ctx.fillRect(9, -2, 3, 3);
    if (style.helmet) {
      ctx.fillStyle = C(style.helmet);
      ctx.beginPath();
      ctx.arc(0, -2, 15, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-15, -3, 30, 4);
    }
    if (style.hoodTrim) {
      ctx.strokeStyle = C(style.hoodTrim);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 13.5, -2.4, 1.2);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = C(style.skin);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.fill();
    // hair
    ctx.fillStyle = C(style.hair);
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.lineTo(-16, -8);
    ctx.lineTo(-20, -6);
    ctx.lineTo(-13, -14);
    ctx.lineTo(-14, -20);
    ctx.lineTo(-5, -16);
    ctx.lineTo(-2, -24);
    ctx.lineTo(4, -16);
    ctx.lineTo(12, -20);
    ctx.lineTo(12, -12);
    ctx.lineTo(17, -8);
    ctx.lineTo(10, -6);
    ctx.lineTo(6, -9);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
    // ear
    ctx.fillStyle = C(mixDark(style.skin));
    ctx.beginPath(); ctx.arc(-6, 1, 3, 0, TAU); ctx.fill();
    // eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(7, -1, 3.2, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1d2b3a';
    ctx.beginPath(); ctx.ellipse(8, 0, 2, 2.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = C(style.hair);
    ctx.fillRect(3, -6, 9, 2);
    // mouth
    ctx.strokeStyle = '#7a3b2a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (pose.state === 'hurt' || pose.state === 'dead') ctx.arc(8, 8, 2, Math.PI, 0);
    else if (pose.state === 'victory') ctx.arc(8, 5, 3, 0, Math.PI);
    else { ctx.moveTo(6, 7); ctx.lineTo(10, 7); }
    ctx.stroke();
    if (style.goggles) {
      ctx.fillStyle = '#5a3a24';
      ctx.fillRect(-13, -12, 26, 4);
      ctx.fillStyle = style.accent;
      ctx.beginPath(); ctx.arc(2, -12, 4, 0, TAU); ctx.arc(10, -12, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(1, -14, 2, 2);
      ctx.fillRect(9, -14, 2, 2);
    }
  }
  ctx.restore();

  // front arm + weapon
  if (aiming) {
    ctx.save();
    ctx.translate(shX, shY);
    ctx.rotate(la);
    ctx.translate(-recoil, 0);
    limb(ctx, 0, 0, RIG.arm - 2, 0, 7, C(style.coat));
    ctx.fillStyle = C(style.skin && !style.mask ? style.skin : style.glove || '#2a2a2a');
    ctx.beginPath(); ctx.arc(RIG.arm - 1, 1, 3.5, 0, TAU); ctx.fill();
    drawGun(ctx, style, RIG.arm - 4, -3, C, pose);
    ctx.restore();
  } else {
    const sw = pose.state === 'run' ? -Math.sin(pose.runPhase) * 0.9 : pose.state === 'victory' ? -2.8 : pose.state === 'hurt' ? -2.3 : -0.1;
    const ex = shX + Math.sin(sw) * 16, ey = shY + Math.cos(sw) * 16;
    limb(ctx, shX, shY, ex, ey, 7, C(style.coat));
    if (style.gun !== 'none' && pose.state === 'victory') {
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(-Math.PI / 2);
      drawGun(ctx, style, -2, -3, C, pose);
      ctx.restore();
    } else if (style.gun === 'none') {
      ctx.fillStyle = C(style.glove || '#2a2a2a');
      ctx.beginPath(); ctx.arc(ex, ey, 4.5, 0, TAU); ctx.fill();
    }
  }
  ctx.restore(); // torso

  drawLeg(0, false);
  ctx.restore();
}

function drawGun(ctx, style, x, y, C, pose) {
  const kind = style.gun;
  if (kind === 'blaster') {
    ctx.fillStyle = C('#3b4656');
    roundRect(ctx, x, y, 22, 9, 3);
    ctx.fill();
    ctx.fillStyle = C('#5e6c80');
    ctx.fillRect(x + 2, y + 1, 16, 2);
    ctx.fillStyle = C('#283040');
    ctx.fillRect(x + 2, y + 8, 6, 6);
    ctx.fillStyle = style.accent;
    ctx.fillRect(x + 8, y + 3, 9, 3);
    ctx.fillStyle = '#9ff7ff';
    ctx.fillRect(x + 19, y + 2, 5, 5);
    drawGlow(ctx, x + 22, y + 4.5, 10 + (pose.recoil || 0) * 14, 'rgba(80,240,255,0.9)', 0.6 + (pose.recoil || 0));
  } else if (kind === 'rifle' || kind === 'heavy') {
    const L = kind === 'heavy' ? 34 : 28;
    ctx.fillStyle = C('#2b2b30');
    ctx.fillRect(x - 4, y + 1, L, 7);
    ctx.fillStyle = C('#4a4a52');
    ctx.fillRect(x - 4, y + 1, L, 2);
    ctx.fillStyle = C(style.accent);
    ctx.fillRect(x + 4, y + 2, 6, 3);
    ctx.fillStyle = C('#1d1d22');
    ctx.fillRect(x + 2, y + 7, 5, 6);
    if (kind === 'heavy') { ctx.fillStyle = C('#3a3a40'); ctx.fillRect(x + 10, y - 3, 12, 4); }
    if (pose.telegraph) drawGlow(ctx, x + L - 4, y + 4, 14, 'rgba(255,80,40,0.9)', pose.telegraph);
  }
}

const darkCache = new Map();
function mixDark(c) {
  let d = darkCache.get(c);
  if (!d) { d = mix(c, '#000000', 0.28); darkCache.set(c, d); }
  return d;
}

// Small portrait used by the HUD (drawn once into a canvas).
export function drawPortrait(ctx, size) {
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size * 0.4, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#3b6fb0');
  g.addColorStop(1, '#152a4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  const k = size / 64;
  ctx.scale(k, k);
  drawHumanoid(ctx, 30, 118, { facing: 1, state: 'idle', t: 0, aim: null }, { ...HERO_STYLE, size: 1.45 });
  ctx.restore();
}
