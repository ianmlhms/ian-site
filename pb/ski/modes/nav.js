/* Navigatioun (29 Nov 2026): the route engine. Pure (no DOM, no THREE): Node-tested by scripts/ski/nav-check.mjs.
 *
 * The ski area as a graph: piste nodes every STEP m along each piste (downhill only: a piste's line runs top -> bottom), joins between
 * pistes that touch (<= JOIN m, at most UP m uphill: a short skate), lifts (bottom -> top, top -> bottom only where the game lets you ride
 * down: `lift.down`, mid stations: a section that carries on into the next one, `lifts.sectionAfter`), the walk / ski to a lift's boarding
 * spot and from its top onto the pistes. Cost = estimated seconds (piste length / speed by colour and slope, lift ride + a typical wait),
 * with option multipliers: «Liicht Pisten» (red x1.7, black x6), no ski routes (x8; else x1.15), «Séier» (default).
 *
 *   const nav = createNavGraph({ pistes, lifts, places, heightAt });
 *   const r = nav.route({ x, z }, { type: 'lift' | 'piste' | 'place' | 'point', ... }, { light, noRoutes });
 *   r.ok -> r.steps [{ type: 'piste' | 'lift' | 'off' | 'arrive', ... }], r.totals, r.pts; else r.reason ('unreachable' | 'far' | 'empty') + r.nearest (+ r.alt)
 *
 * pistes = createPisteSet(resort) (list of { id, name, ref, diff, x, z, s, length, src }), lifts = createLiftNet (list, sectionAfter). */
import { t, locale } from '../i18n.js';

export const NAV = Object.freeze({
  STEP: 25,            // m between piste nodes
  JOIN: 40,            // m: pistes this close are joined (nearest node of each other piste)
  FLAT_R: 220,         // m: pistes this far apart are joined when the way between is flat or downhill (a skate across a flat, a village)
  UP: 8,               // m of climb a join / exit may have (a skate over a rise)
  BOARD_R: 200, BOARD_FAR: 330,        // m: a piste node this close to a lift's bottom reaches its boarding spot (the last stretch skated / walked)
  EXIT_R: 110,         // m: from a lift's top onto a piste this close
  STOP_R: 260, STOP_PISTE_R: 160, BUS_WAIT: 150,   // m: a stop reaches the lift stations / piste nodes this close on foot; s: the wait for a bus / train
  NEIGHBOUR_R: 120,    // m: the bottoms of two lifts this close are one base station (a short walk between them)
  TRANSFER_R: 80,      // m: top of one lift to the bottom of another
  START_R: 170, START_FAR: 450,     // m: where the first node is looked for (then wider, slower)
  GOAL_R: 260, GOAL_FAR: 700,       // m: nodes round a place / point target
  SKATE: 2.4, WALK: 1.3, GLIDE: 6.5,  // m/s: flat skating, walking, skiing off a piste
  TRANSITION: 4,       // s: changing from one piste to another (a join)
  OFF_R: 650, OFF_LIFT_R: 900, TRAV_R: 1800, TRAV_SLOPE: [0.02, 0.12], OFF_DROP: 10, OFF_SLOPE: 0.7,   // free ride: skiing off the piste down onto another one (only when nothing else connects: x6)
  LINE_SLOPE: 0.12, LINE_MAX: 3500, SKATE_DOWN: 4.5,   // a gentle lift line is skied down beside the lift (the Auenfeld valley link)
  OFF_ROUTE_M: 60,
});
/** m/s on the piste by colour (the game's typical run, slower on the flat); a ski route is slower (ungroomed). */
export const SPEED = Object.freeze({ green: 8, blue: 11, red: 13, black: 14, route: 8 });
/** s: a typical wait in the queue + boarding, by lift kind. */
export const WAIT = Object.freeze({ chair: 40, gondola: 35, cable: 90, drag: 20, train: 110, carpet: 15, down: 30 });
/** Cost multipliers by edge category: 0 = connector / lift, 1 = green / blue, 2 = red, 3 = black, 4 = ski route, 5 = off the piste. */
export const MULT = Object.freeze({
  fast: [1, 1, 1, 1, 1.15, 6],
  light: [1, 1, 1.7, 6, 2.5, 20],
  noRoutes: [1, 1, 1, 1, 8, 6],
  lightNoRoutes: [1, 1, 1.7, 6, 8, 20],
});

const K = Object.freeze({ SKI: 0, JOIN: 1, BOARD: 2, UP: 3, DOWN: 4, THROUGH: 5, EXIT: 6, TRANSFER: 7, EXITB: 8, OFF: 9, LINE: 10, BUS: 11 });
const CAT_OF = { green: 1, blue: 1, red: 2, black: 3 };

/** "Rout 34" / "Pharo" / "Tétras (Blo)" -> the name read out in the guidance (colour word in brackets dropped). */
export function pisteLabel(p) {
  const n = String(p.name || p.id || '').replace(/\s*\((Gréng|Blo|Rout|Schwaarz)[^)]*\)\s*$/i, '').trim();
  return n || String(p.id);
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop();
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

export function createNavGraph({ pistes, lifts, places = [], heightAt, transfers = null }) {
  // ------------------------------------------------------------ nodes
  const nx = [], nz = [], ny = [], nPiste = [], nIdx = [], nLiftB = [], nLiftT = [];       // per node
  const addNode = (x, z, y, piste = -1, idx = -1) => { nx.push(x); nz.push(z); ny.push(y); nPiste.push(piste); nIdx.push(idx); nLiftB.push(-1); nLiftT.push(-1); return nx.length - 1; };
  const usable = pistes.list.filter((p) => p.length >= 40);      // slalom pistes too: they are real pistes (Davos 11 Meierhofertäli is the only way into its bowl)
  const pisteIdOf = new Map();             // piste index in `usable` -> piste
  const pisteNodes = [];                   // per usable piste: node ids top -> bottom
  usable.forEach((p, pi) => {
    pisteIdOf.set(p.id, pi);
    const ids = [], n = Math.max(2, Math.round(p.length / NAV.STEP) + 1), o = {};
    for (let k = 0; k < n; k++) {
      p.at((p.length * k) / (n - 1), o);
      ids.push(addNode(o.x, o.z, heightAt(o.x, o.z), pi, k));
    }
    pisteNodes.push(ids);
  });
  const liftIdx = new Map();
  lifts.list.forEach((l, i) => liftIdx.set(l.id, i));
  const liftB = [], liftT = [];
  lifts.list.forEach((l, i) => {
    liftB.push(addNode(l.bottom.x, l.bottom.z, l.bottom.y)); liftT.push(addNode(l.top.x, l.top.z, l.top.y));
    nLiftB[liftB[i]] = i; nLiftT[liftT[i]] = i;
  });
  // bus / train / shuttle stops (data/<rid>/transfers.json: { stops: [{ id, name, x, z }], links: [{ from, to, kind, name, min, oneway }] }): one node each
  const stops = (transfers && transfers.stops) || [], stopIdx = new Map(), stopNode = [];
  stops.forEach((st, i) => { stopIdx.set(st.id, i); stopNode.push(addNode(st.x, st.z, heightAt(st.x, st.z))); });
  const N = nx.length;

  // ------------------------------------------------------------ spatial grid of the piste nodes
  const CELL = 60, cellKey = (i, j) => i * 100003 + j, grid = new Map();
  for (let id = 0; id < N; id++) {
    if (nPiste[id] < 0) continue;
    const k = cellKey(Math.floor(nx[id] / CELL), Math.floor(nz[id] / CELL));
    let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(id);
  }
  /** Piste node ids within r m of (x, z) (unsorted). */
  function near(x, z, r) {
    const out = [];
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (const id of grid.get(cellKey(i, j)) || []) if (Math.hypot(nx[id] - x, nz[id] - z) <= r) out.push(id);
    }
    return out;
  }
  /** Of the nodes `ids` the nearest one per piste, nearest first. */
  function nearestPerPiste(x, z, ids) {
    const best = new Map();
    for (const id of ids) {
      const d = Math.hypot(nx[id] - x, nz[id] - z), b = best.get(nPiste[id]);
      if (!b || d < b.d) best.set(nPiste[id], { id, d });
    }
    return [...best.values()].sort((a, b) => a.d - b.d);
  }

  // ------------------------------------------------------------ edges
  const eFrom = [], eTo = [], eT = [], eCat = [], eKind = [], eLift = [], eLen = [];
  const addEdge = (a, b, t, cat, kind, lift = -1, len = null) => {
    eFrom.push(a); eTo.push(b); eT.push(t); eCat.push(cat); eKind.push(kind); eLift.push(lift);
    eLen.push(len === null ? Math.hypot(nx[b] - nx[a], nz[b] - nz[a]) : len);
  };
  const seg3 = (a, b) => Math.hypot(nx[b] - nx[a], nz[b] - nz[a], ny[b] - ny[a]);
  // down the pistes
  usable.forEach((p, pi) => {
    const ids = pisteNodes[pi], cat = p.src.route ? 4 : CAT_OF[p.diff] || 1, base = p.src.route ? SPEED.route : SPEED[p.diff] || SPEED.blue;
    for (let k = 0; k + 1 < ids.length; k++) {
      const a = ids[k], b = ids[k + 1], d = Math.hypot(nx[b] - nx[a], nz[b] - nz[a]) || 0.1, slope = (ny[a] - ny[b]) / d;
      const v = slope < 0.04 ? Math.min(base, 3.2) : slope < 0.08 ? base * 0.7 : base;      // the flat: skating
      addEdge(a, b, seg3(a, b) / v + Math.max(0, ny[b] - ny[a]) * 6, cat, K.SKI, -1, d);      // (a bump in the line is climbed)
    }
  });
  // joins between pistes
  for (let a = 0; a < N; a++) {
    if (nPiste[a] < 0) continue;
    for (const { id: b, d } of nearestPerPiste(nx[a], nz[a], near(nx[a], nz[a], NAV.FLAT_R))) {
      if (nPiste[b] === nPiste[a]) continue;
      const dy = ny[b] - ny[a];
      if (d > NAV.JOIN ? dy > 1 : dy > NAV.UP) continue;
      addEdge(a, b, d / (dy < -2 ? NAV.GLIDE : NAV.SKATE) + NAV.TRANSITION + (d > NAV.JOIN ? 6 : 0), 0, K.JOIN, -1, d);
    }
  }
  /** No ridge between the two nodes: the ground along the line stays under the sight line (+ a few metres): a free-ride skier gets down. */
  function clearDescent(a, b, d) {
    const n = Math.max(2, Math.ceil(d / 30));
    for (let k = 1; k < n; k++) {
      const t = k / n, x = nx[a] + (nx[b] - nx[a]) * t, z = nz[a] + (nz[b] - nz[a]) * t;
      if (heightAt(x, z) > ny[a] + (ny[b] - ny[a]) * t + 12) return false;
    }
    return true;
  }
  // free ride: off the piste, down onto another piste (a real skier can; slow to choose, so heavy)
  for (let a = 0; a < N; a++) {
    if (nPiste[a] < 0) continue;
    for (const { id: b, d } of nearestPerPiste(nx[a], nz[a], near(nx[a], nz[a], NAV.OFF_R))) {
      if (nPiste[b] === nPiste[a] || d <= NAV.JOIN) continue;
      const drop = ny[a] - ny[b];
      if (drop < NAV.OFF_DROP || drop / d > NAV.OFF_SLOPE || !clearDescent(a, b, d)) continue;
      addEdge(a, b, seg3(a, b) / NAV.GLIDE + 15, 5, K.OFF, -1, d);
    }
  }
  // free ride down to a lift station (a valley station below the last piste: the run goes on through the snow / along the road)
  lifts.list.forEach((l, i) => {
    const b = liftB[i];
    const cand = near(nx[b], nz[b], NAV.OFF_LIFT_R).filter((a) => ny[a] - ny[b] >= NAV.OFF_DROP);
    for (const { id: a, d } of nearestPerPiste(nx[b], nz[b], cand).slice(0, 3)) {
      const drop = ny[a] - ny[b];
      if (d <= NAV.BOARD_R || drop / d > NAV.OFF_SLOPE || !clearDescent(a, b, d)) continue;
      addEdge(a, b, seg3(a, b) / NAV.GLIDE + 15 + (WAIT[l.kind] ?? 40), 5, K.OFF, i, d);
    }
  });
  // lifts
  lifts.list.forEach((l, i) => {
    const b = liftB[i], t = liftT[i], wait = WAIT[l.kind] ?? 40;
    addEdge(b, t, l.seconds, 0, K.UP, i, l.len);
    if (l.down) addEdge(t, b, l.seconds + WAIT.down, 0, K.DOWN, i, l.len);
    else if (l.kind !== 'carpet' && l.kind !== 'train' && !l.tunnel) {              // a long gentle lift line (a valley link: Auenfeld) is skied / skated down beside the lift
      const slope = (l.top.y - l.bottom.y) / Math.max(1, l.len);
      if (slope >= 0.015 && slope <= NAV.LINE_SLOPE && l.len <= NAV.LINE_MAX) addEdge(t, b, l.len / NAV.SKATE_DOWN + 20, 5, K.LINE, i, l.len);
    }
    const nextSec = lifts.sectionAfter ? lifts.sectionAfter(l) : null;
    if (nextSec && liftIdx.has(nextSec.id)) addEdge(t, liftB[liftIdx.get(nextSec.id)], 3, 0, K.THROUGH, liftIdx.get(nextSec.id), 0);
    // reaching the boarding spot from a piste (skiing down to it, a short skate), the way out at the top and after a ride down
    let boardNodes = near(nx[b], nz[b], NAV.BOARD_R);
    if (!boardNodes.length) boardNodes = near(nx[b], nz[b], NAV.BOARD_FAR);             // a lift away from every piste (a nursery slope, a village drag): a longer walk
    for (const { id: n, d } of nearestPerPiste(nx[b], nz[b], boardNodes)) {
      const dy = ny[b] - ny[n];                                        // + = the station is higher than the node: a climb
      if (dy > 3 + 0.2 * d) continue;                                  // (a gentle rise is skated, a wall is not)
      addEdge(n, b, d / (dy < -3 ? NAV.GLIDE : NAV.SKATE) + wait + Math.max(0, dy) * 2, 0, K.BOARD, i, d);
      if (-dy <= 3 + 0.2 * d) addEdge(b, n, d / NAV.SKATE + 2, 0, K.EXITB, i, d);
    }
    let exitNodes = near(nx[t], nz[t], NAV.EXIT_R), exits = 0;
    if (!exitNodes.length) exitNodes = near(nx[t], nz[t], NAV.BOARD_FAR);
    for (const { id: n, d } of nearestPerPiste(nx[t], nz[t], exitNodes)) {
      if (ny[n] - ny[t] > NAV.UP) continue;
      addEdge(t, n, d / NAV.GLIDE + 3, 0, K.EXIT, i, d); exits++;
    }
    if (!exits) {                                                         // a top (a nursery carpet, a valley link) below the slope: he walks up to the nearest piste
      for (const { id: n, d } of nearestPerPiste(nx[t], nz[t], near(nx[t], nz[t], NAV.BOARD_FAR)).slice(0, 2)) {
        if (ny[n] - ny[t] <= 3 + 0.4 * d) addEdge(t, n, d / NAV.WALK + 3, 0, K.EXIT, i, d);
      }
    }
  });
  lifts.list.forEach((l, i) => {                                          // top of one lift -> bottom of another next to it
    const t = liftT[i];
    lifts.list.forEach((o, j) => {
      if (j === i) return;
      const bi = liftB[i], bj = liftB[j], db = Math.hypot(nx[bj] - nx[bi], nz[bj] - nz[bi]);
      if (db <= NAV.NEIGHBOUR_R && Math.abs(ny[bj] - ny[bi]) <= 10) addEdge(bi, bj, db / NAV.SKATE + (WAIT[o.kind] ?? 40), 0, K.TRANSFER, j, db);   // two lifts of one base station: walk over
      const b = liftB[j], d = Math.hypot(nx[b] - nx[t], nz[b] - nz[t]);
      if (d > NAV.TRANSFER_R || ny[b] - ny[t] > 8) return;
      addEdge(t, b, d / (ny[b] < ny[t] - 3 ? NAV.GLIDE : NAV.SKATE) + (WAIT[o.kind] ?? 40), 0, K.TRANSFER, j, d);
      // one station for two lifts (the bottom of one is the top of the other): from the bottom you can step out to the other's top (to ride it down / ski its line)
      if (d <= 40) addEdge(b, t, d / NAV.SKATE + 5, 0, K.EXITB, j, d);
    });
  });
  // stops: a walk to / from the lift stations and pistes round them, and the ride between two stops
  stops.forEach((st, si) => {
    const sn = stopNode[si];
    lifts.list.forEach((l, i) => {
      for (const n of [liftB[i], liftT[i]]) {
        const d = Math.hypot(nx[n] - st.x, nz[n] - st.z), dy = ny[n] - ny[sn];
        if (d > NAV.STOP_R) continue;
        if (dy <= 3 + 0.2 * d) addEdge(sn, n, d / NAV.WALK + (n === liftB[i] ? WAIT[l.kind] ?? 40 : 5), 0, K.TRANSFER, i, d);
        if (-dy <= 3 + 0.2 * d) addEdge(n, sn, d / NAV.WALK + 5, 0, K.TRANSFER, i, d);
      }
    });
    for (const { id: n, d } of nearestPerPiste(st.x, st.z, near(st.x, st.z, NAV.STOP_PISTE_R))) {
      const dy = ny[n] - ny[sn];
      if (dy <= 3 + 0.2 * d) addEdge(sn, n, d / NAV.WALK, 0, K.TRANSFER, -1, d);
      if (-dy <= 3 + 0.2 * d) addEdge(n, sn, d / NAV.WALK, 0, K.TRANSFER, -1, d);
    }
  });
  const busLinks = [];
  ((transfers && transfers.links) || []).forEach((lk) => {
    const a = stopIdx.get(lk.from), b = stopIdx.get(lk.to);
    if (a === undefined || b === undefined) return;
    for (const [u, v, f, t] of lk.oneway ? [[a, b, lk.from, lk.to]] : [[a, b, lk.from, lk.to], [b, a, lk.to, lk.from]]) {
      const info = { kind: lk.kind || 'bus', name: lk.name || 'Skibus', min: lk.min || 10, from: stops[u], to: stops[v] };
      busLinks.push(info);
      addEdge(stopNode[u], stopNode[v], info.min * 60 + NAV.BUS_WAIT, 0, K.BUS, busLinks.length - 1, Math.hypot(stops[v].x - stops[u].x, stops[v].z - stops[u].z));
      void f; void t;
    }
  });
  // CSR
  const M = eFrom.length, start = new Int32Array(N + 1), order = new Int32Array(M);
  for (let e = 0; e < M; e++) start[eFrom[e] + 1]++;
  for (let i = 0; i < N; i++) start[i + 1] += start[i];
  { const fill = start.slice(0, N); for (let e = 0; e < M; e++) order[fill[eFrom[e]]++] = e; }

  // ------------------------------------------------------------ the search
  const reachCache = new Map();
  /** Dijkstra from a list of { node, cost, secs, len, lead } sources: { dist, via (edge into each node), src (source index) }. */
  function search(sources, mult) {
    const dist = new Float64Array(N).fill(Infinity), via = new Int32Array(N).fill(-1), srcOf = new Int32Array(N).fill(-1), heap = new Heap();
    sources.forEach((s, i) => { if (s.cost < dist[s.node]) { dist[s.node] = s.cost; srcOf[s.node] = i; heap.push(s.cost, s.node); } });
    const done = new Uint8Array(N);
    while (heap.size) {
      const a = heap.pop();
      if (done[a]) continue;
      done[a] = 1;
      for (let q = start[a]; q < start[a + 1]; q++) {
        const e = order[q], b = eTo[e], c = dist[a] + eT[e] * mult[eCat[e]];
        if (c < dist[b]) { dist[b] = c; via[b] = e; srcOf[b] = srcOf[a]; heap.push(c, b); }
      }
    }
    return { dist, via, srcOf };
  }

  /** The nodes a skier at (x, z, y) can start from, with the cost of getting there. */
  function startNodes(from) {
    const y = from.y ?? heightAt(from.x, from.z), out = [];
    const pick = (ids, far) => {
      for (const id of ids) {
        const d = Math.hypot(nx[id] - from.x, nz[id] - from.z), dy = ny[id] - y;
        if (dy > NAV.UP && d > 12) continue;                              // no real climbing
        const v = dy < -3 ? NAV.GLIDE : NAV.SKATE;
        if (v === NAV.SKATE && d > 60) continue;                          // no long flat walks
        out.push({ node: id, cost: d / v + (far ? 10 : 0), secs: d / v, len: d, leadFrom: true });
      }
    };
    const ids = (r) => { const set = near(from.x, from.z, r); for (let i = 0; i < N; i++) { if (nPiste[i] < 0 && Math.hypot(nx[i] - from.x, nz[i] - from.z) <= Math.min(r, NAV.BOARD_R)) set.push(i); } return set; };
    pick(ids(NAV.START_R), false);
    if (!out.length) pick(ids(NAV.START_FAR), true);
    if (!out.length) {                                                     // nothing skiable near: walk to the nearest piste nodes
      const ids2 = near(from.x, from.z, 1500).sort((a, b) => Math.hypot(nx[a] - from.x, nz[a] - from.z) - Math.hypot(nx[b] - from.x, nz[b] - from.z)).slice(0, 4);
      for (const id of ids2) { const d = Math.hypot(nx[id] - from.x, nz[id] - from.z); out.push({ node: id, cost: d / NAV.WALK + 20, secs: d / NAV.WALK, len: d, leadFrom: true, walk: true }); }
    }
    return out;
  }

  /** Goal nodes of a target: [{ node, extra (s), extraLen (m) }] and the point the target stands at. */
  function goalsOf(target, srcNodes) {
    if (target.type === 'lift') {
      const l = target.lift, i = liftIdx.get(l.id);
      if (i === undefined) return null;
      return { goals: [{ node: liftB[i], extra: 0, extraLen: 0 }], at: { x: l.bottom.x, z: l.bottom.z }, name: l.name, kind: 'lift' };
    }
    if (target.type === 'piste') {
      const pi = pisteIdOf.get(target.piste.id);
      if (pi === undefined) return null;
      const ids = pisteNodes[pi], p = usable[pi];
      const on = srcNodes.some((s) => nPiste[s.node] === pi && nIdx[s.node] >= 1 && nIdx[s.node] < ids.length - 1);
      const pick = on ? ids.slice(-2) : ids.slice(0, 2);
      const e = on ? ids[ids.length - 1] : ids[0];
      return { goals: pick.map((node) => ({ node, extra: 0, extraLen: 0 })), at: { x: nx[e], z: nz[e] }, name: pisteLabel(p), kind: 'piste', finish: on };
    }
    // place / point: nodes round it
    const { x, z } = target, ty = target.y ?? heightAt(x, z);
    let ids = near(x, z, NAV.GOAL_R);
    if (!ids.length) ids = near(x, z, NAV.GOAL_FAR);
    for (let i = 0; i < N; i++) if (nPiste[i] < 0 && Math.hypot(nx[i] - x, nz[i] - z) <= 120) ids.push(i);
    const goals = ids.map((node) => {
      const d = Math.hypot(nx[node] - x, nz[node] - z), dy = ty - ny[node];
      const v = dy < -3 ? NAV.GLIDE : dy > 3 ? NAV.WALK : NAV.SKATE;
      return { node, extra: d / v, extraLen: d };
    });
    return { goals, at: { x, z }, name: target.name || '', kind: target.type };
  }

  /** Piste / lift steps of an edge path. */
  function buildSteps(srcInfo, edges, nodesPath, goal, from) {
    const steps = [], first = nodesPath[0];
    let lead = srcInfo.len > 0.5 ? { len: srcInfo.len, secs: srcInfo.secs, pts: [from.x, from.z, nx[first], nz[first]], off: srcInfo.len >= 70 } : { len: 0, secs: 0, pts: [] };
    let cur = null, through = false;
    const takeLead = () => {
      const l = lead; lead = { len: 0, secs: 0, pts: [] };
      if (l.off && l.len >= 40) {                                           // a long way off the piste: a step of its own
        steps.push({ type: 'off', lead: 0, len: l.len, secs: l.secs, pts: l.pts, from: { x: l.pts[0], z: l.pts[1] }, to: { x: l.pts[l.pts.length - 2], z: l.pts[l.pts.length - 1] } });
        return { len: 0, secs: 0, pts: l.pts.slice(-2) };
      }
      return l;
    };
    const close = () => { if (cur) { steps.push(cur); cur = null; } };
    const endsAt = (pts, id) => pts.length >= 2 && pts[pts.length - 2] === nx[id] && pts[pts.length - 1] === nz[id];
    for (const e of edges) {
      const a = eFrom[e], b = eTo[e], kind = eKind[e];
      if (kind === K.SKI) {
        const pi = nPiste[a];
        if (!cur || cur.type !== 'piste' || cur.pisteIdx !== pi) {
          close();
          const l = takeLead();
          cur = { type: 'piste', pisteIdx: pi, piste: usable[pi], pts: [...l.pts], len: 0, secs: l.secs, lead: l.len, from: { x: nx[a], z: nz[a] } };
          if (!endsAt(cur.pts, a)) cur.pts.push(nx[a], nz[a]);
        }
        cur.len += eLen[e]; cur.secs += eT[e]; cur.pts.push(nx[b], nz[b]); cur.to = { x: nx[b], z: nz[b] };
      } else if (kind === K.UP || kind === K.DOWN) {
        close();
        const l = takeLead(), lf = lifts.list[eLift[e]], pts = [...l.pts];
        if (!endsAt(pts, a)) pts.push(nx[a], nz[a]);
        pts.push(nx[b], nz[b]);
        steps.push({ type: 'lift', lift: lf, down: kind === K.DOWN, through, pts, lead: l.len, wait: kind === K.DOWN ? WAIT.down : WAIT[lf.kind] ?? 40, len: eLen[e], secs: l.secs + eT[e], from: { x: nx[a], z: nz[a] }, to: { x: nx[b], z: nz[b] } });
        through = false;
      } else if (kind === K.LINE) {
        close();
        const l = takeLead(), lf = lifts.list[eLift[e]], pts = [...l.pts];
        if (!endsAt(pts, a)) pts.push(nx[a], nz[a]);
        pts.push(nx[b], nz[b]);
        steps.push({ type: 'off', along: lf, lead: 0, len: eLen[e] + l.len, secs: l.secs + eT[e], pts, from: { x: nx[a], z: nz[a] }, to: { x: nx[b], z: nz[b] } });
      } else if (kind === K.BUS) {
        close();
        const l = takeLead(), bl = busLinks[eLift[e]], pts = [...l.pts];
        if (!endsAt(pts, a)) pts.push(nx[a], nz[a]);
        pts.push(nx[b], nz[b]);
        steps.push({ type: 'bus', bus: bl, lead: l.len, len: eLen[e], secs: l.secs + eT[e], pts, from: { x: nx[a], z: nz[a] }, to: { x: nx[b], z: nz[b] } });
      } else if (kind === K.THROUGH) {
        close(); through = true; lead = { len: 0, secs: 0, pts: [] };
      } else {                                                               // JOIN, BOARD, EXIT, TRANSFER, EXITB: the way to the next thing
        close();
        if (!lead.pts.length) lead.pts.push(nx[a], nz[a]);
        lead.pts.push(nx[b], nz[b]); lead.len += eLen[e]; lead.secs += eT[e];
        if (kind === K.OFF) lead.off = true;
      }
    }
    close();
    // the last leg to the target, then the arrival
    const tail = takeLead(), last = nodesPath[nodesPath.length - 1];
    const tailLen = goal.extraLen + tail.len, tailSecs = goal.extra + tail.secs;
    const tpts = tail.pts.length ? [...tail.pts] : [nx[last], nz[last]];
    tpts.push(goal.at.x, goal.at.z);
    steps.push({ type: 'arrive', name: goal.name, kind: goal.kind, finish: !!goal.finish, x: goal.at.x, z: goal.at.z, lead: 0, secs: tailSecs, len: tailLen, pts: tpts, from: { x: nx[last], z: nz[last] }, to: { x: goal.at.x, z: goal.at.z } });
    return steps;
  }

  /** A piste of under MIN_PISTE m between two other steps is only a connector: it joins the way to the next step. */
  const MIN_PISTE = 70;
  function foldShort(steps) {
    const out = [];
    steps.forEach((s, i) => {
      const next = steps[i + 1];
      if (s.type === 'piste' && s.len < MIN_PISTE && next && next.type !== 'arrive' && !(next.type === 'piste' && next.piste === s.piste)) {
        next.pts = [...s.pts, ...(next.pts.length >= 2 && s.pts[s.pts.length - 2] === next.pts[0] && s.pts[s.pts.length - 1] === next.pts[1] ? next.pts.slice(2) : next.pts)];
        next.lead = (next.lead || 0) + s.len + (s.lead || 0); next.secs += s.secs;
        return;
      }
      out.push(s);
    });
    return out;
  }

  /** Turn at the start of each step: the signed angle between the end of the step before and the start of this one. */
  function addTurns(steps) {
    const dirEnd = (pts) => { const n = pts.length / 2; let j = n - 2; while (j > 0 && Math.hypot(pts[2 * (n - 1)] - pts[2 * j], pts[2 * (n - 1) + 1] - pts[2 * j + 1]) < 20) j--; const dx = pts[2 * (n - 1)] - pts[2 * j], dz = pts[2 * (n - 1) + 1] - pts[2 * j + 1]; const l = Math.hypot(dx, dz); return l > 0.5 ? [dx / l, dz / l] : null; };
    const dirStart = (pts, from) => { const n = pts.length / 2; let k = 0; for (let i = 0; i < n; i++) if (Math.hypot(pts[2 * i] - from.x, pts[2 * i + 1] - from.z) < 1) { k = i; break; } let j = k + 1; while (j < n - 1 && Math.hypot(pts[2 * j] - pts[2 * k], pts[2 * j + 1] - pts[2 * k + 1]) < 20) j++; if (j >= n) return null; const dx = pts[2 * j] - pts[2 * k], dz = pts[2 * j + 1] - pts[2 * k + 1], l = Math.hypot(dx, dz); return l > 0.5 ? [dx / l, dz / l] : null; };
    steps.forEach((s, i) => {
      s.turn = null;
      if (i === 0 || s.type !== 'piste') return;
      const prev = steps[i - 1];
      if (prev.type === 'lift') return;                                         // off a lift: the exit sets the way
      const a = dirEnd(prev.pts), b = dirStart(s.pts, s.from);
      if (!a || !b) return;
      const turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);       // + = right (x east, z south)
      const deg = (turn * 180) / Math.PI;
      s.turn = { deg, dir: Math.abs(deg) < 22 ? 'straight' : deg > 0 ? 'right' : 'left', sharp: Math.abs(deg) > 100 };
    });
  }

  /** Query: the best route. from = { x, z, y? } or { atTop: lift id } / { atBottom: lift id } (on a lift), target = see the header. */
  function route(from, target, opts = {}) {
    const mult = opts.light ? (opts.noRoutes ? MULT.lightNoRoutes : MULT.light) : opts.noRoutes ? MULT.noRoutes : MULT.fast;
    let srcs, origin = from;
    if (from.atTop !== undefined || from.atBottom !== undefined) {
      const i = liftIdx.get(from.atTop ?? from.atBottom);
      if (i === undefined) return { ok: false, reason: 'empty' };
      const node = from.atTop !== undefined ? liftT[i] : liftB[i];
      srcs = [{ node, cost: 0, secs: 0, len: 0 }];
      origin = { x: nx[node], z: nz[node], y: ny[node], lift: from.atTop ?? from.atBottom };
    } else srcs = startNodes(from);
    if (!srcs.length) return { ok: false, reason: 'empty' };
    const g = goalsOf(target, srcs);
    if (!g) return { ok: false, reason: 'empty' };
    const S = search(srcs, mult);
    if (!g.goals.length) return unreachable(S, g, srcs, origin, target, opts, 'far', from);
    let best = null, bc = Infinity;
    for (const goal of g.goals) {
      const c = S.dist[goal.node] + goal.extra * 1;
      if (c < bc) { bc = c; best = goal; }
    }
    if (!best || !Number.isFinite(bc)) return unreachable(S, g, srcs, origin, target, opts, 'unreachable', from);
    // walk back the edge path
    const edges = [], nodesPath = [best.node];
    for (let n = best.node; S.via[n] >= 0;) { const e = S.via[n]; edges.push(e); n = eFrom[e]; nodesPath.push(n); }
    edges.reverse(); nodesPath.reverse();
    const srcInfo = srcs[S.srcOf[best.node]];
    const steps = buildSteps(srcInfo, edges, nodesPath, { ...best, at: g.at, name: g.name, kind: g.kind, finish: g.finish }, origin);
    const steps2 = foldShort(steps);
    steps.length = 0; steps.push(...steps2);
    addTurns(steps);
    // totals
    const totals = { secs: 0, len: 0, skiLen: 0, lifts: 0, pistes: 0, liftSecs: 0 };
    let pts = [];
    for (const s of steps) {
      totals.secs += s.secs; totals.len += s.len + (s.lead || 0);
      if (s.type === 'piste') { totals.pistes++; totals.skiLen += s.len; } else if (s.type === 'lift') { totals.lifts++; totals.liftSecs += s.secs; }
      pts = pts.concat(s.pts);
    }
    return { ok: true, steps, totals, pts, from: origin, target: { ...g.at, name: g.name, kind: g.kind }, opts: { light: !!opts.light, noRoutes: !!opts.noRoutes } };
  }

  function unreachable(S, g, srcs, origin, target, opts, reason = 'unreachable', srcFrom = origin) {
    // the reachable node nearest the target
    let best = -1, bd = Infinity;
    for (let i = 0; i < N; i++) {
      if (!Number.isFinite(S.dist[i]) || nPiste[i] < 0 && nLiftB[i] < 0 && nLiftT[i] < 0) continue;
      const d = Math.hypot(nx[i] - g.at.x, nz[i] - g.at.z);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return { ok: false, reason, target: { ...g.at, name: g.name, kind: g.kind } };
    const near2 = { x: nx[best], z: nz[best], y: ny[best], dist: bd };
    const alt = route(srcFrom, { type: 'point', x: near2.x, z: near2.z, name: 'Nooste Punkt' }, opts);
    return { ok: false, reason, nearest: near2, alt: alt.ok ? alt : null, target: { ...g.at, name: g.name, kind: g.kind } };
  }

  /** Every node reachable (a count of piste nodes) from a start: for the checks. */
  function reachableFrom(from, opts = {}) {
    const mult = opts.light ? MULT.light : MULT.fast;
    const S = search(startNodes(from), mult);
    let c = 0; for (let i = 0; i < N; i++) if (Number.isFinite(S.dist[i])) c++;
    return { count: c, dist: S.dist };
  }

  /** Targets for the search panel: lifts, pistes (one per name), places: [{ type, name, sub, ... }]. */
  function searchTargets(query, max = 12) {
    const q = String(query || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    if (!q) return [];
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const out = [];
    const score = (name, extra = '') => { const n = norm(name), e = norm(extra); if (n === q) return 0; if (n.startsWith(q)) return 1; if (n.split(/\s+/).some((w) => w.startsWith(q))) return 2; if (n.includes(q)) return 3; if (e && e.includes(q)) return 4; return 9; };
    for (const l of lifts.list) { const s = score(l.name); if (s < 9) out.push({ s, type: 'lift', name: l.name, lift: l }); }
    const seen = new Set();
    for (const p of usable) { const lb = pisteLabel(p), s = score(lb, p.ref); if (s < 9) { const key = `${lb}|${p.diff}`; if (seen.has(key)) continue; seen.add(key); out.push({ s: s + 0.5, type: 'piste', name: lb, piste: p }); } }
    for (const pl of places) { if (!pl.name) continue; const s = score(pl.name); if (s < 9) out.push({ s: s - 0.4, type: 'place', name: pl.name, place: pl, x: pl.x, z: pl.z }); }
    out.sort((a, b) => a.s - b.s || a.name.localeCompare(b.name));
    return out.slice(0, max);
  }

  return { route, searchTargets, reachableFrom, near: (x, z, r) => near(x, z, r), busLinks, stats: { nodes: N, edges: M, pistes: usable.length, lifts: lifts.list.length }, K, usable, nodeXZ: (i) => ({ x: nx[i], z: nz[i], y: ny[i] }), liftNodes: { bottom: liftB, top: liftT }, pisteNodes };
}

/** "12 Min" / "1 St 05" for a route's time. */
export function formatNavTime(secs) {
  const m = Math.max(1, Math.round(secs / 60));
  return m < 60 ? t('{m} Min', { m }) : t('{h} St {m}', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
}
/** "840 m" / "3,4 km". */
export function formatNavDist(m) {
  return m >= 1000 ? t('{km} km', { km: (m / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : t('{m} m', { m: Math.round(m / 10) * 10 });
}
