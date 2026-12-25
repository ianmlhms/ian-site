// Service roads for the ground vehicles, and where each one stands at a plane.
import { STANDS, STAND_BY_ID, SIZES, roundPath } from "../airport.js";
import { wrap } from "./track.js";

const STEP = 2, TURN = 7, LANE = 1.4;          // vehicles keep right by this much
const PIER_SLOTS = 14;                          // the yard at the south end of pier B; the rest parks in the north

const ROAD = {
  dep: [560, -545], n0: [475, -545], n1: [607.6, -545], n2: [657, -545], a0: [662, -516], a1: [702.2, -516], a2: [743, -516], a3: [784, -516], a4: [824, -516],
  e0: [475, -470], e1: [475, -430.3], e2: [475, -388], e3: [475, -347], e4: [475, -305], w0: [454.6, -520], w1: [454.6, -470], w2: [454.6, -430], w3: [454.6, -388.2], w4: [454.6, -347], w5: [454.6, -305],
  x0: [525, -430.3], X1: [555, -430.3], x2: [577, -430.3], i0: [577, -400], i1: [577, -340], i2: [577, -290],
  s0: [500, -285], X6: [555, -283], s1: [600, -283], X7: [659.5, -283],
  j0: [743, -450], X3: [743, -424.5], j1: [742, -404], j2: [738, -392], j3: [738, -340], j4: [738, -285],
  g0: [400, -388.2], X4: [370, -388.2], X5: [346, -388.2], g1: [322, -398], g2: [300, -407], g3: [210, -407], g4: [135, -407], g5: [60, -407], g6: [-15, -407], g7: [-70, -407],
  zd: [1560, -590], z0: [1398, -590], z1: [1398, -505], z2: [1398, -425], z3: [1398, -350], z4: [1398, -270], y0: [1680, -590], y1: [1680, -515], y2: [1680, -440], y3: [1680, -365], y4: [1680, -290],
};
const LINKS = "dep-n0 dep-n1 n1-n2 n2-a0 a0-a1 a1-a2 a2-a3 a3-a4 n0-e0 e0-e1 e1-e2 e2-e3 e3-e4 w0-w1 w1-w2 w2-w3 w3-w4 w4-w5 e3-w4 e1-x0 x0-X1 X1-x2 x2-i0 i0-i1 i1-i2 e4-s0 s0-X6 X6-s1 s1-X7 X7-j4 s1-i2 a2-j0 j0-X3 X3-j1 j1-j2 j2-j3 j3-j4 w3-g0 g0-X4 X4-X5 X5-g1 g1-g2 g2-g3 g3-g4 g4-g5 g5-g6 g6-g7 zd-z0 z0-z1 z1-z2 z2-z3 z3-z4 zd-y0 y0-y1 y1-y2 y2-y3 y3-y4"
  .split(" ").map(text => text.split("-"));
/** For the world: the service roads as straight pieces [[x,z],[x,z]]. */
export const ROAD_LINES = LINKS.map(([a, b]) => [ROAD[a], ROAD[b]]);
/** Places where a road crosses a taxi lane: vehicles wait there for planes. */
export const CROSSINGS = Object.entries(ROAD).filter(([id]) => id[0] === "X").map(([id, [x, z]]) => ({ id, x, z }));

const near = {};
for (const [a, b] of LINKS) { (near[a] ??= []).push(b); (near[b] ??= []).push(a); }
const distance = (a, b) => Math.hypot(ROAD[a][0] - ROAD[b][0], ROAD[a][1] - ROAD[b][1]);

const roadCache = new Map();
function roadRoute(from, to) {
  const key = `${from}>${to}`;
  if (roadCache.has(key)) return roadCache.get(key);
  const best = { [from]: 0 }, back = {}, open = [from];
  while (open.length) {
    open.sort((a, b) => best[b] - best[a]);
    const node = open.pop();
    if (node === to) break;
    for (const next of near[node]) {
      const d = best[node] + distance(node, next);
      if (d < (best[next] ?? Infinity)) { best[next] = d; back[next] = node; open.push(next); }
    }
  }
  const nodes = [to];
  while (nodes[0] !== from) nodes.unshift(back[nodes[0]]);
  roadCache.set(key, nodes);
  return nodes;
}

// Which road serves a stand: along x or z, in front of the noses or behind the tails; `gap` = z lines between the wings.
const FRONT = (axis, value, ...nodes) => ({ axis, value, nodes });
const ACCESS = {};
for (const s of STANDS) {
  if (s.id === "A2") ACCESS[s.id] = { corner: true, nodes: ["a3", "a4"] };
  else if (/^A1[24]$/.test(s.id)) ACCESS[s.id] = FRONT("z", -545, "dep", "n1", "n2");
  else if (s.id[0] === "A") ACCESS[s.id] = FRONT("z", -516, "a0", "a1", "a2", "a3", "a4");
  else if (s.id[0] === "G") ACCESS[s.id] = FRONT("z", -407, "g2", "g3", "g4", "g5", "g6", "g7");
  else if (s.id[0] === "Z") ACCESS[s.id] = s.x > 1600 ? FRONT("x", 1680, "y0", "y1", "y2", "y3", "y4") : FRONT("x", 1398, "z0", "z1", "z2", "z3", "z4");
  else if (s.x < 460) ACCESS[s.id] = FRONT("x", 454.6, "w0", "w1", "w2", "w3", "w4", "w5");
  else if (s.x < 520) ACCESS[s.id] = FRONT("x", 475, "n0", "e0", "e1", "e2", "e3", "e4");
  else ACCESS[s.id] = { rear: true, axis: "x", value: s.x < 650 ? 577 : 738, nodes: s.x < 650 ? ["x2", "i0", "i1", "i2"] : ["j2", "j3", "j4"] };
}
const GAPS = { V27: [-422.3, -378.5], V29: [-378.5, -335], V31: [-335, -292], V30: [-396, -363.1], V32: [-363.1, -323.6], V34: [-323.6, -284] };

/** Local place at the plane: x forward, side -1 left / +1 right, `off` from the middle, `along` = parks parallel to the body. */
function dock(kind, size, type) {
  const { nose, half, body } = SIZES[size], chord = { S: 2, M: 3, L: 6, XL: 7 }[size];
  switch (kind) {
    case "stairs": return { x: nose - (size === "S" ? 4 : 5), side: -1, off: body + 4 };
    case "bags": return { x: size === "S" ? 4.2 : chord + (nose - chord) * 0.32, side: 1, off: body + 4.2 };
    case "catering": return { x: nose - (size === "S" ? 3 : 4.5), side: 1, off: body + 4.6 };
    case "fuel": return size === "S" ? { x: 5, side: -1, off: 11, along: true } : { x: chord + 6, side: 1, off: half * 0.7, along: true };
    case "bus": return { x: nose - 3, side: -1, off: body + 13.5, along: true };
    case "belt": return type === "jumbo" ? { x: nose + 6.5, side: 1, off: 0, head: true } : { x: chord + (nose - chord) * 0.5, side: -1, off: body + 5.5 };
    case "deice": return { x: chord + 7, side: -1, off: half * 0.55, along: true };
    default: return { x: nose + 4, side: 1, off: 0, head: true };        // tug
  }
}

/** The second bus of a plane (departure) has its own spot: ahead of the first where buses come from behind the tail, further out on the G stands. */
export const SECOND = { ahead: 15.2, out: 4.3 };

/** Bus stops on the road in front of the terminal (arrivals, departures). `door` = z of the building front, `doorX` = the door,
 *  beside the bay so the standing bus does not hide the people. */
export const STOPS = { arr: { x: 692, z: -519.8, door: -529.4, doorX: 681 }, dep: { x: 727, z: -519.8, door: -529.4, doorX: 739 } };
const STOP_NODES = ["a0", "a1", "a2", "a3"];
const stopLine = (id, fromX) => {
  const { x, z } = STOPS[id], side = fromX < x ? -1 : 1;
  return [{ x: x + side * 20, z: ROAD.a0[1] }, { x: x + side * 10, z }, { x, z }];
};

/** Points (world) from the service road to the dock, first one on the road. */
function dockLine(standId, kind, size, type, second = false) {
  const stand = STAND_BY_ID[standId], access = ACCESS[standId], c = Math.cos(stand.h), s = Math.sin(stand.h);
  const world = (x, w) => ({ x: stand.x + c * x - s * w, z: stand.z + s * x + c * w });
  let d = access.rear && kind === "fuel" ? { x: size === "S" ? 3.5 : 6.5, side: -1, off: 10 } : dock(kind, size, type);
  if (second) d = standId[0] === "G" ? { ...d, off: d.off + SECOND.out } : { ...d, x: d.x + SECOND.ahead };
  if (access.corner) {                                          // A2: only from the left front
    const w = -(kind === "fuel" ? 16 : d.off), x = kind === "bags" ? 13 : kind === "fuel" ? 9.5 : d.x;
    if (d.head) return [{ x: 824, z: -516 }, world(x + 1, -14), world(x, -3), world(x, 0)];
    return [{ x: 824, z: -516 }, world(Math.min(x, 19), w - 13), world(x, w - 7), world(x, w)];
  }
  if (access.rear) {
    const lines = GAPS[standId], gapFor = side => lines.find(z => Math.sign((z - stand.z) * c) === side);
    const z = gapFor(d.side), w = (z - stand.z) * c, road = { x: access.value, z };
    if (d.head) return [road, world(d.x, w), world(d.x, 0)];
    if (kind === "bus") return [road, world(d.x, w)];
    return [road, world(d.x, w), world(d.x, d.side * d.off)];
  }
  const onRoad = w => access.axis === "x" ? { x: access.value, z: world(0, w).z } : { x: world(0, w).x, z: access.value };
  if (d.head) return [onRoad(0), world(d.x, 0)];
  if (d.along) return [onRoad(d.side * d.off), world(d.x, d.side * d.off)];
  const turn = d.side * (d.off + 6.5);
  return [onRoad(turn), world(d.x, turn), world(d.x, d.side * d.off)];
}

const keepRight = points => points.map((p, i) => {
  const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: p.x - (b.z - a.z) / l * LANE, z: p.z + (b.x - a.x) / l * LANE };
});
/** Road part between two free points that lie on roads next to the given nodes. */
function roadBetween(from, fromNodes, to, toNodes) {
  let best = null, bestD = Infinity;
  for (const a of fromNodes) for (const b of toNodes) {
    const nodes = roadRoute(a, b).map(id => ({ x: ROAD[id][0], z: ROAD[id][1] }));
    let d = Math.hypot(from.x - nodes[0].x, from.z - nodes[0].z) + Math.hypot(to.x - nodes.at(-1).x, to.z - nodes.at(-1).z);
    for (let i = 1; i < nodes.length; i++) d += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z);
    if (d < bestD) { bestD = d; best = nodes; }
  }
  // Both points on the same stretch: drive straight, not via a node.
  if (fromNodes === toNodes && Math.hypot(to.x - from.x, to.z - from.z) < bestD + 1) return [];
  return best;
}

/** `end` = heading of the last piece when it matters: the vehicle straightens up over the last metres. */
function pack(points, reverse, end = null) {
  const smooth = roundPath(points, STEP, TURN), n = smooth.length, x = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = smooth[Math.max(0, i - 1)], b = smooth[Math.min(n - 1, i + 1)];
    x[i] = smooth[i].x; z[i] = smooth[i].z;
    const raw = Math.atan2(b.z - a.z, b.x - a.x) + (reverse ? Math.PI : 0);
    h[i] = i ? h[i - 1] + wrap(raw - h[i - 1]) : raw;
  }
  if (end !== null) {
    const pull = i => { const f = Math.max(0, 1 - (reverse ? i : n - 1 - i) / 5); h[i] += wrap(end - h[i]) * f; };
    for (let i = 0; i < n; i++) pull(i);
  }
  return { x, z, h, n, length: (n - 1) * STEP, reverse, stops: reverse ? [] : crossingStops(x, z, n) };
}
function crossingStops(x, z, n) {
  const stops = [];
  for (const cross of CROSSINGS) {
    let best = -1, d = 8;
    for (let i = 0; i < n; i++) { const e = Math.hypot(x[i] - cross.x, z[i] - cross.z); if (e < d) { d = e; best = i; } }
    if (best >= 0) stops.push({ s: Math.max(0, best * STEP - 24), cross });
  }
  return stops.sort((a, b) => a.s - b.s);
}
export function sampleRoad(path, s, out) {
  const f = Math.max(0, Math.min(path.n - 1.0001, s / STEP)), i = Math.floor(f), t = f - i;
  out.x = path.x[i] + (path.x[i + 1] - path.x[i]) * t;
  out.z = path.z[i] + (path.z[i + 1] - path.z[i]) * t;
  out.h = path.h[i] + (path.h[i + 1] - path.h[i]) * t;
}

export const areaOf = standId => standId[0] === "Z" ? "cargo" : "pax";
/** Parking place of a vehicle and the point on the road in front of it. */
export function slotOf(area, index) {
  if (area === "cargo") { const x = 1620 - 9 * index; return { x, z: -598, road: { x, z: -590 }, nodes: ["zd"], h: -Math.PI / 2 }; }
  if (index < PIER_SLOTS) {
    const z = -403.5 + 4 * index, west = index % 2 === 1;
    return { x: 465, z, road: { x: west ? 454.6 : 475, z }, nodes: west ? ["w3", "w2", "w4"] : ["e2", "e1", "e3"], h: west ? Math.PI : 0 };
  }
  const x = 650 - 7 * (index - PIER_SLOTS);
  return { x, z: -549.5, road: { x, z: -545 }, nodes: ["n1", "n2", "dep", "n0"], h: -Math.PI / 2 };
}

const headingOf = line => Math.atan2(line.at(-1).z - line.at(-2).z, line.at(-1).x - line.at(-2).x);
const nodesNear = point => Object.keys(ROAD).sort((a, b) => Math.hypot(ROAD[a][0] - point.x, ROAD[a][1] - point.z) - Math.hypot(ROAD[b][0] - point.x, ROAD[b][1] - point.z)).slice(0, 3);

/**
 * Legs to drive, in order. `from`: { x, z } anywhere, plus `home` (its slot) when it is parked, or `stand, kind, size, type` when it stands at a plane (then it backs out first).
 * `to`: { stand, kind, size, type }, { stop } (bus stop) or { area, slot } (home). A leg with `reverse` is driven backwards.
 * `from.stop` + `from.h`: it pulls out of a bus stop forwards.
 */
export function drivePlan(from, to) {
  const target = to.stand ? dockLine(to.stand, to.kind, to.size, to.type, to.second) : to.stop ? stopLine(to.stop, from.x) : null;
  const slot = target ? null : slotOf(to.area, to.slot);
  const goal = target ? target[0] : slot.road, goalNodes = to.stand ? ACCESS[to.stand].nodes : to.stop ? STOP_NODES : slot.nodes;
  const legs = [];
  let start = { x: from.x, z: from.z }, startNodes, lead = [];
  if (from.stand && !from.pushed) {
    const line = dockLine(from.stand, from.kind, from.size, from.type, from.second), onRoad = line[0];
    startNodes = ACCESS[from.stand].nodes;
    const next = roadBetween(onRoad, startNodes, goal, goalNodes)[0] ?? goal, l = Math.hypot(next.x - onRoad.x, next.z - onRoad.z) || 1;
    const away = { x: onRoad.x - (next.x - onRoad.x) / l * 9, z: onRoad.z - (next.z - onRoad.z) / l * 9 };   // back out, nose to where we go next
    legs.push(pack([...line].reverse().concat(away), true, headingOf(line)));
    start = away;
  } else if (from.pushed) {                                     // a tug on the lane drives home over the empty stand
    const line = dockLine(from.stand, "tug", from.size, from.type), stand = STAND_BY_ID[from.stand];
    lead = [{ x: stand.x, z: stand.z }, line[0]];
    startNodes = ACCESS[from.stand].nodes;
  } else if (from.stop) {
    const ahead = Math.cos(from.h) < 0 ? -1 : 1;
    lead = [{ x: from.x + ahead * 10, z: from.z }, { x: from.x + ahead * 20, z: ROAD.a0[1] }];
    startNodes = STOP_NODES;
  } else {
    if (from.home) lead = [from.home.road];
    startNodes = from.home ? from.home.nodes : nodesNear(from);
  }
  const road = roadBetween(lead.at(-1) ?? start, startNodes, goal, goalNodes);
  const line = [...lead, ...road, ...(target ? [] : [goal])].filter((p, i, list) => !i || Math.hypot(p.x - list[i - 1].x, p.z - list[i - 1].z) > 1);
  const last = pack([start, ...(line.length > 1 ? keepRight(line) : line), ...(target ?? [slot])], false, target && headingOf(target));
  if (target) last.dock = target.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - target[i - 1].x, p.z - target[i - 1].z) : 0), 0);
  legs.push(last);
  return legs;
}
