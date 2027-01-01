/* A plan becomes a place: land around the road, triangles to drive on, rails, houses, rocks, trees. Core. */
import { createRng } from '../lux-roam/noise.js';
import { clamp, datan2, dcos, dsin, len, lerp, smooth } from './dmath.js';
import { createSurface } from './surface.js';
import { MAT, WORLDS } from './worlds.js';
import { STEP } from './plan.js';

const CELL = 4, MARGIN = 120;          // m: the grid of the land, and how far it goes beyond the road
const BANKS = 27;                      // m in which the road melts into the country
const UNDER = 0.32;                    // m the land stays under the road
const VERGE = 1.8;                     // m of sloping edge beside the road

function shapeLand(plan) {
  const { main, alts, ponds, land, box } = plan, all = [main, ...alts.map((a) => a.ribbon)];
  const x0 = Math.floor((box[0] - MARGIN) / CELL) * CELL, z0 = Math.floor((box[2] - MARGIN) / CELL) * CELL;
  const cols = Math.ceil((box[1] + MARGIN - x0) / CELL) + 1, rows = Math.ceil((box[3] + MARGIN - z0) / CELL) + 1, N = cols * rows;
  const heights = new Float64Array(N), wet = new Float64Array(N), sum = new Float64Array(N), weight = new Float64Array(N), edge = new Float64Array(N).fill(1e9), roof = new Float64Array(N).fill(1e9);
  for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
    const x = x0 + i * CELL, z = z0 + k * CELL, o = k * cols + i;
    let h = land(x, z);
    for (const p of ponds) {
      const dx = x - p.x, dz = z - p.z, a = (dx * p.c + dz * p.s) / p.along, b = (-dx * p.s + dz * p.c) / p.across, e = Math.sqrt(a * a + b * b);
      if (e > 1.6) continue;
      const w = smooth(1.5, 0.85, e);
      h = lerp(h, Math.min(h, p.level - 2.6), w); wet[o] = Math.max(wet[o], w);
    }
    heights[o] = h;
  }
  for (const r of all) for (let i = 0; i < r.n; i++) {
    const reach = r.hw[i] + BANKS, i0 = Math.max(0, Math.ceil((r.x[i] - reach - x0) / CELL)), i1 = Math.min(cols - 1, Math.floor((r.x[i] + reach - x0) / CELL));
    const k0 = Math.max(0, Math.ceil((r.z[i] - reach - z0) / CELL)), k1 = Math.min(rows - 1, Math.floor((r.z[i] + reach - z0) / CELL));
    const air = r.gap[i] && (i === 0 || r.gap[i - 1]);
    for (let k = k0; k <= k1; k++) for (let c = i0; c <= i1; c++) {
      const dx = x0 + c * CELL - r.x[i], dz = z0 + k * CELL - r.z[i], dist = len(dx, dz), e = dist - r.hw[i];
      if (e > BANKS) continue;
      const o = k * cols + c, lat = clamp(-dx * r.tz[i] + dz * r.tx[i], -r.hw[i], r.hw[i]), y = r.y[i] + lat * r.bank[i];
      if (air || r.deck[i]) { if (e < 3.5) roof[o] = Math.min(roof[o], y - 2.6); continue; }
      const q = 1 / (0.5 + Math.max(0, e)), w = q * q * q * q;
      sum[o] += w * y; weight[o] += w; if (e < edge[o]) edge[o] = e;
      if (e < 4.4) roof[o] = Math.min(roof[o], y - UNDER);
    }
  }
  for (let o = 0; o < N; o++) {
    if (weight[o] > 0) heights[o] = lerp(sum[o] / weight[o] - UNDER, heights[o], smooth(VERGE, lerp(BANKS, 7, wet[o]), edge[o]));
    if (heights[o] > roof[o]) heights[o] = roof[o];
  }
  return { x0, z0, cols, rows, cell: CELL, heights };
}

/** The two edge points of a ribbon at sample i, `more` metres further out and `down` lower. */
export function edgeOf(r, i, side, more = 0, down = 0) {
  const d = side * (r.hw[i] + more);
  return [r.x[i] - r.tz[i] * d, r.y[i] + side * r.hw[i] * r.bank[i] - down, r.z[i] + r.tx[i] * d];
}

function pave(surface, r) {
  for (let i = 0; i < r.n - 1; i++) {
    if (r.gap[i]) continue;
    const a = edgeOf(r, i, -1), b = edgeOf(r, i, 1), c = edgeOf(r, i + 1, 1), d = edgeOf(r, i + 1, -1);
    surface.tri(a, b, c, r.mat[i]); surface.tri(a, c, d, r.mat[i]);
    if (r.deck[i] || r.deck[i + 1]) continue;
    for (const s of [-1, 1]) {
      const p = edgeOf(r, i, s), q = edgeOf(r, i + 1, s), P = edgeOf(r, i, s, VERGE, UNDER + 0.1), Q = edgeOf(r, i + 1, s, VERGE, UNDER + 0.1);
      surface.tri(p, q, Q, MAT.land); surface.tri(p, Q, P, MAT.land);
    }
  }
}

/* What stands around. A prop: { t: kind, x, y, z, a: yaw, l, w, h: size, v: 0..1 which one }. */
function furnish(plan, surface) {
  const { main, alts, near, rng: _, seed, worldId, pieces, K } = plan, world = WORLDS[worldId], rng = createRng(seed ^ 0x5eed);
  const props = [], rails = [], trees = [], lamps = [], taken = [];
  for (const r of [main, ...alts.map((a) => a.ribbon)]) for (let i = 0; i < r.n; i++) near.add(r.x[i], r.z[i], r.hw[i], i);
  const clear = (x, z, r) => taken.every((t) => { const d = len(t.x - x, t.z - z); return d > t.r + r; });
  const outline = (x, z, a, l, w) => {
    const c = dcos(a), s = dsin(a), out = [];
    for (let u = -1; u <= 1; u += 0.5) for (const v of [-1, 1]) out.push([x + (u * l * c) / 2 - (v * w * s) / 2, z + (u * l * s) / 2 + (v * w * c) / 2]);
    return out;
  };
  const dry = (x, z) => surface.waterAt(x, z) < surface.land(x, z) + 0.3;

  /** A box on the ground if nothing is in the way: `gap` metres between it and every road. */
  function put(t, x, z, a, l, w, h, { gap = 0.5, apart = 0, top = null, pack = false } = {}) {
    const points = outline(x, z, a, l, w);
    if (!pack && (points.some(([px, pz]) => near.free(px, pz, 12) < gap || !dry(px, pz)) || near.free(x, z, 16) < gap + Math.min(l, w) / 2 || !clear(x, z, Math.min(l, w) / 2 + apart))) return false;
    let low = 1e9, high = -1e9;
    for (const [px, pz] of points) { const y = surface.land(px, pz); low = Math.min(low, y); high = Math.max(high, y); }
    if (!pack && high - low > Math.max(3, h * 0.6)) return false;
    const y = top === null ? lerp(low, high, 0.7) : low, tall = top === null ? h : top - low;
    props.push({ t, x, y, z, a, l, w, h: tall, low: low - 1, v: rng() });
    surface.box(x, z, a, l / 2, w / 2, low - 3, y + tall);
    taken.push({ x, z, r: Math.min(l, w) / 2 }); if (l > w * 1.3) for (const u of [-0.3, 0.3]) taken.push({ x: x + u * l * dcos(a), z: z + u * l * dsin(a), r: w / 2 });
    return true;
  }
  const SIZE = { house: () => [9 + 4 * rng(), 8, 5 + 2 * rng()], townhouse: () => [8 + 4 * rng(), 9, 8 + 5 * rng()], cabin: () => [8 + 3 * rng(), 6.5, 3.6], hall: () => [14 + 10 * rng(), 11, 7 + 5 * rng()], rock: () => [7 + 6 * rng(), 5.5 + 3 * rng(), 6 + 7 * rng()] };

  /** Things in a line along a ribbon, `set` metres from its edge. */
  function row(r, from, to, t, side, set, loose, options) {
    for (let i = from; i < to;) {
      const [l, w, h] = SIZE[t](), m = Math.min(to, i + Math.round(l / 2 / STEP)), d = side * (r.hw[m] + set + w / 2);
      const ok = put(t, r.x[m] - r.tz[m] * d, r.z[m] + r.tx[m] * d, datan2(r.tz[m], r.tx[m]) + (side > 0 ? 3.141592653589793 : 0), l, w, h, options);
      i += Math.max(2, Math.round((l + loose * rng()) / STEP)) - (ok ? 0 : 2);
    }
  }
  // ---- the short cuts come first: their walls are part of the way
  for (const { kind, ribbon: r, spot } of alts) {
    if (kind === 'alley') for (const s of [-1, 1]) {
      const t = world.row === 'hall' ? 'hall' : world.row;
      for (let i = spot.from + 1; i < spot.to - 2;) {
        const [l0, w, h] = SIZE[t](), l = Math.min(l0, 11), m = Math.min(spot.to - 2, i + Math.round(l / 2 / STEP)), d = s * (r.hw[m] + 0.5 + w / 2);
        put(t, r.x[m] - r.tz[m] * d, r.z[m] + r.tx[m] * d, datan2(r.tz[m], r.tx[m]) + (s > 0 ? 3.141592653589793 : 0), l, w, h, { pack: true });
        i += Math.round(l / STEP);
      }
    }
    if (kind === 'roof') for (const [a, b] of spot.roofs) {
      const m = Math.round((a + b) / 2);
      put('block', (r.x[a] + r.x[b]) / 2, (r.z[a] + r.z[b]) / 2, datan2(r.tz[m], r.tx[m]), (b - a) * STEP + 0.6, r.hw[m] * 2 + 1.2, 0, { pack: true, top: r.y[m] - 0.15 });
    }
  }
  // ---- streets and narrow parts
  for (const p of pieces) {
    if (p.row === 1) for (const s of [-1, 1]) row(main, p.from + 5, p.to - 5, world.row, s, 0.9, 2);
    if (p.row === 2 || ((worldId === 'stad') && ['bend', 'fast', 'end', 'start'].includes(p.type))) for (const s of [-1, 1]) row(main, p.from + 2, p.to - 2, world.row, s, 3.2 + 2 * rng(), 9, { gap: 2.4 });
  }
  // ---- rails: both sides of a bridge, the outside of many bends
  const rail = (r, i, side) => { const a = edgeOf(r, i, side, 0.3), b = edgeOf(r, i + 1, side, 0.3); rails.push({ a, b, deck: r.deck[i] }); surface.bar(a[0], a[2], b[0], b[2], 0.14, Math.min(a[1], b[1]) - 1.2, Math.max(a[1], b[1]) + 0.75); };
  for (const p of pieces) {
    if (p.cut || p.type === 'out') continue;
    const bendy = ['bend', 'fast', 'hairpin', 'slick'].includes(p.type) && (p.type === 'fast' || rng() < 0.55);
    for (let i = p.from; i < p.to; i++) {
      if (main.gap[i] || (p.jump && i > p.from + p.jump.at - 2)) continue;
      if (main.deck[i]) { rail(main, i, 1); rail(main, i, -1); } else if (bendy && Math.abs(K[i]) > 0.007 && i > p.from + 3 && i < p.to - 4) rail(main, i, K[i] > 0 ? -1 : 1);
    }
  }
  // ---- street lamps where there is a town
  if (world.lamps) for (let i = 8, side = 1; i < main.n - 4; i += 13) {
    side = -side;
    const d = side * (main.hw[i] + 1.5), x = main.x[i] - main.tz[i] * d, z = main.z[i] + main.tx[i] * d;
    if (main.deck[i] || near.free(x, z, 8) < 1.2 || !clear(x, z, 0.6) || !dry(x, z)) continue;
    const y = surface.land(x, z);
    lamps.push({ x, y, z, a: datan2(main.tz[i], main.tx[i]) + (side > 0 ? 3.141592653589793 : 0) }); surface.bar(x, z, x, z, 0.1, y - 1, y + 6);
  }
  // ---- single things and trees, more of them near the road
  const beside = (reach) => { const i = Math.floor(rng() * main.n), side = rng() < 0.5 ? -1 : 1, q = rng(), d = side * (main.hw[i] + 4 + reach * q * q), e = (rng() - 0.5) * 24; return [main.x[i] - main.tz[i] * d + e, main.z[i] + main.tx[i] * d + e]; };
  const inLand = (x, z) => x > surface.x0 + 8 && z > surface.z0 + 8 && x < surface.x0 + surface.cols * CELL - 12 && z < surface.z0 + surface.rows * CELL - 12;
  // (first the few big ones one sees from far away)
  const [ml, mw, mh] = world.mark;
  for (let i = 0, n = 0; i < 160 && n < 5; i++) { const [x, z] = beside(62); if (inLand(x, z) && put('mark', x, z, Math.floor(rng() * 8) * 0.7853981633974483, ml, mw, mh, { gap: 7, apart: 30 })) n++; }
  const THING = { musel: 'house', minett: 'rock', mellerdall: 'rock', schmelz: 'hall', wanter: 'cabin', stad: 'townhouse' }[worldId];
  for (let i = 0; i < world.things; i++) { const [x, z] = beside(70); if (inLand(x, z)) { const [l, w, h] = SIZE[THING](); put(THING, x, z, Math.floor(rng() * 16) * 0.39269908169872414, l, w, h, { gap: 3.5, apart: 4 }); } }
  for (let i = 0; i < world.trees * 2 && trees.length < world.trees; i++) {
    const [x, z] = beside(95);
    if (!inLand(x, z) || near.free(x, z, 12) < 2.6 || !clear(x, z, 1.5) || !dry(x, z)) continue;
    const y = surface.land(x, z), h = 6 + 7 * rng();
    trees.push({ x, y, z, h, v: rng() });
    surface.bar(x, z, x, z, 0.16 + h * 0.018, y - 2, y + h * 0.7);
  }
  return { props, rails, trees, lamps };
}

export function build(plan) {
  const ground = shapeLand(plan);
  const surface = createSurface({ ...ground, ponds: plan.ponds, sea: plan.river ? 0 : null });
  const ribbons = [plan.main, ...plan.alts.map((a) => a.ribbon)];
  for (const r of ribbons) pave(surface, r);
  const around = furnish(plan, surface);
  return { ...plan, surface, ribbons, ...around };
}
