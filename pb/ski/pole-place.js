/* Where the piste edge poles and safety nets stand (pure: no THREE, no DOM; props.js createPoles uses it, scripts/ski/pole-check.mjs measures it).
 * Owner, 29 Nov 2026: "piste marker poles everywhere, in the middle of the slopes". Every network line put poles along BOTH its edges, so a
 * wide slope made of several parallel / overlapping lines, every junction and every crossing had poles in the middle of the snow.
 * Now a candidate pole (or net) is kept only on the OUTER boundary of the union of all painted corridors:
 *   - not inside any other network line's corridor (half width + margin) nor inside a painted area polygon,
 *   - only lines that belong to a regular piste of the game (no orphan OSM ways, no links / connectors, no ski routes, no areas),
 *   - none near a line's ends (junction fans), none closer than MIN_GAP to a pole already placed, spacing POLE_GAP like a real resort. */

export const POLE_GAP = 36;               // m between poles along an edge (real resorts: 30-50)
export const POLE_OFF = 1.2;              // m beyond the painted edge
export const END_CLEAR = 9;               // m: no pole this close to a line's end (junction fans)
export const INSIDE_MARGIN = 0.6;         // m: a candidate closer than (other half width + this) to another line is inside its corridor (< POLE_OFF: two coincident lines keep their outer poles)
export const MIN_GAP = 9;                 // m: no two poles closer than this
export const MIN_LINE = 90;               // m: a line shorter than this (a connector stub) gets no poles
const PISTE_DEEP = 1.5;                   // m: a pole this deep inside a game piste's own width stands in its snow
const OWN_MATCH = 22, OWN_SHARE = 0.5;    // m / share: a network line belongs to a piste when this many of its points are this close to one
const CELL = 48;

const key = (i, j) => i * 65536 + j;
const isRegular = (p) => !p.route && !p.link;

/** Spatial hash of the network's segments (corridors) and areas. */
function corridorIndex(network, pistes = []) {
  const segs = [], grid = new Map(), areas = [];
  // the game's own piste lines too (a piste whose painted way differs from its line, or has none): inside by PISTE_DEEP m = in the snow
  const addSeg = (seg, pad) => {
    const s = segs.length;
    segs.push(seg);
    const i0 = Math.floor((Math.min(seg[0], seg[2]) - pad) / CELL), i1 = Math.floor((Math.max(seg[0], seg[2]) + pad) / CELL);
    const j0 = Math.floor((Math.min(seg[1], seg[3]) - pad) / CELL), j1 = Math.floor((Math.max(seg[1], seg[3]) + pad) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(s); }
  };
  for (const pi of pistes) {
    const L = pi.line;
    if (!L) continue;
    for (let k = 0; k + 3 < L.length; k += 2) addSeg([L[k], L[k + 1], L[k + 2], L[k + 3], (pi.hw || 12) - PISTE_DEEP - INSIDE_MARGIN, -1], pi.hw || 12);
  }
  network.forEach((line, li) => {
    const p = line.p;
    if (line.a) {
      let x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      areas.push({ p, x0, z0, x1, z1 });
      return;
    }
    for (let k = 0; k + 3 < p.length; k += 2) addSeg([p[k], p[k + 1], p[k + 2], p[k + 3], line.w, li], line.w + INSIDE_MARGIN + 1);
  });
  const none = [];
  const inArea = (x, z) => {
    for (const a of areas) {
      if (x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) continue;
      let c = false;
      const p = a.p;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
      }
      if (c) return true;
    }
    return false;
  };
  /** true when (x, z) lies inside the corridor (+ margin) of a network line other than `self`, or inside an area. */
  function inside(x, z, self, margin = INSIDE_MARGIN) {
    if (inArea(x, z)) return true;
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || none;
    for (let n = 0; n < list.length; n++) {
      const s = segs[list[n]];
      if (s[5] === self) continue;
      const ax = s[0], az = s[1], dx = s[2] - ax, dz = s[3] - az, L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      if (Math.hypot(ex, ez) < s[4] + margin) return true;
    }
    return false;
  }
  return { inside };
}

/** Which network lines belong to a regular piste (not a link, not a ski route): a point grid of the pistes' centre lines. */
function ownedLines(resort, anyPiste = false) {
  const grid = new Map();
  for (const p of resort.pistes || []) {
    if ((!anyPiste && !isRegular(p)) || !p.line) continue;
    const L = p.line;
    for (let i = 0; i + 1 < L.length; i += 2) {
      const kk = key(Math.floor(L[i] / OWN_MATCH), Math.floor(L[i + 1] / OWN_MATCH));
      let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(L[i], L[i + 1]);
    }
  }
  const near = (x, z) => {
    const ci = Math.floor(x / OWN_MATCH), cj = Math.floor(z / OWN_MATCH);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = grid.get(key(ci + a, cj + b));
      if (l) for (let i = 0; i < l.length; i += 2) if (Math.hypot(l[i] - x, l[i + 1] - z) < OWN_MATCH) return true;
    }
    return false;
  };
  return (line) => {
    if (line.a || (line.r && !anyPiste) || line.p.length < 4) return false;
    let hit = 0, all = 0;
    const p = line.p;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]), n = Math.max(1, Math.ceil(L / 12));
      for (let i = 0; i < n; i++) { all++; if (near(p[k] + (p[k + 2] - p[k]) * i / n, p[k + 1] + (p[k + 3] - p[k + 1]) * i / n)) hit++; }
    }
    return hit >= OWN_SHARE * all;
  };
}

/** The pole positions: { xz: Float32Array [x, z, ...], letter: string of d letters } plus the old behaviour for the check (mode 'all'). */
export function placePoles(resort, { skip = () => false, mode = 'outer' } = {}) {
  const net = resort.network || [];
  const out = [], letters = [], lines = [];
  const idx = mode === 'all' ? null : corridorIndex(net, resort.pistes);
  const owns = mode === 'all' ? () => true : ownedLines(resort);
  const taken = new Map();
  const near = (x, z) => {
    const ci = Math.floor(x / MIN_GAP), cj = Math.floor(z / MIN_GAP);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = taken.get(key(ci + a, cj + b));
      if (l) for (let i = 0; i < l.length; i += 2) if (Math.hypot(l[i] - x, l[i + 1] - z) < MIN_GAP) return true;
    }
    return false;
  };
  const gap = mode === 'all' ? 26 : POLE_GAP;
  net.forEach((line, li) => {
    if (line.a || !owns(line)) return;
    const p = line.p, hw = line.w + POLE_OFF;
    let total = 0;
    for (let k = 0; k + 3 < p.length; k += 2) total += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]);
    if (mode !== 'all' && total < MIN_LINE) return;
    let carry = gap * 0.5, s0 = 0;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, L = Math.hypot(dx, dz);
      if (L < 1e-3) continue;
      const ux = dx / L, uz = dz / L;
      for (let t = carry; t < L; t += gap) {
        const x = ax + ux * t, z = az + uz * t, s = s0 + t;
        if (mode !== 'all' && (s < END_CLEAR || total - s < END_CLEAR)) continue;
        for (const e of [1, -1]) {
          const ex = x - uz * hw * e, ez = z + ux * hw * e;
          if (skip(ex, ez)) continue;
          if (idx) {
            if (idx.inside(ex, ez, li)) continue;
            if (near(ex, ez)) continue;
            const kk = key(Math.floor(ex / MIN_GAP), Math.floor(ez / MIN_GAP));
            let l = taken.get(kk); if (!l) taken.set(kk, (l = [])); l.push(ex, ez);
          }
          out.push(ex, ez); letters.push(line.d); lines.push(li);
        }
      }
      carry = (carry - L) % gap; if (carry < 0) carry += gap;
      s0 += L;
    }
  });
  return { xz: Float32Array.from(out), letter: letters, line: lines };
}

/** Net segments: a candidate (the segment's middle on the edge) is kept under the same rules as a pole (outer boundary of owned lines). */
export function netFilter(resort) {
  const idx = corridorIndex(resort.network || []), owns = ownedLines(resort, true);      // nets guard a drop: beside links and routes too (not orphan ways)
  const ok = new Map();
  (resort.network || []).forEach((line, li) => ok.set(li, owns(line)));
  return (li, x, z) => ok.get(li) === true && !idx.inside(x, z, li, 0.3);
}

/** The signposts at the pistes' tops, always beside the snow that is skied: [{ i, x, z, ux, uz, side } ...], (ux, uz) = down the piste,
 *  side +1 right / -1 left. index = createLineIndex(all pistes), busy(x, z) = a house,
 *  lift or tree there. The first spot SIGN_CLEAR m outside EVERY piste (its own too), the
 *  usual one (right, 6 m down) first; a piste whose top lies in the middle of others for SIGN_DOWN m gets no post (the map names it). */
export const SIGN_CLEAR = 2.2;            // m: the board reaches 1.9 m in towards its piste
const SIGN_DOWN = [6, 12, 2, 20, 30, 42, 56, 72], SIGN_SIDE = [3, 6, 10];
export function placeSigns(pistes, index, busy = () => false) {
  const out = [], a = {};
  pistes.forEach((p, i) => {
    if (p.n < 2) return;
    for (const s of SIGN_DOWN) for (const extra of SIGN_SIDE) for (const side of [1, -1]) {
      if (s > p.length * 0.6) continue;
      p.at(s, a);
      const x = a.x - a.dz * side * (p.halfWidth + extra), z = a.z + a.dx * side * (p.halfWidth + extra);
      if (index.clearance(x, z, 60) < SIGN_CLEAR || busy(x, z)) continue;
      out.push({ i, x, z, ux: a.dx, uz: a.dz, side });
      return;
    }
  });
  return out;
}

/** A lift's pylons off the pistes' middles: a mapped or guessed one less than PYLON_CLEAR m from a piste's line slides along its rope
 *  to the nearest free spot (at most PYLON_SLIDE m, never closer than PYLON_KEEP m to the next one or an end); where nothing is
 *  free it takes the farthest one,
 *  and one still in the very middle is left out where the span allows (PYLON_SPAN m). lift = a row of resort.json lifts (never changed), index = createLineIndex(all pistes), busy(x, z) = another lift's lane.
 *  Returns the row to build. */
export const PYLON_CLEAR = 5;
const PYLON_SLIDE = 40, PYLON_KEEP = 14, PYLON_STEP = 2, PYLON_CORE = 3, PYLON_SPAN = 450;
export function slidePylons(lift, index, busy = () => false) {
  if (!lift.pylons || !lift.pylons.length || !lift.pts || lift.pts.length < 4) return lift;
  const p = lift.pts, arc = [0];
  for (let k = 2; k < p.length; k += 2) arc.push(arc[arc.length - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]));
  const len = arc[arc.length - 1];
  const at = (s) => {
    let i = 0;
    while (i < arc.length - 2 && arc[i + 1] < s) i++;
    const t = (s - arc[i]) / (arc[i + 1] - arc[i] || 1);
    return [p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t];
  };
  const gap = (s) => index.distance(...at(s), PYLON_CLEAR + 1), inWay = (s) => gap(s) < PYLON_CLEAR;
  const out = [...lift.pylons];
  out.forEach((s0, i) => {
    if (!inWay(s0)) return;
    const lo = (i ? out[i - 1] : 0) + PYLON_KEEP, hi = (i + 1 < out.length ? out[i + 1] : len) - PYLON_KEEP;
    let best = gap(s0) + 1;                      // (nowhere quite free: the spot farthest from the line, if that is a metre better)
    for (let d = PYLON_STEP; d <= PYLON_SLIDE; d += PYLON_STEP) for (const s of [s0 - d, s0 + d]) {
      if (s < lo || s > hi || gap(s) <= best || busy(...at(s))) continue;
      out[i] = s; best = gap(s);
      if (!inWay(s)) return;
    }
  });
  // still in the very middle: it goes, if the rope reaches over
  const pylons = out.filter((s, i) => !(gap(s) < PYLON_CORE && (i + 1 < out.length ? out[i + 1] : len) - (i ? out[i - 1] : 0) < PYLON_SPAN));
  return { ...lift, pylons };
}
