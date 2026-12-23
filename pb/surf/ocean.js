/* Surf Spot ocean model (pure: no THREE, no DOM). Physics, the other surfers, the effects and the water view all read the SAME surface.
 *
 * Waves: straight swell lines (crest parallel to x) travelling towards the beach (-z) at WAVE.speed. Each wave has a peel distance P:
 * the lip pitches first at the peak (x = WAVE.peakX) when the crest reaches WAVE.breakZ, then the break runs along +x at the reef
 * section's peel speed (and half as fast towards -x). How far a point of the crest is behind the break, d = P - distance, gives its
 * break state b: 0 open swell, 0.6 steep face, 1.0 the lip pitches, 1.3 an open barrel, 1.6 the lip lands, 2+ whitewater.
 * The cross-section of a wave is a curve of 18 control points (p forward towards the beach, y up; in units of the wave height) that is
 * interpolated between key shapes by b. The curve may fold over itself (the lip and the inside of the barrel), so the water surface is
 * a parametric sheet, not a height field: the water view draws it as a grid of (x column, profile row) and physics intersects it with
 * a vertical line ("the water under the board", "the lip over the head").
 */
import { WAVE, SWELL } from './config.js';
import { mulberry32, fbm, vnoise, sstep, lerp, clamp } from './noise.js';

export const NP = 18;
export const NSEG = NP - 1;
/* Key cross-sections (p, y in units of the wave's length scale L and height h). The 18 points keep the same role in every key so the
 * shapes morph sensibly: 0-3 the back of the wave, 4 the back of the crest, 5 the top, 6-7 the outside of the lip, 8 the lip's tip,
 * 9-10 the inside of the lip, 11 the roof of the tube, 12 the upper back wall (overhanging), 13 the back wall, 14-15 the floor of the
 * tube (the bottom of the face), 16-17 the flat water in front. On the unbroken swell 4-15 simply lie along the front of the wave. */
export const KEY_B = [0, 0.6, 0.85, 1.0, 1.15, 1.3, 1.6, 1.8, 2.0];
export const KEYS = [
  // open swell
  [[-10, 0], [-6, 0.1], [-3.5, 0.45], [-1.6, 0.85], [-0.76, 0.95], [-0.11, 1], [0.54, 0.99], [1.19, 0.94], [1.82, 0.87], [2.42, 0.77], [2.99, 0.64], [3.56, 0.51], [4.13, 0.38], [4.7, 0.25], [5.31, 0.16], [5.95, 0.1], [7, 0.04], [10, 0]],
  // a steep face, the crest starts to feather
  [[-10, 0], [-6, 0.1], [-3.5, 0.42], [-1.6, 0.84], [-0.7, 0.98], [-0.15, 1.06], [0.3, 1.1], [0.62, 1.06], [0.8, 0.98], [0.82, 0.91], [0.85, 0.8], [0.92, 0.66], [1.04, 0.5], [1.24, 0.33], [1.55, 0.19], [2.0, 0.09], [3.2, 0.03], [10, 0]],
  // the lip leaves the crest: a short hook on top of a near-vertical face
  [[-10, 0], [-6, 0.1], [-3.45, 0.43], [-1.55, 0.87], [-0.45, 1.12], [0.15, 1.23], [0.6, 1.24], [0.9, 1.18], [0.99, 1.1], [0.92, 1.07], [0.86, 1.03], [0.8, 0.97], [0.74, 0.86], [0.72, 0.68], [0.85, 0.4], [1.15, 0.15], [2.8, 0.03], [10, 0]],
  // the lip pitches: a hook thrown forward over a vertical face
  [[-10, 0], [-6, 0.1], [-3.4, 0.43], [-1.5, 0.88], [-0.35, 1.15], [0.35, 1.28], [1.0, 1.24], [1.4, 1.06], [1.5, 0.86], [1.41, 0.93], [1.13, 1.06], [0.68, 1.12], [0.3, 1.0], [0.13, 0.74], [0.24, 0.4], [0.8, 0.12], [2.6, 0.03], [10, 0]],
  // the lip falls: a curtain reaching far out (its tip draws the round mouth of the tube along the wave)
  [[-10, 0], [-6, 0.1], [-3.35, 0.44], [-1.45, 0.91], [-0.32, 1.18], [0.45, 1.3], [1.2, 1.2], [1.68, 0.82], [1.76, 0.42], [1.66, 0.61], [1.37, 0.92], [0.8, 1.1], [0.36, 0.96], [0.22, 0.6], [0.4, 0.22], [0.92, 0.09], [2.6, 0.03], [10, 0]],
  // the barrel: the lip has landed in the trough, a round tube (inside ~1 h high and ~1 L wide)
  [[-10, 0], [-6, 0.1], [-3.3, 0.45], [-1.4, 0.94], [-0.3, 1.2], [0.55, 1.31], [1.32, 1.12], [1.66, 0.58], [1.58, 0.02], [1.56, 0.38], [1.39, 0.8], [0.88, 1.08], [0.42, 0.92], [0.33, 0.5], [0.52, 0.16], [1.0, 0.07], [2.6, 0.03], [10, 0]],
  // the tube closes: the lip lands further out, the tube is lower and full of whitewater
  [[-10, 0], [-6, 0.1], [-3.2, 0.44], [-1.3, 0.86], [-0.3, 1.04], [0.5, 1.08], [1.4, 0.86], [1.88, 0.36], [1.92, 0.03], [1.81, 0.22], [1.53, 0.52], [1.0, 0.76], [0.56, 0.62], [0.42, 0.36], [0.6, 0.15], [1.1, 0.08], [3.2, 0.03], [10, 0]],
  // the tube has collapsed: a pile of whitewater, the last air pocket squashed flat at the bottom
  [[-10, 0], [-6, 0.08], [-3.1, 0.32], [-1.2, 0.66], [-0.3, 0.8], [0.4, 0.86], [1.2, 0.75], [1.85, 0.42], [2.1, 0.07], [1.9, 0.12], [1.6, 0.19], [1.25, 0.22], [0.95, 0.19], [0.88, 0.12], [1.12, 0.07], [1.6, 0.05], [3.4, 0.03], [10, 0]],
  // whitewater: a foaming bore
  [[-10, 0], [-6, 0.05], [-3, 0.17], [-1.1, 0.38], [-0.25, 0.46], [0.3, 0.51], [0.95, 0.54], [1.6, 0.52], [2.0, 0.44], [2.14, 0.35], [2.24, 0.26], [2.34, 0.18], [2.44, 0.12], [2.56, 0.08], [2.75, 0.05], [3.1, 0.04], [3.9, 0.03], [10, 0]],
].map((key) => Float64Array.from(key.flat()));

/** Physics polyline: samples per segment (48 + 1 points). */
const PHYS_COUNTS = [2, 2, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 3, 4, 2];
/** Rows per segment of the hero wave in the water view (scaled to the level's row budget): most where the lip curls. */
export const HERO_COUNTS = [2, 2, 3, 3, 4, 5, 5, 4, 3, 4, 5, 5, 4, 4, 4, 5, 2];
export const HERO_SUM = HERO_COUNTS.reduce((a, c) => a + c, 0);

/** The normalised key shape at break state b (smoothstep between the two neighbouring keys): out[2k] = p, out[2k+1] = y. */
export function keyShape(b, out) {
  let i = 0, t = 0;
  if (b >= KEY_B[KEY_B.length - 1]) { i = KEY_B.length - 2; t = 1; }
  else { while (i < KEY_B.length - 2 && b >= KEY_B[i + 1]) i++; t = (b - KEY_B[i]) / (KEY_B[i + 1] - KEY_B[i]); t = t * t * (3 - 2 * t); }
  const A = KEYS[i], B = KEYS[i + 1];
  for (let k = 0; k < 2 * NP; k++) out[k] = A[k] + (B[k] - A[k]) * t;
  return out;
}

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

/** Where the face ends at the top, as a profile index: on the open swell the crest itself (5), on a steep wave the edge of the lip (8).
 * A board on a smaller index stands on the flat top, on the back of the wave or on a thrown lip: the wave has nothing more to give there. */
export const edgeIndex = (b) => 5 + 3 * sstep(0.2, 0.6, b);

export function createOcean({ seed = 7, swellAmp = 1 } = {}) {
  const rnd = mulberry32(seed);
  const travel = (WAVE.spawnZ - WAVE.breakZ) / WAVE.speed;     // s from birth to the break
  const st = { time: 0, nextT: 0, pattern: 0, ids: 0, swellAmp, frame: 0, holdZ: Infinity };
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
  /** The curl surges and backs off around the section's speed (each wave its own phase): the pocket drifts, the surfer has to
   * pump / stall to stay in it. tau = s since the wave started to break. */
  const wobble = (w, tau) => 1 + WAVE.peelWobble * Math.sin(tau * WAVE.peelWobbleW + w.id * 2.39996) * Math.min(1, tau / 2);
  function advanceP(w, dt) {
    const tau = st.time - w.T;
    const v0 = sectionAt(WAVE.peakX)[1] * w.vm;
    if (tau <= 0) { w.P = v0 * tau; return; }
    if (w.P < 0) w.P = 0;
    if (w.P === 0 && w.zc > st.holdZ) return;
    let left = dt;
    while (left > 1e-6) {           // sub-steps so a long frame (or the pre-roll) integrates the sections properly
      const h = Math.min(left, 0.1);
      w.P = Math.min(w.Pmax, w.P + sectionAt(WAVE.peakX + w.P)[1] * w.vm * wobble(w, tau - left) * h);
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
        for (let left = tau; left > 0; left -= 0.1) w.P = Math.min(w.Pmax, w.P + sectionAt(WAVE.peakX + w.P)[1] * w.vm * wobble(w, tau - left) * Math.min(0.1, left));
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
  const keyTmp = new Float64Array(2 * NP);
  function controlPoints(w, x, out, stateOut = tmpState) {
    stateAt(w, x, stateOut);
    const b = stateOut.b;
    keyShape(b, keyTmp);
    const L = w.L, h = stateOut.h;
    const shift = stateOut.e * 1.6;                     // the bore keeps moving ahead of the old crest line
    for (let k = 0; k < NP; k++) {
      out[2 * k] = (keyTmp[2 * k] + (k > 0 && k < NP - 1 ? shift : 0)) * L;
      out[2 * k + 1] = keyTmp[2 * k + 1] * h;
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
    const cp = new Float64Array(2 * NP), st2 = { b: 0, hf: 1, h: 0, e: 0 };
    controlPoints(w, xq / 4, cp, st2);
    const pts = new Float64Array(PHYS_N * 2);
    const knots = new Float64Array(NSEG * 4);
    prepKnots(cp, knots);
    let n = 0;
    for (let s = 0; s < NSEG; s++) {
      const c = PHYS_COUNTS[s];
      for (let k = 0; k < c; k++) { evalCR(cp, knots, s, k / c, pts, n); n++; }
    }
    pts[2 * n] = cp[2 * NP - 2]; pts[2 * n + 1] = cp[2 * NP - 1]; n++;
    const ei = edgeIndex(st2.b), ek = Math.floor(ei);
    entry = { pts, n, b: st2.b, h: st2.h, e: st2.e, crestY: Math.max(cp[9], cp[11]), edgeP: lerp(cp[2 * ek], cp[2 * ek + 2], ei - ek), cp };
    cache.set(key, entry);
    return entry;
  }

  function waveAt(z) {
    let best = null, dist = Infinity;      // (the nearest: of two close waves the one that is drawn there)
    for (const w of waves) { const d = Math.abs(z - w.zc); if (d <= 10 * w.L && d < dist) { best = w; dist = d; } }
    return best;
  }

  /**
   * The water surface under (x, z) for something at height refY: the highest upward-facing water at or below refY + 0.7.
   * out: y, gx, gz (height gradient), gap (m of air up to the next water above: the lip; Infinity when open sky), b, w (the wave or null),
   * p (forward position on the profile in m, 0 = crest), s (profile index 0..17), crestY, h, edgeP (where the face ends at the top, m).
   */
  function sample(x, z, refY, out) {
    const t = st.time, amp = st.swellAmp;
    const base = swellAt(x, z, t, amp);
    out.w = null; out.b = 0; out.p = 0; out.s = -1; out.gap = Infinity; out.crestY = 0; out.h = 0; out.e = 0; out.edgeP = 0;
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
    out.w = w; out.b = pl.b; out.h = pl.h; out.e = pl.e; out.crestY = pl.crestY + base; out.edgeP = pl.edgeP;
    out.y = hit.y + base; out.p = hit.p; out.s = hit.s; out.gap = hit.gap;
    // dy/dz from the segment; dy/dx from a neighbour column (same layer)
    out.gz = hit.dydz;
    const pl2 = polyline(w, x + 0.5);
    const hit2 = intersect(pl2, w, z, hit.y + 0.05);
    out.gx = clamp((hit2.y - hit.y) / 0.5, -3, 3);
    // the columns are 0.25 m apart: follow the slope in between (the board shook up and down by up to 5 cm at speed)
    out.y += clamp(out.gx, -1, 1) * (x - Math.round(x * 4) / 4);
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
    /** Is there water at this point? (Air under a lip is not: an odd number of surfaces above it. `sample` also takes water up to 0.7 m above.) */
    inWater(x, y, z) {
      const base = swellAt(x, z, st.time, st.swellAmp), w = waveAt(z);
      if (!w) return y < base;
      const { pts, n } = polyline(w, x), p = w.zc - z;
      let isIn = false;
      for (let k = 0; k < n - 1; k++) {
        const p0 = pts[2 * k], p1 = pts[2 * k + 2];
        if ((p < p0) === (p < p1)) continue;
        if (base + pts[2 * k + 1] + (pts[2 * k + 3] - pts[2 * k + 1]) * (p - p0) / (p1 - p0) > y) isIn = !isIn;
      }
      return isIn;
    },
    /** Seconds until the next wave reaches the break (for the HUD), and that wave. */
    nextArrival() {
      let best = null;
      for (const w of waves) if (w.T >= st.time - 0.5 && (!best || w.T < best.T)) best = w;
      return best ? { wave: best, in: best.T - st.time } : null;
    },
    /** The guide's first waves: a wave that has not broken yet does not break as long as its crest is outside z (Infinity: every wave breaks). */
    holdBreak(z) { st.holdZ = z; },
    /** The point on the face of wave w at x where the water is `frac` of the wave's height (under a lip: on the wall, not on the lip):
     * out.p = metres in front of the crest, out.y. */
    faceAt(w, x, frac, out) {
      const pl = polyline(w, x), pts = pl.pts, y = frac * pl.h;
      let k = pl.n - 1;
      while (k > 1 && pts[2 * k - 1] < y) k--;
      const y1 = pts[2 * k + 1], y0 = pts[2 * k - 1], u = y0 > y1 ? clamp((y - y1) / (y0 - y1), 0, 1) : 0;
      out.p = pts[2 * k] + (pts[2 * k - 2] - pts[2 * k]) * u; out.y = y1 + (y0 - y1) * u;
      return out;
    },
    /** The waves breaking at x now (the peel point and b there), newest first. */
    peelX(w) { return WAVE.peakX + Math.max(0, w.P); },
    /** How fast the curl of wave w runs along the beach now (m/s, 0 before it breaks). */
    peelSpeed(w) { const tau = st.time - w.T; return tau <= 0 || w.P >= w.Pmax ? 0 : sectionAt(WAVE.peakX + w.P)[1] * w.vm * wobble(w, tau); },
    /** The next unbroken wave arrives at the break in `sec` seconds (shifts every later wave too), but not so soon that it runs into the wave
     * before it (hard cuts in the water, the surfer sank into it). close = even then (test hook). */
    scheduleNext(sec, close = false) {
      const nxt = this.nextArrival();
      if (!nxt) return;
      const from = nxt.wave.T;
      const soonest = close ? 0 : Math.max(0, ...waves.filter((w) => w.T < from).map((w) => w.T + 10 * (w.L + nxt.wave.L) / WAVE.speed));
      const shift = Math.max(st.time + sec, Math.min(from, soonest)) - from;
      for (const w of waves) if (w.T >= from) { w.T += shift; w.zc = WAVE.breakZ + WAVE.speed * (w.T - st.time); advanceP(w, 0); }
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

function px(cp, k) { return k < 0 ? 2 * cp[0] - cp[2] : k > NP - 1 ? 2 * cp[2 * NP - 2] - cp[2 * NP - 4] : cp[2 * k]; }
function py(cp, k) { return k < 0 ? 2 * cp[1] - cp[3] : k > NP - 1 ? 2 * cp[2 * NP - 1] - cp[2 * NP - 3] : cp[2 * k + 1]; }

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
