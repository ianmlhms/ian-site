#!/usr/bin/env node
/* Check the detailed far terrain against each resort's own elevation data. No browser required.
 * node scripts/ski/ridge-check.mjs [resort ...] */
import assert from 'node:assert/strict';
import { ALL, loadResort } from './nav-lib.mjs';
import { QUADTREE, QUALITY } from '../../pb/ski/config.js';
import { selectTiles, setRoot } from '../../pb/ski/quadtree.js';
import { buildTileMesh, computeTileNodes, meshHeightAt } from '../../pb/ski/tile-mesh.js';
import { ridgeTile, refineRidges } from '../../pb/ski/ridge-mesh.js';

const n = QUADTREE.cells, skirt = 4 * n * 4 * 3;
// In the top surface every internal edge must appear exactly twice, with opposite winding.
// The only single edges must be the original perimeter segments, still shared with the skirt.
function checkTile(old, tile) {
  const { indices, positions: p, vertexCount: v, step } = tile;
  assert.deepEqual(indices.subarray(-skirt), old.indices.subarray(-skirt));
  assert.deepEqual(p.subarray(0, old.positions.length), old.positions);
  for (const a of [tile.positions, tile.normals, tile.info, tile.extra]) assert(a.every(Number.isFinite));
  const edges = new Set();
  function edge(a, b) {
    if (!edges.delete(b * v + a)) {
      assert(!edges.has(a * v + b));
      edges.add(a * v + b);
    }
  }
  let twiceArea = 0;
  for (let k = 0; k < indices.length - skirt; k += 3) {
    const a = indices[k], b = indices[k + 1], c = indices[k + 2];
    assert(a < v && b < v && c < v);
    const x = p[3 * a], z = p[3 * a + 2];
    const cross = (p[3 * b + 2] - z) * (p[3 * c] - x) - (p[3 * c + 2] - z) * (p[3 * b] - x);
    assert(cross > 0);
    twiceArea += cross;
    edge(a, b); edge(b, c); edge(c, a);
  }
  assert.equal(twiceArea, 2 * tile.size ** 2);
  assert.equal(edges.size, 4 * n);
  for (const key of edges) {
    const a = Math.floor(key / v), b = key % v;
    assert(a < old.gridVertexCount && b < old.gridVertexCount);
    assert.equal(Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 2] - p[b * 3 + 2]), step);
  }
}

for (const rid of process.argv.length > 2 ? process.argv.slice(2) : ALL) {
  const { field, resort } = loadResort(rid, { tiles: true });
  setRoot(resort.width, resort.depth);
  const { leaves, split } = selectTiles(resort.width / 2, resort.depth / 2, { maxDistance: QUALITY.high.far });
  let tiles = 0, added = 0, oldError = 0, newError = 0;
  for (const leaf of leaves) {
    if (!ridgeTile(leaf.step)) continue;
    const base = buildTileMesh(leaf, computeTileNodes(leaf, null, field), split, field);
    const detailed = refineRidges(base, field);
    checkTile(base, detailed);
    tiles++;
    const p = detailed.positions;
    for (let i = base.vertexCount * 3; i < p.length; i += 3) {
      const x = leaf.x0 + p[i], z = leaf.z0 + p[i + 2], h = field.baseHeight(x, z);
      oldError += Math.abs(h - meshHeightAt(base, x, z));
      newError += Math.abs(h - p[i + 1]);
      added++;
    }
  }
  assert(added && oldError > newError && newError / added < 0.001);
  console.log(`${rid} OK · ${tiles} tiles, ${added} new points, mean elevation error there ${(oldError / added).toFixed(2)} m → <1 mm`);
}
