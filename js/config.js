// Global tuning constants. World units are logical pixels. The view is always 720 tall;
// its width follows the screen shape (from 4:3 up to about 20:9) so phones and wide
// laptop windows are filled edge to edge instead of letterboxed.
export let VIEW_W = 1280;
export const VIEW_H = 720;
export const VIEW_MIN_W = 960; // 4:3
export const VIEW_MAX_W = 1600; // ~20:9
// With the phone control bar on, the space above it is much wider than 20:9, so the view may
// widen further (showing more of the level) instead of leaving empty bars at the sides.
export const VIEW_BAR_MAX_W = 2560;
export function setViewWidth(w) { VIEW_W = w; }
export const TILE = 48;

export const GRAVITY = 2300;
export const MAX_FALL = 1350;

export const PLAYER = {
  w: 28,
  h: 64,
  runSpeed: 340,
  accelGround: 3000,
  accelAir: 1900,
  friction: 2800,
  jumpVel: 860,
  jumpCut: 0.45,
  coyote: 0.12,
  jumpBuffer: 0.16,
  minJumpTime: 0.07, // a tap is never cut shorter than this
  minJumpTimeTouch: 0.17,
  invuln: 1.25,
  baseHearts: 4,
  energyMax: 100,
  shotCost: 8,
  energyRegen: 46,
  regenDelay: 0.35,
  overheatTime: 1.1,
  baseFireDelay: 0.17,
  boltSpeed: 1150,
  boltLife: 0.75,
};

// Armory upgrades: [cost per level], effect per level.
export const UPGRADES = {
  hearts: { name: 'Vitality', desc: '+1 max heart', costs: [150, 400, 900], max: 3 },
  power: { name: 'Spark Core', desc: '+25% blaster damage', costs: [120, 350, 800], max: 3 },
  rate: { name: 'Rapid Coil', desc: 'Faster fire rate', costs: [100, 300, 700], max: 3 },
};

export const SCORE = {
  coin: 10,
  gem: 250,
  relic: 1000,
  enemy: 100,
  elite: 500,
  secret: 500,
  chest: 2000,
};

export const LEVEL_COUNT = 20;
