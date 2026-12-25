/* The houses, offices and halls around the airport: real plans and real heights, painted walls and roofs. */
import { hash } from './core.js';
import { PAT } from './solid.js';

const WALLS = [0xefe8d8, 0xe7d9be, 0xf2eee4, 0xe2cda4, 0xd8c3a5, 0xebdcc4, 0xd9b68a, 0xcac6bc, 0xe6c8b0, 0xd5ccb8, 0xe0d6c2];
const ROOFS = [0x4a4d54, 0x545459, 0x3f4349, 0x5b5550, 0x4a4d54, 0x8f533e, 0x7d4838, 0x54504e, 0x6b473b];
const OFFICE = [0xcac5b8, 0xbab3a6, 0xd8d4ca, 0xa89d8e, 0xb7a68f, 0xc2c8cb, 0xb4846c, 0xc9beaa, 0xb0bcc2];
const HALL = [0xc8cccd, 0xb5bec4, 0xd5d4cc, 0xadb8be, 0xc5bfb0, 0xd2c8b6, 0xb9c2b8];
const TRIM = [0x585e64, 0x676b6e, 0x4f5a64, 0x6e655c];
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
const airNear = (x, z) => Math.hypot(Math.max(0, Math.abs(x - 100) - 1400), Math.max(0, Math.abs(z + 200) - 650));

/** chunks: x, z -> Solid; so the camera only draws the quarter it looks at */
export function buildTown(chunk, data, groundY, share = 1) {
  const low = share < 0.99;
  const order = Array.from({ length: data.houses.n }, (_, i) => i);
  // On low quality keep every building near the airport and trim only distant village houses
  if (low) order.sort((a, b) => airNear(data.houses.get(a, 0) / 4, data.houses.get(a, 1) / 4) - airNear(data.houses.get(b, 0) / 4, data.houses.get(b, 1) / 4));
  const count = Math.floor(order.length * share);
  for (let idx = 0; idx < count; idx++) {
    const i = order[idx], g = (f) => data.houses.get(i, f), x = g(0) / 4, z = g(1) / 4, w = g(2) / 10, d = g(3) / 10, a = g(4) / 5000, h = g(5) / 10, style = g(6), r = hash(x * 4, z * 4), y = groundY(x, z), s = chunk(x, z);
    if (isHero(x, z)) continue;
    if (style === 0) { house(s, x, z, w, d, a, h, y); continue; }
    s.seed = r * 251 + 1;
    if (style === 4) {
      s.box(x, z, w, d, y, y + h, pick(HALL, r), PAT.workshop, { h: a, base: y - 1.5, roof: 0x7d7b74, roofPat: PAT.gravel, parapet: 0.35 });
    } else if (style === 3) {
      const lowHall = h <= 6.5;
      s.box(x, z, w, d, y, y + h, pick(HALL, r), lowHall ? PAT.workshop : PAT.bays, { h: a, base: y - 1.5, roof: 0x979a99, roofPat: PAT.gravel, parapet: lowHall ? 0.45 : 0.35 });
      if (!low && lowHall && w > 18) s.box(x, z, w + 0.35, d + 0.35, y + h + 0.12, y + h + 0.46, pick(TRIM, hash(z, x)), 0, { h: a, roof: null });
    } else {
      const off = style === 2, pat = off ? (r > 0.72 && h > 12 ? PAT.glass : PAT.office) : PAT.flats;
      s.box(x, z, w, d, y, y + h, off ? pick(OFFICE, r) : pick(WALLS, r), pat, { h: a, base: y - 2, roof: style === 1 && r < 0.4 ? 0x5a5a5c : 0x96938b, roofPat: PAT.gravel, parapet: off ? 0.65 : 0.35 });
      // Crisp metal fascia and rooftop mechanical unit on larger airport-area offices
      if (!low && off && h > 9 && Math.hypot(x - 600, z + 600) < 1600) {
        s.box(x, z, w + 0.35, d + 0.35, y + h + 0.28, y + h + 0.66, pick(TRIM, hash(z, x)), 0, { h: a, roof: null });
        if (w > 14 && d > 10) s.box(x, z, Math.min(w * 0.35, 6), Math.min(d * 0.35, 4.5), y + h, y + h + 2.0, 0x8f9290, PAT.ribs, { h: a, roof: 0x767978 });
      }
    }
  }
  for (const [style, h, flat] of data.blocks) {
    const ring = []; for (let i = 0; i < flat.length; i += 2) ring.push([flat[i] / 10, flat[i + 1] / 10]);
    const x = ring.reduce((t, p) => t + p[0], 0) / ring.length, z = ring.reduce((t, p) => t + p[1], 0) / ring.length, r = hash(x, z), y = groundY(x, z), s = chunk(x, z), hall = style === 3; if (isHero(x, z)) continue;
    if (low && airNear(x, z) > 1500) continue;
    s.seed = r * 251 + 1;
    const pat = hall ? (h <= 6.5 ? PAT.workshop : PAT.bays) : r > 0.72 && h > 11 ? PAT.glass : PAT.office;
    const par = hall ? 0.45 : 0.75;
    s.prism(ring, y, y + h, hall ? pick(HALL, r) : pick(OFFICE, r), pat, { base: y - 2.5, roof: hall ? 0x9d9f9c : 0x939088, roofPat: PAT.gravel, parapet: par });
    // Roof edge coping band on close-up office blocks behind the terminal and halls beside maintenance
    if (!low && Math.hypot(x - 400, z + 500) < 1900) {
      const pts = s.ccw(ring), y0 = y + h + par - 0.34, y1 = y + h + par + 0.04, trim = pick(TRIM, hash(z, x));
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.16, nz = dx / l * 0.16;
        s.quad([p[0] + nx, y0, p[1] + nz], [q[0] + nx, y0, q[1] + nz], [q[0] + nx, y1, q[1] + nz], [p[0] + nx, y1, p[1] + nz], trim);
      });
    }
    if (!low && h > 9) {
      const p = ring[0];
      s.box(x * 0.8 + p[0] * 0.2, z * 0.8 + p[1] * 0.2, 5.5, 4.2, y + h, y + h + 2.4, 0x94938c, PAT.ribs, { roof: 0x7a7b77 });
    }
  }
}

/* The towers of the Kirchberg, 5 km away in the haze: [x, z, width, depth, height, colour, pattern] around (-4700, -1900) */
const KIRCHBERG = [[0, 0, 26, 26, 107, 0xc9a24a, 'glass'], [62, -34, 26, 26, 107, 0xc9a24a, 'glass'], [122, -66, 26, 26, 115, 0xb98f3a, 'glass'], [-60, 90, 180, 120, 30, 0xa88a4a, 'office'], [-560, 330, 30, 22, 66, 0x9fb0b5, 'glass'], [-500, 250, 30, 22, 66, 0x9fb0b5, 'glass'],
  [-360, 180, 34, 24, 82, 0x5f6d73, 'office'], [-210, 250, 120, 60, 34, 0xc2c6c6, 'glass'], [230, -120, 110, 60, 30, 0xb9c3c4, 'office'], [370, -210, 90, 70, 36, 0xd0cec4, 'office'], [480, -120, 130, 50, 28, 0xa9b6bb, 'glass'], [620, -290, 80, 60, 32, 0xc9c1b1, 'office'], [760, -230, 28, 28, 72, 0xe1e2df, 'flats'],
  [-120, -160, 90, 50, 26, 0xc6c0b4, 'office'], [150, 90, 100, 40, 30, 0xb4bdc2, 'glass'], [330, 40, 70, 70, 26, 0xc7bba6, 'office'], [-720, 420, 24, 24, 60, 0xd7d5cd, 'flats'], [-300, 60, 70, 50, 30, 0xcabfa8, 'office'], [900, -330, 100, 50, 26, 0xbfc4c6, 'office'], [540, 40, 80, 40, 24, 0xd3cdbf, 'flats']];
export function buildKirchberg(s, groundY) {
  KIRCHBERG.forEach(([dx, dz, w, d, h, colour, pat], i) => { const x = -4700 + dx, z = -1900 + dz, y = groundY(x, z); s.seed = 100 + i; s.box(x, z, w, d, y, y + h, colour, PAT[pat], { h: -0.45, base: y - 12, roof: 0x9b9890, roofPat: PAT.gravel }); });
}
