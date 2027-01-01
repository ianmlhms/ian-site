import { roadHeight, roadWidth } from './profiles.js';
import { other, piece } from './world.js';
// OSM carriageways. Shared mitres turn adjacent driven edges into one surface.
// The node patch is only required at junctions, sharp kinks and dead ends.
import { MARK, laneLayout, stopLine, controls } from './markings.js';
import { insidePoly } from './landmark-util.js';
import { PAVED_SQUARES } from './paved-squares.js';
import { CONCRETE, besides, covers, deckSide, heightBeside, piers, underside } from './decks.js';
const PAVED_NEAR = 8; // m, more than a ground cell across

const classes =
  'motorway trunk primary secondary tertiary unclassified residential living_street road service'.split(' ');
const ASPHALT = 0x505963,
  WHITE = 0xf5f2e3,
  SLAB = 0xb9b5aa,
  KERB = 0xd4cdc0;
const mix = (a, b, t) => a + (b - a) * t;
const SLIM_RAILS = [
    [0.93, 1],
    [0.45, 0.5],
  ],
  SLIM_POST = 3;
const MAX_TURN = -0.4;
const KERB_TOP = 0.145,
  KERB_LOW = 0.038, // at a pedestrian crossing
  RAMP = 1.1,
  SHOULDER = 0.95, // m, the same beside a road without one
  MEDIAN = 4.2, // m, the same on a bridge
  LEVEL = 0.45, // m, less is the same level
  LEDGE = 0.45, // m from the lane to the railing of a bridge
  ISLAND = 4, // m, the widest gap between two carriageways that is filled
  VERGE = 0.7, // m of grass between the footway and the ground
  GRASS = 0x97b06f;

// `mapped` gives the pieces of a road of the map by its number.
export function decodeStreets(data, n, mapped, nodes) {
  const details = JSON.parse(new TextDecoder().decode(new Uint8Array(data, n * 3)));
  const geo = new Map();
  function cell(x, z) {
    const key = Math.floor(x / 250) * 4096 + Math.floor(z / 250);
    if (!geo.has(key)) geo.set(key, { signs: [], benches: [], paved: [], islands: [], things: [] });
    return geo.get(key);
  }
  for (const [id, b] of details.cross) {
    const e = mapped(id)?.at(b ? -1 : 0);
    if (e && !e.tube) (b ? e.b : e.a).cross = e;
  }
  for (const i of details.give) nodes[i].give = true;
  for (const p of details.benches) cell(...p).benches.push(p);
  for (const [id, x, z, r] of details.islands) {
    const e = mapped(id)?.[0];
    if (e) cell(x, z).islands.push({ x, z, r, e });
  }
  for (const [id, along, dir, kind, label, dests] of details.signs) {
    const parts = mapped(id);
    if (!parts || parts[0].tube) continue;
    const metres = along * parts.length * parts[0].len,
      e = piece(parts, metres),
      t = (metres - e.from) / e.len;
    const x = mix(e.a.x, e.b.x, t),
      z = mix(e.a.z, e.b.z, t);
    cell(x, z).signs.push({ x, z, e, t, dir, kind, label: label || String(e.limit), dests });
  }
  for (const i of details.give) {
    const n = nodes[i];
    const e = [n.first, n.second, ...n.out].find((e) => e && !e.tube && (!e.one || e.b === n));
    if (!e) continue;
    const t = e.b === n ? 1 : 0;
    cell(n.x, n.z).signs.push({ x: n.x, z: n.z, e, t, dir: t ? 1 : -1, kind: 4 });
  }
  for (const [kind, list] of Object.entries(details.things)) for (const [x, z] of list) cell(x, z).things.push({ kind, x, z });
  const parks = new Set(details.parks);
  for (const p of PAVED_SQUARES) details.paved.push(p.pts.map(([x, z]) => [x + 32192, z + 66032]));
  for (const [n, poly] of details.paved.entries()) {
    const xs = poly.map((p) => p[0]),
      zs = poly.map((p) => p[1]),
      x0 = Math.min(...xs),
      z0 = Math.min(...zs),
      x1 = Math.max(...xs),
      z1 = Math.max(...zs);
    for (let i = Math.floor(x0 / 250); i <= x1 / 250; i++)
      for (let j = Math.floor(z0 / 250); j <= z1 / 250; j++) {
        cell(i * 250, j * 250).paved.push({ poly, x0, z0, x1, z1, park: parks.has(n) });
      }
  }
  return geo;
}
export function pavedAt(c, x, z) {
  if (!c) return false;
  for (const m of c.paved)
    if (x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1 && insidePoly(m.poly, x, z)) return true;
  return false;
}
// Metres to the closest edge of a paved area, more than 0 inside it.
export function pavedDepth(c, x, z) {
  let best = -PAVED_NEAR;
  for (const { x0, x1, z0, z1, poly } of c?.paved || []) {
    if (x < x0 + best || x > x1 - best || z < z0 + best || z > z1 - best) continue;
    let d = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0],
        az = poly[j][1],
        dx = poly[i][0] - ax,
        dz = poly[i][1] - az,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))),
        px = x - ax - t * dx,
        pz = z - az - t * dz;
      d = Math.min(d, px * px + pz * pz);
    }
    d = Math.sqrt(d);
    best = Math.max(best, insidePoly(poly, x, z) ? d : -d);
  }
  return best;
}
function joinNormal(e, n, c, s) {
  if (n.degree === 2) {
    const q = n.first === e ? n.second : n.first;
    const sign = (e.a === n) === (q.a === n) ? -1 : 1;
    const C = sign * Math.cos(q.h),
      S = sign * Math.sin(q.h);
    const dot = C * c + S * s;
    if (dot > MAX_TURN) {
      // Intersection of the two parallel offsets. Limit the tip on short
      // switchbacks to keep the opposite side from folding back across traffic.
      // Share a single cross-section at the portal. The tunnel floor
      // used to meet a mitred approach with a square end, leaving a gap.
      const k = n.join / (e.w * (1 + dot));
      return [-(s + S) * k, (c + C) * k, true];
    }
  }
  const width = (n === e.a ? e.flareA : e.flareB) ? Math.max(1, 3.35 / e.w) : 1;
  return [-s * width, c * width, false];
}
// Round a bend between two surface segments with a short parabola. The curve
// stays close to the surveyed line, which steers traffic and collisions.
const BEND_SHIFT = 0.8,
  MAX_BEND = 14,
  MIN_TURN = 0.05;
function bendAt(e, n, out) {
  if (n.degree !== 2) return null;
  const q = n.first === e ? n.second : n.first;
  if (q === e || [e, q].some((r) => r.tube || r.landmark)) return null;
  const sign = q.a === n ? 1 : -1,
    away = [sign * Math.cos(q.h), sign * Math.sin(q.h)];
  const turn = Math.acos(Math.max(-1, Math.min(1, -(out[0] * away[0] + out[1] * away[1]))));
  if (turn < MIN_TURN) return null;
  const half = Math.sin(turn / 2),
    d = Math.min(0.45 * Math.min(e.len, q.len), (2 * BEND_SHIFT) / half, MAX_BEND);
  // Too tight for the inner pavement: keep the mitre.
  if (d < 0.5 || (d * (1 - half * half)) / half < Math.max(e.w, q.w) + 2.2) return null;
  return { d, out, away, parts: turn > 0.3 ? 3 : 2 };
}
export function frame(e, curved = true) {
  const { a, b, h, len } = e,
    s = Math.sin(h),
    c = Math.cos(h);
  const [rx, rz, aJoin] = joinNormal(e, a, c, s),
    [bx, bz, bJoin] = joinNormal(e, b, c, s);
  const start = curved ? bendAt(e, a, [c, s]) : null,
    end = curved ? bendAt(e, b, [-c, -s]) : null;
  const cuts = [];
  if (start) for (let i = 1; i <= start.parts; i++) cuts.push((start.d * i) / start.parts);
  if (end) for (let i = end.parts; i > 0; i--) cuts.push(len - (end.d * i) / end.parts);
  return { a, b, c, s, rx, rz, bx, bz, aJoin, bJoin, start, end, cuts };
}
// A point on the drawn road, u along and v across.
const SPOT = [0, 0],
  QUAD = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
  WALL = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
  PROBE = [0, 0, 0];
export function roadPoint(e, f, u, v, into = [0, 0]) {
  const { a, b, len } = e,
    t = u / len;
  const near = f.start && u < f.start.d ? f.start : f.end && len - u < f.end.d ? f.end : null;
  // Width of the ribbon at a node relative to the segment, without the mitre.
  const ka = f.start ? a.join / e.w : 1,
    kb = f.end ? b.join / e.w : 1;
  const width = v * mix(ka, kb, t);
  if (near) {
    const first = near === f.start,
      n = first ? a : b,
      { d, out, away } = near;
    const k = 0.5 + (0.5 * (first ? u : len - u)) / d, // 0 on the neighbour, 1 on this segment
      far = d * (1 - k) ** 2,
      own = d * k * k;
    const tx = out[0] * k - away[0] * (1 - k),
      tz = out[1] * k - away[1] * (1 - k),
      l = (first ? 1 : -1) / Math.hypot(tx, tz);
    into[0] = n.x + away[0] * far + out[0] * own - tz * l * width;
    into[1] = n.z + away[1] * far + out[1] * own + tx * l * width;
    return into;
  }
  const from = f.start ? f.start.d : 0,
    to = len - (f.end ? f.end.d : 0),
    k = (u - from) / (to - from);
  const nx = mix(f.start ? -f.s : f.rx, f.end ? -f.s : f.bx, k),
    nz = mix(f.start ? f.c : f.rz, f.end ? f.c : f.bz, k);
  into[0] = mix(a.x, b.x, t) + nx * width;
  into[1] = mix(a.z, b.z, t) + nz * width;
  return into;
}
// Use the edge of the rendered ribbon. The nominal OSM width
// alone can put a post in a lane that narrows over the next segment.
export function vergePoint(e, f, t, side, gap) {
  const [x, z] = roadPoint(e, f, t * e.len, side * roadWidth(e, t));
  return [x - side * gap * f.s, z + side * gap * f.c];
}
const layouts = new Map();
function lines(e) {
  const key = e.kind + ':' + e.w + ':' + e.lanes + ':' + e.one;
  if (!layouts.has(key))
    layouts.set(
      key,
      laneLayout({
        width: e.w * 2,
        lanes: e.lanes,
        kind: classes[e.kind],
        oneway: e.one,
        info: { lines: e.kind <= 1 ? 2 : 1 },
      }),
    );
  return layouts.get(key);
}
// Cut footways and railings clear of intersecting carriageways, as in
// deck-barriers.js. Check other roads on the same level, even at a fork.
function clear(world, x, y, z, e, margin = 0.2) {
  return !world.occupied(x, y, z, e, margin);
}
function patch(batch, n, r, tint) {
  const centre = [n.x, n.y + 0.052, n.z];
  const around = (i) => [
    n.x + Math.cos((i * Math.PI) / 6) * r,
    n.y + 0.049,
    n.z + Math.sin((i * Math.PI) / 6) * r,
  ];
  for (let i = 0; i < 12; i++) batch.tri(centre, around(i), around(i + 1), tint);
}
// A fork needs only as much as its narrowest arm, a wider patch would stick out beside the lanes.
function patchRadius(world, n) {
  if (n.patch) return n.patch;
  const arms = n.degree > 2 ? world.area(n.x, n.z, 1).filter((q) => q.a === n || q.b === n) : [],
    fork = arms.length > 2 && arms.every((q) => parallel(q, arms[0]));
  return (n.patch = fork ? Math.min(...arms.map((q) => q.w)) : n.w);
}
const parallel = (e, q) => Math.abs(Math.cos(e.h - q.h)) > 0.9;
// The railing round such a patch on a bridge, where no road leaves it.
function rim(batch, world, n, radius) {
  const roads = world.area(n.x, n.z, radius + 1).filter((q) => !q.tube && Math.abs(heightBeside(q, n.x, n.z) - n.y) < 2);
  if (!roads.some((q) => q.bridge && (q.a === n || q.b === n))) return;
  const STEPS = Math.ceil(radius * 5),
    turn = (2 * Math.PI) / STEPS,
    at = (u, v, y = 0) => {
      const r = radius + v,
        k = u * turn;
      return [n.x + Math.cos(k) * r, n.y + 0.05 + y, n.z + Math.sin(k) * r];
    };
  for (let i = 0; i < STEPS; i++) {
    const [x, , z] = at(i + 0.5, 0.15);
    if (world.bed(x, z) > n.y - 0.6 || world.besideTram?.(x, z) || roads.some((q) => covers(q, x, z))) continue;
    deckSide(batch, at, i, i + 1, 0, 1);
    barrier(batch, { bridge: true, along: i }, at, 0, i, i + 1);
  }
}
// Metres of `e` from its end `n` that stay without a crash barrier: room to
// turn from an ordinary road into a slip road.
const MOUTH = 14;
function mouth(n, e, left = MOUTH) {
  const roads = [...new Set([n.first, n.second, ...n.out])].filter((q) => q && q !== e);
  if (roads.some((q) => q.kind > 1)) return left;
  const next = roads.length === 1 && roads[0];
  return next && next.len < left ? mouth(other(next, n), next, left - next.len) : 0;
}
export function barrier(batch, e, at, v, lo, hi) {
  const l = at(lo, v),
    r = at(hi, v);
  batch.walls.push([
    l[0],
    l[2],
    r[0],
    r[2],
    0.085,
    Math.min(l[1], r[1]) - 0.35,
    Math.max(l[1], r[1]) + 1,
    'rail',
  ]);
  // Lux Drive deck-view's two slim rails, knee rail and posts.
  const bridge = e.bridge;
  const wall = (low, high, tint, start = lo, end = hi, o = v) =>
    batch.quad(at(start, o, low), at(end, o, low), at(end, o, high), at(start, o, high), tint);
  if (bridge) {
    for (const [a, b] of SLIM_RAILS) wall(a, b, 0x69818a);
  } else {
    wall(0.42, 0.71, 0xb7c2c6);
    wall(0.47, 0.52, 0x6f858e);
  }
  const top = bridge ? 1 : 0.69,
    col = bridge ? 0x66767d : 0x788589;
  batch.quad(
    at(lo, v - 0.08, top),
    at(lo, v + 0.08, top),
    at(hi, v + 0.08, top),
    at(hi, v - 0.08, top),
    0xd6dadd,
  );
  const spacing = bridge ? SLIM_POST : 4;
  for (let u = lo + ((spacing - ((lo + e.along) % spacing)) % spacing); u < hi; u += spacing) {
    wall(0, top, col, u - 0.055, u + 0.055);
    batch.quad(at(u, v - 0.07, 0), at(u, v + 0.07, 0), at(u, v + 0.07, top), at(u, v - 0.07, top), col);
  }
}
export function island(batch, m, world, trees) {
  const { x, z, r, e } = m;
  const edges = world.area(x, z, r + 9).filter((e) => e.round);
  let base = 0,
    weight = 0;
  for (const f of edges) {
    if (Math.hypot(f.a.x - x, f.a.z - z) < r + 15) {
      base += f.a.y;
      weight++;
    }
  }
  base = weight ? base / weight : e.a.y;
  const centre = [x, base + Math.min(0.62, r / 5), z];
  function at(i, rad) {
    const X = x + Math.sin((i * Math.PI) / 16) * rad,
      Z = z + Math.cos((i * Math.PI) / 16) * rad;
    // A tunnel or a road below the roundabout is not its ground.
    const y = world.height(X, Z, base);
    return [X, Math.abs(y - base) < 2.5 ? y : base, Z];
  }
  const point = (p, dy) => [p[0], p[1] + dy, p[2]];
  for (let i = 0; i < 32; i++) {
    const a = at(i, r),
      b = at(i + 1, r),
      u = at(i, r * 0.86),
      v = at(i + 1, r * 0.86);
    batch.quad(point(a, -0.42), point(b, -0.42), point(b, 0.26), point(a, 0.26), i % 4 < 2 ? KERB : 0x818b93);
    batch.quad(point(a, 0.26), point(u, 0.28), point(v, 0.28), point(b, 0.26), SLAB);
    batch.tri(centre, point(u, 0.28), point(v, 0.28), r > 2.6 ? 0x7d9e50 : 0xbba99a);
  }
  batch.walls.push([x, z, x, z, Math.max(0.3, r - 0.12), base - 1, base + 0.5, 'island']);
  if (r > 5) trees.push([x, centre[1], z, Math.min(7, r * 0.82)]);
}
// Does another tube reach into this one? Twin tubes side by side do not.
function tubesMeet(world, e) {
  for (let u = 0; u <= e.len; u += 2)
    for (const v of [-1, -0.5, 0, 0.5, 1]) {
      const t = u / e.len,
        side = v * (e.w + 0.95);
      const x = mix(e.a.x, e.b.x, t) - side * Math.sin(e.h),
        z = mix(e.a.z, e.b.z, t) + side * Math.cos(e.h);
      if ([1, 4].some((y) => world.inBore(x, roadHeight(e, t) + y, z, e))) return true;
    }
  return false;
}
// Metres of footway beside each carriageway edge.
const footway = (e, side) => (e.flags & (side < 0 ? 1 : 2) ? (e.kind <= 4 ? 1.85 : 1.43) : 0);
// The road whose footway carries on from this side of `e` at its end `n`: the
// next one around the node, if it leaves more or less straight ahead.
const TURN = 2 * Math.PI,
  STRAIGHT_ON = [2.5, 4.3];
function nextFootway(world, e, n, side, detail) {
  const heading = (q) => Math.atan2(q.b.z - q.a.z, q.b.x - q.a.x) + (q.a === n ? 0 : Math.PI);
  const turn = (e.a === n ? 1 : -1) * side;
  let next = null,
    angle = Infinity;
  for (const q of world.area(n.x, n.z, 1)) {
    if (q === e || (q.a !== n && q.b !== n)) continue;
    const d = (((heading(q) - heading(e)) * turn) % TURN + TURN) % TURN;
    if (d < angle) [next, angle] = [q, d];
  }
  if (!next || angle < STRAIGHT_ON[0] || angle > STRAIGHT_ON[1]) return null;
  if (next.bridge || next.tube || next.landmark) return null;
  const sideward = (next.a === n) === (e.a === n) ? -side : side,
    wide = footway(next, sideward);
  if (!wide) return null;
  const f = frame(next, detail),
    first = next.a === n;
  const at = (u, v, y = 0) => {
    const t = u / next.len,
      [x, z] = roadPoint(next, f, u, sideward * (next.shoulder ? (v * roadWidth(next, t)) / next.w : v));
    return [x, roadHeight(next, t) + 0.07 + y, z];
  };
  const step = next.len / Math.max(1, Math.ceil(next.len / 3)) / 2,
    u = first ? step : next.len - step;
  if (!clear(world, ...at(u, next.w + wide), next) || !clear(world, ...at(u, next.w + 0.36), next, -0.06)) return null;
  return { e: next, wide, end: (v, y) => at(first ? 0 : next.len, next.w + v, y) };
}
// The shader knows the colour of a road. Its corners carry the lane they lie in (red, 32 to a lane),
// the way across (green) and how much traffic clears the snow (blue).
const CLEARED = [250, 240, 220, 175, 150, 95, 60, 40, 60, 25],
  NARROW = 3.3; // m, half of a road on which everybody drives in the middle
function carriageway(e) {
  const marks = e.w > NARROW || e.one ? lines(e).map((l) => l.o) : [],
    lanes = marks.length || e.one ? Math.max(e.one ? 1 : 2, e.lanes) : 1;
  let left = Math.min(...marks),
    right = Math.max(...marks);
  if (!(right - left > 2)) [left, right] = lanes > 1 || e.one ? [-e.w, e.w] : [-1.6, 1.6];
  const wide = (right - left) / lanes,
    place = (v) => Math.max(0, Math.min(255, 32 * ((v - left) / wide + 1)));
  // The kind also carries the direction of the road: asphalt from 64, setts from 160.
  return { lanes: [[place(-e.w), 0, CLEARED[e.kind]], [place(e.w), 255, CLEARED[e.kind]]], kind: (e.flags & 128 ? 160 : 64) + (compass(e, 90) % 90) };
}
const compass = (e, steps) => Math.round((((e.h % Math.PI) + Math.PI) % Math.PI) * (steps / Math.PI));
// Slabs and kerb stones lie along the road: direction (red), the way across (green) and how wide (blue, 5 cm).
const stones = (e, kind, wide) => {
  const turn = compass(e, 255), b = Math.round(wide * 20);
  return { lanes: [[turn, 0, b], [turn, 255, b]], kind };
};
export function street(batch, tube, world, e, detail) {
  const { a, b, w, len } = e;
  const f = frame(e, detail);
  function at(u, v, y = 0, into = [0, 0, 0]) {
    const t = u / len;
    roadPoint(e, f, u, e.shoulder ? (v * roadWidth(e, t)) / w : v, SPOT);
    into[0] = SPOT[0];
    into[1] = roadHeight(e, t) + 0.07 + y;
    into[2] = SPOT[1];
    return into;
  }
  const cuts = [...f.cuts];
  if (e.shoulder) cuts.push(e.shoulder.length, len - e.shoulder.length);
  if (e.rise) cuts.push(e.rise.from, e.rise.to);
  cuts.sort((p, q) => p - q);
  const split = (start, end) => {
    for (let i = 0; i < cuts.length; i++) if (cuts[i] > start + 0.03 && cuts[i] < end - 0.03) return cuts[i];
    return 0;
  };
  // A quad between two edges: v, height at the start, height at the end, of the left and of the right one.
  // Plain numbers, not a pair of lists: there are 30 of these quads to a street.
  function loft(lv, ly0, ly1, rv, ry0, ry1, tint, start, end) {
    if (end - start <= 0.025) return;
    // The corners are copied into the batch at once: four arrays serve every quad.
    const cut = split(start, end);
    if (!cut && tint.lanes) {
      const a = at(start, lv, 0, QUAD[0]),
        b = at(start, rv, 0, QUAD[1]),
        c = at(end, rv, 0, QUAD[2]),
        d = at(end, lv, 0, QUAD[3]),
        left = tint.lanes[0],
        right = tint.lanes[1],
        kind = tint.kind;
      batch.corner(a, left[0], left[1], left[2], kind);
      batch.corner(b, right[0], right[1], right[2], kind);
      batch.corner(c, right[0], right[1], right[2], kind);
      batch.corner(a, left[0], left[1], left[2], kind);
      batch.corner(c, right[0], right[1], right[2], kind);
      batch.corner(d, left[0], left[1], left[2], kind);
      return;
    }
    if (!cut) {
      batch.quad(at(start, lv, ly0, QUAD[0]), at(start, rv, ry0, QUAD[1]), at(end, rv, ry1, QUAD[2]), at(end, lv, ly1, QUAD[3]), tint);
      return;
    }
    const k = (cut - start) / (end - start),
      lm = mix(ly0, ly1, k),
      rm = mix(ry0, ry1, k);
    loft(lv, ly0, lm, rv, ry0, rm, tint, start, cut);
    loft(lv, lm, ly1, rv, rm, ry1, tint, cut, end);
  }
  // Is this spot of the deck free of other roads?  Asked all along both sides: one array for every question.
  const free = (u, v, margin) => {
    const p = at(u, v, 0, PROBE);
    return clear(world, p[0], p[1], p[2], e, margin);
  };
  const strip = (l, r, tint, y = 0, start = 0, end = len) => loft(l, y, y, r, y, y, tint, start, end);
  const up = (v, low, high, tint, start = 0, end = len) => loft(v, low, low, v, high, high, tint, start, end);
  // The ground follows the lower of two adjacent roads in a cutting.
  // Bring the raised verge down to that ground, leaving bridge spans
  // open. Never extend a skirt into another traffic lane below it.
  function support(v, high, tint, start = 0, end = len) {
    if (e.bridge || !detail) return;
    const cut = split(start, end);
    if (cut) {
      support(v, high, tint, start, cut);
      support(v, high, tint, cut, end);
      return;
    }
    const n = Math.ceil((end - start) / 7);
    let prev, base, above;
    for (let i = 0; i <= n; i++) {
      const u = mix(start, end, i / n);
      const p = at(u, v, high, WALL[i % 2]);
      const x = p[0],
        y = p[1],
        z = p[2];
      const roof = world.tunnelRoof(x, z);
      const foot = Math.max(Math.min(y - 0.1, world.bed(x, z) - 0.55), roof);
      const depth = y - foot;
      const lower = depth > 0.15 && !world.occupied(x, foot + 0.55, z, e, 0.12);
      const q = WALL[2 + (i % 2)];
      q[0] = x;
      q[1] = lower ? foot : y;
      q[2] = z;
      if (i && (q[1] < y || base[1] < prev[1])) {
        // Beside a tunnel the wall stays above its roof on the whole piece,
        // or its slanted foot cuts through the corner of the tube.
        const top = Math.max(roof, above, world.tunnelRoof((x + prev[0]) / 2, (z + prev[2]) / 2));
        const lift = (foot, head) => [foot[0], Math.min(head[1], Math.max(foot[1], top)), foot[2]];
        batch.quad(lift(base, prev), lift(q, p), p, prev, tint);
      }
      prev = p;
      base = q;
      above = roof;
    }
  }
  if (detail && e.tube) {
    const shared = tubesMeet(world, e);
    const pieces = shared ? Math.ceil(len / 2) : 1;
    for (let i = 0; i < 2 * pieces; i++) {
      const side = i % 2 ? 1 : -1,
        from = (len * (i >> 1)) / pieces;
      const l = at(from, side * (w + 0.56)),
        r = at(from + len / pieces, side * (w + 0.56));
      if (shared && world.inBore((l[0] + r[0]) / 2, l[1] + 1.5, (l[2] + r[2]) / 2, e)) continue;
      // Under a second, higher tube the wall ends below that road.
      const high = shared && world.inBore((l[0] + r[0]) / 2, l[1] + 4.2, (l[2] + r[2]) / 2, e) ? 1.9 : 4.6;
      batch.walls.push([
        l[0],
        l[2],
        r[0],
        r[2],
        0.1,
        Math.min(l[1], r[1]) - 0.4,
        Math.max(l[1], r[1]) + high,
        'tunnel',
      ]);
    }
    tube.add(e, f, world, shared);
    return;
  }
  strip(-w, w, carriageway(e));
  if (!detail) return;
  const leftCut = a.degree > 2 ? Math.min(len * 0.5, a.w + 1) : 0,
    rightCut = b.degree > 2 ? Math.min(len * 0.5, b.w + 1) : 0;
  for (const [n, joined, t] of [
    [a, f.aJoin, 0],
    [b, f.bJoin, len],
  ]) {
    if (!joined && n.first === e) {
      patch(batch, n, patchRadius(world, n), ASPHALT);
      rim(batch, world, n, patchRadius(world, n));
    }
    if (n.cross === e) {
      const sw = Math.min(1.64, w * 0.6);
      for (let v = -w + 0.29; v < w - 0.5; v += 0.92) strip(v, v + 0.48, WHITE, 0.062, t - sw, t + sw);
    }
    if (
      (controls(n, e) || n.give || (n.degree > 2 && e.kind >= 6)) &&
      (!e.one || n === b) &&
      len > 9 &&
      !e.round
    ) {
      const u = t ? len - stopLine(n, e) : stopLine(n, e);
      const l = e.one ? -w + 0.28 : t ? 0.14 : -w + 0.28,
        r = e.one || t ? w - 0.28 : -0.14;
      if (n.give && !n.light)
        for (let v = l; v < r - 0.15; v += 0.78)
          strip(v, Math.min(r, v + 0.45), WHITE, 0.044, u - 0.18, u + 0.18);
      else strip(l, r, WHITE, 0.044, u - 0.13, u + 0.13);
    }
  }
  const first = Math.max(leftCut, a.cross ? 2 : 0),
    last = len - Math.max(rightCut, b.cross ? 2 : 0);
  if (e.round && e.lanes > 1) {
    // Short, frequent guide marks follow each curved lane. Avoid painting
    // full-width edge lines across the exits.
    for (let i = 1; i < e.lanes; i++) {
      const v = w * ((2 * i) / e.lanes - 1);
      for (let u = -(e.along % 4.5); u < len; u += 4.5)
        strip(v - 0.075, v + 0.075, WHITE, 0.034, Math.max(0, u), Math.min(len, u + 1.55));
    }
  }
  if (!e.round && e.kind <= 6 && e.lanes >= 1 && (e.one || e.kind < 6 || e.w >= 3.4)) {
    const merging = e.one ? besides(world, e).filter((q) => parallel(e, q)) : [];
    for (const l of lines(e)) {
      const v = l.o;
      const inside = (u) => {
        const [x, y, z] = at(u, v);
        return merging.some((q) => covers(q, x, z, -0.25) && Math.abs(heightBeside(q, x, z) - y) < 1);
      };
      const dash = (u, t) => {
        if (a.degree > 2) while (u < t && !free(u, v, -0.12)) u += 0.48;
        if (b.degree > 2) while (t > u && !free(t, v, -0.12)) t -= 0.48;
        if (t - u > 0.3) strip(v - MARK.lineHalf, v + MARK.lineHalf, WHITE, 0.034, u, t);
      };
      if (l.dashed) {
        for (
          let u = Math.floor((first + e.along) / MARK.dashPeriod) * MARK.dashPeriod - e.along;
          u < last;
          u += MARK.dashPeriod
        )
          if (!merging.length || !inside(u + MARK.dashLength / 2)) dash(Math.max(first, u), Math.min(last, u + MARK.dashLength));
      } else if (!merging.length) dash(first, last);
      else {
        // Where two carriageways run into one, the line between them ends.
        const n = Math.ceil((last - first) / 2);
        let from = null;
        for (let i = 0; i <= n; i++) {
          const u = mix(first, last, i / n),
            free = i < n && !inside(mix(first, last, (i + 0.5) / n));
          if (free) from ??= u;
          else if (from !== null) {
            dash(from, u);
            from = null;
          }
        }
      }
    }
    if (e.one && e.kind > 0 && len > 24 && e.lanes === 1) {
      const k = len * 0.48;
      batch.tri(at(k, -0.68, 0.04), at(k + 1.6, 0, 0.04), at(k, 0.68, 0.04), WHITE);
      strip(-0.16, 0.16, WHITE, 0.04, k - 1.6, k + 0.1);
    }
  }
  if (e.landmark) return;
  // What lies beside the deck at a point: nothing, another lane on this level, or one across a gap.
  const neighbours = e.bridge ? besides(world, e) : [],
    discs = [a, b].filter((n) => n.degree !== 2);
  function beside(u, v, side) {
    const [X, , Z] = at(u, v + (side * MEDIAN) / 2),
      close = neighbours.filter((q) => covers(q, X, Z, MEDIAN / 2));
    for (let g = 0.1; (close.length || discs.length) && g <= MEDIAN; g += 0.25) {
      const [x, y, z] = at(u, v + side * g),
        disc = discs.find((n) => Math.hypot(x - n.x, z - n.z) < patchRadius(world, n));
      if (disc) return { g, step: disc.y + 0.05 - y };
      const q = close.find((q) => covers(q, x, z) && Math.abs(heightBeside(q, x, z) - y) < 3.7);
      if (q) return { g, step: heightBeside(q, x, z) + 0.07 - y };
    }
    return null;
  }
  // The edge of a bridge: a railing wherever it goes down, paving up to a second carriageway on the same level.
  function bridgeSide(side, v, hw) {
    const n = neighbours.length + discs.length ? Math.ceil(len) : 1,
      level = (m) => m && Math.abs(m.step) < LEVEL,
      parts = [];
    for (let i = 0; i < n; i++) {
      const l = (len * i) / n,
        r = (len * (i + 1)) / n,
        m = beside((l + r) / 2, v, side);
      let part;
      if (m && m.g < 0.3 && m.step > -LEVEL && beside((l + r) / 2, v + side * 0.45, side)?.g < 0.3) part = { kind: 'open' };
      else if (level(m) && m.g >= 0.3) {
        const [p, q] = [l + 0.02, r - 0.02].map((u) => beside(u, v, side)).map((k) => (level(k) ? k : m));
        part = { kind: 'fill', from: p.g, to: q.g, y0: p.step, y1: q.step };
      } else {
        const g = m ? m.g : MEDIAN;
        part = { kind: 'rail', walk: hw && g > hw + 0.6, ledge: Math.min(LEDGE, g * 0.45) };
      }
      const before = parts.at(-1);
      if (before && part.kind === before.kind && part.kind !== 'fill' && part.walk === before.walk && part.ledge === before.ledge) before.r = r;
      else parts.push({ ...part, l, r });
    }
    const to = (u, o, y) => at(u, v + side * o, y);
    parts.forEach((part, i) => {
      if (part.kind === 'fill') {
        const { l, r, from, to: till, y0, y1 } = part;
        const row = (k, o, y) => [to(l, k ? from : o, k ? y0 + y : y), to(r, k ? till : o, k ? y1 + y : y)];
        // The slabs lie across the whole gap, the other bridge lays the same ones: only the kerbs stand out.
        const rows = [row(0, 0, -0.1), row(0, 0, 0.1), row(0, 0.19, 0.105), row(0, 0, 0.09), row(1, 0, 0.09)];
        const put = (a, b, tint) => {
          const [inner, outer] = tint.lanes;
          batch.blend([a[0], b[0], b[1]], [inner, outer, outer], tint.kind);
          batch.blend([a[0], b[1], a[1]], [inner, outer, inner], tint.kind);
        };
        batch.quad(rows[0][0], rows[1][0], rows[1][1], rows[0][1], 0xaeaba3);
        put(rows[1], rows[2], stones(e, 16, 0.19));
        put(rows[3], rows[4], stones(e, 15, Math.max(from, till)));
        batch.quad(to(l, 0, -0.86), to(r, 0, -0.86), to(r, till, -0.86), to(l, from, -0.86), CONCRETE.under);
        // Where the other carriageway leaves, the paving ends at a railing.
        for (const [other, u, wide] of [[parts[i - 1], l, from], [parts[i + 1], r, till]])
          if (other?.kind === 'rail' && wide > 0.3) {
            const across = (o, _, y) => to(u, o, y);
            barrier(batch, { bridge: true, along: 0 }, across, 0, 0, wide);
          }
        return;
      }
      if (part.kind === 'open') return;
      // Straight pieces between the cuts of a bend.
      const stops = [part.l, ...cuts.filter((c) => c > part.l + 0.05 && c < part.r - 0.05), part.r];
      for (let k = 1; k < stops.length; k++) {
        const [l, r] = [stops[k - 1], stops[k]];
        let out = v + side * part.ledge;
        if (part.walk) {
          out = v + side * hw;
          loft(v, -0.1, -0.1, v, KERB_TOP, KERB_TOP, 0xaeaba3, l, r);
          strip(v - side * 0.19, v, 0x7f7b73, 0.014, l, r);
          loft(v, KERB_TOP + 0.009, KERB_TOP + 0.009, v + side * 0.19, KERB_TOP + 0.009, KERB_TOP + 0.009, stones(e, 16, 0.19), l, r);
          loft(v + side * 0.19, KERB_TOP, KERB_TOP, out, KERB_TOP, KERB_TOP, stones(e, 15, hw - 0.19), l, r);
        } else if (part.ledge) strip(v, out, CONCRETE.light, 0.02, l, r);
        underside(batch, at, l, r, v, out);
        deckSide(batch, at, l, r, out, side);
        barrier(batch, e, at, out, l, r);
      }
    });
  }
  // Keep the whole embankment connected to the ribbon, even on steep slopes.
  for (const side of [-1, 1]) {
    const v = side * w,
      hw = footway(e, side);
    if (e.bridge) {
      bridgeSide(side, v, hw);
      continue;
    }
    up(v, -1.25, 0, 0x837f70);
    support(v, -1.25, 0x766f64);
    const guard = e.kind === 0 && !e.round;
    const kerb = stones(e, 16, 0.19), slabs = stones(e, 15, hw - 0.19);
    if (!guard) {
      // Between two carriageways: half of a low kerbed island, the other road builds the rest.
      // The map may ask for a footway where there is no room for one.
      const n = Math.ceil(len / 7), widest = hw ? hw + 0.2 : ISLAND;
      const gap = (u) => {
        for (let g = 0.5; g <= widest; g += 0.25) if (!free(u, v + side * g, 0)) return g / 2;
        return 0;
      };
      for (let i = 0; i < n; i++) {
        const l = (len * i) / n, r = (len * (i + 1)) / n;
        // Half the gap to the other carriageway at both ends, on a one-way road with one beside it all along.
        let near = 0,
          far = 0;
        if (e.one && (near = gap(l + 0.1)) > 0.3 && gap((l + r) / 2) > 0.3 && (far = gap(r - 0.1)) > 0.3) {
          const row = (x, y) => [at(l, v + side * (x < 0 ? near : x), y), at(r, v + side * (x < 0 ? far : x), y)];
          const rows = [row(0, -0.1), row(0, 0.09), row(0.19, 0.095), row(-1, 0.1)];
          [0xaeaba3, 0, batch.verge || GRASS].forEach((tint, k) => tint && batch.quad(rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1], tint));
          const [[p, q], [p2, q2]] = [rows[1], rows[2]], [inner, outer] = kerb.lanes;
          batch.blend([p, p2, q2], [inner, outer, outer], kerb.kind);
          batch.blend([p, q2, q], [inner, outer, inner], kerb.kind);
          continue;
        }
        // A shoulder of grass instead of a bare edge.
        if (!hw && free(l, v + side * 0.62, 0) && free((l + r) / 2, v + side * 0.62, 0) && free(r, v + side * 0.62, 0))
          loft(v, 0.004, 0.004, v + side * SHOULDER, -0.36, -0.36, batch.verge || GRASS, l, r);
      }
      if (!hw) continue;
    }
    const open = guard && !hw;
    const lo = guard ? Math.max(leftCut, open ? mouth(a, e) : 0) : 0,
      hi = guard ? len - Math.max(rightCut, open ? mouth(b, e) : 0) : len;
    if (hi - lo < 0.15) continue;
    const segments = Math.max(1, Math.ceil((hi - lo) / (guard ? 5 : 3)));
    const [before, after] = hw && !guard ? [a, b].map((n) => nextFootway(world, e, n, side, detail)) : [];
    let start = null;
    // The outside of a bend at a junction: close the gap between two footways.
    function wedge(next, u, top) {
      if (e.id > next.e.id) return;
      const [inner, outer] = [at(u, v, top), at(u, v + side * hw, top)],
        [inner2, outer2] = [next.end(0, top), next.end(next.wide, top)];
      if (Math.hypot(outer[0] - outer2[0], outer[2] - outer2[2]) < 0.05) return;
      batch.quad(at(u, v, -0.55), inner, inner2, next.end(0, -0.55), 0x8e8f8b);
      batch.quad(inner, outer, outer2, inner2, SLAB);
      batch.quad(at(u, v, top + 0.009), at(u, v + side * 0.19, top + 0.009), next.end(0.19, top + 0.009), next.end(0, top + 0.009), KERB);
      batch.quad(outer, at(u, v + side * (hw + VERGE), -0.3), next.end(next.wide + VERGE, -0.3), outer2, batch.verge || GRASS);
    }
    function section(left, right, from = left, to = right) {
      const bend =
        split(left, right) ||
        (hw && right - left > 2.2 * RAMP
          ? left === from
            ? left + RAMP
            : right === to
              ? right - RAMP
              : 0
          : 0);
      if (bend) {
        section(left, bend, from, to);
        section(bend, right, from, to);
        return;
      }
      if (hw) {
        const lower = (a.cross && left < 2) || (b.cross && right > len - 2);
        const top = lower ? KERB_LOW : KERB_TOP,
          // Slope the ends of a footway down to the ground at a junction.
          y0 = left === from && !(before && left === 0) ? 0.02 : top,
          y1 = right === to && !(after && right === len) ? 0.02 : top,
          outer = v + side * hw;
        loft(v, -0.55, -0.55, v, y0, y1, 0xaeaba3, left, right);
        strip(v - side * 0.19, v, 0x7f7b73, 0.014, left, right);
        loft(v, y0 + 0.009, y1 + 0.009, v + side * 0.19, y0 + 0.009, y1 + 0.009, kerb, left, right);
        loft(v + side * 0.19, y0, y1, outer, y0, y1, slabs, left, right);
        if (before && left === 0) wedge(before, 0, top);
        if (after && right === len) wedge(after, len, top);
        loft(outer, y0, y1, outer + side * VERGE, -0.3, -0.3, batch.verge || GRASS, left, right);
        support(outer + side * VERGE, -0.3, 0x8e897e, left, right);
      }
      if (guard) {
        const r = v + side * (hw || 0.45);
        if (!hw) strip(v, r, 0x909597, 0.02, left, right);
        barrier(batch, e, at, r, left, right);
      }
    }
    for (let i = 0; i <= segments; i++) {
      const u = mix(lo, hi, i / segments),
        mid = u + (hi - lo) / segments / 2;
      const ok =
        i < segments &&
        free(mid, v + side * (hw || 0.43)) &&
        (!hw || free(mid, v + side * 0.36, -0.06));
      if (ok && start == null) start = u;
      if (!ok && start != null) {
        section(start, u);
        start = null;
      }
    }
  }
  if (e.bridge) {
    underside(batch, at, 0, len, -w, w);
    piers(batch, world, at, len, e.along, w, [f.c, f.s]);
  }
}
