/* The houses, offices and halls around the airport: real plans and real heights, painted walls and roofs. */
import { hash } from './core.js';
import { PAT } from './solid.js';

const WALLS = [0xece5d6, 0xe6dcc4, 0xf1ede4, 0xe2cfa9, 0xd9c7ac, 0xeadfcb, 0xd8b98d, 0xc9c6bd, 0xe5cdb8], ROOFS = [0x4a4d54, 0x545459, 0x3f4349, 0x5b5550, 0x4a4d54, 0x8a5240, 0x7a4a3c, 0x54504e], OFFICE = [0xc9c4b8, 0xb9b3a7, 0xd6d2c8, 0xa79c8d, 0xb5a58f, 0xc2c7c9, 0xa8765e], HALL = [0xc3c7c8, 0xb4bbc0, 0xd2d2cb, 0xa9b4ba, 0xbfb9ab];
const pick = (list, r) => list[Math.floor(r * list.length)];

function house(s, x, z, w, d, a, h, y) {
  const c = Math.cos(a), n = Math.sin(a), r = hash(x * 4, z * 4), wall = pick(WALLS, r), roof = pick(ROOFS, hash(z * 4, x * 4)), rise = Math.min(d * 0.42, h * 0.55, 5.2), eave = Math.max(2.6, h - rise * 0.75), top = eave + rise, o = 0.45, low = y - 2;
  const p = (u, v, e) => [x + c * u - n * v, e, z + n * u + c * v], W = w / 2, D = d / 2, k = o * rise / D;
  s.seed = r * 251 + 1;
  s.quad(p(-W, D, low), p(W, D, low), p(W, D, y + eave), p(-W, D, y + eave), wall, PAT.house, { v0: -2 }); s.quad(p(W, -D, low), p(-W, -D, low), p(-W, -D, y + eave), p(W, -D, y + eave), wall, PAT.house, { v0: -2 });
  s.quad(p(W, D, low), p(W, -D, low), p(W, -D, y + eave), p(W, D, y + eave), wall, PAT.house, { v0: -2 }); s.quad(p(-W, -D, low), p(-W, D, low), p(-W, D, y + eave), p(-W, -D, y + eave), wall, PAT.house, { v0: -2 });
  s.tri(p(W, D, y + eave), p(W, -D, y + eave), p(W, 0, y + top), wall); s.tri(p(-W, -D, y + eave), p(-W, D, y + eave), p(-W, 0, y + top), wall);
  s.quad(p(-W - o, D + o, y + eave - k), p(W + o, D + o, y + eave - k), p(W + o, 0, y + top), p(-W - o, 0, y + top), roof, PAT.tiles); s.quad(p(W + o, -D - o, y + eave - k), p(-W - o, -D - o, y + eave - k), p(-W - o, 0, y + top), p(W + o, 0, y + top), roof, PAT.tiles);
}

/* drawn by hand in heroes.js, or in the way of it */
const HERO_SPOTS = [[-1031, 610, 8], [817, -659, 8], [824, -625, 8], [-690, -378, 22], [-217.5, -345, 9]], isHero = (x, z) => HERO_SPOTS.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);

/** chunks: x, z -> Solid; so the camera only draws the quarter it looks at */
export function buildTown(chunk, data, groundY, share = 1) {
  const count = Math.floor(data.houses.n * share);
  for (let i = 0; i < count; i++) {
    const g = (f) => data.houses.get(i, f), x = g(0) / 4, z = g(1) / 4, w = g(2) / 10, d = g(3) / 10, a = g(4) / 5000, h = g(5) / 10, style = g(6), r = hash(x * 4, z * 4), y = groundY(x, z), s = chunk(x, z);
    if (isHero(x, z)) continue;
    if (style === 0) { house(s, x, z, w, d, a, h, y); continue; }
    s.seed = r * 251 + 1;
    if (style === 4) s.box(x, z, w, d, y, y + h, pick(HALL, r), 0, { h: a, base: y - 1.5, roof: 0x77746e });
    else if (style === 3) s.box(x, z, w, d, y, y + h, pick(HALL, r), h > 5 ? PAT.bays : PAT.ribs, { h: a, base: y - 1.5, roof: 0x9b9d9c, roofPat: PAT.gravel });
    else s.box(x, z, w, d, y, y + h, style === 2 ? pick(OFFICE, r) : pick(WALLS, r), style === 2 ? (r > 0.72 && h > 12 ? PAT.glass : PAT.office) : PAT.flats, { h: a, base: y - 2, roof: style === 1 && r < 0.4 ? 0x5a5a5c : 0x9d9a92, roofPat: PAT.gravel });
  }
  for (const [style, h, flat] of data.blocks) {
    const ring = []; for (let i = 0; i < flat.length; i += 2) ring.push([flat[i] / 10, flat[i + 1] / 10]);
    const x = ring.reduce((t, p) => t + p[0], 0) / ring.length, z = ring.reduce((t, p) => t + p[1], 0) / ring.length, r = hash(x, z), y = groundY(x, z), s = chunk(x, z), hall = style === 3; if (isHero(x, z)) continue; s.seed = r * 251 + 1;
    s.prism(ring, y, y + h, hall ? pick(HALL, r) : pick(OFFICE, r), hall ? PAT.bays : r > 0.7 && h > 11 ? PAT.glass : PAT.office, { base: y - 2.5, roof: hall ? 0xa4a5a2 : 0x97948c, parapet: hall ? 0 : 0.7 });
    if (h > 9) { const p = ring[0]; s.box(x * 0.8 + p[0] * 0.2, z * 0.8 + p[1] * 0.2, 5, 4, y + h, y + h + 2.4, 0x9a9890, PAT.ribs); }
  }
}

/* The towers of the Kirchberg, 5 km away in the haze: [x, z, width, depth, height, colour, pattern] around (-4700, -1900) */
const KIRCHBERG = [[0, 0, 26, 26, 107, 0xc9a24a, 'glass'], [62, -34, 26, 26, 107, 0xc9a24a, 'glass'], [122, -66, 26, 26, 115, 0xb98f3a, 'glass'], [-60, 90, 180, 120, 30, 0xa88a4a, 'office'], [-560, 330, 30, 22, 66, 0x9fb0b5, 'glass'], [-500, 250, 30, 22, 66, 0x9fb0b5, 'glass'],
  [-360, 180, 34, 24, 82, 0x5f6d73, 'office'], [-210, 250, 120, 60, 34, 0xc2c6c6, 'glass'], [230, -120, 110, 60, 30, 0xb9c3c4, 'office'], [370, -210, 90, 70, 36, 0xd0cec4, 'office'], [480, -120, 130, 50, 28, 0xa9b6bb, 'glass'], [620, -290, 80, 60, 32, 0xc9c1b1, 'office'], [760, -230, 28, 28, 72, 0xe1e2df, 'flats'],
  [-120, -160, 90, 50, 26, 0xc6c0b4, 'office'], [150, 90, 100, 40, 30, 0xb4bdc2, 'glass'], [330, 40, 70, 70, 26, 0xc7bba6, 'office'], [-720, 420, 24, 24, 60, 0xd7d5cd, 'flats'], [-300, 60, 70, 50, 30, 0xcabfa8, 'office'], [900, -330, 100, 50, 26, 0xbfc4c6, 'office'], [540, 40, 80, 40, 24, 0xd3cdbf, 'flats']];
export function buildKirchberg(s, groundY) {
  KIRCHBERG.forEach(([dx, dz, w, d, h, colour, pat], i) => { const x = -4700 + dx, z = -1900 + dz, y = groundY(x, z); s.seed = 100 + i; s.box(x, z, w, d, y, y + h, colour, PAT[pat], { h: -0.45, base: y - 12, roof: 0x9b9890, roofPat: PAT.gravel }); });
}
