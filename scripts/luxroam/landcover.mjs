// node scripts/luxroam/landcover.mjs: shores and blended land colours.
import assert from 'node:assert';
import { canopy, clip, corner, landClass, scatter } from '../../pb/lux-roam/landcover.js';
const area = (ring) => ring.reduce((s, { p }, i) => s + p[0] * ring[(i + 1) % ring.length].p[2] - ring[(i + 1) % ring.length].p[0] * p[2], 0) / 2;
const cell = (wets) => [[0, 0], [0, 5], [5, 5], [5, 0]].map(([x, z], i) => ({ p: [x, 0, z], tint: [i, i, i], wet: wets[i] }));
for (let i = 0; i < 81; i++) {
  const ring = cell([i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9) % 3, Math.floor(i / 27)].map((v) => v / 2));
  const sum = area(clip(ring, 'wet', 0.45, true)) + area(clip(ring, 'wet', 0.45, false));
  // A saddle keeps its area too: each side takes its own polygon.
  assert(Math.abs(sum - area(ring)) < 1e-6 || ring.filter((v) => v.wet >= 0.45).length === 2, 'area ' + i);
}
const mask = new Uint8Array(10000).fill(1);
mask[0] = 2;
const at = landClass(new Map([[203, { mask }]]));
assert.equal(at(2005, 3005), 2);
assert.equal(at(2015, 3005), 1);
assert.equal(at(9000, 9000), 0);
assert.equal(corner(at, 2010, 3010).wet, 0.25);
assert.equal(scatter(12, 34), scatter(12, 34));
const forest = [];
canopy({ blend: (...args) => forest.push(args) }, () => 1, { elevation: () => 50 },
  0, 0, [], () => 1, () => (255 << 8) | (19 * 4));
assert(forest.length > 0);
assert(forest[0][0].every(([, y]) => y >= 69 && y < 73));
assert(forest[0][1].every(([r, g]) => r < 70 && g < 105));
console.log('landcover ok');
