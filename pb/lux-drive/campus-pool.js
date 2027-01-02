/* The swimming pool north of the schoolyard (orthophoto and aerial photo Campus_Geesseknäppchen): a low hall with a wide dark roof in a pale edge,
 * towards the yard a long band of pale glass set back between two blocks of cream concrete, one long skylight and a round one on the roof.
 * The sides away from the yard are a guess.  Pure (no THREE). */
import { MAT, polygonArea, triangulate } from './landmark-soup.js';
import { hashUnit, shade } from './campus-kit.js';
import { ALU, tools } from './campus-tools.js';

const EDGE = 0.7, FASCIA = 0.55, BAND = 6.4, DEEP = 1.1;      // m: the overhang of the roof, its edge, the height of the glass band under it, how far it is set back
const BLOCKS = [3.2, 12.5];                                   // m: the cream blocks at the west and the east end of the yard side
const SKYLIGHT = { x0: 3758.7, x1: 3837.1, ridge: 9853.2, north: 9847.6, south: 9859.1, rise: 2.2 }, ROUND = { x: 3751.7, z: 9826.3, r: 4.7 };
const PALE = [0.74, 0.77, 0.78], TAR = [0.21, 0.215, 0.225], LIGHT = [0.80, 0.80, 0.77];

/** The outline moved out by `d` (mitred corners). */
function grown(pts, d) {
  const side = Math.sign(polygonArea(pts)), n = pts.length;
  const normal = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(side * (b[1] - a[1])) / l, (-side * (b[0] - a[0])) / l]; };
  return pts.map((p, i) => {
    const u = normal(pts[(i + n - 1) % n], p), v = normal(p, pts[(i + 1) % n]), k = d / Math.max(0.4, 1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k];
  });
}

export function pool(soup, ground, b) {
  const { on, face, flat, cheek, block } = tools(soup);
  const { pts, wall: cream } = b.parts[0], top = b.parts[0].top, under = top - FASCIA;
  const ring = polygonArea(pts) > 0 ? [...pts].reverse() : pts;              // for somebody outside every side runs from left to right
  ring.forEach((a, i) => {
    const e = ring[(i + 1) % ring.length], len = Math.hypot(e[0] - a[0], e[1] - a[1]);
    if (len < 0.2) return;
    const d = [(e[0] - a[0]) / len, (e[1] - a[1]) / len], f = { at: (s, y, o = 0) => [a[0] + d[0] * s - d[1] * o, y, a[1] + d[1] * s + d[0] * o] };
    const low = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => ground(a[0] + d[0] * len * t, a[1] + d[1] * len * t))) - 1;
    const solid = (s0, s1, y0, y1) => { on(MAT.RENDER); for (let s = s0; s < s1 - 0.01; s += 9) face(f, s, Math.min(s1, s + 9), y0, y1, 0, cream); };
    const glass = (s0, s1, y0, y1, o, pitch) => {
      const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n;
      for (let k = 0; k < n; k++) {
        on({ k: MAT.GLASS, floor: y0 - 1, ceil: y1 + 0.3, seed: 128 + Math.floor(hashUnit(k * 7 + i) * 70) }); face(f, s0 + k * w, s0 + (k + 1) * w, y0, y1, o, PALE);
        on(MAT.METAL); if (k) block(f, s0 + k * w - 0.05, s0 + k * w + 0.05, y0, y1, o, o + 0.12, ALU, 'btu');
      }
    };
    if (d[0] > 0.9 && len > 40) {                                               // towards the yard
      const s0 = BLOCKS[0], s1 = len - BLOCKS[1], y = under - BAND;
      solid(0, s0, low, under); solid(s1, len, low, under); solid(s0, s1, low, y);
      flat(f, s0, s1, -DEEP, 0, y, shade(cream, 0.95)); for (const s of [s0, s1]) cheek(f, s, -DEEP, 0, y, under, cream);
      glass(s0, s1, y, under, -DEEP, 3.7);
      on(MAT.METAL); block(f, s0, s1, y + BAND * 0.45, y + BAND * 0.45 + 0.09, -DEEP, -DEEP + 0.14, ALU, 'blr');
    } else if (len > 8) {
      solid(0, len, low, under - 1.3); glass(0.4, len - 0.4, under - 1.3, under, -0.05, 3.7);
      solid(0, 0.4, under - 1.3, under); solid(len - 0.4, len, under - 1.3, under);
    } else solid(0, len, low, under);
  });
  const out = grown(ring, EDGE);
  on(MAT.METAL);
  out.forEach((a, i) => { const e = out[(i + 1) % out.length]; soup.quad([a[0], under, a[1]], [e[0], under, e[1]], [e[0], top + 0.1, e[1]], [a[0], top + 0.1, a[1]], LIGHT); });
  on(MAT.ROOF);
  for (const t of triangulate(out)) { soup.tri(...t.map((i) => [out[i][0], top, out[i][1]]), TAR); soup.tri(...t.map((i) => [out[i][0], under, out[i][1]]), shade(LIGHT, 0.8)); }
  const { x0, x1, ridge, north, south, rise } = SKYLIGHT, line = (z, y) => [[x0, y, z], [x1, y, z]];
  const slope = (z0, y0, z1, y1, c) => { const [p, q] = line(z0, y0), [u, v] = line(z1, y1); soup.quad(p, q, v, u, c); };
  slope(north, top, ridge, top + rise, shade(TAR, 0.9));
  on(MAT.METAL); slope(south, top, ridge, top + rise, [0.50, 0.58, 0.65]);
  for (const x of [x0, x1]) soup.tri([x, top, north], [x, top, south], [x, top + rise, ridge], LIGHT);
  soup.frustum(ROUND.x, ROUND.z, ROUND.r, ROUND.r - 0.4, top, top + 0.9, 16, [0.50, 0.58, 0.65], { cap: true });
  on(MAT.PAINT);
}
