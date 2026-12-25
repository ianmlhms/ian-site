/* Activity 3 (pure sim): SNOW PLOUGH.
 * 1 to 3 snow ploughs side by side in echelon formation clearing snow from the Findel runway or apron before the next landing.
 * Uses one cheap Uint8Array coverage mask (zero per-frame allocations). Zero DOM, zero THREE, deterministic by seed. */
import { clamp, lerp, wrapAngle, EMPTY_EVENTS } from './shared.js';

const INNER = 1 / 45;
const COLS = 256;
const ROWS = 96;
const FEATHER = 1.6;            // m soft rim beside the cleared track (looks only: scoring counts full clears)
const MAX_SPEED = 24.0;       // m/s (~86 km/h brisk airport runway snow convoy)
const TURN_RATE = 3.0;        // rad/s agile turning on the apron/runway
const BLADE_HALF_W = 6.0;     // m half clearing width per plough (wide runway blade + blower)
const BLADE_AHEAD = 3.8;      // m blade in front of vehicle origin
const ECHELON_LAT = 10.0;     // m sideways spacing between ploughs
const ECHELON_BACK = 5.2;     // m stagger behind leader

export const SNOW_AREAS = Object.freeze([
  Object.freeze({
    id: 'apron1', order: 1, titleKey: 'snow.area.apron1',
    cx: 555, cz: -350, len: 130, width: 48, heading: 0,
    ploughs: 1, timeLimit: 72,
  }),
  Object.freeze({
    id: 'runway2', order: 2, titleKey: 'snow.area.runway2',
    cx: 1480, cz: 0, len: 240, width: 56, heading: 0,
    ploughs: 2, timeLimit: 78,
  }),
  Object.freeze({
    id: 'runway3', order: 3, titleKey: 'snow.area.runway3',
    cx: 1320, cz: 0, len: 360, width: 58, heading: 0,
    ploughs: 3, timeLimit: 90,
  }),
]);

export const SNOW_REWARD = Object.freeze({ points: [0, 85, 150, 220], money: [0, 220, 420, 640] });

export function resolveSnowArea(area) {
  if (typeof area === 'number') return SNOW_AREAS[clamp(Math.floor(area), 0, SNOW_AREAS.length - 1)];
  if (typeof area === 'string') return SNOW_AREAS.find((a) => a.id === area) || SNOW_AREAS[0];
  if (area && typeof area === 'object' && area.len) return { ...SNOW_AREAS[0], ...area };
  return SNOW_AREAS[1]; // default: Runway 24 with 2 ploughs
}

export function createSnowSim({ area = 1, ploughs = null, seed = 1 } = {}) {
  const cfg = resolveSnowArea(area);
  const count = clamp(Math.floor(ploughs ?? cfg.ploughs), 1, 3);
  const halfL = cfg.len * 0.5;
  const halfW = cfg.width * 0.5;
  const cellW = cfg.len / COLS;
  const cellH = cfg.width / ROWS;

  // Snow coverage mask: 255 = snow, 0 = cleared asphalt, in between = soft rim of a track
  const totalCells = COLS * ROWS;
  const mask = new Uint8Array(totalCells).fill(255);

  // Echelon slots: trucks[0] is always the leader; wingmen flank beside and slightly behind it
  const slots = count === 1 ? [0] : count === 2 ? [0, 1] : [0, -1, 1];
  const startX = cfg.cx - halfL + 10;
  const startZ = cfg.cz;

  const trucks = slots.map((slot, idx) => ({
    id: idx,
    slot,
    x: startX - Math.abs(slot) * ECHELON_BACK,
    z: startZ + slot * ECHELON_LAT,
    h: 0,
    speed: 0,
    wheelDist: 0,
  }));

  const events = [];
  const emit = (type, data) => events.push(Object.assign({ type }, data));

  const ss = {
    area: cfg,
    count,
    cols: COLS,
    rows: ROWS,
    mask,
    maskDirty: true,
    totalCells,
    cleanCells: 0,
    cleanRatio: 0,
    trucks,
    target: { x: startX + 35, z: startZ, active: false },
    t: 0,
    timeLimit: cfg.timeLimit,
    timeLeft: cfg.timeLimit,
    hint: 'snow.hint.start',
    done: false,
    earlyFinish: false,
  };

  function clearAround(wx, wz, h) {
    const ch = Math.cos(h), sh = Math.sin(h);
    const bx = wx + ch * BLADE_AHEAD;
    const bz = wz + sh * BLADE_AHEAD;
    // Transform blade centre into area-local [0..len, 0..width]
    const lx = bx - (cfg.cx - halfL);
    const lz = bz - (cfg.cz - halfW);
    const r = BLADE_HALF_W + 1.5;
    if (lx < -r || lx > cfg.len + r || lz < -r || lz > cfg.width + r) return;

    const c0 = Math.max(0, Math.floor((lx - r) / cellW));
    const c1 = Math.min(COLS - 1, Math.floor((lx + r) / cellW));
    const r0 = Math.max(0, Math.floor((lz - r) / cellH));
    const r1 = Math.min(ROWS - 1, Math.floor((lz + r) / cellH));

    for (let row = r0; row <= r1; row++) {
      const cz = (row + 0.5) * cellH - lz;
      const base = row * COLS;
      for (let col = c0; col <= c1; col++) {
        const idx = base + col;
        if (mask[idx] === 0) continue;
        const cx = (col + 0.5) * cellW - lx;
        // Oriented blade rectangle check (aligned with truck heading)
        const along = cx * ch + cz * sh;
        const across = -cx * sh + cz * ch;
        const out = Math.max(Math.abs(along) - 3.6, Math.abs(across) - BLADE_HALF_W);
        if (out <= 0) {
          mask[idx] = 0;
          ss.cleanCells++;
          ss.maskDirty = true;
        } else if (out < FEATHER) {
          const rim = Math.max(1, Math.round((255 * out) / FEATHER));
          if (rim < mask[idx]) { mask[idx] = rim; ss.maskDirty = true; }
        }
      }
    }
    ss.cleanRatio = ss.cleanCells / totalCells;
  }

  // Clear initial footprint under parked blades
  for (const trk of trucks) clearAround(trk.x, trk.z, trk.h);

  function finish(early = false) {
    if (ss.done) return;
    ss.done = true;
    ss.earlyFinish = early;
    ss.hint = ss.cleanRatio < 0.65 ? 'snow.hint.retry' : '';
    emit('done', { early, cleanRatio: ss.cleanRatio });
  }

  function inner(dt, input) {
    ss.t += dt;
    ss.timeLeft = Math.max(0, ss.timeLimit - ss.t);

    const lead = trucks[0];
    const hasTarget = Boolean(input?.hasTarget && Number.isFinite(input.targetX) && Number.isFinite(input.targetZ));
    const ix = clamp(Number(input?.x) || 0, -1, 1);
    const iy = clamp(Number(input?.y) || 0, -1, 1);

    if (hasTarget) {
      // Follow finger directly on the ground!
      const tx = clamp(input.targetX, cfg.cx - halfL - 18, cfg.cx + halfL + 18);
      const tz = clamp(input.targetZ, cfg.cz - halfW - 14, cfg.cz + halfW + 14);
      ss.target.x = tx;
      ss.target.z = tz;
      ss.target.active = true;
      const dx = tx - lead.x, dz = tz - lead.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.8) {
        const wantH = Math.atan2(dz, dx);
        const err = wrapAngle(wantH - lead.h);
        lead.h = wrapAngle(lead.h + clamp(err * 3.8, -TURN_RATE, TURN_RATE) * dt);
        const turnSlow = Math.max(0.45, Math.cos(clamp(Math.abs(err), 0, Math.PI * 0.5)));
        const wantSpd = MAX_SPEED * clamp(dist / 12, 0.28, 1) * turnSlow;
        lead.speed = lerp(lead.speed, wantSpd, Math.min(1, dt * 6));
      } else {
        lead.speed = lerp(lead.speed, 0, Math.min(1, dt * 8));
      }
    } else if (Math.abs(ix) > 0.05 || Math.abs(iy) > 0.05) {
      // Keyboard / virtual stick: drive in stick direction (2D top-down friendly)
      ss.target.active = false;
      const mag = Math.min(1, Math.hypot(ix, iy));
      const wantH = Math.atan2(-iy, ix);
      const err = wrapAngle(wantH - lead.h);
      lead.h = wrapAngle(lead.h + clamp(err * 4.2, -TURN_RATE * 1.2, TURN_RATE * 1.2) * dt);
      const wantSpd = MAX_SPEED * mag * Math.max(0.4, Math.cos(clamp(Math.abs(err), 0, Math.PI * 0.5)));
      lead.speed = lerp(lead.speed, wantSpd, Math.min(1, dt * 6));
    } else {
      ss.target.active = false;
      lead.speed = lerp(lead.speed, 0, Math.min(1, dt * 5));
    }

    // Move leader within soft work bounds (extra margin allows easy U-turns)
    lead.x = clamp(lead.x + Math.cos(lead.h) * lead.speed * dt, cfg.cx - halfL - 18, cfg.cx + halfL + 18);
    lead.z = clamp(lead.z + Math.sin(lead.h) * lead.speed * dt, cfg.cz - halfW - 14, cfg.cz + halfW + 14);
    lead.wheelDist += lead.speed * dt;
    clearAround(lead.x, lead.z, lead.h);

    // Wingman ploughs track crisp echelon offsets beside and slightly behind leader
    const lch = Math.cos(lead.h), lsh = Math.sin(lead.h);
    for (let i = 1; i < trucks.length; i++) {
      const trk = trucks[i];
      const back = Math.abs(trk.slot) * ECHELON_BACK;
      const lat = trk.slot * ECHELON_LAT;
      const goalX = clamp(lead.x - lch * back - lsh * lat, cfg.cx - halfL - 18, cfg.cx + halfL + 18);
      const goalZ = clamp(lead.z - lsh * back + lch * lat, cfg.cz - halfW - 14, cfg.cz + halfW + 14);
      const dx = goalX - trk.x, dz = goalZ - trk.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const toGoal = Math.atan2(dz, dx);
        const wantH = dist > 4 ? toGoal : lead.h;
        trk.h = wrapAngle(trk.h + clamp(wrapAngle(wantH - trk.h) * 5, -TURN_RATE * 1.3, TURN_RATE * 1.3) * dt);
        trk.speed = Math.min(MAX_SPEED * 1.15, dist * 4.2);
        trk.x += (dx / dist) * trk.speed * dt;
        trk.z += (dz / dist) * trk.speed * dt;
        trk.wheelDist += trk.speed * dt;
      } else {
        trk.h = wrapAngle(trk.h + clamp(wrapAngle(lead.h - trk.h) * 4, -TURN_RATE, TURN_RATE) * dt);
        trk.speed = lerp(trk.speed, 0, Math.min(1, dt * 8));
      }
      clearAround(trk.x, trk.z, trk.h);
    }

    if (ss.cleanRatio >= 0.96) return finish(true);
    if (ss.timeLeft <= 0) return finish(false);

    if (ss.cleanRatio >= 0.84) ss.hint = 'snow.hint.almost';
    else if (ss.t > 4) ss.hint = 'snow.hint.more';
    else ss.hint = 'snow.hint.start';
  }

  function step(dt, input) {
    if (ss.done || !Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(0.1, dt);
    const n = Math.max(1, Math.ceil(clamped / INNER - 1e-6));
    for (let i = 0; i < n && !ss.done; i++) inner(clamped / n, input);
  }

  function result() {
    const pct = Math.round(ss.cleanRatio * 100);
    let stars = 0;
    if (ss.cleanRatio >= 0.65) stars = 1;
    if (ss.cleanRatio >= 0.80) stars = 2;
    if (ss.cleanRatio >= 0.92) stars = 3;
    return {
      stars,
      points: SNOW_REWARD.points[stars],
      facts: {
        area: cfg.id,
        ploughs: count,
        cleanPct: pct,
        cleanOk: stars >= 2,
        timeLeft: Math.round(ss.timeLeft * 10) / 10,
        duration: Math.round(ss.t * 10) / 10,
        retry: stars === 0,
      },
    };
  }

  return Object.assign(ss, { step, drain: () => (events.length ? events.splice(0) : EMPTY_EVENTS), result });
}

/** Deterministic lawnmower-sweep bot for testing 1..3 ploughs in Node. */
export function createSnowBot(ss) {
  const { cx, cz, len, width } = ss.area;
  const swath = Math.max(9.5, ss.count * 9.5);
  const passes = Math.max(2, Math.ceil(width / swath));
  const waypoints = [];
  for (let i = 0; i < passes; i++) {
    const zBase = cz - width * 0.5 + ((i + 0.5) / passes) * width;
    // For 2 ploughs (leader + right wingman), shift leader slightly toward -z/+z based on travel dir so the pair centres on the strip
    const dir = i % 2 === 0 ? 1 : -1;
    const z = ss.count === 2 ? zBase - dir * (ECHELON_LAT * 0.5) : zBase;
    const x0 = cx - len * 0.5 - 10;
    const x1 = cx + len * 0.5 + 10;
    if (dir > 0) waypoints.push({ x: x0, z }, { x: x1, z });
    else waypoints.push({ x: x1, z }, { x: x0, z });
  }
  let wi = 0;
  const out = { hasTarget: true, targetX: waypoints[0].x, targetZ: waypoints[0].z };
  return () => {
    const lead = ss.trucks[0];
    if (wi < waypoints.length - 1) {
      const wp = waypoints[wi];
      if (Math.hypot(lead.x - wp.x, lead.z - wp.z) < 7) wi++;
    }
    const cur = waypoints[Math.min(wi, waypoints.length - 1)];
    out.targetX = cur.x;
    out.targetZ = cur.z;
    return out;
  };
}
