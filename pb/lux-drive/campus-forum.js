/* The Forum Geesseknäppchen (photo Luxembourg_Forum_Geesseknäppchen_101, orthophoto): a round hall of three glazed storeys, a fourth one where the
 * ground falls away towards the boulevard.  48 bays, each a wide pane and a narrow one that stands back a little, thin dark rims between the storeys,
 * grey roller blinds upstairs towards the school, and over it all a ring of blue solar panels, one shallow vault for every bay.
 * Pure (no THREE): the Node harness builds the very same soup. */
import { MAT, Soup, paint } from './landmark-soup.js';
import { edgeWalls } from './landmark-util.js';
import { drawText } from './campus-text.js';
import { hashUnit, shade } from './campus-kit.js';
import { CONCRETE, STEEL, tools } from './campus-tools.js';

const TAU = Math.PI * 2, BAYS = 48, STEP = TAU / BAYS;
const MIDDLE = [3873.9, 9969];                     // from the orthophoto
const GLASS_R = 31.9, BACK = 0.34, WIDE = 0.72;    // m: the glass; how far the narrow pane stands back; the share of the wide pane
const FLOORS = [269.9, 273.72, 277.85, 282.2];     // the storeys: below the square, the entrance, the two above
const ROOF_Y = 287.6, EAVE = 287.2;
const RIM = 0.24, RIM_OUT = 32.55;
const PANEL_IN = 31.0, PANEL_OUT = 35.65;          // the solar panels
const DOORS = [30, 31, 32];                        // the bays with the entrance doors, towards the north-west
const WORDS = [['WILLKOMMEN', 'WELCOME'], ['MOIEN', 'WILLKOMMEN'], ['WELCOME', 'BIENVENUE']];
const BLINDS = [26, 31];                           // the bays with drawn blinds [first, last]

const PANE = [0.40, 0.47, 0.51], NARROW = [0.33, 0.41, 0.45], BLIND = [0.66, 0.65, 0.665], DARK = [0.20, 0.22, 0.24], BAR = [0.62, 0.65, 0.67];
const SOLAR = [0.10, 0.125, 0.24], SOLAR_BELOW = [0.10, 0.22, 0.52], GRID = [0.03, 0.05, 0.12], ROOF = [0.60, 0.63, 0.66], WHITE = [0.93, 0.94, 0.95];

const polar = (r, a, y) => [MIDDLE[0] + Math.cos(a) * r, y, MIDDLE[1] + Math.sin(a) * r];

/** The frame of a pane from a to b (left to right for somebody outside). */
function paneFrame(a, b) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), d = [(b[0] - a[0]) / len, (b[2] - a[2]) / len], n = [-d[1], d[0]];
  return { len, dir: d, normal: n, at: (s, y, o = 0) => [a[0] + d[0] * s + n[0] * o, y, a[2] + d[1] * s + n[1] * o] };
}

/** A word that runs up a post: drawn flat on the side and turned. */
function upright(soup, text, f, s, y, out, cap, color) {
  const flat = new Soup();
  drawText(flat, text, { x: 0, z: 0, dir: [1, 0], normal: [0, 1], y: 0, cap, out: 0, color, weight: 0.17 });
  const p = (i) => { const k = flat.idx[i] * 3; return f.at(s - flat.pos[k + 1], y + flat.pos[k], out); };
  for (let i = 0; i < flat.idx.length; i += 3) soup.tri(p(i), p(i + 1), p(i + 2), color);
}

export function forum(soup, ground) {
  const { on, face, block } = tools(soup);
  const ring = (r0, y0, r1, y1, color) => { for (let i = 0; i < BAYS; i++) soup.quad(polar(r0, i * STEP, y0), polar(r0, (i + 1) * STEP, y0), polar(r1, (i + 1) * STEP, y1), polar(r1, i * STEP, y1), color); };

  /** One pane: glass, its bars at the heights `bars`, a post on its left. */
  const pane = (f, y0, y1, color, bars, post, seed) => {
    on({ k: MAT.GLASS, floor: y0 - 0.1, ceil: y1 + 0.2, seed });
    face(f, 0, f.len, y0, y1, 0, color);
    on(MAT.METAL);
    block(f, 0, post, y0, y1, 0, post * 1.3, BAR, 'btu');
    for (const y of bars) { face(f, post, f.len, y - 0.035, y + 0.035, 0.05, BAR); }
  };

  for (let i = 0; i < BAYS; i++) {
    // somebody outside sees the angle fall from left to right
    const hi = (i + 1) * STEP, lo = i * STEP, turn = hi - (hi - lo) * WIDE;
    const wide = paneFrame(polar(GLASS_R, hi, 0), polar(GLASS_R - BACK, turn, 0)), narrow = paneFrame(polar(GLASS_R - BACK, turn, 0), polar(GLASS_R, lo, 0));
    const low = Math.min(...[lo, (lo + hi) / 2, hi].map((a) => { const p = polar(GLASS_R + 0.5, a, 0); return ground(p[0], p[2]); }));
    const seed = (k) => 128 + Math.floor(hashUnit(i * 11 + k) * 70);                          // rooms without blinds
    if (low < FLOORS[1] - 0.35) {
      on(MAT.CONCRETE); for (const f of [wide, narrow]) face(f, 0, f.len, Math.min(low, FLOORS[0]) - 1, FLOORS[0] + 0.15, 0.02, CONCRETE);
      pane(wide, FLOORS[0] + 0.15, FLOORS[1] - RIM, PANE, [FLOORS[0] + 2.5], 0.12, seed(1)); pane(narrow, FLOORS[0] + 0.15, FLOORS[1] - RIM, NARROW, [FLOORS[0] + 2.5], 0.07, seed(2));
    }
    const isDoor = DOORS.includes(i), isBlind = i >= BLINDS[0] && i <= BLINDS[1];
    pane(wide, FLOORS[1] - 0.25, FLOORS[2] - RIM, PANE, [FLOORS[1] + 0.05, FLOORS[1] + 2.45], 0.12, seed(3)); pane(narrow, FLOORS[1] - 0.25, FLOORS[2] - RIM, NARROW, [FLOORS[1] + 2.45], 0.07, seed(4));
    pane(wide, FLOORS[2], FLOORS[3] - RIM, PANE, [FLOORS[2] + 1.0, FLOORS[3] - 0.75], 0.12, seed(5)); pane(narrow, FLOORS[2], FLOORS[3] - RIM, NARROW, [FLOORS[2] + 1.0], 0.07, seed(6));
    pane(wide, FLOORS[3], EAVE, PANE, [FLOORS[3] + 0.85, FLOORS[3] + 2.3, EAVE - 0.9], 0.12, seed(7)); pane(narrow, FLOORS[3], EAVE, NARROW, [FLOORS[3] + 0.85], 0.07, seed(8));
    if (isBlind) {
      for (const f of [wide, narrow]) {
        on(MAT.RENDER); face(f, 0.1, f.len - 0.02, FLOORS[3] + 0.95, EAVE, 0.13, BLIND);
        on(MAT.PAINT); for (let s = 1; s < f.len - 0.3; s += 1) face(f, s - 0.02, s + 0.02, FLOORS[3] + 0.95, EAVE, 0.17, shade(BLIND, 0.8));
      }
    }
    if (isDoor) {
      const m = wide.len / 2, y = FLOORS[1];
      on(MAT.METAL);
      for (const s of [m - 1.0, m, m + 1.0]) block(wide, s - 0.045, s + 0.045, y, y + 2.45, 0, 0.1, BAR, 'btu');
      for (const s of [m - 0.12, m + 0.12]) block(wide, s - 0.02, s + 0.02, y + 0.7, y + 1.7, 0.12, 0.16, WHITE, 'tu');
      on(MAT.PAINT);
      WORDS[DOORS.indexOf(i)].forEach((text, k) => { const p = wide.at(m, 0, 0); drawText(soup, text, { x: p[0], z: p[2], dir: wide.dir, normal: wide.normal, y: y + 3.15 - k * 0.38, cap: 0.24, out: 0.04, color: WHITE, align: 'center', weight: 0.2 }); });
    }
    if (isDoor || i === DOORS[0] - 1) {                                                        // the name runs up the narrow panes
      on(MAT.PAINT);
      face(narrow, 0.12, narrow.len - 0.06, FLOORS[2] + 0.1, FLOORS[3] - RIM, 0.03, [0.05, 0.06, 0.07]);
      upright(soup, 'FORUM', narrow, 0.72, FLOORS[2] + 0.45, 0.05, 0.5, WHITE); upright(soup, 'GEESSEKNÄPPCHEN', narrow, 0.98, FLOORS[2] + 0.45, 0.05, 0.17, WHITE);
    }
  }

  /* the rims between the storeys, the edge of the roof */
  on(MAT.METAL);
  for (const y of FLOORS.slice(1)) {
    const sunk = y === FLOORS[1];                                                              // at the level of the square: only where the ground is lower
    const out = sunk ? GLASS_R + 0.25 : RIM_OUT, top = y - (sunk ? 0.05 : 0);
    ring(out, top - RIM, out, top, [0.46, 0.49, 0.51]); ring(out, top, GLASS_R - BACK, top, [0.58, 0.61, 0.63]); ring(GLASS_R - BACK, top - RIM, out, top - RIM, DARK);
  }
  ring(GLASS_R + 0.1, EAVE, GLASS_R + 0.1, ROOF_Y + 0.15, [0.70, 0.73, 0.75]); ring(GLASS_R - BACK, EAVE, GLASS_R + 0.1, EAVE, DARK);

  /* ---------------------------------------------------------------- the solar panels */
  const radial = (t) => PANEL_IN + (PANEL_OUT - PANEL_IN) * t;
  for (let i = 0; i < BAYS; i++) {
    const vault = [0, 1, 1, 0];
    const at = (k, t, dy = 0) => polar(radial(t), (i + 0.02 + (k / 3) * 0.96) * STEP, EAVE + 0.5 + t * 0.45 + vault[k] * (0.12 + 0.14 * t) + dy);
    for (let k = 0; k < 3; k++) {
      on(MAT.METAL); soup.quad(at(k, 0), at(k + 1, 0), at(k + 1, 1), at(k, 1), paint(SOLAR, i * 3 + k, 0.12));
      on(MAT.PAINT); soup.quad(at(k, 0, -0.06), at(k + 1, 0, -0.06), at(k + 1, 1, -0.06), at(k, 1, -0.06), paint(SOLAR_BELOW, i * 3 + k, 0.14));
      for (const t of [0.25, 0.5, 0.75]) soup.quad(at(k, t - 0.009, -0.09), at(k + 1, t - 0.009, -0.09), at(k + 1, t + 0.009, -0.09), at(k, t + 0.009, -0.09), GRID);
      on(MAT.METAL); soup.quad(at(k, 1, -0.1), at(k + 1, 1, -0.1), at(k + 1, 1, 0.02), at(k, 1, 0.02), [0.10, 0.17, 0.36]);
      if (k) { const w = 0.035 / PANEL_OUT, edge = (t, s) => { const p = at(k, t, -0.09), a = Math.atan2(p[2] - MIDDLE[1], p[0] - MIDDLE[0]) + s * w; return polar(radial(t), a, p[1]); }; on(MAT.PAINT); soup.quad(edge(0, -1), edge(0, 1), edge(1, 1), edge(1, -1), GRID); }
    }
    // the beam between two vaults
    const a = i * STEP, beam = (r, s, dy) => polar(r, a + (s * 0.07) / r, EAVE + 0.45 + ((r - PANEL_IN) / (PANEL_OUT - PANEL_IN)) * 0.45 + dy);
    for (const s of [-1, 1]) soup.quad(beam(30.6, s, -0.3), beam(35.5, s, -0.14), beam(35.5, s, 0.12), beam(30.6, s, 0.12), STEEL);
    soup.quad(beam(30.6, -1, -0.3), beam(30.6, 1, -0.3), beam(35.5, 1, -0.14), beam(35.5, -1, -0.14), shade(STEEL, 0.8)); soup.quad(beam(30.6, -1, 0.12), beam(30.6, 1, 0.12), beam(35.5, 1, 0.12), beam(35.5, -1, 0.12), WHITE);
  }

  /* ---------------------------------------------------------------- the roof: two flat steps, a round skylight, three glazed wedges */
  on(MAT.ROOF);
  ring(GLASS_R + 0.1, ROOF_Y, 20.5, ROOF_Y + 0.5, ROOF); ring(20.5, ROOF_Y + 0.5, 20.5, ROOF_Y + 0.9, shade(ROOF, 0.6)); ring(20.5, ROOF_Y + 0.9, 13.3, ROOF_Y + 1.2, shade(ROOF, 1.04)); ring(13.3, ROOF_Y + 1.2, 13.3, ROOF_Y + 1.6, shade(ROOF, 0.6));
  ring(13.3, ROOF_Y + 1.6, 5.7, ROOF_Y + 1.9, ROOF);
  on(MAT.METAL);
  for (let i = 0; i < BAYS; i += 4) soup.tri(polar(0, 0, ROOF_Y + 2.5), polar(5.7, i * STEP, ROOF_Y + 1.9), polar(5.7, (i + 4) * STEP, ROOF_Y + 1.9), SOLAR);
  for (const [from, to] of [[27, 31], [37, 42], [15, 20]]) for (let i = from; i < to; i++) soup.quad(polar(20.2, i * STEP, ROOF_Y + 0.98), polar(20.2, (i + 0.9) * STEP, ROOF_Y + 0.98), polar(14, (i + 0.9) * STEP, ROOF_Y + 1.25), polar(14, i * STEP, ROOF_Y + 1.25), SOLAR);

  on(MAT.PAINT);
  return edgeWalls(Array.from({ length: 24 }, (_, i) => { const p = polar(GLASS_R, i * 2 * STEP, 0); return [p[0], p[2]]; }), 0.15, 'campus-forum');
}
