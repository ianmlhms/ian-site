// Self-check of the turn bans: node scripts/luxroam/turns.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(url)));
const { load, route, other, distance } = await import('../../pb/lux-roam/world.js');

// A small town: from 0 over 1 to 3, the direct turn at 1 is closed, the way round is 2.
const n = [0, 1, 2, 3].map((i) => ({ i, x: i * 10, z: i === 2 ? 30 : 0, y: 0, out: [] }));
const town = { nodes: n, bans: new Map() };
for (const [a, b] of [[0, 1], [1, 3], [0, 2], [2, 3]]) {
  const e = { a: n[a], b: n[b], len: distance(n[a], n[b]), limit: 50 };
  n[a].out.push(e);
  n[b].out.push(e);
}
const ids = (path) => path.map((q) => q.i).join();
assert.equal(ids(route(town, n[0], n[3])), '0,1,3');
const closed = { ...town, bans: new Map([[1, new Set([0 * 4 + 3])]]) };
assert.equal(ids(route(closed, n[0], n[3])), '0,2,3');

const world = await load();
const names = Object.keys(world.places).filter((_, i) => i % 9 === 0);
let broken = 0, longer = 0, worst = 0, time = 0;
const metres = (path) => path.slice(1).reduce((s, b, i) => s + path[i].out.find((e) => other(e, path[i]) === b).len, 0);
for (let i = 0; i < names.length; i++) {
  const a = world.places[names[i]], b = world.places[names[(i * 37 + 11) % names.length]];
  if (a === b) continue;
  const t = performance.now(), path = route(world, a, b);
  time = Math.max(time, performance.now() - t);
  const free = route({ ...world, bans: new Map() }, a, b);
  for (let k = 1; k + 1 < path.length; k++)
    if (world.bans.get(path[k].i)?.has(path[k - 1].i * world.nodes.length + path[k + 1].i)) broken++;
  const extra = metres(path) - metres(free);
  if (extra > 1) longer++;
  worst = Math.max(worst, extra);
}
console.log(names.length, 'routes, banned turns taken', broken, ', longer', longer, 'by up to', Math.round(worst), 'm, slowest', Math.round(time), 'ms');
assert(broken <= 2);
