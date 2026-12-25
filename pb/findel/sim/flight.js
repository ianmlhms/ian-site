// Builds the tracks of a flight and moves the planes along them: approach, landing, taxi, push-back, take-off, climb.
import { RUNWAY, NODES, SIZES, STAND_BY_ID, EXITS, EXIT_INFO, ENTRIES, route } from "../airport.js";
import { TYPES } from "./types.js";
import { STEP, groundTrack, airTrack, joinTracks, sample, limitAt, wrap } from "./track.js";

const DEG = Math.PI / 180;
export const TOUCHDOWN = 250;        // metres past the threshold
export const DECIDE_AT = 560;        // metres to touchdown where a plane commits or goes around
export const FINAL_AT = 2300;
const GLIDE = 0.06, FLARE = 260, LINE_START = 100, AIR_END = 1400;
const STRIP = 33;                    // |z| below this belongs to the runway

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const approachTo = (value, target, step) => value + clamp(target - value, -step, step);

/** u = metres past the threshold in landing direction -> world x. */
export const signOf = dir => dir === "24" ? -1 : 1;
export const xOf = (dir, u) => -signOf(dir) * (RUNWAY.x1 - RUNWAY.thresholdOffset) + signOf(dir) * u;
export const uOf = (dir, x) => (x - xOf(dir, 0)) * signOf(dir);

/** Height over the runway for `d` metres before touchdown: 3.4 degree glide, then a flare. */
const glideHeight = d => d <= 0 ? 0 : d < FLARE ? GLIDE * d * (0.12 + 0.44 * d / FLARE) : GLIDE * (0.56 * FLARE + d - FLARE);

const trackCache = new Map();
const cached = (key, make) => { if (!trackCache.has(key)) trackCache.set(key, make()); return trackCache.get(key); };

/** Metres to touchdown at the place where arrivals come into the picture. */
export const SPAWN_TO_GO = 5750;
export const GUIDED_TOUCHDOWN = 550; // Day 1 lands smoothly in the mid touchdown zone near exit C so the first plane parks in < 30 s
export function approachTrack(dir, side, td = TOUCHDOWN) {
  return cached(`in${dir}${side}${td}`, () => airTrack(
    [[-4750, side * 2100], [-2700, 0], [AIR_END, 0]].map(([u, z]) => ({ x: xOf(dir, u), z })), 1300,
    (from, toEnd) => glideHeight(toEnd - (AIR_END - td))));
}
/** Seconds from the spawn point to touchdown for a type, flown once and remembered. */
export function approachTime(type) {
  return cached(`t${type}`, () => {
    const c = { type, track: approachTrack("24", 1), s: 0, v: TYPES[type].app * 1.3, acc: 0, pitch: 0, roll: 0, h: 0, y: 0, toGo: SPAWN_TO_GO };
    let steps = 0;
    while (c.toGo > 0) { flyStep(c, 1 / 30); steps++; }
    return steps / 30;
  });
}
/** From the decision point once round the south side and back to final. */
function goAroundTrack(dir, u, y) {
  const rough = [[u, 0], [800, 0], [800, 1500], [-2100, 1500], [-2100, 0], [AIR_END, 0]].map(([along, z]) => ({ x: xOf(dir, along), z }));
  return airTrack(rough, 740, (s, toEnd) => {
    const climb = y + (s < 250 ? -GLIDE * s + (0.17 / 500) * s * s : -GLIDE * 125 + 0.11 * (s - 125));
    const high = Math.min(climb, 230 + (climb - 230) * 0.03), glide = glideHeight(toEnd - (AIR_END - TOUCHDOWN));
    const k = 25, h = clamp(0.5 + (glide - high) / (2 * k), 0, 1);          // smooth minimum
    return glide <= 0 ? 0 : s < 400 ? climb : glide + (high - glide) * h - k * h * (1 - h);
  });
}
function climbTrack(dir, x, slope, turnAngle) {
  const s = signOf(dir), corner = { x: x + s * 1700, z: 0 };
  return airTrack([{ x, z: 0 }, corner, { x: corner.x + s * Math.cos(turnAngle) * 6500, z: Math.sin(turnAngle) * 6500 }], 1000,
    from => from < 420 ? slope * from * from / 840 : slope * (from - 210));
}

const nodePoints = ids => ids.map(id => NODES[id]);
const prevOf = nodes => nodes[nodes.length - 2] ?? null;

/** Way of a landed plane: runway, exit, and on to the stand when one is chosen. Null when there is no way. */
export function arrivalWay(dir, exit, size, standId) {
  const { hold, early = false } = EXIT_INFO[exit];
  if (early && (size !== "S" || !standId)) return null;
  const out = route(exit, hold, size);
  let nodes = null;
  if (standId) {
    const rest = route(hold, STAND_BY_ID[standId].entry, size, prevOf(out));
    if (!rest.length) return null;
    nodes = [...out, ...rest.slice(1)];
  } else {
    const rest = route(hold, STAND_BY_ID.V10.entry, "S", prevOf(out));   // only for the shape of the road behind the hold
    nodes = [...out, ...rest.slice(1)];
  }
  const start = { x: xOf(dir, LINE_START), z: 0 }, stand = standId ? [STAND_BY_ID[standId]] : [];
  const track = groundTrack([start, ...nodePoints(nodes), ...stand]);
  const holdPose = nearestPose(track, NODES[hold]) - Math.ceil(SIZES[size].nose / STEP);
  let turn = 0, clear = 0;
  while (turn < track.n && Math.abs(track.z[turn]) < 1.5) turn++;
  while (clear < track.n && Math.abs(track.z[clear]) < STRIP + SIZES[size].tail * 0.75) clear++;
  return { track, holdPose, turnS: turn * STEP, clearPose: clear, early };
}
function nearestPose(track, point) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < track.n; i++) {
    const d = (track.x[i] - point.x) ** 2 + (track.z[i] - point.z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Push-back (or drive out), taxi, hold, line up, run. */
export function departureWay(dir, standId, size, entry) {
  const stand = STAND_BY_ID[standId], pushNode = dir === "06" && stand.push06 ? stand.push06 : stand.push;
  let back = null, nodes, start = [];
  if (stand.through) {
    start = [stand];
    nodes = route(pushNode, entry.hold, size);
  } else {
    const lane = route(pushNode, stand.entry, size);
    const rest = route(stand.entry, entry.hold, size, prevOf(lane));
    if (!rest.length) return null;
    back = groundTrack([stand, ...nodePoints([...lane].reverse())], { reverse: true });
    nodes = [...lane, ...rest.slice(1)];
  }
  if (!nodes.length) return null;
  const line = route(entry.hold, entry.line, size, prevOf(nodes));
  const taxi = groundTrack([...start, ...nodePoints(nodes), ...nodePoints(line.slice(1)), { x: xOf(dir, 3850), z: 0 }]);
  const track = back ? joinTracks(back, taxi) : taxi;
  const pushEnd = back ? back.n - 1 : 0;
  let hold = pushEnd, bestD = Infinity;
  for (let i = pushEnd; i < track.n; i++) {
    const d = Math.hypot(track.x[i] - NODES[entry.hold].x, track.z[i] - NODES[entry.hold].z);
    if (d < bestD) { bestD = d; hold = i; }
  }
  return { track, pushEnd, holdPose: hold - Math.ceil(SIZES[size].nose / STEP) };
}

export { EXITS, ENTRIES };

// ---- movement, one fixed step ----
const attitude = (c, pitch, roll, dt, rate = 4) => {
  c.pitch = approachTo(c.pitch, pitch, rate * DEG * dt);
  c.roll += (roll - c.roll) * Math.min(1, 1.6 * dt);
};
const setSpeed = (c, target, up, down, dt) => {
  const wanted = clamp((target - c.v) / 0.35, -down, up);
  c.acc = approachTo(c.acc, wanted, 9 * dt);
  c.v = Math.max(0, c.v + c.acc * dt);
};

/** Flies along an air track. `slow` 0.6..1 keeps distance to the plane in front. */
export function flyStep(c, dt, slow = 1) {
  const type = TYPES[c.type], before = c.h, wasY = c.y;
  let target;
  if (c.climbing) target = type.rot * 1.45;
  else {
    const pace = c.toGo > 1300 ? slow : c.toGo > 750 ? 1 - (1 - slow) * 0.55 : 1;
    target = type.app * (1 + 0.32 * clamp((c.toGo - 1500) / 2600, 0, 1)) * pace;
  }
  if (c.circling && c.toGo > 3600) target = Math.max(target, 200 * slow);
  setSpeed(c, target, c.climbing ? 4 : 7, 5, dt);
  c.s += c.v * dt;
  sample(c.track, c.s, c);
  c.toGo = c.climbing ? 0 : c.track.length - c.s - (AIR_END - (c.td ?? TOUCHDOWN));
  const slope = Math.atan2(c.y - wasY, c.v * dt), bank = Math.atan(c.v * wrap(c.h - before) / dt / 24);
  const lift = c.climbing ? 5 : 6;
  attitude(c, clamp(slope + lift * DEG, -3 * DEG, 14 * DEG), clamp(bank, -28 * DEG, 28 * DEG), dt, 5);
}

/** Rolls after touchdown until the turn-off, then taxis. */
export function rollStep(c, dt, limit = null) {
  const end = Math.min(c.mover.res * STEP, limit === null ? Infinity : Math.max(limit, c.s)), left = end - c.s;
  const brisk = c.guided ? 1.18 : 1;
  let target = Math.sqrt(2 * (c.guided ? 4.4 : 3.5) * Math.max(0, left - 0.3));
  let brake = c.guided ? 5.6 : 4.8, up = c.guided ? 4.4 : 3.5;
  if (c.rolling) {
    const exitSpeed = limitAt(c.track, c.turnS + 15) * brisk, dist = Math.max(0, c.turnS - c.s);
    const afterTurn = Math.max(0, end - c.turnS - 0.3);
    const capTurn = Math.min(exitSpeed, Math.sqrt(2 * 3.0 * afterTurn));
    const resLimit = end <= c.turnS ? Math.sqrt(2 * 7.5 * Math.max(0, left - 0.3)) : Math.sqrt(capTurn ** 2 + 2 * 7.5 * dist);
    target = Math.min(resLimit, Math.max(exitSpeed, c.v - 0.35 * 0.35), Math.sqrt(exitSpeed ** 2 + 2 * (c.early ? 8.5 : 7.5) * dist));
    brake = 12; up = 0;
    if (dist <= 0) c.rolling = false;
  } else target = Math.min(target, limitAt(c.track, c.s + c.v * 0.3) * brisk);
  setSpeed(c, target, up, brake, dt);
  if (left < 0.25 && c.v < 1) c.v = 0;
  c.s = Math.min(Math.max(end, c.s), c.s + c.v * dt);             // never backwards
  if (c.s >= end) { c.v = 0; c.acc = 0; }
  c.mover.s = c.s; c.mover.v = c.v;
  sample(c.track, c.s, c);
  if (c.blendX || c.blendZ || c.blendH) {
    const decay = Math.max(0, 1 - Math.min(dt * 3, 0.1 / Math.max(0.1, Math.hypot(c.blendX, c.blendZ))));   // at most 10 cm a step, also standing still
    c.blendX *= decay; c.blendZ *= decay; c.blendH *= decay;
    if (Math.abs(c.blendX) < 1e-4 && Math.abs(c.blendZ) < 1e-4 && Math.abs(c.blendH) < 1e-4) c.blendX = c.blendZ = c.blendH = 0;
    c.x += c.blendX; c.z += c.blendZ; c.h += c.blendH;
  }
  c.y = 0;
  c.sinceTouch += dt;
  attitude(c, c.sinceTouch < 0.7 ? c.pitch : 0, 0, dt, 3.5);
}

/** Take-off run. Returns true at the moment the wheels leave the ground. */
export function runStep(c, dt) {
  const type = TYPES[c.type], aligned = Math.abs(c.z) < 0.6 && c.s / STEP > c.holdPose + 4 && Math.abs(Math.sin(c.h)) < 0.03;
  if (aligned) c.run = true;
  const target = c.run ? type.rot * 1.2 : Math.min(24, 1.3 * limitAt(c.track, c.s + c.v * 0.3));
  setSpeed(c, target, c.run ? type.acc : 4.5, 5, dt);
  c.s += c.v * dt;
  sample(c.track, c.s, c);
  c.y = 0;
  attitude(c, c.v > type.rot * 0.96 ? 7 * DEG : 0, 0, dt, 6);
  return c.v >= type.rot && c.pitch > 5.5 * DEG;
}

export function startClimb(c, dir, turnAngle) {
  c.track = climbTrack(dir, c.x, TYPES[c.type].climb, turnAngle);
  c.s = 0; c.climbing = true;
}
export function startGoAround(c, dir) {
  c.track = goAroundTrack(dir, uOf(dir, c.x), c.y);
  c.s = 0; c.circling = true;
  c.toGo = c.track.length - (AIR_END - TOUCHDOWN);
}
/** Wheels on the runway: from the air track to the ground way, at the same place. */
export function touchDown(c, way, dir) {
  c.track = way.track; c.turnS = way.turnS; c.holdPose = way.holdPose; c.clearPose = way.clearPose; c.early = way.early;
  c.s = clamp(uOf(dir, c.x) - LINE_START, 0, way.turnS);
  c.rolling = true; c.sinceTouch = 0; c.acc = 0; c.circling = false;
}
