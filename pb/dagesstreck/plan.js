/* One candidate for a track: pieces laid one after the other (bends, jumps, bridges, short cuts), then heights, gates and ponds.
 * Returns null when the pieces do not fit. Core: see "same numbers everywhere" in DESIGN.md. */
import { createRng } from '../lux-roam/noise.js';
import { clamp, datan2, dcos, dsin, len, lerp, smooth } from './dmath.js';
import { MAT, WORLDS, landscape } from './worlds.js';

export const STEP = 2;                 // m between two samples of a ribbon
const WIDE = 5.5;                      // half the width of the road
const EASE = 7;                        // samples in which a bend tightens and opens
const AREA = 620;                      // m, the longest side of a track
const GAP_BETWEEN = 12;                // m of land between two roads
const OVER = 8.4;                      // m from road to road where one crosses the other
const DEG = 3.141592653589793 / 180;

/** Samples of a bend by `turn` degrees (right is positive) with radius r; the curvature eases in and out and adds up exactly. */
function bend(turn, r) {
  const a = Math.abs(turn) * DEG, n = Math.max(2 * EASE, Math.round((a * r) / STEP) + EASE), k = [];
  let sum = 0;
  for (let i = 0; i < n; i++) { const w = Math.min(1, (i + 0.5) / EASE, (n - i - 0.5) / EASE); k.push(w); sum += w; }
  const unit = ((turn < 0 ? -1 : 1) * a) / (sum * STEP);
  return k.map((w) => w * unit);
}
const straight = (m) => Array.from({ length: Math.round(m / STEP) }, () => 0);

/* The pieces: (rng, world) -> { k: curvature per sample, ...what happens there }. Sides: +1 right, -1 left. */
const PIECES = {
  bend: (r, w, s) => ({ k: bend(s * (40 + 65 * r()), 30 + 32 * r()), bank: 0.1 }),
  fast: (r, w, s) => ({ k: bend(s * (45 + 70 * r()), 66 + 44 * r()), bank: 0.2 + 0.16 * r() }),
  chicane: (r, w, s) => { const a = 32 + 20 * r(), q = 27 + 14 * r(); return { k: [...bend(s * a, q), ...bend(-2 * s * a, q), ...bend(s * a, q)], bank: 0.05 }; },
  hairpin: (r, w, s) => ({ k: bend(s * (150 + 28 * r()), 17 + 8 * r()), bank: 0.16, wide: 1 }),
  jump: (r) => { const lip = 9, gap = 7 + Math.floor(5 * r()); return { k: straight((25 + lip + gap + 36) * STEP), jump: { at: 25, lip, gap, rise: 1.5 + 0.8 * r() } }; },
  bridge: (r, w, s) => ({ k: r() < 0.5 ? straight(64 + 30 * r()) : bend(s * (28 + 22 * r()), 90), bank: 0.05, deck: 1, hw: 4.1 }),
  narrow: (r, w, s) => { const a = 12 + 12 * r(); return { k: [...straight(16), ...bend(s * a, 42), ...bend(-s * a, 42), ...straight(16)], hw: 3.5, row: 1 }; },
  waves: () => ({ k: straight(88), waves: 1 }),
  slick: (r, w, s) => ({ k: bend(s * (50 + 45 * r()), 52 + 26 * r()), bank: 0.1, mat: w.slick, hw: 6.6 }),
  cross: (r) => ({ k: straight(96 + 30 * r()), cross: 1 }),
  run: (r) => ({ k: straight(34 + 46 * r()), row: r() < 0.55 ? 2 : 0 }),
};
/* A detour: the road swings away and comes back to the same line; straight on is the short cut. */
const CUT_NEED = { jump: 128, plank: 136, alley: 138, roof: 168 };
function detour(r, s, kind) {
  const a = 40 + 8 * r(), q = 50 + 10 * r(), legs = (kind === 'roof' ? 34 : 18) + 12 * r();
  return { k: [...bend(s * a, q), ...straight(legs), ...bend(-2 * s * a, q), ...straight(legs), ...bend(s * a, q)], bank: 0.1, cut: kind, side: s };
}

function pick(rng, weights, skip) {
  const list = Object.entries(weights).filter(([id]) => !skip.includes(id));
  let roll = rng() * list.reduce((n, [, w]) => n + w, 0);
  for (const [id, w] of list) { roll -= w; if (roll < 0) return id; }
  return list[list.length - 1][0];
}

/** All samples of all ribbons in cells, to ask what is near. */
function createNear() {
  const cells = new Map(), SIZE = 24, key = (i, j) => i * 4096 + j;
  return {
    add(x, z, hw, ref) {
      const k = key(Math.floor(x / SIZE) + 2048, Math.floor(z / SIZE) + 2048);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push({ x, z, hw, ref });
    },
    each(x, z, reach, visit) {
      const n = Math.ceil(reach / SIZE), cx = Math.floor(x / SIZE) + 2048, cz = Math.floor(z / SIZE) + 2048;
      for (let i = cx - n; i <= cx + n; i++) for (let j = cz - n; j <= cz + n; j++) { const c = cells.get(key(i, j)); if (c) for (const p of c) visit(p); }
    },
    /** Metres from the edge of the nearest ribbon (at most `reach`). */
    free(x, z, reach = 40) {
      let best = reach;
      this.each(x, z, reach + 8, (p) => { const d = len(p.x - x, p.z - z) - p.hw; if (d < best) best = d; });
      return best;
    },
  };
}

function ribbon(n) {
  const f = () => new Float64Array(n);
  return { n, x: f(), y: f(), z: f(), tx: f(), tz: f(), bank: f(), hw: f(), mat: new Uint8Array(n), gap: new Uint8Array(n), deck: new Uint8Array(n) };
}
const blur = (a, w, passes = 1) => {
  let from = a;
  for (let p = 0; p < passes; p++) {
    const out = new Float64Array(a.length), last = a.length - 1;
    for (let i = 0; i <= last; i++) { let s = 0; for (let k = -w; k <= w; k++) s += from[clamp(i + k, 0, last)]; out[i] = s / (2 * w + 1); }
    from = out;
  }
  return from;
};

export function plan(seed, worldId) {
  const world = WORLDS[worldId], rng = createRng(seed);
  const X = [], Z = [], H = [], K = [], pieces = [], grid = new Map();
  let x = 0, z = 0, h = Math.floor(rng() * 8) * 45 * DEG, box = [0, 0, 0, 0];
  const cell = (px, pz) => Math.floor(px / 20 + 512) * 1024 + Math.floor(pz / 20 + 512);

  const mark = (entry, px, pz, i) => { const c = cell(px, pz); if (!grid.has(c)) grid.set(c, []); grid.get(c).push({ x: px, z: pz, i }); entry.cells.push(c); };
  /** Takes the last piece up again. */
  function lift() {
    const p = pieces.pop();
    for (let i = p.cells.length - 1; i >= 0; i--) grid.get(p.cells[i]).pop();
    for (const list of [X, Z, H, K]) list.length = p.from;
    ({ x, z, h, box } = p.before);
    return p;
  }

  /** Lays a piece down if it fits. A `cross` piece may pass over an older straight road, and only it. */
  function lay(piece, type) {
    let px = x, pz = z, ph = h, crossed = null;
    const at = [], b = [...box], from = X.length;
    for (const k of piece.k) {
      const mid = ph + (k * STEP) / 2;
      px += dcos(mid) * STEP; pz += dsin(mid) * STEP; ph += k * STEP;
      b[0] = Math.min(b[0], px); b[1] = Math.max(b[1], px); b[2] = Math.min(b[2], pz); b[3] = Math.max(b[3], pz);
      at.push([px, pz, ph]);
    }
    if (b[1] - b[0] > AREA || b[3] - b[2] > AREA) return false;
    // (a short cut needs its place as well; its ends are the road itself)
    const check = piece.cut ? [...at, ...Array.from({ length: 24 }, (_, i) => [lerp(x, px, 0.22 + i * 0.024), lerp(z, pz, 0.22 + i * 0.024), h])] : at;
    const near = WIDE * 2 + GAP_BETWEEN;
    for (let i = 0; i < check.length; i++) {
      const [qx, qz, qh] = check[i];
      for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) for (const o of grid.get(cell(qx + cx * 20, qz + cz * 20)) || []) {
        if (o.i >= 0 && from - o.i + (i < at.length ? i : 0) < 24) continue;
        if (len(o.x - qx, o.z - qz) > near) continue;
        if (!piece.cross || o.i < 0) return false;
        const across = Math.abs(dsin(qh - H[o.i]));
        const old = pieces.find((p) => o.i >= p.from && o.i < p.to);
        if (across < 0.75 || Math.abs(K[o.i]) > 0.004 || old.jump || old.waves || old.cross || old.cut || old.deck) return false;
        if (crossed && crossed.old !== old) return false;
        const d = len(o.x - qx, o.z - qz);
        if (!crossed || d < crossed.d) crossed = { old, d, at: from + i, under: o.i };
      }
    }
    if (piece.cross && (!crossed || crossed.at - from < 15 || crossed.at - from > at.length - 18)) return false;
    const entry = { ...piece, type, before: { x, z, h, box }, cells: [], from, to: from + at.length, crossed, line: [x, z, px, pz] };
    at.forEach(([qx, qz, qh], i) => {
      X.push(qx); Z.push(qz); H.push(qh); K.push(piece.k[i]);
      mark(entry, qx, qz, from + i);
    });
    if (piece.cut) for (let i = at.length; i < check.length; i++) mark(entry, check[i][0], check[i][1], -1);
    pieces.push(entry);
    x = px; z = pz; h = ph; box = b;
    return true;
  }

  // ---- the order: a start, then parts that change all the time, short cuts spread over the way, a run to the finish
  lay({ k: straight(58) }, 'start');
  const target = 1060 + 420 * rng(), cuts = target > 1250 ? 3 : 2;
  let side = rng() < 0.5 ? 1 : -1, fails = 0, tries = 0;
  const made = () => pieces.filter((p) => p.cut).length;
  while (X.length * STEP < target || made() < cuts) {
    const have = made(), lastCut = (pieces.filter((p) => p.cut).pop() || {}).cut, count = (id) => pieces.filter((p) => p.type === id).length;
    const length = X.length * STEP, last = pieces[pieces.length - 1].type, before = pieces.length > 1 ? pieces[pieces.length - 2].type : '';
    if (length > target + 320 || tries++ > 260) return null;
    // mostly back and forth, now and then twice the same way
    const s = rng() < 0.7 ? -side : side;
    let type, piece;
    if (have < cuts && length > ((have + 0.45) * target) / cuts && ['start', 'run', 'waves', 'bridge'].includes(last)) {
      const kinds = world.cuts.filter((c) => c !== lastCut || world.cuts.length === 1), kind = kinds[Math.floor(rng() * kinds.length)];
      type = 'cut'; piece = detour(rng, s, kind);
    } else if (have < cuts && length > ((have + 0.4) * target) / cuts && last !== 'run') {
      type = 'run'; piece = PIECES.run(rng, world, s);
    } else {
      const now = Object.fromEntries(Object.entries(world.pieces).map(([id, w]) => [id, w / (1 + 2.2 * count(id))]));
      const quiet = last === 'run' || last === 'start' || last === 'waves';
      type = pick(rng, now, [last, before, ...(quiet ? [] : ['jump']), ...(last === 'jump' || last === 'cross' ? ['hairpin', 'chicane', 'waves'] : []), ...(last === 'cut' ? ['hairpin'] : [])]);
      if (type === last || (type === 'cross' && last === 'run')) type = 'run';
      if (!quiet && rng() < 0.34) type = 'run';
      piece = PIECES[type](rng, world, s);
      // three quarters of a circle, and over its own way
      if (type === 'cross') {
        const laid = pieces.length, ok = lay({ k: straight(84) }, 'run') && lay({ k: bend(s * 270, 35 + 6 * rng()), bank: 0.24 }, 'fast') && lay(piece, type);
        if (ok) side = s; else { while (pieces.length > laid) lift(); fails++; }
        continue;
      }
    }
    if (!lay(piece, type)) {
      side = -side;
      // stuck in a corner: take up the last parts and try another way
      if (++fails % 7 === 0) for (let k = 0; k < 2 + (fails % 3) && pieces.length > 1; k++) lift();
      continue;
    }
    if (piece.k.some((k) => k)) side = s;
  }
  for (let i = 0; i < 8; i++) { if (lay({ k: straight(52) }, 'end')) break; if (i === 7 || !lay(PIECES.bend(rng, world, i % 2 ? side : -side), 'bend')) return null; }
  const finish = X.length - 4;
  if (!lay({ k: [...straight(30), ...bend(side * 25, 60), ...straight(20)] }, 'out') && !lay({ k: straight(50) }, 'out')) return null;

  // ---- the main ribbon: place, width, ground
  const n = X.length, main = ribbon(n), width = new Float64Array(n).fill(WIDE), bank = new Float64Array(n);
  for (let i = 0; i < n; i++) { main.x[i] = X[i]; main.z[i] = Z[i]; main.tx[i] = dcos(H[i]); main.tz[i] = dsin(H[i]); main.mat[i] = MAT[world.road]; }
  for (const p of pieces) for (let i = p.from; i < p.to; i++) {
    if (p.hw) width[i] = p.hw;
    if (p.wide) width[i] = WIDE + 1.4;
    if (p.mat) main.mat[i] = MAT[p.mat];
    if (p.deck) main.mat[i] = MAT[world.deck];
    const sharp = clamp(Math.abs(K[i]) * 60, 0, 1);
    bank[i] = (K[i] > 0 ? -1 : 1) * (p.bank || 0) * sharp;                     // the outside is higher
  }
  main.hw.set(blur(width, 4)); main.bank.set(blur(bank, 5, 2));

  // ---- the river beside the track, and the height of the road
  let river = null;
  if (world.river) {
    const a = Math.floor(rng() * 8) * 45 * DEG, nx = dcos(a), nz = dsin(a);
    let low = 1e9;
    for (let i = 0; i < n; i++) low = Math.min(low, X[i] * nx + Z[i] * nz);
    river = { nx, nz, d: low - 34, fall: world.river.fall };
  }
  const land = landscape(world, seed, river);
  let y = blur(Float64Array.from(X, (_, i) => land(X[i], Z[i]) + 0.5), 14, 2);
  const STEEP = 0.125 * STEP;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - STEEP, y[i - 1] + STEEP);
    for (let i = n - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - STEEP, y[i + 1] + STEEP);
  }
  if (river) for (let i = 0; i < n; i++) y[i] = Math.max(y[i], 2.2);
  const level = (a, b) => { const ya = y[Math.max(0, a)], yb = y[Math.min(n - 1, b)]; for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) y[i] = lerp(ya, yb, (i - a) / (b - a)); };
  for (const p of pieces) {
    if (p.jump) level(p.from + 6, p.to - 4);
    if (p.cross) { level(p.from, p.to - 1); level(p.crossed.old.from, p.crossed.old.to - 1); }
    if (p.waves || p.deck) level(p.from, p.to - 1);
  }
  y = blur(y, 4);
  for (const p of pieces) {
    if (p.cross) {
      // up, over the other road, down again
      const c = p.crossed, half = Math.min(c.at - p.from, p.to - 1 - c.at), lift = OVER - (y[c.at] - y[c.under]), flat = 7, reach = Math.min(half + 12, 44);
      for (let i = c.at - reach; i <= c.at + reach; i++) if (i >= 0 && i < n) { const u = smooth(reach, flat, Math.abs(i - c.at)); y[i] += lift * u; if (Math.abs(i - c.at) < 10) main.deck[i] = 1; }
      p.over = 1;
    }
    if (p.waves) for (let i = p.from + 8; i < p.to - 6; i++) { const u = (i - p.from - 8) / 10; y[i] += 0.42 * (0.5 - 0.5 * dcos(u * 360 * DEG)); }
  }
  const ponds = [];
  const pond = (px, pz, a, along, across, top) => ponds.push({ x: px, z: pz, c: dcos(a), s: dsin(a), along, across, level: top - 4.6 });
  for (const p of pieces) {
    if (p.jump) {
      const { at, lip, gap, rise } = p.jump, i0 = p.from + at, i1 = i0 + lip, i2 = i1 + gap;
      for (let i = i0; i < i1; i++) { const u = (i - i0 + 1) / lip; y[i] += rise * u * u; if (i > i1 - 5) main.deck[i] = 1; }
      for (let i = i1 - 1; i < i2; i++) main.gap[i] = 1;                       // gap[i]: nothing between sample i and i + 1
      for (let i = i1; i < i2; i++) y[i] = lerp(y[i1 - 1], y[i2] + 0.5, (i - i1 + 1) / (gap + 1));
      for (let i = i2; i < i2 + 9; i++) { y[i] += 0.5 * (1 - (i - i2) / 9); main.hw[i] = Math.max(main.hw[i], 6.8); if (i < i2 + 3) main.deck[i] = 1; }
      const m = i1 + gap / 2;
      pond(X[Math.round(m)], Z[Math.round(m)], H[i1], gap + 3, 34, Math.min(y[i0], y[i2]));
    }
    if (p.deck) {
      const a = p.from + 5, b = p.to - 6, m = Math.round((a + b) / 2);
      for (let i = a; i <= b; i++) main.deck[i] = 1;
      pond(X[m], Z[m], H[m], (b - a) * 0.86, 30, Math.min(y[a], y[b]));
    }
  }
  main.y.set(y);

  // ---- the short cuts: straight on where the road swings away
  const alts = [], spots = [];
  for (const p of pieces) if (p.cut) {
    const [ax, az, bx, bz] = p.line, D = len(bx - ax, bz - az), m = Math.round(D / STEP), ux = (bx - ax) / D, uz = (bz - az) / D;
    if (D < CUT_NEED[p.cut] || p.from < 1) return null;
    const r = ribbon(m + 1), kind = p.cut, first = 20, last = m - 20, span = last - first;
    const shift = kind === 'alley' ? 2.6 * (rng() < 0.5 ? 1 : -1) : 0;         // the lane has a small kink
    const own = new Float64Array(m + 1), y0 = y[p.from - 1], y1 = y[p.to - 1];
    for (let i = 0; i <= m; i++) {
      const u = i * (D / m), off = shift * smooth(first + span * 0.22, first + span * 0.5, i) - shift * smooth(first + span * 0.55, first + span * 0.83, i);
      r.x[i] = ax + ux * u - uz * off; r.z[i] = az + uz * u + ux * off; r.tx[i] = ux; r.tz[i] = uz;
      own[i] = lerp(y0, y1, i / m); r.hw[i] = 4.4; r.mat[i] = MAT[world.road];
    }
    if (shift) for (let i = 1; i < m; i++) { const dx = r.x[i + 1] - r.x[i - 1], dz = r.z[i + 1] - r.z[i - 1], l = len(dx, dz); r.tx[i] = dx / l; r.tz[i] = dz / l; }
    const set = (a, b, hw, mat, deck) => { for (let i = a; i <= b; i++) { r.hw[i] = hw; if (mat !== undefined) r.mat[i] = MAT[mat]; r.deck[i] = deck; } };
    const open = (a, b) => { for (let i = a; i < b; i++) r.gap[i] = 1; for (let i = a + 1; i < b; i++) own[i] = lerp(own[a], own[b], (i - a) / (b - a)); };
    const spot = { kind, from: first, to: last };
    if (kind === 'jump') {
      const lip = 9, gap = Math.min(15, 11 + Math.floor(rng() * 4)), i1 = first + Math.floor((span - gap) / 2) + 1, i0 = i1 - lip, i2 = i1 + gap, rise = 2.1;
      for (let i = i0; i <= i1; i++) own[i] += rise * ((i - i0) / lip) * ((i - i0) / lip);
      for (let i = i2; i <= i2 + 8; i++) own[i] += 0.7 * (1 - (i - i2) / 8);
      set(i0, i1, 3.6, 'wood', 0); set(i1 - 3, i1, 3.6, 'wood', 1); set(i2, i2 + 8, 5, world.road, 0); set(i2, i2 + 2, 5, world.road, 1);
      open(i1, i2);
      pond((r.x[i1] + r.x[i2]) / 2, (r.z[i1] + r.z[i2]) / 2, datan2(uz, ux), gap + 2, 17, Math.min(own[i0], own[i2]));
    } else if (kind === 'plank') {
      const i0 = first + 2, i1 = last - 2, half = Math.round((i0 + i1) / 2), g = 2;
      set(i0, i1, 2.2, 'wood', 1); set(i0 - 3, i0 - 1, 3, 'wood', 0); set(i1 + 1, i1 + 3, 3, 'wood', 0);
      for (let k = 0; k < 5; k++) own[half - g - k] += 0.55 * (1 - k / 5) * (1 - k / 5);
      open(half - g, half + g);
      pond(r.x[half], r.z[half], datan2(uz, ux), (i1 - i0) * STEP * 0.46, 16, Math.min(own[i0], own[i1]));
    } else if (kind === 'alley') {
      set(first, last, 2.75, worldId === 'stad' || worldId === 'musel' ? 'cobble' : 'gravel', 0);
    } else {
      // up a ramp, over two roofs with a hole between them, and down with a jump
      const ramp = 13, a0 = first, a1 = a0 + ramp, b1 = a1 + Math.floor((span - ramp) * 0.36), c0 = b1 + 5, c1 = c0 + Math.floor((span - ramp) * 0.27), up = 4.3;
      for (let i = a0; i <= c1; i++) own[i] += i <= a1 ? up * smooth(-0.15, 1, (i - a0) / ramp) - up * smooth(-0.15, 1, 0) * (1 - (i - a0) / ramp) : i < c0 ? up : up - 0.9;
      set(a0, a1, 3.4, 'metal', 1); set(a1, c1, 4.6, 'roof', 1);
      open(b1, c0); open(c1, Math.min(last + 1, c1 + 6));
      Object.assign(spot, { roofs: [[a1, b1], [c0, c1]] });
    }
    // where the lane still lies on the road it takes the road's height, so there is no step
    const nearest = (i) => {
      const lo = i < m / 2 ? p.from - 1 : p.to - 70, hi = i < m / 2 ? p.from + 70 : Math.min(n - 1, p.to + 2);
      let best = 1e9, at = lo;
      for (let k = Math.max(0, lo); k < hi; k++) { const d = len(X[k] - r.x[i], Z[k] - r.z[i]); if (d < best) { best = d; at = k; } }
      return [at, (r.x[i] - X[at]) * -main.tz[at] + (r.z[i] - Z[at]) * main.tx[at], best];
    };
    for (let i = 0; i <= m; i++) {
      if (i > m * 0.3 && i < m * 0.7) { r.y[i] = own[i]; continue; }
      const [k, d, away] = nearest(i), w = 1 - smooth(main.hw[k] + 1, main.hw[k] + 7, away);
      const on = y[k] + d * main.bank[k] - 0.03;
      r.y[i] = lerp(own[i], on, w); r.bank[i] = main.bank[k] * w;
    }
    alts.push({ kind, from: p.from - 1, to: p.to - 1, ribbon: r, spot });
    spots.push(spot);
  }

  // ---- gates: the start, and then so close that no way across the fields is quicker than the road
  const inCut = (i) => pieces.some((p) => (p.cut || p.jump) && i > p.from - 8 && i < p.to + 6);
  const gates = [14];
  let from = 14;
  for (let i = 14; i < finish; i++) {
    const way = (i - from) * STEP, direct = len(X[i] - X[from], Z[i] - Z[from]);
    const long = way > 265, loop = way > direct * 1.42 + 34 && way > 90;
    if ((long || loop) && !inCut(i) && finish - i > 40) { gates.push(i); from = i; }
  }
  gates.push(finish);
  return { seed, worldId, main, alts, gates, ponds, river, pieces, land, K, heading: H, box, rng, near: createNear(), length: finish * STEP };
}
