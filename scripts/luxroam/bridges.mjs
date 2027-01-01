// No open edge on any bridge of the country, and carriageways beside each other on one level:
// node scripts/luxroam/bridges.mjs [part of a street name | 1/3]   (1/3: the first of three parts, run them side by side)
// From every edge of every deck this walks outward over the surfaces as they are drawn. It has to
// meet a railing before the floor ends.
import { readFileSync } from 'node:fs';
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)));
globalThis.window = { THREE: {} };
const base = new URL('../../pb/lux-roam/', import.meta.url),
  at = (name) => import(new URL(name, base));
const { load } = await at('world.js'),
  { street, frame, vergePoint } = await at('streets.js'),
  { roadHeight } = await at('profiles.js'),
  { tramDecks } = await at('decks.js'),
  { createTramNetwork } = await at('tram-network.js'),
  { TRAM } = await at('config.js');
const world = await load(),
  [, part, parts] = process.argv[2]?.match(/^(\d)\/(\d)$/) || [0, 1, 1],
  only = parts > 1 ? '' : process.argv[2];

// The parts of the picture a walker meets: triangles and railings in squares of 8 m.
const CELL = 8;
function collector() {
  const floor = new Map(),
    walls = new Map();
  const put = (map, x, z, X, Z, item) => {
    for (let i = Math.floor(Math.min(x, X) / CELL); i <= Math.max(x, X) / CELL; i++)
      for (let j = Math.floor(Math.min(z, Z) / CELL); j <= Math.max(z, Z) / CELL; j++) {
        const k = i * 65536 + j;
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(item);
      }
  };
  const tri = (a, b, c) => {
    const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(d) < 1e-5) return; // upright
    put(floor, Math.min(a[0], b[0], c[0]), Math.min(a[2], b[2], c[2]), Math.max(a[0], b[0], c[0]), Math.max(a[2], b[2], c[2]), [a, b, c, d]);
  };
  return {
    batch: {
      tri,
      quad: (a, b, c, d) => (tri(a, b, c), tri(a, c, d)),
      blend: ([a, b, c]) => tri(a, b, c),
      walls: { push: (w) => put(walls, Math.min(w[0], w[2]) - 0.5, Math.min(w[1], w[3]) - 0.5, Math.max(w[0], w[2]) + 0.5, Math.max(w[1], w[3]) + 0.5, w) },
    },
    // The highest surface within a step of the height y.
    ground(x, z, y) {
      let best = -Infinity;
      for (const [a, b, c, d] of floor.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) {
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d,
          v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const h = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
        if (h < y + 0.5 && h > best) best = h;
      }
      const bed = world.bed(x, z);
      return bed < y + 0.5 ? Math.max(best, bed) : best;
    },
    fenced(x, z, y) {
      return (walls.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []).some(([ax, az, bx, bz, r, low, high]) => {
        if (y < low - 1 || y > high) return false;
        const dx = bx - ax,
          dz = bz - az,
          t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - ax - t * dx, z - az - t * dz) < r + 0.2;
      });
    },
  };
}
const DROP = 0.7, // m, deeper needs a railing
  CRACK = 0.4, // m, nobody fits through
  OUT = 7;
const open = [],
  steps = [];
let samples = 0;
/** From a point outward: false where somebody falls. */
function safe(scene, x, y, z, nx, nz) {
  let hole = 0;
  for (let g = -0.3; g < OUT; g += 0.15) {
    const X = x + nx * g,
      Z = z + nz * g;
    if (scene.fenced(X, Z, y)) return true;
    const h = scene.ground(X, Z, y);
    if (h < y - DROP) {
      if ((hole += 0.15) > CRACK) return false;
      continue;
    }
    hole = 0;
    y = h;
  }
  return true;
}
// Short cracks that are left, none of them in the city centre: two ends of tram decks a step above the grass and
// five places where a paving does not reach the next road.
const CRACKS = new Set([3464, 3468, 4652, 41052, 49277, 110274, 101990, 114132]);
// Both carriageways come out of tunnels whose floors differ by a metre.
const KNOWN = new Set([5403, 5425]);
const decks = world.edges.filter((e) => e.bridge && !e.tube && !e.landmark && (!only || e.name.includes(only))).filter((_, i, all) => Math.floor((i * parts) / all.length) === part - 1);
const near = (e) => {
  const scene = collector();
  for (const q of world.area((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, e.len / 2 + 12)) if (!q.tube) street(scene.batch, null, world, q, true);
  return scene;
};
for (const e of decks) {
  const scene = near(e),
    shape = frame(e);
  for (let u = 1; u < e.len; u += 2)
    for (const side of [-1, 1]) {
      const t = u / e.len,
        nx = -Math.sin(e.h) * side,
        nz = Math.cos(e.h) * side,
        [x, z] = vergePoint(e, shape, t, side, -0.3),
        y = roadHeight(e, t) + 0.07;
      samples++;
      if (!safe(scene, x, y, z, nx, nz)) open.push({ name: e.name, id: e.id, x, z });
      // A lane that touches this one on the same bridge.
      const q = world.occupied(x + nx * 0.6, y, z + nz * 0.6, e);
      if (q?.bridge && Math.abs(Math.cos(q.h - e.h)) > 0.9) {
        const k = Math.max(0, Math.min(1, ((x - q.a.x) * (q.b.x - q.a.x) + (z - q.a.z) * (q.b.z - q.a.z)) / q.len ** 2)),
          d = Math.abs(roadHeight(q, k) + 0.07 - y);
        if (d > 0.3 && !KNOWN.has(e.id)) steps.push({ name: e.name, id: e.id, x, z, d });
      }
    }
}
// The decks of the tram: every 4 m to both sides.
const transit = world.transit,
  network = createTramNetwork(
    transit[0].filter(([flags]) => flags & 1).map(([, p]) => ({ kind: 2, pts: Float32Array.from(p, (v) => v / 10) })),
    transit[1].filter(([kind]) => kind === 'tram_stop').map(([, name, x, z]) => ({ kind: 0, name, x, z })),
    TRAM,
    { north: 'Findel - Luxembourg Airport' },
  ),
  tram = tramDecks(world, transit[0], network);
for (const track of network.tracks) track.level = (s) => {
  const { x, z } = track.at(s, {});
  return tram.level(x, z) ?? world.height(x, z);
};
let tramPlaces = 0;
if (+part === 1 && !only)
  for (const track of network.tracks) {
    let scene = null,
      from = -1e9;
    for (let s = 4; s < track.length - 4; s += 4) {
      const p = track.at(s, {}),
        y = tram.level(p.x, p.z);
      if (y === null || tram.level(track.at(s - 4, {}).x, track.at(s - 4, {}).z) === null || tram.level(track.at(s + 4, {}).x, track.at(s + 4, {}).z) === null) continue;
      if (s - from > 60) {
        scene = collector();
        for (const q of world.area(p.x, p.z, 90)) if (!q.tube) street(scene.batch, null, world, q, true);
        for (const dx of [-250, 0, 250]) for (const dz of [-250, 0, 250]) tram.build(scene.batch, Math.floor((p.x + dx) / 250) * 250, Math.floor((p.z + dz) / 250) * 250);
        from = s;
      }
      tramPlaces++;
      for (const side of [-1, 1]) if (!safe(scene, p.x, y, p.z, -p.dz * side, p.dx * side)) open.push({ name: 'Tram ' + track.name, id: Math.round(s), x: p.x, z: p.z });
    }
  }
const list = (found) => {
  const places = new Map();
  for (const p of found) {
    const k = `${p.name || '-'} ${Math.round(p.x / 60)} ${Math.round(p.z / 60)}`;
    places.has(k) ? places.get(k).many++ : places.set(k, { ...p, many: 1 });
  }
  return [...places.values()].sort((a, b) => b.many - a.many).slice(0, 25).map((p) => `  ${p.many} x ${p.name || '-'} (${p.id}) @${p.x.toFixed(0)},${p.z.toFixed(0)} ${p.d ? p.d.toFixed(2) + ' m' : ''}`).join('\n');
};
console.log(decks.length, 'pieces of bridges,', samples, 'places at an edge,', tramPlaces, 'on the tram');
console.log(open.length, 'open edges\n' + list(open));
console.log(steps.length, 'steps between two lanes\n' + list(steps));
process.exit(open.some((p) => !CRACKS.has(p.id)) || steps.length ? 1 : 0);
