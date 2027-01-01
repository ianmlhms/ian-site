import { roadHeight, roadWidth, resolveRoads, joinWidths } from './profiles.js';
import { pairSignals } from './markings.js';
import { verges } from './verges.js';
import { decodeStreets } from './streets.js';
import { cityHeights } from './capital.js';
import { tileReader } from './tiles.js';
import { roadStore, roadGrid } from './road-store.js';
import { release } from './discard.js';
import { levelDecks } from './decks.js';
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
const mapX = (d, i) => d.getInt32(8 + i * 11, true) / 10,
  mapZ = (d, i) => d.getInt32(12 + i * 11, true) / 10;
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
    // (Without unpacking the lists: that alone left 300 MB of waste on a jump across the city.)
    const list = bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || none;
    for (let i = 0; i < list.length; i++) {
      const s = list[i],
        t = clamp(((x - s[0]) * s[2] + (z - s[1]) * s[3]) / s[4]),
        px = x - s[0] - t * s[2],
        pz = z - s[1] - t * s[3],
        d = Math.sqrt(px * px + pz * pz);
      if (d < dist) {
        dist = d;
        y = mix(s[5], s[6], t);
      }
    }
    return dist < 13 ? { dist, y } : null;
  }
  return { near };
}
// Outside of load(), whose functions would keep the raw files in memory.
function buildRoads(raw, streetData, names) {
  const d = new DataView(raw),
    edges = [];
  // OSM joins the numbers of a shared road with a semicolon.
  const roadNames = names.map((name) => name.replace(/;\s*/g, ' / '));
  const count = d.getUint32(0, true),
    size = d.getUint32(4, true);
  const streetView = new DataView(streetData),
    pieces = new Map();
  // The scenery is drawn in blocks of 250 m. A straight road without any
  // node in the map data gets some, or it appears only from its middle on.
  const first = 8 + count * 11,
    lengths = new Float64Array(size);
  let extra = 0;
  for (let i = 0, p = first; i < size; i++, p += 15) {
    const a = d.getUint32(p, true),
      b = d.getUint32(p + 4, true);
    lengths[i] = Math.hypot(mapX(d, a) - mapX(d, b), mapZ(d, a) - mapZ(d, b));
    extra += Math.max(0, Math.ceil(lengths[i] / MAX_EDGE) - 1);
  }
  const store = roadStore(count + extra, size + extra, roadNames),
    { nodes } = store;
  for (let i = 0; i < count; i++) {
    const n = store.node(mapX(d, i), d.getUint16(16 + i * 11, true) / 20, mapZ(d, i));
    n.light = d.getUint8(18 + i * 11);
  }
  let id = size;
  // One object for all roads: the store copies it. A new one each time left 40 MB of waste.
  const values = {};
  for (let i = 0, p = first; i < size; i++, p += 15) {
    const a = nodes[d.getUint32(p, true)],
      b = nodes[d.getUint32(p + 4, true)],
      len = lengths[i];
    if (len < 0.1) continue;
    const parts = Math.max(1, Math.ceil(len / MAX_EDGE)),
      from = streetView.getUint16(3 * i + 1, true) / 10;
    values.a = a;
    values.b = b;
    values.len = len / parts;
    values.h = angle(a, b);
    values.w = d.getUint8(p + 8) / 20;
    values.limit = d.getUint8(p + 9);
    values.bits = d.getUint8(p + 10);
    values.layer = d.getInt8(p + 11);
    values.name = d.getUint16(p + 12, true);
    values.lanes = d.getUint8(p + 14);
    values.flags = streetView.getUint8(3 * i);
    values.along = from;
    if (parts === 1) {
      add(store.edge(i, values));
      continue;
    }
    const stops = [a];
    for (let k = 1; k < parts; k++) {
      const { x, y, z } = at(values, k / parts),
        n = store.node(x, y, z);
      n.between = { a, b, t: k / parts };
      stops.push(n);
    }
    stops.push(b);
    pieces.set(
      i,
      stops.slice(1).map((end, k) => {
        const metres = (k * len) / parts,
          e = store.edge(k ? id++ : i, { ...values, a: stops[k], b: end, along: from + metres });
        if (k) {
          e.source = i;
          e.from = metres;
        }
        return e;
      }),
    );
    pieces.get(i).forEach(add);
  }
  // A mapped road as a list, most are in one piece.
  const mapped = (i) => pieces.get(i) || (store.road(i) ? [store.road(i)] : undefined);
  function add(e) {
    const { a, b } = e;
    edges.push(e);
    touch(a, e);
    touch(b, e);
  }
  function touch(n, e) {
    n.w = Math.max(n.w, e.w);
    if (!n.first) n.first = e;
    else if (!n.second) n.second = e;
    if (e.tube) n.tubes++;
    n.degree++;
  }
  store.link(edges);
  return { nodes, edges, mapped, size };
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
  const { nodes, edges, mapped, size } = buildRoads(raw, streetData, m.names);
  function cells(x, z, X, Z, fn) {
    for (let i = Math.floor(x / 50); i <= X / 50; i++)
      for (let j = Math.floor(z / 50); j <= Z / 50; j++) fn(i * 4096 + j);
  }
  const bins = roadGrid(edges, ({ a, b }, fn) =>
    cells(
      Math.min(a.x, b.x) - 23,
      Math.min(a.z, b.z) - 23,
      Math.max(a.x, b.x) + 23,
      Math.max(a.z, b.z) + 23,
      fn,
    ),
  );
  joinWidths(nodes, edges);
  const streets = decodeStreets(streetData, size, mapped, nodes);
  pairSignals(nodes);
  const detailed = cityHeights(valley, capital, nodes, edges);
  resolveRoads(nodes, edges, bins);
  // A moment for WebKit to clear away what the steps above left behind. Without
  // it a tablet carries 150 MB of waste for the whole game.
  await new Promise((done) => setTimeout(done, 150));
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
  levelDecks(edges, area, rails);
  // Height continuity keeps a vehicle on its current deck at crossings.
  function near(x, z, y, terrain = false, heading, previous) {
    let best = Infinity,
      hit,
      along,
      away,
      level;
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      // Without a level the question is about the surface, never a tunnel below it.
      if ((terrain && e.bridge) || (y == null && e.tube)) continue;
      const { a, b, len } = e,
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = ((x - a.x) * dx + (z - a.z) * dz) / len;
      const t = clamp(u / len);
      const px = x - a.x - t * dx,
        pz = z - a.z - t * dz,
        dist = Math.sqrt(px * px + pz * pz),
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
        hit = e;
        along = t;
        away = dist;
        level = h;
      }
    }
    return hit && { e: hit, t: along, dist: away, h: level };
  }
  // The height of a road beside a point, and the metres from there to its strip.
  let deck = 0,
    beyond = 0;
  function across(e, x, z) {
    const { a, b, len } = e,
      dx = b.x - a.x,
      dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
    deck = roadHeight(e, t);
    const px = x - a.x - t * dx,
      pz = z - a.z - t * dz;
    beyond = Math.sqrt(px * px + pz * pz) - e.w - 5;
  }
  // Lower the terrain lattice in every overlapping corridor, including under decks.
  // One cell of margin keeps coarse triangles from cutting across the carriageway.
  function bed(x, z) {
    const around = bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || [];
    // The hill stays on a tunnel. Where the height model has no hill left,
    // a bank covers the roof.
    let base = elevation(x, z);
    for (const e of around) {
      if (!e.tube) continue;
      across(e, x, z);
      const top = deck + tubeTop(e) + 0.25;
      if (top > base) base = mix(top, base, clamp(beyond / 8));
    }
    let floor = Infinity;
    for (const e of around) {
      if (e.tube) continue;
      across(e, x, z);
      const target = e.bridge ? Math.min(base, deck - 0.4) : deck;
      floor = Math.min(floor, mix(target, base, clamp(beyond / 10)));
    }
    if (floor === Infinity) return base;
    // An embankment beside the line must not bury the track.
    const r = rails.near(x, z);
    return r && r.dist < 3.4 ? Math.min(floor, r.y - 0.15) : floor;
  }
  // Is a point inside the driving space of a tunnel (other than `except`)?
  // The walls of a second tube may start a little above its floor, the ground not.
  // `apron`: for the hill, also behind the walls and that many metres in front of a portal.
  function inBore(x, y, z, except, low = 0.2, high = 0.55, apron = 0) {
    for (const e of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
      if (!e.tube || e === except) continue;
      const { a, b, len } = e,
        dx = (b.x - a.x) / len,
        dz = (b.z - a.z) / len;
      const u = (x - a.x) * dx + (z - a.z) * dz;
      if (u < (a.tubes === 1 ? -apron : 0) || u > len + (b.tubes === 1 ? apron : 0) || Math.abs((z - a.z) * dx - (x - a.x) * dz) > e.w + (apron ? 0.8 : 0.45)) continue;
      const h = y - roadHeight(e, clamp(u / len));
      if (h > low && h < tubeTop(e) - high) return true;
    }
    return false;
  }
  // Whatever stands on the ground here would stand in a tunnel, just inside its mouth.
  const inTube = (x, z) => inBore(x, bed(x, z), z, null, -1.5);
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
  /** The road that lies at a point on this level, or null. */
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
      if (ex * ex + ez * ez < (roadWidth(e, u) + pad) ** 2) return e;
    }
    return null;
  }
  function height(x, z, y, heading, previous) {
    const q = near(x, z, y, y == null, heading, previous);
    if (!q) return elevation(x, z);
    return mix(q.h, elevation(x, z), clamp((q.dist - q.e.w - 3) / 12));
  }
  const places = Object.fromEntries(Object.entries(m.places).map(([k, i]) => [k, nodes[i]]));
  const starts = Object.fromEntries(
    Object.entries(m.starts || {}).map(([name, [id, cm, flags]]) => {
      const edge = piece(mapped(id), cm / 100);
      return [name, { edge, dist: cm / 100 - edge.from, reverse: !!(flags & 1), both: !!(flags & 2) }];
    }),
  );
  return {
    nodes,
    verges: verges(vergeData),
    edges,
    places,
    alias: m.alias || {},
    bans: turnBans(m.turns || [], nodes),
    starts,
    area,
    height,
    occupied,
    tunnelRoof,
    inBore,
    inTube,
    overheadAt,
    bed,
    elevation,
    near,
    rails,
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
// The steps of a search: node, step before it, seconds, the guess for the whole
// way, and the heap. As objects one search left 40 MB of waste. Lists that
// outgrow their room are given back at once, all of them after the search.
const LISTS = [Uint32Array, Int32Array, Float64Array, Float64Array, Uint32Array];
function enlarge(lists) {
  return LISTS.map((Type, k) => {
    const more = new Type(lists ? 2 * lists[k].length : 1 << 15);
    if (lists) more.set(lists[k]);
    release(lists?.[k]);
    return more;
  });
}
// `from` is the node the car comes from, for the bans at the first junction.
export function route(world, start, end, avoidFirst, from = avoidFirst, bans = world.bans) {
  const { nodes } = world,
    size = nodes.length,
    cost = new Float64Array(size).fill(Infinity),
    arrivals = new Map(); // a junction with bans counts once per road into it
  let steps = 0,
    waiting = 0,
    lists = enlarge(),
    [place, before, spent, guess, heap] = lists;
  const arrival = (n, prev) => (prev >= 0 && bans.has(n.i) ? place[prev] * size + n.i : -1);
  function push(n, g, prev) {
    const key = arrival(n, prev);
    if (!(g < (key < 0 ? cost[n.i] : (arrivals.get(key) ?? Infinity)))) return;
    if (key < 0) cost[n.i] = g;
    else arrivals.set(key, g);
    if (steps === place.length) [place, before, spent, guess, heap] = lists = enlarge(lists);
    const f = g + distance(n, end) / 150;
    place[steps] = n.i;
    before[steps] = prev;
    spent[steps] = g;
    guess[steps] = f;
    let i = waiting++;
    while (i && guess[heap[(i - 1) >> 1]] > f) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = steps++;
  }
  push(start, 0, -1);
  while (waiting) {
    const step = heap[0],
      n = nodes[place[step]],
      g = spent[step],
      prev = before[step],
      last = heap[--waiting];
    let i = 0;
    while (2 * i + 1 < waiting) {
      let j = 2 * i + 1;
      if (j + 1 < waiting && guess[heap[j + 1]] < guess[heap[j]]) j++;
      if (guess[heap[j]] >= guess[last]) break;
      heap[i] = heap[j];
      i = j;
    }
    heap[i] = last;
    if (n === end) {
      const path = [];
      for (let q = step; q >= 0; q = before[q]) path.push(nodes[place[q]]);
      [cost, ...lists].forEach(release);
      return path.reverse();
    }
    const key = arrival(n, prev);
    if (g > (key < 0 ? cost[n.i] : arrivals.get(key))) continue;
    const back = prev < 0 ? from : nodes[place[prev]],
      closed = back && bans.get(n.i);
    for (const e of n.out) {
      const b = other(e, n);
      if ((n === start && b === avoidFirst) || (prev >= 0 && b === back)) continue;
      if (closed?.has(back.i * size + b.i)) continue;
      push(b, g + (e.len / e.limit) * (e.kind === 9 ? YARD : 1), step);
    }
  }
  [cost, ...lists].forEach(release);
  // A few places can only be left against a ban.
  if (bans.size) return route(world, start, end, avoidFirst, from, new Map());
  throw Error('Disconnected route');
}
