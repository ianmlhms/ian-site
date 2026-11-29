/* Piste edge poles: how many per resort, and how many stand INSIDE a corridor (owner, 29 Nov 2026: poles in the middle of the slopes).
 * node scripts/ski/pole-check.mjs [resort ...]       "before" = the old placement (every line, both edges, every 26 m), "after" = pole-place.js.
 * Exit 1 when any pole of the new placement stands inside another line's corridor, inside a regular/route piste's snow, or on a link / route. */
import fs from 'fs';
import { unpackResort } from '../../pb/ski/linepack.js';
import { placePoles } from '../../pb/ski/pole-place.js';

const root = new URL('../../pb/ski/data/', import.meta.url);
const names = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(root).filter((d) => fs.existsSync(new URL(`${d}/resort.json`, root)));
const CELL = 60, key = (i, j) => i * 65536 + j;

function measure(r, res) {
  const grid = new Map(), segs = [];
  r.network.forEach((line, li) => {
    if (line.a) return;
    const p = line.p;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const s = segs.length;
      segs.push([p[k], p[k + 1], p[k + 2], p[k + 3], line.w, li]);
      for (let i = Math.floor((Math.min(p[k], p[k + 2]) - line.w) / CELL); i <= Math.floor((Math.max(p[k], p[k + 2]) + line.w) / CELL); i++)
        for (let j = Math.floor((Math.min(p[k + 1], p[k + 3]) - line.w) / CELL); j <= Math.floor((Math.max(p[k + 1], p[k + 3]) + line.w) / CELL); j++) {
          const kk = key(i, j); let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(s);
        }
    }
  });
  const pg = new Map(), psegs = [];
  for (const p of r.pistes) {
    const L = p.line;
    for (let k = 0; k + 3 < L.length; k += 2) {
      const s = psegs.length;
      psegs.push([L[k], L[k + 1], L[k + 2], L[k + 3], p.hw || 12]);
      for (let i = Math.floor((Math.min(L[k], L[k + 2]) - 40) / CELL); i <= Math.floor((Math.max(L[k], L[k + 2]) + 40) / CELL); i++)
        for (let j = Math.floor((Math.min(L[k + 1], L[k + 3]) - 40) / CELL); j <= Math.floor((Math.max(L[k + 1], L[k + 3]) + 40) / CELL); j++) {
          const kk = key(i, j); let l = pg.get(kk); if (!l) pg.set(kk, (l = [])); l.push(s);
        }
    }
  }
  const dist = (s, x, z) => {
    const ax = s[0], az = s[1], dx = s[2] - ax, dz = s[3] - az, L2 = dx * dx + dz * dz;
    let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(ax + dx * t - x, az + dz * t - z);
  };
  let inNet = 0, inPiste = 0;
  for (let n = 0; n < res.line.length; n++) {
    const x = res.xz[n * 2], z = res.xz[n * 2 + 1], li = res.line[n];
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let a = false, b = false;
    for (const s of grid.get(key(ci, cj)) || []) { const q = segs[s]; if (q[5] !== li && dist(q, x, z) < q[4]) { a = true; break; } }
    for (const s of pg.get(key(ci, cj)) || []) { const q = psegs[s]; if (dist(q, x, z) < q[4] - 1.5) { b = true; break; } }
    if (a) inNet++;
    if (b) inPiste++;
  }
  return { total: res.line.length, inNet, inPiste };
}

let bad = 0;
const rows = [];
for (const name of names) {
  const r = unpackResort(JSON.parse(fs.readFileSync(new URL(`${name}/resort.json`, root))));
  const before = measure(r, placePoles(r, { mode: 'all' }));
  const res = placePoles(r);
  const after = measure(r, res);
  rows.push({ resort: name, before: before.total, 'before inside': before.inNet, 'before in piste': before.inPiste, after: after.total, 'after inside': after.inNet, 'after in piste': after.inPiste });
  bad += after.inNet + after.inPiste;
}
console.table(rows);
if (bad) { console.log(`FAIL: ${bad} poles inside another corridor`); process.exit(1); }
console.log('OK: 0 poles inside another corridor');
