// Adapted from Kart Lëtzebuerg batch.js, landmarks.js and tracks-belval.js
export const KL = {};
  const T = window.THREE;
  const cache = new Map();
  /* '#rrggbb' -> linear [r,g,b] */
  KL.col = (hex) => { let c = cache.get(hex); if (!c) { const k = new T.Color(hex); c = [k.r, k.g, k.b]; cache.set(hex, c); } return c; };
  KL.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  KL.shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  class Batch {
    constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.count = 0; }
    vert(x, y, z, nx, ny, nz, col, u, v) {
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.u.push(u, v);
      return this.count++;
    }
    /* flat triangle */
    tri(a, b, c, col, uva, uvb, uvc) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const i0 = this.vert(a[0], a[1], a[2], nx, ny, nz, col, uva ? uva[0] : 0, uva ? uva[1] : 0);
      const i1 = this.vert(b[0], b[1], b[2], nx, ny, nz, col, uvb ? uvb[0] : 0, uvb ? uvb[1] : 0);
      const i2 = this.vert(c[0], c[1], c[2], nx, ny, nz, col, uvc ? uvc[0] : 0, uvc ? uvc[1] : 0);
      this.i.push(i0, i1, i2);
    }
    /* quad a,b,c,d counter-clockwise seen from the front; uv rect [u0,v0,u1,v1] maps a->(u0,v0) b->(u1,v0) c->(u1,v1) d->(u0,v1) */
    quad(a, b, c, d, col, uv, col2) {
      const u = uv || [0, 0, 1, 1];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const cc = col2 || col;
      const i0 = this.vert(a[0], a[1], a[2], nx, ny, nz, col, u[0], u[1]);
      const i1 = this.vert(b[0], b[1], b[2], nx, ny, nz, col, u[2], u[1]);
      const i2 = this.vert(c[0], c[1], c[2], nx, ny, nz, cc, u[2], u[3]);
      const i3 = this.vert(d[0], d[1], d[2], nx, ny, nz, cc, u[0], u[3]);
      this.i.push(i0, i1, i2, i0, i2, i3);
    }
    quadUV(a, b, c, d, col, ua, ub, uc, ud) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const i0 = this.vert(a[0], a[1], a[2], nx, ny, nz, col, ua[0], ua[1]);
      const i1 = this.vert(b[0], b[1], b[2], nx, ny, nz, col, ub[0], ub[1]);
      const i2 = this.vert(c[0], c[1], c[2], nx, ny, nz, col, uc[0], uc[1]);
      const i3 = this.vert(d[0], d[1], d[2], nx, ny, nz, col, ud[0], ud[1]);
      this.i.push(i0, i1, i2, i0, i2, i3);
    }
    /* yaw-rotated box centred at (cx,cy-base,cz); y is the bottom. opts: sides (bitmask of +x,-x,+z,-z,top), facade rows etc. */
    box(cx, y0, cz, sx, sy, sz, yaw, col, o) {
      o = o || {};
      const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), hx = sx / 2, hz = sz / 2, y1 = y0 + sy;
      const P = (lx, lz, y) => [cx + lx * c + lz * s, y, cz - lx * s + lz * c];
      const A = P(-hx, -hz, y0), B = P(hx, -hz, y0), Cc = P(hx, hz, y0), D = P(-hx, hz, y0);
      const E = P(-hx, -hz, y1), F = P(hx, -hz, y1), G = P(hx, hz, y1), H = P(-hx, hz, y1);
      const top = o.topCol || KL.shade(col, 1.12), sideA = o.sideCol || KL.shade(col, 0.9);
      const wall = (p0, p1, p2, p3, len, cl) => { if (o.wall) o.wall(this, p0, p1, p2, p3, len, cl); else this.quad(p0, p1, p2, p3, cl, o.uv); };
      if (o.noTop !== true) this.quad(E, H, G, F, top);
      if (!(o.skip & 1)) wall(B, F, G, Cc, sz, col);              // +x face (normal +x rotated)
      if (!(o.skip & 2)) wall(D, H, E, A, sz, sideA);             // -x
      if (!(o.skip & 4)) wall(Cc, G, H, D, sx, col);              // +z
      if (!(o.skip & 8)) wall(A, E, F, B, sx, sideA);             // -z
      if (o.bottom) this.quad(A, B, Cc, D, KL.shade(col, 0.5));
    }
    /* frustum / cylinder / cone around the y axis: radius r0 at y0, r1 at y1 */
    cyl(cx, y0, cz, r0, r1, h, seg, col, o) {
      o = o || {};
      const y1 = y0 + h;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        const p0 = [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0], p1 = [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0];
        const q0 = [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1], q1 = [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1];
        const sh = o.flat ? 1 : 0.88 + 0.22 * Math.cos((a0 + a1) / 2 - 0.8);
        const cl = KL.shade(col, sh);
        if (r1 < 0.001) this.tri(p1, p0, q0, cl); else this.quad(p1, p0, q0, q1, cl);
        if (o.capTop && r1 > 0.001) this.tri([cx, y1, cz], q1, q0, KL.shade(col, 1.15));
        if (o.capBottom) this.tri([cx, y0, cz], p0, p1, KL.shade(col, 0.5));
      }
    }
    /* low-poly sphere (ico-ish: lat/long) */
    sphere(cx, cy, cz, r, seg, col, o) {
      o = o || {};
      const rings = Math.max(3, Math.round(seg / 2)), sy = o.sy || 1;
      for (let j = 0; j < rings; j++) {
        const v0 = (j / rings) * Math.PI, v1 = ((j + 1) / rings) * Math.PI;
        for (let k = 0; k < seg; k++) {
          const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
          const pt = (a, v) => [cx + Math.cos(a) * Math.sin(v) * r, cy + Math.cos(v) * r * sy, cz + Math.sin(a) * Math.sin(v) * r];
          const p00 = pt(a0, v0), p10 = pt(a1, v0), p01 = pt(a0, v1), p11 = pt(a1, v1);
          const shade = 0.78 + 0.34 * ((Math.cos(v0) + 1) / 2) * 0.7 + 0.1 * Math.cos((a0 + a1) / 2 - 0.9);
          const cl = o.noise ? KL.shade(col, shade * (0.94 + 0.12 * ((k * 7 + j * 13) % 5) / 4)) : KL.shade(col, shade);
          if (j === 0) this.tri(p00, p01, p11, cl); else if (j === rings - 1) this.tri(p00, p01, p10, cl); else this.quad(p10, p00, p01, p11, cl);
        }
      }
    }
    /* append another batch translated/rotated (for reusing small models such as trees and lamps) */
    addBatch(b, x, y, z, yaw, scale) {
      const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), k = scale || 1, base = this.count;
      for (let i = 0; i < b.count; i++) {
        const px = b.p[i * 3] * k, py = b.p[i * 3 + 1] * k, pz = b.p[i * 3 + 2] * k;
        const nx = b.n[i * 3], ny = b.n[i * 3 + 1], nz = b.n[i * 3 + 2];
        this.p.push(x + px * c + pz * s, y + py, z - px * s + pz * c); this.n.push(nx * c + nz * s, ny, -nx * s + nz * c);
        this.c.push(b.c[i * 3], b.c[i * 3 + 1], b.c[i * 3 + 2]); this.u.push(b.u[i * 2], b.u[i * 2 + 1]);
      }
      for (const idx of b.i) this.i.push(base + idx);
      this.count += b.count;
    }
    toGeometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      return g;
    }
    toMesh(material, opts) {
      const m = new T.Mesh(this.toGeometry(), material);
      if (opts && opts.frustumCulled === false) m.frustumCulled = false;
      return m;
    }
  }
  KL.Batch = Batch;
  const col = KL.col, shade = KL.shade;
  const L = (KL.lm = {});

  /* local -> world */
  L.frame = (f) => { const c = Math.cos(f.yaw || 0), s = Math.sin(f.yaw || 0); return (lx, ly, lz) => [f.x + lx * c + lz * s, (f.y || 0) + ly, f.z - lx * s + lz * c]; };

  L.box = (B, f, lx, ly, lz, sx, sy, sz, yaw, color, o) => { const c = Math.cos(f.yaw || 0), s = Math.sin(f.yaw || 0); B.box(f.x + lx * c + lz * s, (f.y || 0) + ly, f.z - lx * s + lz * c, sx, sy, sz, (f.yaw || 0) + (yaw || 0), color, o); };

  /* gable roof, ridge along local z, base rectangle sx*sz centred at (lx,lz), bottom at ly */
  L.gable = (B, f, lx, ly, lz, sx, sz, h, color, over) => {
    const P = L.frame(f), o = over || 0.4, hx = sx / 2 + o, hz = sz / 2 + o * 0.6;
    const A = P(lx - hx, ly, lz - hz), Bq = P(lx + hx, ly, lz - hz), C = P(lx + hx, ly, lz + hz), D = P(lx - hx, ly, lz + hz);
    const r1 = P(lx, ly + h, lz - hz), r2 = P(lx, ly + h, lz + hz);
    B.quad(Bq, r1, r2, C, shade(color, 1.0)); B.quad(D, r2, r1, A, shade(color, 0.8));
    B.tri(A, r1, Bq, shade(color, 0.9)); B.tri(C, r2, D, shade(color, 0.9));
  };
  /* gable roof with ridge along local x */
  L.gableX = (B, f, lx, ly, lz, sx, sz, h, color, over) => {
    const P = L.frame(f), o = over || 0.4, hx = sx / 2 + o * 0.6, hz = sz / 2 + o;
    const A = P(lx - hx, ly, lz - hz), Bq = P(lx + hx, ly, lz - hz), C = P(lx + hx, ly, lz + hz), D = P(lx - hx, ly, lz + hz);
    const r1 = P(lx - hx, ly + h, lz), r2 = P(lx + hx, ly + h, lz);
    B.quad(C, r2, r1, D, shade(color, 1.05)); B.quad(A, r1, r2, Bq, shade(color, 0.8));
    B.tri(D, r1, A, shade(color, 0.9)); B.tri(Bq, r2, C, shade(color, 0.9));
  };
  /* four-sided pyramid (spire) */
  L.pyramid = (B, f, lx, ly, lz, w, h, color) => {
    const P = L.frame(f), a = w / 2, apex = P(lx, ly + h, lz);
    const c = [P(lx - a, ly, lz - a), P(lx + a, ly, lz - a), P(lx + a, ly, lz + a), P(lx - a, ly, lz + a)];
    B.tri(c[0], apex, c[1], shade(color, 0.85)); B.tri(c[1], apex, c[2], shade(color, 1.0)); B.tri(c[2], apex, c[3], shade(color, 1.1)); B.tri(c[3], apex, c[0], shade(color, 0.9));
  };
  L.cyl = (B, f, lx, ly, lz, r0, r1, h, seg, color, o) => { const P = L.frame(f)(lx, ly, lz); B.cyl(P[0], P[1], P[2], r0, r1, h, seg, color, o); };
  L.sphere = (B, f, lx, ly, lz, r, seg, color, o) => { const P = L.frame(f)(lx, ly, lz); B.sphere(P[0], P[1], P[2], r, seg, color, o); };
  /* a row of columns along local x at depth lz */
  L.columns = (B, f, x0, x1, lz, n, ly, h, r, color) => { for (let i = 0; i < n; i++) { const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1); L.cyl(B, f, x, ly, lz, r, r * 0.88, h, 8, color); } };
  /* tall narrow windows on a local face: along x from x0 to x1 at depth lz, facing +z (dir=1) or -z (dir=-1) */
  L.windows = (B, f, x0, x1, lz, dir, n, ly, w, h, color) => { for (let i = 0; i < n; i++) { const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1); L.box(B, f, x, ly, lz + dir * 0.07, w, h, 0.18, 0, color, { noTop: false }); } };
  /* windows on the sides (facing +x / -x) */
  L.windowsSide = (B, f, lx, z0, z1, n, ly, w, h, color) => { for (let i = 0; i < n; i++) { const z = z0 + ((z1 - z0) * i) / Math.max(1, n - 1); L.box(B, f, lx, ly, z, 0.18, h, w, 0, color); } };

  /* statue: stone pedestal + figure (low-poly); gold flag toggles the colour */
  L.statue = (B, f, lx, lz, h, gold) => {
    const stone = col('#cfc8b8'), metal = gold ? col('#f2c230') : col('#5b6b5a');
    L.box(B, f, lx, 0, lz, 2.6, 0.5, 2.6, 0, stone); L.box(B, f, lx, 0.5, lz, 1.8, h, 1.8, 0, stone);
    L.cyl(B, f, lx, 0.5 + h, lz, 0.6, 0.35, 1.7, 7, metal); L.sphere(B, f, lx, 0.5 + h + 2.05, lz, 0.36, 7, metal);
  };

  /* square bar between two world points a, b (steel beams, pipes, ropes), t = thickness; 4 outward-facing sides + end caps */
  L.bar = (B, a, b, t, color) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz); if (len < 1e-4) return;
    const u = [dx / len, dy / len, dz / len], ref = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], nz = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const n1 = nz(cr(u, ref)), n2 = nz(cr(u, n1)), h = t / 2;
    const C = (p, s1, s2) => [p[0] + n1[0] * h * s1 + n2[0] * h * s2, p[1] + n1[1] * h * s1 + n2[1] * h * s2, p[2] + n1[2] * h * s1 + n2[2] * h * s2];
    const sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [s1, s2] = sg[i], [t1, t2] = sg[(i + 1) % 4];
      const q = [C(a, s1, s2), C(b, s1, s2), C(b, t1, t2), C(a, t1, t2)];
      const mid = [(s1 + t1) / 2, (s2 + t2) / 2], out = [n1[0] * mid[0] + n2[0] * mid[1], n1[1] * mid[0] + n2[1] * mid[1], n1[2] * mid[0] + n2[2] * mid[1]];
      const e1 = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], e2 = [q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]], nn = cr(e1, e2);
      const sh = shade(color, 0.82 + 0.1 * i);
      if (nn[0] * out[0] + nn[1] * out[1] + nn[2] * out[2] >= 0) B.quad(q[0], q[1], q[2], q[3], sh); else B.quad(q[0], q[3], q[2], q[1], sh);
    }
  };
  /* blast furnace (Haut fourneau), after the photos: slim dark-steel lattice tower round a rust-red shaft, headframe on top, long skip incline,
   * thick rusty downcomers, a row of tall weathered hot-blast stoves, dust catcher. k = overall scale, f = frame, stoves behind (+z) */
  function furnace(B, E, f, opt) {
    const k = (opt && opt.k) || 1.5, L = KL.lm, F = L.frame(f), P = (x, y, z) => F(x * k, y * k, z * k);
    const rust = col('#7a4a34'), rustD = col('#4a3028'), steel = col('#2b2f37'), steelL = col('#454b55'), stove = col('#5d514b'), stoveD = col('#2f2824'), conc = col('#7e7a74'), glow = col('#ff9a3c');
    const box = (x, y, z, sx, sy, sz, c) => L.box(B, f, x * k, y * k, z * k, sx * k, sy * k, sz * k, 0, c);
    const cyl = (x, y, z, r0, r1, h, seg, c) => L.cyl(B, f, x * k, y * k, z * k, r0 * k, r1 * k, h * k, seg, c);
    const bar = (a, b, t, c) => L.bar(B, a, b, t * k, c);
    box(0, 0, 0, 22, 8, 22, conc); box(0, 8, 0, 24, 0.8, 24, steel);                       // casthouse
    cyl(0, 8.8, 0, 7.2, 5.4, 22, 14, rust);                                                  // shaft (belly + stack)
    cyl(0, 30.8, 0, 5.4, 3.4, 8, 14, rustD);
    cyl(0, 38.8, 0, 3.4, 3.4, 3, 10, steel);
    // lattice tower: 4 leaning legs, X-braced bays, platforms
    const legs = [[-8, 8], [8, 8], [-8, -8], [8, -8]], H = 52, taper = 0.45;
    for (const [lx, lz] of legs) bar(P(lx, 0, lz), P(lx * taper, H, lz * taper), 0.55, steel);
    const bays = 6;
    for (let i = 0; i < bays; i++) {
      const y0 = (H * i) / bays, y1 = (H * (i + 1)) / bays, t0 = 1 - (1 - taper) * (y0 / H), t1 = 1 - (1 - taper) * (y1 / H);
      for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) {
        const A = legs[a], Bq = legs[b];
        bar(P(A[0] * t0, y0, A[1] * t0), P(Bq[0] * t1, y1, Bq[1] * t1), 0.28, steelL);
        bar(P(Bq[0] * t0, y0, Bq[1] * t0), P(A[0] * t1, y1, A[1] * t1), 0.28, steelL);
        bar(P(A[0] * t1, y1, A[1] * t1), P(Bq[0] * t1, y1, Bq[1] * t1), 0.4, steel);
      }
    }
    box(0, H, 0, 8.4, 1.0, 8.4, steel);                                                      // top platform + headframe
    for (const [lx, lz] of [[-3.6, 3.6], [3.6, 3.6], [-3.6, -3.6], [3.6, -3.6]]) bar(P(lx, H, lz), P(lx * 0.8, H + 9, lz * 0.8), 0.4, steel);
    box(0, H + 9, 0, 7.6, 0.8, 7.6, steel); box(0, H + 9.8, 0, 3, 3.4, 3, steelL);
    box(0, H + 8, -9, 3, 0.8, 14, steel);                                                    // crane beam towards the stock house
    // downcomers (big rusty pipes from the top down to the dust catcher) and bustle pipe ring
    for (const sx of [-1, 1]) { bar(P(sx * 4.4, H - 4, 0), P(sx * 9.5, 38, 0), 1.9, rust); bar(P(sx * 9.5, 38, 0), P(sx * 10.2, 12, 0), 1.9, rust); }
    for (const y of [16, 26]) cyl(0, y, 0, 7.4 - y * 0.06, 7.4 - y * 0.06, 0.9, 14, rustD);
    // skip incline: truss with two rails, running down to the stock house (-z)
    const a = P(-2.8, 1, -34), b = P(-2.8, H - 3, -6), a2 = P(2.8, 1, -34), b2 = P(2.8, H - 3, -6);
    bar(a, b, 0.7, steel); bar(a2, b2, 0.7, steel);
    for (let q = 0; q <= 14; q++) { const t = q / 14, lerpA = (u, v) => u + (v - u) * t; bar([lerpA(a[0], b[0]), lerpA(a[1], b[1]), lerpA(a[2], b[2])], [lerpA(a2[0], b2[0]), lerpA(a2[1], b2[1]), lerpA(a2[2], b2[2])], 0.3, steelL); }
    for (const lz of [-30, -22, -14, -8]) { const hh = 1 + (H - 4) * ((lz + 34) / 28); bar(P(-2.8, 0, lz), P(-2.8, hh, lz), 0.45, steel); bar(P(2.8, 0, lz), P(2.8, hh, lz), 0.45, steel); }
    box(0, 0, -38, 18, 6, 10, conc);                                                         // stock house
    // hot-blast stoves: a row of tall weathered cylinders with dome tops, rings, a rust band
    for (const sx of [-18, -6, 6, 18]) {
      cyl(sx, 0, 22, 5.6, 5.6, 40, 14, stove); const d = P(sx, 40, 22); B.sphere(d[0], d[1], d[2], 5.6 * k, 10, stove, { sy: 0.5 });
      cyl(sx, 0, 22, 5.8, 5.8, 1.4, 14, rustD); cyl(sx, 20, 22, 5.75, 5.75, 0.8, 14, stoveD); cyl(sx, 33, 22, 5.75, 5.75, 0.8, 14, stoveD);
      bar(P(sx, 36, 18), P(sx * 0.15, 33, 6), 1.5, rust);
      cyl(sx, 8, 22, 5.7, 5.7, 5, 14, col('#6a4636')); cyl(sx, 26, 22, 5.7, 5.7, 4, 14, col('#4d3a32'));
    }
    bar(P(-18, 41, 22), P(18, 41, 22), 1.2, rustD);
    for (const sx of [-18, -6, 6, 18]) bar(P(sx, 0, 16.6), P(sx, 30, 16.6), 0.35, steel);
    // gas cleaning: dust catcher + scrubber
    cyl(14, 0, -9, 4.4, 4.4, 28, 12, rust); const d2 = P(14, 28, -9); B.sphere(d2[0], d2[1], d2[2], 4.4 * k, 9, rust, { sy: 0.6 });
    // glowing tap-hole windows (always lit) and top lamp
    for (const lx of [-6, -2, 2, 6]) L.box(E, f, lx * k, 4 * k, 11.1 * k, 1.6 * k, 2.4 * k, 0.3, 0, glow);
    L.box(E, f, 0, (H + 11.5) * k, 0, 0.8 * k, 1.0 * k, 0.8 * k, 0, col('#ff4a2a'));
    if (opt && opt.N) {                                                                      // night lighting: floods on the tower, orange glow on the shaft, stove base lights
      const N = opt.N, lamp = col('#ffe6b0'), warm = col('#ff8a3a');
      for (const [lx, lz] of legs) for (let y = 6; y < H; y += 11) { const q = P(lx * (1 - (1 - taper) * y / H), y, lz * (1 - (1 - taper) * y / H)); N.box(q[0], q[1], q[2], 0.9 * k, 0.9 * k, 0.9 * k, 0, lamp); }
      for (const y of [12, 20, 28]) L.cyl(N, f, 0, y * k, 0, (7.3 - y * 0.06) * k, (7.3 - y * 0.06) * k, 1.1 * k, 14, warm);
      for (const sx of [-18, -6, 6, 18]) { L.box(N, f, sx * k, 2 * k, 15.8 * k, 1.4 * k, 1.4 * k, 0.5 * k, 0, lamp); L.box(N, f, sx * k, 36 * k, 15.8 * k, 1.2 * k, 1.2 * k, 0.5 * k, 0, lamp); }
      L.box(N, f, 0, (H + 11.5) * k, 0, 1.4 * k, 1.4 * k, 1.4 * k, 0, col('#ff4a2a'));
    }
    if (opt && opt.chimney) {                                                                // brick chimney: tall, tapering, banded
      const c = opt.chimney; L.cyl(B, f, c[0], 0, c[1], 3.8, 2.1, 90, 14, col('#b3664c')); L.cyl(B, f, c[0], 70, c[1], 2.6, 2.6, 3, 14, col('#e0d8c6')); L.cyl(B, f, c[0], 90, c[1], 2.4, 2.1, 1.2, 14, steel); L.cyl(B, f, c[0], 40, c[1], 3.0, 3.0, 1.4, 14, col('#8c4c38'));
    }
  }
export { furnace };
