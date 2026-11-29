#!/usr/bin/env node
/* Orphan check (29 Nov 2026): resort.network ways that belong to NO piste of the game (OSM ways clipped at the box edge, leftovers of
 * removed pistes, duplicates). The painted map skips them (pb/ski/map.js pisteNear: ORPHAN_M / ORPHAN_SHARE below are the SAME numbers
 * and the same 30 m cell test); the 3D game must not groom, pole, net or label them either.
 *   node scripts/ski/orphan-check.mjs [resort ...] [--json] [--painted]
 * Lists per resort the orphan ways with length; exit 1 when any is left. --json prints { rid: [network index, ...] } (prune_orphans.py).
 * A ski route (src.route, not a link) counts as a piste here (the game plays it and grooms its ways); --painted = the painted map's
 * stricter test where routes do not count (they are drawn dashed from their own line there). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '../../pb/ski/data');
const { unpackLine } = await import(path.resolve(here, '../../pb/ski/linepack.js'));

export const ORPHAN_M = 30, ORPHAN_SHARE = 0.5;
const key = (i, j) => i * 100003 + j;

export function findOrphans(resort, { painted = false } = {}) {
  const cells = new Set();
  for (const p of resort.pistes) {
    if (painted && p.route && !p.link) continue;
    const L = p.line || unpackLine(p.lz);
    for (let i = 0; i < L.length; i += 2) {
      const ci = Math.floor(L[i] / ORPHAN_M), cj = Math.floor(L[i + 1] / ORPHAN_M);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add(key(ci + a, cj + b));
    }
  }
  const out = [];
  resort.network.forEach((q, index) => {
    if (q.a) return;
    const pts = q.p || unpackLine(q.pz);
    let near = 0, len = 0;
    for (let i = 0; i < pts.length; i += 2) {
      if (cells.has(key(Math.floor(pts[i] / ORPHAN_M), Math.floor(pts[i + 1] / ORPHAN_M)))) near++;
      if (i) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    }
    if (near < ORPHAN_SHARE * (pts.length / 2)) out.push({ index, d: q.d, len, n: pts.length / 2, x: pts[0], z: pts[1] });
  });
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const painted = args.includes('--painted'), json = args.includes('--json');
  const want = args.filter((a) => !a.startsWith('--'));
  const rids = want.length ? want : fs.readdirSync(dataDir).filter((d) => fs.existsSync(path.join(dataDir, d, 'resort.json'))).sort();
  const res = {};
  let total = 0, totalLen = 0;
  for (const rid of rids) {
    const resort = JSON.parse(fs.readFileSync(path.join(dataDir, rid, 'resort.json'), 'utf8'));
    const o = findOrphans(resort, { painted });
    res[rid] = o.map((x) => x.index);
    const km = o.reduce((s, x) => s + x.len, 0) / 1000;
    total += o.length; totalLen += km;
    if (!json) {
      console.log(`${rid.padEnd(10)} ${String(o.length).padStart(3)} orphan ways  ${km.toFixed(2).padStart(6)} km  (network ${resort.network.filter((n) => !n.a).length} lines)`);
      for (const x of o) console.log(`    #${x.index} ${x.d} ${Math.round(x.len)} m ${x.n} pts at ${Math.round(x.x)},${Math.round(x.z)}`);
    }
  }
  if (json) console.log(JSON.stringify(res));
  else console.log(total ? `FAIL: ${total} orphan ways, ${totalLen.toFixed(2)} km` : 'PASS: 0 orphan ways in all resorts');
  process.exit(total ? 1 : 0);
}
