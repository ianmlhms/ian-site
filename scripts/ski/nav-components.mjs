#!/usr/bin/env node
/* The strongly connected parts of a resort's navigation graph, by lifts (lift i -> lift j when a skier at i's bottom can reach j's bottom).
 *   node scripts/ski/nav-components.mjs <resort> [--json]
 * Prints every part (lifts + their stations) and which parts reach which (the arrows a transfer has to close). */
import { loadResort } from './nav-lib.mjs';

const rid = process.argv[2];
const R = loadResort(rid);
const { graph, lifts } = R;
const n = lifts.list.length;
const reach = lifts.list.map((l) => {
  const r = graph.reachableFrom({ x: l.bottom.x, z: l.bottom.z });
  return lifts.list.map((_, j) => Number.isFinite(r.dist[graph.liftNodes.bottom[j]]));
});
const comp = new Array(n).fill(-1);
let nc = 0;
for (let i = 0; i < n; i++) {
  if (comp[i] >= 0) continue;
  for (let j = 0; j < n; j++) if (comp[j] < 0 && reach[i][j] && reach[j][i]) comp[j] = nc;
  if (comp[i] < 0) comp[i] = nc;
  nc++;
}
const parts = [];
for (let c = 0; c < nc; c++) {
  const ids = comp.map((x, i) => (x === c ? i : -1)).filter((i) => i >= 0);
  parts.push({ c, lifts: ids.map((i) => { const q = lifts.list[i]; return { name: q.name, kind: q.kind, bx: Math.round(q.bottom.x), bz: Math.round(q.bottom.z), by: Math.round(q.bottom.y), tx: Math.round(q.top.x), tz: Math.round(q.top.z), ty: Math.round(q.top.y) }; }) });
}
const arrows = [];
for (let a = 0; a < nc; a++) for (let b = 0; b < nc; b++) {
  if (a === b) continue;
  const i = comp.indexOf(a), j = comp.indexOf(b);
  if (reach[i][j]) arrows.push(`${a}->${b}`);
}
if (process.argv.includes('--json')) { console.log(JSON.stringify({ parts, arrows })); process.exit(0); }
console.log(`${rid}: ${n} lifts, ${nc} parts; reaches: ${arrows.join(' ') || '-'}`);
for (const p of parts) console.log(` part ${p.c} (${p.lifts.length}): ${p.lifts.map((l) => l.name).join(', ')}`);
