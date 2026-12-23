// Towers for the churches whose survey has none, after street photos of Everlange,
// Trintange and Ellange: square, louvres, a clock, a slate spire and a cross.
import { hash01 } from './quarters.js';
import { scalePoly } from './landmark-util.js';
import { PALETTE as C } from './landmark-palette.js';
const CLOCK = [0.93, 0.92, 0.86],
  LOUVRE = [0.23, 0.2, 0.18],
  SIDES = 10;
export function steeple(soup, ground, b, street, stone) {
  const c = Math.cos(b.ridgeDir),
    s = Math.sin(b.ridgeDir),
    chapel = b.eave <= 4.2;
  // The tower stands at the end of the nave that looks at the street.
  const us = [],
    vs = [];
  for (let i = 0; i < b.pts.length; i += 2) {
    const [x, z] = [b.pts[i] - b.cx, b.pts[i + 1] - b.cz];
    us.push(x * c + z * s);
    vs.push(z * c - x * s);
  }
  const half = chapel ? 0.6 : Math.min(2.5, b.eave * 0.32),
    [u0, u1] = [Math.min(...us), Math.max(...us)],
    near = street ? (street.x - b.cx) * c + (street.z - b.cz) * s > 0 : hash01(b.id) > 0.5,
    u = near ? u1 - half - 0.1 : u0 + half + 0.1,
    v = (Math.min(...vs) + Math.max(...vs)) / 2,
    at = (du, dv) => [b.cx + (u + du) * c - (v + dv) * s, b.cz + (u + du) * s + (v + dv) * c];
  const [cx, cz] = at(0, 0),
    h = ground(cx, cz) + b.ridge + (chapel ? 1.7 : 4),
    corners = [at(-half, -half), at(half, -half), at(half, half), at(-half, half)],
    foot = chapel ? h - 3 : ground(cx, cz) - 2;
  soup.prism(corners, corners.map(() => foot), h, stone, { topColor: C.slate });
  const band = scalePoly(corners, 1.07);
  soup.prism(band, band.map(() => h - 0.3), h, C.sandstoneDark, { topColor: C.slate });
  const tip = h + half * 4.6;
  soup.pyramid(scalePoly(corners, 1.16), h, [cx, tip, cz], C.slate);
  soup.box(cx, tip - 0.3, cz, 0.09, chapel ? 1 : 1.9, 0.09, 0, C.steelDark);
  soup.box(cx, tip + (chapel ? 0.3 : 0.9), cz, chapel ? 0.5 : 0.95, 0.09, 0.09, -b.ridgeDir, C.steelDark);
  for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    // a point on the face of the tower, w metres along it and out of it a little
    const on = (w, y, out) => {
      const [x, z] = at(du * (half + out) - dv * w, dv * (half + out) + du * w);
      return [x, y, z];
    };
    const plate = (points, out, colour) => {
      for (let i = 1; i + 1 < points.length; i++)
        soup.tri(on(...points[0], out), on(...points[i], out), on(...points[i + 1], out), colour);
    };
    const arch = (r, low, spring) => [
      [-r, low],
      [r, low],
      ...Array.from({ length: 7 }, (_, i) => [r * Math.cos((i * Math.PI) / 6), spring + r * Math.sin((i * Math.PI) / 6)]),
    ];
    const r = half * 0.34;
    plate(arch(r + 0.16, h - half * 1.35, h - half * 0.72), 0.03, C.sandstoneDark);
    plate(arch(r, h - half * 1.3, h - half * 0.72), 0.06, LOUVRE);
    if (chapel) continue;
    const y = h - half * 1.95,
      disc = (R) => Array.from({ length: SIDES }, (_, i) => [R * Math.cos((i * 2 * Math.PI) / SIDES), y + R * Math.sin((i * 2 * Math.PI) / SIDES)]);
    plate(disc(half * 0.4), 0.03, C.steelDark);
    plate(disc(half * 0.35), 0.06, CLOCK);
    plate([[-0.04, y], [0.04, y], [0.04, y + half * 0.27], [-0.04, y + half * 0.27]], 0.09, C.steelDark);
    plate([[0, y - 0.04], [half * 0.2, y - 0.04], [half * 0.2, y + 0.04], [0, y + 0.04]], 0.09, C.steelDark);
  }
}
