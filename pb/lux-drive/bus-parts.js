/* The body of a city bus as painted, low-poly geometry (no THREE: bus-view.js wraps the arrays).
 *
 * One geometry is both buses: the 12 m bus, and behind it the rear section of the 18 m bus with its bellows.  The shader (bus-material.js) folds the rear section away for a short
 * bus and cuts the front section off at the joint for a long one.  So all the buses near the player are one draw call, and all the far ones another.
 * The frame: x = 0 at the front axle and forward, y = 0 on the road, +z = the kerb side (right) with the doors. */
import { BUS } from './bus-config.js';

/** What a face is made of (attribute info.x).  The attribute part: 0 the front section, 1 the rear section, 2..3 the bellows between them. */
export const KIND = Object.freeze({ paint: 0, inside: 1, head: 2, tail: 3, board: 4, glass: 5, halo: 6, pool: 7, shade: 8, window: 9, dark: 10, amber: 11, redHalo: 12 });
/** What moves (info.y): a wheel turns about (info.z, WHEEL.r) and steers about z = info.w; a door leaf slides info.z m. */
export const MOVE = Object.freeze({ none: 0, wheel: 1, steered: 2, door: 3 });
export const WHEEL = Object.freeze({ r: 0.48, width: 0.29 });
const [FRONT] = BUS.solo.sections, REAR = BUS.artic.sections[1];
const W = BUS.halfWidth, NOSE = FRONT.nose, TAIL = -(FRONT.base + FRONT.tail), AXLE2 = -FRONT.base;
/** The joint of the long bus: the front section ends at `cut`, the rear section begins at `start` and turns about `x`. */
export const JOINT = Object.freeze({ x: -REAR.at, cut: -(BUS.artic.sections[0].base + BUS.artic.sections[0].tail), start: -REAR.at + REAR.nose, axle: -REAR.at - REAR.base, tail: -REAR.at - REAR.base - REAR.tail });

const Y = Object.freeze({ skirt: 0.34, bumper: 0.55, sill: 1.2, glass: 1.27, header: 2.37, band: 2.79, roof: 3.02, floor: 0.38, ceiling: 2.46, door: 2.38 });
const ARCH = 0.59, SEAT_PITCH = 0.86;
const RF = 0.42, RR = 0.28;                                // the corners seen from above
const COL = Object.freeze({
  orange: [0.93, 0.36, 0.10], sky: [0.16, 0.50, 0.86], navy: [0.10, 0.13, 0.42], yellow: [0.90, 0.66, 0.08], green: [0.18, 0.62, 0.22], pink: [0.88, 0.32, 0.55],
  white: [0.93, 0.93, 0.91], red: [0.80, 0.09, 0.10], black: [0.105, 0.11, 0.125], grey: [0.60, 0.62, 0.65], band: [0.06, 0.065, 0.075], rubber: [0.075, 0.075, 0.08], bumper: [0.20, 0.205, 0.22],
  rim: [0.70, 0.71, 0.73], hub: [0.46, 0.47, 0.49], hole: [0.13, 0.13, 0.14], roof: [0.84, 0.85, 0.85], pod: [0.88, 0.89, 0.89], podDark: [0.33, 0.34, 0.36],
  seat: [0.26, 0.30, 0.42], seatTop: [0.72, 0.14, 0.14], pole: [0.98, 0.72, 0.10], floor: [0.34, 0.35, 0.38], wall: [0.62, 0.63, 0.64], ceiling: [0.82, 0.82, 0.80], tube: [1.0, 0.97, 0.88],
  bellows: [0.17, 0.17, 0.18], bellowsDeep: [0.08, 0.08, 0.085], glass: [0.055, 0.075, 0.09], plate: [0.96, 0.74, 0.10], lamp: [0.93, 0.95, 0.98], tail: [0.72, 0.05, 0.05], amber: [0.95, 0.48, 0.06], clear: [0.85, 0.86, 0.88],
  skin: [0.78, 0.58, 0.46], hair: [0.16, 0.11, 0.08],
});
const CLOTHES = [[0.20, 0.33, 0.52], [0.62, 0.20, 0.24], [0.30, 0.42, 0.32], [0.75, 0.70, 0.62], [0.24, 0.24, 0.30], [0.80, 0.52, 0.22]];
// the stripes of the city livery from the front to the back: [m, colour]
const STRIPES = [[0.55, 'orange'], [0.14, 'white'], [0.2, 'sky'], [0.3, 'white'], [0.62, 'yellow'], [0.16, 'white'], [0.24, 'red'], [0.4, 'white'], [0.95, 'sky'], [0.18, 'white'], [0.5, 'navy'], [0.2, 'white'], [0.16, 'orange'], [0.45, 'pink'], [0.3, 'white'], [0.5, 'green'], [0.14, 'white'], [0.22, 'yellow'], [0.35, 'white'], [0.6, 'red'], [0.2, 'white'], [0.3, 'sky'], [0.4, 'white']];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

/** The paint at a place along the side. */
function stripeEdges(from, to) {
  const out = []; let x = from, i = 0;
  while (x > to) { const [w, c] = STRIPES[i++ % STRIPES.length]; const e = Math.max(to, x - w); out.push({ x0: e, x1: x, color: COL[c] }); x = e; }
  return out;
}
const paintAt = (stripes, x) => (stripes.find((s) => x >= s.x0 && x <= s.x1) || stripes[0]).color;

const CLEAR = [KIND.shade, KIND.pool, KIND.glass, KIND.halo, KIND.redHalo];       // the clear faces: what lies on the road first, the shine of the lamps last

class Mesh {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.info = []; this.part = []; this.solid = []; this.section = 0;
    this.clear = {};                                      // kind -> its triangles, drawn in the order of CLEAR
  }
  vertex(p, n, c, kind, move = 0, a = 0, b = 0, part = this.section) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); this.info.push(kind, move, a, b); this.part.push(part);
    return this.part.length - 1;
  }
  /** Two triangles, wound so that their front looks along n. */
  face(i, j, k, l, n, kind) {
    const P = (v) => [this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]], list = CLEAR.includes(kind) ? (this.clear[kind] ||= []) : this.solid;
    for (const [a, b, c] of [[i, j, k], [i, k, l]]) {
      const [p, q, r] = [P(a), P(b), P(c)], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...m) < 1e-9) continue;
      if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] >= 0) list.push(a, b, c); else list.push(a, c, b);
    }
  }
  /** A flat quad; n: its normal.  uv: the four (info.z, info.w). */
  quad(a, b, c, d, n, color, kind = 0, { move = 0, uv = null, p = 0, q = 0 } = {}) {
    const v = [a, b, c, d].map((x, i) => this.vertex(x, n, color, kind, move, uv ? uv[i][0] : p, uv ? uv[i][1] : q));
    this.face(v[0], v[1], v[2], v[3], n, kind);
  }
  /** A box; skip: the letters of the faces that nobody sees (x X y Y z Z = low / high). */
  box(x0, x1, y0, y1, z0, z1, color, kind = KIND.inside, skip = 'y', opt) {
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], color, kind, opt);
    if (!skip.includes('Y')) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], color, kind, opt);
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], color, kind, opt);
    if (!skip.includes('X')) this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], color, kind, opt);
    if (!skip.includes('z')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], color, kind, opt);
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color, kind, opt);
  }
  /** A round body along an axis: rings = [{ c: centre, r, ry }], smooth.  dir: 'x' | 'y' | 'z'. */
  tube(rings, dir, seg, color, kind, opt = {}) {
    const at = (ring, k) => { const a = (k / seg) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), r = ring.r, s = ring.ry ?? ring.r, [x, y, z] = ring.c;
      return dir === 'x' ? { p: [x, y + v * s, z + u * r], n: [0, v, u] } : dir === 'y' ? { p: [x + u * r, y, z + v * s], n: [u, 0, v] } : { p: [x + u * r, y + v * s, z], n: [u, v, 0] }; };
    const axis = dir === 'x' ? 0 : dir === 'y' ? 1 : 2;
    let last = null;
    rings.forEach((ring, i) => {
      const o = rings[i + 1] || ring, q = rings[i - 1] || ring, dl = o.c[axis] - q.c[axis], dr = q.r - o.r, l = Math.hypot(dl, dr) || 1, sign = Math.sign(dl) || 1;
      const row = [];
      for (let k = 0; k < seg; k++) { const { p, n } = at(ring, k), m = n.map((e) => e * Math.abs(dl) / l); m[axis] = dr / l * sign; row.push({ v: this.vertex(p, m, color, kind, opt.move || 0, opt.p || 0, opt.q || 0), n: m }); }
      if (last) for (let k = 0; k < seg; k++) { const j = (k + 1) % seg; this.face(last[k].v, last[j].v, row[j].v, row[k].v, [0, 1, 2].map((e) => last[k].n[e] + row[k].n[e] + last[j].n[e] + row[j].n[e]), kind); }
      last = row;
    });
  }
  /** A disc or ring in a plane z = const (a wheel seen from the side), from radius r0 at z0 to r1 at z1. */
  ring(cx, cy, r0, z0, r1, z1, seg, out, color, kind, opt = {}) {
    const slope = [r1 - r0, z1 - z0], l = Math.hypot(...slope) || 1, nr = -slope[1] / l * Math.sign(slope[0] || 1), nz = Math.abs(slope[0]) / l * out;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, m = (a + b) / 2, f = nr * out;
      const n = [Math.cos(m) * f, Math.sin(m) * f, nz];
      const v = [[a, r0, z0], [b, r0, z0], [b, r1, z1], [a, r1, z1]].map(([t, r, z]) => this.vertex([cx + Math.cos(t) * r, cy + Math.sin(t) * r, z], n, color, kind, opt.move || 0, opt.p || 0, opt.q || 0));
      this.face(v[0], v[1], v[2], v[3], n, kind);
    }
  }
  arrays() {
    const idx = [...this.solid, ...CLEAR.flatMap((kind) => this.clear[kind] || [])];
    return { position: Float32Array.from(this.pos), normal: Float32Array.from(this.nor), color: Float32Array.from(this.col), info: Float32Array.from(this.info), part: Float32Array.from(this.part), index: Uint16Array.from(idx), triangles: idx.length / 3, solid: this.solid.length / 3 };
  }
}

/** The skin of a section: a point on it for a side (+1 the kerb side), t = the way along the outline from the middle of the back to the middle of the front, and a height. */
function createSkin(xr, xf) {
  const rear = W - RR, a1 = rear, a2 = a1 + RR * Math.PI / 2, a3 = a2 + (xf - RF - xr - RR), a4 = a3 + RF * Math.PI / 2, end = a4 + W - RF;
  const inset = (y) => (y > Y.band ? 0.27 * (1 - Math.sqrt(Math.max(0, 1 - ((y - Y.band) / (Y.roof - Y.band)) ** 2))) : y < Y.bumper ? 0.7 * (Y.bumper - y) ** 2 : 0);
  function raw(side, t, y, off) {
    let x, z, nx, nz;
    if (t <= a1) { x = xr; z = t; nx = -1; nz = 0; }
    else if (t <= a2) { const a = (t - a1) / RR; nx = -Math.cos(a); nz = Math.sin(a); x = xr + RR + nx * RR; z = rear + nz * RR; }
    else if (t <= a3) { x = xr + RR + (t - a2); z = W; nx = 0; nz = 1; }
    else if (t <= a4) { const a = (t - a3) / RF; nx = Math.sin(a); nz = Math.cos(a); x = xf - RF + nx * RF; z = W - RF + nz * RF; }
    else { x = xf; z = Math.max(0, end - t); nx = 1; nz = 0; }
    const k = clamp01((x - xf + RF) / RF) ** 2; x -= k * (0.10 * (z / W) ** 2 + (y > Y.sill ? (y - Y.sill) * 0.10 : (Y.sill - y) * 0.03));     // (the front bows and leans back)
    const i = off - inset(y);
    return [x + nx * i, y, (z + nz * i) * side];
  }
  /** Point and normal. */
  function at(side, t, y, off = 0) {
    const e = 0.012, p = raw(side, t, y, off), a = raw(side, Math.max(0, t - e), y, off), b = raw(side, Math.min(end, t + e), y, off), y0 = Math.min(y, Y.roof - 0.03), c = raw(side, t, y0 - e, off), d = raw(side, t, y0 + e, off);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1; n = n.map((q) => (q / l) * side);
    return { p, n };
  }
  return { at, end, tx: (x) => a2 + (x - xr - RR), tz: (z) => end - z, tzRear: (z) => z, corner: [a3, a4], cornerRear: [a1, a2], x: (t) => raw(1, t, 1, 0)[0] };
}

/** A patch of the skin: t0..t1, y0..y1 (numbers, or functions of t for a slanted edge). */
function patch(m, skin, side, t0, t1, y0, y1, color, { kind = KIND.paint, nt = 1, ny = 1, off = 0, uv = null, move = 0, p = 0, q = 0 } = {}) {
  if (kind === KIND.window && !uv) uv = [0, 0, 1, 1];      // (its height: the light behind it is brighter at the top)
  const lo = typeof y0 === 'function' ? y0 : () => y0, hi = typeof y1 === 'function' ? y1 : () => y1, grid = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nt; i++) {
    const t = lerp(t0, t1, i / nt), y = lerp(lo(t), hi(t), j / ny), { p: P, n } = skin.at(side, t, y, off);
    grid.push({ v: m.vertex(P, n, color, kind, move, uv ? lerp(uv[0], uv[2], i / nt) : p, uv ? lerp(uv[1], uv[3], j / ny) : q), n });
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nt; i++) { const a = grid[j * (nt + 1) + i], b = grid[j * (nt + 1) + i + 1], c = grid[(j + 1) * (nt + 1) + i + 1], d = grid[(j + 1) * (nt + 1) + i]; m.face(a.v, b.v, c.v, d.v, a.n.map((e, k) => e + b.n[k] + c.n[k] + d.n[k]), kind); }
}

/** One side of a section from x0 to x1: the lower panel with its stripes and arches, the dark band with its windows, the doors, the edge of the roof. */
function buildSide(m, skin, side, x0, x1, { arches, doors, windows, stripes }, fine) {
  const inDoor = (x) => (side > 0 ? doors : []).find((d) => x > d[0] && x < d[1]);
  const archAt = (x) => (fine ? arches.find((a) => Math.abs(x - a) < ARCH - 1e-6) : undefined);      // (far away: a dark disc on the panel, buildWheel)
  const breaks = new Set([x0, x1]);
  for (const s of stripes) breaks.add(s.x0);
  if (side > 0) for (const d of doors) { breaks.add(d[0]); breaks.add(d[1]); }
  if (fine) for (const a of arches) for (let i = 0; i <= 12; i++) breaks.add(a - Math.cos((i / 12) * Math.PI) * ARCH);
  let list = [...breaks].filter((x) => x >= x0 - 1e-6 && x <= x1 + 1e-6).sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 0.004);
  for (let i = 0; i + 1 < list.length; i++) {                          // the lower panel
    const a = list[i], b = list[i + 1], mid = (a + b) / 2, color = paintAt(stripes, mid);
    if (inDoor(mid)) continue;
    const arch = archAt(mid), edge = (t) => { const x = skin.x(t); return WHEEL.r + Math.sqrt(Math.max(0, ARCH * ARCH - (x - arch) ** 2)); };
    if (arch !== undefined) { patch(m, skin, side, skin.tx(a), skin.tx(b), edge, Y.sill, color); continue; }
    if (fine) patch(m, skin, side, skin.tx(a), skin.tx(b), Y.skirt, Y.bumper, color);
    patch(m, skin, side, skin.tx(a), skin.tx(b), fine ? Y.bumper : Y.skirt, Y.sill, color);
  }
  const own = [x0, x1, ...stripes.map((s) => s.x0)].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < own.length; i++) if (own[i + 1] - own[i] > 0.004) patch(m, skin, side, skin.tx(own[i]), skin.tx(own[i + 1]), Y.band, Y.roof, paintAt(stripes, (own[i] + own[i + 1]) / 2), { ny: fine ? 4 : 2 });
  // the band: glass between slim posts
  const gaps = [...windows, ...(side > 0 ? doors : [])].filter((w) => w[0] >= x0 - 1e-6 && w[1] <= x1 + 1e-6).sort((a, b) => a[0] - b[0]);
  const wins = windows.filter((w) => side < 0 || !doors.some((d) => w[0] < d[1] && w[1] > d[0]));
  const open = side > 0 ? [...wins, ...doors].sort((a, b) => a[0] - b[0]) : gaps;
  let x = x0;
  for (const w of [...open, null]) {
    const to = w ? w[0] : x1, door = w && side > 0 && doors.includes(w);
    if (to - x > 0.004) patch(m, skin, side, skin.tx(x), skin.tx(to), Y.sill, Y.header, COL.band);
    if (!w) break;
    if (!door) {
      patch(m, skin, side, skin.tx(w[0]), skin.tx(w[1]), Y.sill, Y.glass, COL.band);
      patch(m, skin, side, skin.tx(w[0]), skin.tx(w[1]), Y.glass, Y.header, COL.glass, { kind: fine ? KIND.glass : KIND.window });
    } else if (!fine) { patch(m, skin, side, skin.tx(w[0]), skin.tx(w[1]), Y.skirt, 0.8, COL.band); patch(m, skin, side, skin.tx(w[0]), skin.tx(w[1]), 0.8, Y.header, COL.band, { kind: KIND.window }); }
    x = w[1];
  }
  patch(m, skin, side, skin.tx(x0), skin.tx(x1), Y.header, Y.band, COL.band);
  if (!fine) return;
  for (const a of arches) {                                          // the lip and the inside of the wheel arch
    const n = 12;
    for (let i = 0; i < n; i++) {
      const u = (i / n) * Math.PI, v = ((i + 1) / n) * Math.PI, P = (k, r, z) => [a + Math.cos(k) * r, WHEEL.r + Math.sin(k) * r, z * side], mid = (u + v) / 2;
      m.quad(P(u, ARCH, W + 0.012), P(v, ARCH, W + 0.012), P(v, ARCH + 0.045, W + 0.008), P(u, ARCH + 0.045, W + 0.008), [0, 0, side], COL.rubber, KIND.dark);
      m.quad(P(u, ARCH, W), P(v, ARCH, W), P(v, ARCH, W - 0.45), P(u, ARCH, W - 0.45), [-Math.cos(mid), -Math.sin(mid), 0], COL.rubber, KIND.dark);
      if (i % 2 === 0) m.quad(P(u, ARCH, W - 0.45), P((i + 2) / n * Math.PI, ARCH, W - 0.45), [a, WHEEL.r, (W - 0.45) * side], [a, WHEEL.r, (W - 0.45) * side], [0, 0, side], COL.rubber, KIND.dark);
    }
  }
  if (side < 0) return;
  for (const [d0, d1] of doors) {                                     // two leaves with their glass, a step and a frame
    const half = (d1 - d0) / 2;
    m.quad([d0, Y.floor, W - 0.02], [d1, Y.floor, W - 0.02], [d1, Y.skirt, W - 0.02], [d0, Y.skirt, W - 0.02], [0, 0, 1], COL.pole, KIND.paint);
    for (const [a, b, dir] of [[d0, d0 + half, -1], [d1 - half, d1, 1]]) {
      const F = 0.07, opt = { off: -0.012, move: MOVE.door, p: dir * (half - 0.06), q: 0 }, T = (x) => skin.tx(x), frame = (u0, u1, v0, v1) => patch(m, skin, side, T(u0), T(u1), v0, v1, COL.black, { ...opt, kind: KIND.dark });
      frame(a + 0.01, a + F, Y.skirt + 0.02, Y.door + 0.02); frame(b - F, b - 0.01, Y.skirt + 0.02, Y.door + 0.02); frame(a + F, b - F, Y.skirt + 0.02, 0.5); frame(a + F, b - F, Y.door - 0.07, Y.door + 0.02);
      patch(m, skin, side, T(a + F), T(b - F), 0.5, Y.door - 0.07, COL.glass, { ...opt, kind: KIND.glass });
      const h = dir < 0 ? b - F - 0.05 : a + F + 0.05;
      m.box(h - 0.014, h + 0.014, 0.95, 1.65, W - 0.10, W - 0.07, COL.pole, KIND.inside, 'yY', { move: MOVE.door, p: opt.p });
    }
  }
}

function buildFront(m, skin, fine) {
  const [a3, a4] = skin.corner, mid = lerp(a3, a4, 0.5), end = skin.end, seg = fine ? 3 : 1;
  for (const side of [1, -1]) {
    const corner = side > 0 ? COL.orange : COL.sky, T = (z) => skin.tz(z);
    patch(m, skin, side, a3, end, Y.skirt, Y.bumper, COL.bumper, { nt: fine ? 6 : 2 });
    patch(m, skin, side, a3, mid, Y.bumper, Y.band, corner, { nt: fine ? 2 : 1, ny: fine ? 3 : 1 });               // the corner post carries the colour up to the roof
    patch(m, skin, side, mid, a4, Y.bumper, Y.sill, corner, { nt: fine ? 2 : 1 });
    const bands = side > 0 ? [[W - RF, 0.62, 'orange'], [0.62, 0.40, 'yellow'], [0.40, 0.30, 'green'], [0.30, 0, 'white']] : [[W - RF, 0.70, 'sky'], [0.70, 0.52, 'white'], [0.52, 0.38, 'red'], [0.38, 0, 'white']];
    for (const [z0, z1, c] of fine ? bands : [[W - RF, 0.5, side > 0 ? 'orange' : 'sky'], [0.5, 0, 'white']]) patch(m, skin, side, T(z0), T(z1), Y.bumper, Y.sill, COL[c]);
    patch(m, skin, side, mid, end, Y.sill - (fine ? 0.07 : 0), Y.glass + 0.03, COL.band, { nt: seg + 1, off: 0.004 });
    if (fine) { patch(m, skin, side, mid, lerp(mid, a4, 0.35), Y.glass + 0.03, Y.header, COL.band); patch(m, skin, side, lerp(mid, a4, 0.35), a4, Y.glass + 0.03, Y.header, COL.glass, { kind: KIND.glass, nt: 2, ny: 1 }); patch(m, skin, side, a4, end, Y.glass + 0.03, Y.header, COL.glass, { kind: KIND.glass, nt: 2 }); }
    else patch(m, skin, side, mid, end, Y.glass, Y.header, COL.glass, { kind: KIND.window, nt: 2 });
    patch(m, skin, side, mid, end, Y.header, Y.band, COL.band, { nt: seg + 1 });
    patch(m, skin, side, a3, end, Y.band, Y.roof, COL.white, { nt: fine ? 6 : 2, ny: fine ? 4 : 2 });
    // the board: each half shows its half of the picture (the driver's left is the picture's right)
    patch(m, skin, side, T(0.93), T(0), Y.header + 0.03, Y.band - 0.03, COL.black, { kind: KIND.board, nt: 2, off: 0.014, uv: side > 0 ? [0, 0, 0.5, 1] : [1, 0, 0.5, 1] });
    // the head light: a slanted eye round the corner
    const h0 = T(0.60), h1 = lerp(a3, a4, 0.38), low = (t) => lerp(0.80, 0.76, clamp01((h0 - t) / (h0 - h1))), high = (t) => lerp(0.855, 0.985, clamp01((h0 - t) / (h0 - h1)));
    if (fine) patch(m, skin, side, h1 - 0.03, h0 + 0.03, (t) => low(t) - 0.025, (t) => high(t) + 0.025, COL.band, { nt: 5, off: 0.006, kind: KIND.dark });
    patch(m, skin, side, h1, h0, low, high, COL.lamp, { nt: fine ? 5 : 3, off: fine ? 0.013 : 0.05, kind: KIND.head });
    if (fine) { patch(m, skin, side, T(0.78), T(0.62), 0.42, 0.50, COL.lamp, { off: 0.01, kind: KIND.head }); patch(m, skin, side, lerp(a3, a4, 0.1), lerp(a3, a4, 0.34), 0.78, 0.98, COL.amber, { off: 0.012, kind: KIND.amber }); }
    const halo = 0.62, hx = NOSE + 0.03, hz = 0.82 * side, hy = 0.88;
    m.quad([hx, hy - halo, hz - halo], [hx, hy - halo, hz + halo], [hx, hy + halo, hz + halo], [hx, hy + halo, hz - halo], [1, 0, 0], COL.lamp, KIND.halo, { uv: [[-1, -1], [1, -1], [1, 1], [-1, 1]] });
  }
  if (!fine) return;
  const T = (z) => skin.tz(z);
  for (const side of [1, -1]) patch(m, skin, side, T(0.27), T(0), 0.40, 0.52, COL.plate, { off: 0.012 });
  // the wipers
  for (const [z, lean] of [[0.12, 0.7], [-0.62, 0.72]]) { const s = Math.sign(z), a = skin.at(s, T(Math.abs(z)), 1.27, 0.03).p, b = [a[0] - 0.02, 1.44, a[2] + lean]; m.quad(a, b, [b[0], b[1] + 0.03, b[2]], [a[0], a[1] + 0.04, a[2]], [1, 0, 0], COL.band, KIND.dark); }
  // the mirrors on their arms
  for (const side of [1, -1]) {
    const y = side > 0 ? 2.62 : 2.42, arm = [[NOSE - 0.42, y, W - 0.05], [NOSE + 0.02, y + 0.03, W + 0.13], [NOSE + 0.15, y - 0.12, W + 0.17], [NOSE + 0.15, y - 0.30, W + 0.17]];
    for (let i = 0; i + 1 < arm.length; i++) { const [a, b] = [arm[i], arm[i + 1]], w = 0.034; m.quad([a[0], a[1] - w, a[2] * side], [b[0], b[1] - w, b[2] * side], [b[0], b[1] + w, b[2] * side], [a[0], a[1] + w, a[2] * side], [0, 0, side], COL.band, KIND.dark); m.quad([a[0] - w, a[1], (a[2] - w) * side], [b[0] - w, b[1], (b[2] - w) * side], [b[0] + w, b[1], (b[2] + w) * side], [a[0] + w, a[1], (a[2] + w) * side], [0, 1, 0], COL.band, KIND.dark); }
    const c = [NOSE + 0.14, (W + 0.17) * side], r = (dy, rx, rz) => ({ c: [c[0], y - 0.52 + dy, c[1]], r: rx, ry: rz });
    m.tube([r(-0.27, 0.01, 0.01), r(-0.25, 0.05, 0.085), r(-0.18, 0.075, 0.115), r(0.18, 0.075, 0.115), r(0.25, 0.05, 0.085), r(0.27, 0.01, 0.01)], 'y', 8, COL.band, KIND.dark);
    m.quad([c[0] - 0.078, y - 0.72, c[1] - 0.085], [c[0] - 0.078, y - 0.72, c[1] + 0.085], [c[0] - 0.078, y - 0.33, c[1] + 0.085], [c[0] - 0.078, y - 0.33, c[1] - 0.085], [-1, 0, 0], [0.55, 0.62, 0.68], KIND.dark);
  }
}

function buildBack(m, skin, xr, fine) {
  const [a1, a2] = skin.cornerRear;
  for (const side of [1, -1]) {
    patch(m, skin, side, 0, a2, Y.skirt, Y.bumper, COL.bumper, { nt: fine ? 4 : 2 });
    patch(m, skin, side, a1, a2, Y.bumper, Y.band, COL.white, { nt: fine ? 3 : 1 });
    patch(m, skin, side, 0, a1, Y.bumper, 1.42, COL.white);
    patch(m, skin, side, 0, a1, 1.42, Y.band, COL.band);
    patch(m, skin, side, 0, a2, Y.band, Y.roof, COL.white, { nt: fine ? 4 : 2, ny: fine ? 4 : 2 });
    patch(m, skin, side, 0, 0.84, 1.56, 2.30, COL.glass, { kind: KIND.window, off: 0.006 });
    const lamp = (y0, y1, color, kind) => patch(m, skin, side, lerp(a1, a2, 0.12), lerp(a1, a2, 0.72), y0, y1, color, { kind, nt: fine ? 4 : 2, off: fine ? 0.02 : 0.05 });
    if (fine) { patch(m, skin, side, lerp(a1, a2, 0.02), lerp(a1, a2, 0.82), 0.80, 1.50, COL.band, { nt: 6, off: 0.006 }); lamp(1.32, 1.46, COL.tail, KIND.tail); lamp(1.17, 1.29, COL.amber, KIND.amber); lamp(0.84, 0.95, COL.clear, KIND.paint); }
    lamp(fine ? 0.98 : 0.86, fine ? 1.14 : 1.44, COL.tail, KIND.tail);
    if (fine) { patch(m, skin, side, 0.55, 0.85, 0.40, 0.48, COL.tail, { off: 0.01, kind: KIND.tail }); for (let i = 0; i < 4; i++) patch(m, skin, side, 0, 0.62, 0.98 + i * 0.085, 1.03 + i * 0.085, COL.podDark, { off: 0.006 }); patch(m, skin, side, 0, 0.26, 0.66, 0.78, COL.plate, { off: 0.012 }); }
    const halo = 0.42, z = 1.10 * side;
    m.quad([xr - 0.03, 1.14 - halo, z - halo], [xr - 0.03, 1.14 - halo, z + halo], [xr - 0.03, 1.14 + halo, z + halo], [xr - 0.03, 1.14 + halo, z - halo], [-1, 0, 0], COL.tail, KIND.redHalo, { uv: [[-1, -1], [1, -1], [1, 1], [-1, 1]] });
  }
  if (fine) { patch(m, skin, 1, 0, 0.17, 2.36, 2.68, COL.black, { kind: KIND.board, off: 0.012, uv: [0.12, 0, 0.24, 1] }); patch(m, skin, -1, 0, 0.17, 2.36, 2.68, COL.black, { kind: KIND.board, off: 0.012, uv: [0.12, 0, 0, 1] }); }
}

/** The roof between the two edges, and the boxes on it (batteries, cooling). */
function buildRoof(m, skin, ts, pods, fine) {
  for (let i = 0; i + 1 < ts.length; i++) { const P = (t, s) => skin.at(s, t, Y.roof).p; m.quad(P(ts[i], 1), P(ts[i + 1], 1), P(ts[i + 1], -1), P(ts[i], -1), [0, 1, 0], COL.roof); }
  for (const { x0, x1, w, h, color = COL.pod, vents = 0 } of pods) {
    const s = 0.24, e = 0.14, y0 = Y.roof - 0.02, y1 = y0 + h, A = [[x0, w], [x1, w], [x1, -w], [x0, -w]], B = [[x0 + s, w - e], [x1 - s, w - e], [x1 - s, -w + e], [x0 + s, -w + e]];
    const n = [[0, 0.5, 0.86], [0.76, 0.64, 0], [0, 0.5, -0.86], [-0.76, 0.64, 0]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad([A[i][0], y0, A[i][1]], [A[j][0], y0, A[j][1]], [B[j][0], y1, B[j][1]], [B[i][0], y1, B[i][1]], n[i], color); }
    m.quad(...B.map(([x, z]) => [x, y1, z]), [0, 1, 0], color);
    if (fine) for (let i = 0; i < vents; i++) { const x = lerp(x0 + 0.5, x1 - 0.5, vents === 1 ? 0.5 : i / (vents - 1)); m.quad([x - 0.26, y1 + 0.008, 0.3], [x + 0.26, y1 + 0.008, 0.3], [x + 0.26, y1 + 0.008, -0.3], [x - 0.26, y1 + 0.008, -0.3], [0, 1, 0], COL.podDark); }
  }
}

function buildWheel(m, x, side, steered, fine) {
  const opt = { move: steered ? MOVE.steered : MOVE.wheel, p: x, q: steered ? (W - 0.17) * side : 0 }, zo = (W - 0.03) * side, zi = zo - WHEEL.width * side, y = WHEEL.r, R = WHEEL.r, seg = 20;
  if (!fine) { const z = (W + 0.02) * side; m.ring(x, y, R + 0.05, z, 0.26, z, 10, side, COL.rubber, KIND.dark, {}); m.ring(x, y, 0.26, z, 0, z, 6, side, COL.rim, KIND.dark, {}); return; }
  m.tube([{ c: [x, y, zi], r: R }, { c: [x, y, zo - 0.03 * side], r: R }].sort((a, b) => a.c[2] - b.c[2]), 'z', seg, COL.rubber, KIND.dark, opt);
  m.ring(x, y, R, zo - 0.03 * side, R - 0.03, zo, seg, side, COL.rubber, KIND.dark, opt);
  m.ring(x, y, R - 0.03, zo, 0.315, zo, seg, side, [0.10, 0.10, 0.105], KIND.dark, opt);
  m.ring(x, y, 0.315, zo, 0.285, zo - 0.05 * side, seg, side, COL.rim, KIND.dark, opt);
  m.ring(x, y, 0.285, zo - 0.05 * side, 0.125, zo - 0.02 * side, seg, side, COL.rim, KIND.dark, opt);
  m.ring(x, y, 0.125, zo - 0.02 * side, 0.105, zo + 0.02 * side, 10, side, COL.hub, KIND.dark, opt);
  m.ring(x, y, 0.105, zo + 0.02 * side, 0, zo + 0.02 * side, 10, side, COL.hub, KIND.dark, opt);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, P = (r, d) => [x + Math.cos(a + d) * r, y + Math.sin(a + d) * r, zo + (-0.034 + 0.006) * side]; m.quad(P(0.245, -0.10), P(0.245, 0.10), P(0.185, 0.12), P(0.185, -0.12), [0, 0, side], COL.hole, KIND.dark, opt); }
}

/** A person from the hips up: a rounded body and a head. */
function buildPerson(m, x, y, z, cloth, stand = false) {
  const b = (dy, r, s) => ({ c: [x, y + dy, z], r, ry: s });
  if (stand) m.tube([b(-0.85, 0.10, 0.13), b(0, 0.13, 0.17)], 'y', 6, COL.black, KIND.inside);
  m.tube([b(0, 0.13, 0.18), b(0.32, 0.14, 0.22), b(0.50, 0.10, 0.19), b(0.56, 0.05, 0.06)], 'y', 6, cloth, KIND.inside);
  m.tube([b(0.56, 0.05, 0.05), b(0.62, 0.09, 0.08), b(0.72, 0.10, 0.09)], 'y', 6, COL.skin, KIND.inside);
  m.tube([b(0.70, 0.11, 0.10), b(0.79, 0.09, 0.085), b(0.83, 0.02, 0.02)], 'y', 6, COL.hair, KIND.inside);
}

/** Floor, ceiling lights, seats in pairs, yellow poles, a few passengers. */
function buildInside(m, x0, x1, { rows, poles, people }) {
  const w = W - 0.04;
  m.quad([x0, Y.floor, w], [x1, Y.floor, w], [x1, Y.floor, -w], [x0, Y.floor, -w], [0, 1, 0], COL.floor, KIND.inside);
  m.quad([x0, Y.ceiling, w], [x1, Y.ceiling, w], [x1, Y.ceiling, -w], [x0, Y.ceiling, -w], [0, -1, 0], COL.ceiling, KIND.inside);
  for (const z of [0.62, -0.62]) m.quad([x0 + 0.3, Y.ceiling - 0.012, z + 0.07], [x1 - 0.3, Y.ceiling - 0.012, z + 0.07], [x1 - 0.3, Y.ceiling - 0.012, z - 0.07], [x0 + 0.3, Y.ceiling - 0.012, z - 0.07], [0, -1, 0], COL.tube, KIND.inside);
  for (const [x, side, base = Y.floor] of rows) {
    const z0 = side > 0 ? 0.36 : -W + 0.09, z1 = side > 0 ? W - 0.09 : -0.36, y = base + 0.44;
    m.box(x - 0.02, x + 0.42, y - 0.07, y, z0, z1, COL.seat, KIND.inside, side > 0 ? 'Z' : 'z');
    m.box(x - 0.10, x - 0.02, y - 0.02, y + 0.50, z0, z1, COL.seat, KIND.inside, side > 0 ? 'yYZ' : 'yYz');
    m.box(x - 0.11, x - 0.01, y + 0.50, y + 0.62, z0 + 0.03, z1 - 0.03, COL.seatTop, KIND.inside, 'y');
    m.box(x + 0.1, x + 0.3, base, y - 0.07, z0 + 0.1, z1 - 0.1, COL.black, KIND.inside, 'yY');
  }
  const r = 0.019;
  for (const [x, z] of poles) m.box(x - r, x + r, Y.floor, Y.ceiling, z - r, z + r, COL.pole, KIND.inside, 'yY');
  for (const z of [0.42, -0.42]) m.box(x0 + 0.4, x1 - 0.4, 1.94, 1.97, z - 0.015, z + 0.015, COL.pole, KIND.inside, 'xX');
  people.forEach(([x, z, y, stand], i) => buildPerson(m, x, y, z, CLOTHES[(i * 5 + Math.round(Math.abs(x) * 3)) % CLOTHES.length], stand));
}

/** What lies on the road: the soft shade under the bus. */
const shade = (m, x0, x1, fadeRear, fadeFront) => m.quad([x0 - (fadeRear ? 0.5 : 0), 0.03, 1.75], [x1 + (fadeFront ? 0.5 : 0), 0.03, 1.75], [x1 + (fadeFront ? 0.5 : 0), 0.03, -1.75], [x0 - (fadeRear ? 0.5 : 0), 0.03, -1.75], [0, 1, 0], COL.black, KIND.shade, { uv: [[fadeRear ? -1 : 0, 1], [fadeFront ? 1 : 0, 1], [fadeFront ? 1 : 0, -1], [fadeRear ? -1 : 0, -1]] });

const windowsOf = (from, to, count) => { const w = (from - to) / count; return Array.from({ length: count }, (_, i) => [from - (i + 1) * w + 0.045, from - i * w - 0.045]); };

/** fine: the bus near the player; otherwise the simple one for the distance. */
export function buildBus(fine = true) {
  const m = new Mesh();
  // ---- the 12 m bus (of the long bus: the front section up to the joint)
  const skin = createSkin(TAIL, NOSE), stripes = stripeEdges(NOSE - RF, TAIL + RR), xa = TAIL + RR, xb = NOSE - RF;
  const doors = [[0.80, 2.05], [-3.75, -2.45], [-8.35, -7.15]];
  const cabin = [0.80, 2.05], left = [cabin, ...windowsOf(0.72, -5.2, fine ? 4 : 2), ...windowsOf(-5.2, -8.9, fine ? 3 : 1)], right = [...windowsOf(0.72, -2.45, fine ? 2 : 1), ...windowsOf(-3.75, -7.10, 2)];
  buildSide(m, skin, 1, xa, xb, { arches: [0, AXLE2], doors, windows: right, stripes }, fine);
  buildSide(m, skin, -1, xa, xb, { arches: [0, AXLE2], doors, windows: left, stripes }, fine);
  buildFront(m, skin, fine);
  buildBack(m, skin, TAIL, fine);
  const [r1, r2] = skin.cornerRear, [f1, f2] = skin.corner, ends = fine ? [0.5, 1] : [1];
  buildRoof(m, skin, [r1, ...ends.map((k) => lerp(r1, r2, k)), ...ends.map((k) => lerp(f1, f2, k === 1 ? 0 : k)).sort((a, b) => a - b), f2], [{ x0: -2.9, x1: 1.6, w: 0.92, h: 0.30, vents: 0 }, { x0: -6.6, x1: -4.4, w: 0.86, h: 0.27, vents: 2 }], fine);
  for (const side of [1, -1]) { buildWheel(m, 0, side, true, fine); buildWheel(m, AXLE2, side, false, fine); }
  if (fine) {
    patch(m, skin, 1, skin.tx(-0.62), skin.tx(0.70), Y.header + 0.055, Y.band - 0.055, COL.black, { kind: KIND.board, off: 0.012, uv: [0, 0, 1, 1] });
    const rows = [];
    for (const x of [-1.15, -1.15 - SEAT_PITCH, -4.55, -4.55 - SEAT_PITCH, -4.55 - 2 * SEAT_PITCH]) rows.push([x, 1]);
    for (const x of [0.25, -0.65, -1.5, -4.4, -5.3, -6.2, -7.1, -8.0]) rows.push([x, -1]);
    buildInside(m, TAIL + 0.3, NOSE - 0.5, { rows, poles: [[0.72, 0.62], [0.72, 0.1], [-0.7, -0.33], [-0.7, 0.33], [-2.4, 0.62], [-2.4, -0.33], [-3.8, 0.62], [-3.1, 0.0], [-5.0, 0.33], [-6.8, 0.33], [-6.8, -0.33]],
      people: [[-0.5, -0.8, 0.82], [-4.25, -0.75, 0.82], [-1.0, 0.75, 0.82], [-5.25, 0.8, 0.82], [-2.9, -0.55, 1.24, true], [-6.05, -0.62, 0.82]] });
    // the driver's place: the dashboard, the wheel, the partition, the driver
    m.box(NOSE - 0.62, NOSE - 0.16, 0.6, 1.16, -W + 0.12, W - 0.42, COL.podDark, KIND.inside, 'y');
    m.box(0.74, 0.79, Y.floor, 2.05, -W + 0.08, -0.32, COL.podDark, KIND.inside, 'y');
    m.box(1.0, 1.1, 0.8, 1.55, -0.98, -0.52, COL.black, KIND.inside, 'y'); m.box(1.0, 1.5, 0.75, 0.9, -0.98, -0.52, COL.black, KIND.inside, 'y');
    buildPerson(m, 1.27, 0.92, -0.75, [0.20, 0.24, 0.34]);
    m.tube([{ c: [1.72, 1.19, -0.75], r: 0.21 }, { c: [1.74, 1.22, -0.75], r: 0.21 }], 'y', 10, COL.black, KIND.inside);
    for (let i = 0; i < 2; i++) m.box(1.27, 1.66, 1.18, 1.25, i ? -0.55 : -1.0, i ? -0.48 : -0.93, [0.20, 0.24, 0.34], KIND.inside, 'xX');
  }
  shade(m, TAIL, NOSE, true, true);
  m.quad([NOSE + 0.5, 0.045, 4.2], [NOSE + 15, 0.045, 4.2], [NOSE + 15, 0.045, -4.2], [NOSE + 0.5, 0.045, -4.2], [0, 1, 0], COL.lamp, KIND.pool, { uv: [[0, 1], [1, 1], [1, -1], [0, -1]] });
  // ---- the rear section of the 18 m bus
  m.section = 1;
  {
    const x0 = JOINT.tail, x1 = JOINT.start, s2 = createSkin(x0, x1 + RF), st = stripeEdges(x1, x0 + RR), d2 = [[-10.95, -9.65], [-14.55, -13.25]];
    const l2 = [...windowsOf(x1 - 0.1, -11.6, fine ? 3 : 1), ...windowsOf(-11.6, x0 + 0.4, fine ? 3 : 1)], rr2 = [[-9.58, x1 - 0.1], ...windowsOf(-11.0, -13.2, fine ? 2 : 1)];
    buildSide(m, s2, 1, x0 + RR, x1, { arches: [JOINT.axle], doors: d2, windows: rr2, stripes: st }, fine);
    buildSide(m, s2, -1, x0 + RR, x1, { arches: [JOINT.axle], doors: d2, windows: l2, stripes: st }, fine);
    buildBack(m, s2, x0, fine);
    const [q1, q2] = s2.cornerRear;
    buildRoof(m, s2, [q1, ...ends.map((k) => lerp(q1, q2, k)), s2.tx(x1)], [{ x0: -11.4, x1: -8.9, w: 0.86, h: 0.27, vents: 2 }], fine);
    for (const side of [1, -1]) buildWheel(m, JOINT.axle, side, false, fine);
    if (fine) buildInside(m, x0 + 0.3, x1, { rows: [[-11.75, 1], [-12.6, 1], [-9.2, -1], [-10.1, -1], [-11.0, -1], [-11.9, -1], [-12.8, -1], [-13.7, -1]], poles: [[-9.6, 0.62], [-11.0, 0.62], [-10.3, 0], [-13.2, 0.62], [-12.2, 0.33], [-12.2, -0.33]], people: [[-10.9, -0.8, 0.82], [-12.45, 0.75, 0.82], [-10.4, 0.5, 1.24, true], [-13.55, -0.6, 0.82]] });
    shade(m, x0, x1, true, false);
  }
  // the bellows: folds that turn a little more from ring to ring
  const folds = fine ? 14 : 2, ring = (i) => { const deep = fine && i % 2 ? 0.075 : 0, w = W - 0.03 - deep, y1 = Y.roof - 0.02 - deep, y0 = 0.42; return [[y0, w], [y1 - 0.25, w], [y1 - 0.07, w - 0.09], [y1, w - 0.27], [y1, -w + 0.27], [y1 - 0.07, -w + 0.09], [y1 - 0.25, -w], [y0, -w]]; };
  for (let i = 0; i < folds; i++) {
    const t0 = i / folds, t1 = (i + 1) / folds, A = ring(i), B = ring(i + 1), xA = lerp(JOINT.cut + 0.02, JOINT.start - 0.02, t0), xB = lerp(JOINT.cut + 0.02, JOINT.start - 0.02, t1);
    for (let k = 0; k + 1 < A.length; k++) {
      const [ya, za] = A[k], [yb, zb] = A[k + 1], [yc, zc] = B[k + 1], [yd, zd] = B[k], side = [0, yb - ya === 0 ? 1 : Math.abs(zb - za) / (Math.abs(yb - ya) + Math.abs(zb - za)), Math.sign(za + zb) * (Math.abs(yb - ya) / (Math.abs(yb - ya) + Math.abs(zb - za)))];
      const lean = (fine ? (i % 2 ? -0.6 : 0.6) : 0), l = Math.hypot(lean, side[1], side[2]), n = [-lean / l, side[1] / l, side[2] / l], c = (u) => (fine && u % 2 ? COL.bellowsDeep : COL.bellows);
      const v = [m.vertex([xA, ya, za], n, c(i), KIND.dark, 0, 0, 0, 2 + t0), m.vertex([xA, yb, zb], n, c(i), KIND.dark, 0, 0, 0, 2 + t0), m.vertex([xB, yc, zc], n, c(i + 1), KIND.dark, 0, 0, 0, 2 + t1), m.vertex([xB, yd, zd], n, c(i + 1), KIND.dark, 0, 0, 0, 2 + t1)];
      m.face(v[0], v[1], v[2], v[3], n, KIND.dark);
    }
  }
  return m.arrays();
}
