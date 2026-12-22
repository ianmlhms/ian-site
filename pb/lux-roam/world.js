import { roadHeight, roadWidth, resolveRoads, joinWidths } from './profiles.js';
import { pairSignals } from './markings.js';
import { verges } from './verges.js';
import { decodeStreets } from './streets.js';
import { cityHeights } from './capital.js';
import { tileReader } from './tiles.js';
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (t) => Math.max(0, Math.min(1, t));
async function get(name) {
  // The index names the current regional packs. Revalidate it even on a
  // direct visit before the site's game-data service worker is active.
  const r = await fetch(
    new URL('./data/' + name, import.meta.url),
    name === 'world.json' ? { cache: 'no-cache' } : {},
  );
  if (!r.ok) throw Error(name + ' ' + r.status);
  return r;
}
export async function binary(names) {
  const parts = await Promise.all(names.map(async (n) => (await get(n)).arrayBuffer()));
  return new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const MAX_EDGE = 220; // m
const at = ({ a, b }, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });
// The piece of a mapped road that holds a distance from its start.
export const piece = (parts, metres) => parts.findLast((e) => e.from <= metres) || parts[0];
// Height of a tunnel roof over its carriageway, as in tunnels.js.
const tubeTop = (e) => (e.kind === 0 ? 5.15 : 4.9);
// Surface tracks in 50 m bins. Viaducts and tunnels leave the terrain alone.
function railbed(tracks) {
  const bins = new Map(),
    none = [];
  for (const [flags, p, ys] of tracks) {
    if (flags & 7 || !ys) continue;
    for (let i = 1; i < ys.length; i++) {
      const x = p[2 * i - 2] / 10,
        z = p[2 * i - 1] / 10,
        dx = p[2 * i] / 10 - x,
        dz = p[2 * i + 1] / 10 - z;
      const len2 = dx * dx + dz * dz;
      if (!len2) continue;
      const s = [x, z, dx, dz, len2, ys[i - 1] / 20, ys[i] / 20];
      for (let a = Math.floor((Math.min(x, x + dx) - 13) / 50); a <= (Math.max(x, x + dx) + 13) / 50; a++)
        for (let b = Math.floor((Math.min(z, z + dz) - 13) / 50); b <= (Math.max(z, z + dz) + 13) / 50; b++) {
          const k = a * 4096 + b;
          if (!bins.has(k)) bins.set(k, []);
          bins.get(k).push(s);
        }
    }
  }
  function near(x, z) {
    let dist = 13,
      y = 0;
    for (const [ax, az, dx, dz, len2, ya, yb] of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || none) {
      const t = clamp(((x - ax) * dx + (z - az) * dz) / len2),
        d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < dist) {
        dist = d;
        y = mix(ya, yb, t);
      }
    }
    return dist < 13 ? { dist, y } : null;
  }
  return { near };
}
export async function load() {
  const m = await (await get('world.json')).json();
  const [raw, grid, capital, valley, sites, transit, streetData, vergeData] = await Promise.all([
    binary(m.graph),
    binary(m.dem),
    get('capital.json').then((r) => r.json()),
    binary(['valley.bin']),
    get('sites.json').then((r) => r.json()),
    binary(['transit.bin']),
    binary(['streets.bin']),
    binary(['verges.bin']),
  ]);
  const dem = new Int16Array(grid);
  for (let i = 1; i < dem.length; i++) if (i % 2001) dem[i] += dem[i - 1];
  function elevation(x, z) {
    x = clamp(x / 79999) * 1999.975;
    z = clamp(z / 99999) * 2499.975;
    const i = Math.floor(z) * 2001 + Math.floor(x);
    const y = detailed(
      x * 40,
      z * 40,
      mix(mix(dem[i], dem[i + 1], x % 1), mix(dem[i + 2001], dem[i + 2002], x % 1), z % 1) / 4,
    );
    // The formation of a railway, in a cutting or on a bank (rails.mjs).
    const r = rails.near(x * 40, z * 40);
    return r ? mix(r.y - 0.35, y, clamp((r.dist - 3.4) / 9)) : y;
  }
  const routes = JSON.parse(new TextDecoder().decode(transit)),
    rails = railbed(routes[0]);
  const d = new DataView(raw),
    nodes = [],
    edges = [],
    bins = new Map();
  // OSM joins the numbers of a shared road with a semicolon.
  const roadNames = m.names.map((name) => name.replace(/;\s*/g, ' / '));
  const count = d.getUint32(0, true),
    size = d.getUint32(4, true);
  const streetView = new DataView(streetData),
    byId = new Array(size);
  let extra = size;
  let p = 8;
  for (let i = 0; i < count; i++, p += 11)
    nodes.push({
      i,
      x: d.getInt32(p, true) / 10,
      z: d.getInt32(p + 4, true) / 10,
      y: d.getUint16(p + 8, true) / 20,
      light: d.getUint8(p + 10),
      degree: 0,
      w: 0,
      first: null,
      second: null,
      cross: null,
      tubes: 0,
      give: false,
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
    const flags = streetView.getUint8(3 * i);
    const e = {
      id: i,
      flags,
      round: !!(flags & 4),
      along: streetView.getUint16(3 * i + 1, true) / 10,
      mapped: i,
      from: 0,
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
      name: roadNames[d.getUint16(p + 12, true)],
      lanes: d.getUint8(p + 14),
    };
    byId[i] = split(e);
    byId[i].forEach(add);
  }
  // The scenery is drawn in blocks of 250 m. A straight road without any
  // node in the map data gets some, or it appears only from its middle on.
  function split(e) {
    const n = Math.ceil(e.len / MAX_EDGE);
    if (n < 2) return [e];
    const stops = [e.a];
    for (let k = 1; k < n; k++) {
      const node = {
        ...e.a,
        ...at(e, k / n),
        i: nodes.length,
        between: { a: e.a, b: e.b, t: k / n },
        light: 0,
        out: [],
        degree: 0,
        w: 0,
        tubes: 0,
        first: null,
        second: null,
      };
      nodes.push(node);
      stops.push(node);
    }
    stops.push(e.b);
    return stops.slice(1).map((b, k) => ({
      ...e,
      id: k ? extra++ : e.id,
      a: stops[k],
      b,
      len: e.len / n,
      along: e.along + (k * e.len) / n,
      from: (k * e.len) / n,
    }));
  }
  function add(e) {
    const { a, b } = e;
    edges.push(e);
    for (const n of [a, b]) {
      n.w = Math.max(n.w, e.w);
      if (!n.first) n.first = e;
      else if (!n.second) n.second = e;
      if (e.tube) n.tubes++;
    }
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
  joinWidths(nodes, edges);
  const streets = decodeStreets(streetData, size, byId, nodes);
  pairSignals(nodes);
  const detailed = cityHeights(valley, capital, nodes, edges);
  resolveRoads(edges, bins);
  // Bridges over and under the railway, solved with the final road heights.
  const lifted = new Map();
  for (const [i, y] of routes[4] || []) {
    lifted.set(nodes[i], y / 100 - nodes[i].y);
    nodes[i].y = y / 100;
  }
  for (const n of nodes)
    if (n.between) {
      const { a, b, t } = n.between;
      n.y += mix(lifted.get(a) || 0, lifted.get(b) || 0, t);
    }
  function area(x, z, r) {
    const found = new Set();
    cells(x - r, z - r, x + r, z + r, (k) => {
      for (const e of bins.get(k) || []) found.add(e);
    });
    return [...found];
  }
  // Height continuity keeps a vehicle on its current deck at crossings.
  function near(x, z, y, terrain = false, heading, previous) {
    let best = Infinity,
      hit;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      // Without a level the question is about the surface, never a tunnel below it.
      if ((terrain && e.bridge) || (y == null && e.tube)) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = ((x - a.x) * dx + (z - a.z) * dz) / len;
      const t = clamp(u / len);
      const dist = Math.hypot(x - a.x - t * dx, z - a.z - t * dz),
        h = roadHeight(e, t);
      // On a broad avenue a side street's centreline can be several metres
      // closer than the player's own. Match within the full carriageway,
      // preferring the current level and the axis of travel at a crossing.
      const lateral = y == null ? dist : Math.min(dist / e.w, 1) * 2 + Math.max(0, dist - e.w) * 1.6;
      const score =
        lateral +
        (y == null ? 0 : Math.abs(u - t * len)) -
        (e === previous && t > 0 && t < 1 && dist <= e.w + 0.1 ? 1.55 : 0) +
        (heading == null ? 0 : 3.5 * Math.sin(e.h - heading) ** 2) +
        // Where a road divides, the oncoming side overlaps the player's own.
        (heading != null && e.one && Math.cos(e.h - heading) < -0.5 ? 1 : 0) +
        (y == null ? 0 : Math.min(24, Math.abs(y - h) * 2.5)) -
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
    const around = bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || [];
    const across = (e) => {
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      return { h: roadHeight(e, t), out: Math.hypot(x - a.x - t * dx, z - a.z - t * dz) - e.w - 5 };
    };
    // The hill stays on a tunnel. Where the height model has no hill left,
    // a bank covers the roof.
    let base = elevation(x, z);
    for (const e of around) {
      if (!e.tube) continue;
      const { h, out } = across(e),
        top = h + tubeTop(e) + 0.25;
      if (top > base) base = mix(top, base, clamp(out / 8));
    }
    let floor = Infinity;
    for (const e of around) {
      if (e.tube) continue;
      const { h, out } = across(e);
      const target = e.bridge ? Math.min(base, h - 0.4) : h;
      floor = Math.min(floor, mix(target, base, clamp(out / 10)));
    }
    if (floor === Infinity) return base;
    // An embankment beside the line must not bury the track.
    const r = rails.near(x, z);
    return r && r.dist < 3.4 ? Math.min(floor, r.y - 0.15) : floor;
  }
  // Is a point inside the driving space of a tunnel (other than `except`)?
  // The walls of a second tube may start a little above its floor, the ground not.
  function inBore(x, y, z, except, low = 0.2, high = 0.55) {
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (!e.tube || e === except) continue;
      const { a, b, len } = e,
        dx = (b.x - a.x) / len,
        dz = (b.z - a.z) / len;
      const u = (x - a.x) * dx + (z - a.z) * dz;
      if (u < 0 || u > len || Math.abs((z - a.z) * dx - (x - a.x) * dz) > e.w + 0.45) continue;
      const h = y - roadHeight(e, u / len);
      if (h > low && h < tubeTop(e) - high) return true;
    }
    return false;
  }
  // Clearance for wall feet over road tunnels, in the same profile as
  // tunnels.js. A parallel or crossing surface road must not hide a bore.
  function tunnelRoof(x, z) {
    let roof = -Infinity;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (!e.tube) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      if (Math.hypot(x - a.x - u * dx, z - a.z - u * dz) < e.w + 1.18)
        roof = Math.max(roof, roadHeight(e, u) + tubeTop(e));
    }
    return roof;
  }
  function overheadAt(x, z, above) {
    let ceiling = Infinity;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (!e.bridge && !e.tube) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      if (Math.hypot(x - a.x - u * dx, z - a.z - u * dz) > e.w + 1.6) continue;
      const h = roadHeight(e, u) + (e.tube ? (e.kind === 0 ? 4.7 : 4.44) : -0.88);
      if (h > above) ceiling = Math.min(ceiling, h);
    }
    return ceiling;
  }
  function occupied(x, y, z, except, pad = 0) {
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (e === except) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
      // Forks can overlap for dozens of metres before two slip roads
      // diverge. Do not start a rail in the other road's headroom.
      if (Math.abs(roadHeight(e, u) - y) > 3.7) continue;
      const ex = x - a.x - u * dx,
        ez = z - a.z - u * dz;
      if (ex * ex + ez * ez < (roadWidth(e, u) + pad) ** 2) return true;
    }
    return false;
  }
  function height(x, z, y, heading, previous) {
    const q = near(x, z, y, y == null, heading, previous);
    if (!q) return elevation(x, z);
    return mix(q.h, elevation(x, z), clamp((q.dist - q.e.w - 3) / 12));
  }
  const places = Object.fromEntries(Object.entries(m.places).map(([k, i]) => [k, nodes[i]]));
  return {
    nodes,
    verges: verges(vergeData),
    edges,
    places,
    alias: m.alias || {},
    bans: turnBans(m.turns || [], nodes),
    starts: Object.fromEntries(
      Object.entries(m.starts || {}).map(([name, [id, cm, flags]]) => {
        const edge = piece(byId[id], cm / 100);
        return [name, { edge, dist: cm / 100 - edge.from, reverse: !!(flags & 1), both: !!(flags & 2) }];
      }),
    ),
    area,
    height,
    occupied,
    tunnelRoof,
    inBore,
    overheadAt,
    bed,
    elevation,
    near,
    tiles: new Set(Object.keys(m.tiles).map(Number)),
    tile: tileReader(m),
    border: m.border,
    quarters: m.quarters,
    capital,
    streets,
    sites,
    transit: routes,
  };
}
export const other = (e, n) => (n === e.a ? e.b : e.a);
// A* with time costs and an admissible straight-line lower bound.
// Turn bans: junction -> turns, one number for the pair of neighbours.
function turnBans(flat, nodes) {
  const bans = new Map(),
    size = nodes.length,
    first = new Map();
  // A split road starts with one of its own nodes.
  for (const { i, between } of nodes)
    if (between) {
      const { a, b } = between;
      if (!first.has(a.i * size + b.i)) first.set(a.i * size + b.i, i);
      first.set(b.i * size + a.i, i);
    }
  const next = (n, m) => first.get(n * size + m) ?? m;
  for (let i = 0; i < flat.length; i += 3) {
    const n = flat[i];
    bans.set(
      n,
      new Set([...(bans.get(n) || []), next(n, n + flat[i + 1]) * size + next(n, n + flat[i + 2])]),
    );
  }
  return bans;
}
// Yards and car parks only lead to a door, they are no shortcut.
const YARD = 5;
// `from` is the node the car comes from, for the bans at the first junction.
export function route(world, start, end, avoidFirst, from = avoidFirst, bans = world.bans) {
  const size = world.nodes.length,
    cost = new Float64Array(size).fill(Infinity),
    arrivals = new Map(), // a junction with bans counts once per road into it
    heap = [];
  function push(n, g, prev) {
    const key = bans.has(n.i) && prev ? prev.n.i * size + n.i : -1;
    if (!(g < (key < 0 ? cost[n.i] : (arrivals.get(key) ?? Infinity)))) return;
    if (key < 0) cost[n.i] = g;
    else arrivals.set(key, g);
    let i = heap.length;
    const item = { n, g, key, prev, f: g + distance(n, end) / 150 };
    while (i && heap[(i - 1) >> 1].f > item.f) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = item;
  }
  push(start, 0, null);
  while (heap.length) {
    const item = heap[0],
      { n, g, key, prev } = item,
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
      const path = [];
      for (let q = item; q; q = q.prev) path.push(q.n);
      return path.reverse();
    }
    if (g > (key < 0 ? cost[n.i] : arrivals.get(key))) continue;
    const before = prev ? prev.n : from,
      closed = before && bans.get(n.i);
    for (const e of n.out) {
      const b = other(e, n);
      if ((n === start && b === avoidFirst) || b === prev?.n) continue;
      if (closed?.has(before.i * size + b.i)) continue;
      push(b, g + (e.len / e.limit) * (e.kind === 9 ? YARD : 1), item);
    }
  }
  // A few places can only be left against a ban.
  if (bans.size) return route(world, start, end, avoidFirst, from, new Map());
  throw Error('Disconnected route');
}
