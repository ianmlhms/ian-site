/* Where a ground vehicle is drawn at a plane. Pure numbers (no three.js), shared by render/vehicles.js and clearance.test.mjs. */
import { SECOND } from '../sim/roads.js';
import { TYPES } from './types.js';

const PROP_FUEL_BACK = 4.5, PROP_FUEL_IN = 1.5;
const docks = new Map();

/** plane = { type, x, z, h }, q = the sim vehicle. Writes { dx, dz, dh, up } into `out`; false = it waits somewhere near, not at this door.
 *  The model side may be the other one than in the sim: then mirrored. */
export function dockTarget(plane, q, dockPose, out) {
  if (q.kind === 'fuel' && plane.type === 'prop' && Math.abs(Math.cos(plane.h - q.h)) > 0.9) { out.dx = q.x - Math.cos(plane.h) * PROP_FUEL_BACK - Math.sin(plane.h) * PROP_FUEL_IN; out.dz = q.z - Math.sin(plane.h) * PROP_FUEL_BACK + Math.cos(plane.h) * PROP_FUEL_IN; out.dh = q.h; out.up = 0; return true; }      // out of the passengers' way at the foot of the stairs
  const second = q.pax?.dep ? (q.pax.front ? 'out' : 'ahead') : '', key = plane.type + q.kind + second;
  if (!docks.has(key)) { const d = dockPose(plane.type, q.kind); if (second === 'out') d.z -= SECOND.out; if (second === 'ahead') d.x += SECOND.ahead; docks.set(key, d); }
  const D = docks.get(key), c = Math.cos(plane.h), n = Math.sin(plane.h), dx = q.x - plane.x, dz = q.z - plane.z, lx = dx * c + dz * n, lz = dz * c - dx * n, side = Math.abs(lz - D.z) <= Math.abs(lz + D.z) ? 1 : -1;
  const maxDist = plane.type === 'heli' ? 12.5 : 9;
  if (Math.hypot(lx - D.x, lz - D.z * side) > maxDist || Math.cos(plane.h + D.h * side - q.h) < 0.5) return false;
  out.dx = plane.x + D.x * c - D.z * side * n; out.dz = plane.z + D.x * n + D.z * side * c; out.dh = plane.h + D.h * side; out.up = D.lift; return true;
}

/** the ramp workers at a plane, in its own frame: [x, z, turn] */
export const crewSpots = {
  bags: (bags) => [[bags.x + 1.2, bags.z + 2.2, -1.6], [bags.x - 1.4, bags.z + 3, 0.4]],
  pushback: (nose, spec) => [[nose + 1, spec.body.w + 3.5, 0]],
};

/* ---- driving near a plane: the sim drives its own simple lines, the picture keeps the big vehicles outside the model ---- */
const HEAD_ON = new Set(['stairs', 'catering', 'belt']);        // nose first to a door
const HALF = { fuel: [4.8, 1.3], bags: [12, 1.1], bus: [6.2, 1.55], catering: [4.6, 1.3], stairs: [5.7, 1.2] };        // half length and width
const FUEL_HIGH = 3.2, LOOK = [0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10], FADE = 12, STEP = 0.5;
const lerpAt = (list, z, i) => { let k = 1; while (k < list.length - 1 && list[k][0] < z) k++; const a = list[k - 1], b = list[k], f = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0] || 1))); return a[i] + (b[i] - a[i]) * f; };

/** is the fuel truck at plane-frame (lx, az = |lz|), half extents ex / ez, inside a wing, an engine or a propeller? */
export function inWing(s, lx, az, ex, ez) {
  for (const e of s.engines) {
    const r = e.prop ?? e.r;
    if (s.heli || e.rear || e.tailMount || az - ez > e.z + r || az + ez < e.z - r) continue;
    const front = s.gearX - (s.wing.X + lerpAt(s.wing.stations, e.z, 1) - e.ahead);
    if (lx - ex < front + 0.3 && lx + ex > front - e.len - 0.3) return true;
  }
  const W = s.wing.stations, tip = W[W.length - 1][0];
  for (let z = Math.max(s.body.w / 2, az - ez); z <= Math.min(tip, az + ez); z += STEP) {
    const chord = lerpAt(W, z, 2), front = s.gearX - s.wing.X - lerpAt(W, z, 1), under = s.body.cy + s.wing.y + (s.wing.high ? 0 : s.wing.dihedral * z) - s.wing.t[0] * chord / 2;
    if (under < FUEL_HIGH && lx - ex < front + 0.3 && lx + ex > front - chord - 0.3) return true;
  }
  return false;
}

/** where a driving or waiting vehicle is drawn next to `plane`, written into `out` = { x, z, h } */
export function clearPose(plane, kind, x, z, h, dockPose, out) {
  out.x = x; out.z = z; out.h = h;
  const size = HALF[kind]; if (!size) return out;
  const c = Math.cos(plane.h), n = Math.sin(plane.h), dx = x - plane.x, dz = z - plane.z;
  if (dx * dx + dz * dz > 75 * 75) return out;
  const s = TYPES[plane.type], turn = h - plane.h, across = Math.abs(Math.sin(turn)), along = Math.abs(Math.cos(turn)), ex = size[0] * along + size[1] * across, ez = size[0] * across + size[1] * along;
  let lx = dx * c + dz * n, lz = dz * c - dx * n;
  if (kind === 'fuel') {          // round the wing tip (or past the engines) instead of through them; it swings out early and comes back late
    const az = Math.abs(lz), last = s.span / 2 + ez + 1; let want = az;
    for (const d of LOOK) {
      if (!inWing(s, lx + d, az, ex, ez)) continue;
      let free = az; while (free < last && inWing(s, lx + d, free, ex, ez)) free += STEP;
      want = Math.max(want, az + (free - az) * (1 - Math.abs(d) / FADE));
    }
    lz = want * (lz < 0 ? -1 : 1);
  }
  if (HEAD_ON.has(kind)) {        // never deeper than where its front touches the door
    const side = lz < 0 ? -1 : 1, D = dockPose(plane.type, kind), mirrored = Math.abs(lz - D.z) <= Math.abs(lz + D.z) ? 1 : -1;
    const deep = Math.abs(D.z);
    if (Math.cos(turn - D.h * mirrored) > 0.4 && Math.abs(lx - D.x) < 9) {        // and lined up with the model's door, not the sim's
      lx = D.x + (lx - D.x) * Math.min(1, Math.max(0, (lz * side - deep) / 7)); if (lz * side < deep) lz = side * deep;
    }
  }
  const nose = s.gearX, near = Math.min(1, Math.max(0, (s.body.w / 2 + ez + 5 - Math.abs(lz)) / 4));
  if (near > 0 && across > 0.5 && lx > nose - 7 && lx - ex < nose + 0.4) lx += (nose + 0.4 + ex - lx) * near;        // crossing in front: round the nose
  out.x = plane.x + lx * c - lz * n; out.z = plane.z + lx * n + lz * c;
  return out;
}
