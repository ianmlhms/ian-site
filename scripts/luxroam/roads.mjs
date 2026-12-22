// The compact road store against a plain reading of the map file: every road,
// the roads that leave a node, and the 50 m grid.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)));
const base = new URL('../../pb/lux-roam/', import.meta.url);
const { load } = await import(new URL('world.js', base));
const world = await load();
const names = JSON.parse(readFileSync(new URL('data/world.json', base))).graph;
const raw = gunzipSync(Buffer.concat(names.map((n) => readFileSync(new URL('data/' + n, base)))));
const count = raw.readUInt32LE(0),
  size = raw.readUInt32LE(4);
const pieces = Map.groupBy(world.edges, (e) => e.mapped),
  leaving = world.nodes.map(() => []);
let missing = 0;
for (let i = 0; i < size; i++) {
  const p = 8 + count * 11 + i * 15,
    parts = pieces.get(i);
  if (!parts) {
    missing++;
    continue;
  }
  assert.equal(parts[0].a.i, raw.readUInt32LE(p));
  assert.equal(parts.at(-1).b.i, raw.readUInt32LE(p + 4));
  for (const e of parts) {
    assert.equal(e.w, raw[p + 8] / 20);
    assert.equal(e.limit, raw[p + 9]);
    assert.equal(e.kind + e.one + e.bridge + e.tube, raw[p + 10] & 127);
    assert.equal(e.lanes, raw[p + 14]);
  }
}
for (const e of world.edges) {
  leaving[e.a.i].push(e);
  if (!e.one) leaving[e.b.i].push(e);
}
world.nodes.forEach((n, i) => {
  assert.equal(n.i, i);
  assert(n.out.length === leaving[i].length && n.out.every((e, k) => e === leaving[i][k]));
});
for (let i = 0; i < world.edges.length; i += 97) {
  const e = world.edges[i];
  assert(world.area((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, 1).includes(e), 'grid ' + e.id);
}
assert(missing < 100);
console.log(world.nodes.length, 'nodes', world.edges.length, 'roads match,', missing, 'without length');
