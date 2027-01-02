/* The Lycée Michel Rodange, by hand, after the photos "LMRL 2008" and "Luxembourg, vue aérienne du quartier Hollerich (101)" (Wikimedia Commons), the
 * orthophoto and the official footprint: a school of sand-coloured concrete from rows of small deep windows, one every 1.85 m, with red blind boxes and
 * mustard frames between blank gables, and the newer white hall in front of it with its relief of pyramids.  The pavilions look at the schoolyard of the
 * Lycée Aline Mayrisch.  Heights are absolute.  Pure (no THREE). */
import { MAT } from './landmark-soup.js';
import { edgeWalls } from './landmark-util.js';
import { hashUnit, shade } from './campus-kit.js';
import { solarField } from './campus-roofs.js';
import { tools, ALU, CONCRETE, DARK_GLASS, FRAME, GLASS, JOINT, MULLION, STEEL } from './campus-tools.js';

/** m from window to window; the shader lays the joints of the concrete panels on it (campus-material.js). */
export const BAY = 1.85;
const STOREY = 3.5, DEEP = 0.42;            // m: how far the windows lie in the wall
const HEAD = 1.25;                          // m from the edge of the roof to the first row of windows
const OPEN = 2.55, PANE = 1.98;             // m: an opening in front, and the window at the back of it
const PIER = [0.13, 0.24];                  // m: half a pier, in front and at the window
const PARAPET = 0.75, FOOT = 1.5, BURIED = 0.35;
const NO_JOINT = 255;
const ORIGIN = [32192, 66032];              // of the coordinates in the game, where the shader counts

const SAND = [0.70, 0.60, 0.47], SEDUM = [0.37, 0.34, 0.25], MUSTARD = [0.62, 0.45, 0.13];
const PLANT = [0.76, 0.82, 0.88], HALL = [0.84, 0.865, 0.885], SLATE_BLUE = [0.47, 0.53, 0.59], DECK = [0.78, 0.76, 0.72];

/** Where the outer stair stands [x0, z0, x1, z1]: no trees there. */
export const STAIR = [3667, 9934, 3680, 9938.5];

/** The four sides of a rectangle as frames, s from left to right for somebody in front of it. */
const box = (x0, z0, x1, z1) => ({
  n: { at: (s, y, o = 0) => [x1 - s, y, z0 - o], len: x1 - x0, along: 0 },
  s: { at: (s, y, o = 0) => [x0 + s, y, z1 + o], len: x1 - x0, along: 0 },
  e: { at: (s, y, o = 0) => [x1 + o, y, z1 - s], len: z1 - z0, along: 2 },
  w: { at: (s, y, o = 0) => [x0 - o, y, z0 + s], len: z1 - z0, along: 2 },
});

export function lmrl(soup, ground) {
  const { on, face, flat, cheek, block, wall, row, shopfront, railing } = tools(soup);
  const walls = [];
  let count = 0;
  const level = (f, s) => { const [x, , z] = f.at(s, 0, 0.3); return ground(x, z); };
  const lowest = (f) => Math.min(level(f, 0), level(f, f.len / 2), level(f, f.len)) - FOOT;
  const solid = (ring, y0, y1) => walls.push(...edgeWalls(ring, 0.3, 'campus-lmrl').map((w) => ({ ...w, y0, y1 })));

  /** The concrete of a side, its joints counted from metre `s`. */
  const panels = (f, s) => {
    const at = f.at(s, 0)[f.along] + ORIGIN[f.along / 2];
    return { k: MAT.PRECAST, seed: Math.round(((((at % BAY) + BAY) % BAY) / BAY) * 250) };
  };

  /** A row of windows from `from` on: one pane each, a slope for a sill, a pier that widens towards the glass. */
  function windows(f, from, bays, top) {
    const to = from + bays * BAY, low = top - OPEN, glass = [top - 0.05 - PANE, top - 0.05];
    on({ k: MAT.PRECAST, seed: NO_JOINT });
    flat(f, from, to, -DEEP, 0, top, SAND);
    flat(f, from, to, -DEEP, 0, glass[0], shade(SAND, 0.82), low);
    for (const s of [from, to]) cheek(f, s, -DEEP, 0, low, top, SAND);
    for (let k = 0; k <= bays; k++) {
      const s = from + k * BAY, [a, b] = PIER;
      on(panels(f, from));
      face(f, Math.max(from, s - a), Math.min(to, s + a), low, top, 0, SAND);
      on({ k: MAT.PRECAST, seed: NO_JOINT });
      if (k) soup.quad(f.at(s - a, low, 0), f.at(s - b, low, -DEEP), f.at(s - b, top, -DEEP), f.at(s - a, top, 0), SAND);
      if (k < bays) soup.quad(f.at(s + b, low, -DEEP), f.at(s + a, low, 0), f.at(s + a, top, 0), f.at(s + b, top, -DEEP), SAND);
      if (k === bays) break;
      const [x, , z] = f.at(s + b, 0, -DEEP);
      on({ k: MAT.WINDOW, seed: Math.floor(hashUnit(++count * 7) * 250), left: [x, z], base: glass[0] });
      face(f, s + b, s + BAY - b, ...glass, -DEEP, MUSTARD);
    }
  }

  /** One side of concrete. `fields`: [first metre, number of windows across, first row, rows down], `more`: other holes in it. */
  function side(f, top, fields = [], more = []) {
    const holes = [], low = lowest(f);
    for (const [from, bays, first = 0, rows = 9] of fields) {
      for (let r = first; r < first + rows; r++) {
        const head = top - HEAD - r * STOREY;
        let start = null;
        for (let k = 0; k <= bays; k++) {                                     // a row ends where the hill begins
          const s = from + k * BAY, free = k < bays && head - OPEN > Math.max(level(f, s), level(f, s + BAY)) + BURIED;
          if (free && start === null) start = k;
          if (free || start === null) continue;
          holes.push([from + start * BAY, s, head - OPEN, head]);
          windows(f, from + start * BAY, k - start, head);
          start = null;
        }
      }
    }
    on(panels(f, fields.length ? fields[0][0] : 0.4));
    wall(f, 0, f.len, low, top, [...holes, ...more], SAND);
  }

  /** The roof between low walls, with plants on it, and the metal on its edge. */
  function roof(b, top, color = SEDUM) {
    const W = 0.3;
    const plants = color === SEDUM;
    on(plants ? MAT.LEAF : MAT.PAVING);
    const n = Math.ceil(b.s.len / 9);
    for (let k = 0; k < n; k++) flat(b.s, (b.s.len * k) / n, (b.s.len * (k + 1)) / n, -b.e.len, 0, top - PARAPET, color);
    for (const f of Object.values(b)) {
      on(MAT.CONCRETE); face(f, W, f.len - W, top - PARAPET, top, -W, shade(CONCRETE, 0.8));
      on(MAT.METAL); block(f, -0.05, f.len + 0.05, top - 0.02, top + 0.06, -W, 0.05, ALU, 'blr');
    }
  }
  /** A body of the school: its rectangle, the edge of its roof, the windows of each side. */
  function body(rect, top, sides, blank = '') {
    const b = box(...rect), [x0, z0, x1, z1] = rect;
    for (const k of 'nsew') if (!blank.includes(k)) side(b[k], top, ...(sides[k] || []));
    roof(b, top);
    solid([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], lowest(b.s) - 8, top);
    return b;
  }
  /** The plant on the roof: a box of pale sheets with fans on it. */
  function plant(x0, z0, x1, z1, low, high) {
    const b = box(x0, z0, x1, z1);
    on(MAT.METAL);
    for (const f of Object.values(b)) { const n = Math.ceil(f.len / 1.5); for (let k = 0; k < n; k++) face(f, (f.len * k) / n + 0.01, (f.len * (k + 1)) / n - 0.01, low, high, 0, PLANT); }
    flat(b.s, 0, b.s.len, -b.e.len, 0, high, PLANT);
    for (let x = x0 + 1.5; x < x1 - 1; x += 2.6) soup.box(x, high, (z0 + z1) / 2, 2.1, 0.35, z1 - z0 - 1, 0, [0.9, 0.92, 0.94]);
  }
  const solar = (top, field) => { on(MAT.METAL); solarField(soup, top - PARAPET, field); };
  /** The stairwells between the pavilions: wide windows in grey sheets, one above the other. */
  function stairwell(f, s0, s1, top) {
    const holes = [], low = lowest(f);
    for (let y = top - 1.1; y - 2.5 > low + FOOT + 0.3; y -= STOREY) {
      holes.push([s0, s1, y - 2.5, y]);
      row(f, s0, s1, y - 2.5, y, -0.12, 2, { shaded: 0.2 });
      on(MAT.METAL); for (const s of [s0, s1]) cheek(f, s, -0.12, 0, y - 2.5, y, SLATE_BLUE); flat(f, s0, s1, -0.12, 0.05, y - 2.5, SLATE_BLUE); flat(f, s0, s1, -0.12, 0, y, SLATE_BLUE);
    }
    on(panels(f, 0.4)); wall(f, 0, f.len, low, top, holes, SAND);
  }

  /* ------------------------------------------------------------------------------------------ the two pavilions beside the schoolyard */
  const PAIR = [[[9.0, 2, 0, 1]]];                                        // the door to the outer stair and the window beside it
  const south = body([3660, 9916.2, 3681, 9934.2], 286.25, { w: [[[0.7, 9]]], e: [[[0.65, 9]]], s: [[[9.0, 2, 0, 2]]] });
  solar(286.25, [3670.5, 9925, 13, 14, 90]);
  body([3658, 9888.5, 3679, 9907.4], 288.15, { w: [[[0.2, 10]]], e: [[[0.2, 10]]] });
  solar(288.15, [3668, 9898, 15, 15, 90]);
  {
    const b = box(3666.2, 9907.4, 3678.4, 9916.2), top = 286.0, y = level(b.e, 4.4), door = [2.2, 6.4, y, y + 2.9];
    stairwell(b.w, 2.6, 6.2, top);
    side(b.e, top, [], [door, [2.2, 6.4, y + 4.1, y + 6.6], [2.2, 6.4, y + 7.6, y + 10.1]]);
    for (const [s0, s1, y0, y1] of [door, [2.2, 6.4, y + 4.1, y + 6.6], [2.2, 6.4, y + 7.6, y + 10.1]]) {
      shopfront(b.e, s0, s1, y0, y1, -0.3, 1.05, y0 === y ? [y + 2.2] : []);
      on({ k: MAT.PRECAST, seed: NO_JOINT }); for (const s of [s0, s1]) cheek(b.e, s, -0.3, 0, y0, y1, SAND); flat(b.e, s0, s1, -0.3, 0, y1, SAND); flat(b.e, s0, s1, -0.3, 0, y0, SAND);
    }
    on(MAT.METAL); block(b.e, 1.8, 6.8, y + 3.0, y + 3.16, 0, 1.6, ALU, 'b');
    roof(b, top);
    plant(3661.5, 9908.2, 3668.6, 9915.4, 284, 287.9);
    solid([[3666.2, 9907.4], [3678.4, 9907.4], [3678.4, 9916.2], [3666.2, 9916.2]], y - 8, top);
  }
  outerStair(south.s, 8.4, 286.25 - HEAD - OPEN + 0.25);
  body([3666, 9875.8, 3679.3, 9888.5], 285.6, { w: [[[0.8, 6]]], e: [[[0.8, 6]]] }, 'ns');

  /* ------------------------------------------------------------------------------------------ the main building, its corner over the garden and the north wing */
  const TOP = 295.2;
  const small = [0, 1, 2].map((k) => [74.2, 75.3, TOP - 3.0 - k * STOREY, TOP - 1.9 - k * STOREY]);
  const main = body([3605.5, 9850.8, 3688.4, 9875.8], TOP, {
    s: [[[11.3, 27], [62.2, 2]], small], n: [[[13.5, 27]]], e: [[[1.4, 12]]], w: [[[0.6, 7]]],
  });
  for (const [s0, s1, y0, y1] of small) {
    on({ k: MAT.GLASS, floor: y0 - 1.5, ceil: y1 + 0.4, seed: 190 }); face(main.s, s0, s1, y0, y1, -0.2, GLASS);
    on({ k: MAT.PRECAST, seed: NO_JOINT }); for (const s of [s0, s1]) cheek(main.s, s, -0.2, 0, y0, y1, SAND); flat(main.s, s0, s1, -0.2, 0, y1, SAND); flat(main.s, s0, s1, -0.2, 0, y0, SAND);
  }
  solar(TOP, [3643, 9857, 34, 9, 0]); solar(TOP, [3640, 9869, 42, 9, 0]);
  plant(3610.5, 9852.6, 3622, 9858.6, TOP - PARAPET, TOP + 2.2);
  plant(3667, 9865.8, 3674.6, 9873.6, TOP - PARAPET, TOP + 2.0);
  {
    const b = box(3676, 9851.8, 3687.4, 9858.6);
    for (const f of Object.values(b)) { on(panels(f, 0)); wall(f, 0, f.len, TOP - PARAPET, TOP + 2, [], SAND); }
    on(MAT.ROOF); flat(b.s, 0, b.s.len, -b.e.len, 0, TOP + 2, [0.42, 0.42, 0.42]);
  }
  {                                                                            // the blank corner hangs over its two lower storeys
    const top = 293.4, over = top - HEAD - 3 * STOREY + 0.55, IN = 0.5;
    const b = box(3604.9, 9865, 3616.4, 9878), low = box(3604.9, 9865, 3616.4, 9878 - IN);
    for (const k of 'wes') {
      const f = k === 's' ? b.s : b[k], g = low[k], rows = k === 's' ? [] : [[0.9, 6, 0, 3]];
      const holes = rows.flatMap(([s, n, r, m]) => Array.from({ length: m }, (_, i) => [s, s + n * BAY, top - HEAD - (r + i) * STOREY - OPEN, top - HEAD - (r + i) * STOREY]));
      if (k === 'w') for (const h of holes) windows(f, 0.9, 6, h[3]);
      on(panels(f, 0.4)); wall(f, 0, f.len, over, top, k === 'w' ? holes : [], SAND);
      const under = [], first = k === 'w' ? 0.9 : 1.1, n = k === 'e' ? 0 : k === 'w' ? 6 : 5;
      for (let r = 3; n && r < 5; r++) {
        const head = top - HEAD - r * STOREY;
        if (head - OPEN < level(g, first) + BURIED) break;
        windows(g, first, n, head); under.push([first, first + n * BAY, head - OPEN, head]);
      }
      on(panels(g, first)); wall(g, 0, g.len, lowest(g), over, under, SAND);
    }
    on({ k: MAT.PRECAST, seed: NO_JOINT }); flat(b.s, 0, b.s.len, -IN, 0, over, shade(SAND, 0.8));
    roof(b, top);
    solid([[3604.9, 9865], [3616.4, 9865], [3616.4, 9877.6], [3604.9, 9877.6]], 265, top);
  }
  body([3610.8, 9843, 3624, 9850.8], 291.5, { w: [[[0.2, 4]]], e: [[[0.2, 4]]] }, 'ns');
  body([3610.2, 9820, 3631.7, 9843], 291.65, { w: [[[0.4, 12]]], e: [[[0.4, 12]]] });
  solar(291.65, [3621, 9831, 17, 16, 90]);
  {
    const b = box(3613, 9811.3, 3629.5, 9820), top = 290.8;
    stairwell(b.w, 2.6, 6.2, top); side(b.e, top, [[0.7, 4]]); roof(b, top);
    plant(3613.5, 9812, 3620.5, 9819.4, 289, 293);
    solid([[3613, 9811.3], [3629.5, 9811.3], [3629.5, 9820], [3613, 9820]], 270, top);
  }
  body([3611.8, 9793.5, 3631.5, 9811.3], 293.05, { w: [[[0.55, 9]]], e: [[[0.55, 9]]], n: PAIR });
  solar(293.05, [3621.5, 9802.4, 14, 14, 90]);

  /* ------------------------------------------------------------------------------------------ the white hall */
  {
    const b = box(3597.3, 9904.5, 3641.5, 9935), top = 285.95, foot = 272;
    const band = [1.6, 42.9, 274.8, 277.5], big = [31.8, 42.3, 279.7, 283.3], relief = [1.4, 27.8, 278.7, 285.1];
    on(MAT.CONCRETE);
    wall(b.s, 0, b.s.len, foot, top, [band, big, relief], HALL);
    wall(b.w, 0, b.w.len, foot, top, [[1.4, 29.1, 279.3, 285.1]], HALL);
    wall(b.n, 0, b.n.len, foot, top, [], HALL); wall(b.e, 0, b.e.len, 281, top, [], HALL);
    for (const [s0, s1, y0, y1] of [band, big]) {
      shopfront(b.s, s0, s1, y0, y1, -0.22, 1.25, [(y0 + y1) / 2]);
      on(MAT.METAL); for (const s of [s0, s1]) cheek(b.s, s, -0.22, 0, y0, y1, HALL); flat(b.s, s0, s1, -0.22, 0, y1, shade(HALL, 0.9)); flat(b.s, s0, s1, -0.22, 0.05, y0, ALU);
    }
    on(MAT.METAL);
    for (let k = 0; k < 8; k++) { const s = 3.2 + k * 5.1; face(b.s, s, s + 1.15, band[3], band[3] + 1.0, 0.02, SLATE_BLUE); if (s + 3.4 < 43) face(b.s, s + 2.3, s + 3.4, band[2] - 0.95, band[2], 0.02, SLATE_BLUE); }
    pyramids(b.s, ...relief, 24, 6); pyramids(b.w, 1.4, 29.1, 279.3, 285.1, 24, 5);
    roof(b, top);
    for (const [x, z] of [[3600, 9927.5], [3600, 9931.5], [3605, 9931.5]]) { on(MAT.METAL); soup.box(x, top - PARAPET, z, 1.8, 0.7, 1.8, 0, [0.8, 0.82, 0.84]); }
    // the lower strip on the east side, the part behind and the terrace beside it
    const e = box(3641.5, 9904.5, 3645, 9935), back = box(3625, 9889.4, 3641.8, 9904.5), deck = box(3602, 9889.4, 3625, 9904.5);
    on(MAT.CONCRETE);
    for (const k of 'nse') wall(e[k], 0, e[k].len, foot, 282.3, k === 'e' ? [[3, 26, 278.6, 281]] : [], HALL);
    shopfront(e.e, 3, 26, 278.6, 281, -0.15, 1.3);
    for (const k of 'new') { on(MAT.CONCRETE); wall(back[k], 0, back[k].len, foot, top, k === 'n' ? [[2, 14.5, 279, 284.6]] : k === 'w' ? [[1, 14, 281, 284.4]] : [], HALL); }
    shopfront(back.n, 2, 14.5, 279, 284.6, -0.2, 1.25, [281.8]); shopfront(back.w, 1, 14, 281, 284.4, -0.2, 1.3, [283.4]);
    on(MAT.CONCRETE); for (const k of 'nw') wall(deck[k], 0, deck[k].len, foot, 281.2, k === 'n' ? [[1.5, 21, 277.4, 280.2]] : [], HALL);
    shopfront(deck.n, 1.5, 21, 277.4, 280.2, -0.2, 1.3);
    on(MAT.PAVING); flat(deck.s, 0, deck.s.len, -deck.e.len, 0, 281, DECK);
    railing([3602.2, 9889.6], [3625, 9889.6], 281.1, { kerb: false }); railing([3602.2, 9904.5], [3602.2, 9889.6], 281.1, { kerb: false });
    roof(e, 282.3, DECK); roof(back, top);
    solid([[3597.3, 9904.5], [3602, 9904.5], [3602, 9889.4], [3641.8, 9889.4], [3641.8, 9904.5], [3645, 9904.5], [3645, 9935], [3597.3, 9935]], 265, top);
  }
  {                                                                            // the glazed way from the school to the hall
    const b = box(3636, 9875.8, 3639.8, 9889.4), top = 279.6;
    for (const k of 'ew') { on(MAT.CONCRETE); wall(b[k], 0, b[k].len, 273, 276.9, [], HALL); shopfront(b[k], 0, b[k].len, 276.9, 279.3, 0, 1.25); on(MAT.METAL); block(b[k], 0, b[k].len, 279.3, top, 0, 0.1, ALU, 'blr'); }
    on(MAT.ROOF); flat(b.s, 0, b.s.len, -b.e.len, 0, top, [0.5, 0.5, 0.5]);
    solid([[3636, 9875.8], [3639.8, 9875.8], [3639.8, 9889.4], [3636, 9889.4]], 265, top);
  }

  /** Square funnels in the white wall, here and there a window instead. */
  function pyramids(f, s0, s1, y0, y1, nx, ny) {
    const w = (s1 - s0) / nx, h = (y1 - y0) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const a = s0 + i * w, b = y0 + j * h, c = [f.at(a, b), f.at(a + w, b), f.at(a + w, b + h), f.at(a, b + h)];
      if (hashUnit(i * 37 + j * 101 + nx * ny) < 0.09) {
        on({ k: MAT.GLASS, floor: b - 1, ceil: b + h + 1, seed: 150 + ((i * 7 + j) % 40) }); face(f, a, a + w, b, b + h, -0.04, hashUnit(i + j * 9) < 0.5 ? DARK_GLASS : SLATE_BLUE);
        continue;
      }
      const tip = f.at(a + w * 0.62, b + h * 0.42, -0.34);
      on(MAT.METAL);
      for (let k = 0; k < 4; k++) soup.tri(c[k], c[(k + 1) % 4], tip, HALL);
    }
  }
  /** The steel stair in front of the gable: from the door of the top storey down in flights between panels of mesh. */
  function outerStair(f, s, high) {
    const foot = level(f, s + 5), NEAR = 0.12, MID = 1.45, FAR = 2.8, HEADS = [s, s + 3.6, s + 7.6, s + 10.2];
    const steps = (u, v, y0, y1, o) => {
      const n = Math.round(Math.abs(y1 - y0) / 0.18), T = 0.05;
      for (let k = 0; k < n; k++) { const a = u + ((v - u) * k) / n, b = u + ((v - u) * (k + 1)) / n, y = y0 + ((y1 - y0) * (k + 1)) / n; block(f, Math.min(a, b), Math.max(a, b), y - T, y, o, o + MID - NEAR - 0.05, MULLION, 'blr'); }
      for (const q of [o, o + MID - NEAR - 0.05]) soup.quad(f.at(u, y0 - 0.25, q), f.at(v, y1 - 0.25, q), f.at(v, y1 + 0.05, q), f.at(u, y0 + 0.05, q), STEEL);
      on(MAT.MESH);
      const q = o < MID - 0.1 ? NEAR : FAR;
      soup.quad(f.at(u, y0, q), f.at(v, y1, q), f.at(v, y1 + 1.1, q), f.at(u, y0 + 1.1, q), [0.55, 0.58, 0.60]);
      on(MAT.METAL);
      soup.quad(f.at(u, y0 + 1.08, q), f.at(v, y1 + 1.08, q), f.at(v, y1 + 1.15, q), f.at(u, y0 + 1.15, q), STEEL);
    };
    const landing = (u, v, y, sides) => {
      on(MAT.METAL); block(f, u, v, y - 0.16, y, NEAR, FAR, MULLION, 'b');
      const fence = { l: (m) => cheek(f, u, NEAR, FAR, ...m), r: (m) => cheek(f, v, NEAR, FAR, ...m), f: (m) => face(f, u, v, ...m, FAR, [0.55, 0.58, 0.60]) };
      for (const k of sides) { on(MAT.MESH); k === 'f' ? fence.f([y, y + 1.1]) : soup.quad(f.at(k === 'l' ? u : v, y, NEAR), f.at(k === 'l' ? u : v, y, FAR), f.at(k === 'l' ? u : v, y + 1.1, FAR), f.at(k === 'l' ? u : v, y + 1.1, NEAR), [0.55, 0.58, 0.60]); }
      on(MAT.METAL); block(f, u, v, y + 1.08, y + 1.15, FAR - 0.03, FAR + 0.03, STEEL, '');
    };
    for (let y = high; y > foot + 1; y -= STOREY) {
      const half = y - STOREY / 2;
      landing(HEADS[0], HEADS[1], y, 'lf');
      on(MAT.METAL); steps(HEADS[1], HEADS[2], y, half, MID);
      if (half < foot + 0.5) break;
      landing(HEADS[2], HEADS[3], half, 'rf');
      on(MAT.METAL); steps(HEADS[2], HEADS[1], half, Math.max(y - STOREY, foot), NEAR);
    }
    on(MAT.METAL);
    for (const u of HEADS) for (const o of [NEAR + 0.1, FAR - 0.1]) block(f, u - 0.06, u + 0.06, foot - 1, u < HEADS[2] - 1 ? high : high - STOREY / 2, o - 0.06, o + 0.06, STEEL, 'tu');
    const a = f.at(HEADS[0], 0, 0), c = f.at(HEADS[3], 0, FAR);
    solid([[a[0], a[2]], [c[0], a[2]], [c[0], c[2]], [a[0], c[2]]], foot - 4, high);
  }
  soup.mat = MAT.PAINT;
  return walls;
}
