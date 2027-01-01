/* Collects flat faces with a colour, a painting and a glow into one geometry. Points are [x, y, z]. */
const T = window.THREE;
export const STROKES = 0, STONE = 1, BOARDS = 2, METAL = 3, SLATES = 4, ROCK = 5;
const mul = (c, k) => c.map((v) => v * k);
export { mul };

export class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.i = []; }
  face(points, colour, kind = 0, glow = 0, out = null, normals = null) {
    const [a, b, c] = points, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((v) => -v);
    const base = this.p.length / 3, shades = Array.isArray(colour[0]) ? colour : null;
    points.forEach((q, k) => { this.p.push(q[0], q[1], q[2]); this.n.push(...(normals ? normals[k] : n)); this.c.push(...(shades ? shades[k] : colour)); this.f.push(kind, glow); });
    for (let k = 2; k < points.length; k++) this.i.push(base, base + k - 1, base + k);
  }
  geometry() {
    const g = new T.BufferGeometry(), f = (a, n) => new T.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('info', f(this.f, 2));
    g.setIndex(new T.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Builds in a turned frame: u along `yaw`, v to its right, y up from `y0`. */
export class Frame {
  constructor(soup, x, y0, z, yaw) { Object.assign(this, { soup, x, y0, z, c: Math.cos(yaw), s: Math.sin(yaw) }); }
  at(u, y, v) { return [this.x + u * this.c - v * this.s, this.y0 + y, this.z + u * this.s + v * this.c]; }
  way(u, y, v) { return [u * this.c - v * this.s, y, u * this.s + v * this.c]; }
  face(points, colour, kind, glow, out) { this.soup.face(points.map((p) => this.at(...p)), colour, kind, glow, out && this.way(...out)); }
  /** A box; `foot` < 1 makes its lower edge darker, `skip` leaves out 'top' or 'bottom'. */
  box(u0, u1, y0, y1, v0, v1, colour, kind = 0, { glow = 0, top = colour, topKind = kind, foot = 0.8 } = {}) {
    const low = mul(colour, foot), side = (a, b, out) => this.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [low, low, colour, colour], kind, glow, out);
    side([u0, v0], [u1, v0], [0, 0, -1]); side([u0, v1], [u1, v1], [0, 0, 1]); side([u0, v0], [u0, v1], [-1, 0, 0]); side([u1, v0], [u1, v1], [1, 0, 0]);
    this.face([[u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1]], top, topKind, glow, [0, 1, 0]);
    if (y0 > 0.6) this.face([[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], low, kind, glow, [0, -1, 0]);
  }
  /** An upright round body through [radius, height] rings. */
  round(u, v, rings, colour, kind = 0, { sides = 10, glow = 0, tones = null } = {}) {
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, b = ((k + 1) / sides) * Math.PI * 2, [r0, h0] = rings[r], [r1, h1] = rings[r + 1], col = tones ? tones[r] : colour;
      const P = (q, rad, h) => this.at(u + Math.cos(q) * rad, h, v + Math.sin(q) * rad), slope = (r0 - r1) / (Math.hypot(h1 - h0, r0 - r1) || 1), flat = Math.sqrt(1 - slope * slope), up = h1 === h0 ? (r0 > r1 ? 1 : -1) : slope;
      const N = (q) => this.way(Math.cos(q) * (h1 === h0 ? 0 : flat), up, Math.sin(q) * (h1 === h0 ? 0 : flat));
      this.soup.face([P(a, r0, h0), P(b, r0, h0), P(b, r1, h1), P(a, r1, h1)], col, kind, glow, null, [N(a), N(b), N(b), N(a)]);
    }
  }
  /** A pipe or beam between two points of the frame. */
  beam(a, b, r, colour, kind = METAL, glow = 0, sides = 6) {
    const A = this.at(...a), B = this.at(...b), d = B.map((v, i) => v - A[i]), l = Math.hypot(...d) || 1, t = d.map((v) => v / l);
    let p = Math.abs(t[1]) < 0.9 ? [t[2], 0, -t[0]] : [1, 0, 0]; const pl = Math.hypot(...p); p = p.map((v) => v / pl);
    const q = [t[1] * p[2] - t[2] * p[1], t[2] * p[0] - t[0] * p[2], t[0] * p[1] - t[1] * p[0]];
    for (let k = 0; k < sides; k++) {
      const n = [k, k + 1].map((j) => { const w = ((j + 0.5) / sides) * Math.PI * 2; return p.map((v, i) => v * Math.cos(w) + q[i] * Math.sin(w)); });
      const on = (e, m) => e.map((v, i) => v + m[i] * r);
      this.soup.face([on(A, n[0]), on(A, n[1]), on(B, n[1]), on(B, n[0])], colour, kind, glow, null, [n[0], n[1], n[1], n[0]]);
    }
  }
}
