// A track is a line of poses every STEP metres: ground tracks carry a heading and a speed limit, air tracks also a height.
import { roundPath, SIZES } from "../airport.js";

export const STEP = 5;
const SIDE_GRIP = 9;        // m/s^2 sideways in a taxi turn (smooth ~0.017 rad/step max)
const TAXI_BRAKE = 3.8;
export const TAXI_SPEED = 42, APRON_SPEED = 26, EXIT_SPEED = 48, PUSH_SPEED = 8, MIN_TURN_SPEED = 7;
const APRON_Z = -292;         // north of this line is apron

const wrap = angle => angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
export { wrap };

function headings(points, reverse) {
  const n = points.length, h = new Float64Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    const raw = Math.atan2(b.z - a.z, b.x - a.x) + (reverse ? Math.PI : 0);
    h[i] = i === 0 ? wrap(raw) : last + wrap(raw - last);   // unwrapped, so sampling can interpolate
    last = h[i];
  }
  return h;
}

function speedLimits(points, h, cap, brake) {
  const n = points.length, v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const bend = Math.abs(h[b] - h[a]) / ((b - a) * STEP || 1);
    const base = typeof cap === "function" ? cap(points[i]) : cap;
    v[i] = Math.min(base, Math.max(MIN_TURN_SPEED, bend > 1e-4 ? Math.sqrt(SIDE_GRIP / bend) : base));
    if (base < MIN_TURN_SPEED) v[i] = base;
  }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * STEP));
  return v;
}

const taxiCap = point => point.z < APRON_Z ? APRON_SPEED : point.z > -62 ? EXIT_SPEED : TAXI_SPEED;

/** Rough points -> ground track. `reverse`: the plane is pushed tail first along it. */
export function groundTrack(rough, { reverse = false, cap = reverse ? PUSH_SPEED : taxiCap, turn } = {}) {
  const points = roundPath(rough, STEP, turn);
  const h = headings(points, reverse);
  return pack(points, h, speedLimits(points, h, cap, reverse ? 1.5 : TAXI_BRAKE), null);
}

function pack(points, h, v, y) {
  const n = points.length, x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = points[i].x; z[i] = points[i].z; }
  return { n, x, z, h, v, y, length: (n - 1) * STEP, boxes: null };
}

/** Second track starts where the first one ends; the plane stops in between (push-back, then taxi). */
export function joinTracks(a, b) {
  const shift = Math.PI * 2 * Math.round((a.h[a.n - 1] - b.h[0]) / (Math.PI * 2));
  const join = (p, q) => { const out = new Float64Array(a.n + b.n - 1); out.set(p); out.set(q.subarray(1), a.n); return out; };
  const result = { n: a.n + b.n - 1, x: join(a.x, b.x), z: join(a.z, b.z), h: join(a.h, b.h.map(value => value + shift)), v: join(a.v, b.v), y: null, length: 0, boxes: null };
  result.length = (result.n - 1) * STEP;
  result.v[a.n - 1] = 0.4;
  for (let i = a.n - 2; i >= 0; i--) result.v[i] = Math.min(result.v[i], Math.sqrt(result.v[i + 1] ** 2 + 2 * 1.2 * STEP));
  return result;
}

/** Air track: rough points with wide turns; `height(fromStart, toEnd)` gives y in metres. */
export function airTrack(rough, turn, height) {
  const points = roundPath(rough, STEP, turn), n = points.length, y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = height(i * STEP, (n - 1 - i) * STEP);
  return pack(points, headings(points, false), null, y);
}

export function sample(track, s, out) {
  const f = Math.max(0, Math.min(track.n - 1.0001, s / STEP)), i = Math.floor(f), t = f - i;
  out.x = track.x[i] + (track.x[i + 1] - track.x[i]) * t;
  out.z = track.z[i] + (track.z[i + 1] - track.z[i]) * t;
  out.h = track.h[i] + (track.h[i + 1] - track.h[i]) * t;
  if (track.y) out.y = track.y[i] + (track.y[i + 1] - track.y[i]) * t;
  return out;
}
export function limitAt(track, s) {
  const f = Math.max(0, Math.min(track.n - 1.0001, s / STEP)), i = Math.floor(f);
  return track.v[i] + (track.v[i + 1] - track.v[i]) * (f - i);
}

// ---- shapes: a plane is two boxes, body and wing ----
const CHORD = { S: 2, M: 3, L: 6, XL: 7 };
/** Overlap of two planes given as (x, z, h, size). `grow` widens the first one, `ahead` stretches it along its body. */
export function planesOverlap(ax, az, ah, aSize, bx, bz, bh, bSize, grow = 0, ahead = 0) {
  const A = SIZES[aSize], B = SIZES[bSize], dx = bx - ax, dz = bz - az;
  const reach = Math.max(A.nose, A.tail, A.half) + Math.max(B.nose, B.tail, B.half) + grow + ahead + 3;
  if (dx * dx + dz * dz > reach * reach) return false;
  const ca = Math.cos(ah), sa = Math.sin(ah), cb = Math.cos(bh), sb = Math.sin(bh);
  for (let i = 0; i < 2; i++) {
    const am = i ? 0 : (A.nose - A.tail) / 2, ae = (i ? CHORD[aSize] : (A.nose + A.tail) / 2) + grow + ahead, aw = (i ? A.half : A.body) + grow;
    const acx = ax + ca * am, acz = az + sa * am;
    for (let j = 0; j < 2; j++) {
      const bm = j ? 0 : (B.nose - B.tail) / 2, be = j ? CHORD[bSize] : (B.nose + B.tail) / 2, bw = j ? B.half : B.body;
      if (boxesOverlap(bx + cb * bm - acx, bz + sb * bm - acz, ca, sa, ae, aw, cb, sb, be, bw)) return true;
    }
  }
  return false;
}
function boxesOverlap(dx, dz, ca, sa, ae, aw, cb, sb, be, bw) {
  const c = Math.abs(ca * cb + sa * sb), s = Math.abs(ca * sb - sa * cb);
  if (Math.abs(dx * ca + dz * sa) > ae + be * c + bw * s) return false;
  if (Math.abs(dz * ca - dx * sa) > aw + be * s + bw * c) return false;
  if (Math.abs(dx * cb + dz * sb) > be + ae * c + aw * s) return false;
  return Math.abs(dz * cb - dx * sb) <= bw + ae * s + aw * c;
}
