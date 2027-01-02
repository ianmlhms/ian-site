// Adapt Lux Drive models at bake time to keep their builders, detailed data and
// colliders intact without shipping a second copy of the full source world.
import { hostert } from './church.mjs';
import fs from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { loadWorld } from '../luxdrive/world_node.mjs';
import { createLandmarks } from '../../pb/lux-drive/landmarks.js';
import { CAMPUS } from '../../pb/lux-drive/campus-data.js';
import { COURT_PIT, STREET_STRIP, TERRACE, YARD_LEVEL } from '../../pb/lux-drive/campus-laml.js';
import { STREET_LEVEL } from '../../pb/lux-drive/campus-street.js';
import { STAIR } from '../../pb/lux-drive/campus-lmrl.js';
import { surfaceBytes } from './surfaces.mjs';
const { data, ground, surface, field } = await loadWorld();
const all = createLandmarks({
  buildings: data.buildings,
  decks: ground.decks,
  ground: (x, z) => surface.height(x, z),
  roads: data.roads,
});
const dir = 'pb/lux-roam/data/';
const x0 = 32192,
  z0 = 66032,
  round = (v) => Math.round(v * 10) / 10;
const index = { models: [], walls: [], hide: [], decks: [], pits: [] };
// The old memorial anchor falls on a traffic lane. Use the monument point
// (OSM 7773018734) and take its elevation at the new location.
const memorial = all.list.find((m) => m.id === 'gelle-fra');
const mx = 37198.4 - x0 - 4970,
  mz = 75039.2 - z0 - 8985;
const my = surface.height(4970 + mx, 8985 + mz) - surface.height(4970, 8985);
for (let i = 0; i < memorial.soup.pos.length; i += 3) {
  memorial.soup.pos[i] += mx;
  memorial.soup.pos[i + 1] += my;
  memorial.soup.pos[i + 2] += mz;
}
memorial.bottom += my;
memorial.top += my;
memorial.bounds = memorial.bounds.map((v, i) => v + (i % 2 ? mz : mx));
const church = all.list.find((m) => m.id === 'oberanven-kierch');
Object.assign(church, hostert(x0, z0));
const foot = church.foot.map(([x, z]) => [round(x + x0), round(z + z0)]);
index.hide.push(foot);
foot.forEach((v, i) => index.walls.push([...v, ...foot[(i + 1) % foot.length], 0.3]));
for (const id of all.hiddenBuildings) {
  if (id === church.info.id) continue;
  const b = data.buildings[id];
  const ring = [];
  for (let i = 0; i < b.pts.length; i += 2) ring.push([round(b.pts[i] + x0), round(b.pts[i + 1] + z0)]);
  index.hide.push(ring);
}
for (const b of CAMPUS.buildings)
  for (const ring of b.outline) index.hide.push(ring.map(([x, z]) => [round(x + x0), round(z + z0)]));
// The sunken court of the Lycée Aline Mayrisch: a hole in the terrain, its floor and banks belong to the model.
const [px, pz, pX, pZ] = COURT_PIT.map((v, i) => round(v + (i % 2 ? z0 : x0)));
index.pits.push([px, pz, pX, pZ]);
for (const [a, b, A, B] of [COURT_PIT, TERRACE, STREET_STRIP, STAIR])
  index.hide.push([[a, b], [A, b], [A, B], [a, B]].map(([x, z]) => [round(x + x0), round(z + z0)]));
for (const w of all.walls) {
  if (w.levels || w.id.startsWith('oberanven')) continue;
  const x = x0 + (w.id === 'gelle-fra' ? mx : 0),
    z = z0 + (w.id === 'gelle-fra' ? mz : 0);
  index.walls.push([w.ax + x, w.az + z, w.bx + x, w.bz + z, w.r, w.y0, w.y1].map(round));
}
for (const f of all.footprints)
  index.decks.push([f.width, f.pts.map(([x, z]) => [round(x + x0), round(z + z0)])]);
let part = 0,
  buf = Buffer.alloc(0);
const write = () => {
  fs.writeFileSync(dir + 'capital' + part + '.bin', buf);
  part++;
  buf = Buffer.alloc(0);
};
for (const m of all.list) {
  const {
    id,
    bounds: [x, z, X, Z],
    soup,
  } = m;
  const bridge = ['pont-adolphe', 'pont-rouge', 'passerelle'].includes(id);
  const cx = (x + X) / 2,
    cz = (z + Z) / 2;
  const anchor = m === church ? 0 : surface.height(cx, cz);
  // One quantised position per triangle corner and one sRGB colour per face.
  // The local extent determines the scale to keep thin railings and fins.
  const low = [x, m.bottom, z],
    high = [X, m.top, Z],
    step = low.map((v, i) => Math.max(0.00001, (high[i] - v) / 65535));
  const raw = Buffer.alloc(soup.idx.length * 7);
  let pos = 0;
  for (let j = 0; j < soup.idx.length; j += 3) {
    for (let k = 0; k < 3; k++) {
      const off = soup.idx[j + k] * 3;
      for (let c = 0; c < 3; c++) {
        const v = Math.round((soup.pos[off + c] - low[c]) / step[c]);
        if (!Number.isFinite(v)) throw Error(id + ' invalid vertex');
        raw.writeUInt16LE(v, pos);
        pos += 2;
      }
    }
    for (let c = 0; c < 3; c++) raw[pos++] = Math.min(255, Math.round(soup.col[soup.idx[j] * 3 + c] * 255));
  }
  const surfaced = soup.mats.some(Boolean);
  const bytes = gzipSync(surfaced ? Buffer.concat([raw, surfaceBytes(soup)]) : raw, { level: 9 });
  if (bytes.length > 1500000) throw Error(id + ' too large');
  if (buf.length + bytes.length > 1450000) write();
  const rec = {
    id,
    x: round(cx + x0),
    z: round(cz + z0),
    radius: round(Math.hypot(X - x, Z - z) / 2),
    anchor: round(anchor),
    bridge,
    low: [x + x0, m.bottom, z + z0],
    step,
    range: [part, buf.length, bytes.length],
    triangles: soup.triangleCount,
    ...(surfaced && { surfaced }),
  };
  if (bridge) {
    const w = all.walls.find((w) => w.id.startsWith(id) && w.levels);
    if (w) rec.profile = [w.ax + x0, w.az + z0, w.bx + x0, w.bz + z0, w.levels.map(round)];
  }
  index.models.push(rec);
  buf = Buffer.concat([buf, bytes]);
  console.log(id, rec.triangles, bytes.length, rec.profile?.[4][0] || anchor);
}
write();
// The valley and plateau must keep the original vertical datum around the landmarks.
// A 6 m crop plus shared graph-node samples costs less than a single region pack.
// The street behind the school runs level at the foot of its wall: the survey smoothed the wall into a bank.
const inStreet = (x, z) =>
  (z > TERRACE[1] && z <= TERRACE[3] - 1 && x > TERRACE[0] + 6 && x < TERRACE[2] - 6) ||
  (z > TERRACE[3] - 1 && z < STREET_STRIP[3] + 8 && x > STREET_STRIP[0] - 6 && x < STREET_STRIP[2] + (z > TERRACE[3] + 3 ? 24 : 0));
const grid = { x: 34900, z: 72400, step: 6, width: 851, height: 721 };
const raw = Buffer.alloc(grid.width * grid.height * 2);
for (let j = 0; j < grid.height; j++) {
  let prev = 0;
  for (let i = 0; i < grid.width; i++) {
    const X = grid.x + grid.step * i, Z = grid.z + grid.step * j;
    // The survey measured the floor of the court, the yard runs level to its edge.
    const atCourt = X > px - 2 * grid.step && X < pX + grid.step && Z > pz - grid.step && Z < pZ + 3;
    const h = Math.round((atCourt ? YARD_LEVEL : inStreet(X - x0, Z - z0) ? STREET_LEVEL : field.baseHeight(X - x0, Z - z0)) * 10);
    raw.writeInt16LE(h - prev, 2 * (j * grid.width + i));
    prev = h;
  }
}
const manifest = JSON.parse(fs.readFileSync(dir + 'world.json'));
const graph = gunzipSync(Buffer.concat(manifest.graph.map((f) => fs.readFileSync(dir + f))));
const count = graph.readUInt32LE(0),
  edges = graph.readUInt32LE(4),
  exclude = new Set(),
  nodes = [];
for (let i = 0, k = 8 + count * 11; i < edges; i++, k += 15)
  if (graph[k + 10] & 96) {
    exclude.add(graph.readUInt32LE(k));
    exclude.add(graph.readUInt32LE(k + 4));
  }
for (let i = 0, k = 8; i < count; i++, k += 11) {
  const x = graph.readInt32LE(k) / 10,
    z = graph.readInt32LE(k + 4) / 10;
  if (x < grid.x || z < grid.z || x > grid.x + 5100 || z > grid.z + 4320 || exclude.has(i)) continue;
  nodes.push([i, surface.height(x - x0, z - z0)]);
}
const controls = Buffer.alloc(nodes.length * 6);
for (let i = 0; i < nodes.length; i++) {
  controls.writeUInt32LE(nodes[i][0], 6 * i);
  controls.writeInt16LE(Math.round(nodes[i][1] * 10), 6 * i + 4);
}
const bytes = gzipSync(Buffer.concat([raw, controls]));
if (bytes.length > 1500000) throw Error('Capital terrain too large');
fs.writeFileSync(dir + 'valley.bin', bytes);
index.grid = grid;
index.parts = part;
console.log('valley', bytes.length, 'nodes', nodes.length);
fs.writeFileSync(dir + 'capital.json', JSON.stringify(index));
console.log('city packs', part, 'walls', index.walls.length, 'replacement footprints', index.hide.length);
