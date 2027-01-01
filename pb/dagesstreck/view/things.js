/* Houses, rocks, works and landmarks: each kind as a small recipe on the box the track reserved for it (and the physics knows). */
import { createRng, fbm } from '../../lux-roam/noise.js';
import { BOARDS, Frame, METAL, ROCK, SLATES, STONE, STROKES, mul } from './soup.js';

const T = window.THREE;
const GLASS = [0.16, 0.21, 0.26];
const pick = (list, v) => list[Math.floor(v * 997) % list.length];

/** A window on the side v = +-w/2 (front / back) or u = +-l/2. */
function pane(f, side, along, y, width, height, out, { frame, glow, arch = false, shutters = null, bar = true }) {
  const at = (a, h, d) => (side === 'v' ? [a, h, out + Math.sign(out) * d] : [out + Math.sign(out) * d, h, a]), n = side === 'v' ? [0, 0, Math.sign(out)] : [Math.sign(out), 0, 0];
  const rect = (a0, a1, h0, h1, d, colour, kind, g = 0) => f.face([at(a0, h0, d), at(a1, h0, d), at(a1, h1, d), at(a0, h1, d)], colour, kind, g, n);
  const w = width / 2, b = 0.1;
  rect(along - w - b, along + w + b, y - b, y + height + b, 0.03, frame, STROKES);
  rect(along - w, along + w, y, y + height, 0.05, GLASS, STROKES, glow);
  if (arch) f.face([at(along - w - b, y + height + b, 0.03), at(along + w + b, y + height + b, 0.03), at(along + w * 0.6, y + height + w * 0.8, 0.03), at(along, y + height + w, 0.03), at(along - w * 0.6, y + height + w * 0.8, 0.03)], frame, STROKES, 0, n);
  if (bar) { rect(along - 0.03, along + 0.03, y, y + height, 0.07, frame, STROKES); rect(along - w, along + w, y + height * 0.6, y + height * 0.6 + 0.05, 0.07, frame, STROKES); }
  rect(along - w - 0.16, along + w + 0.16, y - 0.2, y - b, 0.1, mul(frame, 0.85), STROKES);
  if (shutters) for (const s of [-1, 1]) rect(along + s * (w + b) + (s < 0 ? -w * 0.9 : 0), along + s * (w + b) + (s > 0 ? w * 0.9 : 0), y - 0.05, y + height + 0.05, 0.08, shutters, BOARDS);
}

/** A ridge roof with its ridge along u. Returns the height of the ridge. */
function ridge(f, l, w, h, pitch, over, colour, gable, kind = SLATES, gableKind = STROKES) {
  const top = h + (w / 2) * pitch, e = h - over * pitch, L = l / 2 + over * 0.8, W = w / 2 + over;
  for (const s of [-1, 1]) {
    f.face([[-L, e, s * W], [L, e, s * W], [L, top, 0], [-L, top, 0]], [mul(colour, 0.84), mul(colour, 0.84), mul(colour, 1.1), mul(colour, 1.1)], kind, 0, [0, 1, s]);
    f.face([[-L, e - 0.16, s * W], [L, e - 0.16, s * W], [L, e, s * W], [-L, e, s * W]], mul(colour, 0.6), BOARDS, 0, [0, 0, s]);
    f.face([[s * (l / 2), h, -w / 2], [s * (l / 2), h, w / 2], [s * (l / 2), top, 0]], gable, gableKind, 0, [s, 0, 0]);
    for (const q of [-1, 1]) f.face([[s * L, e - 0.14, q * W], [s * L, e + 0.04, q * W], [s * L, top + 0.04, 0], [s * L, top - 0.2, 0]], mul(colour, 0.62), BOARDS, 0, [s, 0, 0]);
  }
  return top;
}

const KINDS = {
  // white houses of the Moselle: slate roof, shutters, a cellar door
  house(f, { l, w, h, v, d }, L) {
    const r = createRng(v * 1e9), wall = pick(L.walls, v), roof = pick(L.roofs, v), shutter = pick([[0.28, 0.42, 0.34], [0.50, 0.22, 0.2], [0.25, 0.35, 0.47], [0.45, 0.33, 0.22]], v * 7), glow = () => (r() < 0.55 ? 1 : 0);
    f.box(-l / 2, l / 2, -d, 0.7, -w / 2 - 0.06, w / 2 + 0.06, L.rock, STONE); f.box(-l / 2, l / 2, 0.5, h, -w / 2, w / 2, wall, STROKES, { foot: 0.9 });
    for (const s of [-1, 1]) for (const q of [-1, 1]) f.box(s * l / 2 - 0.25, s * l / 2 + 0.25, 0.5, h - 0.1, q * w / 2 - 0.05 + (q < 0 ? -0.04 : 0), q * w / 2 + 0.05 + (q > 0 ? 0.04 : 0), mul(L.rock, 1.12), STONE);
    const top = ridge(f, l, w, h, 0.95, 0.5, roof, wall), floors = h > 5.8 ? 2 : 1, n = Math.max(2, Math.round(l / 2.9));
    for (let k = 0; k < floors + (h > 5 ? 0 : 0); k++) for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const u = (i + 0.5 - n / 2) * (l / n), y = 1.35 + k * 2.6;
      if (k === 0 && s > 0 && i === (v > 0.5 ? 0 : n - 1)) { f.box(u - 0.62, u + 0.62, 0.05, 2.35, w / 2, w / 2 + 0.07, shutter, BOARDS); f.box(u - 0.85, u + 0.85, 0, 0.14, w / 2, w / 2 + 0.8, L.rock, STONE); continue; }
      pane(f, 'v', u, y, 0.95, 1.3, (s * w) / 2, { frame: [0.94, 0.91, 0.84], glow: glow(), shutters: shutter });
    }
    for (const s of [-1, 1]) { pane(f, 'u', 0, h + 0.5, 0.8, 1, (s * l) / 2, { frame: [0.94, 0.91, 0.84], glow: glow(), bar: false }); pane(f, 'u', 0, 1.5, 1, 1.3, (s * l) / 2, { frame: [0.94, 0.91, 0.84], glow: glow(), shutters: shutter }); }
    f.box(l * 0.26, l * 0.26 + 0.8, top - 1.6, top + 0.7, -0.9, -0.2, mul(L.rock, 0.9), STONE);
  },
  // old town: narrow coloured fronts, a cornice, a steep slate roof with dormers
  townhouse(f, { l, w, h, v, d }, L) {
    const r = createRng(v * 1e9), wall = pick(L.walls, v), roof = pick(L.roofs, v), trim = L.trim, floors = Math.max(2, Math.round((h - 0.8) / 3)), n = Math.max(2, Math.round(l / 2.4)), fh = (h - 0.6) / floors, glow = () => (r() < 0.6 ? 1 : 0);
    f.box(-l / 2, l / 2, -d, 0.6, -w / 2 - 0.05, w / 2 + 0.05, mul(L.rock, 0.85), STONE); f.box(-l / 2, l / 2, 0.6, h, -w / 2, w / 2, wall, STROKES, { foot: 0.88 });
    for (const y of [fh + 0.35, h - 0.2]) f.box(-l / 2 - 0.12, l / 2 + 0.12, y, y + 0.28, -w / 2 - 0.14, w / 2 + 0.14, trim, STROKES, { foot: 0.8 });
    for (let k = 0; k < floors; k++) for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const u = (i + 0.5 - n / 2) * (l / n), y = 0.95 + k * fh;
      if (k === 0) { if (i === 0 && s > 0) { f.box(u - 0.6, u + 0.6, 0, 2.3, w / 2, w / 2 + 0.06, mul(pick([[0.3, 0.42, 0.36], [0.45, 0.25, 0.2], [0.22, 0.3, 0.42]], v * 5), 1), BOARDS); continue; } pane(f, 'v', u, 0.9, (l / n) * 0.62, 1.45, (s * w) / 2, { frame: trim, glow: glow(), arch: true }); }
      else pane(f, 'v', u, y, 0.95, 1.55, (s * w) / 2, { frame: trim, glow: glow() });
    }
    for (const s of [-1, 1]) for (let k = 1; k < floors; k++) pane(f, 'u', (k % 2 ? -1 : 1) * w * 0.2, 0.95 + k * fh, 0.9, 1.5, (s * l) / 2, { frame: trim, glow: glow() });
    // the steep lower roof and the flat cap
    const a = h + 0.1, b = h + 2.5, in_ = 1.1, U = l / 2 + 0.1, V = w / 2 + 0.1, lo = mul(roof, 0.86), hi = mul(roof, 1.12);
    for (const s of [-1, 1]) {
      f.face([[-U, a, s * V], [U, a, s * V], [U - in_, b, s * (V - in_)], [-U + in_, b, s * (V - in_)]], [lo, lo, hi, hi], SLATES, 0, [0, 0.4, s]);
      f.face([[s * U, a, -V], [s * U, a, V], [s * (U - in_), b, V - in_], [s * (U - in_), b, -V + in_]], [lo, lo, hi, hi], SLATES, 0, [s, 0.4, 0]);
      f.face([[-U + in_, b, s * (V - in_)], [U - in_, b, s * (V - in_)], [U - in_ - 1, b + 1.1, 0], [-U + in_ + 1, b + 1.1, 0]], hi, SLATES, 0, [0, 1, s * 0.3]);
      f.face([[s * (U - in_), b, -V + in_], [s * (U - in_), b, V - in_], [s * (U - in_ - 1), b + 1.1, 0]], roof, SLATES, 0, [s, 0.6, 0]);
      for (let i = 0; i < n; i += 2) { const u = (i + 0.5 - n / 2) * (l / n) * 0.8; f.box(u - 0.6, u + 0.6, h + 0.3, h + 1.9, Math.min(s * (V - 1.5), s * (V - 0.25)), Math.max(s * (V - 1.5), s * (V - 0.25)), trim, STROKES, { top: roof, topKind: SLATES }); pane(f, 'v', u, h + 0.5, 0.75, 1.1, s * (V - 0.25), { frame: trim, glow: glow(), bar: false }); }
    }
    f.box(-l * 0.32, -l * 0.32 + 0.9, b - 0.4, b + 2, -0.5, 0.2, mul(wall, 0.72), STONE);
  },
  // log cabin with warm windows
  cabin(f, { l, w, h, v, d }, L) {
    const wall = pick(L.walls, v), roof = pick(L.roofs, v), frame = L.trim, n = Math.round(h / 0.42);
    f.box(-l / 2, l / 2, -d, 0.5, -w / 2 - 0.1, w / 2 + 0.1, L.rock, STONE);
    f.box(-l / 2, l / 2, 0.5, h, -w / 2, w / 2, wall, BOARDS, { foot: 0.85 });
    for (let k = 1; k < n; k++) for (const s of [-1, 1]) for (const q of [-1, 1]) f.box(s * l / 2 - 0.14 + s * 0.16, s * l / 2 + 0.14 + s * 0.16, 0.2 + k * 0.42, 0.5 + k * 0.42, q * w / 2 - 0.16, q * w / 2 + 0.16, mul(wall, 1.15), STROKES);
    ridge(f, l, w, h, 0.62, 1, roof, mul(wall, 0.95), BOARDS, BOARDS);
    for (const s of [-1, 1]) { for (const u of [-l * 0.27, l * 0.27]) pane(f, 'v', u, 1.35, 1.15, 1.2, (s * w) / 2, { frame, glow: 1 }); pane(f, 'u', 0, 1.4, 1.2, 1.2, (s * l) / 2, { frame, glow: 1 }); }
    f.box(-0.55, 0.55, 0.3, 2.3, w / 2, w / 2 + 0.07, mul(L.wood, 0.7), BOARDS);
    f.box(l * 0.2, l * 0.2 + 0.9, h + 0.4, h + 3.1, -w * 0.24, -w * 0.24 + 0.8, L.rock, STONE);
  },
  // works hall: brick and steel, saw-tooth roof, glowing glass
  hall(f, { l, w, h, v, d }, L) {
    const wall = pick(L.walls, v), steel = L.trim, n = Math.max(2, Math.round(l / 4.4)), hot = v > 0.35 ? 1 : 0;
    f.box(-l / 2, l / 2, -d, h, -w / 2, w / 2, wall, v > 0.72 ? METAL : STONE, { foot: 0.72 });
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const u = (i / n - 0.5) * l; f.box(u - 0.2, u + 0.2, -d, h + 0.1, Math.min(s * w / 2, s * (w / 2 + 0.22)), Math.max(s * w / 2, s * (w / 2 + 0.22)), steel, METAL); }
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) pane(f, 'v', (i + 0.5) * (l / n) - l / 2, h * 0.34, (l / n) * 0.62, h * 0.42, (s * w) / 2, { frame: steel, glow: (i + (s > 0 ? 1 : 0)) % 3 ? hot : 0 });
    for (const s of [-1, 1]) f.box(Math.min(s * l / 2, s * (l / 2 + 0.08)), Math.max(s * l / 2, s * (l / 2 + 0.08)), 0, h * 0.62, -w * 0.28, w * 0.28, mul(steel, 1.3), METAL);
    if (v < 0.5) for (let i = 0; i < n; i++) {
      const u0 = (i / n - 0.5) * l, u1 = ((i + 1) / n - 0.5) * l, up = h + 2.2;
      f.face([[u0, h, -w / 2], [u0, h, w / 2], [u0, up, w / 2], [u0, up, -w / 2]], GLASS, STROKES, hot, [-1, 0, 0]);
      f.face([[u0, up, -w / 2], [u0, up, w / 2], [u1, h, w / 2], [u1, h, -w / 2]], pick(L.roofs, v), METAL, 0, [0, 1, 0]);
      for (const s of [-1, 1]) f.face([[u0, h, s * w / 2], [u1, h, s * w / 2], [u0, up, s * w / 2]], wall, STONE, 0, [0, 0, s]);
    } else {
      const N = 8, roof = pick(L.roofs, v), P = (k) => { const a = (k / N) * Math.PI; return [(-Math.cos(a) * (w + 0.5)) / 2, h + Math.sin(a) * w * 0.26]; };
      for (let k = 0; k < N; k++) { const [v0, y0] = P(k), [v1, y1] = P(k + 1); f.face([[-l / 2 - 0.3, y0, v0], [l / 2 + 0.3, y0, v0], [l / 2 + 0.3, y1, v1], [-l / 2 - 0.3, y1, v1]], roof, METAL, 0, [0, y1 === y0 ? 1 : 0.5, (v0 + v1) / 2 || 0.01]); for (const s of [-1, 1]) f.face([[s * l / 2, h, 0], [s * l / 2, y0, v0], [s * l / 2, y1, v1]], wall, STONE, 0, [s, 0, 0]); }
    }
    f.beam([-l / 2 - 0.4, h * 0.86, w / 2 + 0.55], [l / 2 + 0.4, h * 0.86, w / 2 + 0.55], 0.26, [0.55, 0.50, 0.44]); f.beam([l / 2 - 0.9, h * 0.86, w / 2 + 0.55], [l / 2 - 0.9, -d, w / 2 + 0.55], 0.26, [0.55, 0.50, 0.44]);
  },
  // a building one drives over: its flat roof is part of the road
  block(f, { l, w, h, v, d }, L, world) {
    const wall = pick(L.walls, v), works = world === 'schmelz', trim = L.trim, floors = Math.max(1, Math.round(h / 3.1)), n = Math.max(3, Math.round(l / 3)), r = createRng(v * 1e9);
    f.box(-l / 2, l / 2, -d, h - 0.1, -w / 2, w / 2, wall, works ? STONE : STROKES, { foot: 0.8, top: mul(trim, 0.6), topKind: METAL });
    f.box(-l / 2 - 0.18, l / 2 + 0.18, h - 0.75, h - 0.12, -w / 2 - 0.18, w / 2 + 0.18, trim, works ? METAL : STROKES);
    for (let k = 0; k < floors; k++) for (const s of [-1, 1]) {
      const y = (h / floors) * k + 0.75, tall = Math.min(1.6, h / floors - 1.5); if (tall < 0.6) continue;
      for (let i = 0; i < n; i++) pane(f, 'v', (i + 0.5 - n / 2) * (l / n), y, works ? 1.9 : 1.1, tall, (s * w) / 2, { frame: trim, glow: r() < 0.7 ? 1 : 0 });
      for (let i = 0; i < 3; i++) pane(f, 'u', (i - 1) * w * 0.3, y, works ? 1.7 : 1.1, tall, (s * l) / 2, { frame: trim, glow: r() < 0.7 ? 1 : 0 });
    }
  },
  rock(f, p, L) { boulder(f, p, L, 5); },
};

/** A cliff block: a rounded box, worn in layers, with a soft top of moss or earth. */
function boulder(f, { l, w, h, v, d }, L, n) {
  const seed = Math.floor(v * 1e6), tall = h + d, layer = [], soft = L.land.layers, pos = [], idx = [], col = [];
  for (let k = 0; k < 40; k++) layer.push(0.9 + 0.13 * createRng(seed + k * 31)());
  const ring = 4 * n, rows = Math.max(5, Math.round(tall / 1.25)), P = (i, k) => {
    const a = (i / ring) * Math.PI * 2, t = k / rows, ca = Math.cos(a), sa = Math.sin(a), e = (Math.abs(ca) ** 5 + Math.abs(sa) ** 5) ** (-1 / 5), y = t * tall - d;
    const q = layer[Math.floor((y + 50) / 1.6) % 40] * (1 + 0.16 * fbm(ca * 2.2 + seed, sa * 2.2 + t * 2.6, 1, 3, seed)), round = t > 0.9 ? 1 - ((t - 0.9) / 0.1) ** 2 * 0.16 : 1;
    return [(ca * e * l * 0.52 * q * round), y * (1 + 0.05 * fbm(ca + seed, sa, 0.7, 2, seed)), sa * e * w * 0.52 * q * round];
  };
  const put = (p, c) => { const q = f.at(...p); pos.push(...q); col.push(...c); return pos.length / 3 - 1; };
  for (let k = 0; k <= rows; k++) for (let i = 0; i < ring; i++) { const p = P(i, k), y = f.y0 + p[1], band = 0.80 + 0.34 * layer[Math.floor((y * 1.1 + 90) / 1.3) % 40] * (0.5 + 0.5 * soft) - 0.1 * (k < 2 ? 1 : 0), red = 1 + 0.08 * Math.sin(y * 1.7); put(p, [L.rock[0] * band * red, L.rock[1] * band, L.rock[2] * band]); }
  for (let k = 0; k < rows; k++) for (let i = 0; i < ring; i++) { const a = k * ring + i, b = k * ring + ((i + 1) % ring); idx.push(a, a + ring, b, b, a + ring, b + ring); }
  const moss = L.land.a.map((c, i) => (c + L.land.b[i]) / 2), rim = []; for (let i = 0; i < ring; i++) rim.push(put(P(i, rows), moss.map((c) => c * 0.9)));
  const inner = []; for (let i = 0; i < ring; i++) { const p = P(i, rows); inner.push(put([p[0] * 0.55, p[1] + 0.5, p[2] * 0.55], moss)); } const mid = put([0, h + 0.75, 0], moss.map((c) => c * 1.06));
  for (let i = 0; i < ring; i++) { const j = (i + 1) % ring; idx.push(rim[i], inner[i], rim[j], rim[j], inner[i], inner[j], inner[i], mid, inner[j]); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const s = f.soup, base = s.p.length / 3, nn = g.attributes.normal.array;
  for (let i = 0; i < pos.length; i++) { s.p.push(pos[i]); s.n.push(nn[i]); s.c.push(col[i]); }
  for (let i = 0; i < pos.length / 3; i++) s.f.push(ROCK, 0);
  for (const i of idx) s.i.push(base + i);
  g.dispose();
}

/* The landmarks. */
const MARKS = {
  // a village church with its slate spire, or a round watch tower among the vines
  musel(f, { l, w, h, v, d }, L) {
    const white = [0.93, 0.89, 0.80], slate = L.roofs[0], t = 2.6;
    f.box(-l / 2, l / 2, -d, h * 0.42, -w * 0.28, w * 0.28, white, STROKES, { foot: 0.86 });
    const g = new Frame(f.soup, f.x, f.y0, f.z, Math.atan2(f.s, f.c)); ridge(g, l, w * 0.56, h * 0.42, 1.15, 0.4, slate, white);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pane(f, 'v', -l * 0.1 + i * 2.6, 1.8, 0.9, 2.5, s * w * 0.28, { frame: L.rock, glow: 1, arch: true });
    const x = -l / 2; f.box(x - t, x + t, -d, h, -t, t, white, STROKES, { foot: 0.86 }); f.box(x - t - 0.15, x + t + 0.15, h - 0.3, h, -t - 0.15, t + 0.15, L.rock, STONE);
    for (const s of [-1, 1]) { pane(f, 'v', x, h - 3.4, 1, 1.8, s * t, { frame: L.rock, glow: 0, arch: true }); pane(f, 'u', 0, h - 3.4, 1, 1.8, x + s * t, { frame: L.rock, glow: 0, arch: true }); }
    f.round(x, 0, [[t * 1.34, h], [t * 0.86, h + 2], [t * 0.5, h + 5], [0.05, h + 13]], slate, SLATES, { sides: 8 }); f.beam([x, h + 12.6, 0], [x, h + 15, 0], 0.06, [0.8, 0.65, 0.3]); f.beam([x - 0.5, h + 14.2, 0], [x + 0.5, h + 14.2, 0], 0.06, [0.8, 0.65, 0.3]);
  },
  // the headframe of a mine: a steel tower with two wheels, and its machine house
  minett(f, { l, w, h, v, d }, L) {
    const steel = [0.36, 0.30, 0.28], q = 3.4;
    f.box(-l / 2, -l * 0.04, -d, 6.5, -w / 2, w / 2, L.walls[0], STONE, { foot: 0.8 }); const g = new Frame(f.soup, ...f.at(-l * 0.27, 0, 0).map((c, i) => (i === 1 ? f.y0 : c)), Math.atan2(f.s, f.c)); ridge(g, l * 0.46, w, 6.5, 0.6, 0.4, L.roofs[0], L.walls[0], SLATES, STONE);
    for (const s of [-1, 1]) pane(f, 'v', -l * 0.27, 1.8, 2.4, 3, (s * w) / 2, { frame: steel, glow: 1, arch: true });
    const u = l * 0.3, top = h;
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.beam([u + a * q, -d, b * q], [u + a * 1.5, top, b * 1.5], 0.24, steel);
    for (let k = 0; k < 6; k++) { const at = (y) => q + ((1.5 - q) * y) / top, y0 = (k * top) / 6, y1 = ((k + 1) * top) / 6, a = at(y0), b = at(y1); for (const s of [-1, 1]) { f.beam([u - a, y0, s * a], [u + b, y1, s * b], 0.11, steel); f.beam([u + s * a, y0, -a], [u + s * b, y1, b], 0.11, steel); f.beam([u - b, y1, s * b], [u + b, y1, s * b], 0.13, steel); f.beam([u + s * b, y1, -b], [u + s * b, y1, b], 0.13, steel); } }
    f.beam([u - 1, top - 1, 0], [u - l * 0.62, 5, 0], 0.26, steel); f.box(u - 2.3, u + 2.3, top, top + 0.35, -2.3, 2.3, steel, METAL);
    for (const s of [-0.9, 0.9]) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, b = ((k + 1) / 14) * Math.PI * 2, R = 2.2, y = top + 2.7; f.beam([u + Math.cos(a) * R, y + Math.sin(a) * R, s], [u + Math.cos(b) * R, y + Math.sin(b) * R, s], 0.14, [0.75, 0.28, 0.18], METAL, 0, 4); if (k % 2) f.beam([u, y, s], [u + Math.cos(a) * R, y + Math.sin(a) * R, s], 0.06, steel, METAL, 0, 4); }
  },
  // a castle ruin on a high rock
  mellerdall(f, { l, w, h, v, d }, L) {
    boulder(f, { l: l * 0.98, w: w * 0.98, h: h * 0.58, v, d }, L, 7);
    const y = h * 0.57, stone = [0.68, 0.60, 0.46], wall = (u0, u1, v0, v1, top, teeth = true) => { f.box(u0, u1, y - 1.5, top, v0, v1, stone, STONE, { foot: 0.85 }); if (teeth) { const along = u1 - u0 > v1 - v0, n = Math.floor((along ? u1 - u0 : v1 - v0) / 1.8); for (let i = 0; i < n; i++) along ? f.box(u0 + i * 1.8 + 0.2, u0 + i * 1.8 + 1.1, top, top + 0.8, v0, v1, stone, STONE) : f.box(u0, u1, top, top + 0.8, v0 + i * 1.8 + 0.2, v0 + i * 1.8 + 1.1, stone, STONE); } };
    const U = l * 0.36, V = w * 0.34;
    wall(-U, U, V - 0.9, V, h * 0.82); wall(-U, U * 0.3, -V, -V + 0.9, h * 0.76); wall(U - 0.9, U, -V, V, h * 0.84);
    f.round(-U * 0.7, -V * 0.4, [[2.7, y - 1.5], [2.6, h * 1.12], [3, h * 1.13], [3, h * 1.2], [2.3, h * 1.2], [2.3, h * 1.14]], stone, STONE, { sides: 14 });
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; f.box(-U * 0.7 + Math.cos(a) * 2.65 - 0.35, -U * 0.7 + Math.cos(a) * 2.65 + 0.35, h * 1.2, h * 1.2 + 0.8, -V * 0.4 + Math.sin(a) * 2.65 - 0.35, -V * 0.4 + Math.sin(a) * 2.65 + 0.35, stone, STONE); }
    for (const s of [-1, 1]) pane(f, 'v', U * 0.3, h * 0.66, 0.9, 2, s * V, { frame: mul(stone, 0.8), glow: 1, arch: true, bar: false });
  },
  // a blast furnace with its pipes, stoves and a chimney with a flame
  schmelz(f, { l, w, h, v, d }, L) {
    const rust = [0.50, 0.30, 0.22], steel = [0.34, 0.35, 0.37], pale = [0.55, 0.53, 0.50];
    f.box(-l / 2, l / 2, -d, 3.4, -w / 2, w / 2, L.walls[1], STONE, { foot: 0.75, top: steel, topKind: METAL });
    f.round(-l * 0.18, 0, [[4.4, 3.4], [4.6, 7], [3.5, 9], [4.1, 12], [3, h * 0.8], [1.7, h * 0.88], [1.7, h]], rust, METAL, { sides: 16 });
    for (let k = 0; k < 4; k++) f.round(-l * 0.18, 0, [[5.3 - k * 0.5, 7 + k * 4.6], [5.3 - k * 0.5, 7.25 + k * 4.6], [3, 7.25 + k * 4.6]], steel, METAL, { sides: 16 });
    f.round(-l * 0.18, 0, [[4.65, 4], [4.7, 5.6]], [1, 0.46, 0.12], STROKES, { sides: 16, glow: 2 });
    for (let k = 0; k < 3; k++) { const u = l * 0.14 + k * 3.2, q = (k % 2 ? 1 : -1) * 1.2; f.round(u, q, [[1.45, 3.4], [1.45, h * 0.66], [1, h * 0.72], [0.1, h * 0.75]], pale, METAL, { sides: 12 }); f.beam([u, h * 0.72, q], [u - 1.5, h * 0.86, 0], 0.35, steel); }
    f.beam([-l * 0.18, h, 0], [l * 0.1, h + 3, 0], 0.75, steel); f.beam([l * 0.1, h + 3, 0], [l * 0.42, h * 0.5, 0], 0.75, steel);
    f.round(l * 0.4, -w * 0.3, [[1.5, 3.4], [1, h * 1.5], [1.15, h * 1.5], [1.15, h * 1.54]], L.walls[0], STONE, { sides: 12 }); f.round(l * 0.4, -w * 0.3, [[0.9, h * 1.54], [1.2, h * 1.58], [0.1, h * 1.74]], [1, 0.62, 0.16], STROKES, { sides: 8, glow: 2 });
    f.beam([-l / 2, 3.4, w * 0.4], [-l * 0.22, h * 0.95, 0.8], 0.5, steel, METAL, 0, 4);
    for (let k = 0; k < 5; k++) pane(f, 'v', (k - 2) * 3.4, 0.9, 2, 1.7, w / 2, { frame: steel, glow: 1 });
  },
  // a mountain hut with a big roof and a fir beside it
  wanter(f, { l, w, h, v, d }, L) {
    KINDS.cabin(f, { l, w, h: h * 0.48, v, d }, L);
    for (let k = 0; k < 5; k++) f.beam([-l / 2 + (k * l) / 4, 3, w / 2], [-l / 2 + (k * l) / 4, 3, w / 2 + 1.5], 0.1, L.wood, BOARDS); f.box(-l / 2, l / 2, 3, 3.15, w / 2, w / 2 + 1.6, L.wood, BOARDS); f.box(-l / 2, l / 2, 3.8, 3.95, w / 2 + 1.5, w / 2 + 1.6, L.wood, BOARDS);
    for (const u of [-l * 0.3, 0, l * 0.3]) pane(f, 'v', u, 3.5, 1.3, 1.5, w / 2, { frame: L.trim, glow: 1 });
  },
  // the towers over the old town
  stad(f, { l, w, h, v, d }, L) {
    const stone = [0.80, 0.70, 0.52], slate = L.roofs[2];
    if (v < 0.5) {
      f.box(-l / 2, l / 2, -d, h * 0.45, -w * 0.3, w * 0.3, stone, STONE, { foot: 0.85 }); ridge(f, l, w * 0.6, h * 0.45, 1.1, 0.4, slate, stone, SLATES, STONE);
      for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) pane(f, 'v', -2 + i * 2.9, 2.2, 1.1, 4.4, s * w * 0.3, { frame: mul(stone, 1.15), glow: 1, arch: true }); const q = s * w * 0.26, u = -l / 2; f.box(u - 1.9, u + 1.9, -d, h * 0.9, q - 1.9, q + 1.9, stone, STONE, { foot: 0.85 }); pane(f, 'v', u, h * 0.66, 1.1, 2.6, q + s * 1.9, { frame: mul(stone, 1.15), glow: 1, arch: true }); pane(f, 'u', q, h * 0.66, 1.1, 2.6, u - 1.9, { frame: mul(stone, 1.15), glow: 1, arch: true }); f.round(u, q, [[2.6, h * 0.9], [1.5, h * 1.02], [0.06, h * 1.5]], slate, SLATES, { sides: 8 }); }
    } else {
      const R = l * 0.42; f.round(0, 0, [[R * 1.06, -d], [R, 2], [R, h * 0.86], [R * 1.12, h * 0.88], [R * 1.12, h * 0.96], [R * 0.9, h * 0.96]], stone, STONE, { sides: 18 }); f.round(0, 0, [[R * 1.02, h * 0.96], [R * 0.5, h * 1.16], [0.06, h * 1.42]], slate, SLATES, { sides: 14 });
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, g = new Frame(f.soup, ...f.at(Math.cos(a) * R, 0, Math.sin(a) * R), 0); Object.assign(g, { c: -Math.sin(a) * f.c - Math.cos(a) * f.s, s: -Math.sin(a) * f.s + Math.cos(a) * f.c }); pane(g, 'v', 0, h * (k % 2 ? 0.66 : 0.4), 0.8, 1.9, -0.05, { frame: mul(stone, 0.8), glow: 1, arch: true, bar: false }); }
    }
  },
};

/** Builds one prop of the track into a soup. */
export function buildThing(soup, p, look, world) {
  const f = new Frame(soup, p.x, p.y, p.z, p.a), size = { l: p.l, w: p.w, h: p.h, v: p.v, d: p.y - p.low + 0.5 };
  if (p.t === 'mark') MARKS[world](f, size, look); else KINDS[p.t](f, size, look, world);
}
