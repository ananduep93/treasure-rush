// Entry point.
import { Game } from './game.js';

function start() {
  const game = new Game();
  window.__treasureRush = game; // handy for debugging in the console
  game.boot();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
