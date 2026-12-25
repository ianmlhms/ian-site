// The life of one plane: which phase it is in, what it wants, when it may go on.
import { STAND_BY_ID, fits, SIZES } from "../airport.js";
import { TYPES, isCargo } from "./types.js";
import { STEP, wrap, sample } from "./track.js";
import * as F from "./flight.js";

export const WANT_TIME = { stand: 38, service: 42, push: 42, takeoff: 45 };   // seconds until the ring is empty
const AUTO_AFTER = 18;               // then the airport does it by itself, slowly and with a grumpy captain
const SPAWN_GAP = 1500;
const STRIP_FREE_Y = 12;
const KEEP_GAP = 3900;               // metres to the plane in front on the approach

export function createPlane(row, id) {
  const pub = {
    id, flight: row.flight, airline: row.airline, type: row.type, size: row.size, from: row.from, to: row.to, phase: "approach",
    x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0, speed: 0, gear: 1, flaps: 0, engines: 0, lights: true,
    stand: null, want: null, patience: 1, canFly: false, risky: false, cleared: false, special: !!row.special, service: {}, etaS: 0, late: false,
  };
  return {
    pub, row, id, type: row.type, size: row.size, phase: "approach", x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0, v: 0, acc: 0, s: 0,
    track: null, mover: null, stand: null, exit: null, cleared: false, attempts: 0, toGo: 0, mood: 1, want: null, wantSince: 0, wantMax: 1,
    expired: false, climbing: false, circling: false, rolling: false, run: false, sinceTouch: 0, gear: 1, flaps: 0, engines: 0,
    prev: { x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0 }, blendX: 0, blendZ: 0, blendH: 0, job: null, readyAt: 0, event: null, queued: false, forced: false, flown: null, answered: 0,
  };
}

// ---- wants ----
export function setWant(S, c, want, max = WANT_TIME[want] ?? 30) {
  if (c.want === want) return;
  c.want = want; c.wantSince = S.t; c.wantMax = max * S.kit.patience; c.expired = false;
}
export const patienceOf = (S, c) => {
  if (!c.want) return 1;
  if (c.want === "land") return Math.max(0, Math.min(1, (c.toGo - F.DECIDE_AT) / Math.max(1, c.wantFrom - F.DECIDE_AT)));
  return Math.max(0, Math.min(1, 1 - ((c.event ? c.wantPause : S.t) - c.wantSince) / c.wantMax));
};

// ---- stands ----
const reserved = S => new Set(S.planes.filter(c => c.stand).map(c => c.stand));
export function standOptions(S, c) {
  const taken = reserved(S), kind = isCargo(c.type) ? "cargo" : "pax";
  return S.kit.stands.map(id => STAND_BY_ID[id])
    .filter(s => s.kind === kind && fits(c.size, s.size) && !taken.has(s.id))
    .map(s => ({ id: s.id, way: wayLength(S, c.exit ? [c.exit] : F.EXITS[S.dir], s.id, c.size), stand: s })).filter(o => o.way < Infinity)
    .sort((a, b) => (SIZES[a.stand.size].rank - SIZES[b.stand.size].rank) * 2000 + (a.way - (a.stand.bridge ? 300 : 0)) - (b.way - (b.stand.bridge ? 300 : 0)))
    .map(o => o.id);
}
const wayCache = new Map();
function wayLength(S, exits, standId, size) {
  let best = Infinity;
  for (let i = 0; i < exits.length; i++) {
    const exit = exits[i], key = `${S.dir}${exit}${standId}${size}`;
    if (!wayCache.has(key)) wayCache.set(key, F.arrivalWay(S.dir, exit, size, standId)?.track.length ?? Infinity);
    const len = wayCache.get(key);
    if (len < Infinity) best = Math.min(best, len + (exits.length > 1 ? i * 1500 : 0));
  }
  return best;
}
export function assignStand(S, c, standId) {
  c.stand = standId; c.want = null;
  if (c.mover && c.phase !== "landing") extendToStand(S, c);
}
const tmpPose = { x: 0, z: 0, h: 0 };
function extendToStand(S, c) {
  const way = F.arrivalWay(S.dir, c.exit, c.size, c.stand);
  if (c.track === way.track) return;
  // Project current position onto the new track near c.s and smoothly blend any tiny lateral corner-rounding difference.
  let bestS = c.s, bestD = Infinity;
  const lo = Math.max(0, Math.floor((c.s - 15) / STEP)), hi = Math.min(way.track.n - 2, Math.ceil((c.s + 15) / STEP));
  for (let i = lo; i <= hi; i++) {
    const ax = way.track.x[i], az = way.track.z[i], dx = way.track.x[i + 1] - ax, dz = way.track.z[i + 1] - az;
    const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = (ax + dx * t - c.x) ** 2 + (az + dz * t - c.z) ** 2;
    if (d < bestD) { bestD = d; bestS = (i + t) * STEP; }
  }
  c.s = Math.min(way.track.length, bestS);
  sample(way.track, c.s, tmpPose);
  if (bestD < 9) { c.blendX = c.x - tmpPose.x; c.blendZ = c.z - tmpPose.z; c.blendH = wrap(c.h - tmpPose.h); }
  c.track = way.track; c.clearPose = way.clearPose; c.turnS = way.turnS;
  c.mover.track = way.track; c.mover.s = c.s; c.mover.goal = way.track.n - 1;
}

// ---- arrival ----
export function spawnArrival(S, row, headStart = 0) {
  const c = createPlane(row, S.nextId++);
  c.side = S.rng.next() < 0.5 ? 1 : -1;
  c.td = S.state.guided ? F.GUIDED_TOUCHDOWN : F.TOUCHDOWN;
  c.guided = S.state.guided;
  c.track = F.approachTrack(S.dir, c.side, c.td);
  c.s = headStart; c.v = TYPES[c.type].app * 1.3; c.engines = 0.4;
  F.flyStep(c, 1 / 30);
  c.pitch = 0.03; c.wantFrom = c.toGo;
  return admit(S, c);
}
export const canSpawn = S => S.planes.every(c => !c.toGo || Math.abs(c.toGo - F.SPAWN_TO_GO) > SPAWN_GAP);
function admit(S, c) {
  Object.assign(c.prev, { x: c.x, y: c.y, z: c.z, h: c.h, pitch: c.pitch, roll: c.roll });
  S.planes.push(c); S.state.planes.push(c.pub);
  return c;
}
/** A plane that stood here over night. */
export function spawnParked(S, row) {
  const c = createPlane(row, S.nextId++), stand = STAND_BY_ID[row.stand];
  Object.assign(c, { x: stand.x, z: stand.z, h: stand.h, stand: stand.id, phase: "parked" });
  c.track = { n: 1, x: [stand.x], z: [stand.z], h: [stand.h], boxes: null };
  c.mover = { id: c.id, size: c.size, track: c.track, s: 0, v: 0, res: 0, goal: 0, leaves: false };
  S.traffic.add(c.mover);
  return admit(S, c);
}

const inAir = c => c.phase === "approach" || c.phase === "final";

/** About how long the plane on the runway still needs it. */
function busySeconds(S) {
  const o = S.planes.find(p => p.id === S.runway.busyBy);
  if (!o) return 0;
  const { rot, acc } = TYPES[o.type];
  if (o.phase === "landing") return o.toGo / o.v + 18;
  if (o.phase === "rollout") return (o.clearPose * STEP - o.s) / Math.max(15, o.v * 0.75);
  if (o.phase === "takeoff") return Math.max(0, rot - o.v) / acc - 2;
  return o.phase === "lineup" ? 9 - o.v / 5 + rot / acc - 2 : 0;
}

function airStep(S, c, dt) {
  // Keep distance to the plane in front.
  let gap = Infinity;
  for (const o of S.planes) if (o !== c && inAir(o) && o.toGo < c.toGo) gap = Math.min(gap, c.toGo - o.toGo);
  const early = S.runway.busyBy !== null && gap === Infinity && c.toGo < 4500 && (c.toGo - F.DECIDE_AT) / c.v < busySeconds(S) + 2;
  F.flyStep(c, dt, early ? 0.66 : gap < KEEP_GAP ? Math.max(0.66, 1 - (KEEP_GAP - gap) / 2200) : 1);
  c.gear = c.toGo < 3300 || c.y < 5 ? Math.min(1, c.gear + dt / 3) : Math.max(0, c.gear - dt / 3);
  c.flaps += ((c.toGo < 3800 ? 1 : 0.4) - c.flaps) * dt * 0.5;
  if (c.phase === "approach" && c.toGo < F.FINAL_AT && c.cleared) c.phase = "final";
  if (!c.cleared) {
    if (c.toGo < 5600 && c.want !== "land") { c.wantFrom = c.toGo; setWant(S, c, "land"); }
    if (c.attempts >= 2 && c.toGo < 1500) clearToLand(S, c);     // third try: the tower takes pity
  } else if (!c.stand && c.want !== "stand") setWant(S, c, "stand");
  if (c.toGo > F.DECIDE_AT) return;
  const reason = !c.cleared ? "notCleared" : !freeForLanding(S, c) ? "runwayBusy" : S.runway.blocked ? "runwayBlocked" : commit(S, c) ? null : "exitsFull";
  if (reason) goAround(S, c, reason);
}
export function clearToLand(S, c) {
  c.cleared = true; c.want = null;
  if (!c.stand) setWant(S, c, "stand");
}
export function goAround(S, c, reason) {
  c.attempts++; c.cleared = false; c.want = null; c.phase = "approach";
  F.startGoAround(c, S.dir);
  S.score.wentAround(c);
  S.emit("goAround", c, { reason });
}
/** Takes the runway and a free exit. */
function commit(S, c) {
  for (const exit of F.EXITS[S.dir]) {
    let way = c.stand ? F.arrivalWay(S.dir, exit, c.size, c.stand) : null;
    if (c.stand && !way) continue;
    way ??= F.arrivalWay(S.dir, exit, c.size, null);
    if (!way) continue;
    const mover = { id: c.id, size: c.size, track: way.track, s: 0, v: 0, res: 0, goal: c.stand ? way.track.n - 1 : way.holdPose, leaves: false };
    const from = Math.floor(((c.td ?? F.TOUCHDOWN) - 100) / STEP);
    mover.s = from * STEP; mover.res = from;
    S.traffic.add(mover);
    // Room to leave the runway is enough, the rest comes while rolling. The early exit meets planes going to entry C, so it needs its whole way.
    if (S.traffic.extend(mover, way.early ? way.holdPose : Math.min(way.clearPose + 3, way.holdPose), true)) {
      if (!way.early) S.traffic.extend(mover, way.holdPose);
      mover.s = 0;
      Object.assign(c, { mover, exit, way, phase: "landing" });
      S.runway.busyBy = c.id;
      return true;
    }
    S.traffic.remove(mover);
  }
  return false;
}

function landingStep(S, c, dt) {
  F.flyStep(c, dt);
  c.gear = 1; c.flaps = Math.min(1, c.flaps + dt * 0.3);
  if (c.toGo > 0) return;
  wheelsDown(S, c);
}
/** Result of a landing flown by hand (DESIGN 4.6). True = it is on the runway now. */
export function flown(S, c, result) {
  if (!result.landed) { goAround(S, c, "flown"); return false; }
  S.runway.busyBy = null;
  if (!commit(S, c)) { goAround(S, c, "exitsFull"); return false; }
  const u = Math.max(150, Math.min(900, Number(result.dist) || F.TOUCHDOWN)), stars = Math.max(0, Math.min(3, Math.round(Number(result.stars) || 0)));
  Object.assign(c, { x: F.xOf(S.dir, u), y: 0, z: 0, h: S.dir === "24" ? Math.PI : 0, roll: 0, pitch: 0.06, v: TYPES[c.type].app * 0.92, toGo: 0, gear: 1, flaps: 1 });
  Object.assign(c.prev, { x: c.x, y: 0, z: 0, h: c.h, pitch: c.pitch, roll: 0 });
  S.score.flown(c, stars);
  c.pub.flown = stars;
  wheelsDown(S, c);
  return true;
}
function wheelsDown(S, c) {
  F.touchDown(c, c.way, S.dir);
  if (c.stand) extendToStand(S, c);
  c.phase = "rollout";
  S.score.landed(c);
  S.emit("landed", c);
}
function rolloutStep(S, c, dt) {
  taxi(S, c, dt);
  if (c.s / STEP < c.clearPose) return;
  if (S.runway.busyBy === c.id) S.runway.busyBy = null;
  c.phase = "taxiIn";
}
function taxi(S, c, dt) {
  c.mover.s = c.s; c.mover.v = c.v;
  S.traffic.drive(c.mover, S.step);
  F.rollStep(c, dt);
}
function taxiInStep(S, c, dt) {
  taxi(S, c, dt);
  if (!c.stand) { if (c.want !== "stand") setWant(S, c, "stand"); return; }
  if (c.s < c.track.length - 0.3 || c.v > 0.05) return;
  c.phase = "parked"; c.v = 0; c.parkedAt = S.t;
  S.emit("parked", c, { stand: c.stand });
  if (c.row.depAt === null) { c.done = true; c.row.status = "night"; S.score.nightStop(c); } else setWant(S, c, "service");
}

// ---- departure ----
/** The push was allowed; it begins as soon as the tug is hooked on. */
export function requestPush(S, c) { c.want = null; c.pushAsked = true; }
function readyStep(S, c) { if (c.pushAsked && S.service.tugReady(c)) startPush(S, c); }
function startPush(S, c) {
  const entries = F.ENTRIES[S.dir].map(entry => ({ entry, way: F.departureWay(S.dir, c.stand, c.size, entry) })).filter(o => o.way)
    .map(o => ({ ...o, cost: o.way.track.length - (o.way.track.n - o.way.holdPose) * STEP + 420 * S.planes.filter(p => p !== c && p.entry === o.entry.id && !p.climbing).length }))
    .sort((a, b) => a.cost - b.cost);
  const { entry, way } = entries[0];
  Object.assign(c, { track: way.track, s: 0, v: 0, acc: 0, pushEnd: way.pushEnd, holdPose: way.holdPose, entry: entry.id, want: null, sinceTouch: 9 });
  c.mover.track = way.track; c.mover.s = 0; c.mover.v = 0; c.mover.res = 0; c.mover.goal = way.holdPose; c.mover.leaves = true;
  c.phase = way.pushEnd ? "pushback" : "taxiOut";
  c.leftAt = S.t;
  S.score.pushed(c);
}
function pushbackStep(S, c, dt) {
  const end = c.pushEnd * STEP;
  if (c.s >= end - 0.01) {
    c.s = end; c.v = 0; c.acc = 0; c.mover.s = end; c.mover.v = 0;
    c.wait = (c.wait ?? 3.2) - dt;                           // tug goes off, engines spool up
    if (c.wait <= 0) c.phase = "taxiOut";
    return;
  }
  taxi(S, c, dt);
  c.s = Math.min(c.s, end);
}
function taxiOutStep(S, c, dt) {
  taxi(S, c, dt);
  const atHold = c.s > c.holdPose * STEP - 25;
  if (atHold && !c.queued && c.want !== "takeoff" && !c.event) setWant(S, c, "takeoff");
}
/** Seconds until the next plane in the air has to decide. */
export function nextDecision(S) {
  let best = Infinity;
  for (const c of S.planes) if (inAir(c)) best = Math.min(best, (c.toGo - F.DECIDE_AT) / Math.max(60, c.v));
  return best;
}
export const RUN_TIME = { S: 16, M: 18, L: 21, XL: 23 };
export const gapIsSafe = (S, c) => nextDecision(S) > RUN_TIME[c.size];
/** Free, or the landed plane is on its way out and will be gone before anybody reaches the runway from the hold. */
const freeForTakeoff = S => {
  if (S.runway.busyBy === null) return true;
  const o = S.planes.find(p => p.id === S.runway.busyBy);
  return !!o && o.phase === "rollout" && !o.rolling && (o.clearPose * STEP - o.s) / Math.max(5, o.v) < 3.5;
};
/** Free, or the plane in front lifts off or clears the exit before this one touches down. */
const freeForLanding = (S, c) => {
  if (S.runway.busyBy === null) return true;
  const o = S.planes.find(p => p.id === S.runway.busyBy);
  if (!o) return true;
  const { rot, acc } = TYPES[o.type];
  if (o.phase === "climb") return true;
  if (o.phase === "takeoff") return Math.max(0, rot - o.v) / acc + 1.6 < c.toGo / c.v - 1;
  if (o.phase === "rollout" && !o.rolling && o.mover.res >= o.clearPose) {
    return (o.clearPose * STEP - o.s) / Math.max(10, o.v) + 1.6 < c.toGo / c.v;
  }
  return false;
};
export const canGo = (S, c) => freeForTakeoff(S) && !S.runway.blocked && c.mover.res >= c.holdPose && c.s > c.holdPose * STEP - 25;

export function lineUp(S, c) {
  c.want = null; c.queued = false; c.phase = "lineup"; c.run = false;
  S.runway.busyBy = c.id;
  c.mover.res = c.mover.goal = c.holdPose;                   // the rest of the way is runway, which is ours now
}
function lineupStep(S, c, dt) {
  const off = F.runStep(c, dt);
  c.mover.s = c.s; c.mover.res = Math.min(c.track.n - 1, Math.floor(c.s / STEP) + 1); c.mover.goal = c.mover.res;
  if (c.run && c.phase === "lineup") { c.phase = "takeoff"; S.traffic.remove(c.mover); }   // alone on the runway from here
  if (!off) return;
  c.mover = null;
  F.startClimb(c, S.dir, c.row.turn ??= S.rng.pick([-1, 1]) * S.rng.range(0.3, 1.5));
  c.phase = "climb";
  S.score.departed(c);
  S.emit("departed", c);
}
function climbStep(S, c, dt) {
  F.flyStep(c, dt);
  if (S.runway.busyBy === c.id && c.y > STRIP_FREE_Y) S.runway.busyBy = null;
  if (c.y > 25) c.gear = Math.max(0, c.gear - dt / 3.5);
  if (c.y > 120) c.flaps = Math.max(0, c.flaps - dt / 6);
  if (c.s > 6300) { c.phase = "gone"; c.gone = true; }
}

const STEPS = { ready: readyStep, approach: airStep, final: airStep, landing: landingStep, rollout: rolloutStep, taxiIn: taxiInStep, pushback: pushbackStep,
  taxiOut: taxiOutStep, lineup: lineupStep, takeoff: lineupStep, climb: climbStep };
const POWER = { approach: 0.4, final: 0.42, landing: 0.35, rollout: 0.3, taxiIn: 0.3, parked: 0, ready: 0, pushback: 0.22, taxiOut: 0.3, lineup: 0.45, takeoff: 1, climb: 0.85 };

export function stepPlane(S, c, dt) {
  const p = c.prev;
  p.x = c.x; p.y = c.y; p.z = c.z; p.h = c.h; p.pitch = c.pitch; p.roll = c.roll;
  STEPS[c.phase]?.(S, c, dt);
  let power = POWER[c.phase] ?? 0;
  if (c.phase === "rollout" && c.v > 45 && c.sinceTouch > 0.8) power = 0.75;           // reverse thrust
  if (c.circling && c.s < 2500) power = 0.9;
  if (c.phase === "taxiIn" && !c.stand && c.v < 0.1) power = 0.2;
  c.engines += Math.max(-dt / 3, Math.min(dt / 1.6, power - c.engines));
  if (c.phase === "taxiOut" || c.phase === "lineup") c.flaps = Math.min(0.4, c.flaps + dt / 6);
  if (c.phase === "taxiIn") c.flaps = Math.max(0, c.flaps - dt / 6);
  if (c.want === "takeoff" && !c.event && !(canGo(S, c) && gapIsSafe(S, c))) c.wantSince += dt * 0.75; // waiting safely for a landing should not punish the player
  if (c.want && !c.event && c.want !== "land" && patienceOf(S, c) <= 0) {
    if (!c.expired) { c.expired = true; S.score.expired(c); }
    S.score.waited(c, dt);
    if (S.t - c.wantSince > c.wantMax + AUTO_AFTER) S.staff.autoAnswer(c);
  }
}

/** Copies the inner plane to the object the renderer reads; `f` blends the last two fixed steps. */
export function publish(S, c, f) {
  const o = c.pub, p = c.prev;
  o.phase = c.phase;
  o.x = p.x + (c.x - p.x) * f; o.y = p.y + (c.y - p.y) * f; o.z = p.z + (c.z - p.z) * f;
  o.h = wrap(p.h + wrap(c.h - p.h) * f); o.pitch = p.pitch + (c.pitch - p.pitch) * f; o.roll = p.roll + (c.roll - p.roll) * f;
  o.speed = c.v; o.gear = c.gear; o.flaps = c.flaps; o.engines = c.engines; o.lights = c.phase !== "parked" || c.v > 0;
  o.stand = c.stand; o.want = c.event ? (c.event.solving ? null : "fix") : c.want; o.patience = c.event ? c.event.left / c.event.total : patienceOf(S, c); o.cleared = c.cleared || c.queued;
  o.canFly = inAir(c) && c.toGo > 1400 && c.toGo < 5600 && S.runway.busyBy === null && !S.runway.blocked
    && !S.planes.some(q => q !== c && inAir(q) && q.toGo < c.toGo);
  o.risky = o.want === "takeoff" && !(canGo(S, c) && gapIsSafe(S, c));
  o.etaS = inAir(c) || c.phase === "landing" ? Math.max(0, c.toGo / Math.max(60, c.v)) : c.row.depAt !== null && c.parkedAt !== undefined ? c.row.depAt - S.t : 0;
  o.late = c.row.depAt !== null && !c.climbing && c.leftAt === undefined && S.t > c.row.depAt + 9;
}
