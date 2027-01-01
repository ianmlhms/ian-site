// Bridges: carriageways side by side on one level, piers that stand between the tracks, and the deck of the tram.
import { roadHeight, roadWidth } from './profiles.js';
import { barrier } from './streets.js';
export const CONCRETE = { light: 0xb5b2a9, face: 0x9c9a93, under: 0x8a8882 }; // kind 17 in ground.js
const clamp = (t) => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;
const onRoad = (e, x, z) => {
  const dx = e.b.x - e.a.x,
    dz = e.b.z - e.a.z;
  return clamp(((x - e.a.x) * dx + (z - e.a.z) * dz) / (e.len * e.len));
};
const away = (e, t, x, z) => Math.hypot(x - mix(e.a.x, e.b.x, t), z - mix(e.a.z, e.b.z, t));
/** The height of a road beside a point. */
export const heightBeside = (e, x, z) => roadHeight(e, onRoad(e, x, z));

/** Whether the strip of a road lies at a point. */
export function covers(e, x, z, pad = 0) {
  const c = Math.cos(e.h),
    s = Math.sin(e.h),
    u = (x - e.a.x) * c + (z - e.a.z) * s;
  return u > -0.05 - pad && u < e.len + 0.05 + pad && Math.abs((z - e.a.z) * c - (x - e.a.x) * s) < roadWidth(e, clamp(u / e.len)) + pad;
}
/** Roads that may lie beside a bridge, without the next pieces of its own road. */
export const besides = (world, e) =>
  world
    .area((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, e.len / 2 + e.w + 5)
    .filter((q) => q !== e && !q.tube && ![e.a, e.b].some((n) => n.degree === 2 && (q.a === n || q.b === n)));

const BESIDE = 7, // m between two carriageways of one bridge
  APART = 2.5, // m of height, more are two bridges
  OVER_RAIL = 6.6,
  OVER_ROAD = 5.5,
  SPREAD = 90, // m of the approaches that take up a change
  GRADE = 0.07,
  RAMP = 0.06, // of the tram
  MORE = 0.05, // slope that the road to a bridge may gain
  ROUNDS = 90;
const deck = (e) => e.bridge && !e.tube && !e.landmark;
/** The survey gives every carriageway its own bumpy heights. A bridge gets a calm profile, and two carriageways beside
 *  each other lie on one deck. What is below keeps its headroom. */
export function levelDecks(edges, area, rails) {
  const arms = new Map(), // node of a bridge -> its roads
    pairs = [],
    limits = [];
  const bridges = edges.filter(deck);
  for (const e of bridges)
    for (const n of [e.a, e.b]) {
      if (!arms.has(n)) arms.set(n, []);
      arms.get(n).push(e);
    }
  const meets = (n) => area(n.x, n.z, 1).filter((q) => q.a === n || q.b === n);
  const loose = new Set([...arms.keys()].filter((n) => !n.tubes && meets(n).every(deck)));
  // The end of a bridge can move as far as the road to it has room for: [metre on the way, node] and the most.
  const ends = new Map();
  for (const n of arms.keys()) {
    if (loose.has(n) || n.degree !== 2 || n.tubes || n.first.landmark || n.second.landmark) continue;
    const way = [];
    let e = deck(n.first) ? n.second : n.first,
      m = n,
      far = 0;
    for (;;) {
      m = e.a === m ? e.b : e.a;
      far += e.len;
      if (far > SPREAD || arms.has(m) || m.degree !== 2 || m.tubes) break;
      way.push([far, m]);
      e = m.first === e ? m.second : m.first;
    }
    ends.set(n, { way, far: Math.min(far, SPREAD), y: n.y });
  }
  for (const [n, list] of arms) {
    const e = list[0];
    for (const q of area(n.x, n.z, 1)) {
      if (!deck(q) || q.layer !== e.layer || q.a === n || q.b === n || Math.abs(Math.cos(e.h - q.h)) < 0.9) continue;
      const t = onRoad(q, n.x, n.z),
        gap = away(q, t, n.x, n.z) - e.w - q.w;
      if (gap > (t > 0 && t < 1 ? BESIDE : 2) || Math.abs(roadHeight(q, t) - n.y) > APART) continue;
      pairs.push({ n, q, t });
    }
  }
  for (const e of bridges) {
    const steps = Math.ceil(e.len / 6);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        x = mix(e.a.x, e.b.x, t),
        z = mix(e.a.z, e.b.z, t),
        y = roadHeight(e, t),
        r = rails.near(x, z);
      let least = r ? r.y + OVER_RAIL : -Infinity;
      for (const q of area(x, z, 1)) {
        const k = onRoad(q, x, z),
          h = roadHeight(q, k);
        if (q.layer < e.layer && h < y - 2.5 && away(q, k, x, z) < q.w + e.w) least = Math.max(least, h + OVER_ROAD);
      }
      if (least > -Infinity) limits.push({ e, t, y: Math.min(y, least) });
    }
  }
  const move = (n, d) => {
    const end = ends.get(n);
    if (end) n.y = Math.max(end.y - MORE * end.far, Math.min(end.y + MORE * end.far, n.y + d));
    else if (loose.has(n)) n.y += d;
  };
  for (let k = 0; k < 2 * ROUNDS; k++) {
    // First the calm profile, then the same height on both sides.
    for (const n of k < ROUNDS ? loose : []) {
      let sum = 0,
        weight = 0;
      for (const e of arms.get(n)) {
        sum += (e.a === n ? e.b : e.a).y / e.len;
        weight += 1 / e.len;
      }
      if (arms.get(n).length > 1) n.y += 0.6 * (sum / weight - n.y);
    }
    for (const { n, q, t } of pairs) {
      const d = (mix(q.a.y, q.b.y, t) - n.y) / (1 + (1 - t) ** 2 + t ** 2);
      move(n, d);
      move(q.a, -d * (1 - t));
      move(q.b, -d * t);
    }
    for (const e of k < ROUNDS ? [] : bridges) {
      const over = e.b.y - e.a.y,
        d = (over - Math.sign(over) * Math.min(Math.abs(over), GRADE * e.len)) / 2;
      move(e.a, d);
      move(e.b, -d);
    }
    for (const { e, t, y } of limits) {
      const d = y - mix(e.a.y, e.b.y, t);
      if (d <= 0) continue;
      const s = (1 - t) ** 2 + t ** 2;
      move(e.a, (d * (1 - t)) / s);
      move(e.b, (d * t) / s);
    }
  }
  for (const [n, { way, far, y }] of ends) for (const [metre, m] of way) m.y += (n.y - y) * (1 - metre / far);
}

const DEPTH = 0.86, // m from the carriageway to the underside
  INSET = 0.5; // m: the girder stands back under the edge
/** The side of a deck: a light edge beam, the girder behind it. `at(u, out, y)`, out from the edge. */
export function deckSide(batch, at, lo, hi, out, dir, top = 0.16) {
  const face = (v0, y0, v1, y1, tint) => batch.quad(at(lo, v0, y0), at(hi, v0, y0), at(hi, v1, y1), at(lo, v1, y1), tint);
  const edge = out + dir * 0.06,
    girder = out - dir * INSET;
  face(out - dir * 0.16, top, edge, top, CONCRETE.light);
  face(edge, -0.34, edge, top, CONCRETE.light);
  face(girder, -0.34, edge, -0.34, CONCRETE.under);
  face(girder, -DEPTH, girder, -0.34, CONCRETE.face);
}
export const underside = (batch, at, lo, hi, left, right) =>
  batch.quad(at(lo, left, -DEPTH), at(hi, left, -DEPTH), at(hi, right, -DEPTH), at(lo, right, -DEPTH), CONCRETE.under);

const EVERY = 27, // m between two piers
  LOW = 3.6; // m under the deck: no room for a pier
function box(batch, p, [dx, dz], along, across, low, high, tint) {
  const at = (u, v, y) => [p[0] + dx * u - dz * v, y, p[2] + dz * u + dx * v];
  const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [u * along, v * across]);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % 4]];
    batch.quad(at(...a, low), at(...b, low), at(...b, high), at(...a, high), tint);
  }
  for (const y of [low, high]) batch.quad(...ring.map((q) => at(...q, y)), tint);
}
/** Columns with a beam on top and bearings between it and the deck. `at(u, v, y)` as above, `half` the width of the deck. */
export function piers(batch, world, at, len, along, half, dir) {
  for (let u = EVERY / 2 - (along % EVERY); u < len; u += EVERY) {
    if (u < 0.5) continue;
    // Not on a track, not in a road and not in a tunnel under it: a little to the front or the back.
    const clear = (s) => {
      if (s < 0.4 || s > len - 0.4) return false;
      for (const v of [-half * 0.7, 0, half * 0.7]) {
        const [x, y, z] = at(s, v, 0),
          r = world.rails.near(x, z),
          q = world.near(x, z, undefined, true);
        if ((r && r.dist < 2.4) || (q && q.dist < q.e.w + 1.2) || world.tunnelRoof(x, z) > -Infinity || y - world.bed(x, z) < LOW) return false;
      }
      return true;
    };
    const s = [0, 2.5, -2.5, 5, -5, 8, -8].map((d) => u + d).find(clear);
    if (s === undefined) continue;
    const top = at(s, 0, -DEPTH),
      cap = top[1] - 0.14;
    box(batch, top, dir, 0.75, half * 0.86, cap - 0.75, cap, CONCRETE.light);
    const n = Math.max(1, Math.round(half / 2.3));
    for (let i = 0; i < n; i++) {
      const v = n > 1 ? half * 0.66 * ((2 * i) / (n - 1) - 1) : 0,
        p = at(s, v, 0);
      box(batch, p, dir, 0.5, n > 1 ? 0.5 : half * 0.4, world.bed(p[0], p[2]) - 0.6, cap - 0.75, CONCRETE.face);
      box(batch, p, dir, 0.3, 0.3, cap, top[1], 0x3c4043);
    }
  }
}

const STEP = 4, // m along the track
  REACH = 9, // m from a track to the road on the same bridge
  PAVED = 2.9, // m from the track to the railing: the masts stand here
  BED = 1.5,
  UNDER_BED = 0.05;
/** The tram on a bridge: the level of its track, and the deck under it up to the road or the other track. */
export function tramDecks(world, ways, network) {
  const spans = ways.filter(([flags]) => (flags & 3) === 3).map(([, p]) => p.map((v) => v / 10));
  const near = (x, z) => {
    for (const p of spans)
      for (let i = 2; i < p.length; i += 2) {
        if (Math.max(p[i], p[i - 2]) < x - 1.2 || Math.min(p[i], p[i - 2]) > x + 1.2) continue;
        const dx = p[i] - p[i - 2],
          dz = p[i + 1] - p[i - 1],
          t = clamp(((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (dx * dx + dz * dz || 1));
        if (Math.hypot(x - p[i - 2] - t * dx, z - p[i - 1] - t * dz) < 1.2) return true;
      }
    return false;
  };
  // The road beside the track, if it is on the same bridge.
  function road(x, z, dx, dz, reach = REACH) {
    let best = null;
    for (const e of world.area(x, z, reach)) {
      if (!e.bridge || e.tube || Math.abs(Math.cos(e.h) * dx + Math.sin(e.h) * dz) < 0.85) continue;
      const t = onRoad(e, x, z),
        gap = away(e, t, x, z) - e.w;
      if (gap < (best?.gap ?? reach)) best = { e, gap, y: roadHeight(e, t) };
    }
    return best;
  }
  const levels = new Map(),
    cell = (x, z) => Math.round(x) * 131072 + Math.round(z),
    runs = [];
  for (const track of network.tracks) {
    let run = null;
    for (let s = 0; s <= track.length; s += 1) {
      const p = track.at(s, {});
      if (!near(p.x, p.z)) {
        run = null;
        continue;
      }
      if (!run) runs.push((run = { track, points: [] }));
      run.points.push({ s, ...p, road: road(p.x, p.z, p.dx, p.dz) });
    }
  }
  // Over the railway the deck keeps its headroom, ramps lead up to it.
  function clearRails(track, points, known) {
    const need = points.flatMap((p) => {
      const rail = world.rails.near(p.x, p.z);
      return rail && rail.dist < 4 ? [[p.s, rail.y + OVER_RAIL]] : [];
    });
    const least = (s) => need.reduce((y, [u, h]) => Math.max(y, h - Math.max(0, Math.abs(s - u) - 6) * RAMP), -Infinity);
    points.forEach((p, i) => (known[i] = Math.max(known[i], least(p.s))));
    for (const [step, add] of [[-1, 'unshift'], [1, 'push']])
      for (let s = points.at(step < 0 ? 0 : -1).s + step; s > 0 && s < track.length; s += step) {
        const p = track.at(s, {}),
          y = least(s);
        if (y < world.height(p.x, p.z)) break;
        points[add]({ s, ...p, road: null });
        known[add](y);
      }
  }
  for (const { track, points } of runs) {
    const landmark = points.some((p) => p.road?.e.landmark);
    // Between the places with a road beside it the track runs straight on, its ends lie on the ground.
    const ground = ({ x, z }) => world.height(x, z),
      known = points.map((p, i) => (p.road ? p.road.y : i === 0 || i === points.length - 1 ? ground(p) : NaN));
    for (let i = 0, last = 0; i < points.length; i++) {
      if (Number.isNaN(known[i])) continue;
      for (let k = last + 1; k < i; k++) known[k] = mix(known[last], known[i], (k - last) / (i - last));
      last = i;
    }
    points.landmark = landmark;
    if (landmark) continue;
    clearRails(track, points, known);
    points.forEach((p, i) => {
      p.y = known[i] + 0.075;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const k = cell(p.x + dx, p.z + dz);
        if (!levels.has(k) || (!dx && !dz)) levels.set(k, p.y);
      }
    });
  }
  const level = (x, z) => levels.get(cell(x, z)) ?? null;
  // The squares of 4 m with such a deck: a road beside it needs no railing of its own there.
  const square = (x, z) => Math.floor(x / 4) * 32768 + Math.floor(z / 4),
    squares = new Set(runs.filter(({ points }) => !points.landmark).flatMap(({ points }) => points.flatMap(({ x, z }) => [-4, 0, 4].flatMap((dx) => [-4, 0, 4].map((dz) => square(x + dx, z + dz))))));
  world.besideTram = (x, z) => squares.has(square(x, z));
  // The next thing beside the track on this deck: how far, and its height.
  function beside(p, side) {
    const nx = -p.dz * side,
      nz = p.dx * side;
    let best = null;
    for (const track of network.tracks) {
      if (track === p.track) continue;
      const q = track.project(p.x, p.z, {});
      if (q.dist > REACH) continue;
      const o = track.at(q.s, {}),
        v = (o.x - p.x) * nx + (o.z - p.z) * nz;
      if (v > 1.5 && near(o.x, o.z)) best = { v: v / 2, y: (track.level(q.s) - p.track.level(p.s)) / 2 };
    }
    const roads = world.area(p.x, p.z, REACH + 2).filter((e) => !e.tube);
    for (let v = BED + 0.05; v < (best?.v ?? REACH); v += 0.1) {
      const x = p.x + nx * v,
        z = p.z + nz * v,
        e = roads.find((e) => covers(e, x, z) && Math.abs(heightBeside(e, x, z) + 0.07 - p.track.level(p.s)) < 0.7);
      if (e) return { v, y: heightBeside(e, x, z) + 0.07 - p.track.level(p.s), e };
    }
    return best;
  }
  function build(batch, x0, z0) {
    for (const { track, points } of runs) {
      if (points.landmark) continue;
      const rows = [];
      const row = (i) =>
        (rows[i] ??= (() => {
          const p = { ...points[i], track };
          return { p, y: track.level(p.s), sides: [-1, 1].map((side) => beside(p, side)) };
        })());
      for (let i = 0; i + 1 < points.length; i += STEP) {
        const k = Math.min(points.length - 1, i + STEP),
          m = points[i];
        if (m.x < x0 || m.x >= x0 + 250 || m.z < z0 || m.z >= z0 + 250) continue;
        const a = row(i),
          b = row(k);
        // u along, v across, y over the track
        const len = b.p.s - a.p.s,
          at = (u, v, y = 0) => {
            const t = u / len;
            return [mix(a.p.x - a.p.dz * v, b.p.x - b.p.dz * v, t), mix(a.y, b.y, t) + y, mix(a.p.z + a.p.dx * v, b.p.z + b.p.dx * v, t)];
          };
        batch.quad(at(0, -BED, -UNDER_BED), at(len, -BED, -UNDER_BED), at(len, BED, -UNDER_BED), at(0, BED, -UNDER_BED), CONCRETE.light);
        underside(batch, at, 0, len, -BED, BED);
        [-1, 1].forEach((side, j) => {
          const [p, q] = [a.sides[j], b.sides[j]];
          if (p && q) {
            const out = (u, d) => at(u, side * (u ? q.v : p.v), d + (u ? q.y : p.y));
            batch.quad(at(0, side * BED, -UNDER_BED), at(len, side * BED, -UNDER_BED), out(len, -0.04), out(0, -0.04), CONCRETE.light);
            batch.quad(at(0, side * BED, -DEPTH), at(len, side * BED, -DEPTH), out(len, -DEPTH), out(0, -DEPTH), CONCRETE.under);
            return;
          }
          const o = side * PAVED;
          batch.quad(at(0, side * BED, -UNDER_BED), at(len, side * BED, -UNDER_BED), at(len, o, 0), at(0, o, 0), CONCRETE.light);
          underside(batch, at, 0, len, side * BED, o);
          deckSide(batch, at, 0, len, o, side);
          barrier(batch, { bridge: true, along: a.p.s }, at, o - side * 0.08, 0, len);
        });
        const centre = [a.p.dx, a.p.dz];
        piers(batch, world, at, len, a.p.s, BED + 0.6, centre);
      }
    }
  }
  return { level, build };
}
