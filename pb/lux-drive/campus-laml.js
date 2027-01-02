/* The Lycée Aline Mayrisch, by hand.  Measured in the photos LAML_04 and Lycée_Aline-Mayrisch_(101..103) (Wikimedia Commons), the orthophoto and the
 * official footprint: a white block of 170 m with a sunken court between it and the schoolyard, three bridges to three porches two storeys high, an arcade
 * on stone pillars, window ribbons in grey metal frames, a top storey set back behind round columns, and the dark box of the newer part in the middle.
 * `t` counts metres from the east end along the yard side.  Heights are absolute.  Pure (no THREE). */
import { paint, MAT } from './landmark-soup.js';
import { drawText } from './campus-text.js';
import { hashUnit, shade } from './campus-kit.js';

const X0 = 3653.8, X1 = 3823.6, Z0 = 9966.5, Z1 = 9991.7;
const LEN = X1 - X0, DEEP = Z1 - Z0;
// the levels
const COURT = 270.0, YARD = 273.62, FLOOR = 273.7, SOFFIT = 276.9, ROOF = 285.4, TOP = 285.85;
const MID = [278.0, 280.6], HIGH = [281.45, 283.8], PORCH_TOP = 280.35;
/** The court as a hole in the terrain [x0, z0, x1, z1], and the height of the terrain around it (it is drawn 0.1 m lower). */
export const COURT_PIT = [X1 - 164.9, Z0 - 14.1, X1 - 4.2, Z0 + 0.1];
export const YARD_LEVEL = YARD + 0.08;
/** The way behind the concrete wall along the street side [x0, z0, x1, z1]. */
export const TERRACE = [X0 + 19.7, Z1, X0 + 154.8, Z1 + 6.5];
// across the court, metres in front of the yard side
const EDGE = 14.15;                         // the railing at the edge of the yard
const BANK = [13.9, 11.3];                  // the ivy bank under it
const COURT_T = [4.2, 164.9];
const PORCHES = [[27.7, 34.9], [72.2, 79.5], [134.7, 142.0]];       // the first one is the main entrance
const BRIDGES = [31.35, 75.9, 138.3];
const BRIDGE_W = 3.85;
const BOX = [98.9, 115.2];                  // the newer part
const BOX_N = 9.0, BOX_S = 3.3;
const PORCH_DEEP = 3.6, ARCADE_DEEP = 1.9;
// the columns of the top storey, and the pillars below
const COLUMNS = [11.85, 19.55, 27.3, 35.0, 42.75, 50.5, 56.2, 64.0, 71.8, 79.5, 87.2, 95.0, 118.3, 126.2, 133.95, 141.7, 149.5, 157.3];
const PILLARS = [0.32, 4.2, 11.95, 15.85, 19.7, 23.55, 27.42, 35.18, 39.0, 42.85, 46.7, 50.55, 54.4, 58.3, 62.15, 66.0, 68.9, 71.92, 79.78, 83.6, 87.4, 91.2, 95.0, 98.6, 115.5, 118.9, 122.8, 126.7, 130.6, 134.42, 142.28, 146.1, 150.0, 153.9, 157.8, 161.6, 165.4];
const RIBBONS = [[12.3, 27.05], [35.5, 50.35], [56.9, 71.8], [80.3, 95.0], [119.4, 134.25], [142.7, 157.4]];
const SMALL = [[51.5, 55.8], [95.7, 98.4]];
const PANELS = [[4.45, 11.65], [115.35, 118.1], [157.55, 164.9]];    // grey metal instead of render, two storeys high

const WHITE = [0.90, 0.875, 0.83], STONE = [0.80, 0.785, 0.745], CONCRETE = [0.70, 0.69, 0.66], DARK_CONCRETE = [0.60, 0.595, 0.58];
const ALU = [0.74, 0.76, 0.78], PANEL = [0.69, 0.72, 0.75], FRAME = [0.82, 0.835, 0.845], JOINT = [0.10, 0.11, 0.12], STEEL = [0.55, 0.58, 0.61];
const GLASS = [0.62, 0.72, 0.80], DARK_GLASS = [0.40, 0.47, 0.50], MULLION = [0.34, 0.36, 0.38];
const OCHRE = [0.90, 0.62, 0.17], BLACK_BOX = [0.13, 0.14, 0.155], TEAL = [0.05, 0.42, 0.56];
const SETTS = [0.60, 0.58, 0.55], IVY = [0.29, 0.335, 0.20], ORANGE = [0.93, 0.33, 0.09];

/** The four sides as frames: s from left to right for somebody in front of it, out towards them. */
const SIDES = {
  n: { at: (s, y, o = 0) => [X1 - s, y, Z0 - o], dir: [-1, 0], normal: [0, -1] },
  s: { at: (s, y, o = 0) => [X0 + s, y, Z1 + o], dir: [1, 0], normal: [0, 1] },
  e: { at: (s, y, o = 0) => [X1 + o, y, Z1 - s], dir: [0, -1], normal: [1, 0] },
  w: { at: (s, y, o = 0) => [X0 - o, y, Z0 + s], dir: [0, 1], normal: [-1, 0] },
};

export function laml(soup) {
  const walls = [];
  const on = (mat) => { soup.mat = mat; };
  const face = (f, s0, s1, y0, y1, o, c) => soup.quad(f.at(s0, y0, o), f.at(s1, y0, o), f.at(s1, y1, o), f.at(s0, y1, o), c);
  const flat = (f, s0, s1, o0, o1, y, c, y1 = y) => soup.quad(f.at(s0, y, o0), f.at(s1, y, o0), f.at(s1, y1, o1), f.at(s0, y1, o1), c);
  const cheek = (f, s, o0, o1, y0, y1, c) => soup.quad(f.at(s, y0, o0), f.at(s, y0, o1), f.at(s, y1, o1), f.at(s, y1, o0), c);
  /** A block on the frame; `skip` names the faces nobody sees: f(ront) b(ack) l(eft) r(ight) t(op) u(nderside). */
  const block = (f, s0, s1, y0, y1, o0, o1, c, skip = 'b') => {
    if (!skip.includes('f')) face(f, s0, s1, y0, y1, o1, c);
    if (!skip.includes('b')) face(f, s0, s1, y0, y1, o0, c);
    if (!skip.includes('l')) cheek(f, s0, o0, o1, y0, y1, c);
    if (!skip.includes('r')) cheek(f, s1, o0, o1, y0, y1, c);
    if (!skip.includes('t')) flat(f, s0, s1, o0, o1, y1, c);
    if (!skip.includes('u')) flat(f, s0, s1, o0, o1, y0, c);
  };
  /** A collision wall between two points of a frame. */
  const stop = (f, s0, o0, s1, o1, y0 = COURT - 2, y1 = TOP, r = 0.06) => {
    const a = f.at(s0, 0, o0), b = f.at(s1, 0, o1);
    walls.push({ ax: a[0], az: a[2], bx: b[0], bz: b[2], r, y0, y1, id: 'campus-laml' });
  };
  let count = 0;

  /** A wall with holes [s0, s1, y0, y1]; `near` are things standing out of it: the wall is cut around them, so that their soft shade has corners to lie on. */
  function wall(f, s0, s1, y0, y1, holes, color, near = [], o = 0) {
    const cuts = (lo, hi, list) => [...new Set([lo, hi, ...list.filter((v) => v > lo + 0.02 && v < hi - 0.02)].map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
    const ss = cuts(s0, s1, [...holes.flatMap((h) => [h[0], h[1]]), ...near.flatMap((h) => [h[0], h[1]])]);
    const ys = cuts(y0, y1, [...holes, ...near].flatMap((h) => [h[2], h[3]]).concat(near.flatMap((h) => [h[2] - 0.5, h[3] + 0.4]), [y0 + 0.6, y1 - 0.5]));
    const inside = (h, s, y) => s > h[0] && s < h[1] && y > h[2] && y < h[3];
    for (let j = 0; j + 1 < ys.length; j++) {
      let from = null;
      for (let i = 0; i < ss.length; i++) {
        const last = i + 1 === ss.length, s = last ? 0 : (ss[i] + ss[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
        const open = last || [...holes, ...near].some((h) => inside(h, s, y));
        if (!open && from === null) from = ss[i];
        if (from !== null && (open || ss[i + 1] - from > 9 || near.length)) {
          const to = open ? ss[i] : ss[i + 1];
          if (to > from) face(f, from, to, ys[j], ys[j + 1], o, color);
          from = open ? null : to;
        }
      }
    }
  }

  /** One window of a classroom: two casements with a light above and a narrow fixed pane between them.  The room behind has a floor and a ceiling. */
  function unit(f, s0, s1, y0, y1, o, { shaded = 0.25, lights = true } = {}) {
    const seed = ++count, w = s1 - s0, room = { k: MAT.GLASS, floor: y0 - 0.95, ceil: y1 + 0.3, seed: hashUnit(seed * 7) < shaded ? 1 + Math.floor(hashUnit(seed * 13) * 100) : 128 + Math.floor(hashUnit(seed * 17) * 120) };
    const c = w > 2.4 ? w * 0.345 : w * 0.5, B = 0.085, D = 0.07;
    const sashes = w > 2.4 ? [[s0, s0 + c], [s1 - c, s1]] : [[s0, s0 + c], [s0 + c, s1]];
    on(room);
    if (w > 2.4) face(f, s0 + c, s1 - c, y0, y1, o, GLASS);
    for (const [a, b] of sashes) face(f, a, b, y0, y1, o, GLASS);
    on(MAT.METAL);
    const tr = y0 + (y1 - y0) * 0.70;
    for (const [a, b] of sashes) {
      block(f, a, a + B, y0, y1, o, o + D, FRAME, 'btul');
      block(f, b - B, b, y0, y1, o, o + D, FRAME, 'btur');
      block(f, a + B, b - B, y0, y0 + B, o, o + D, FRAME, 'bulr');
      block(f, a + B, b - B, y1 - B, y1, o, o + D, FRAME, 'btlr');
      if (lights) block(f, a + B, b - B, tr - B / 2, tr + B / 2, o, o + D, FRAME, 'bulr');
    }
    if (w > 2.4) { face(f, s0 + c, s1 - c, y0, y0 + 0.06, o + 0.03, FRAME); face(f, s0 + c, s1 - c, y1 - 0.06, y1, o + 0.03, FRAME); }
  }
  /** A row of windows with dark joints between them. */
  function row(f, s0, s1, y0, y1, o, n, options) {
    const w = (s1 - s0) / n;
    for (let k = 0; k < n; k++) {
      unit(f, s0 + k * w + 0.05, s0 + (k + 1) * w - 0.05, y0, y1, o, options);
      if (k) { on(MAT.PAINT); block(f, s0 + k * w - 0.05, s0 + k * w + 0.05, y0, y1, o, o + 0.03, JOINT, 'btu'); }
    }
  }
  /** A ribbon of windows in a frame of grey metal that stands out of the wall. */
  function ribbon(f, s0, s1, y0, y1, n, options) {
    const D = 0.36, H = 0.2, B = 0.14;
    on(MAT.METAL);
    block(f, s0, s1, y1 - H, y1, 0, D, ALU, 'b');
    block(f, s0 - 0.04, s1 + 0.04, y1, y1 + 0.05, 0, D + 0.05, shade(ALU, 0.86), 'b');
    block(f, s0, s1, y0, y0 + B, 0, D + 0.05, ALU, 'b');
    for (const [a, b] of [[s0, s0 + 0.13], [s1 - 0.13, s1]]) block(f, a, b, y0 + B, y1 - H, 0, D, ALU, 'btu');
    row(f, s0 + 0.13, s1 - 0.13, y0 + B, y1 - H, 0.14, n, options);
  }
  /** Windows set back in the wall, with the sides of the opening. */
  function recess(f, s0, s1, y0, y1, n, deep, color, options) {
    on(MAT.RENDER);
    flat(f, s0, s1, -deep, 0, y1, shade(color, 0.9));
    cheek(f, s0, -deep, 0, y0, y1, color); cheek(f, s1, -deep, 0, y0, y1, color);
    on(MAT.METAL);
    block(f, s0, s1, y0 - 0.07, y0, -deep, 0.07, ALU, 'blr');
    face(f, s0, s1, y1 - 0.12, y1, -deep + 0.1, ALU);
    row(f, s0 + 0.03, s1 - 0.03, y0, y1 - 0.12, -deep, n, options);
  }
  /** A round column in front of the top storey. */
  function column(f, s, y0, y1) {
    on(MAT.RENDER);
    const R = 0.2, ring = Array.from({ length: 7 }, (_, i) => [s - Math.cos((i / 6) * Math.PI) * R, -0.24 + Math.sin((i / 6) * Math.PI) * R]);
    for (let i = 0; i < 6; i++) soup.quad(f.at(ring[i][0], y0, ring[i][1]), f.at(ring[i + 1][0], y0, ring[i + 1][1]), f.at(ring[i + 1][0], y1, ring[i + 1][1]), f.at(ring[i][0], y1, ring[i][1]), STONE);
  }
  /** Big dark panes with slim bars, from the floor to the ceiling. */
  function shopfront(f, s0, s1, y0, y1, o, pitch = 1.93, rails = []) {
    const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n;
    for (let k = 0; k < n; k++) {
      on({ k: MAT.GLASS, floor: y0, ceil: y1 + 0.1, seed: 128 + Math.floor(hashUnit(++count * 19) * 120) });
      face(f, s0 + k * w, s0 + (k + 1) * w, y0, y1, o, DARK_GLASS);
      on(MAT.METAL);
      if (k) block(f, s0 + k * w - 0.035, s0 + k * w + 0.035, y0, y1, o, o + 0.08, MULLION, 'btu');
    }
    for (const y of [y0 + 0.05, ...rails]) face(f, s0, s1, y - 0.05, y + 0.05, o + 0.06, MULLION);
  }
  /** A railing with perforated panels: foot, posts, panels, hand rail. From a to b, both [x, z]. */
  function railing(a, b, y, { kerb = true } = {}) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const f = { at: (s, yy, o = 0) => [a[0] + d[0] * s - d[1] * o, yy, a[1] + d[1] * s + d[0] * o] };
    const n = Math.max(1, Math.round(len / 1.9)), w = len / n;
    if (kerb) { on(MAT.CONCRETE); block(f, 0, len, y - 0.35, y + 0.16, -0.14, 0.14, CONCRETE, 'u'); }
    on(MAT.METAL);
    block(f, 0, len, y + 1.08, y + 1.14, -0.035, 0.035, STEEL, '');
    for (let k = 0; k <= n; k++) block(f, k * w - 0.03, k * w + 0.03, y + 0.1, y + 1.08, -0.03, 0.03, STEEL, 'tu');
    for (let k = 0; k < n; k++) {
      on(MAT.MESH);
      face(f, k * w + 0.08, (k + 1) * w - 0.08, y + 0.24, y + 0.98, 0, [0.52, 0.55, 0.58]);
      on(MAT.METAL);
      for (const yy of [y + 0.22, y + 0.97]) block(f, k * w + 0.03, (k + 1) * w - 0.03, yy, yy + 0.035, -0.015, 0.015, STEEL, 'lr');
    }
  }

  const { n: N, s: S, e: E, w: W } = SIDES;
  /* ------------------------------------------------------------------------------------------ the yard side */
  const ends = [4.3, ...COLUMNS, 165.1];
  const tops = [];                                                       // the openings of the top storey: from column to column
  for (let i = 0; i + 1 < ends.length; i++) tops.push([ends[i], ends[i + 1]]);
  {
    const inPanels = PANELS.map(([a, b]) => [a, b, SOFFIT, HIGH[0]]);
    const holes = [
      [4.3, 165.1, HIGH[0], HIGH[1]], ...inPanels, [...BOX, SOFFIT, HIGH[0]],
      ...PORCHES.map(([a, b]) => [a, b, SOFFIT, PORCH_TOP]),
    ];
    const near = [...RIBBONS.map(([a, b]) => [a, b, ...MID]), ...SMALL.map(([a, b]) => [a, b, 279.0, MID[1]])];
    on(MAT.RENDER);
    wall(N, 0, LEN, SOFFIT, TOP, holes, WHITE, near);
    for (const [a, b] of RIBBONS) ribbon(N, a, b, ...MID, 4);
    for (const [a, b] of SMALL) ribbon(N, a, b, 279.0, MID[1], Math.round((b - a) / 1.45), { lights: false });
    tops.forEach(([a, b], i) => {
      const wide = b - a, count = Math.max(1, Math.round((wide - 0.4) / 3.7));
      recess(N, a + (i ? 0.02 : 0), b, ...HIGH, count, 0.34, WHITE);
    });
    for (const t of COLUMNS) column(N, t, ...HIGH);
    for (const [a, b] of PANELS) {
      const D = 0.3, n = Math.max(1, Math.round((b - a) / 3.6));
      on(MAT.RENDER);
      cheek(N, a, -D, 0, SOFFIT, HIGH[0], WHITE); cheek(N, b, -D, 0, SOFFIT, HIGH[0], WHITE);
      for (const [y0, y1] of [[SOFFIT, 277.55], [277.55, 278.1], [280.45, 280.95], [280.95, HIGH[0] - 0.07]]) {
        on(MAT.METAL);
        for (let k = 0; k < n; k++) face(N, a + ((b - a) * k) / n + 0.012, a + ((b - a) * (k + 1)) / n - 0.012, y0 + 0.012, y1 - 0.012, -D + 0.03, PANEL);
        on(MAT.PAINT); face(N, a, b, y0, y1, -D + 0.01, shade(PANEL, 0.45));
      }
      row(N, a + 0.03, b - 0.03, 278.1, 280.45, -D, n);
    }
  }
  // the arcade: pillars of stone slabs, dark panes behind them, railings between them
  {
    const spans = [];
    let from = COURT_T[0];
    for (const [a, b] of [...PORCHES.slice(0, 2), BOX, PORCHES[2]]) { spans.push([from, a]); from = b; }
    spans.push([from, 165.1]);
    for (const [a, b] of spans) {
      on(MAT.PAVING); flat(N, a, b, -ARCADE_DEEP, 0.34, FLOOR, SETTS);
      on(MAT.RENDER); flat(N, a, b, -ARCADE_DEEP, 0, SOFFIT, shade(WHITE, 0.8));
      shopfront(N, a, b, FLOOR, SOFFIT, -ARCADE_DEEP);
      on(MAT.CONCRETE); block(N, a, b, 273.33, FLOOR, 0, 0.34, CONCRETE, 'bt');
      const posts = PILLARS.filter((p) => p > a - 0.5 && p < b + 0.5);
      for (let i = 0; i + 1 < posts.length; i++) {
        const u = posts[i] + 0.3, v = posts[i + 1] - 0.3;
        if (v - u > 1) railing([X1 - u, Z0 + 0.1], [X1 - v, Z0 + 0.1], FLOOR, { kerb: false });
      }
    }
    for (const p of PILLARS) { on(MAT.SLABS); block(N, p - 0.29, p + 0.29, p > 4 ? FLOOR : YARD - 0.1, SOFFIT, -0.52, 0.03, STONE, 'tu'); }
    // the open corner at the east end, where the way goes round the house
    on(MAT.SLABS);
    for (const o of [-3.9, -7.6]) block(N, 0.03, 0.61, YARD - 0.1, SOFFIT, o - 0.29, o + 0.29, STONE, 'tu');
    on(MAT.RENDER); flat(N, 0, COURT_T[0], -7.9, 0, SOFFIT, shade(WHITE, 0.8));
    on(MAT.PAVING); flat(N, -0.3, COURT_T[0] + 0.1, -7.9, 0.3, YARD + 0.02, SETTS);
    shopfront({ at: (s, y, o = 0) => N.at(COURT_T[0] - o, y, -s) }, ARCADE_DEEP, 7.9, YARD, SOFFIT, 0);
    shopfront({ at: (s, y, o = 0) => N.at(s, y, -7.9 + o) }, 0, COURT_T[0], YARD, SOFFIT, 0);
    on(MAT.RENDER);
    wall(N, 165.1, LEN, YARD - 2, SOFFIT, [], WHITE);                                      // the west end stands on the ground
  }
  // below the arcade: the classrooms of the court
  {
    const parts = [[COURT_T[0], BOX[0]], [BOX[1], COURT_T[1]]];
    for (const [a, b] of parts) {
      on(MAT.CONCRETE);
      wall(N, a, b, COURT - 0.3, 273.33, [], CONCRETE, [[a + 0.3, b - 0.3, 270.7, 273.1]]);
      ribbon(N, a + 0.3, b - 0.3, 270.7, 273.1, Math.round((b - a) / 3.75), { shaded: 0.45 });
    }
  }
  // the porches
  PORCHES.forEach(([a, b], i) => {
    const D = PORCH_DEEP;
    on(MAT.PAVING); flat(N, a, b, -D, 0.34, FLOOR, SETTS);
    on(MAT.RENDER);
    flat(N, a, b, -D, 0, PORCH_TOP, shade(WHITE, 0.86));
    for (const s of [a, b]) { cheek(N, s, -D, -D / 2, SOFFIT, PORCH_TOP, WHITE); cheek(N, s, -D / 2, 0, SOFFIT, PORCH_TOP, WHITE); }
    for (const s of [a, b]) {                                                                // glass beside the doors, and the edge of the floor over it
      const g = { at: (o, y, q = 0) => N.at(s + (s === a ? q : -q), y, -o) };
      shopfront(g, ARCADE_DEEP, D, FLOOR, SOFFIT, 0);
      on(MAT.PAINT); block(N, s === a ? s : s - 0.28, s === a ? s + 0.28 : s, 277.0, 277.2, -1.7, -1.35, [0.13, 0.14, 0.15], 'l');    // a flood light
    }
    shopfront(N, a, b, FLOOR, PORCH_TOP, -D, 1.8, i ? [276.1, 277.5, 278.9] : [276.2, 276.95, 277.7, 278.45, 279.2, 279.85]);
    const mid = BRIDGES[i], half = i ? 1.5 : 1.95, o = -D + 0.05;
    for (let k = 0; k < (i ? 2 : 4); k++) {                                                   // the doors: pale frames, glass, a grip
      const w = (half * 2) / (i ? 2 : 4), s = mid - half + k * w, B = 0.13;
      on({ k: MAT.GLASS, floor: FLOOR, ceil: SOFFIT, seed: 200 });
      face(N, s, s + w, FLOOR, 275.95, o + 0.02, shade(DARK_GLASS, 0.9));
      on(MAT.METAL);
      block(N, s + 0.01, s + B, FLOOR, 275.95, o, o + 0.1, FRAME, 'btu'); block(N, s + w - B, s + w - 0.01, FLOOR, 275.95, o, o + 0.1, FRAME, 'btu');
      face(N, s + B, s + w - B, FLOOR, FLOOR + 0.26, o + 0.1, FRAME); face(N, s + B, s + w - B, 275.8, 275.95, o + 0.1, FRAME);
      const grip = k % 2 ? s + B + 0.05 : s + w - B - 0.09;
      block(N, grip, grip + 0.04, 274.5, 275.2, o + 0.13, o + 0.17, STEEL, '');
    }
    if (i === 0) {
      on(MAT.PAINT);
      block(N, mid - 2.35, mid + 2.35, 276.12, 276.72, o + 0.08, o + 0.2, TEAL, 'b');
      const text = (words, s, y, cap, align) => { const p = N.at(s, y, o + 0.2); drawText(soup, words, { x: p[0], z: p[2], dir: N.dir, normal: N.normal, y, cap, out: 0.015, color: [0.97, 0.98, 0.98], align, weight: 0.13 }); };
      text('Lycée Aline Mayrisch', mid + 0.35, 276.3, 0.25, 'center');
      ['Wëllkomm', 'Bienvenue'].forEach((word, k) => text(word, mid - 2.22, 276.52 - k * 0.16, 0.075, 'start'));
      for (const side of [-1, 1]) {                                                          // the tubs beside the doors
        const s = mid + side * 2.45;
        on(MAT.PAINT); block(N, s - 0.36, s + 0.36, FLOOR, FLOOR + 0.72, -2.9, -2.18, [0.20, 0.22, 0.25], 'u');
        on(MAT.LEAF);
        for (let k = 0; k < 7; k++) bush(...N.at(s + (hashUnit(k * 5 + side) - 0.5) * 0.5, FLOOR + 0.95 + k * 0.2, -2.54 + (hashUnit(k * 9 + side) - 0.5) * 0.5), 0.34 - k * 0.02, [0.25, 0.37, 0.18], k);
      }
      // the lines of the artwork on the glass over the doors
      on(MAT.PAINT);
      const line = (s0, s1, y0, y1) => face(N, mid + s0, mid + s1, y0, y1, o + 0.1, [0.80, 0.84, 0.84]);
      for (const [s0, s1, y0, y1] of [[-2.7, -1.0, 279.35, 280.0], [0.5, 2.7, 279.35, 280.0], [-2.0, -0.4, 278.35, 279.0], [0.2, 1.6, 278.35, 279.0], [1.3, 3.0, 277.6, 278.35]]) { line(s0, s1, y0, y0 + 0.03); line(s0, s1, y1 - 0.03, y1); line(s0, s0 + 0.03, y0, y1); line(s1 - 0.03, s1, y0, y1); }
      // the plate beside the entrance
      const plate = N.at(a - 1.3, 277.1, 0.05);
      block(N, a - 1.95, a - 0.75, 277.02, 277.7, 0, 0.05, TEAL, 'b');
      ['Donner aux jeunes', 'qui nous sont confiés', 'à la fois des racines', 'et des ailes'].forEach((words, k) => drawText(soup, words, { x: N.at(a - 1.86, 0)[0], z: plate[2], dir: N.dir, normal: N.normal, y: 277.53 - k * 0.14, cap: 0.072, out: 0.012, color: [0.95, 0.97, 0.97], align: 'start', weight: 0.12 }));
    }
  });
  on(MAT.PAINT);
  drawText(soup, 'Lycée Aline Mayrisch Luxembourg', { x: N.at(3.75, 0)[0], z: Z0, dir: N.dir, normal: N.normal, y: 277.75, cap: 0.17, out: 0.03, color: [0.30, 0.32, 0.34], align: 'end', weight: 0.15 });

  /* ------------------------------------------------------------------------------------------ the court, the bridges, the railings */
  const gaps = [...BRIDGES.map((t) => [t - BRIDGE_W / 2, t + BRIDGE_W / 2]), BOX].sort((a, b) => a[0] - b[0]);
  const between = [];
  {
    let from = COURT_T[0];
    for (const [a, b] of gaps) { between.push([from, a]); from = b; }
    between.push([from, COURT_T[1]]);
  }
  on(MAT.PAVING);
  for (const [a, b] of [[COURT_T[0], BOX[0]], [BOX[1], COURT_T[1]]]) flat(N, a, b, 0, BANK[1] + 0.3, COURT + 0.02, shade(SETTS, 0.86));
  for (const [a, b] of between) {
    const n = Math.max(2, Math.round((b - a) / 1.3));
    on(MAT.LEAF);                                                                            // ivy on the bank, a little uneven
    const at = (i, j) => { const k = hashUnit(Math.round(a) * 97 + i * 31 + j * 7), e = i === 0 || i === n ? 0 : 1; return N.at(a + ((b - a) * i) / n, YARD - 0.12 - (YARD - 0.12 - COURT) * (j / 3) ** 1.15 + e * 0.35 * k * (j < 3 ? 1 : 0.1) * (j ? 1 : 0.2), BANK[0] + (BANK[1] - BANK[0]) * (j / 3) + e * 0.3 * (k - 0.5) * (j ? 1 : 0)); };
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) soup.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), paint(IVY, i * 3 + j, 0.03));
    on(MAT.CONCRETE); face(N, a, b, COURT, YARD - 0.1, EDGE - 0.14, CONCRETE);                // the wall behind it
    railing([X1 - a, Z0 - EDGE], [X1 - b, Z0 - EDGE], YARD);
    stop(N, a, EDGE, b, EDGE, YARD - 1, YARD + 1.2, 0.1);
  }
  // The edge at the two ends of the court: a concrete wall with a railing on it.
  for (const t of COURT_T) {
    const inner = t < 50 ? 1 : -1;
    on(MAT.CONCRETE); cheek(N, t + inner * 0.05, 0, EDGE, COURT - 0.2, YARD, CONCRETE);
    railing([X1 - t, Z0 - EDGE], [X1 - t, Z0 - 0.45], YARD);
    stop(N, t, EDGE, t, 0, YARD - 1, YARD + 1.2, 0.1);
    on(MAT.PAINT);
    for (let k = 0; k < 12; k++) cheek(N, t + inner * (0.07 + 0.03 * (k % 2)), 5.5, 7.6, COURT + 0.3 + k * 0.18, COURT + 0.46 + k * 0.18, k % 2 ? [0.24, 0.21, 0.19] : [0.36, 0.32, 0.29]);   // the louvres of the plant room
  }
  const outer = EDGE + 0.16;
  BRIDGES.forEach((t, i) => {
    const w = BRIDGE_W / 2, T = 0.3, top = (o) => YARD + 1.02 + (FLOOR - YARD) * (1 - o / outer);
    on(MAT.PAVING); flat(N, t - w + T, t + w - T, 0.34, outer, FLOOR, SETTS, YARD);
    on(MAT.CONCRETE);
    flat(N, t - w, t + w, 0.34, EDGE, 273.2, DARK_CONCRETE);
    for (const o of [5.0, 10.2]) block(N, t - 1.2, t + 1.2, COURT - 0.2, 273.2, o - 0.2, o + 0.2, CONCRETE, 'tu');
    for (const side of [-1, 1]) {
      const a = side < 0 ? t - w : t + w - T, b = a + T, edge = side < 0 ? a + 0.05 : b - 0.05, inner = side < 0 ? b - 0.13 : a + 0.13, END = 0.36;
      on(MAT.CONCRETE);
      const P = (s, o, y) => N.at(s, y, o);
      for (const s of [a, b]) for (const [o0, o1] of [[END, 5], [5, 10], [10, outer]]) soup.quad(P(s, o0, 273.2), P(s, o1, 273.2), P(s, o1, top(o1)), P(s, o0, top(o0)), STONE);
      soup.quad(P(a, END, top(END)), P(b, END, top(END)), P(b, outer, top(outer)), P(a, outer, top(outer)), shade(STONE, 1.06));
      for (const o of [END, outer]) face(N, a, b, 272.9, top(o), o, STONE);
      // the steel rail on its short posts along the outer edge, the flower boxes inside of it
      const n = 5, rail = (o) => top(o) + 0.2;
      on(MAT.METAL);
      const [r0, r1] = [0.5, outer - 0.12];
      for (const [u, v] of [[-0.025, -0.025], [0.025, 0.025]]) soup.quad(P(edge + u, r0, rail(r0) - 0.05), P(edge + u, r1, rail(r1) - 0.05), P(edge + v, r1, rail(r1) + 0.05), P(edge + v, r0, rail(r0) + 0.05), STEEL);
      soup.quad(P(edge - 0.025, r0, rail(r0) + 0.05), P(edge + 0.025, r0, rail(r0) + 0.05), P(edge + 0.025, r1, rail(r1) + 0.05), P(edge - 0.025, r1, rail(r1) + 0.05), shade(STEEL, 1.1));
      for (let k = 0; k <= n; k++) { const o = r0 + 0.1 + ((r1 - r0 - 0.2) * k) / n; block(N, edge - 0.025, edge + 0.025, top(o) - 0.01, rail(o) - 0.05, o - 0.04, o + 0.04, STEEL, 'tu'); }
      for (let k = 0; k < n; k++) {
        const o = r0 + 0.1 + ((r1 - r0 - 0.2) * (k + 0.5)) / n, y = top(o);
        on(MAT.PAINT); block(N, inner - 0.1, inner + 0.1, y, y + 0.17, o - 0.42, o + 0.42, [0.17, 0.18, 0.20], 'u');
        on(MAT.LEAF);
        [[-0.27, [0.72, 0.30, 0.42]], [0.0, [0.30, 0.44, 0.18]], [0.27, k % 2 ? [0.80, 0.76, 0.58] : [0.78, 0.38, 0.50]]].forEach(([u, c], m) => bush(...N.at(inner, y + 0.27, o + u), 0.16 + 0.03 * hashUnit(k * 7 + m), c, k * 3 + m + i * 40));
      }
      stop(N, side < 0 ? a + T / 2 : b - T / 2, EDGE, side < 0 ? a + T / 2 : b - T / 2, 0, YARD - 1, YARD + 1.3, T / 2);
    }
    // Two low stones at the head of the bridge keep cars out, people walk between them. Too low for a wall of the walker, high enough for a wheel.
    on(MAT.CONCRETE);
    for (const u of [-0.62, 0.62]) block(N, t + u - 0.2, t + u + 0.2, YARD - 0.1, YARD + 0.42, outer + 0.45, outer + 0.85, CONCRETE, 'u');
    stop(N, t - w, outer + 0.65, t + w, outer + 0.65, YARD - 1, YARD + 0.3, 0.05);
    if (i) {                                                                                  // the orange bins
      const s = t + w + 0.75;
      on(MAT.PAINT); block(N, s - 0.2, s + 0.2, YARD + 0.45, YARD + 1.15, outer + 0.1, outer + 0.42, ORANGE, '');
      block(N, s - 0.13, s + 0.13, YARD + 0.95, YARD + 1.06, outer + 0.4, outer + 0.43, [0.12, 0.10, 0.09], 'b');
      on(MAT.METAL); block(N, s - 0.03, s + 0.03, YARD - 0.1, YARD + 0.5, outer + 0.2, outer + 0.26, STEEL, 'tu');
    }
  });
  for (const x of [3677.8, 3799.9]) vent(x, 9958.6);

  /* ------------------------------------------------------------------------------------------ the newer part in the middle: dark metal over a glazed hall */
  {
    const [a, b] = BOX, bottom = 277.3, top = 281.5;
    on(MAT.PAVING); flat(N, a, b, BOX_N - 1.2, EDGE + 0.16, FLOOR, SETTS, YARD);               // the way in from the yard
    on(MAT.CONCRETE);
    for (const s of [a, b]) { cheek(N, s, 0, EDGE, COURT - 0.2, FLOOR - 0.02, CONCRETE); stop(N, s, EDGE, s, 0, YARD - 1, TOP, 0.1); }
    for (const s of [a, b]) railing([X1 - s, Z0 - EDGE], [X1 - s, Z0 - BOX_N + 0.9], FLOOR - 0.04);
    on(MAT.RENDER);
    const F = BOX_N - 1.2;                                                                    // the hall stands back under the box
    for (const s of [a + 0.3, b - 0.3]) for (const [o0, o1] of [[0, F / 2], [F / 2, F]]) cheek(N, s, o0, o1, FLOOR - 0.1, bottom, OCHRE);
    for (const [u, v] of [[a + 0.3, a + 1.3], [b - 1.3, b - 0.3]]) face(N, u, v, FLOOR, bottom, F, OCHRE);
    shopfront(N, a + 1.3, b - 1.3, FLOOR, bottom, F - 0.05, 1.7, [276.1]);
    on(MAT.METAL);
    for (const u of [-1.7, -0.02, 1.66]) block(N, (a + b) / 2 + u - 0.06, (a + b) / 2 + u + 0.1, FLOOR, 276.1, F - 0.05, F + 0.06, FRAME, 'btu');
    stop(N, a, F, b, F, YARD - 1, TOP, 0.1);
    stop(N, a, EDGE + 0.9, b, EDGE + 0.9, YARD - 1, YARD + 0.3, 0.05);
    on(MAT.CONCRETE);
    for (let k = 0; k < 9; k++) { const s = a + 0.9 + ((b - a - 1.8) * k) / 8; block(N, s - 0.2, s + 0.2, YARD - 0.1, YARD + 0.42, EDGE + 0.7, EDGE + 1.1, CONCRETE, 'u'); }
    darkBox(N, a, b, bottom, top, 0, BOX_N);
    const u = LEN - b, v = LEN - a;
    darkBox(S, u, v, 275.6, top, 0, BOX_S);
    // under the dark box on the street side: white, with louvres in front of the windows
    on(MAT.RENDER);
    const holes = [0, 1, 2, 3].map((k) => [u + 1.5 + k * 3.6, u + 4.0 + k * 3.6, 271.6, 274.9]);
    wall(S, u, v, 269.5, 275.6, holes, WHITE, [], 1.9);
    for (const s of [u, v]) cheek(S, s, 0, 1.9, 269.5, 275.6, WHITE);
    for (const [p, q, y0, y1] of holes) {
      on({ k: MAT.GLASS, floor: y0 - 1, ceil: y1 + 0.3, seed: 180 }); face(S, p, q, y0, y1, 1.6, GLASS);
      on(MAT.METAL);
      for (let y = y0 + 0.25; y < y1; y += 0.36) block(S, p, q, y, y + 0.1, 1.68, 1.86, FRAME, 'blr');
      on(MAT.RENDER); for (const s of [p, q]) cheek(S, s, 1.6, 1.9, y0, y1, WHITE); flat(S, p, q, 1.6, 1.9, y1, WHITE); flat(S, p, q, 1.6, 1.9, y0, WHITE);
    }
  }

  /** A box clad in dark metal sheets with a band of windows behind slats. */
  function darkBox(f, a, b, y0, y1, o0, o1) {
    const band = [y0 + (y1 - y0) * 0.42, y0 + (y1 - y0) * 0.74], n = 5, w = (b - a) / n;
    on(MAT.PAINT); face(f, a, b, y0, y1, o1 - 0.06, JOINT);
    for (const s of [a, b]) cheek(f, s + (s === a ? 0.06 : -0.06), o0, o1, y0, y1, JOINT);
    on(MAT.METAL);
    for (const [p, q] of [[y0, (y0 + band[0]) / 2], [(y0 + band[0]) / 2, band[0]], [band[1], y1]]) {
      for (let k = 0; k < n; k++) face(f, a + k * w + 0.015, a + (k + 1) * w - 0.015, p + 0.015, q - 0.015, o1, paint(BLACK_BOX, k * 3 + Math.round(p), 0.05));
    }
    for (const s of [a, b]) for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) cheek(f, s, o0 + ((o1 - o0) * j) / 3 + 0.015, o0 + ((o1 - o0) * (j + 1)) / 3 - 0.015, y0 + ((y1 - y0) * k) / 3 + 0.015, y0 + ((y1 - y0) * (k + 1)) / 3 - 0.015, paint(BLACK_BOX, j + k * 5, 0.05));
    flat(f, a, b, o0, o1, y0, shade(BLACK_BOX, 1.2));
    for (const [s0, s1] of [[a, a + 0.9], [b - 0.9, b]]) face(f, s0, s1, ...band, o1, BLACK_BOX);
    on({ k: MAT.GLASS, floor: band[0] - 1, ceil: band[1] + 0.5, seed: 190 });
    for (let k = 0; k < n; k++) { const s0 = a + 0.9 + ((b - a - 1.8) * k) / n; face(f, s0, s0 + (b - a - 1.8) / n, ...band, o1 - 0.05, DARK_GLASS); }
    on(MAT.METAL);
    for (let y = band[0] + 0.1; y < band[1]; y += 0.19) block(f, a + 0.9, b - 0.9, y, y + 0.045, o1 - 0.02, o1 + 0.05, shade(BLACK_BOX, 1.5), 'blr');
    on(MAT.ROOF); flat(f, a, b, o0, o1, y1, [0.56, 0.60, 0.64]);
    on(MAT.METAL); block(f, a - 0.03, b + 0.03, y1 - 0.05, y1 + 0.12, o1 - 0.1, o1 + 0.03, shade(BLACK_BOX, 1.3), 'b');
    for (const s of [a, b]) block(f, s - 0.05, s + 0.05, y1 - 0.05, y1 + 0.12, o0, o1, shade(BLACK_BOX, 1.3), 'bu');
  }

  /* ------------------------------------------------------------------------------------------ the street side */
  {
    const ribbons = [[6.0, 51.0], [74.6, 104.6], [109.4, 157.6]], levels = [MID, [274.35, 276.95], [270.75, 273.35]];
    const near = ribbons.flatMap(([a, b]) => levels.map((l) => [a, b, ...l]));
    const tall = [[54.6 - 3.4, 54.45], [71.0, 73.9]];
    const columns = []; for (let s = 4.3; s < LEN - 4; s += 7.68) columns.push(Math.round(s * 100) / 100);
    const end = columns.at(-1);
    on(MAT.RENDER);
    wall(S, 0, LEN, COURT - 1, TOP, [[4.3, end, ...HIGH], [54.5, 70.9, 269, HIGH[0]], [105.6, 108.3, COURT, HIGH[0]], ...tall.map(([a, b]) => [a + 0.3, b - 0.2, 271, HIGH[0] - 0.4])], WHITE, near);
    on(MAT.RENDER); face(S, 105.6, 108.3, COURT - 1, HIGH[0], 0.12, [0.93, 0.68, 0.20]);          // the yellow strip
    for (const s of [105.6, 108.3]) cheek(S, s, 0, 0.12, COURT, HIGH[0], [0.93, 0.68, 0.20]);
    flat(S, 105.6, 108.3, 0, 0.12, HIGH[0], [0.93, 0.68, 0.20]);
    for (const [a, b] of ribbons) for (const l of levels) ribbon(S, a, b, ...l, Math.round((b - a) / 3.75), { shaded: 0.5 });
    for (let i = 0; i + 1 < columns.length; i++) recess(S, columns[i], columns[i + 1], ...HIGH, 2, 0.34, WHITE, { shaded: 0.5 });
    for (const s of columns.slice(1, -1)) column(S, s, ...HIGH);
    for (const [a, b] of tall) { shopfront(S, a + 0.3, b - 0.2, 271, HIGH[0] - 0.4, -0.2, 1.4, [274, 277.5]); on(MAT.RENDER); for (const s of [a + 0.3, b - 0.2]) cheek(S, s, -0.2, 0, 271, HIGH[0] - 0.4, WHITE); }
    stop(S, 0, 0, LEN, 0, COURT - 4, TOP, 0.3);
    stop(S, 54.5, BOX_S, 70.9, BOX_S, COURT - 4, TOP, 0.1);
  }
  // The way along the street side lies behind a concrete wall with round openings, for the car park below (photo 103).
  {
    const O = 5.7, low = 265.2, rim = 270.95, holes = [268.9, 269.75], from = TERRACE[0] - X0, to = TERRACE[2] - X0, LONG = to - from;
    on(MAT.PAVING); flat(S, from, to, 0, O, COURT + 0.06, SETTS);
    on(MAT.CONCRETE);
    for (let k = 0; k < 18; k++) {
      const s0 = from + (LONG * k) / 18, s1 = from + (LONG * (k + 1)) / 18;
      face(S, s0, s1, low, rim - 1.25, O, [0.50, 0.50, 0.49]);
      face(S, s0 + 0.01, s1 - 0.01, rim - 1.2, rim, O + 0.06, [0.60, 0.61, 0.62]);
      flat(S, s0, s1, O - 0.2, O + 0.06, rim, CONCRETE); face(S, s0, s1, COURT, rim, O - 0.2, CONCRETE);
    }
    flat(S, from, to, O - 0.1, O + 0.06, rim - 1.2, JOINT);
    for (const s of [from, to]) { block(S, s - 0.12, s + 0.12, low, rim, 0, O + 0.06, CONCRETE, 'bu'); stop(S, s, 0, s, O, COURT - 6, rim, 0.12); }
    on(MAT.PAINT);
    for (let s = from + 2.2; s < to - 1; s += 2.58) for (const y of holes) {
      const ring = Array.from({ length: 10 }, (_, i) => S.at(s + Math.cos((i / 10) * Math.PI * 2) * 0.13, y - 0.6 + Math.sin((i / 10) * Math.PI * 2) * 0.13, O + 0.012));
      for (let i = 1; i < 9; i++) soup.tri(ring[0], ring[i], ring[i + 1], [0.07, 0.07, 0.08]);
    }
    stop(S, from, O, to, O, COURT - 6, rim, 0.12);
  }
  /* ------------------------------------------------------------------------------------------ the two ends */
  for (const f of [E, W]) {
    const m = f === E ? 11.2 : 18.5, win = [m, m + 3.4], low = f === E ? [DEEP - 7.9, DEEP] : null;
    const holes = [[...win, 274.6, 283.8]];
    if (low) holes.push([...low, YARD - 3, SOFFIT]);
    on(MAT.RENDER); wall(f, 0, DEEP, COURT - 2, TOP, holes, WHITE);
    for (const s of win) cheek(f, s, -0.3, 0, 274.6, 283.8, WHITE);
    flat(f, ...win, -0.3, 0, 283.8, WHITE);
    for (const [y0, y1] of [[274.6, 277.1], [278.0, 280.6], [281.4, 283.8]]) row(f, win[0] + 0.02, win[1] - 0.02, y0, y1, -0.3, 1);
    on(MAT.METAL);
    for (const [y0, y1] of [[277.1, 278.0], [280.6, 281.4]]) face(f, ...win, y0, y1, -0.26, PANEL);
    flat(f, ...win, -0.3, 0.06, 274.6, ALU);
  }
  stop(E, 0, 0, DEEP - 7.9, 0); stop(W, 0, 0, DEEP, 0);
  stop(N, 0, -7.9, COURT_T[0], -7.9); stop(N, COURT_T[0], -7.9, COURT_T[0], -ARCADE_DEEP);
  stop(N, 165.1, 0, LEN, 0);
  for (const o of [-0.25, -3.9, -7.6]) stop(N, 0.32, o, 0.32, o, YARD - 1, SOFFIT, 0.3);
  // along the arcade: the railing between the pillars; in the porches: the glass and the doors
  {
    let from = COURT_T[0];
    for (const [a, b] of PORCHES) {
      stop(N, from, 0, a, 0, YARD - 1, TOP, 0.1); from = b;
      for (const s of [a, b]) { stop(N, s, -ARCADE_DEEP, s, -PORCH_DEEP, YARD - 1, TOP, 0.05); }
      stop(N, a, -PORCH_DEEP, b, -PORCH_DEEP, YARD - 1, TOP, 0.1);
      const t = BRIDGES[PORCHES.findIndex((p) => p[0] === a)], w = BRIDGE_W / 2;
      for (const [u, v] of [[a, t - w], [t + w, b]]) { stop(N, u, 0.25, v, 0.25, YARD - 1, YARD + 1.3, 0.1); railing([X1 - u, Z0 - 0.2], [X1 - v, Z0 - 0.2], FLOOR, { kerb: false }); }
    }
    stop(N, from, 0, 165.1, 0, YARD - 1, TOP, 0.1);
  }

  // the lift tower at the west end
  on(MAT.RENDER);
  block(W, 10.7, 14.8, 266, 281, 0, 3.7, WHITE);
  for (const [s0, o0, s1, o1] of [[10.7, 0, 10.7, 3.7], [10.7, 3.7, 14.8, 3.7], [14.8, 3.7, 14.8, 0]]) stop(W, s0, o0, s1, o1);

  /* ------------------------------------------------------------------------------------------ the roof */
  {
    on(MAT.ROOF);
    for (let k = 0; k < 10; k++) flat(N, (LEN * k) / 10, (LEN * (k + 1)) / 10, -DEEP, 0, ROOF, [0.62, 0.63, 0.64]);
    on(MAT.METAL);
    for (const [f, len] of [[N, LEN], [S, LEN], [E, DEEP], [W, DEEP]]) {
      block(f, -0.09, len + 0.09, TOP - 0.1, TOP + 0.05, -0.32, 0.09, ALU, 'bl r');
      face(f, 0.3, len - 0.3, ROOF, TOP, -0.3, shade(WHITE, 0.8));
    }
    for (const x of [3685.4, 3747.5, 3792.3]) {
      on(MAT.METAL); soup.box(x, ROOF, 9979.3, 7.6, 0.5, 5.9, 0, ALU, { topColor: ALU });
      on({ k: MAT.GLASS, floor: 270, ceil: 290, seed: 210 }); soup.box(x, ROOF + 0.5, 9979.3, 7.2, 0.02, 5.5, 0, GLASS);
    }
    on(MAT.METAL);
    for (const x of [3668, 3700, 3731, 3771, 3809]) soup.box(x, ROOF, 9976.5, 1.5, 0.9, 1.1, 0, PANEL);
    for (const x of [3663, 3817]) soup.box(x, ROOF, 9976.6, 5.6, 0.7, 0.9, 0, MULLION);
  }

  /** A plant: a low mound of leaves with sprigs of `color` standing out of it. */
  function bush(x, y, z, r, color, seed) {
    const k = (i) => hashUnit(seed * 11 + i), turn = (a, q, h) => [x + Math.cos(a) * q, y + h, z + Math.sin(a) * q], SIDES = 6, SPRIGS = 22;
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2, b = ((i + 1) / SIDES) * Math.PI * 2;
      soup.quad(turn(a, r * 0.75, -r), turn(b, r * 0.75, -r), turn(b, r, 0), turn(a, r, 0), paint([0.20, 0.29, 0.13], seed + i, 0.15));
      soup.tri(turn(a, r, 0), turn(b, r, 0), [x, y + r * 0.6, z], paint([0.27, 0.37, 0.17], seed + i, 0.15));
    }
    for (let i = 0; i < SPRIGS; i++) {
      const a = k(i) * Math.PI * 2, q = r * 0.95 * Math.sqrt(k(i + 20)), w = r * 0.13, h = r * (0.75 + 0.75 * k(i + 40)), lean = 1 + 0.45 * k(i + 60), side = a + 1.2 + k(i + 80);
      const foot = turn(a, q, 0), d = [Math.cos(side) * w, Math.sin(side) * w], tip = turn(a, q * lean, h), mid = (sign) => [foot[0] + d[0] * sign + (tip[0] - foot[0]) * 0.5, y + h * 0.55, foot[2] + d[1] * sign + (tip[2] - foot[2]) * 0.5];
      soup.tri(foot, mid(1), mid(-1), paint(color, seed + i, 0.2)); soup.tri(mid(-1), mid(1), tip, paint(shade(color, 1.15), seed + i, 0.2));
    }
  }
  /** The big air vent of stainless steel in the court: louvres below, cut off at a slant on top. */
  function vent(x, z) {
    const R = 0.92, n = 26, low = 272.35, P = (i, r, y) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
    const INOX = [0.72, 0.73, 0.73];
    on(MAT.STEEL);
    soup.frustum(x, z, R * 0.94, R * 0.94, COURT, 270.9, n, INOX, { cap: false });
    for (let k = 0; k < 8; k++) soup.frustum(x, z, R * 1.1, R * 0.95, 270.8 + k * 0.19, 270.8 + k * 0.19 + 0.17, n, shade(INOX, 0.8 + 0.2 * (k % 2)), { cap: false });
    soup.frustum(x, z, R * 1.12, R, low - 0.02, low + 0.12, n, INOX, { cap: false });
    const cut = (i) => 274.75 + 0.95 * Math.sin((i / n) * Math.PI * 2) + 0.25 * Math.cos((i / n) * Math.PI * 2);        // the slant looks at the yard
    for (let i = 0; i < n; i++) {
      soup.quad(P(i, R, low + 0.12), P(i + 1, R, low + 0.12), P(i + 1, R, cut(i + 1)), P(i, R, cut(i)), INOX);
      soup.tri([x, 274.75, z], P(i, R, cut(i)), P(i + 1, R, cut(i + 1)), shade(INOX, 1.15));
    }
  }
  soup.mat = MAT.PAINT;
  return walls;
}
