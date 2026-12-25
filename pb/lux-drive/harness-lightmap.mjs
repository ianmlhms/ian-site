/* node pb/lux-drive/harness-lightmap.mjs - the light map of the street lamps (street-light-map.js) */
import assert from 'node:assert/strict';
import { LIGHT_MAP, paintLightMap, snapToTexel } from './street-light-map.js';
const { size, texel, radiusTall, heightMargin } = LIGHT_MAP, n = size * size;
const light = new Float32Array(n), weight = new Float32Array(n), foot = new Float32Array(n);
const cx = snapToTexel(5003.3), cz = snapToTexel(9001.7), x0 = cx - size * texel / 2, z0 = cz - size * texel / 2;
const at = (x, z) => Math.floor((z - z0) / texel) * size + Math.floor((x - x0) / texel);
const lamps = [{ x: cx, y: 300, z: cz, tall: true }, { x: cx + 100, y: 280, z: cz, tall: false }, { x: x0 - 3, y: 290, z: z0 - 3, tall: true }, { x: x0 - 500, y: 1, z: z0, tall: true }];
paintLightMap(lamps, cx, cz, 300, light, weight, foot);
assert(light[at(cx, cz)] > 0.5, 'bright under a lamp');
assert.equal(light[at(cx + radiusTall + 3, cz)], 0, 'dark beyond its reach');
assert(Math.abs(foot[at(cx, cz)]) < 0.1 && Math.abs(foot[at(cx + 100, cz)] + 20) < 0.1, 'the height of the nearest lamp');
assert(weight[at(cx + radiusTall + heightMargin - texel, cz)] > 0, 'the height reaches further than the light');
assert(light[0] > 0, 'a lamp just outside lights the corner');
assert(light.every((v) => v >= 0 && v < 1) && foot.every(Number.isFinite), 'in range');
const t = performance.now(); const many = Array.from({ length: 520 }, (_, i) => ({ x: cx + Math.sin(i) * 200, y: 300, z: cz + Math.cos(i * 1.7) * 200, tall: i % 2 === 0 }));
paintLightMap(many, cx, cz, 300, light, weight, foot);
console.log(`light map ok (520 lamps in ${(performance.now() - t).toFixed(1)} ms)`);
