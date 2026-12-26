/* Activity 1 (pure sim): TAKE OFF YOURSELF.
 * Reuses fly/'s flight body (createBody, stepBody, createWind), aircraft specs (flyType), approach frame (createFrame)
 * and flight helpers (thetaFor, bankFor). Zero DOM, zero THREE, deterministic by seed. */
import { APPROACH, DEG, FT, G, KT, clamp, flyType, lerp, seeded, smooth } from '../fly/config.js';
import { createBody, createWind, stepBody } from '../fly/flight.js';
import { createFrame } from '../fly/frame.js';
import { bankFor, createHelper, thetaFor } from '../fly/helper.js';
import { EMPTY_EVENTS } from './shared.js';

const INNER = 1 / 90;
const RUNWAY_HALF = APPROACH.halfWidth - 2; // 28 m paved margin

/* 6 challenges from easy (propeller, calm) to hard (jumbo, crosswind, night).
 * Weather and time never change points or money (DESIGN.md 2.4). */
export const TAKEOFF_CHALLENGES = Object.freeze([
  Object.freeze({
    id: 'propCalm', order: 1, titleKey: 'takeoff.ch.propCalm',
    type: 'prop', airline: 'gutland', dir: '24', difficulty: 'easy',
    wind: Object.freeze({ dir: 0, kt: 2, gust: 0 }), env: Object.freeze({ weather: 'sun', time: 10 }),
    vrMul: 0.92, climbDeg: 6.0, gates: 4, centreTol: 6.0, vrTol: 12,
  }),
  Object.freeze({
    id: 'regioBreeze', order: 2, titleKey: 'takeoff.ch.regioBreeze',
    type: 'regio', airline: 'eislek', dir: '06', difficulty: 'easy',
    wind: Object.freeze({ dir: 140 * DEG, kt: 7, gust: 0.15 }), env: Object.freeze({ weather: 'clouds', time: 14 }),
    vrMul: 0.95, climbDeg: 6.5, gates: 4, centreTol: 5.5, vrTol: 11,
  }),
  Object.freeze({
    id: 'narrowCross', order: 3, titleKey: 'takeoff.ch.narrowCross',
    type: 'narrow', airline: 'minett', dir: '24', difficulty: 'easy',
    wind: Object.freeze({ dir: -72 * DEG, kt: 12, gust: 0.35 }), env: Object.freeze({ weather: 'clouds', time: 16 }),
    vrMul: 0.97, climbDeg: 6.5, gates: 5, centreTol: 5.0, vrTol: 10,
  }),
  Object.freeze({
    id: 'wideGust', order: 4, titleKey: 'takeoff.ch.wideGust',
    type: 'wide', airline: 'musel', dir: '24', difficulty: 'easy',
    wind: Object.freeze({ dir: 75 * DEG, kt: 14, gust: 0.55 }), env: Object.freeze({ weather: 'clouds', time: 18 }),
    vrMul: 1.0, climbDeg: 6.0, gates: 5, centreTol: 4.8, vrTol: 10,
  }),
  Object.freeze({
    id: 'freighterDusk', order: 5, titleKey: 'takeoff.ch.freighterDusk',
    type: 'freighter', airline: 'kueb', dir: '06', difficulty: 'hard',
    wind: Object.freeze({ dir: -105 * DEG, kt: 16, gust: 0.65 }), env: Object.freeze({ weather: 'clouds', time: 20 }),
    vrMul: 1.02, climbDeg: 5.8, gates: 5, centreTol: 4.5, vrTol: 9,
  }),
  Object.freeze({
    id: 'jumboNight', order: 6, titleKey: 'takeoff.ch.jumboNight',
    type: 'jumbo', airline: 'grouss', dir: '24', difficulty: 'hard',
    wind: Object.freeze({ dir: -80 * DEG, kt: 18, gust: 0.75 }), env: Object.freeze({ weather: 'clouds', time: 22.5 }),
    vrMul: 1.04, climbDeg: 5.5, gates: 5, centreTol: 4.5, vrTol: 9,
  }),
]);

export const TAKEOFF_REWARD = Object.freeze({ points: [0, 90, 160, 240], money: [0, 250, 450, 700] });

export function resolveTakeoffChallenge(challenge) {
  if (typeof challenge === 'number') return TAKEOFF_CHALLENGES[clamp(Math.floor(challenge), 0, TAKEOFF_CHALLENGES.length - 1)];
  if (typeof challenge === 'string') return TAKEOFF_CHALLENGES.find((c) => c.id === challenge) || TAKEOFF_CHALLENGES[0];
  if (challenge && typeof challenge === 'object' && challenge.type) return { ...TAKEOFF_CHALLENGES[0], ...challenge };
  return TAKEOFF_CHALLENGES[0];
}

export function createTakeoffSim({ challenge = 0, seed = 1 } = {}) {
  const ch = resolveTakeoffChallenge(challenge);
  const plain = flyType(ch.type), type = ch.boost ? { ...plain, thrust: plain.thrust * ch.boost } : plain;      // in a working day nobody waits half a minute for the speed
  const frame = createFrame(ch.dir);
  const rnd = seeded((seed | 0) * 17 + ch.order * 31 + 7);
  const easy = ch.difficulty !== 'hard';

  // Convert airport wind to runway approach frame
  const wFrame = frame.wind(ch.wind.dir, ch.wind.kt);
  const cap = easy ? 8.5 : 13;
  const windAt = createWind({
    along: clamp(wFrame.along, -10, 6),
    cross: clamp(wFrame.cross, -cap, cap),
    gust: clamp(ch.wind.gust || 0, 0, 1) * (easy ? 0.8 : 1),
    seed: (seed | 0) + ch.order * 13,
  });

  const vr = type.vref * ch.vrMul; // m/s rotation speed
  const startS = 90;               // lined up slightly past threshold
  const startC = (rnd() - 0.5) * 2.2;
  const b = createBody(type, { s: startS, y: 0, c: startC, speed: 0.5, psi: 0 });
  b.ground = true;
  b.gear = 1;
  b.flaps = 0.35;
  b.thrust = 0.08;
  b.theta = 0;
  b.uy = 0;
  b.uc = 0;

  const h = createHelper();
  const events = [];
  const emit = (typeName, data) => events.push(Object.assign({ type: typeName }, data));

  // Predict nominal liftoff distance (~v^2 / (2a)) to place climb gates along the departure corridor
  const estAcc = Math.max(1.4, G * type.thrust * 0.72);
  const estLiftoffS = clamp(startS + (vr * vr) / (2 * estAcc) + 180, 750, 2050);
  const climbTan = Math.tan(ch.climbDeg * DEG);
  const gates = [];
  const gateCount = ch.gates || 4;
  for (let i = 0; i < gateCount; i++) {
    const distPast = 520 + i * 480;
    const gs = estLiftoffS + distPast;
    const gy = clamp(42 + distPast * climbTan, 45, 420);
    // Gentle deterministic lateral bend on upper gates for harder challenges
    const gc = i < 2 ? 0 : (rnd() - 0.5) * (easy ? 40 : 85);
    gates.push({ s: gs, y: gy, c: gc, size: Math.max(type.span + 28, 56 + i * 5), state: 0, index: i });
  }

  const ss = {
    challenge: ch,
    type,
    frame,
    body: b,
    vr,
    gates,
    phase: 'lineup', // lineup -> roll -> rotate -> climb -> done | retry
    t: 0,
    throttle: 0.08,
    maxRollOffset: Math.abs(startC),
    rotateSpeed: 0,
    liftoffS: 0,
    tailScrape: false,
    gearUp: false,
    gatesHit: 0,
    hint: 'takeoff.hint.thrust',
    retryReason: null,
    done: false,
    ctl: h.ctl,
  };

  let throttleApplied = false;
  let lowSpeedT = 0;
  let tailWarnT = 0;

  function finish(retryReason = null) {
    if (ss.done) return;
    ss.done = true;
    ss.retryReason = retryReason;
    ss.phase = retryReason ? 'retry' : 'done';
    if (retryReason) {
      ss.hint = retryReason === 'side' ? 'takeoff.hint.retrySide' : retryReason === 'end' ? 'takeoff.hint.retryEnd' : 'takeoff.hint.retrySlow';
    } else {
      ss.hint = '';
    }
    emit('done', { retry: Boolean(retryReason), reason: retryReason });
  }

  function inner(dt, input) {
    ss.t += dt;
    const ix = clamp(Number(input?.x) || 0, -1, 1);
    const iy = clamp(Number(input?.y) || 0, -1, 1);
    const act = clamp(Number(input?.action) || 0, 0, 1);
    const w = windAt(ss.t, b.y, type.gust);
    const ctl = h.ctl;

    // One-finger ergonomics: pushing up or pressing action spools takeoff thrust to 100%, and it latches cleanly once rolling
    if (!throttleApplied && (iy > 0.15 || act > 0.1)) {
      throttleApplied = true;
    }
    if (throttleApplied) {
      ss.throttle = clamp(ss.throttle + dt * 0.95, 0.25, 1);
      if (ss.phase === 'lineup') { ss.phase = 'roll'; emit('roll', {}); }
    } else {
      ss.throttle = 0.08;
    }

    ctl.throttle = ss.throttle;
    ctl.flaps = b.y > 140 ? 0 : 0.35;
    ctl.gear = ss.gearUp ? 0 : 1;
    ctl.spoilers = 0;
    ctl.reverse = 0;
    ctl.brake = 0;

    if (b.ground) {
      // Ground roll: steer along centre line against crosswind push
      const speedK = clamp(b.us / 30, 0.2, 1);
      const assist = easy ? clamp(-b.c * 0.035 - b.uc * 0.12, -0.35, 0.35) * (1 - Math.min(1, Math.abs(ix) * 1.4)) : 0;
      ctl.steer = clamp(ix * 1.35 + assist, -1, 1);
      ctl.rudder = ctl.steer;
      ctl.theta = 0;
      ctl.phi = 0;

      stepBody(b, type, ctl, w, dt);

      // Gentle crosswind weathercock/drift on the runway so crosswind challenges feel real
      const crossPush = w.c * 0.075 * speedK * (easy ? 0.65 : 1.0);
      b.uc += crossPush * dt;
      b.psi = clamp(b.psi + (w.c * 0.0012 * speedK) * dt, -0.35, 0.35);

      if (b.us > 5) ss.maxRollOffset = Math.max(ss.maxRollOffset, Math.abs(b.c));

      // Check rotation readiness and handle pitch-up rotation
      if (ss.phase === 'roll' && b.V >= vr * 0.92) {
        ss.phase = 'rotate';
        emit('vr', { vr });
      }
      // Player pulls up (in easy/arcade one-finger takeoff: pulling UP (iy > 0.15) OR action after Vr rotates!)
      // Also allow pulling DOWN (iy < -0.25) once at Vr for yoke-style intuition — both work!
      const pull = ss.phase === 'rotate' ? Math.max(iy, act * 0.85, iy < -0.25 ? -iy * 0.9 : 0) : (b.V >= vr * 0.8 ? Math.max(0, iy) : 0);
      if (b.V >= vr * 0.78 && pull > 0.12) {
        const wantTheta = clamp(pull * (type.tailPitch + 3 * DEG), 0, type.tailPitch + 3 * DEG);
        b.theta = lerp(b.theta, wantTheta, Math.min(1, dt * 3.8));
        if (b.theta > type.tailPitch + 1.2 * DEG) {
          ss.tailScrape = true;
          tailWarnT = 1.4;
          b.theta = type.tailPitch + 1.2 * DEG;
        }
        if (b.V >= vr * 0.88 && b.theta >= 5.5 * DEG) {
          // Liftoff!
          b.ground = false;
          ss.rotateSpeed = b.V;
          ss.liftoffS = b.s;
          b.uy = Math.max(2.6, b.V * Math.sin(Math.min(b.theta, 9 * DEG)) * 0.55);
          ss.phase = 'climb';
          emit('liftoff', { speed: b.V, s: b.s });
        }
      }

      // Gentle non-frightening safety boundaries
      if (Math.abs(b.c) > RUNWAY_HALF) return finish('side');
      if (b.s > APPROACH.length - 480) return finish('end');
    } else {
      // Airborne climb: reuse fly/helper thetaFor & bankFor for smooth, kid-friendly control
      if (!ss.gearUp && b.y > 18 && b.uy > 1) {
        ss.gearUp = true;
        emit('gear', { down: false });
      }
      let nextGate = gates[gates.length - 1];
      for (let i = 0; i < gates.length; i++) {
        if (gates[i].state === 0) { nextGate = gates[i]; break; }
      }
      const dx = Math.max(80, nextGate.s - b.s);
      const wantClimbBase = clamp(((nextGate.y - b.y) / dx) * b.us, 2.5, 11.5);
      const freeY = (1 - Math.min(1, Math.abs(iy) * 1.4)) ** 2;
      const freeX = (1 - Math.min(1, Math.abs(ix) * 1.4)) ** 2;
      const autoClimb = easy ? wantClimbBase * 0.55 * freeY : 0;
      const targetClimb = clamp((easy ? 5.2 : 4.5) + iy * 6.5 + autoClimb * 0.45, -2, 13.5);
      const wantLat = ix * 18 + (easy ? clamp((nextGate.c - b.c) * 0.08, -7, 7) * freeX : 0);

      ctl.theta = clamp(thetaFor(b, type, targetClimb), -4 * DEG, 16 * DEG);
      ctl.phi = bankFor(b, type, wantLat, 24 * DEG);
      ctl.rudder = clamp(-b.psi * 1.2, -0.4, 0.4);
      ctl.steer = 0;

      stepBody(b, type, ctl, w, dt);

      // Gentle ground cushion & low-speed protection (never a crash!)
      if (b.y < 1.5 && b.uy < 0) {
        b.y = 1.5;
        b.uy = Math.max(0.5, b.uy);
      }
      lowSpeedT = b.V < type.vref * 0.72 ? lowSpeedT + dt : 0;
      if (lowSpeedT > 2.2) return finish('slow');

      // Check climb gates
      for (const g of gates) {
        if (g.state !== 0 || b.s < g.s) continue;
        const hit = Math.abs(b.c - g.c) < g.size * 0.58 && Math.abs(b.y - g.y) < g.size * 0.58;
        g.state = hit ? 1 : 2;
        if (hit) ss.gatesHit++;
        emit('gate', { hit, index: g.index });
      }

      const lastGate = gates[gates.length - 1];
      if (b.s >= lastGate.s + 160 || ss.t >= 95) {
        finish(null);
      }
    }

    if (tailWarnT > 0) tailWarnT = Math.max(0, tailWarnT - dt);
    if (!ss.done) {
      if (tailWarnT > 0) ss.hint = 'takeoff.hint.tail';
      else if (ss.phase === 'lineup') ss.hint = 'takeoff.hint.thrust';
      else if (ss.phase === 'roll') ss.hint = 'takeoff.hint.center';
      else if (ss.phase === 'rotate') ss.hint = 'takeoff.hint.rotate';
      else ss.hint = 'takeoff.hint.climb';
    }
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt);
    const n = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < n && !ss.done; i++) inner(clamped / n, input);
  }

  function result() {
    if (ss.retryReason) {
      return {
        stars: 0, points: 0,
        facts: {
          challenge: ch.id, retry: true, reason: ss.retryReason,
          maxRollOffset: Math.round(ss.maxRollOffset * 10) / 10,
          rotateSpeedKt: Math.round(ss.rotateSpeed / KT),
          vrKt: Math.round(vr / KT),
          gatesHit: ss.gatesHit, gatesTotal: gates.length,
          duration: Math.round(ss.t * 10) / 10,
        },
      };
    }
    const centreOk = ss.maxRollOffset <= ch.centreTol;
    const rotErrKt = Math.abs((ss.rotateSpeed - vr) / KT);
    const rotateOk = ss.rotateSpeed > 0 && rotErrKt <= ch.vrTol && !ss.tailScrape;
    const gatesOk = ss.gatesHit >= (easy ? gates.length - 1 : gates.length);
    const stars = +centreOk + +rotateOk + +gatesOk;
    return {
      stars,
      points: TAKEOFF_REWARD.points[stars],
      facts: {
        challenge: ch.id, retry: false,
        centreOk, maxRollOffset: Math.round(ss.maxRollOffset * 10) / 10,
        rotateOk, rotateSpeedKt: Math.round(ss.rotateSpeed / KT), vrKt: Math.round(vr / KT), tailScrape: ss.tailScrape,
        gatesOk, gatesHit: ss.gatesHit, gatesTotal: gates.length,
        duration: Math.round(ss.t * 10) / 10,
      },
    };
  }

  return Object.assign(ss, { step, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Deterministic autopilot bot for testing all 6 takeoff challenges in Node. */
export function takeoffBot(ss) {
  const b = ss.body;
  if (ss.phase === 'lineup') return { x: 0, y: 1, action: 1 };
  if (b.ground) {
    const steer = clamp(-b.c * 0.16 - b.uc * 0.25 - b.psi * 2.2, -1, 1);
    const pull = b.V >= ss.vr * 0.96 ? 0.65 : 0;
    return { x: steer, y: pull, action: b.V >= ss.vr * 0.96 ? 1 : 0 };
  }
  const next = ss.gates.find((g) => g.state === 0) || ss.gates[ss.gates.length - 1];
  const dx = Math.max(80, next.s - b.s);
  const wantUy = clamp(((next.y - b.y) / dx) * b.us, 0, 12);
  const y = clamp((wantUy - 5.0) * 0.24 + (next.y - b.y) * 0.02, -1, 1);
  const x = clamp((next.c - b.c) * 0.03 - b.uc * 0.05, -1, 1);
  return { x, y, action: 0 };
}
