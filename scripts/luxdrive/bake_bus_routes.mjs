/* Bakes the bus lines of Lux Drive: pb/lux-drive/bus-routes.js.
 *   node scripts/luxdrive/bake_bus_routes.mjs [--only=18,2 (the other lines stay as they are)] [--png=<dir>]
 * bus_router.mjs finds the closed way of every line over the real roads.  This tool lays the line a bus really drives: the right-hand lane, bends no tighter than a bus can
 * turn, wide of a kerb before a sharp corner, clear of the houses, lamps, trees, walls, parapets and of the tram, and up to the kerb at the stops.
 * It is a smooth curve pulled to the lane (a linear system) that is solved again and again while everything the body touches pushes it away.
 * Run it again when the roads change; scripts/flows/luxdrive_bus.mjs tells when a line no longer fits the world. */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadBusWorld, createKerb } from './bus_world.mjs';
import { createBusRouter } from './bus_router.mjs';
import { BUS } from '../../pb/lux-drive/bus-config.js';
import { LINES } from './bus_lines.mjs';

const OUT = fileURLToPath(new URL('../../pb/lux-drive/bus-routes.js', import.meta.url));
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1];
const PULL = { lane: 3e-4, corner: 1.5e-5, stop: 0.02, push: 0.03 };    // how hard a point is held to its lane, near a corner, at a stop, and by what it must avoid
const CORNER_TURN = 0.45, CORNER_SPAN = 6, CORNER_REACH = 14;           // rad within m = a corner, held loosely this far to both sides
const ROUNDS = 90;
const AIR = { fixed: 0.35, kerb: 0.12, tram: 0.3 };                     // m of air to solid things, of the tyres to the kerb, to a passing tram
const TRAM_HALF = 1.35;
const STOP = { reach: 9, spacing: 330, straight: 45, half: 9, slide: 24, gap: 0.85 };   // m
const KEEP = 4;                                                          // m between the points that are written
const SPEED = { residential: 8.4, living_street: 5, tertiary: 11, default: 13 };   // m/s

const world = await loadBusWorld();
const { data, surface, game, tramNetwork, level } = world;
const router = createBusRouter(data.roads, tramNetwork.tracks);
const kerb = createKerb(world);
const rails = new Map();
for (const t of tramNetwork.tracks) for (let i = 0; i + 3 < t.pts.length; i += 2) {
  const x = t.pts[i], z = t.pts[i + 1], l = Math.hypot(t.pts[i + 2] - x, t.pts[i + 3] - z) || 1;
  const k = `${Math.floor(x / 5)},${Math.floor(z / 5)}`;
  (rails.get(k) || rails.set(k, []).get(k)).push([x, z, (t.pts[i + 2] - x) / l, (t.pts[i + 3] - z) / l]);
}
function railNear(x, z) {
  let best = null;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of rails.get(`${Math.floor(x / 5) + a},${Math.floor(z / 5) + b}`) || []) {
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (!best || d < best.d) best = { d, p };
  }
  return best;
}

/** The lane line of the way, a point every metre: { x, z, over, kind } (over: on a bridge, where the kerb is the bridge's own). */
function laneLine(edges) {
  const raw = [];
  for (const e of edges) { const o = e.road.offset; raw.push([e.a[0] - e.dz * o, e.a[1] + e.dx * o, e.road], [e.b[0] - e.dz * o, e.b[1] + e.dx * o, e.road]); }
  raw.push(raw[0]);
  const out = [];
  let carry = 0;
  for (let i = 1; i < raw.length; i++) {
    const [ax, az, road] = raw[i - 1], [bx, bz] = raw[i], len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    for (; carry < len; carry += 1) out.push({ x: ax + ((bx - ax) * carry) / len, z: az + ((bz - az) * carry) / len, over: road.over || road.bridge, road });
    carry -= len;
  }
  return out;
}

/** min sum w|P - T|2 + sum b|P(i-1) - 2P(i) + P(i+1)|2, closed line: conjugate gradients from the last solution. */
function relax(P, T, w, b) {
  const n = P.length, A = (v) => {
    const o = new Float64Array(n);
    for (let i = 0; i < n; i++) o[i] = w[i] * v[i];
    for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, c = (i + 1) % n, k = b[i] * (v[a] - 2 * v[i] + v[c]); o[a] += k; o[i] -= 2 * k; o[c] += k; }
    return o;
  };
  const x = Float64Array.from(P), Ax = A(x), r = new Float64Array(n), D = new Float64Array(n);
  for (let i = 0; i < n; i++) { r[i] = w[i] * T[i] - Ax[i]; D[i] = 1 / (w[i] + 6 * b[i]); }
  let z = r.map((v, i) => v * D[i]), p = Float64Array.from(z), rz = r.reduce((s, v, i) => s + v * z[i], 0);
  for (let k = 0; k < 260 && rz > 1e-12; k++) {
    const q = A(p), al = rz / p.reduce((s, v, i) => s + v * q[i], 0);
    for (let i = 0; i < n; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; }
    z = r.map((v, i) => v * D[i]);
    const nz = r.reduce((s, v, i) => s + v * z[i], 0), be = nz / rz; rz = nz;
    for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i];
  }
  return x;
}
const mod = (i, n) => ((i % n) + n) % n;

/** Everything a 12 m body at every point of the line touches: push[i] = [dx, dz] for the point, and the list of what stays (for the report). */
function touches(X, Z, lane, wantKerb) {
  const n = X.length, px = new Float64Array(n), pz = new Float64Array(n), left = [];
  const add = (i, dx, dz, what, much) => { const j = mod(i, n); if (Math.hypot(dx, dz) > Math.hypot(px[j], pz[j])) { px[j] = dx; pz[j] = dz; } if (much > 0.02) left.push({ i: j, what, much }); };
  for (let i = 0; i < n; i++) {
    const a = mod(i, n), r = mod(i - 6, n);                     // the axles
    let dx = X[a] - X[r], dz = Z[a] - Z[r]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const y = level(X[a], Z[a], dx, dz);
    // the body: five circles from the nose to the tail
    for (const u of [2.7 - BUS.halfWidth, -0.7, -3, -5.2, -9.3 + BUS.halfWidth]) {
      const x = X[a] + dx * u, z = Z[a] + dz * u;
      const hit = game.collide(x, z, BUS.halfWidth + AIR.fixed, y);
      if (hit) add(i + Math.round(u), hit.nx * hit.pen, hit.nz * hit.pen, 'solid', hit.pen - AIR.fixed);
      const rail = railNear(x, z), air = TRAM_HALF + BUS.halfWidth + AIR.tram;
      if (rail && rail.d < air && Math.abs(rail.p[2] * dx + rail.p[3] * dz) > 0.94) {
        const side = Math.sign((x - rail.p[0]) * -dz + (z - rail.p[1]) * dx) || 1, much = air - rail.d;
        add(i + Math.round(u), -dz * side * much, dx * side * much, 'tram', much - AIR.tram);
      }
    }
    if (lane[a].over) continue;
    // the tyres stay off the kerb
    for (const [j, x0, z0] of [[a, X[a], Z[a]], [r, X[r], Z[r]]]) {
      const w = BUS.halfWidth, R = kerb(x0 - dz * w, z0 + dx * w) + (wantKerb[j] || AIR.kerb), L = kerb(x0 + dz * w, z0 - dx * w) + AIR.kerb;
      const go = R > 0 && L > 0 ? 0 : R > 0 ? -Math.min(R, 1) : L > 0 ? Math.min(L, 1) : 0;
      if (go) add(j, -dz * go, dx * go, 'kerb', Math.max(R, L) - AIR.kerb);
    }
  }
  return { px, pz, left };
}

function layLine(name, lane, stopShift) {
  const n = lane.length;
  const T = [Float64Array.from(lane, (p) => p.x), Float64Array.from(lane, (p) => p.z)];
  const dir = (i, k = 3) => { const a = lane[mod(i - k, n)], b = lane[mod(i + k, n)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
  const hold = new Float64Array(n).fill(PULL.lane);
  for (let i = 0; i < n; i++) {
    const [ax, az] = dir(i - CORNER_SPAN), [bx, bz] = dir(i + CORNER_SPAN);
    if (Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) > CORNER_TURN) for (let k = -CORNER_REACH; k <= CORNER_REACH; k++) hold[mod(i + k, n)] = PULL.corner;
  }
  const wantKerb = new Float64Array(n);
  for (const s of stopShift) for (let k = -s.half - 6; k <= s.half; k++) {
    const i = mod(s.i + k, n), [dx, dz] = dir(i);
    T[0][i] += -dz * s.right; T[1][i] += dx * s.right; hold[i] = PULL.stop;
  }
  const bend = new Float64Array(n).fill(1);
  let X = T[0], Z = T[1];
  const push = [Float64Array.from(X), Float64Array.from(Z)], pushed = new Float64Array(n);
  let rest;
  for (let round = 0; round < ROUNDS; round++) {
    const w = hold.map((h, i) => h + pushed[i]);
    const target = [0, 1].map((k) => T[k].map((t, i) => (hold[i] * t + pushed[i] * push[k][i]) / w[i]));
    X = relax(X, target[0], w, bend); Z = relax(Z, target[1], w, bend);
    for (let i = 0; i < n; i++) {                                // a bend tighter than a bus turns is made stiffer
      const a = mod(i - 1, n), c = mod(i + 1, n), h = Math.hypot(X[c] - X[a], Z[c] - Z[a]) / 2, k = Math.hypot(X[a] - 2 * X[i] + X[c], Z[a] - 2 * Z[i] + Z[c]) / (h * h || 1) * BUS.minRadius;
      if (k > 1) for (let j = -2; j <= 2; j++) bend[mod(i + j, n)] = Math.min(4000, bend[mod(i + j, n)] * Math.min(1.5, k));
    }
    rest = touches(X, Z, lane, wantKerb);
    for (let i = 0; i < n; i++) {
      if (!rest.px[i] && !rest.pz[i]) { if (pushed[i]) { push[0][i] = X[i]; push[1][i] = Z[i]; pushed[i] *= 0.97; if (pushed[i] < 1e-5) pushed[i] = 0; } continue; }
      push[0][i] = X[i] + rest.px[i] * 1.1; push[1][i] = Z[i] + rest.pz[i] * 1.1; pushed[i] = Math.min(4, Math.max(PULL.push, pushed[i] * 1.35));
    }
  }
  return { X, Z, rest };
}

/** The bus stops of the map beside the line, at least STOP.spacing apart, where the line is straight enough to stand at the kerb: [{ i (the front axle), name, right }]. */
function pickStops(X, Z, lane) {
  const n = X.length, found = [];
  const tangent = (i) => { const a = mod(i - 5, n), b = mod(i + 5, n), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1; return [(X[b] - X[a]) / l, (Z[b] - Z[a]) / l]; };
  for (const s of data.stops) {
    if (s.kind !== 2) continue;
    let best = null;
    for (let i = 0; i < n; i++) {
      const [dx, dz] = tangent(i), ox = s.x - X[i], oz = s.z - Z[i], side = -ox * dz + oz * dx;
      if (Math.abs(ox * dx + oz * dz) < 1 && side > 1 && side < STOP.reach && (!best || side < best.side)) best = { i, side };
    }
    if (!best) continue;
    for (const slide of Array.from({ length: STOP.slide * 2 + 1 }, (_, k) => (k % 2 ? -1 : 1) * Math.ceil(k / 2))) {     // the place at the sign, else the nearest straight kerb
      const i = mod(best.i + slide, n), [ax, az] = tangent(i - 14), [bx, bz] = tangent(i + 6);
      if (Math.abs(ax * bz - az * bx) > 14 / STOP.straight * 0.35 || ax * bx + az * bz < 0.9) continue;
      const gaps = [-9, -6, -3, 0, 2].map((k) => {
        const j = mod(i + k, n), [dx, dz] = tangent(j);
        if (lane[j].over) return NaN;
        for (let g = -0.6; g < 3; g += 0.05) if (kerb(X[j] - dz * (BUS.halfWidth + g), Z[j] + dx * (BUS.halfWidth + g)) > 0) return g;
        return NaN;
      });
      if (gaps.some(Number.isNaN) || Math.max(...gaps) - Math.min(...gaps) > 0.45) continue;
      found.push({ i, name: s.name, right: Math.min(...gaps) - BUS.kerbGap, half: STOP.half });
      break;
    }
  }
  found.sort((a, b) => a.i - b.i);
  const kept = [];
  for (const s of found) if (!kept.length || (s.i - kept[kept.length - 1].i >= STOP.spacing && kept[0].i + n - s.i >= STOP.spacing)) kept.push(s);
  return kept;
}

/** The widest gap between the doors and the kerb with the front axle at i. */
function kerbGapAt(X, Z, i) {
  const n = X.length;
  return Math.max(...[-8, -3, 1].map((k) => { const j = mod(i + k, n), a = mod(j - 2, n), b = mod(j + 2, n), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1, rx = -(Z[b] - Z[a]) / l, rz = (X[b] - X[a]) / l; let g = 0; while (g < 3 && kerb(X[j] + rx * (BUS.halfWidth + g), Z[j] + rz * (BUS.halfWidth + g)) < 0) g += 0.05; return g; }));
}

const varint = (v) => Math.round(v * 100);
const baked = [];
for (const line of LINES) {
  if (arg('only') && !arg('only').split(',').includes(line.line)) continue;
  const edges = router.loop(line.via), lane = laneLine(edges);
  const first = layLine(line.line, lane, []);
  let stops = pickStops(first.X, first.Z, lane), laid = layLine(line.line, lane, stops);
  const good = stops.filter((s) => kerbGapAt(laid.X, laid.Z, s.i) <= STOP.gap);          // (something kept the bus off the kerb: no stop)
  if (good.length < stops.length) { stops = good; laid = layLine(line.line, lane, stops); }
  const { X, Z, rest } = laid;
  const n = X.length;
  const spots = [];
  for (const l of rest.left.sort((a, b) => a.i - b.i)) {
    let c = spots.find((q) => Math.abs(q.i - l.i) < 25);
    if (!c) spots.push(c = { i: l.i, much: 0 });
    if (l.much > c.much) Object.assign(c, { much: l.much, what: l.what, at: [Math.round(X[l.i]), Math.round(Z[l.i])], road: lane[l.i].road.name });
  }
  console.log(`line ${line.line}: ${n} m, ${stops.length} stops: ${stops.map((s) => `${s.name} (${s.right.toFixed(1)})`).join(', ')}`);
  for (const c of spots.filter((q) => q.much > 0.05)) console.log(`  touches ${c.what} by ${c.much.toFixed(2)} m at ${c.at} (${c.road})`);
  if (arg('png')) (await import('./bus_debug.mjs')).spots(arg('png'), line.line, X, Z, spots.filter((q) => q.much > 0.05), kerb, (x, z) => game.collide(x, z, 0.15, level(x, z, 1, 0)), railNear);
  // the written line: a point every KEEP metres, as differences in cm
  const pts = [], speed = [];
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + Math.hypot(X[(i + 1) % n] - X[i], Z[(i + 1) % n] - Z[i]);
  const count = Math.round(cum[n] / KEEP), step = cum[n] / count;
  for (let k = 0, i = 0; k < count; k++) {
    while (cum[i + 1] < k * step) i++;
    const t = (k * step - cum[i]) / (cum[i + 1] - cum[i]), j = (i + 1) % n;
    pts.push([varint(X[i] + (X[j] - X[i]) * t), varint(Z[i] + (Z[j] - Z[i]) * t)]);
    const v = SPEED[lane[i].road.kind] || SPEED.default;
    if (!speed.length || speed[speed.length - 1][1] !== v) speed.push([Math.round(k * step), v]);
  }
  const deltas = [];
  pts.forEach((p, k) => deltas.push(k ? p[0] - pts[k - 1][0] : p[0], k ? p[1] - pts[k - 1][1] : p[1]));
  baked.push({ line: line.line, buses: line.buses, boards: line.boards.map(([near, text]) => {
    let bi = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = Math.hypot(X[i] - near[0], Z[i] - near[1]); if (d < bd) { bd = d; bi = i; } }
    return [Math.round(cum[bi]), ...text];
  }).sort((a, b) => a[0] - b[0]), speed, stops: stops.map((s) => [+cum[s.i].toFixed(1), s.name]), pts: deltas });
  if (arg('png')) (await import('./bus_debug.mjs')).draw(arg('png'), line.line, X, Z, data.roads, tramNetwork.tracks, stops);
}
{
  const old = arg('only') && fs.existsSync(OUT) ? (await import(`${OUT}?${Date.now()}`)).BUS_ROUTES : [];
  const all = LINES.map(({ line }) => baked.find((r) => r.line === line) || old.find((r) => r.line === line)).filter(Boolean);
  fs.writeFileSync(OUT, `/* GENERATED by scripts/luxdrive/bake_bus_routes.mjs: the closed lines of the city buses.  pts: x, z in cm, differences from the point before, about ${KEEP} m apart;
 * stops: [m along the line (the front axle), name]; boards: [from m, two lines of the destination board]; speed: [from m, m/s]; buses: the vehicles of the line. */
export const BUS_ROUTES = [\n${all.map((r) => `  ${JSON.stringify(r)},`).join('\n')}\n];\n`);
  console.log('wrote', OUT, fs.statSync(OUT).size, 'bytes');
}
