// Builds the Poki upload: dist/poki/ (the game files) and dist/treasure-rush-poki.zip
// with index.html at the root of the zip. No dependencies; runs on Windows, macOS and Linux.
//   npm run build:poki
// What it does on top of a plain copy:
//   - removes the home-screen manifest links (Poki's player handles fullscreen)
//   - removes the local test switches (?devads=1 simulated ads, ?pokiDebug=1) from js/core/poki.js
//   - checks that the only outside address the game loads is the Poki SDK
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'poki');
const zipPath = join(root, 'dist', 'treasure-rush-poki.zip');
const INCLUDE = ['index.html', 'css', 'js'];
const ALLOWED_URL = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';

function walk(p) {
  if (statSync(p).isDirectory()) return readdirSync(p).sort().flatMap((n) => walk(join(p, n)));
  return [p];
}

// Strip dev-only switches so the Poki build has no debug paths.
function transform(rel, text) {
  if (rel === 'js/core/poki.js') {
    const before = text;
    text = text.replace(/\/\/ \?devads=1[^\n]*\n/, '');
    text = text.replace(/const DEV_ADS = [^;]+;/, 'const DEV_ADS = false; // dev ads removed in the Poki build');
    text = text.replace(/\n\s*if \(\/\[\?&\]pokiDebug=1\/\.test\(location\.search\)\) safe\(\(\) => sdk\(\)\.setDebug\(true\)\);/, '');
    if (text === before || /devads=1|pokiDebug=1/.test(text)) throw new Error('Could not strip dev switches from js/core/poki.js');
  }
  if (rel === 'js/core/input.js') {
    const before = text;
    text = text.replace(/\n\s*\/\/ \?touch=1[^\n]*\n\s*const forceTouch = [^;]+;/, '\n    const forceTouch = false;');
    if (text === before || /touch=1/.test(text)) throw new Error('Could not strip the touch test switch from js/core/input.js');
  }
  if (rel === 'index.html') {
    // Poki's player owns fullscreen and installs, so drop the home-screen manifest and icon links.
    const before = text;
    text = text.replace(/\n\s*<!-- Home-screen install[^\n]*-->/, '');
    text = text.replace(/\n\s*<link rel="manifest"[^>]*>/, '');
    text = text.replace(/\n\s*<link rel="apple-touch-icon"[^>]*>/, '');
    if (text === before || /rel="manifest"|apple-touch-icon/.test(text)) throw new Error('Could not strip the manifest links from index.html');
  }
  return text;
}

rmSync(join(root, 'dist'), { recursive: true, force: true });
const files = [];
for (const top of INCLUDE) {
  for (const abs of walk(join(root, top))) {
    const rel = relative(root, abs).split(sep).join('/');
    let data = readFileSync(abs);
    if (/\.(html|css|js|mjs|json|svg|txt)$/.test(rel)) data = Buffer.from(transform(rel, data.toString('utf8')), 'utf8');
    const dest = join(out, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
    files.push({ rel, data });
  }
}

// Outside requests: Poki blocks them by default, so everything else must be bundled.
const urlProblems = [];
for (const f of files) {
  if (!/\.(html|css|js)$/.test(f.rel)) continue;
  const text = f.data.toString('utf8');
  for (const m of text.matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']|url\(\s*["']?(https?:\/\/[^)"']+)|import\s*\(?\s*["'](https?:\/\/[^"']+)["']|fetch\(\s*["'](https?:\/\/[^"']+)["']/g)) {
    const url = m[1] || m[2] || m[3] || m[4];
    if (url !== ALLOWED_URL) urlProblems.push(`${f.rel}: ${url}`);
  }
}
if (urlProblems.length) {
  console.error('Outside requests found (Poki blocks these):\n' + urlProblems.join('\n'));
  process.exit(1);
}

// ---- minimal zip writer (deflate) ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const parts = [], central = [];
let offset = 0;
const d = new Date();
const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
for (const f of files) {
  const name = Buffer.from(f.rel, 'utf8');
  const comp = deflateRawSync(f.data, { level: 9 });
  const crc = crc32(f.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(f.data.length, 22);
  local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
  parts.push(local, name, comp);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(8, 10); cen.writeUInt16LE(dosTime, 12); cen.writeUInt16LE(dosDate, 14);
  cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(f.data.length, 24);
  cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
  central.push(cen, name);
  offset += local.length + name.length + comp.length;
}
const cenSize = central.reduce((a, b) => a + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...parts, ...central, end]);
writeFileSync(zipPath, zip);

const raw = files.reduce((a, f) => a + f.data.length, 0);
console.log(`Poki build ready: ${files.length} files, ${(raw / 1024).toFixed(0)} KB unpacked, ${(zip.length / 1024).toFixed(0)} KB zipped.`);
console.log(`  folder: ${relative(root, out)}`);
console.log(`  zip:    ${relative(root, zipPath)}  (index.html at the root)`);
