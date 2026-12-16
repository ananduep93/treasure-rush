// Persistent progress in localStorage (falls back to memory if storage is blocked).
import { LEVEL_COUNT } from '../config.js';

const KEY = 'treasure-rush-save-v1';

function defaults() {
  return {
    version: 1,
    unlocked: 1,
    coins: 0,
    levels: {}, // index -> { best, stars, secrets: [], relic, gems }
    upgrades: { hearts: 0, power: 0, rate: 0 },
    settings: { music: 0.55, sfx: 0.8, quality: 'auto', shake: true, autofire: true, touchSize: 'xl', controlsV: 2 },
  };
}

let memory = null;

export function loadSave() {
  let data = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) data = JSON.parse(raw);
  } catch (e) {
    data = memory;
  }
  const d = defaults();
  if (!data || typeof data !== 'object') return d;
  // merge to tolerate older or partial saves
  const settings = { ...d.settings, ...(data.settings || {}) };
  // Dec 2026: phone buttons default to Extra large. Saves from before get it once; a later
  // choice in Settings sticks.
  if (settings.controlsV !== 2) { settings.touchSize = 'xl'; settings.controlsV = 2; }
  const levels = data.levels && typeof data.levels === 'object' ? data.levels : {};
  // The level after the furthest one finished is always open. This also opens level 9 for
  // saves that finished level 8 back when the game had only eight levels.
  let done = 0;
  for (const k of Object.keys(levels)) if (levels[k] && /^\d+$/.test(k)) done = Math.max(done, (k | 0) + 2);
  return {
    ...d,
    ...data,
    upgrades: { ...d.upgrades, ...(data.upgrades || {}) },
    settings,
    levels,
    unlocked: Math.max(1, Math.min(LEVEL_COUNT, Math.max(data.unlocked | 0 || 1, done))),
    coins: Math.max(0, data.coins | 0),
  };
}

export function writeSave(save) {
  memory = save;
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch (e) {
    /* storage unavailable: keep in memory for this session */
  }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  memory = null;
  return defaults();
}
