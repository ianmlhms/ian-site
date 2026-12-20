import { cityHeights } from './capital.js';
import { tileReader } from './tiles.js';
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (t) => Math.max(0, Math.min(1, t));
async function get(name) {
  const r = await fetch(new URL('./data/' + name, import.meta.url));
  if (!r.ok) throw Error(name + ' ' + r.status);
  return r;
}
export async function binary(names) {
  const parts = await Promise.all(names.map(async (n) => (await get(n)).arrayBuffer()));
  return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function load() {
  const m = await (await get('world.json')).json();
  const [raw, grid, capital, valley, sites, transit] = await Promise.all([
    binary(m.graph),
    binary(m.dem),
    get('capital.json').then((r) => r.json()),
    binary(['valley.bin']),
    get('sites.json').then((r) => r.json()),
    binary(['transit.bin']),
  ]);
  const dem = new Int16Array(grid);
  for (let i = 1; i < dem.length; i++) if (i % 2001) dem[i] += dem[i - 1];
  function elevation(x, z) {
    x = clamp(x / 79999) * 1999.975;
    z = clamp(z / 99999) * 2499.975;
    const i = Math.floor(z) * 2001 + Math.floor(x);
    return detailed(
      x * 40,
      z * 40,
      mix(mix(dem[i], dem[i + 1], x % 1), mix(dem[i + 2001], dem[i + 2002], x % 1), z % 1) / 4,
    );
  }
  const d = new DataView(raw),
    nodes = [],
    edges = [],
    bins = new Map();
  const count = d.getUint32(0, true),
    size = d.getUint32(4, true);
  let p = 8;
  for (let i = 0; i < count; i++, p += 11)
    nodes.push({
      i,
      x: d.getInt32(p, true) / 10,
      z: d.getInt32(p + 4, true) / 10,
      y: d.getUint16(p + 8, true) / 20,
      light: d.getUint8(p + 10),
      degree: 0,
      out: [],
    });
  function cells(x, z, X, Z, fn) {
    for (let i = Math.floor(x / 50); i <= X / 50; i++)
      for (let j = Math.floor(z / 50); j <= Z / 50; j++) fn(i * 4096 + j);
  }
  for (let i = 0; i < size; i++, p += 15) {
    const a = nodes[d.getUint32(p, true)],
      b = nodes[d.getUint32(p + 4, true)],
      f = d.getUint8(p + 10),
      len = distance(a, b);
    if (len < 0.1) continue;
    const e = {
      a,
      b,
      len,
      h: angle(a, b),
      w: d.getUint8(p + 8) / 20,
      limit: d.getUint8(p + 9),
      kind: f & 15,
      one: f & 16,
      bridge: f & 32,
      tube: f & 64,
      layer: d.getInt8(p + 11),
      name: m.names[d.getUint16(p + 12, true)],
      lanes: d.getUint8(p + 14),
    };
    edges.push(e);
    a.degree++;
    b.degree++;
    a.out.push(e);
    if (!e.one) b.out.push(e);
    cells(
      Math.min(a.x, b.x) - 23,
      Math.min(a.z, b.z) - 23,
      Math.max(a.x, b.x) + 23,
      Math.max(a.z, b.z) + 23,
      (k) => {
        if (!bins.has(k)) bins.set(k, []);
        bins.get(k).push(e);
      },
    );
  }
  const detailed = cityHeights(valley, capital, nodes, edges);
  function area(x, z, r) {
    const found = new Set();
    cells(x - r, z - r, x + r, z + r, (k) => {
      for (const e of bins.get(k) || []) found.add(e);
    });
    return [...found];
  }
  // Height continuity keeps a vehicle on its current deck at crossings.
  function near(x, z, y, terrain = false) {
    let best = Infinity,
      hit;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (terrain && e.bridge) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      const dist = Math.hypot(x - a.x - t * dx, z - a.z - t * dz),
        h = mix(a.y, b.y, t);
      const score =
        dist +
        (y == null ? 0 : Math.min(16, Math.abs(y - h) * 1.6)) -
        (terrain && e.tube ? 3 : 0) -
        (y == null && !terrain ? e.layer * 0.01 : 0);
      if (score < best) {
        best = score;
        hit = { e, t, dist, h };
      }
    }
    return hit;
  }
  // Lower the terrain lattice in every overlapping corridor, including under decks.
  // One cell of margin keeps coarse triangles from cutting across the carriageway.
  function bed(x, z) {
    const base = elevation(x, z);
    let floor = Infinity;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      const dist = Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
      const h = mix(a.y, b.y, t);
      const target = e.bridge ? Math.min(base, h - 0.4) : h;
      floor = Math.min(floor, mix(target, base, clamp((dist - e.w - 5) / 10)));
    }
    return floor === Infinity ? base : floor;
  }
  function height(x, z, y) {
    const q = near(x, z, y, y == null);
    if (!q) return elevation(x, z);
    return mix(q.h, elevation(x, z), clamp((q.dist - q.e.w - 3) / 12));
  }
  const places = Object.fromEntries(Object.entries(m.places).map(([k, i]) => [k, nodes[i]]));
  return {
    nodes,
    edges,
    places,
    area,
    height,
    bed,
    elevation,
    near,
    tiles: new Set(Object.keys(m.tiles).map(Number)),
    tile: tileReader(m),
    border: m.border,
    quarters: m.quarters,
    capital,
    sites,
    transit: JSON.parse(new TextDecoder().decode(transit)),
  };
}
export const other = (e, n) => (n === e.a ? e.b : e.a);
// A* with time costs and an admissible straight-line lower bound.
export function route(world, start, end) {
  const cost = new Float64Array(world.nodes.length).fill(Infinity),
    prev = new Map(),
    heap = [];
  cost[start.i] = 0;
  function push(n, g) {
    let i = heap.length;
    const item = { n, g, f: g + distance(n, end) / 150 };
    while (i && heap[(i - 1) >> 1].f > item.f) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = item;
  }
  push(start, 0);
  while (heap.length) {
    const { n, g } = heap[0],
      last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (2 * i + 1 < heap.length) {
        let j = 2 * i + 1;
        if (heap[j + 1]?.f < heap[j].f) j++;
        if (heap[j].f >= last.f) break;
        heap[i] = heap[j];
        i = j;
      }
      heap[i] = last;
    }
    if (n === end) {
      const path = [end];
      while (path.at(-1) !== start) path.push(prev.get(path.at(-1)));
      return path.reverse();
    }
    if (g > cost[n.i]) continue;
    for (const e of n.out) {
      const b = other(e, n),
        next = g + e.len / e.limit;
      if (next < cost[b.i]) {
        cost[b.i] = next;
        prev.set(b, n);
        push(b, next);
      }
    }
  }
  throw Error('Disconnected route');
}
