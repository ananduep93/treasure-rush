// Minimal browser shims so the game modules can run in Node for automated tests.
// The 2D context is a Proxy that accepts every call and flags non-finite numbers,
// so a NaN position or size anywhere in the draw code is caught.
export const problems = [];
const seen = new Set();
function report(msg) {
  if (seen.has(msg)) return;
  seen.add(msg);
  problems.push(msg);
}

function makeGradient() {
  return {
    addColorStop(o, c) {
      if (!Number.isFinite(o) || o < 0 || o > 1) report(`addColorStop offset ${o}`);
      if (typeof c !== 'string' || /undefined|NaN|null/.test(c)) report(`addColorStop color ${c}`);
    },
  };
}

export function makeContext(canvas) {
  const state = { fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, globalCompositeOperation: 'source-over', font: '10px sans-serif', lineWidth: 1 };
  const target = {
    canvas,
    createLinearGradient: (...a) => { check('createLinearGradient', a); return makeGradient(); },
    createRadialGradient: (...a) => { check('createRadialGradient', a); return makeGradient(); },
    createPattern: () => ({}),
    measureText: (t) => ({ width: String(t).length * 8 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }),
    isPointInPath: () => false,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  const calls = { n: 0 };
  function check(name, args) {
    calls.n++;
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number' && !Number.isFinite(v)) report(`${name} arg ${i} = ${v}\n${new Error().stack.split('\n').slice(3, 6).join('\n')}`);
    }
    if (name === 'drawImage' && (!args[0] || typeof args[0] !== 'object')) report('drawImage with bad image');
  }
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k in state) return state[k];
      if (k === '__calls') return calls;
      return (...args) => check(String(k), args);
    },
    set(t, k, v) {
      if ((k === 'fillStyle' || k === 'strokeStyle') && (v === undefined || (typeof v === 'string' && /undefined|NaN/.test(v)))) report(`${k} = ${v}`);
      if ((k === 'globalAlpha' || k === 'lineWidth') && !Number.isFinite(v)) report(`${k} = ${v}`);
      state[k] = v;
      return true;
    },
  });
}

export function makeCanvasEl() {
  const c = { width: 300, height: 150, style: {} };
  let ctx = null;
  c.getContext = () => (ctx ||= makeContext(c));
  return c;
}

const store = new Map();
globalThis.window = globalThis;
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvasEl() : { style: {}, appendChild() {}, remove() {} }),
  body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {} } },
};
if (!globalThis.location) globalThis.location = { search: '' };
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
