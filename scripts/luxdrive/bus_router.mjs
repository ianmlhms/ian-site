/* Finds the way of a bus line over the real roads: a directed graph of the car roads (one-way streets, no tunnels, no lane too narrow for a bus), searched edge by
 * edge, so a line never turns on the spot: at its ends it goes round a block or a roundabout.  Used by bake_bus_routes.mjs. */
import { isCarRoad } from '../../pb/lux-drive/road-index.js';

const KIND_COST = { primary: 1, primary_link: 1.1, secondary: 1, secondary_link: 1.1, tertiary: 1, tertiary_link: 1.1, trunk: 1.4, trunk_link: 1.6, unclassified: 1.15, residential: 1.3, living_street: 4, motorway: 50, motorway_link: 50, road: 2 };
const TURN_FEE = [[0.5, 0], [1.2, 25], [1.9, 50], [2.4, 400]];       // rad -> m; a sharper turn is not allowed
const TRAM_FEE = 12;                                                 // times the length, where the lane lies on the rails
const MIN_ONEWAY = 3.1, MIN_TWOWAY = 6;                              // m
const STOP_REACH = 14;                                               // m from a stop to the lane that serves it
const MAX_TURN = 2.4;
const REUSE_FEE = 6;                                                 // a line passes a lane once

/** avoid: names of streets no line may use. */
export function createBusRouter(roads, tracks, avoid = new Set()) {
  const nodes = new Map(), edges = [], out = [];
  const nodeOf = (p) => { const k = `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`; let n = nodes.get(k); if (n === undefined) { n = nodes.size; nodes.set(k, n); out.push([]); } return n; };
  const rails = new Map();
  for (const t of tracks) for (let i = 0; i < t.pts.length; i += 2) { const k = `${Math.floor(t.pts[i] / 4)},${Math.floor(t.pts[i + 1] / 4)}`; (rails.get(k) || rails.set(k, []).get(k)).push([t.pts[i], t.pts[i + 1]]); }
  const railGap = (x, z) => { let b = 9; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const p of rails.get(`${Math.floor(x / 4) + a},${Math.floor(z / 4) + c}`) || []) b = Math.min(b, Math.hypot(p[0] - x, p[1] - z)); return b; };
  for (const r of roads) {
    if (!isCarRoad(r) || r.kind === 'service' || r.tunnel || avoid.has(r.name) || r.width < (r.oneway ? MIN_ONEWAY : MIN_TWOWAY)) continue;
    const add = (a, b, i) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) return;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const mx = (a[0] + b[0]) / 2 - dz * r.offset, mz = (a[1] + b[1]) / 2 + dx * r.offset;
      const e = { id: edges.length, road: r, i, a, b, dx, dz, len, to: nodeOf(b), from: nodeOf(a), cost: len * (KIND_COST[r.kind] || 2) * (railGap(mx, mz) < 2.6 ? TRAM_FEE : 1) };
      edges.push(e); out[e.from].push(e);
    };
    for (let i = 1; i < r.pts.length; i++) { add(r.pts[i - 1], r.pts[i], i); if (!r.oneway) add(r.pts[i], r.pts[i - 1], -i); }
  }
  const turnFee = (e, f) => {
    const turn = Math.abs(Math.atan2(e.dx * f.dz - e.dz * f.dx, e.dx * f.dx + e.dz * f.dz));
    if (turn > MAX_TURN) return Infinity;
    return TURN_FEE.find(([t]) => turn <= t)[1];
  };
  /** The edges that serve a point: the lane passes it within STOP_REACH with the point on the right. */
  function serving([x, z], reach = STOP_REACH) {
    return edges.filter((e) => {
      const t = Math.max(0, Math.min(1, ((x - e.a[0]) * e.dx + (z - e.a[1]) * e.dz) / e.len));
      const px = e.a[0] + e.dx * e.len * t, pz = e.a[1] + e.dz * e.len * t;
      return Math.hypot(px - x, pz - z) < reach && (e.road.oneway || (x - px) * -e.dz + (z - pz) * e.dx > -0.5);
    });
  }
  const used = new Set();
  function leg(starts, goals) {
    const dist = new Map(), prev = new Map(), heap = [], goal = new Set(goals);
    const push = (d, e) => { heap.push([d, e]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const e of starts) { dist.set(e, 0); push(0, e); }
    while (heap.length) {
      const [d, e] = pop();
      if (d > dist.get(e)) continue;
      if (goal.has(e) && prev.has(e)) { const path = []; for (let f = e; f; f = prev.get(f)) path.unshift(f); return { path, cost: d }; }
      for (const f of out[e.to]) { const c = d + turnFee(e, f) + f.cost * (used.has(f) ? REUSE_FEE : 1); if (c < (dist.get(f) ?? Infinity)) { dist.set(f, c); prev.set(f, e); push(c, f); } }
    }
    return null;
  }
  /** The closed way through the points: [edge] (each once), or an error that names the leg. */
  function loop(points) {
    used.clear();
    const all = [];
    let cur = serving(points[0].at, points[0].reach);
    const first = cur;
    for (let i = 1; i <= points.length; i++) {
      const p = points[i % points.length];
      const goals = i === points.length ? [all[0]] : serving(p.at, p.reach);
      const r = goals.length ? leg(cur, goals) : null;
      if (!r) throw new Error(`no way ${points[i - 1].name} -> ${p.name} (${goals.length} lanes there)`);
      for (const e of r.path) used.add(e);
      all.push(...r.path.slice(i === 1 ? 0 : 1));
      cur = [r.path[r.path.length - 1]];
    }
    all.pop();
    return all;
  }
  return { edges, loop, serving, railGap };
}
