/* Activity 5 (pure sim): RESCUE HELICOPTER.
 * Gentle, kid-friendly flight from Findel's helipad to a hospital roof or meadow and back.
 * No patients, no injuries, no crashes. Auto-hover stabilisation and gentle touchdown cushion. Zero DOM, zero THREE. */
import { clamp, lerp, seeded, wrapAngle, DEG, EMPTY_EVENTS } from './shared.js';

const INNER = 1 / 60;
const HOME_PAD = Object.freeze({ x: -150, z: -345, y: 0, radius: 15 });
const CRUISE_SPEED = 36;     // m/s (~130 km/h) so 800..1150 m round-trip lasts ~60..100 s
const TURN_RATE = 1.65;      // rad/s gentle yaw control
const CLIMB_RATE = 7.5;      // m/s climb
const DESCEND_RATE = 5.2;    // m/s gentle descent
const SOFT_VS = 2.6;         // m/s max vertical speed for a soft landing
const VISIT_DURATION = 2.4;  // s calm pause on destination pad before return leg
const TIME_LIMIT = 140;

export const HELI_MISSIONS = Object.freeze([
  Object.freeze({
    id: 'meadow', order: 1, titleKey: 'heli.mission.meadow', kind: 'meadow',
    dest: Object.freeze({ x: -820, z: -720, roofH: 0, radius: 16 }),
    windKt: 3, targetTime: 95,
  }),
  Object.freeze({
    id: 'hospital', order: 2, titleKey: 'heli.mission.hospital', kind: 'hospital',
    dest: Object.freeze({ x: -1120, z: -660, roofH: 22, radius: 13.5 }),
    windKt: 6, targetTime: 108,
  }),
  Object.freeze({
    id: 'hill', order: 3, titleKey: 'heli.mission.hill', kind: 'meadow',
    dest: Object.freeze({ x: 420, z: 680, roofH: 0, radius: 15 }),
    windKt: 8, targetTime: 112,
  }),
]);

export const HELI_REWARD = Object.freeze({ points: [0, 90, 165, 240], money: [0, 240, 440, 680] });

export function resolveHeliMission(mission) {
  if (typeof mission === 'number') return HELI_MISSIONS[clamp(Math.floor(mission), 0, HELI_MISSIONS.length - 1)];
  if (typeof mission === 'string') return HELI_MISSIONS.find((m) => m.id === mission) || HELI_MISSIONS[0];
  if (mission && typeof mission === 'object' && mission.dest) return { ...HELI_MISSIONS[0], ...mission };
  return HELI_MISSIONS[1]; // default: Hospital Roof
}

export function createHeliSim({ mission = 1, seed = 1, ground = null } = {}) {
  const cfg = resolveHeliMission(mission);
  const rnd = seeded((seed | 0) * 53 + cfg.order * 23 + 5);
  const groundAt = (x, z) => {
    const g = ground ? ground(x, z) : 0;
    return Number.isFinite(g) ? g : 0;
  };

  const homeGround = groundAt(HOME_PAD.x, HOME_PAD.z);
  const home = { x: HOME_PAD.x, z: HOME_PAD.z, y: homeGround, radius: HOME_PAD.radius };
  const destGround = groundAt(cfg.dest.x, cfg.dest.z);
  const dest = { x: cfg.dest.x, z: cfg.dest.z, y: destGround + cfg.dest.roofH, groundY: destGround, roofH: cfg.dest.roofH, radius: cfg.dest.radius };

  // Gentle breeze vector
  const windAngle = rnd() * Math.PI * 2;
  const windSpd = (cfg.windKt || 0) * 0.514444 * 0.25; // softened for gentle flying
  const windX = Math.cos(windAngle) * windSpd;
  const windZ = Math.sin(windAngle) * windSpd;

  // Start hovering/lifting gently at Findel facing toward destination
  const startH = Math.atan2(dest.z - home.z, dest.x - home.x);
  const heli = {
    x: home.x,
    y: home.y,
    z: home.z,
    vx: 0,
    vy: 0,
    vz: 0,
    h: startH,
    pitch: 0,
    roll: 0,
    rotor: 0.72,
    onGround: true,
    agl: 0,
  };

  const events = [];
  const emit = (type, data) => events.push(Object.assign({ type }, data));

  const ss = {
    mission: cfg,
    home,
    dest,
    heli,
    phase: 'outbound', // outbound -> visit -> return -> done
    visitT: 0,
    t: 0,
    distToPad: Math.hypot(dest.x - home.x, dest.z - home.z),
    outboundOffset: 0,
    returnOffset: 0,
    hardTouches: 0,
    softerWarnT: 0,
    hint: 'heli.hint.outbound',
    done: false,
    retryReason: null,
  };

  function activePad() {
    return ss.phase === 'return' ? home : dest;
  }

  /** Effective surface elevation beneath (x, z): terrain or hospital roof when over the building. */
  function surfaceY(x, z) {
    const g = groundAt(x, z);
    if (dest.roofH > 0 && Math.abs(x - dest.x) <= dest.radius + 3 && Math.abs(z - dest.z) <= dest.radius + 3) {
      return Math.max(g, dest.y);
    }
    return g;
  }

  function finish(retryReason = null) {
    if (ss.done) return;
    ss.done = true;
    ss.retryReason = retryReason;
    ss.phase = 'done';
    heli.vx = heli.vy = heli.vz = 0;
    heli.pitch = heli.roll = 0;
    ss.hint = retryReason ? 'heli.hint.timeout' : '';
    emit('done', { retry: Boolean(retryReason) });
  }

  function inner(dt, input) {
    ss.t += dt;
    if (ss.softerWarnT > 0) ss.softerWarnT = Math.max(0, ss.softerWarnT - dt);

    if (ss.phase === 'visit') {
      ss.visitT += dt;
      heli.vx = lerp(heli.vx, 0, Math.min(1, dt * 8));
      heli.vz = lerp(heli.vz, 0, Math.min(1, dt * 8));
      heli.vy = 0;
      heli.pitch = lerp(heli.pitch, 0, Math.min(1, dt * 6));
      heli.roll = lerp(heli.roll, 0, Math.min(1, dt * 6));
      heli.rotor = 0.65;
      ss.hint = 'heli.hint.visit';
      if (ss.visitT >= VISIT_DURATION) {
        ss.phase = 'return';
        heli.onGround = false;
        heli.vy = 4.2; // gentle automatic liftoff to start the return leg
        emit('returnStart', {});
      }
      return;
    }

    const ix = clamp(Number(input?.x) || 0, -1, 1);
    const iy = clamp(Number(input?.y) || 0, -1, 1);
    const upIn = clamp(Number(input?.up) || 0, 0, 1);
    const downIn = clamp(Number(input?.down) || 0, 0, 1);

    const pad = activePad();
    const dxPad = pad.x - heli.x;
    const dzPad = pad.z - heli.z;
    const dist = Math.hypot(dxPad, dzPad);
    ss.distToPad = dist;

    // Gentle liftoff on first input if still sitting on the pad
    if (heli.onGround && (Math.abs(iy) > 0.1 || upIn > 0.1)) {
      heli.onGround = false;
      heli.vy = 3.5;
    }

    // Yaw control: smooth turning with stick x
    heli.h = wrapAngle(heli.h + ix * TURN_RATE * dt);

    // Horizontal velocity in helicopter frame with auto-hover damping
    const ch = Math.cos(heli.h), sh = Math.sin(heli.h);
    const wantFwd = iy >= 0 ? iy * CRUISE_SPEED : iy * (CRUISE_SPEED * 0.42);
    const wantVx = ch * wantFwd + (heli.onGround ? 0 : windX);
    const wantVz = sh * wantFwd + (heli.onGround ? 0 : windZ);
    const damp = Math.abs(iy) > 0.08 ? 2.4 : 3.6; // releasing stick stops cleanly into a calm hover!
    heli.vx += (wantVx - heli.vx) * Math.min(1, dt * damp);
    heli.vz += (wantVz - heli.vz) * Math.min(1, dt * damp);

    // Vertical velocity: direct Up/Down buttons, OR gentle cruise-altitude assist while cruising away from pad
    const surf = surfaceY(heli.x, heli.z);
    const cruiseAlt = Math.max(surf + 36, pad.y + 32);
    let wantVy = 0;
    if (upIn > 0.05 || downIn > 0.05) {
      wantVy = upIn * CLIMB_RATE - downIn * DESCEND_RATE;
    } else if (!heli.onGround) {
      if (dist > pad.radius * 2.5 && Math.abs(iy) > 0.15) {
        // Gentle scenic cruise altitude helper so one finger on iPad flies effortlessly
        wantVy = clamp((cruiseAlt - heli.y) * 0.35, -3.5, 4.5);
      } else {
        // Calm hover hold when near pad or hovering
        wantVy = 0;
      }
    }
    // Holding "Down" eases off near the ground, as the hint promises: the button is all or nothing
    if (downIn > 0.05) wantVy = Math.max(wantVy, -(1.6 + Math.max(0, heli.y - surf) * 0.6));
    heli.vy += (wantVy - heli.vy) * Math.min(1, dt * 4.2);

    heli.x += heli.vx * dt;
    heli.z += heli.vz * dt;
    heli.y += heli.vy * dt;

    // Gentle world boundary (keep inside +-2.6 km scenic Findel area)
    heli.x = clamp(heli.x, -2600, 2600);
    heli.z = clamp(heli.z, -2400, 2400);
    heli.y = clamp(heli.y, surf, surf + 180);

    const newSurf = surfaceY(heli.x, heli.z);
    heli.agl = Math.max(0, heli.y - newSurf);

    // Visual pitch & roll tilt proportional to acceleration/speed and turn rate
    const fwdSpd = heli.vx * ch + heli.vz * sh;
    const wantPitch = heli.onGround ? 0 : clamp(-fwdSpd * 0.0055, -14 * DEG, 10 * DEG);
    const wantRoll = heli.onGround ? 0 : clamp(ix * 18 * DEG, -20 * DEG, 20 * DEG);
    heli.pitch = lerp(heli.pitch, wantPitch, Math.min(1, dt * 6));
    heli.roll = lerp(heli.roll, wantRoll, Math.min(1, dt * 6));
    heli.rotor = clamp(0.68 + Math.abs(fwdSpd) / CRUISE_SPEED * 0.22 + Math.max(0, heli.vy) * 0.03, 0.62, 1);

    // Check touchdown on surface
    if (heli.y <= newSurf + 0.12 && heli.vy <= 0.1 && !heli.onGround) {
      const impactVs = Math.abs(heli.vy);
      const horizSpd = Math.hypot(heli.vx, heli.vz);
      const padDist = Math.hypot(heli.x - pad.x, heli.z - pad.z);

      if (padDist <= pad.radius && horizSpd < 9.5) {
        if (impactVs <= SOFT_VS + 0.5) {
          // Soft landing on the active H pad!
          heli.y = pad.y;
          heli.vx = heli.vy = heli.vz = 0;
          heli.onGround = true;
          if (ss.phase === 'outbound') {
            ss.outboundOffset = padDist;
            ss.phase = 'visit';
            ss.visitT = 0;
            emit('padLand', { leg: 'outbound', offset: padDist, vs: impactVs });
          } else if (ss.phase === 'return') {
            ss.returnOffset = padDist;
            emit('padLand', { leg: 'return', offset: padDist, vs: impactVs });
            return finish(null);
          }
        } else {
          // Gentle cushion bounce (never a crash!)
          ss.hardTouches++;
          ss.softerWarnT = 2.0;
          heli.y = newSurf + 0.6;
          heli.vy = 2.2;
          emit('bounce', { vs: impactVs });
        }
      } else {
        // Gentle terrain cushion outside pad (keep skids softly clear)
        heli.y = newSurf + 0.2;
        if (heli.vy < -SOFT_VS) {
          ss.softerWarnT = 1.6;
          heli.vy = 1.8;
          emit('bounce', { vs: impactVs });
        } else {
          heli.vy = Math.max(0, heli.vy);
        }
      }
    }

    if (ss.t >= TIME_LIMIT) return finish('timeout');

    if (ss.softerWarnT > 0) ss.hint = 'heli.hint.softer';
    else if (dist <= pad.radius * 1.4 && heli.agl > 1.5) ss.hint = 'heli.hint.descend';
    else if (ss.phase === 'return') ss.hint = 'heli.hint.return';
    else ss.hint = 'heli.hint.outbound';
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt);
    const n = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < n && !ss.done; i++) inner(clamped / n, input);
  }

  function result() {
    const outOff = Math.round(ss.outboundOffset * 10) / 10;
    const retOff = Math.round(ss.returnOffset * 10) / 10;
    if (ss.retryReason) {
      return {
        stars: 0, points: 0,
        facts: {
          mission: cfg.id, retry: true,
          outboundOffset: outOff, returnOffset: retOff,
          hardTouches: ss.hardTouches, duration: Math.round(ss.t * 10) / 10,
        },
      };
    }
    const softOk = ss.hardTouches === 0;
    const accurateOk = Math.max(ss.outboundOffset, ss.returnOffset) <= 8.5 && ss.t <= cfg.targetTime;
    const stars = 1 + (softOk ? 1 : 0) + (accurateOk ? 1 : 0);
    return {
      stars,
      points: HELI_REWARD.points[stars],
      facts: {
        mission: cfg.id, retry: false,
        outboundOffset: outOff, returnOffset: retOff,
        outboundOk: ss.outboundOffset <= 8.5,
        returnOk: ss.returnOffset <= 8.5,
        softOk, hardTouches: ss.hardTouches,
        duration: Math.round(ss.t * 10) / 10,
      },
    };
  }

  return Object.assign(ss, { step, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Deterministic gentle helicopter pilot bot for Node tests. */
export function heliBot(ss) {
  if (ss.phase === 'visit' || ss.done) return { x: 0, y: 0, up: 0, down: 0 };
  const pad = ss.phase === 'return' ? ss.home : ss.dest;
  const h = ss.heli;
  const dx = pad.x - h.x, dz = pad.z - h.z;
  const dist = Math.hypot(dx, dz);
  const wantH = Math.atan2(dz, dx);
  const hErr = wrapAngle(wantH - h.h);
  const x = dist > 3.5 ? clamp(hErr * 2.2, -1, 1) : 0;

  let y = 0, up = 0, down = 0;
  if (dist > 38) {
    y = Math.abs(hErr) < 0.7 ? 1 : 0.35;
    if (h.y < pad.y + 34) up = 0.7;
  } else if (dist > 4.5) {
    y = clamp(dist / 36, 0.14, 0.75) * (Math.abs(hErr) < 0.9 ? 1 : 0.2);
    const wantY = pad.y + clamp(dist * 0.45, 3, 24);
    if (h.y > wantY + 1.5) down = 0.45;
    else if (h.y < wantY - 2) up = 0.45;
  } else {
    // Directly over pad: hover gently down onto the H!
    y = 0;
    down = 0.42; // ~2.1 m/s soft touchdown
  }
  return { x, y, up, down };
}
