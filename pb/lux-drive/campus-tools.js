/* The drawing tools of the schools built by hand (campus-laml.js, campus-lmrl.js).  A frame `f` is one side of a house: f.at(s, y, out), s metres from
 * left to right for somebody in front of it.  Every tool sets what its faces are made of (soup.mat).  Pure (no THREE). */
import { MAT } from './landmark-soup.js';
import { hashUnit, shade } from './campus-kit.js';

export const ALU = [0.74, 0.76, 0.78], FRAME = [0.82, 0.835, 0.845], JOINT = [0.10, 0.11, 0.12], STEEL = [0.55, 0.58, 0.61], CONCRETE = [0.70, 0.69, 0.66];
export const GLASS = [0.62, 0.72, 0.80], DARK_GLASS = [0.40, 0.47, 0.50], MULLION = [0.34, 0.36, 0.38];

export function tools(soup) {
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
  return { on, face, flat, cheek, block, wall, row, ribbon, recess, shopfront, railing };
}
