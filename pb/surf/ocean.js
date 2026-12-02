/* Surf Spot ocean model (pure: no THREE, no DOM). Physics, the other surfers, the effects and the water view all read the SAME surface.
 *
 * Waves: straight swell lines (crest parallel to x) travelling towards the beach (-z) at WAVE.speed. Each wave has a peel distance P:
 * the lip pitches first at the peak (x = WAVE.peakX) when the crest reaches WAVE.breakZ, then the break runs along +x at the reef
 * section's peel speed (and half as fast towards -x). How far a point of the crest is behind the break, d = P - distance, gives its
 * break state b: 0 open swell, 0.6 steep face, 1.0 the lip pitches, 1.3 an open barrel, 1.6 the lip lands, 2+ whitewater.
 * The cross-section of a wave is a curve of 13 control points (p forward towards the beach, y up; in units of the wave height) that is
 * interpolated between key shapes by b. The curve may fold over itself (the lip and the inside of the barrel), so the water surface is
 * a parametric sheet, not a height field: the water view draws it as a grid of (x column, profile row) and physics intersects it with
 * a vertical line ("the water under the board", "the lip over the head").
 */
import { WAVE, SWELL } from './config.js';
import { mulberry32, fbm, vnoise, sstep, lerp, clamp } from './noise.js';

export const NP = 13;
export const NSEG = NP - 1;
const KEY_B = [0, 0.6, 1.0, 1.3, 1.6, 2.0];
const KEYS = [
  [[-10, 0], [-6, 0.1], [-3.5, 0.45], [-1.6, 0.85], [0, 1], [0.8, 0.97], [1.4, 0.92], [1.9, 0.86], [2.5, 0.75], [3.6, 0.5], [5, 0.2], [7, 0.04], [10, 0]],
  [[-10, 0], [-6, 0.1], [-3.5, 0.42], [-1.6, 0.82], [0, 1.05], [0.5, 1.07], [0.85, 1.03], [1.1, 0.96], [1.35, 0.82], [1.85, 0.5], [2.8, 0.18], [4.4, 0.03], [10, 0]],
  [[-10, 0], [-6, 0.1], [-3.4, 0.42], [-1.5, 0.86], [0, 1.14], [1.05, 1.19], [1.8, 1.0], [1.4, 0.95], [0.95, 0.85], [1.05, 0.5], [2.1, 0.15], [4, 0.03], [10, 0]],
  [[-10, 0], [-6, 0.1], [-3.3, 0.45], [-1.4, 0.94], [0.1, 1.27], [1.95, 1.24], [3.25, 0.42], [2.6, 0.84], [1.15, 1.1], [0.3, 0.6], [1.6, 0.12], [3.9, 0.02], [10, 0]],
  [[-10, 0], [-6, 0.1], [-3.2, 0.45], [-1.3, 0.86], [0, 1.08], [1.9, 1.0], [3.45, 0.05], [2.9, 0.32], [1.2, 0.82], [0.3, 0.44], [1.55, 0.1], [3.9, 0.02], [10, 0]],
  [[-10, 0], [-6, 0.05], [-3, 0.17], [-1.1, 0.38], [0.5, 0.52], [1.2, 0.53], [1.75, 0.46], [1.95, 0.41], [2.15, 0.35], [2.45, 0.26], [2.95, 0.13], [3.9, 0.03], [10, 0]],
].map((key) => Float64Array.from(key.flat()));

/** Physics polyline: samples per segment (52 points). */
const PHYS_COUNTS = [2, 2, 3, 4, 6, 6, 4, 6, 6, 6, 4, 2];
export const HERO_COUNTS = [2, 2, 3, 4, 6, 6, 4, 6, 6, 6, 4, 2];          // 51 rows + 1 (the water view scales these to its row budget)

/* ------------------------------------------------------------------ swell */

/** The gentle open-ocean swell (keep SWELL_GLSL in water-view.js in step). */
export function swellAt(x, z, t, amp) {
  let y = 0;
  for (let i = 0; i < SWELL.length; i++) {
    const s = SWELL[i];
    y += s[0] * Math.sin(s[1] * x + s[2] * z - s[3] * t + s[4]);
  }
  return y * amp;
}

/* ------------------------------------------------------------------ seabed */

/** The reef, the lagoon and the beach: y of the ground (negative under water). Baked once into the seabed texture and mesh. */
export function seabedY(x, z) {
  const n = fbm(x * 0.021, z * 0.021, 4), n2 = vnoise(x * 0.11, z * 0.11);
  const deep = lerp(-26, -14, sstep(420, 90, z));
  const reefX = sstep(-175, -95, x) * sstep(WAVE.endX + 75, WAVE.endX + 15, x);
  const shelf = sstep(75, 12, z);
  const reefTop = -2.5 + (n - 0.5) * 2.2 + (n2 - 0.5) * 0.7;
  let y = lerp(deep, reefTop, shelf * reefX);
  const channel = lerp(-11, -6, sstep(20, -150, z)) + (n - 0.5) * 2;
  y = lerp(lerp(deep, channel, sstep(80, 0, z)), y, reefX);
  const lagoon = sstep(-105, -150, z);
  y = lerp(y, -3.4 + (n - 0.5) * 1.6, lagoon * 0.9);
  // the beach: from 1 m under water to dry sand, then the dunes
  const beach = (WAVE.beachZ - z) * 0.075 + (n - 0.5) * 0.4;
  y = Math.max(y, beach);
  if (z < WAVE.beachZ - 34) y += (WAVE.beachZ - 34 - z) * 0.12 * (0.6 + n);
  return y;
}

/** 0..1 coral cover (dark patches on the reef), for the painted seabed texture. */
export function coralAt(x, z) {
  const y = seabedY(x, z);
  if (y > -0.6) return 0;
  const n = fbm(x * 0.06 + 31, z * 0.06 - 7, 4);
  const onReef = sstep(-7, -2.8, y);
  return clamp((n - 0.42) * 3.2, 0, 1) * onReef;
}

/* ------------------------------------------------------------------ waves */

function sectionAt(x) {
  const s = WAVE.sections;
  let pick = s[0];
  for (let i = 0; i < s.length; i++) if (x >= s[i][0]) pick = s[i];
  return pick;
}

/** d -> b (see the header). hf = hollowness: the barrel lasts longer on a hollow section. */
export function breakOf(d, hf) {
  if (d <= -70) return 0;
  if (d < -20) return 0.6 * sstep(-70, -20, d);
  if (d < 0) return 0.6 + 0.4 * ((d + 20) / 20);
  const l1 = 7 * hf, l2 = 13.5 * hf, l3 = l2 + 9;
  if (d < l1) return 1 + 0.3 * (d / l1);
  if (d < l2) return 1.3 + 0.3 * ((d - l1) / (l2 - l1));
  if (d < l3) return 1.6 + 0.4 * ((d - l2) / (l3 - l2));
  return 2 + (d - l3) / 85;
}

export function createOcean({ seed = 7, swellAmp = 1 } = {}) {
  const rnd = mulberry32(seed);
  const travel = (WAVE.spawnZ - WAVE.breakZ) / WAVE.speed;     // s from birth to the break
  const st = { time: 0, nextT: 0, pattern: 0, ids: 0, swellAmp, frame: 0 };
  const waves = [];

  function newWave(arrival) {
    const inSet = st.pattern % 3;
    const big = inSet === 1 ? 0.18 : inSet === 2 ? 0.08 : 0;
    const H = lerp(WAVE.heightMin, WAVE.heightMax, clamp(rnd() * 0.8 + big, 0, 1));
    return { id: ++st.ids, T: arrival, zc: 0, H, L: H, vm: 0.94 + rnd() * 0.12, P: 0, Pmax: WAVE.endX - WAVE.peakX + 55, broken: false };
  }
  function nextInterval() {
    const base = WAVE.intervals[st.pattern % WAVE.intervals.length];
    st.pattern++;
    return base * (0.92 + rnd() * 0.16);
  }
  function advanceP(w, dt) {
    const tau = st.time - w.T;
    const v0 = sectionAt(WAVE.peakX)[1] * w.vm;
    if (tau <= 0) { w.P = v0 * tau; return; }
    if (w.P < 0) w.P = 0;
    let left = dt;
    while (left > 1e-6) {           // sub-steps so a long frame (or the pre-roll) integrates the sections properly
      const h = Math.min(left, 0.1);
      w.P = Math.min(w.Pmax, w.P + sectionAt(WAVE.peakX + w.P)[1] * w.vm * h);
      left -= h;
    }
  }

  function step(dt) {
    st.time += dt;
    st.frame++;
    for (const w of waves) {
      w.zc = WAVE.breakZ + WAVE.speed * (w.T - st.time);
      advanceP(w, dt);
    }
    for (let i = waves.length - 1; i >= 0; i--) if (waves[i].zc < WAVE.removeZ) waves.splice(i, 1);
    while (st.nextT - st.time <= travel) {
      const w = newWave(st.nextT);
      w.zc = WAVE.breakZ + WAVE.speed * (w.T - st.time);
      advanceP(w, 0);
      waves.push(w);
      st.nextT += nextInterval();
    }
    cache.clear();
  }

  /** Fill the ocean at start: waves already on their way and some already broken towards the beach. */
  function prime(firstArrivalIn = 10, quiet = 14) {
    waves.length = 0;
    const arrivals = [];
    let back = st.time + firstArrivalIn;
    for (;;) {                                   // older waves (already on their way, some already broken); none broke in the last `quiet` s
      back -= WAVE.intervals[arrivals.length % 3] * (0.95 + rnd() * 0.1);
      if (!arrivals.length) back = Math.min(back, st.time - quiet);
      if (WAVE.breakZ + WAVE.speed * (back - st.time) < WAVE.removeZ + 10) break;
      arrivals.unshift(back);
    }
    for (const arrival of arrivals) {
      const w = newWave(arrival);
      w.zc = WAVE.breakZ + WAVE.speed * (arrival - st.time);
      const tau = st.time - arrival;
      if (tau <= 0) advanceP(w, 0);
      else {
        w.P = 0;
        for (let left = tau; left > 0; left -= 0.1) w.P = Math.min(w.Pmax, w.P + sectionAt(WAVE.peakX + w.P)[1] * w.vm * Math.min(0.1, left));
      }
      waves.push(w);
    }
    st.nextT = st.time + firstArrivalIn;
    step(0);
  }

  /* -------- break state and profile of one wave at one x -------- */

  /** b, hollowness and the height of wave w at x. Writes into out = { b, hf, h, e }. */
  function stateAt(w, x, out) {
    const dist = x >= WAVE.peakX ? x - WAVE.peakX : (WAVE.peakX - x) * WAVE.leftPeel;
    let d = w.P - dist - Math.max(0, x - WAVE.endX) * 3;
    const hf = x >= WAVE.peakX ? sectionAt(x)[2] : 0.55;
    const b = breakOf(d, hf);
    let ax = 1;
    if (x < -50) ax = lerp(1, 0.42, sstep(-50, -175, x));
    else if (x > WAVE.endX) ax = lerp(1, 0.5, sstep(WAVE.endX, WAVE.endX + 110, x));
    const az = lerp(0.52, 1, sstep(WAVE.spawnZ, 70, w.zc)) * (1 - 0.8 * sstep(-140, WAVE.beachZ, w.zc));
    const e = b > 2 ? Math.min(1, b - 2) : 0;
    out.b = b; out.hf = hf; out.e = e;
    out.h = w.H * ax * az * (1 - 0.5 * e);
    return out;
  }

  /** The 13 control points of wave w at x, in metres: out[2k] = p (forward, towards the beach), out[2k+1] = y. Returns b. */
  const tmpState = { b: 0, hf: 1, h: 0, e: 0 };
  function controlPoints(w, x, out, stateOut = tmpState) {
    stateAt(w, x, stateOut);
    const b = stateOut.b;
    let i = 0, t = 0;
    if (b >= KEY_B[KEY_B.length - 1]) { i = KEY_B.length - 2; t = 1; }
    else { while (i < KEY_B.length - 2 && b >= KEY_B[i + 1]) i++; t = (b - KEY_B[i]) / (KEY_B[i + 1] - KEY_B[i]); t = t * t * (3 - 2 * t); }
    const A = KEYS[i], B = KEYS[i + 1], L = w.L, h = stateOut.h;
    const shift = stateOut.e * 1.6;                     // the bore keeps moving ahead of the old crest line
    for (let k = 0; k < NP; k++) {
      out[2 * k] = (A[2 * k] + (B[2 * k] - A[2 * k]) * t + (k > 0 && k < NP - 1 ? shift : 0)) * L;
      out[2 * k + 1] = (A[2 * k + 1] + (B[2 * k + 1] - A[2 * k + 1]) * t) * h;
    }
    return b;
  }

  /* -------- the surface under a point (physics) -------- */

  const cache = new Map();
  const PHYS_N = PHYS_COUNTS.reduce((a, c) => a + c, 0) + 1;
  function polyline(w, x) {
    const xq = Math.round(x * 4);
    const key = w.id * 100000 + xq;
    let entry = cache.get(key);
    if (entry) return entry;
    const cp = new Float64Array(26), st2 = { b: 0, hf: 1, h: 0, e: 0 };
    controlPoints(w, xq / 4, cp, st2);
    const pts = new Float64Array(PHYS_N * 2);
    const knots = new Float64Array(NSEG * 4);
    prepKnots(cp, knots);
    let n = 0;
    for (let s = 0; s < NSEG; s++) {
      const c = PHYS_COUNTS[s];
      for (let k = 0; k < c; k++) { evalCR(cp, knots, s, k / c, pts, n); n++; }
    }
    pts[2 * n] = cp[24]; pts[2 * n + 1] = cp[25]; n++;
    entry = { pts, n, b: st2.b, h: st2.h, e: st2.e, crestY: cp[9], cp };
    cache.set(key, entry);
    return entry;
  }

  function waveAt(z) {
    for (const w of waves) if (z <= w.zc + 10 * w.L && z >= w.zc - 10 * w.L) return w;
    return null;
  }

  /**
   * The water surface under (x, z) for something at height refY: the highest upward-facing water at or below refY + 0.7.
   * out: y, gx, gz (height gradient), gap (m of air up to the next water above: the lip; Infinity when open sky), b, w (the wave or null),
   * p (forward position on the profile in m, 0 = crest), s (profile index 0..12), crestY, h.
   */
  function sample(x, z, refY, out) {
    const t = st.time, amp = st.swellAmp;
    const base = swellAt(x, z, t, amp);
    out.w = null; out.b = 0; out.p = 0; out.s = -1; out.gap = Infinity; out.crestY = 0; out.h = 0; out.e = 0;
    const w = waveAt(z);
    if (!w) {
      out.y = base;
      const e = 0.5;
      out.gx = (swellAt(x + e, z, t, amp) - swellAt(x - e, z, t, amp)) / (2 * e);
      out.gz = (swellAt(x, z + e, t, amp) - swellAt(x, z - e, t, amp)) / (2 * e);
      return out;
    }
    const pl = polyline(w, x);
    const hit = intersect(pl, w, z, refY - base);
    out.w = w; out.b = pl.b; out.h = pl.h; out.e = pl.e; out.crestY = pl.crestY + base;
    out.y = hit.y + base; out.p = hit.p; out.s = hit.s; out.gap = hit.gap;
    // dy/dz from the segment; dy/dx from a neighbour column (same layer)
    out.gz = hit.dydz;
    const pl2 = polyline(w, x + 0.5);
    const hit2 = intersect(pl2, w, z, hit.y + 0.05);
    out.gx = clamp((hit2.y - hit.y) / 0.5, -3, 3);
    const e = 0.5;
    out.gx += (swellAt(x + e, z, t, amp) - swellAt(x - e, z, t, amp)) / (2 * e);
    out.gz += (swellAt(x, z + e, t, amp) - swellAt(x, z - e, t, amp)) / (2 * e);
    return out;
  }

  const hitTmp = { y: 0, p: 0, s: 0, gap: Infinity, dydz: 0 };
  function intersect(pl, w, z, refY) {
    const p = (w.zc - z);                  // forward position (m) of the query point on this wave's profile
    const pts = pl.pts;
    let bestY = -Infinity, bestP = 0, bestS = 0, bestSlope = 0;
    let lowY = Infinity, lowP = 0, lowS = 0, lowSlope = 0;
    const ys = [];
    for (let k = 0; k < pl.n - 1; k++) {
      const p0 = pts[2 * k], p1 = pts[2 * k + 2];
      if ((p < p0 && p < p1) || (p > p0 && p > p1) || p0 === p1) continue;
      const u = (p - p0) / (p1 - p0);
      const y = pts[2 * k + 1] + (pts[2 * k + 3] - pts[2 * k + 1]) * u;
      const up = p1 > p0;
      ys.push(y);
      // dy/dz: z = zc - p, so dy/dz = -dy/dp
      const slope = -(pts[2 * k + 3] - pts[2 * k + 1]) / (p1 - p0);
      if (up && y <= refY + 0.7 && y > bestY) { bestY = y; bestP = p; bestS = segIndexOf(k + u); bestSlope = slope; }
      if (up && y < lowY) { lowY = y; lowP = p; lowS = segIndexOf(k + u); lowSlope = slope; }
    }
    if (bestY === -Infinity) { bestY = lowY === Infinity ? 0 : lowY; bestP = lowP; bestS = lowS; bestSlope = lowSlope; }
    let gap = Infinity;
    for (const y of ys) if (y > bestY + 0.05 && y - bestY < gap) gap = y - bestY;
    hitTmp.y = bestY; hitTmp.p = bestP; hitTmp.s = bestS; hitTmp.gap = gap; hitTmp.dydz = clamp(bestSlope, -4, 4);
    return hitTmp;
  }

  return {
    waves, st, WAVE,
    get time() { return st.time; },
    setSwell(a) { st.swellAmp = a; },
    step, prime, sample, stateAt, controlPoints, waveAt,
    /** Seconds until the next wave reaches the break (for the HUD), and that wave. */
    nextArrival() {
      let best = null;
      for (const w of waves) if (w.T >= st.time - 0.5 && (!best || w.T < best.T)) best = w;
      return best ? { wave: best, in: best.T - st.time } : null;
    },
    /** The waves breaking at x now (the peel point and b there), newest first. */
    peelX(w) { return WAVE.peakX + Math.max(0, w.P); },
    /** Test hook: make the next unbroken wave arrive at the break in `sec` seconds (shifts every later wave too). */
    scheduleNext(sec) {
      const nxt = this.nextArrival();
      if (!nxt) return;
      const shift = (st.time + sec) - nxt.wave.T;
      for (const w of waves) if (w.T >= nxt.wave.T) { w.T += shift; w.zc = WAVE.breakZ + WAVE.speed * (w.T - st.time); advanceP(w, 0); }
      st.nextT += shift;
      cache.clear();
    },
  };
}

/* ------------------------------------------------------------------ centripetal Catmull-Rom over the 13 control points */

const PHYS_INDEX = (() => {        // physics sample index -> profile index (segment + u)
  const out = [];
  PHYS_COUNTS.forEach((c, s) => { for (let k = 0; k < c; k++) out.push(s + k / c); });
  out.push(NSEG);
  return out;
})();
function segIndexOf(i) {
  const lo = Math.floor(i), f = i - lo;
  const a = PHYS_INDEX[Math.min(lo, PHYS_INDEX.length - 1)], b = PHYS_INDEX[Math.min(lo + 1, PHYS_INDEX.length - 1)];
  return a + (b - a) * f;
}

function px(cp, k) { return k < 0 ? 2 * cp[0] - cp[2] : k > NP - 1 ? 2 * cp[24] - cp[22] : cp[2 * k]; }
function py(cp, k) { return k < 0 ? 2 * cp[1] - cp[3] : k > NP - 1 ? 2 * cp[25] - cp[23] : cp[2 * k + 1]; }

/** Knot intervals (centripetal: square root of the chord) of every segment: knots[4s..4s+3] = t0..t3. */
export function prepKnots(cp, knots) {
  for (let s = 0; s < NSEG; s++) {
    let t = 0;
    knots[4 * s] = 0;
    for (let j = 0; j < 3; j++) {
      const ax = px(cp, s - 1 + j), ay = py(cp, s - 1 + j), bx = px(cp, s + j), by = py(cp, s + j);
      t += Math.sqrt(Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))) + 1e-4;
      knots[4 * s + j + 1] = t;
    }
  }
}

/** Point at u (0..1) of segment s; written to out[2n], out[2n+1]. */
export function evalCR(cp, knots, s, u, out, n) {
  const t0 = knots[4 * s], t1 = knots[4 * s + 1], t2 = knots[4 * s + 2], t3 = knots[4 * s + 3];
  const t = t1 + (t2 - t1) * u;
  const p0x = px(cp, s - 1), p0y = py(cp, s - 1), p1x = px(cp, s), p1y = py(cp, s), p2x = px(cp, s + 1), p2y = py(cp, s + 1), p3x = px(cp, s + 2), p3y = py(cp, s + 2);
  const a1 = (t1 - t) / (t1 - t0), b1 = (t - t0) / (t1 - t0);
  const a2 = (t2 - t) / (t2 - t1), b2 = (t - t1) / (t2 - t1);
  const a3 = (t3 - t) / (t3 - t2), b3 = (t - t2) / (t3 - t2);
  const A1x = a1 * p0x + b1 * p1x, A1y = a1 * p0y + b1 * p1y;
  const A2x = a2 * p1x + b2 * p2x, A2y = a2 * p1y + b2 * p2y;
  const A3x = a3 * p2x + b3 * p3x, A3y = a3 * p2y + b3 * p3y;
  const c1 = (t2 - t) / (t2 - t0), d1 = (t - t0) / (t2 - t0);
  const c2 = (t3 - t) / (t3 - t1), d2 = (t - t1) / (t3 - t1);
  const B1x = c1 * A1x + d1 * A2x, B1y = c1 * A1y + d1 * A2y;
  const B2x = c2 * A2x + d2 * A3x, B2y = c2 * A2y + d2 * A3y;
  out[2 * n] = a2 * B1x + b2 * B2x;
  out[2 * n + 1] = a2 * B1y + b2 * B2y;
}
