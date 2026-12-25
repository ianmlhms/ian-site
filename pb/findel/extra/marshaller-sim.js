/* Activity 4 (pure sim): MARSHALLER.
 * Guide an arriving plane onto its painted nose-wheel stop mark using two glowing light wands:
 * straight, left, right, slow, stop. Stars for how accurately it stops. Zero DOM, zero THREE, deterministic by seed. */
import { STAND_BY_ID } from '../airport.js';
import { TYPES as MODEL_TYPES } from '../models/types.js';
import { clamp, lerp, seeded, wrapAngle, DEG, EMPTY_EVENTS } from './shared.js';

const INNER = 1 / 60;
const OVERSHOOT_GUARD = -5.5;  // m past stop bar where pilot automatically brakes safely (zero crash)
const TIME_LIMIT = 110;

export const MARSHALLER_PRESETS = Object.freeze([
  Object.freeze({ id: 'prop', order: 1, titleKey: 'marshaller.preset.prop', type: 'prop', airline: 'gutland', standId: 'V10', cruise: 3.4, creep: 1.35, brake: 2.3 }),
  Object.freeze({ id: 'narrow', order: 2, titleKey: 'marshaller.preset.narrow', type: 'narrow', airline: 'eislek', standId: 'A8', cruise: 3.6, creep: 1.35, brake: 2.0 }),
  Object.freeze({ id: 'wide', order: 3, titleKey: 'marshaller.preset.wide', type: 'wide', airline: 'musel', standId: 'G05', cruise: 3.4, creep: 1.25, brake: 1.65 }),
  Object.freeze({ id: 'jumbo', order: 4, titleKey: 'marshaller.preset.jumbo', type: 'jumbo', airline: 'grouss', standId: 'Z4', cruise: 3.2, creep: 1.2, brake: 1.45 }),
]);

export const MARSHALLER_REWARD = Object.freeze({ points: [0, 80, 145, 210], money: [0, 200, 380, 580] });

export function resolveMarshallerPreset(preset) {
  if (typeof preset === 'number') return MARSHALLER_PRESETS[clamp(Math.floor(preset), 0, MARSHALLER_PRESETS.length - 1)];
  if (typeof preset === 'string') return MARSHALLER_PRESETS.find((p) => p.id === preset) || MARSHALLER_PRESETS[1];
  if (preset && typeof preset === 'object' && preset.standId) return { ...MARSHALLER_PRESETS[1], ...preset };
  return MARSHALLER_PRESETS[1];
}

export function createMarshallerSim({ preset = 1, seed = 1, variety = null } = {}) {
  const cfg = resolveMarshallerPreset(preset);
  const stand = STAND_BY_ID[cfg.standId] || STAND_BY_ID.A8;
  const spec = MODEL_TYPES[cfg.type] || MODEL_TYPES.narrow;
  const rnd = seeded((seed | 0) * 37 + cfg.order * 17 + 11);

  const wheelbase = Math.max(8, spec.gearX - spec.gear.nose.X);
  const brake = cfg.brake * (variety === 'wet' ? 0.75 : 1), drift = variety === 'wind' ? (seed & 1 ? 0.12 : -0.12) : 0;
  const cosH = Math.cos(stand.h), sinH = Math.sin(stand.h);

  // Painted nose-wheel stop T-mark on the stand
  const stopX = stand.x + cosH * wheelbase;
  const stopZ = stand.z + sinH * wheelbase;

  // Stand-local frame:
  //   s   = distance nose wheel is BEFORE the stop bar (+s = approaching, 0 = on the mark, -s = past)
  //   lat = lateral offset from lead-in line as seen by the marshaller facing the incoming plane
  //         (+lat = marshaller's RIGHT, -lat = marshaller's LEFT)
  //   psi = heading error of the plane relative to stand.h (+psi tilts nose toward marshaller's right)
  const startS = cfg.start ?? 72 + rnd() * 14;            // start, sway: the hand job inside a day is shorter and gentler
  const sideSign = rnd() < 0.5 ? -1 : 1;
  const startLat = sideSign * (4.0 + rnd() * 4.5) * (cfg.sway ?? 1);
  const startPsi = -sideSign * (0.04 + rnd() * 0.06);

  const events = [];
  const emit = (type, data) => events.push(Object.assign({ type }, data));

  const ss = {
    preset: cfg,
    stand,
    spec,
    wheelbase,
    stopMark: { x: stopX, z: stopZ, h: stand.h },
    // Marshaller stands safely 11 m in front of the nose-wheel stop bar
    marshallerPos: { x: stopX + cosH * 11, z: stopZ + sinH * 11 },
    s: startS,
    lat: startLat,
    psi: startPsi,
    speed: cfg.cruise * 0.85,
    steer: 0,           // current nose-wheel steer angle (-1..1, + = toward marshaller's right)
    signal: 'straight', // 'straight' | 'left' | 'right' | 'slow' | 'stop'
    stopping: false,
    overshot: false,
    t: 0,
    world: { x: 0, z: 0, h: stand.h, noseX: 0, noseZ: 0 },
    hint: 'marshaller.hint.guide',
    done: false,
  };

  function syncWorld() {
    // Basis in airport frame: forward = (cosH, sinH) points from approaching plane toward marshaller.
    // Facing the incoming plane (looking along -forward), marshaller's RIGHT is (sinH, -cosH) — let's verify:
    // If stand.h = -PI/2 (plane faces North -z, marshaller stands North looking South +z):
    //   cosH = 0, sinH = -1. Marshaller looks South (+z): marshaller's RIGHT is West (-x), LEFT is East (+x).
    //   Vector (sinH, -cosH) = (-1, 0) = West! YES!!
    // Check stand.h = 0 (plane faces East +x, marshaller stands East looking West -x):
    //   cosH = 1, sinH = 0. Marshaller looks West (-x): marshaller's RIGHT is North (-z), LEFT is South (+z).
    //   Vector (sinH, -cosH) = (0, -1) = North! YES!!
    const rightX = sinH, rightZ = -cosH;
    const noseX = stopX - cosH * ss.s + rightX * ss.lat;
    const noseZ = stopZ - sinH * ss.s + rightZ * ss.lat;
    // Plane heading: +psi turns nose toward marshaller's right (which is -h in airport coords since right = plane's LEFT)
    const h = wrapAngle(stand.h - ss.psi);
    ss.world.noseX = noseX;
    ss.world.noseZ = noseZ;
    ss.world.h = h;
    ss.world.x = noseX - Math.cos(h) * wheelbase;
    ss.world.z = noseZ - Math.sin(h) * wheelbase;
  }

  syncWorld();

  function finish() {
    if (ss.done) return;
    ss.done = true;
    ss.speed = 0;
    const r = result();
    if (ss.overshot) ss.hint = 'marshaller.hint.overshoot';
    else if (r.stars === 0) ss.hint = 'marshaller.hint.far';
    else ss.hint = '';
    emit('done', { stars: r.stars, overshot: ss.overshot });
  }

  function inner(dt, input) {
    ss.t += dt;

    // Resolve marshaller signal from button/gesture or 1-finger drag/keys
    let sig = input?.signal || null;
    if (!sig) {
      if (input?.action > 0.5) sig = 'stop';
      else if ((input?.y || 0) < -0.35) sig = 'slow';
      else if ((input?.x || 0) < -0.25) sig = 'left';
      else if ((input?.x || 0) > 0.25) sig = 'right';
      else sig = 'straight';
    }

    // Latch STOP once triggered close to the stand (or while braking)
    if (sig === 'stop') {
      if (!ss.stopping) emit('stop', { s: ss.s });
      ss.stopping = true;
    } else if (ss.stopping && ss.s > 18 && sig !== 'slow') {
      // Allow resuming if player accidentally tapped STOP very early far out
      ss.stopping = false;
    }

    // Safety auto-brake if plane rolls past the stop mark (never hits marshaller!)
    if (ss.s <= OVERSHOOT_GUARD && !ss.stopping) {
      ss.stopping = true;
      ss.overshot = true;
      if (cfg.id === 'job') ss.psi += ss.lat < 0 ? -16 * DEG : 16 * DEG;   // she ends up crooked over the line
      emit('overshoot', {});
    }

    ss.signal = ss.stopping ? 'stop' : sig;

    // Pilot responds smoothly to marshaller wands with realistic nose-wheel lag & inertia
    let wantSteer = 0;
    let wantSpeed = cfg.cruise;
    if (ss.signal === 'stop') {
      wantSpeed = 0;
      wantSteer = 0;
    } else if (ss.signal === 'slow') {
      wantSpeed = cfg.creep;
      // Gentle auto-straighten while creeping
      wantSteer = clamp(-ss.psi * 1.4, -0.35, 0.35);
    } else if (ss.signal === 'left') {
      // Marshaller waves plane toward marshaller's left (-lat)
      wantSteer = -0.85;
      wantSpeed = ss.s < 18 ? cfg.creep * 1.35 : cfg.cruise * 0.92;
    } else if (ss.signal === 'right') {
      // Marshaller waves plane toward marshaller's right (+lat)
      wantSteer = 0.85;
      wantSpeed = ss.s < 18 ? cfg.creep * 1.35 : cfg.cruise * 0.92;
    } else {
      // Straight: gently square up heading along lead-in
      wantSteer = clamp(-ss.psi * 1.6, -0.45, 0.45);
      wantSpeed = ss.s < 14 ? cfg.creep * 1.6 : cfg.cruise;
    }

    // Nose wheel steering actuator & yaw dynamics
    ss.steer += clamp(wantSteer - ss.steer, -2.2 * dt, 2.2 * dt);

    if (ss.stopping) {
      ss.speed = Math.max(0, ss.speed - brake * dt);
    } else {
      const rate = wantSpeed < ss.speed ? brake * 0.75 : 1.35;
      ss.speed += clamp(wantSpeed - ss.speed, -rate * dt, rate * dt);
    }

    // Bicycle forward kinematics in stand-local frame (clamped max heading angle ±26° so plane stays facing stand)
    const steerRad = ss.steer * 26 * DEG;
    const dPsi = (ss.speed / wheelbase) * Math.tan(steerRad) * dt;
    ss.psi = clamp(ss.psi + dPsi, -26 * DEG, 26 * DEG);
    ss.s -= ss.speed * Math.cos(ss.psi) * dt;
    ss.lat = clamp(ss.lat + ss.speed * (Math.sin(ss.psi) + (ss.speed > 0.3 ? drift / ss.speed : 0)) * dt, -18, 18);

    syncWorld();

    if (ss.stopping && ss.speed <= 0.02) return finish();
    if (ss.t >= TIME_LIMIT) { ss.stopping = true; return finish(); }

    if (ss.stopping) ss.hint = 'marshaller.hint.braking';
    else if (ss.s < 6) ss.hint = 'marshaller.hint.stop';
    else if (ss.s < 20) ss.hint = 'marshaller.hint.slow';
    else ss.hint = 'marshaller.hint.guide';
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt);
    const n = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < n && !ss.done; i++) inner(clamped / n, input);
  }

  function result() {
    const absS = Math.abs(ss.s);
    const absLat = Math.abs(ss.lat);
    const absDeg = Math.abs(ss.psi) / DEG;
    let stars = 0;
    if (!ss.overshot && absS <= 4.0 && absLat <= 3.0 && absDeg <= 18) stars = 1;
    if (!ss.overshot && absS <= 2.0 && absLat <= 1.8 && absDeg <= 12) stars = 2;
    if (!ss.overshot && absS <= 0.85 && absLat <= 0.9 && absDeg <= 6) stars = 3;
    return {
      stars,
      points: MARSHALLER_REWARD.points[stars],
      facts: {
        preset: cfg.id,
        stand: stand.id,
        stopErr: Math.round(absS * 100) / 100,
        latErr: Math.round(absLat * 100) / 100,
        angleDeg: Math.round(absDeg * 10) / 10,
        stopOk: absS <= 2.0,
        latOk: absLat <= 1.8,
        angleOk: absDeg <= 12,
        overshot: ss.overshot,
        retry: stars === 0,
        duration: Math.round(ss.t * 10) / 10,
      },
    };
  }

  /** What a ground crew colleague would say now (the job inside a day shows it). */
  function cue() {
    if (ss.stopping) return 'braking';
    if (ss.s <= (ss.speed * ss.speed) / (2 * brake) + 0.9) return 'stop';
    const err = clamp(-ss.lat * 0.06, -16 * DEG, 16 * DEG) - drift / Math.max(1.5, ss.speed) - ss.psi;
    if (ss.s > 10 && Math.abs(err) > 3 * DEG) return err > 0 ? 'right' : 'left';
    return ss.s < 14 ? 'slow' : 'straight';
  }

  return Object.assign(ss, { cue, step, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Deterministic marshaller bot for Node tests: aligns laterally, slows down near stop bar, then signals STOP at braking distance. */
export function marshallerBot(ss) {
  const stopDist = (ss.speed * ss.speed) / (2 * ss.preset.brake);
  if (ss.s <= stopDist + 0.08) return { signal: 'stop' };
  // Lateral alignment with heading lead
  const wantPsi = clamp(-ss.lat * 0.06, -16 * DEG, 16 * DEG);
  const psiErr = wantPsi - ss.psi;
  if (ss.s > 10 && Math.abs(psiErr) > 1.8 * DEG) {
    return { signal: psiErr > 0 ? 'right' : 'left' };
  }
  if (ss.s < 14) return { signal: 'slow' };
  return { signal: 'straight' };
}
