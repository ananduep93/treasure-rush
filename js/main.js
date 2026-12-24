// Entry point.
import { Game } from './game.js';

function start() {
  const game = new Game();
  /* dev:start */
  window.__treasureRush = game; // handy for debugging in the console
  /* dev:end */
  game.boot();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
