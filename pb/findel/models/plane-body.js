/* Fuselage as a loft: side profile and half width per type, cross-sections round (double-lobed for the upper deck). */
import { curve, range, lerp, clamp, smooth, rgb } from './geo.js';

const HALF_PI = Math.PI / 2;
/* crown line of the big one: nose, windscreen, upper deck, then down to the main tube */
const CROWN = [[0, -.86], [.17, -.24], [.66, .55], [1.45, 1.52], [2.4, 2.42], [3.5, 3.2], [4.4, 3.68], [5.1, 4.02], [6, 4.32], [7.6, 4.55], [16.5, 4.55], [20.5, 4.12], [24.5, 3.5], [27.5, 3.3]];

export class Fuselage {
  constructor(spec) {
    const { h, w, nose, tail, hump, arch = 0 } = spec.body, L = spec.bodyLen || spec.length;
    this.spec = spec; this.L = L; this.h = h; this.noseLen = nose.at(-1)[0] * h; this.tailLen = tail.at(-1)[0] * h;
    const noseAt = curve(nose.map(([x, ...r]) => [Math.sqrt(x), ...r])), tailAt = curve(tail);
    this.crown = hump ? curve(CROWN) : null; this.humpR = hump?.r; this.arch = arch;
    const camber = (X) => (arch ? Math.sin(Math.PI * clamp(X / L)) ** 1.3 * arch - arch * .28 : 0);
    this.half = (X) => {
      const n = X < this.noseLen ? noseAt(Math.sqrt(Math.max(0, X / h))) : X > L - this.tailLen ? tailAt((L - X) / h) : [.5, -.5, .5], dy = camber(X);
      return { top: n[0] * h + dy, bot: n[1] * h + dy, w: n[2] * w, yc: (n[0] + n[1]) / 2 * h + dy };
    };
    this.top = (this.crown ? Math.max(h / 2, hump.top) : h / 2) + (arch ? arch * .72 : 0); this.bottom = -h / 2 - (spec.belly?.drop || 0) - (arch ? arch * .28 : 0);
  }

  crownY(X) { const s = this.half(X); return this.crown && X < 27.5 ? Math.max(s.top, this.crown(X)[0]) : s.top; }

  /* phi: -90° belly, 0 widest, +90° crown; side: +1 right, -1 left */
  yz(X, phi) {
    const s = this.half(X), c = Math.cos(phi), n = Math.sin(phi);
    let y = (n > 0 ? s.top - s.yc : s.yc - s.bot) * n, z = s.w * c;
    if (this.crown && X < 27.5 && phi > -.35) {
      const top = this.crown(X)[0], r = Math.min(this.humpR, this.humpR * Math.sqrt(clamp(X / 6.4)) * .98 + .02), cy = top - r - s.yc;
      const disc = r * r - (cy * c) ** 2, hit = disc > 0 ? cy * n + Math.sqrt(disc) : 0, main = Math.hypot(y, z), k = .22 * Math.min(1, X / 3), d = Math.max(0, k - Math.abs(hit - main)) / (k || 1);
      const rad = Math.max(hit, main) + d * d * k * .25 * smooth(-.35, .1, phi); y = rad * n; z = rad * c;
    }
    return [s.yc + y, z];
  }

  point(X, phi, side, lift = 0) {
    const [y, z] = this.yz(X, phi), p = [this.spec.gearX - X, this.spec.body.cy + y, z * side];
    if (!lift) return p;
    const [ya, za] = this.yz(X, Math.min(HALF_PI, phi + .02)), [yb, zb] = this.yz(X, Math.max(-HALF_PI, phi - .02)), [yf, zf] = this.yz(X + .05, phi), [yr, zr] = this.yz(Math.max(0, X - .05), phi);
    const ty = ya - yb, tz = za - zb, tl = Math.hypot(ty, tz) || 1, ny = -tz / tl, nz = ty / tl; let oy = ny, oz = nz; if (oy * Math.sin(phi) + oz * Math.cos(phi) < 0) { oy = -oy; oz = -oz; }
    const slope = ((yf - yr) * oy + (zf - zr) * oz) / .1, l = Math.hypot(1, slope);
    return [p[0] + lift * slope / l, p[1] + lift * oy / l, p[2] + side * lift * oz / l];
  }

  /* angle of the skin at height Y (relative to the centre line) */
  phiAt(X, Y) { let a = -HALF_PI, b = HALF_PI; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (this.yz(X, m)[0] < Y) a = m; else b = m; } return (a + b) / 2; }
}

export function sideUv(atlas, spec) {
  return (side) => (p) => atlas.side(spec.gearX - p[0], p[1] - spec.body.cy, side);
}

export function buildFuselage(b, f, uvSide, near, parts) {
  const { spec, L } = f, nn = near ? 13 : 6, nt = near ? 11 : 5, np = near ? (f.crown ? 13 : 14) : 6;
  const xs = [...range(nn).map((t) => f.noseLen * t ** 1.9), ...range(nt, L - f.tailLen, L)];
  if (f.crown) xs.push(...(near ? [4.2, 5, 6, 7.2, 8.6, 16.5, 18, 19.5, 21, 22.5, 24, 25.5, 27.4] : [6.4, 16.5, 20.5, 25, 27.4]));
  else for (const t of range(near ? 5 : 2)) xs.push(lerp(f.noseLen, L - f.tailLen, t));
  const cut = spec.doors.noseX ? 4.2 : 0, X = [...new Set(xs.map((v) => +v.toFixed(3)))].sort((a, c) => a - c);
  const phis = range(np, -HALF_PI, HALF_PI), shade = (p) => { const y = p[1] - spec.body.cy, k = lerp(.8, 1, smooth(-spec.body.h * .52, -spec.body.h * .2, y)); return [k, k, k]; };
  const centre = (p) => { const s = f.half(clamp(spec.gearX - p[0], .01, L)); return [spec.gearX - p[0] < .5 ? 1 : 0, p[1] - spec.body.cy - s.yc, p[2]]; };
  for (const side of [-1, 1]) {
    const skin = (list, part) => b.surf((u, v) => f.point(u, v, side), list, phis, { out: centre, uv: uvSide(side), color: shade, part, tip: list[0] === 0 ? [1, 0, 0] : undefined });
    if (cut) {
      const nose = parts.add('nose', [spec.gearX - 4.3, spec.body.cy + 3.45, 0], [0, 0, 1]);
      skin([...X.filter((x) => x < cut - .05), cut], nose); skin([cut, ...X.filter((x) => x > cut + .05)], 0);
      if (near) noseInside(b, f, side, cut, nose, phis);
    } else skin(X, 0);
  }
  const end = f.half(L), tip = [spec.gearX - L, spec.body.cy + end.yc, 0];
  b.tube([tip[0] + .1, tip[1], 0], [tip[0] - .02, tip[1], 0], end.w * .95, end.w * .8, near ? 8 : 5, { color: rgb(0x55585c) });
  if (spec.belly) bellyFairing(b, f, uvSide, near);
}

/* What you see when the nose door is up: a lit cargo deck with a few crates */
function noseInside(b, f, side, cut, nose, phis) {
  const { spec } = f, x = spec.gearX, cy = spec.body.cy, inner = (X, phi, k) => { const [y, z] = f.yz(X, phi); return [x - X, cy + y * k, z * side * k]; };
  const toAxis = (p) => [0, cy - p[1], -p[2]], wall = (p) => (p[1] - cy < -1.1 ? rgb(0x5d6470) : rgb(0xd9ddd6));
  b.surf((u, v) => inner(u, v, .97), [cut, 7, 12], phis.filter((_, i) => i % 2 === 0), { out: toAxis, color: wall });
  b.surf((u, v) => inner(u, v, .97), range(4, .5, cut), phis.filter((_, i) => i % 2 === 0), { out: toAxis, color: rgb(0x9aa3a0), part: nose });
  b.surf((u, v) => inner(lerp(cut, cut + .01, u), v, lerp(.97, 1, u)), [0, 1], phis, { out: [1, 0, 0], color: rgb(0xb9bec2) });
  if (side < 0) return;
  b.lathe([x - 12, cy, 0], [1, 0, 0], [[0, 3.1], [.01, .01]], 16, { out: [1, 0, 0], color: rgb(0x3b4048) }); b.box([8, .12, 5.6], { at: [x - 8.2, cy - 1.35, 0], bevel: 0, color: rgb(0x767f8a) });
  for (const [i, z] of [[0, -1.35], [1, 1.35]]) b.box([3, 2.5, 2.4], { at: [x - 8.2, cy + .02, z], color: rgb(i ? 0xb08a55 : 0xc9ced4) });
}

function bellyFairing(b, f, uvSide, near) {
  const { spec } = f, { len, drop, wide } = spec.belly, { h, w, cy } = spec.body, wing = spec.wing, X0 = wing.X + wing.stations[0][2] * .5 - len * .5;
  const plan = (u) => Math.pow(Math.sin(Math.PI * clamp(u, .0001, .9999)), .55);
  for (const side of [-1, 1]) b.surf((u, v) => {
    const k = plan(u), c = Math.cos(v), n = Math.sin(v), sq = .72;
    return [spec.gearX - X0 - len * u, cy + wing.y * .55 - (h / 2 + drop + wing.y * .55) * (.62 + .38 * k) * Math.pow(n, sq), side * (w / 2) * wide * (.55 + .45 * k) * Math.pow(Math.max(0, c), sq)];
  }, range(near ? 14 : 6), range(near ? 7 : 4, 0, HALF_PI).map((v) => clamp(v, .0001, HALF_PI)), { out: (p) => [0, p[1] - cy, p[2]], uv: uvSide(side), color: [.86, .86, .87] });
}

/* A piece of skin lifted off the surface: windows, doors, wells. corners [X, phi] in loop order. */
export function skinPatch(b, f, side, corners, lift, nu, nv, opt) {
  const at = (u, v) => { const [a, c, d, e] = corners, m = (i) => lerp(lerp(a[i], c[i], u), lerp(e[i], d[i], u), v); return f.point(m(0), m(1), side, lift); };
  b.surf(at, range(nu), range(nv), { out: (p) => [0, p[1] - f.spec.body.cy - f.half(f.spec.gearX - p[0]).yc, p[2]], ...opt });
}

/* Cockpit panes as seen from the side, [X, Y] in fuselage heights (metres on the big one); 'top' = on the crown line */
const PANES = {
  jet: [[[.415, 'top'], [.5, .165], [.725, .345], [.665, 'top']], [[.518, .165], [.7, .17], [.8, .348], [.742, .348]], [[.718, .172], [.9, .195], [.965, .33], [.818, .348]]],
  sharp: [[[.585, 'top'], [.655, .135], [.86, .305], [.825, 'top']], [[.672, .135], [.86, .14], [.955, .305], [.877, .305]], [[.878, .142], [1.07, .16], [1.12, .29], [.973, .305]]],
  oldie: [[[.45, 'top'], [.52, .18], [.74, .34], [.68, 'top']], [[.54, .18], [.72, .185], [.83, .345], [.76, .345]], [[.74, .188], [.92, .205], [.98, .33], [.85, .345]]],
  heli: [
    [[.32, 'top'], [.42, -.02], [.84, .32], [.76, 'top']],
    [[.46, -.04], [.96, -.02], [1.06, .34], [.88, .34]],
    [[.16, -.12], [.4, -.28], [.72, -.24], [.44, -.06]],
  ],
  jumbo: [[[4.5, 'top'], [4.82, 3.42], [5.72, 4.0], [5.5, 'top']], [[4.92, 3.4], [5.65, 3.38], [6.12, 3.98], [5.82, 4.0]], [[5.74, 3.38], [6.45, 3.38], [6.55, 3.9], [6.22, 3.98]]],
};
export function cockpitPanes(spec) {
  if (spec.upperDeck) return PANES.jumbo;
  const h = spec.body.h, set = spec.cockpit.style ? PANES[spec.cockpit.style] : (spec.cockpit.x0 > .5 ? PANES.sharp : PANES.jet);
  return set.map((p) => p.map(([X, Y]) => [X * h, Y === 'top' ? Y : Y * h]));
}

export function buildCockpitGlass(b, f, near, opt) {
  for (const side of [-1, 1]) for (const pane of cockpitPanes(f.spec)) {
    const c = pane.map(([X, Y]) => [X, Y === 'top' ? HALF_PI - .035 : f.phiAt(X, Y)]);
    skinPatch(b, f, side, c, near ? .012 : .035, near ? 4 : 2, near ? 4 : 2, opt);
  }
}

/* Passenger windows as rounded eight-cornered panes (six on the big one, circular portholes on the oldie); about one in seven has its shade down */
export function buildWindows(b, f, rng) {
  const w = f.spec.windows; if (!w) return;
  const rows = [w, ...(w.upper ? [{ ...w, ...w.upper }] : [])], gaps = doorSpans(f.spec);
  for (const r of rows) for (let X = r.from; X <= r.to; X += r.pitch) {
    if (r === w && gaps.some(([a, c]) => X > a && X < c)) continue;
    for (const side of [-1, 1]) {
      const shade = rng(), color = shade < .14 ? [.62, .62, .6] : [.035, .05, .075], glow = shade < .14 ? .12 : shade < .3 ? .55 : 1, cx = r.w / 2, cy = r.h / 2;
      const arch = f.arch ? Math.sin(Math.PI * clamp(X / f.L)) ** 1.3 * f.arch - f.arch * .28 : 0;
      const shape = r.round ? range(8, 0, Math.PI * 2).slice(0, -1).map((a) => [Math.cos(a) * cx, Math.sin(a) * cy]) : f.spec.upperDeck ? [[cx, cy * .55], [0, cy], [-cx, cy * .55], [-cx, -cy * .55], [0, -cy], [cx, -cy * .55]] : [[cx, cy * .45], [cx * .5, cy], [-cx * .5, cy], [-cx, cy * .45], [-cx, -cy * .45], [-cx * .5, -cy], [cx * .5, -cy], [cx, -cy * .45]];
      const pts = shape.map(([dx, dy]) => f.point(X + dx, f.phiAt(X, r.y + arch + dy), side, .008));
      b.poly(side > 0 ? pts : pts.reverse(), { color, glow });
    }
  }
}
export function doorSpans(spec) { const d = spec.doors; return [d.front, d.rear].filter((X) => X != null).map((X) => [X - d.w * .5 - .25, X + d.w * .5 + .25]); }
