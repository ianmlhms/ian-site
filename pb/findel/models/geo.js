/* Mesh building: parametric surfaces with true normals, collected into one geometry. Every vertex carries a uv in the livery atlas,
 * a vertex colour and the index of the rigid part it moves with (see rig.js), so a whole aircraft is one draw call. */

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const range = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

/* Monotone cubic through [x, y...] rows: no overshoot, so profiles never bulge between their points. */
export function curve(rows) {
  const n = rows.length, dims = rows[0].length - 1, xs = rows.map((r) => r[0]);
  const tang = Array.from({ length: dims }, (_, i) => i + 1).map((d) => {
    const s = [], m = [];
    for (let i = 0; i < n - 1; i++) s.push((rows[i + 1][d] - rows[i][d]) / (xs[i + 1] - xs[i]));
    for (let i = 0; i < n; i++) {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(n - 2, i)];
      m.push(a * b <= 0 ? 0 : 2 * a * b / (a + b));
    }
    m[0] = s[0]; m[n - 1] = s[n - 2]; return m;
  });
  return (x) => {
    if (x <= xs[0]) return rows[0].slice(1);
    if (x >= xs[n - 1]) return rows[n - 1].slice(1);
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return tang.map((m, d) => (2 * t3 - 3 * t2 + 1) * rows[i][d + 1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * rows[i + 1][d + 1] + (t3 - t2) * h * m[i + 1]);
  };
}

const linear = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
export const rgb = (hex) => [linear((hex >> 16 & 255) / 255), linear((hex >> 8 & 255) / 255), linear((hex & 255) / 255)];
const WHITE = [1, 1, 1];

export class Builder {
  constructor(whiteUv = [0, 0]) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.part = []; this.glow = []; this.idx = []; this.white = whiteUv; }
  get tris() { return this.idx.length / 3; }

  vertex(p, n, { uv, color = WHITE, part = 0, glow = 0 }) {
    this.pos.push(...p); this.nor.push(...n); this.uv.push(...(uv || this.white)); this.col.push(...color); this.part.push(part); this.glow.push(glow);
    return this.part.length - 1;
  }

  /* tip = normal of the first row when it shrinks to a point. fn(u, v) -> point. out(p) -> rough outward direction (or a constant vector): decides the winding. uv / color may be functions (p, u, v). */
  surf(fn, us, vs, { out, uv, color, part = 0, glow = 0, tip } = {}) {
    const base = this.part.length, nu = us.length, nv = vs.length, u0 = us[0], u1 = us[nu - 1], v0 = vs[0], v1 = vs[nv - 1];
    const eu = (u1 - u0) * 1e-3, ev = (v1 - v0) * 1e-3, inside = (x, a, b) => clamp(x, Math.min(a, b), Math.max(a, b));
    const normal = (u, v) => {
      for (const k of [1, 12, 60]) {
        const uu = k > 1 ? inside(u, u0 + eu * k, u1 - eu * k) : u, vv = k > 1 ? inside(v, v0 + ev * k, v1 - ev * k) : v;
        const du = sub(fn(inside(uu + eu, u0, u1), vv), fn(inside(uu - eu, u0, u1), vv)), dv = sub(fn(uu, inside(vv + ev, v0, v1)), fn(uu, inside(vv - ev, v0, v1)));
        const c = cross(norm(du), norm(dv)); if (Math.hypot(...c) > .02) return norm(c);
      }
      return [0, 1, 0];
    };
    const pts = [], nrm = []; let facing = 0;
    for (const u of us) for (const v of vs) {
      const p = fn(u, v), n = normal(u, v), o = typeof out === 'function' ? out(p) : out;
      pts.push([p, u, v]); nrm.push(n); if (o) facing += dot(n, norm(o));
    }
    const flip = facing < 0;
    pts.forEach(([p, u, v], i) => this.vertex(p, tip && u === u0 ? tip : flip ? nrm[i].map((c) => -c) : nrm[i], { uv: uv?.(p, u, v), color: typeof color === 'function' ? color(p, u, v) : color, part, glow }));
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const a = base + i * nv + j, b = a + nv, c = b + 1, d = a + 1;
      this.tri(a, flip ? c : b, flip ? b : c); this.tri(a, flip ? d : c, flip ? c : d);
    }
  }

  tri(a, b, c) {
    const P = this.pos, same = (i, j) => Math.abs(P[i * 3] - P[j * 3]) + Math.abs(P[i * 3 + 1] - P[j * 3 + 1]) + Math.abs(P[i * 3 + 2] - P[j * 3 + 2]) < 1e-6;
    if (!same(a, b) && !same(b, c) && !same(a, c)) this.idx.push(a, b, c);
  }

  /* Flat polygon (convex), drawn on the side its points go round counter-clockwise; both = from both sides. */
  poly(points, opt = {}) {
    const n = norm(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    for (const s of opt.both ? [1, -1] : [1]) {
      const ids = points.map((p, i) => this.vertex(p, n.map((c) => c * s), { ...opt, uv: opt.uvs?.[i] }));
      for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0], ids[s > 0 ? i : i + 1], ids[s > 0 ? i + 1 : i]);
    }
  }

  /* Round body between two points, radius per end, closed. */
  tube(a, b, r0, r1 = r0, seg = 8, opt = {}) {
    const d = norm(sub(b, a)), side = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, d);
    const ring = (c, r, v) => add(add(c, side, Math.cos(v) * r), up, Math.sin(v) * r);
    this.surf((u, v) => ring(mix(a, b, u), lerp(r0, r1, u), v), [0, 1], range(seg, 0, Math.PI * 2), { ...opt, out: (p) => sub(p, add(a, d, dot(sub(p, a), d))) });
    if (opt.open) return;
    for (const [c, r, s] of [[a, r0, -1], [b, r1, 1]]) if (r > .01) this.poly(range(seg, 0, Math.PI * 2).slice(0, -1).map((v) => ring(c, r, v * -s)), opt);
  }

  /* Surface of revolution round the axis through c along dir; profile rows [along, radius]. */
  lathe(c, dir, profile, seg, opt = {}) {
    const d = norm(dir), side = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, d), us = range(profile.length - 1, 0, profile.length - 1);
    const at = (u) => { const i = Math.min(profile.length - 2, Math.floor(u)), t = u - i; return mix(profile[i], profile[i + 1], t); };
    const fn = (u, v) => { const [l, r] = at(u); return add(add(add(c, d, l), side, Math.cos(v) * r), up, Math.sin(v) * r); };
    this.surf(fn, us, range(seg, 0, Math.PI * 2), { ...opt, out: opt.out || (opt.inward ? (p) => sub(add(c, d, dot(sub(p, c), d)), p) : (p) => sub(p, add(c, d, dot(sub(p, c), d) * .999))) });
  }

  /* Box with chamfered edges: soft highlights for 44 triangles. m(p) places it. */
  box(size, { at = [0, 0, 0], bevel = .06, map = (p) => p, ...opt } = {}) {
    const h = size.map((s) => s / 2), b = Math.min(bevel, ...h.map((v) => v * .95)), P = (x, y, z) => map(add(at, [x, y, z]));
    const face = (pts, o) => { const n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])); this.poly(dot(n, o) < 0 ? pts.reverse() : pts, opt); };
    const c0 = P(0, 0, 0);
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => { const v = [0, 0, 0]; v[a] = s * h[a]; v[(a + 1) % 3] = i * (h[(a + 1) % 3] - b); v[(a + 2) % 3] = j * (h[(a + 2) % 3] - b); return P(...v); });
      face(q, sub(q[0], c0).map((_, k) => (q[0][k] + q[2][k]) / 2 - c0[k]));
    }
    if (b <= 0) return;
    const corner = (sx, sy, sz, ax) => { const v = [sx * (h[0] - b), sy * (h[1] - b), sz * (h[2] - b)]; v[ax] = [sx, sy, sz][ax] * h[ax]; return P(...v); };
    for (let a = 0; a < 3; a++) for (const i of [1, -1]) for (const j of [1, -1]) {
      const e = (s, ax) => { const g = [0, 0, 0]; g[a] = s; g[(a + 1) % 3] = i; g[(a + 2) % 3] = j; return corner(...g, ax); };
      const q = [e(1, (a + 1) % 3), e(1, (a + 2) % 3), e(-1, (a + 2) % 3), e(-1, (a + 1) % 3)];
      face(q, sub(mix(q[0], q[2], .5), c0));
    }
    for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) { const q = [0, 1, 2].map((ax) => corner(x, y, z, ax)); face(q, sub(q[0], c0)); }
  }

  /* Side outline [x, y] pushed out to a width with chamfered long edges: cabs, bus bodies, tugs. taper narrows the top. */
  extrude(outline, width, { bevel = .08, z = 0, taper = 0, map = (p) => p, colorAt, ...opt } = {}) {
    const n = outline.length, cx = outline.reduce((s, p) => s + p[0], 0) / n, cy = outline.reduce((s, p) => s + p[1], 0) / n;
    const ys = outline.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), half = (y) => width / 2 - taper * (y - y0) / (y1 - y0 || 1);
    const inset = outline.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1; return [x - (x - cx) / l * bevel * 1.3, y - (y - cy) / l * bevel * 1.3]; });
    const ccw = outline.reduce((s, p, i) => { const q = outline[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
    for (const s of [1, -1]) {
      const pts = inset.map(([x, y]) => map([x, y, z + s * half(y)])); if (ccw !== (s > 0)) pts.reverse(); this.poly(pts, opt);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, q = [[...inset[i], half(inset[i][1])], [...inset[j], half(inset[j][1])], [...outline[j], half(outline[j][1]) - bevel], [...outline[i], half(outline[i][1]) - bevel]].map(([x, y, w]) => map([x, y, z + s * w]));
        if (ccw === (s > 0)) q.reverse(); this.poly(q, colorAt ? { ...opt, color: colorAt(i) } : opt);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [a, b] = [outline[i], outline[j]], q = [[...a, half(a[1]) - bevel], [...b, half(b[1]) - bevel], [...b, -half(b[1]) + bevel], [...a, -half(a[1]) + bevel]].map(([x, y, w]) => map([x, y, z + w]));
      if (ccw) q.reverse(); this.poly(q, colorAt ? { ...opt, color: colorAt(i) } : opt);
    }
  }

  geometry(THREE, { skin = true, glow = false } = {}) {
    const g = new THREE.BufferGeometry(), n = this.part.length, F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(this.pos, 3)); g.setAttribute('normal', new F(this.nor, 3)); g.setAttribute('uv', new F(this.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col.map((c) => Math.round(clamp(c) * 255))), 3, true));
    if (skin) {
      const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = this.part[i]; sw[i * 4] = 255; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    }
    if (glow) g.setAttribute('glow', new F(this.glow, 1));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); g.computeBoundingSphere(); return g;
  }
}
