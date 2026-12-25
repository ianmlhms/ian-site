/* Activity 6 (pure sim): LANDING REPLAY.
 * Small typed-array buffer recording a landing (position, attitude, speed, gear/flaps/spoilers) plus
 * automatic 3-camera playback (tower, beside runway, behind plane) with smooth slow motion at touchdown.
 * Zero DOM, zero THREE, deterministic by seed. */
import { DEG, KT, clamp, flyType, lerp, smooth } from '../fly/config.js';
import { createFrame } from '../fly/frame.js';
import { createSession } from '../fly/session.js';
import { perfectBot } from '../fly/bots.js';
import { lerpAngle, EMPTY_EVENTS } from './shared.js';

export const REPLAY_STRIDE = 13; // t, s, y, c, psi, theta, phi, speed, vs, gear, flaps, spoilers, ground
export const REPLAY_MAX_SAMPLES = 900; // 900 * 13 * 4 = 46.8 KB compact ring buffer
export const REPLAY_CAMERAS = Object.freeze(['auto', 'tower', 'runway', 'behind']);

const TOWER_POS = Object.freeze({ x: -217, y: 46, z: -345 }); // real Findel control tower (DESIGN.md section 3)

/**
 * Compact recorder for live player landings (call record(t, body) during fly.update, then snapshot(result)).
 * Zero per-frame allocations inside record().
 */
export function createLandingRecorder({ type = 'narrow', airline = 'gutland', dir = '24', maxSamples = REPLAY_MAX_SAMPLES } = {}) {
  const cap = Math.max(32, Math.min(2000, maxSamples | 0));
  const buf = new Float32Array(cap * REPLAY_STRIDE);
  let head = 0, count = 0, lastT = -Infinity;
  let touchRecorded = false, touchT = 0, touchS = 340, touchC = 0, touchVs = 1.2;

  function reset(meta = {}) {
    if (meta.type) type = meta.type;
    if (meta.airline) airline = meta.airline;
    if (meta.dir) dir = meta.dir === '06' ? '06' : '24';
    head = 0; count = 0; lastT = -Infinity;
    touchRecorded = false; touchT = 0; touchS = 340; touchC = 0; touchVs = 1.2;
  }

  function record(t, b, force = false) {
    if (!b || !Number.isFinite(t)) return false;
    const minStep = b.y < 30 ? 0.04 : 0.1;
    if (!force && count > 0 && t - lastT < minStep) return false;
    const o = head * REPLAY_STRIDE;
    buf[o] = t;
    buf[o + 1] = b.s || 0;
    buf[o + 2] = Math.max(0, b.y || 0);
    buf[o + 3] = b.c || 0;
    buf[o + 4] = b.psi || 0;
    buf[o + 5] = b.theta || 0;
    buf[o + 6] = b.phi || 0;
    buf[o + 7] = b.V || b.us || 0;
    buf[o + 8] = -(b.uy || 0);
    buf[o + 9] = b.gear ?? 1;
    buf[o + 10] = b.flaps ?? 1;
    buf[o + 11] = b.spoilers ?? 0;
    buf[o + 12] = b.ground ? 1 : 0;

    if (!touchRecorded && (b.ground || b.y <= 0.12) && count > 2) {
      touchRecorded = true;
      touchT = t;
      touchS = b.s || 0;
      touchC = b.c || 0;
      touchVs = Math.max(0.2, Math.abs(b.uy || 0));
    }
    head = (head + 1) % cap;
    count = Math.min(cap, count + 1);
    lastT = t;
    return true;
  }

  function snapshot(result = null) {
    // Linearize ring buffer in chronological order
    const out = new Float32Array(count * REPLAY_STRIDE);
    const first = (head - count + cap) % cap;
    for (let i = 0; i < count; i++) {
      const src = ((first + i) % cap) * REPLAY_STRIDE;
      out.set(buf.subarray(src, src + REPLAY_STRIDE), i * REPLAY_STRIDE);
    }
    const t0 = count > 0 ? out[0] : 0;
    const tEnd = count > 0 ? out[(count - 1) * REPLAY_STRIDE] : 0;
    if (!touchRecorded && count > 0) {
      touchT = lerp(t0, tEnd, 0.65);
    }
    return {
      type,
      airline,
      dir,
      count,
      stride: REPLAY_STRIDE,
      data: out,
      t0,
      tEnd,
      touchT,
      touchS: Number.isFinite(result?.dist) ? result.dist : touchS,
      touchC: Number.isFinite(result?.offset) ? result.offset : touchC,
      touchVs: Number.isFinite(result?.vs) ? result.vs : touchVs,
      stars: Number.isInteger(result?.stars) ? clamp(result.stars, 0, 3) : 3,
    };
  }

  return { reset, record, snapshot, get count() { return count; } };
}

/** Deterministic demo landing generated via fly/'s real session & bot when launched standalone without a live recording. */
export function generateDemoLanding({ type = 'narrow', airline = 'gutland', dir = '24', seed = 1 } = {}) {
  const ss = createSession({ type, difficulty: 'easy', seed, wind: { along: -3, cross: 2.5, gust: 0.15 } });
  const bot = perfectBot();
  const rec = createLandingRecorder({ type, airline, dir });
  let steps = 0;
  while (ss.phase !== 'stopped' && ss.phase !== 'gone' && steps < 4500) {
    ss.step(1 / 30, bot(ss, 1 / 30));
    rec.record(ss.time, ss.body);
    steps++;
  }
  rec.record(ss.time, ss.body, true);
  return rec.snapshot(ss.result());
}

/** Pure playback controller with 3 automatic cameras (tower, beside runway, behind plane) and slow motion at touchdown. */
export function createReplaySim({ recording = null, type = 'narrow', airline = 'gutland', dir = '24', seed = 1 } = {}) {
  const rec = recording && recording.count >= 2 ? recording : generateDemoLanding({ type, airline, dir, seed });
  const spec = flyType(rec.type);
  const frame = createFrame(rec.dir);
  const data = rec.data;
  const count = rec.count;
  const stride = rec.stride || REPLAY_STRIDE;

  // Focus playback around final approach -> slow-motion touchdown -> rollout (about 30-45 s wall time)
  const safeTouchT = clamp(rec.touchT, rec.t0, rec.tEnd);
  let startT = Math.max(rec.t0, safeTouchT - 15);
  let endT = Math.min(rec.tEnd, safeTouchT + 11);
  if (endT <= startT) { startT = rec.t0; endT = Math.max(rec.t0 + 0.1, rec.tEnd); }
  const span = Math.max(0.1, endT - startT);

  const pose = {
    t: startT, s: 0, y: 0, c: 0, psi: 0, theta: 0, phi: 0,
    speed: 0, vs: 0, gear: 1, flaps: 1, spoilers: 0, ground: 0,
    wx: 0, wy: 0, wz: 0, wh: 0,
  };
  const camState = { px: 0, py: 10, pz: 40, lx: 0, ly: 0, lz: 0, fov: 46, activeCam: 'behind' };
  const events = [];
  const emit = (evType, payload) => events.push(Object.assign({ type: evType }, payload));

  let hintIdx = 0;
  let smoked = false;
  let camerasSeen = new Set();

  function sampleAt(time, out = pose) {
    if (count === 0) return out;
    const t = clamp(time, rec.t0, rec.tEnd);
    let i = hintIdx;
    if (i >= count - 1 || t < data[i * stride] || t > data[(i + 1) * stride]) {
      let lo = 0, hi = count - 2;
      i = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const tm = data[mid * stride];
        const tn = data[(mid + 1) * stride];
        if (t < tm) hi = mid - 1;
        else if (t > tn) lo = mid + 1;
        else { i = mid; break; }
      }
      i = clamp(i, 0, Math.max(0, count - 2));
    }
    hintIdx = i;
    const a = i * stride, b = Math.min(count - 1, i + 1) * stride;
    const dt = data[b] - data[a];
    const k = dt > 1e-5 ? clamp((t - data[a]) / dt, 0, 1) : 0;

    out.t = t;
    out.s = lerp(data[a + 1], data[b + 1], k);
    out.y = lerp(data[a + 2], data[b + 2], k);
    out.c = lerp(data[a + 3], data[b + 3], k);
    out.psi = lerpAngle(data[a + 4], data[b + 4], k);
    out.theta = lerp(data[a + 5], data[b + 5], k);
    out.phi = lerp(data[a + 6], data[b + 6], k);
    out.speed = lerp(data[a + 7], data[b + 7], k);
    out.vs = lerp(data[a + 8], data[b + 8], k);
    out.gear = lerp(data[a + 9], data[b + 9], k);
    out.flaps = lerp(data[a + 10], data[b + 10], k);
    out.spoilers = lerp(data[a + 11], data[b + 11], k);
    out.ground = k < 0.5 ? data[a + 12] : data[b + 12];

    out.wx = frame.x(out.s);
    out.wy = out.y;
    out.wz = frame.z(out.c);
    out.wh = frame.h(out.psi);
    return out;
  }

  /** Slow-motion curve: 0.30x right around touchdown (touchT - 1.4 s .. touchT + 1.6 s), smooth transitions. */
  function slowFactorAt(time) {
    const dt = time - rec.touchT;
    if (dt < -2.4 || dt > 2.8) return 1.0;
    const enter = smooth(-2.4, -1.1, dt);
    const exit = 1 - smooth(1.4, 2.8, dt);
    const slow = Math.min(enter, exit);
    return lerp(1.0, 0.30, slow);
  }

  /** Automatic 3-camera director: behind (approach) -> tower (final) -> runway (slow-mo touchdown) -> behind (rollout). */
  function pickAutoCamera(time) {
    const dt = time - rec.touchT;
    if (dt < -7.5) return 'behind';
    if (dt < -2.2) return 'tower';
    if (dt < 3.4) return 'runway';
    return 'behind';
  }

  function computeCamera(camId, out = camState) {
    const p = pose;
    out.activeCam = camId;
    camerasSeen.add(camId);

    if (camId === 'tower') {
      out.px = TOWER_POS.x;
      out.py = TOWER_POS.y;
      out.pz = TOWER_POS.z;
      out.lx = p.wx;
      out.ly = p.wy + spec.len * 0.08;
      out.lz = p.wz;
      const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz);
      out.fov = clamp((2 * Math.atan((spec.len * 1.1) / Math.max(40, d))) / DEG, 14, 46);
    } else if (camId === 'runway') {
      // Dramatic low camera beside the runway slightly ahead of touchdown
      out.px = frame.x(rec.touchS + spec.len * 1.45 + 32);
      out.py = 3.0 + spec.len * 0.025;
      out.pz = spec.span * 0.5 + 38;
      out.lx = p.wx + frame.sign * spec.len * 0.06;
      out.ly = p.wy + spec.len * 0.09;
      out.lz = p.wz;
      const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz);
      out.fov = clamp((2 * Math.atan((spec.len * 0.65) / Math.max(20, d))) / DEG, 16, 62);
    } else {
      // Behind the plane (cinematic chase)
      const back = spec.len * 1.35 + 14;
      const up = spec.len * 0.34 + 5.5;
      const ch = Math.cos(p.wh), sh = Math.sin(p.wh);
      out.px = p.wx - ch * back;
      out.py = Math.max(4.0, p.wy + up);
      out.pz = p.wz - sh * back;
      out.lx = p.wx + ch * (spec.len * 0.8);
      out.ly = p.wy + 1.5;
      out.lz = p.wz + sh * (spec.len * 0.8);
      out.fov = 50;
    }
    return out;
  }

  const ss = {
    recording: rec,
    spec,
    frame,
    startT,
    endT,
    span,
    playT: startT,
    wallT: 0,
    rate: 1.0,
    slowMo: false,
    cameraMode: 'auto', // 'auto' | 'tower' | 'runway' | 'behind'
    activeCam: 'behind',
    playing: true,
    pose,
    cam: camState,
    done: false,
  };

  sampleAt(startT, pose);
  computeCamera(pickAutoCamera(startT), camState);
  ss.activeCam = camState.activeCam;

  function setCamera(mode) {
    if (!REPLAY_CAMERAS.includes(mode)) return;
    ss.cameraMode = mode;
    const next = mode === 'auto' ? pickAutoCamera(ss.playT) : mode;
    if (next !== ss.activeCam) {
      ss.activeCam = next;
      computeCamera(next, camState);
      emit('camera', { camera: next });
    }
  }

  function cycleCamera() {
    const idx = REPLAY_CAMERAS.indexOf(ss.cameraMode);
    setCamera(REPLAY_CAMERAS[(idx + 1) % REPLAY_CAMERAS.length]);
    return ss.cameraMode;
  }

  function restart() {
    ss.playT = startT;
    ss.wallT = 0;
    ss.done = false;
    ss.playing = true;
    smoked = false;
    hintIdx = 0;
    sampleAt(startT, pose);
    computeCamera(ss.cameraMode === 'auto' ? pickAutoCamera(startT) : ss.cameraMode, camState);
    ss.activeCam = camState.activeCam;
  }

  function step(dt) {
    if (ss.done || !ss.playing || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    ss.wallT += stepDt;
    ss.rate = slowFactorAt(ss.playT);
    ss.slowMo = ss.rate < 0.65;

    const prevT = ss.playT;
    ss.playT = Math.min(endT, ss.playT + stepDt * ss.rate);
    sampleAt(ss.playT, pose);

    if (!smoked && prevT < rec.touchT && ss.playT >= rec.touchT) {
      smoked = true;
      emit('touchdown', { vs: rec.touchVs, wx: pose.wx, wz: pose.wz });
    }

    const nextCam = ss.cameraMode === 'auto' ? pickAutoCamera(ss.playT) : ss.cameraMode;
    if (nextCam !== ss.activeCam) {
      ss.activeCam = nextCam;
      emit('camera', { camera: nextCam });
    }
    computeCamera(nextCam, camState);

    if (ss.playT >= endT - 1e-4) {
      ss.done = true;
      emit('done', {});
    }
  }

  function result() {
    return {
      stars: rec.stars,
      points: 0, // watching a replay never farms extra points or money
      facts: {
        type: rec.type,
        dir: rec.dir,
        vs: Math.round(rec.touchVs * 100) / 100,
        offset: Math.round(rec.touchC * 10) / 10,
        dist: Math.round(rec.touchS),
        speedKt: Math.round(pose.speed / KT),
        camerasUsed: [...camerasSeen],
        duration: Math.round(ss.wallT * 10) / 10,
      },
    };
  }

  return Object.assign(ss, { step, sampleAt, setCamera, cycleCamera, restart, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}
