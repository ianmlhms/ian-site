/* Activity 2 (pure sim): PUSHBACK.
 * Articulated tug + towbar + nose-wheel bicycle kinematics on real Findel stands (airport.js).
 * Four planes of different length, real-time predicted trajectory curve, forgiving boundaries. Zero DOM, zero THREE. */
import { STAND_BY_ID, NODES } from '../airport.js';
import { TYPES as MODEL_TYPES } from '../models/types.js';
import { clamp, lerp, seeded, wrapAngle, DEG, EMPTY_EVENTS } from './shared.js';

const INNER = 1 / 60;
const TUG_HITCH = 6.5;       // matches models/vehicles.js tug towbar tip at local +6.5 m
const MAX_BETA = 56 * DEG;   // nose-wheel / towbar max angle (forgiving anti-jackknife)
const MAX_PUSH_SPEED = 4.6;  // m/s (~16 km/h brisk arcade pushback so activity lasts 40..90 s)
const MAX_PULL_SPEED = 2.6;  // m/s gentle forward nudge
const PRED_STEPS = 28;
const PRED_DT = 0.45;
const TIME_LIMIT = 120;

export const PUSHBACK_PLANES = Object.freeze([
  Object.freeze({ id: 'prop', order: 1, titleKey: 'pushback.plane.prop', type: 'prop', airline: 'gutland', standId: 'V10' }),
  Object.freeze({ id: 'narrow', order: 2, titleKey: 'pushback.plane.narrow', type: 'narrow', airline: 'minett', standId: 'A8' }),
  Object.freeze({ id: 'wide', order: 3, titleKey: 'pushback.plane.wide', type: 'wide', airline: 'musel', standId: 'G05' }),
  Object.freeze({ id: 'jumbo', order: 4, titleKey: 'pushback.plane.jumbo', type: 'jumbo', airline: 'grouss', standId: 'Z4' }),
]);

export const PUSHBACK_REWARD = Object.freeze({ points: [0, 80, 145, 210], money: [0, 220, 400, 620] });

export function resolvePushbackPreset(preset) {
  if (typeof preset === 'number') return PUSHBACK_PLANES[clamp(Math.floor(preset), 0, PUSHBACK_PLANES.length - 1)];
  if (typeof preset === 'string') return PUSHBACK_PLANES.find((p) => p.id === preset) || PUSHBACK_PLANES[0];
  if (preset && typeof preset === 'object' && preset.standId) return { ...PUSHBACK_PLANES[0], ...preset };
  return PUSHBACK_PLANES[0];
}

export function createPushbackSim({ preset = 0, seed = 1, variety = null } = {}) {
  const cfg = resolvePushbackPreset(preset);
  const stand = STAND_BY_ID[cfg.standId] || STAND_BY_ID.V10;
  const spec = MODEL_TYPES[cfg.type] || MODEL_TYPES.narrow;
  const rnd = seeded((seed | 0) * 29 + cfg.order * 19 + 3);

  const entry = NODES[stand.entry];
  const push = NODES[stand.push];
  const wheelbase = Math.max(8, spec.gearX - spec.gear.nose.X);
  const tailLen = Math.max(10, spec.length - spec.gearX);

  // Target heading: nose points from `push` back toward `entry` (ready to taxi out along the lane)
  const targetH = Math.atan2(entry.z - push.z, entry.x - push.x);

  // Slight deterministic start offset so each seed feels fresh without breaking geometry
  const startH = stand.h + (rnd() - 0.5) * 0.03;
  const plane = {
    x: stand.x,
    z: stand.z,
    h: startH,
    v: 0,           // positive = pushing plane backwards, negative = nudging forward
    wheelbase,
    tailLen,
    length: spec.length,
    span: spec.span,
  };

  // Tug & towbar state
  const tug = {
    x: 0,
    z: 0,
    h: 0,
    beta: 0,        // towbar angle relative to plane heading (rad)
    steerVisual: 0,
    wheelDist: 0,
  };

  // Reference guide curve: quadratic Bezier from stand -> entry -> push (for target corridor & boundary guard)
  const guide = new Float32Array(25 * 2);
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, iu = 1 - u;
    guide[i * 2] = iu * iu * stand.x + 2 * iu * u * entry.x + u * u * push.x;
    guide[i * 2 + 1] = iu * iu * stand.z + 2 * iu * u * entry.z + u * u * push.z;
  }

  // Reusable predicted trajectory buffer (zero per-frame allocations)
  const prediction = new Float32Array((PRED_STEPS + 1) * 2);
  const events = [];
  const emit = (type, data) => events.push(Object.assign({ type }, data));

  function syncTug() {
    const nx = plane.x + Math.cos(plane.h) * wheelbase;
    const nz = plane.z + Math.sin(plane.h) * wheelbase;
    const barWorld = plane.h + tug.beta;
    tug.x = nx + Math.cos(barWorld) * TUG_HITCH;
    tug.z = nz + Math.sin(barWorld) * TUG_HITCH;
    tug.h = wrapAngle(barWorld + Math.PI);
  }

  function updatePrediction() {
    let px = plane.x, pz = plane.z, ph = plane.h;
    const vPred = plane.v < -0.2 ? -2.2 : Math.max(3.2, Math.abs(plane.v));
    const turnK = Math.tan(clamp(tug.beta, -MAX_BETA, MAX_BETA));
    prediction[0] = px;
    prediction[1] = pz;
    for (let i = 1; i <= PRED_STEPS; i++) {
      const ds = -vPred * PRED_DT;
      px += Math.cos(ph) * ds;
      pz += Math.sin(ph) * ds;
      ph = wrapAngle(ph + (-vPred / wheelbase) * turnK * PRED_DT);
      prediction[i * 2] = px;
      prediction[i * 2 + 1] = pz;
    }
  }

  // Distance to the stand-to-push corridor (soft boundary prevents wandering into terminals)
  function corridorDist(x, z) {
    let best = Infinity;
    for (let i = 0; i <= 24; i++) {
      const d = Math.hypot(x - guide[i * 2], z - guide[i * 2 + 1]);
      if (d < best) best = d;
    }
    return best;
  }

  // Hand job inside a day: the plane stays near the yellow line, the player's direction is followed, arriving lets go by itself
  const job = cfg.id === 'job';
  const cum = [0];
  for (let i = 1; i <= 24; i++) cum.push(cum[i - 1] + Math.hypot(guide[i * 2] - guide[i * 2 - 2], guide[i * 2 + 1] - guide[i * 2 - 1]));
  const total = cum[24];
  const jobSpeed = clamp(total / 19, 2.5, 7) * (variety === 'wet' ? 0.92 : 1);

  /** Point and direction of the line, `s` metres along it; past the end it runs straight on. */
  function guideAt(s) {
    let i = 1;
    while (i < 24 && cum[i] < s) i++;
    const ax = guide[i * 2 - 2], az = guide[i * 2 - 1], len = cum[i] - cum[i - 1] || 1;
    const tx = (guide[i * 2] - ax) / len, tz = (guide[i * 2 + 1] - az) / len, k = Math.max(0, s - cum[i - 1]);
    return { x: ax + tx * k, z: az + tz * k, tx, tz };
  }
  function project(x, z) {
    let best = { d: Infinity, s: 0, x: 0, z: 0 };
    for (let i = 1; i <= 24; i++) {
      const ax = guide[i * 2 - 2], az = guide[i * 2 - 1], dx = guide[i * 2] - ax, dz = guide[i * 2 + 1] - az;
      const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, i === 24 ? 1.5 : 1);
      const px = ax + dx * k, pz = az + dz * k, d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { d, s: cum[i - 1] + (cum[i] - cum[i - 1]) * k, x: px, z: pz };
    }
    return best;
  }
  const arrowAt = (s) => { const g = guideAt(s + 12); return Math.atan2(g.tz, g.tx); };
  let at = project(plane.x, plane.z), good = 0, bad = 0, drove = 0;

  syncTug();
  updatePrediction();

  const ss = {
    preset: cfg,
    job,
    arrowH: arrowAt(0),
    follow: 0,
    share: 0,
    remaining: total,
    stand,
    entry,
    target: { x: push.x, z: push.z, h: targetH },
    plane,
    tug,
    guide,
    prediction,
    predCount: PRED_STEPS + 1,
    t: 0,
    distToTarget: Math.hypot(plane.x - push.x, plane.z - push.z),
    headErr: Math.abs(wrapAngle(plane.h - targetH)),
    holdTimer: 0,
    bumps: 0,
    bumpCooldown: 0,
    inZone: false,
    hint: 'pushback.hint.start',
    done: false,
    retryReason: null,
  };

  function finish(retryReason = null) {
    if (ss.done) return;
    ss.done = true;
    ss.retryReason = retryReason;
    plane.v = 0;
    ss.hint = retryReason ? 'pushback.hint.timeout' : '';
    emit('done', { retry: Boolean(retryReason) });
  }

  function inner(dt, input) {
    ss.t += dt;
    if (ss.bumpCooldown > 0) ss.bumpCooldown = Math.max(0, ss.bumpCooldown - dt);

    let steerIn = clamp(Number(input?.x) || 0, -1, 1);
    const pushIn = clamp(Number(input?.y) || 0, -1, 1);
    if (job) {
      // input.aim: the direction on the ground the player wants the tail to go, or null
      const backH = plane.h + Math.PI, ahead = guideAt(at.s + 12);
      const auto = wrapAngle(Math.atan2(ahead.z - plane.z, ahead.x - plane.x) - backH);
      let want = auto;
      if (input?.aim) {
        const aimH = Math.atan2(input.aim.z, input.aim.x);
        const mine = clamp(wrapAngle(aimH - backH), -Math.PI / 2, Math.PI / 2);
        want = lerp(lerp(mine, auto, 0.35), auto, clamp((at.d - 3) / 5, 0, 1));   // gentle near the line, strong from 8 m
        if (plane.v > 0.3) {
          const off = Math.abs(wrapAngle(aimH - ss.arrowH));
          if (off < 50 * DEG) good += dt; else if (off > 70 * DEG) bad += dt;
        }
      }
      if (plane.v > 0.3) drove += dt;
      steerIn = clamp(-want * 1.5, -1, 1);   // soft: a small push turns the plane a little
    }

    // Steering: steerIn > 0 steers the plane's tail to the right (looking in push direction)
    const targetBeta = steerIn * MAX_BETA;
    const steerRate = job ? 1.1 : 1.65; // rad/s responsive yet weighted
    tug.beta = clamp(tug.beta + clamp(targetBeta - tug.beta, -steerRate * dt, steerRate * dt), -MAX_BETA, MAX_BETA);
    tug.steerVisual = tug.beta;

    // Speed control: pushIn > 0 pushes plane backwards out of stand; pushIn < 0 nudges forward
    const wantV = job ? (pushIn > 0 ? pushIn * jobSpeed * clamp((total - at.s) / 9, 0.3, 1) : pushIn * MAX_PULL_SPEED)
      : (pushIn >= 0 ? pushIn * MAX_PUSH_SPEED : pushIn * MAX_PULL_SPEED) * (cfg.boost ?? 1);
    const accel = Math.abs(wantV) > Math.abs(plane.v) ? 3.2 : 5.4;
    plane.v += clamp(wantV - plane.v, -accel * dt, accel * dt);

    const prevX = plane.x, prevZ = plane.z, prevH = plane.h;
    const ds = -plane.v * dt;
    plane.x += Math.cos(plane.h) * ds;
    plane.z += Math.sin(plane.h) * ds;
    const dph = (-plane.v / wheelbase) * Math.tan(tug.beta) * dt;
    plane.h = wrapAngle(plane.h + dph);
    tug.wheelDist += plane.v * dt;

    if (job) {
      if (variety === 'wind' && plane.v > 0.3) { plane.x += 0.5 * dt * Math.sin(stand.h); plane.z -= 0.5 * dt * Math.cos(stand.h); }
      at = project(plane.x, plane.z);
      if (at.d > 9) { plane.x = at.x + (plane.x - at.x) * 9 / at.d; plane.z = at.z + (plane.z - at.z) * 9 / at.d; at.d = 9; }
      ss.arrowH = arrowAt(at.s);
      ss.remaining = total - at.s;
      ss.follow = drove > 0 ? (good - bad) / drove : 0;
      ss.share = drove > 0 ? good / drove : 0;
      syncTug();
      ss.distToTarget = Math.hypot(plane.x - push.x, plane.z - push.z);
      ss.headErr = Math.abs(wrapAngle(plane.h - targetH));
      if (total - at.s < 0.8) return finish(null);
      if (ss.t >= (cfg.limit ?? TIME_LIMIT)) return finish('timeout');
      return;
    }

    // Gentle apron boundary: keep plane within corridor and behind stand front wall (never a crash)
    const fwdFromStand = (plane.x - stand.x) * Math.cos(stand.h) + (plane.z - stand.z) * Math.sin(stand.h);
    const maxCorridor = Math.max(36, spec.span * 0.65 + 18);
    if (fwdFromStand > 6 || corridorDist(plane.x, plane.z) > maxCorridor) {
      plane.x = prevX;
      plane.z = prevZ;
      plane.h = prevH;
      plane.v = 0;
      if (ss.bumpCooldown <= 0) {
        ss.bumps++;
        ss.bumpCooldown = 1.6;
        emit('bump', {});
      }
    }

    syncTug();

    ss.distToTarget = Math.hypot(plane.x - push.x, plane.z - push.z);
    ss.headErr = Math.abs(wrapAngle(plane.h - targetH));
    ss.inZone = ss.distToTarget <= 5.5 && ss.headErr <= 22 * DEG;

    if (ss.inZone && Math.abs(plane.v) < 1.1) {
      ss.holdTimer += dt;
      if (ss.holdTimer >= 0.55) return finish(null);
    } else {
      ss.holdTimer = 0;
    }

    if (ss.t >= (cfg.limit ?? TIME_LIMIT)) return finish('timeout');

    // Single short kid-friendly hint
    if (ss.bumpCooldown > 0.6) ss.hint = 'pushback.hint.bump';
    else if (ss.inZone) ss.hint = 'pushback.hint.stop';
    else if (ss.distToTarget < 18) ss.hint = 'pushback.hint.align';
    else if (ss.t > 4) ss.hint = 'pushback.hint.turn';
    else ss.hint = 'pushback.hint.start';
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt);
    const n = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < n && !ss.done; i++) inner(clamped / n, input);
    updatePrediction();
  }

  function result() {
    const deg = Math.round((ss.headErr / DEG) * 10) / 10;
    const dist = Math.round(ss.distToTarget * 10) / 10;
    if (ss.retryReason) {
      return {
        stars: 0, points: 0,
        facts: { preset: cfg.id, stand: stand.id, retry: true, dist, angleDeg: deg, bumps: ss.bumps, duration: Math.round(ss.t * 10) / 10 },
      };
    }
    if (job) {
      const n = ss.share < 0.12 || ss.follow < 0 ? 0 : ss.follow >= 0.6 ? 3 : ss.follow >= 0.25 ? 2 : 1;   // helped all the way = not done by hand
      return { stars: n, points: PUSHBACK_REWARD.points[n], facts: { preset: cfg.id, stand: stand.id, retry: false, dist, angleDeg: deg, bumps: 0, follow: ss.follow, duration: Math.round(ss.t * 10) / 10 } };
    }
    let stars = 0;
    if (ss.distToTarget <= 5.5 && ss.headErr <= 22 * DEG) stars = 1;
    if (ss.distToTarget <= 3.0 && ss.headErr <= 12 * DEG && ss.bumps <= 1) stars = 2;
    if (ss.distToTarget <= 1.8 && ss.headErr <= 7 * DEG && ss.bumps === 0) stars = 3;
    return {
      stars,
      points: PUSHBACK_REWARD.points[stars],
      facts: {
        preset: cfg.id, stand: stand.id, retry: false,
        dist, angleDeg: deg, bumps: ss.bumps,
        duration: Math.round(ss.t * 10) / 10,
        distOk: ss.distToTarget <= 3.0,
        angleOk: ss.headErr <= 12 * DEG,
      },
    };
  }

  return Object.assign(ss, { step, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Deterministic pushback driver bot for Node tests: follows the Bezier guide smoothly onto the push point. */
export function pushbackBot(ss) {
  if (ss.inZone && ss.distToTarget < 1.3 && ss.headErr < 5 * DEG) return { x: 0, y: 0 };
  const { plane, target, guide } = ss;

  // Find closest guide point and look ahead ~18 m along the curve
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i <= 24; i++) {
    const d = Math.hypot(plane.x - guide[i * 2], plane.z - guide[i * 2 + 1]);
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const lookI = Math.min(24, bestI + 4);
  const lx = lookI === 24 ? target.x : guide[lookI * 2];
  const lz = lookI === 24 ? target.z : guide[lookI * 2 + 1];

  // Desired backward direction = from plane toward look-ahead point
  const toLook = Math.atan2(lz - plane.z, lx - plane.x);
  const backH = wrapAngle(plane.h + Math.PI);
  const pathErr = wrapAngle(toLook - backH);
  const finalErr = wrapAngle(target.h - plane.h);

  // Blend pure-pursuit tracking with final heading alignment near the target
  const blend = clamp(1 - ss.distToTarget / 14, 0, 0.72);
  const wantYaw = lerp(pathErr, finalErr, blend);

  // When pushing backwards (v > 0), dph = (-v/L)*tan(beta), so negative beta turns plane heading positive
  const steer = clamp(-wantYaw * 2.2, -1, 1);
  const speedScale = ss.distToTarget < 8 ? clamp(ss.distToTarget / 8, 0.2, 0.75) : 0.9;
  // Stop cleanly once inside tight 3-star zone
  if (ss.distToTarget <= 1.2 && ss.headErr <= 5.5 * DEG) return { x: 0, y: 0 };
  return { x: steer, y: speedScale };
}
