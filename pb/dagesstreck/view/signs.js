/* What shows the way: the gates, the arrows in sharp bends, and the orange arrow where a short cut leaves the road. All of it is cloth: one drives through. */
import { edgeOf } from '../track.js';
import { Soup, Frame, METAL, STROKES, mul } from './soup.js';

const T = window.THREE;
const WHITE = [0.96, 0.95, 0.91], BLACK = [0.12, 0.12, 0.14], POLE = [0.72, 0.73, 0.75];
const SHINES = 2, HEIGHT = 6.2;
export const CUT_COLOUR = [1, 0.55, 0.08];

function gate(track, n, look, next) {
  const { main, gates } = track, i = gates[n], last = n === gates.length - 1, soup = new Soup(), a = edgeOf(main, i, -1, 0.9), b = edgeOf(main, i, 1, 0.9), yaw = Math.atan2(main.tz[i], main.tx[i]);
  const f = new Frame(soup, main.x[i], Math.min(a[1], b[1]), main.z[i], yaw), W = main.hw[i] + 0.9, glow = next ? SHINES : 0, colour = next ? look.signRgb : mul(WHITE, 0.8);
  for (const s of [-1, 1]) { f.beam([0, -1, s * W], [0, HEIGHT + 1.3, s * W], 0.11, POLE, METAL); f.box(-0.34, 0.34, -0.6, 0.5, s * W - 0.34, s * W + 0.34, next ? look.signRgb : POLE, STROKES); }
  if (last) {
    const nx = Math.round((2 * W) / 0.62), dv = (2 * W) / nx;
    for (let k = 0; k < nx; k++) for (let r = 0; r < 2; r++) f.face([[0, HEIGHT + r * 0.62, -W + k * dv], [0, HEIGHT + r * 0.62, -W + (k + 1) * dv], [0, HEIGHT + (r + 1) * 0.62, -W + (k + 1) * dv], [0, HEIGHT + (r + 1) * 0.62, -W + k * dv]], (k + r) % 2 ? WHITE : BLACK, STROKES, next ? 1.6 : 0);
  } else {
    f.face([[0, HEIGHT, -W], [0, HEIGHT, W], [0, HEIGHT + 1.1, W], [0, HEIGHT + 1.1, -W]], colour, STROKES, glow);
    for (const q of [-0.05, 0.05]) for (let k = -2; k <= 2; k++) { const v = k * W * 0.36, s = 0.36; f.face([[q, HEIGHT + 0.25, v - s], [q, HEIGHT + 0.5, v - s], [q, HEIGHT + 0.88, v], [q, HEIGHT + 0.63, v]], WHITE, STROKES, glow); f.face([[q, HEIGHT + 0.25, v + s], [q, HEIGHT + 0.5, v + s], [q, HEIGHT + 0.88, v], [q, HEIGHT + 0.63, v]], WHITE, STROKES, glow); }
  }
  return soup.geometry();
}

export function createGates(track, look, material) {
  const pairs = track.gates.map((_, n) => [true, false].map((next) => new T.Mesh(gate(track, n, look, next), material)));
  return { meshes: pairs.flat(), show(passed) { pairs.forEach(([bright, pale], n) => { const last = n === pairs.length - 1; bright.visible = n === passed + 1; pale.visible = !bright.visible && (n > passed || n === 0 || last); }); } };
}

/** White posts along the edge: they make the speed visible. */
export function buildPosts(track, soupAt) {
  const { main, near, surface: S } = track, built = new Set(track.rails.map(({ a }) => `${Math.round(a[0] / 4)},${Math.round(a[2] / 4)}`));
  for (let i = 6; i < main.n - 6; i += 6) for (const s of [-1, 1]) {
    const d = s * (main.hw[i] + 0.8), x = main.x[i] - main.tz[i] * d, z = main.z[i] + main.tx[i] * d;
    if (main.deck[i] || main.gap[i] || main.mat[i] === 1 || near.free(x, z, 6) < 0.5 || built.has(`${Math.round(x / 4)},${Math.round(z / 4)}`) || S.waterAt(x, z) > S.land(x, z) - 0.2) continue;
    S.query(x, z, main.y[i] + 1); const f = new Frame(soupAt(x, z), x, S.h, z, Math.atan2(main.tz[i], main.tx[i]));
    f.box(-0.06, 0.06, -0.3, 0.95, -0.06, 0.06, WHITE, STROKES, { foot: 0.85 }); f.box(-0.065, 0.065, 0.66, 0.82, -0.065, 0.065, BLACK, STROKES); f.face([[-0.07, 0.69, -0.03], [-0.07, 0.69, 0.03], [-0.07, 0.79, 0.03], [-0.07, 0.79, -0.03]], [1, 0.62, 0.2], STROKES, 1.6, [-1, 0, 0]);
  }
}

/** Arrow boards outside the sharp bends, painted arrows and a big sign at each short cut. */
export function buildArrows(track, soupAt, look) {
  const { main, K, near, surface: S } = track;
  for (let i = 12, rest = 0; i < main.n - 6; i++, rest--) {
    if (rest > 0 || Math.abs(K[i]) < 0.0185 || main.gap[i] || main.deck[i]) continue;
    const s = K[i] > 0 ? -1 : 1, d = s * (main.hw[i] + 1.5), x = main.x[i] - main.tz[i] * d, z = main.z[i] + main.tx[i] * d;
    if (near.free(x, z, 6) < 1 || S.waterAt(x, z) > S.land(x, z) - 0.3 || track.props.some((p) => Math.hypot(p.x - x, p.z - z) < p.w / 2 + 1.5)) continue;
    const f = new Frame(soupAt(x, z), x, S.land(x, z), z, Math.atan2(main.tz[i], main.tx[i]) - s * 0.5);
    f.face([[0, 0.7, -0.95], [0, 0.7, 0.95], [0, 1.9, 0.95], [0, 1.9, -0.95]], look.signRgb, STROKES, 0);
    for (const q of [-0.05]) { const t = -s; f.face([[q, 1.3, t * 0.55], [q, 1.75, t * 0.05], [q, 1.75, -t * 0.35], [q, 1.3, t * 0.15]], WHITE, STROKES, 1); f.face([[q, 1.3, t * 0.55], [q, 0.85, t * 0.05], [q, 0.85, -t * 0.35], [q, 1.3, t * 0.15]], WHITE, STROKES, 1); }
    for (const v of [-0.7, 0.7]) f.beam([0.04, -0.3, v], [0.04, 0.8, v], 0.05, POLE, METAL, 0, 4);
    rest = 4;
  }
  for (const { from, ribbon: r } of track.alts) {
    // on the road before the fork: three arrows, turning towards the short cut
    const k = Math.min(r.n - 1, 12), side = (r.x[k] - main.x[from]) * -main.tz[from] + (r.z[k] - main.z[from]) * main.tx[from] > 0 ? 1 : -1;
    for (let n = 0; n < 3; n++) {
      const i = from - 9 + n * 4; if (i < 2 || main.gap[i]) continue;
      const turn = Math.atan2(r.z[k] - main.z[i], r.x[k] - main.x[i]), c = Math.cos(turn), q = Math.sin(turn), off = side * main.hw[i] * 0.35, x = main.x[i] - main.tz[i] * off, z = main.z[i] + main.tx[i] * off;
      const at = (u, v) => { const X = x + u * c - v * q, Z = z + u * q + v * c; return [X, S.query(X, Z, main.y[i] + 2) + 0.045, Z]; }, soup = soupAt(x, z);
      for (const s of [-1, 1]) soup.face([at(1.9, 0), at(0.2, s * 1.35), at(-0.8, s * 1.35), at(0.9, 0)], CUT_COLOUR, STROKES, 1.6, [0, 1, 0]);
    }
    // the sign: beside the mouth of the short cut, on the side away from the road
    const m = Math.min(r.n - 2, 7), d = side * (r.hw[m] + 1.6), x = r.x[m] - r.tz[m] * d, z = r.z[m] + r.tx[m] * d;
    if (near.free(x, z, 6) < 0.6) continue;
    const f = new Frame(soupAt(x, z), x, S.land(x, z), z, Math.atan2(r.tz[m], r.tx[m])), t = -side;
    f.beam([0, -0.5, 0], [0, 3.4, 0], 0.09, POLE, METAL);
    f.face([[-0.1, 2, -1.1], [-0.1, 2, 1.1], [-0.1, 3.5, 1.1], [-0.1, 3.5, -1.1]], CUT_COLOUR, STROKES, 1.6, [-1, 0, 0]);
    for (const e of [-0.45, 0.35]) for (const s of [-1, 1]) f.face([[-0.15, 2.75, t * (e + 0.5)], [-0.15, 2.75 + s * 0.52, t * e], [-0.15, 2.75 + s * 0.52, t * (e - 0.28)], [-0.15, 2.75, t * (e + 0.2)]], BLACK, STROKES, 0, [-1, 0, 0]);
  }
}
