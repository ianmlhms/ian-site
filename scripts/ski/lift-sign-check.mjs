/* Node check (no browser): every lift name fits its station board, whole and in the right order (lifts.js fitSign).
 *   node scripts/ski/lift-sign-check.mjs     Exit code 1 on a failed check. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis.window || {};
globalThis.THREE = globalThis.window.THREE = new Proxy({}, { get: () => class {} });      // lifts.js makes scratch vectors when it loads
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'pb', 'ski');
const { fitSign } = await import(path.join(root, 'lifts.js'));
const { unpackResort } = await import(path.join(root, 'linepack.js'));

const GLYPH = 0.6;                       // a bold letter's mean width, in font sizes
const WIDTHS = [160, 260, 488];     // px: a narrow, a common and the widest board
const measure = (line, px) => line.length * GLYPH * px;
const squash = (s) => s.replace(/\s+/g, '');
let failed = 0, count = 0;
for (const rid of fs.readdirSync(path.join(root, 'data'))) {
  const file = path.join(root, 'data', rid, 'resort.json');
  if (!fs.existsSync(file)) continue;
  const names = new Set(unpackResort(JSON.parse(fs.readFileSync(file, 'utf8'))).lifts.map((l) => l.name).filter(Boolean));
  for (const name of names) for (const width of WIDTHS) {
    count++;
    const { lines, size } = fitSign(name, width, measure);
    const widest = Math.max(...lines.map((l) => measure(l, size)));
    if (widest > width || squash(lines.join('')) !== squash(name)) { failed++; console.log(`  FAIL ${rid} "${name}" on ${width} px: ${lines.join(' / ')} at ${size} px`); }
  }
}
console.log(`${failed ? '  FAIL' : '  ok  '} lift boards: ${count} fitted, ${failed} cropped or changed`);
process.exit(failed || !count ? 1 : 0);
