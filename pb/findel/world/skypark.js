/* The office house beside the terminal: a glass ground floor and two three-storey bars, each 17 m deep, that zigzag along the whole site.
 * The upper bar is the lower one turned by half a turn, so it bridges the courts of the lower bar and leaves gardens on its roof.
 * Lengths read from the architects' plan drawing and an apron photo, the outline from OpenStreetMap. */
import { PAT } from './solid.js';

const COPPER = 0x86583e, DECK = 0xb08a60, GREEN = 0x7e9a55, LAND = 10;
const DEEP = 17, SOUTH = -588.5, NORTH = -642.2, S_IN = SOUTH - DEEP, N_IN = NORTH + DEEP;
const GLASS_TOP = LAND + 5.8, MID = GLASS_TOP + 12.3, TOP = MID + 12.3;

/** a zigzag bar as one outline: runs = [x0, x1, 'S' | 'N'] from west to east, neighbours share a cross piece as deep as the bar;
 *  west / east = how far the bar bends back across the site at its ends */
function snake(runs, { west = null, east = null } = {}) {
  const outer = { N: [], S: [] }, line = (side, at) => (side === 'S' ? { out: SOUTH, in: S_IN } : { out: NORTH, in: N_IN })[at];
  runs.forEach(([a, b, side], i) => {
    const far = side === 'S' ? 'N' : 'S', first = i === 0, last = i === runs.length - 1;
    outer[side].push([a, line(side, 'out')], [b, line(side, 'out')]);
    if (first && west !== null) outer[far].push([a, west], [a + DEEP, west]); outer[far].push([first && west === null ? a : a + DEEP, line(side, 'in')], [last && east === null ? b : b - DEEP, line(side, 'in')]);
    if (last && east !== null) outer[far].push([b - DEEP, east], [b, east]);
  });
  return [...outer.N, ...outer.S.reverse()];
}
/** round every corner of a plan; r is cut down where an edge is short */
function round(ring, r, steps) {
  const out = [];
  ring.forEach((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(r, la * 0.49, lb * 0.49);
    const u = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], v = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb], c = [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k];
    for (let s = 0; s <= steps; s++) { const t = s / steps * Math.PI / 2; out.push([c[0] - v[0] * k * Math.cos(t) - u[0] * k * Math.sin(t), c[1] - v[1] * k * Math.cos(t) - u[1] * k * Math.sin(t)]); }
  });
  return out;
}
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

const LOWER = snake([[308.5, 377, 'N'], [360, 428, 'S'], [411, 479, 'N'], [462, 530, 'S'], [513, 581, 'N'], [564, 631, 'S'], [614, 682, 'N']], { west: SOUTH });
const UPPER = snake([[308.5, 377, 'S'], [360, 428, 'N'], [411, 479, 'S'], [462, 530, 'N'], [513, 581, 'S'], [564, 631, 'N']], { west: -656.3, east: SOUTH });

export function skypark(s) {
  s.seed = 21;
  /* deck with the garden courts, its ribbed wall down to the apron road, the glass floor, then the two bars */
  for (const r of [rect(307, -657, 632.5, -586), rect(630, -645, 686, -610)]) s.prism(r, 0, LAND + 0.1, 0xc9c4b8, PAT.ribs, { roof: DECK, roofPat: PAT.garden });
  s.prism(round(LOWER, 8, 3), LAND, GLASS_TOP, 0x7f9aa2, PAT.glass, { roof: null });
  for (const [ring, y0, y1] of [[LOWER, GLASS_TOP, MID], [UPPER, MID, TOP]]) s.prism(round(ring, 8, 5), y0, y1, COPPER, PAT.fins, { roof: GREEN, roofPat: PAT.garden, parapet: 0.6, bottom: true });
  for (const [x, z] of [[342, -597], [394, -634], [445, -597], [496, -634], [547, -597], [600, -634]]) s.box(x, z, 9, 6, TOP, TOP + 2.4, 0x9a6a4c, PAT.ribs, { roof: 0x8d8b86 });
  /* bushes and small trees: in the open courts and on the roof of the lower bar */
  for (let k = 0; k < 6; k++) for (let i = 0; i < 6; i++) {
    const x = 334 + k * 50.7 + i * 4.1 + (i * 7 + k * 5) % 3, south = k % 2 === 0, court = i % 2 === 0, z = (south === court ? -606 : -624) + (i * 5 + k) % 4, y = court ? LAND : MID, r = 1.3 + (i * 3 + k) % 4 * 0.3;
    s.dome(x, y + r * 1.1, court ? z : (south ? -634 : -597) + (i + k) % 3, r, [0x5f7f3a, 0x6d8f42, 0x7a9448][(i + k) % 3], { rows: 3, seg: 6 });
  }
}
