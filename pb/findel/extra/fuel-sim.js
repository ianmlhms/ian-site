/* Job "fuel" (pure sim): drive the tanker to the mark at the wing, then hold the button until the needle is in the green. Zero DOM, zero THREE. */
import { STAND_BY_ID } from '../airport.js';
import { inWing } from '../models/clearance.js';
import { dockPose } from '../models/dock.js';
import { TYPES } from '../models/types.js';
import { clamp, seeded, wrapAngle, EMPTY_EVENTS } from './shared.js';

export const FUEL_PLANES = Object.freeze([
  Object.freeze({ id: 'prop', order: 1, titleKey: 'pushback.plane.prop', type: 'prop', airline: 'gutland', standId: 'V10' }),
  Object.freeze({ id: 'narrow', order: 2, titleKey: 'pushback.plane.narrow', type: 'narrow', airline: 'minett', standId: 'A8' }),
  Object.freeze({ id: 'wide', order: 3, titleKey: 'pushback.plane.wide', type: 'wide', airline: 'musel', standId: 'G05' }),
  Object.freeze({ id: 'jumbo', order: 4, titleKey: 'pushback.plane.jumbo', type: 'jumbo', airline: 'grouss', standId: 'Z4' }),
]);
export const FUEL_REWARD = Object.freeze({ points: [0, 80, 145, 210], money: [0, 200, 380, 580] });
export const GREEN = Object.freeze([0.78, 0.92]);
const FILL = 0.09;            // of the tank per second
const PARK_M = 2.5, SPEED = 4.5, TIME_LIMIT = 60, INNER = 1 / 60;
const HALF_L = 4.8, HALF_W = 1.3;   // the tanker, as in models/clearance.js
const CORNERS = [-1, -0.5, 0, 0.5, 1].flatMap((a) => [[a * HALF_L, HALF_W], [a * HALF_L, -HALF_W]]);

export function resolveFuelPreset(preset) {
  if (typeof preset === 'number') return FUEL_PLANES[clamp(Math.floor(preset), 0, FUEL_PLANES.length - 1)];
  if (typeof preset === 'string') return FUEL_PLANES.find((p) => p.id === preset) || FUEL_PLANES[0];
  if (preset && typeof preset === 'object' && preset.standId) return { ...FUEL_PLANES[0], ...preset };
  return FUEL_PLANES[0];
}

export function createFuelSim({ preset = 0, seed = 1, variety = null } = {}) {
  const cfg = resolveFuelPreset(preset);
  const stand = STAND_BY_ID[cfg.standId] || STAND_BY_ID.V10;
  const spec = TYPES[cfg.type] || TYPES.narrow;
  const rnd = seeded((seed | 0) * 41 + 7);
  const c = Math.cos(stand.h), n = Math.sin(stand.h);
  const world = (lx, lz) => ({ x: stand.x + lx * c - lz * n, z: stand.z + lx * n + lz * c });
  const dock = dockPose(TYPES[cfg.type] ? cfg.type : 'narrow', 'fuel');
  const side = dock.z < 0 ? -1 : 1, markH = wrapAngle(stand.h + dock.h);
  // under the wing is where the hose goes; the player parks next to it and the truck eases in by itself while it connects
  let out = 0;
  while (out < 8 && blocked(world(dock.x, dock.z + side * out).x, world(dock.x, dock.z + side * out).z, markH)) out += 0.5;
  const service = { ...world(dock.x, dock.z + side * 1.5), h: markH };   // 1.5 m short of the sim's dock: there the wings cut into the tank
  const mark = { ...world(dock.x, dock.z + side * (out ? out + 0.5 : 0)), h: markH, lift: dock.lift };
  const start = world(dock.x + 3, dock.z + side * 28);   // beside the wing: mid-picture, clear of the hint and the thumb
  const truck = { ...start, h: Math.atan2(mark.z - start.z, mark.x - start.x), v: 0 };
  const events = [];
  const emit = (type, data) => events.push(Object.assign({ type }, data));

  const ss = {
    preset: cfg, stand, spec, mark, service, truck,
    plane: { x: stand.x, z: stand.z, h: stand.h },
    phase: 'drive',           // drive -> fuel -> done
    t: 0, level: 0.2 + rnd() * 0.12, dist: Math.hypot(mark.x - start.x, mark.z - start.z),
    bumps: 0, bumpT: 0, held: false, poured: false, done: false, retryReason: null,
  };

  /** true where the truck would stand inside the plane */
  function blocked(x, z, h) {
    const ch = Math.cos(h), sh = Math.sin(h);
    return CORNERS.some(([a, b]) => {
      const dx = x + a * ch - b * sh - stand.x, dz = z + a * sh + b * ch - stand.z, lx = dx * c + dz * n, lz = dz * c - dx * n;
      const body = Math.abs(lz) < spec.body.w / 2 + 0.2 && lx < spec.gearX + 0.2 && lx > spec.gearX - spec.length;
      return body || inWing(spec, lx, Math.abs(lz), 0.2, 0.2);
    });
  }

  function finish(retryReason = null) {
    if (ss.done) return;
    ss.done = true; ss.phase = 'done'; ss.retryReason = retryReason; truck.v = 0;
    emit('done', { retry: Boolean(retryReason) });
  }

  function drive(dt, aim) {
    const dist = Math.hypot(mark.x - truck.x, mark.z - truck.z);
    let want = 0;
    if (aim) {
      // drive where the player points; a point behind means reversing
      let off = wrapAngle(Math.atan2(aim.z, aim.x) - truck.h);
      const back = Math.abs(off) > 2.3;
      if (back) off = wrapAngle(off - Math.PI);
      const rate = 2 * clamp(Math.abs(truck.v) / 2, 0.5, 1);
      truck.h = wrapAngle(truck.h + clamp(off, -rate * dt, rate * dt));
      want = clamp(dist * 0.6, 1.6, SPEED) * Math.max(0.35, Math.cos(off)) * (back ? -0.5 : 1);
    }
    truck.v += clamp(want - truck.v, -(variety === 'wet' ? 3 : 6) * dt, (variety === 'wet' ? 2.5 : 4) * dt);
    const x = truck.x + Math.cos(truck.h) * truck.v * dt, z = truck.z + Math.sin(truck.h) * truck.v * dt;
    if (truck.v && blocked(x, z, truck.h)) {
      truck.v = 0;
      if (ss.bumpT <= 0) { ss.bumps++; ss.bumpT = 1.6; emit('bump', {}); }
    } else { truck.x = x; truck.z = z; }
    ss.dist = Math.hypot(mark.x - truck.x, mark.z - truck.z);
    if (ss.dist <= PARK_M) { ss.phase = 'fuel'; truck.v = 0; emit('parked', {}); }
  }

  function inner(dt, input) {
    ss.t += dt;
    ss.bumpT = Math.max(0, ss.bumpT - dt);
    if (ss.phase === 'drive') drive(dt, input?.aim || null);
    else {
      // the last metre by itself, so parking is never fiddly
      const k = Math.min(1, dt * 5);
      truck.x += (service.x - truck.x) * k; truck.z += (service.z - truck.z) * k; truck.h = wrapAngle(truck.h + wrapAngle(service.h - truck.h) * k);
      const held = Boolean(input?.fuel);
      if (held) { ss.level = Math.min(1, ss.level + FILL * dt); ss.poured = true; }
      else if (ss.held && ss.level >= GREEN[0]) return finish();
      ss.held = held;
      if (ss.level >= 1) return finish();
    }
    if (ss.t >= (cfg.limit ?? TIME_LIMIT)) finish('timeout');
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt), steps = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < steps && !ss.done; i++) inner(clamped / steps, input);
  }

  function result() {
    const over = ss.level > GREEN[1], spilled = ss.level >= 1;
    const stars = ss.retryReason || !ss.done ? 0 : spilled ? 1 : Math.max(1, 3 - (ss.bumps > 0) - over);
    return { stars, points: FUEL_REWARD.points[stars], facts: { preset: cfg.id, stand: stand.id, retry: Boolean(ss.retryReason), bumps: ss.bumps, level: Math.round(ss.level * 100), over, duration: Math.round(ss.t * 10) / 10 } };
  }

  return Object.assign(ss, { step, blocked, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Test bot: straight to the mark, then fill into the middle of the green. */
export function fuelBot(ss) {
  if (ss.phase === 'fuel') return { fuel: ss.level < 0.85 };
  const dx = ss.mark.x - ss.truck.x, dz = ss.mark.z - ss.truck.z, d = Math.hypot(dx, dz) || 1;
  return { aim: { x: dx / d, z: dz / d } };
}
