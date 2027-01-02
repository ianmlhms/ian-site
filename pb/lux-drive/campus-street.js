/* The street along the south side of the Lycée Aline Mayrisch, after photo Lycée_Aline-Mayrisch_(103) (Wikimedia Commons) and the orthophoto: the concrete wall with
 * its round openings, the garage of the car park under the school with its gate, yellow rails and black posts, the pavement, the road and the bays.
 * `s` counts metres along the street side from the west end, `o` metres out from it.  Heights are absolute.  Pure (no THREE). */
import { MAT } from './landmark-soup.js';
import { drawText } from './campus-text.js';
import { shade } from './campus-kit.js';
import { CONCRETE, JOINT, STEEL } from './campus-tools.js';

/** The level of the terrain under the street, and where the street is drawn [s0, s1]. */
export const STREET_LEVEL = 266.2;
export const STREET = [-13.8, 152];
const ROAD = STREET_LEVEL + 0.05, WALK = ROAD + 0.13;
const WALL = 5.7, KERB = 10.2, BAYS = 16.3, BACK = 22.8;              // metres out: the wall, the edge of the pavement, of the road, of the bays
const GARAGE = [57.5, 68.5, 268.95], DROP = [56.6, 70.2];             // the gate (and its top), the lowered kerb in front of it
const BAY_END = 57.2, CROSSINGS = [[31.1, 35.3, BACK - 0.4], [141.3, 145.2, BAYS - 0.2]];
const STAIR = { s0: 19.8, s1: 23.8, end: 32.2, out: 8 };              // down from the way behind the wall
const TARMAC = [0.245, 0.245, 0.25], FOOTWAY = [0.40, 0.375, 0.35], GRANITE = [0.66, 0.65, 0.63], LINE = [0.90, 0.90, 0.87];
const RENDERED = [0.45, 0.435, 0.415], BAND = [0.60, 0.61, 0.62], BLACK = [0.07, 0.07, 0.08], YELLOW = [0.96, 0.68, 0.06], RED = [0.80, 0.10, 0.09], WHITE = [0.94, 0.94, 0.93], BLUE = [0.05, 0.28, 0.66];

/** S: the frame of the street side; court, rim: the level of the way behind the wall and the top of the wall; from, to: its ends; stop(S, s0, o0, s1, o1, y0, y1, r): a collision wall. */
export function street(soup, draw, stop, S, { court, rim, from, to }) {
  const { on, face, flat, cheek, block, wall } = draw;
  const low = STREET_LEVEL - 1;
  const pieces = (a, b, step = 15) => { const n = Math.ceil((b - a) / step); return Array.from({ length: n }, (_, k) => [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n]); };
  const disc = (s, y, o, r, c) => { const ring = Array.from({ length: 10 }, (_, i) => S.at(s + Math.cos((i / 10) * Math.PI * 2) * r, y + Math.sin((i / 10) * Math.PI * 2) * r, o)); for (let i = 1; i < 9; i++) soup.tri(ring[0], ring[i], ring[i + 1], c); };

  /* ---------------------------------------------------------------- the ground */
  on(MAT.CONCRETE);
  for (const [a, b] of pieces(...STREET)) flat(S, a, b, KERB, BAYS, ROAD, TARMAC);
  for (const [a, b] of pieces(STREET[0], BAY_END)) flat(S, a, b, BAYS, BACK, ROAD, shade(TARMAC, 1.06));
  flat(S, ...DROP, WALL - 1.3, KERB, ROAD, TARMAC);
  for (const part of [[STREET[0], DROP[0]], [DROP[1], STREET[1]]]) {
    for (const [a, b] of pieces(...part)) { flat(S, a, b, WALL, KERB - 0.18, WALK, FOOTWAY); block(S, a, b, ROAD - 0.2, WALK, KERB - 0.18, KERB, GRANITE, 'blru'); }
  }
  for (const s of DROP) cheek(S, s, WALL, KERB, ROAD - 0.2, WALK, GRANITE);
  for (const [a, b] of pieces(BAY_END, STREET[1])) block(S, a, b, ROAD - 0.2, WALK, BAYS, BAYS + 0.18, GRANITE, 'ulr');
  block(S, STREET[0], BAY_END, ROAD - 0.2, WALK, BACK, BACK + 0.18, GRANITE, 'ulr');
  on(MAT.PAINT);
  const paint = (s0, s1, o0, o1) => flat(S, s0, s1, o0, o1, ROAD + 0.018, LINE);
  const crossed = (s) => CROSSINGS.some(([a, b]) => s > a - 3.5 && s < b + 0.8);
  for (let s = STREET[0] + 1; s < STREET[1] - 3; s += 5.4) if (!crossed(s)) paint(s, s + 2.7, 12.92, 13.05);
  for (let s = STREET[0] + 0.3; s < BAY_END; s += 2.5) if (!crossed(s + 2)) paint(s, s + 0.11, BAYS, BACK);
  for (const [a, b, end] of CROSSINGS) for (let o = KERB + 0.35; o + 0.5 < end; o += 1) paint(a, b, o, o + 0.5);
  paint(DROP[0], DROP[1], KERB - 0.55, KERB - 0.43);                                          // the teeth in front of the garage
  for (let s = DROP[0] + 1.2; s < DROP[1] - 5; s += 0.95) soup.tri(S.at(s, ROAD + 0.018, KERB - 0.3), S.at(s + 0.3, ROAD + 0.018, KERB + 0.5), S.at(s + 0.6, ROAD + 0.018, KERB - 0.3), LINE);

  /* ---------------------------------------------------------------- the wall, the way behind it and the stair down */
  const [g0, g1, top] = GARAGE, edge = rim - 1.25, gate = WALL - 0.35;
  on(MAT.PAVING);
  flat(S, from, to, 0, WALL - 0.2, court + 0.06, [0.60, 0.58, 0.55]);
  on(MAT.CONCRETE);
  for (const [a, b] of [[from, STAIR.s0], [STAIR.s1, to]]) {
    wall(S, a, b, low, edge, [[g0, g1, low, top]], RENDERED, [], WALL);
    for (const [s0, s1] of pieces(a, b, 8)) {
      face(S, s0 + 0.01, s1 - 0.01, edge + 0.05, rim, WALL + 0.06, BAND);
      flat(S, s0, s1, WALL - 0.2, WALL + 0.06, rim, CONCRETE); face(S, s0, s1, court, rim, WALL - 0.2, CONCRETE);
    }
    flat(S, a, b, WALL - 0.1, WALL + 0.06, edge + 0.05, JOINT);
    for (const s of [a, b]) cheek(S, s, WALL - 0.2, WALL + 0.06, s === from || s === to ? low : court, rim, CONCRETE);
    stop(S, a, WALL, b, WALL, low - 1, rim, 0.12);
  }
  for (const [s, o] of [[from, 0], [to, 3]]) { block(S, s - 0.12, s + 0.12, low, rim, o, WALL + 0.06, CONCRETE, 'u'); stop(S, s, o, s, WALL, low - 1, rim, 0.12); }      // open towards the Forum
  cheek(S, to, 0, 3, low, court + 0.06, CONCRETE);
  {
    const { s0, s1, end, out } = STAIR, y = court + 0.06, n = 24, rise = (y - WALK) / n, run = (end - s1) / n, side = out - 0.2;
    flat(S, s0, s1, WALL - 0.2, side, y, CONCRETE);
    for (let k = 0; k < n; k++) {
      const a = s1 + k * run, h = y - (k + 1) * rise;
      cheek(S, a, WALL, side, h, h + rise, shade(CONCRETE, 0.86)); if (k < n - 1) flat(S, a, a + run, WALL, side, h, CONCRETE);
    }
    const slope = (o) => soup.quad(S.at(s1, low, o), S.at(end, low, o), S.at(end, WALK + 1, o), S.at(s1, rim, o), RENDERED);
    slope(side); slope(out);
    soup.quad(S.at(s1, rim, side), S.at(end, WALK + 1, side), S.at(end, WALK + 1, out), S.at(s1, rim, out), CONCRETE);
    block(S, s0, s1, low, rim, side, out, RENDERED, 'u'); cheek(S, s0, WALL - 0.2, out, low, rim, RENDERED); cheek(S, end, side, out, low, WALK + 1, RENDERED);
    stop(S, s0, WALL - 0.2, s0, side, low - 1, rim, 0.08); stop(S, s0, side + 0.1, end, side + 0.1, low - 1, rim, 0.1);
  }
  on(MAT.PAINT);
  for (let s = from + 1; s < to - 0.5; s += 1.38) {
    if (s > STAIR.s0 - 0.5 && s < STAIR.end + 0.3) continue;
    for (const y of [WALK + 1.1, WALK + 2.45]) if (s < g0 - 0.5 || s > g1 + 0.6) disc(s, y, WALL + 0.012, 0.115, BLACK);
  }
  on(MAT.METAL); block(S, 97.4, 98.5, WALK, WALK + 2.15, WALL, WALL + 0.04, [0.60, 0.67, 0.72], 'bu');              // a door in the wall

  /* ---------------------------------------------------------------- the garage */
  on(MAT.PAINT);
  face(S, g0, g1, ROAD, top, WALL - 1.3, [0.045, 0.045, 0.05]);
  on(MAT.CONCRETE);
  for (const s of [g0, g1]) cheek(S, s, WALL - 1.3, WALL, ROAD - 0.1, top, shade(RENDERED, 0.7));
  flat(S, g0, g1, WALL - 1.3, WALL, top, shade(RENDERED, 0.6));
  on(MAT.METAL);
  const mid = (g0 + g1) / 2;
  for (const s of [g0 + 0.07, mid, g1 - 0.07]) block(S, s - 0.07, s + 0.07, ROAD, top, gate - 0.04, gate + 0.06, STEEL, 'btu');
  for (const y of [ROAD + 0.06, top - 0.08]) block(S, g0, g1, y - 0.05, y + 0.05, gate - 0.04, gate + 0.05, STEEL, 'blr');
  const high = top - ROAD, pitch = 0.3, half = 0.014;                                          // a grille of crossed bars
  for (let d = -high; d < g1 - g0; d += pitch) {
    const a = Math.max(0, -d), b = Math.min(high, g1 - g0 - d);
    if (b - a < 0.05) continue;
    for (const s of [(t) => g0 + d + t, (t) => g1 - d - t]) soup.quad(S.at(s(a) - half, ROAD + a, gate), S.at(s(a) + half, ROAD + a, gate), S.at(s(b) + half, ROAD + b, gate), S.at(s(b) - half, ROAD + b, gate), [0.66, 0.68, 0.69]);
  }
  on(MAT.PAINT);
  for (const [a, b] of [[g0 + 0.9, mid - 0.9], [mid + 0.9, g1 - 0.9]]) for (let k = 0; k < 6; k++) block(S, a + ((b - a) * k) / 6, a + ((b - a) * (k + 1)) / 6, top - 0.42, top - 0.28, WALL + 0.02, WALL + 0.1, k % 2 ? WHITE : RED, 'lr');
  const signs = top + 0.38, plate = WALL + 0.03;
  for (const s of [g0 + 1.4, g0 + 4.3]) { disc(s, signs, plate, 0.3, RED); face(S, s - 0.2, s + 0.2, signs - 0.05, signs + 0.05, plate + 0.012, WHITE); }
  disc(g1 - 2.9, signs, plate, 0.3, BLUE); block(S, g1 - 2.94, g1 - 2.86, signs - 0.16, signs + 0.18, plate, plate + 0.012, WHITE, 'b');
  for (const s of [g0 + 2.9, g1 - 2.0, g1 - 1.1]) { disc(s, signs, plate, 0.3, RED); disc(s, signs, plate + 0.012, 0.24, WHITE); }
  stop(S, g0, gate, g1, gate, low - 1, top, 0.1);

  /* ---------------------------------------------------------------- what stands on the pavement */
  const words = (text, s, y, cap, o, color) => { const p = S.at(s, y, o); drawText(soup, text, { x: p[0], z: p[2], dir: S.dir, normal: S.normal, y, cap, out: 0.02, color, align: 'center', weight: 0.17 }); };
  const post = (s, o, h, r, c) => block(S, s - r, s + r, WALK - 0.02, WALK + h, o - r, o + r, c, 'u');
  {
    const s = DROP[0] - 0.5, o = KERB - 0.5, y = WALK + 2.5;                                  // the board of the car park
    on(MAT.METAL); post(s, o, 3.5, 0.045, WHITE);
    on(MAT.PAINT); block(S, s + 0.1, s + 1.2, y, y + 1.15, o + 0.05, o + 0.1, WHITE, ''); face(S, s + 0.32, s + 0.98, y + 0.43, y + 1.07, o + 0.112, BLUE);
    words('P', s + 0.66, y + 0.55, 0.4, o + 0.11, WHITE); words('PARKING PRIVE', s + 0.65, y + 0.27, 0.085, o + 0.1, BLACK); words('ACCES UNIQUEMENT', s + 0.65, y + 0.15, 0.055, o + 0.1, BLACK); words('AVEC CARTE', s + 0.65, y + 0.05, 0.055, o + 0.1, BLACK);
  }
  /** A yellow rail with black bands from (s0, o0) to (s1, o1). */
  const rail = (s0, o0, s1, o1) => {
    const len = Math.hypot(s1 - s0, o1 - o0), d = [(s1 - s0) / len, (o1 - o0) / len], R = 0.035;
    const f = { at: (t, y, q = 0) => S.at(s0 + d[0] * t - d[1] * q, y, o0 + d[1] * t + d[0] * q) };
    on(MAT.METAL);
    for (const t of [0, len]) block(f, t - R, t + R, WALK - 0.02, WALK + 1.1, -R, R, YELLOW, 'u');
    for (const y of [WALK + 0.55, WALK + 1.1]) for (let t = 0, k = 0; t < len - 0.01; k++) { const w = Math.min(len - t, k % 2 ? 0.16 : 0.62); block(f, t, t + w, y - R, y + R, -R, R, k % 2 ? BLACK : YELLOW, 'lr'); t += w; }
    stop(S, s0, o0, s1, o1, low, WALK + 1.1, 0.06);
  };
  rail(DROP[0] - 0.3, 6.3, DROP[0] - 0.3, 9.2); rail(DROP[0] - 2.6, 6.6, DROP[0] - 2.6, 9.4);
  rail(DROP[1] + 0.6, 7.2, DROP[1] + 4.2, 7.2); rail(DROP[1] + 5.0, 7.2, DROP[1] + 8.4, 7.2); rail(DROP[1] + 9.0, 6.4, DROP[1] + 9.0, 8.6);
  on(MAT.PAINT);
  block(S, DROP[1] + 5.9, DROP[1] + 6.3, WALK + 0.35, WALK + 1.0, 7.3, 7.6, [0.93, 0.27, 0.06], 'u');                  // the orange litter bin
  // shortcut: the black posts do not stop anybody, give them walls when cars drive on the pavement
  for (let s = STREET[0] + 1; s < STREET[1]; s += 2.6) {
    if (crossed(s + 1) || (s > DROP[0] - 0.8 && s < DROP[1] + 0.6)) continue;
    post(s, KERB - 0.5, 0.95, 0.055, BLACK);
    for (const y of [0.55, 0.78]) block(S, s - 0.06, s + 0.06, WALK + y, WALK + y + 0.1, KERB - 0.56, KERB - 0.44, WHITE, 'tu');
  }
  on(MAT.METAL);
  for (const s of [49.5, 75.6, 97, 120, 140]) {                                                 // the lamps along the wall
    post(s, WALL + 0.9, 7.2, 0.07, STEEL);
    block(S, s - 0.17, s + 0.17, WALK + 7.1, WALK + 7.22, WALL + 0.7, WALL + 2.0, STEEL, '');
  }
}
