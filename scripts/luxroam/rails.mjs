// Longitudinal profiles for the railway, solved together with the roads it
// crosses. OSM only says which line is on top. Run after sites.py on the
// shipped graph (node scripts/luxroam/rails.mjs), then regions.py is not needed.
// Output: a height per track point and the moved road nodes, in transit.bin.
import fs from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

const dir = new URL('../../pb/lux-roam/data/', import.meta.url);
const file = new URL('transit.bin', dir);
const [tracks, stops, crossings, platforms] = JSON.parse(gunzipSync(fs.readFileSync(file)));
for (const t of tracks) t.length = 2;
const plain = gzipSync(JSON.stringify([tracks, stops, crossings, platforms]));
globalThis.fetch = async (url) =>
  new Response(String(url).endsWith('/transit.bin') ? plain : fs.readFileSync(new URL(url)));
const { load } = await import('../../pb/lux-roam/world.js');
const { roadHeight } = await import('../../pb/lux-roam/profiles.js');
const { roundabouts } = await import('../../pb/lux-roam/roundabouts.js');
const world = await load();

const STEP = 35, // m between profile points
  OVER = 6.3, // rail deck above the road below: 4.6 m clear + the deck
  UNDER = 7, // road above the rail: the catenary, then the deck
  TUBE = 5.6, // rail at grade above a road tunnel
  GRADE = 0.025;
const pts = new Map(),
  P = [],
  segs = [];
function node(x, z) {
  const k = x + ',' + z;
  if (!pts.has(k)) {
    pts.set(k, P.length);
    P.push({ x: x / 10, z: z / 10, near: [], bridge: 0, plain: 0 });
  }
  return pts.get(k);
}
for (const t of tracks) {
  const [flags, p] = t;
  if (flags & 5) continue;
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) {
    const [x, z, X, Z] = p.slice(i - 2, i + 2),
      n = Math.ceil(Math.hypot(X - x, Z - z) / (STEP * 10));
    for (let k = 1; k <= n; k++) out.push(Math.round(x + ((X - x) * k) / n), Math.round(z + ((Z - z) * k) / n));
  }
  t[1] = out;
  t.ids = [];
  for (let i = 0; i < out.length; i += 2) {
    const id = node(out[i], out[i + 1]);
    if (t.ids.at(-1) !== id && t.ids.length) {
      const a = t.ids.at(-1);
      segs.push({ a, b: id, len: Math.hypot(P[a].x - P[id].x, P[a].z - P[id].z), flags });
      P[a].near.push(id);
      P[id].near.push(a);
    }
    P[id][flags & 2 ? 'bridge' : 'plain']++;
    t.ids.push(id);
  }
}
for (const p of P) p.y = world.elevation(p.x, p.z) + 0.25;
// Only the ends of a viaduct touch the ground.
const span = (p) => p.bridge && !p.plain;
const smooth = (n, only) => {
  for (let k = 0; k < n; k++) {
    const next = P.map((p) =>
      p.near.length > 1 && (!only || only(p)) ? p.near.reduce((s, i) => s + P[i].y, p.y) / (p.near.length + 1) : p.y,
    );
    P.forEach((p, i) => (p.y = next[i]));
  }
};
smooth(400, span);
smooth(30);
// Parallel tracks lie on one formation.
const grid = new Map(),
  cell = (x, z) => Math.floor(x / 20) * 8192 + Math.floor(z / 20);
P.forEach((p, i) => {
  const k = cell(p.x, p.z);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
});
const pairs = [];
P.forEach((p, i) => {
  for (let dx = -20; dx <= 20; dx += 20)
    for (let dz = -20; dz <= 20; dz += 20)
      for (const j of grid.get(cell(p.x + dx, p.z + dz)) || [])
        if (j > i && !span(p) === !span(P[j]) && Math.hypot(P[j].x - p.x, P[j].z - p.z) < 13) pairs.push([p, P[j]]);
});
// Every place where a track and a carriageway cross.
const cross = [],
  touched = new Set();
function meet(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax,
    rz = bz - az,
    sx = dx - cx,
    sz = dz - cz,
    d = rx * sz - rz * sx;
  if (Math.abs(d) < 1e-6) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / d,
    u = ((cx - ax) * rz - (cz - az) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
for (const s of segs) {
  const a = P[s.a],
    b = P[s.b];
  for (const e of world.area((a.x + b.x) / 2, (a.z + b.z) / 2, s.len / 2 + 5)) {
    const hit = meet(a.x, a.z, b.x, b.z, e.a.x, e.a.z, e.b.x, e.b.z);
    if (!hit) continue;
    const kind = s.flags & 2 ? 'over' : e.bridge ? 'under' : e.tube ? 'tube' : 'level';
    cross.push({ a, b, e, t: hit[0], u: hit[1], kind });
    touched.add(e.a).add(e.b);
  }
}
// The roads around a crossing may move, at most this far along the network.
const reach = new Map([...touched].map((n) => [n, 0])),
  queue = [...touched],
  edges = new Set(),
  arms = new Map();
for (const e of world.edges)
  for (const n of [e.a, e.b]) {
    if (!arms.has(n)) arms.set(n, []);
    arms.get(n).push(e);
  }
while (queue.length) {
  const n = queue.shift();
  for (const e of arms.get(n)) {
    edges.add(e);
    const m = e.a === n ? e.b : e.a,
      d = reach.get(n) + e.len;
    if (d < 350 && !(reach.get(m) <= d)) {
      reach.set(m, d);
      queue.push(m);
    }
  }
}
const fixed = new Set([...edges].filter((e) => e.landmark).flatMap((e) => [e.a, e.b])),
  before = new Map();
for (const e of edges) for (const n of [e.a, e.b]) before.set(n, n.y);
// A roundabout moves as one piece.
const ringOf = new Map(),
  gentle = new Set(); // the arms next to it
for (const ring of roundabouts(world.edges)) {
  for (const e of ring.close) gentle.add(e);
  if (ring.level.some((n) => reach.has(n))) for (const n of ring.level) ringOf.set(n, ring.level);
}
for (const n of ringOf.keys()) if (!before.has(n)) before.set(n, n.y);
const move = (n, d) => {
  if (!reach.has(n) || fixed.has(n)) return;
  for (const m of ringOf.get(n) || [n]) m.y += d;
};
// Two carriageways that already clear each other keep their distance.
const decks = [];
for (const e of edges)
  if (e.bridge || e.tube)
    for (const q of world.area((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, e.len / 2 + 5)) {
      if (q === e || [q.a, q.b].some((n) => n === e.a || n === e.b)) continue;
      const hit = meet(e.a.x, e.a.z, e.b.x, e.b.z, q.a.x, q.a.z, q.b.x, q.b.z);
      if (!hit) continue;
      const gap = roadHeight(e, hit[0]) - roadHeight(q, hit[1]);
      if (Math.abs(gap) > 2) decks.push({ e, q, t: hit[0], u: hit[1], sign: Math.sign(gap), gap: Math.min(6.2, Math.abs(gap)) });
    }
const lean = (c) => {
  // Position in the profile of the road, which is level at a junction.
  const r = c.e.rise;
  return r ? Math.max(0, Math.min(1, (c.u * c.e.len - r.from) / (r.to - r.from))) : c.u;
};
const need = { over: OVER, under: -UNDER, tube: TUBE };
const railAt = (c) => c.a.y + (c.b.y - c.a.y) * c.t;
const error = (c) => {
  const gap = railAt(c) - roadHeight(c.e, c.u);
  if (c.kind === 'level') return gap + 0.115;
  return need[c.kind] > 0 ? Math.min(0, gap - need[c.kind]) : Math.max(0, gap - need[c.kind]);
};
const report = (label) => {
  const out = {};
  for (const c of cross) {
    const o = (out[c.kind] ??= { n: 0, off: 0, worst: 0 }),
      d = Math.abs(error(c));
    o.n++;
    if (d > 0.4) o.off++;
    o.worst = Math.max(o.worst, +d.toFixed(2));
  }
  console.log(label, JSON.stringify(out));
};
report('before');
const start = P.map((p) => p.y);
for (let it = 0; it < 1500; it++) {
  for (const c of cross) {
    const d = error(c);
    if (!d) continue;
    const stiff = fixed.has(c.e.a) && fixed.has(c.e.b),
      rail = stiff ? 1 : c.kind === 'level' ? 0.7 : 0.35;
    // Move both ends by as much as each counts at the crossing.
    const k = (0.7 * d * rail) / ((1 - c.t) ** 2 + c.t ** 2);
    c.a.y -= k * (1 - c.t);
    c.b.y -= k * c.t;
    const t = lean(c),
      r = (0.7 * d * (1 - rail)) / ((1 - t) ** 2 + t ** 2);
    move(c.e.a, r * (1 - t));
    move(c.e.b, r * t);
  }
  for (const s of segs) {
    const a = P[s.a],
      b = P[s.b],
      cap = s.len * (s.flags & 32 ? 0.05 : GRADE),
      d = b.y - a.y,
      x = d - Math.max(-cap, Math.min(cap, d));
    a.y += x / 2;
    b.y -= x / 2;
  }
  if (it < 1200) for (const [a, b] of pairs) {
    const d = (b.y - a.y) * 0.25;
    a.y += d;
    b.y -= d;
  }
  if (it % 12 === 0 && it < 900) smooth(1);
  for (const { e, q, t, u, sign, gap } of decks) {
    const d = (gap - sign * (roadHeight(e, t) - roadHeight(q, u))) * 0.35 * sign;
    if (d * sign <= 0) continue;
    move(e.a, d);
    move(e.b, d);
    move(q.a, -d);
    move(q.b, -d);
  }
  for (const e of edges) {
    const run = e.rise ? e.rise.to - e.rise.from : e.len,
      was = Math.abs(before.get(e.b) - before.get(e.a)),
      cap = Math.max(was, run * (e.kind < 2 || gentle.has(e) ? 0.06 : 0.125)),
      d = e.b.y - e.a.y,
      x = d - Math.max(-cap, Math.min(cap, d));
    if (!x) continue;
    const l = fixed.has(e.a) || !reach.has(e.a) ? 0 : fixed.has(e.b) || !reach.has(e.b) ? 1 : 0.5;
    move(e.a, x * l);
    move(e.b, -x * (1 - l));
  }
}
report('after');
const cuts = P.map((p, i) => p.y - start[i]).sort((a, b) => a - b);
console.log('rail moved', cuts[0].toFixed(1), 'to', cuts.at(-1).toFixed(1), 'm');
const lifts = [];
for (const [n, y] of before) if (!n.between && Math.abs(n.y - y) > 0.005) lifts.push([n.i, Math.round(n.y * 100)]);
console.log('points', P.length, 'road nodes moved', lifts.length, 'of', before.size);
for (const c of cross) if (Math.abs(error(c)) > 1) console.log(c.kind, c.e.name, c.e.a.x, c.e.a.z, error(c).toFixed(1));
const out = tracks.map((t) => (t.ids ? [t[0], t[1], t.ids.map((i) => Math.round(P[i].y * 20))] : [t[0], t[1]]));
for (const t of out) if (t[2] && t[2].length * 2 !== t[1].length) throw Error('Uneven profile');
fs.writeFileSync(file, gzipSync(JSON.stringify([out, stops, crossings, platforms, lifts]), { level: 9 }));
console.log('transit.bin', fs.statSync(file).size);
