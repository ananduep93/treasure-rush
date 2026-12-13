import { GRAVITY, MAX_FALL } from '../config.js';

// Moves a body against the tile map and dynamic platforms (one-way from above).
// Body fields: x, y, w, h, vx, vy, onGround, ground (platform ref), dropThrough.
export function moveBody(b, level, dt, gravityScale = 1) {
  const map = level.map;
  // ride moving platforms
  if (b.ground && b.ground.dx !== undefined) {
    b.x += b.ground.dx;
    b.y += b.ground.dy;
  }
  b.vy = Math.min(MAX_FALL, b.vy + GRAVITY * gravityScale * dt);

  // horizontal
  const dx = b.vx * dt;
  b.hitWall = 0;
  if (dx !== 0) {
    b.x += dx;
    const fx = map.sweepX(b, dx);
    if (fx !== null) {
      b.x = fx;
      b.hitWall = dx > 0 ? 1 : -1;
      b.vx = 0;
    }
  }
  if (b.x < 0) { b.x = 0; b.hitWall = -1; }
  if (b.x + b.w > map.pxW) { b.x = map.pxW - b.w; b.hitWall = 1; }

  // vertical
  const prevBottom = b.y + b.h;
  const dy = b.vy * dt;
  b.y += dy;
  const wasGround = b.onGround;
  b.onGround = false;
  b.ground = null;
  const fy = map.sweepY(b, dy, prevBottom, b.dropThrough);
  if (fy !== null) {
    b.y = fy.y;
    if (fy.ground) {
      b.onGround = true;
    }
    b.vy = 0;
  }
  // dynamic platforms
  if (b.vy >= 0 && !b.onGround) {
    for (const p of level.platforms) {
      if (!p.solid) continue;
      if (b.x + b.w <= p.x + 2 || b.x >= p.x + p.w - 2) continue;
      const top = p.y;
      if (prevBottom <= top + 6 + Math.max(0, p.dy || 0) && b.y + b.h >= top && !b.dropThrough) {
        b.y = top - b.h;
        b.vy = 0;
        b.onGround = true;
        b.ground = p;
        if (p.onStand) p.onStand(b);
        break;
      }
    }
  }
  b.justLanded = b.onGround && !wasGround;
  return b;
}
