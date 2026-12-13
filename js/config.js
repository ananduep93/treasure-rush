// Global tuning constants. World units are logical pixels in a 1280x720 view.
export const VIEW_W = 1280;
export const VIEW_H = 720;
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
  coyote: 0.1,
  jumpBuffer: 0.13,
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

export const LEVEL_COUNT = 8;
