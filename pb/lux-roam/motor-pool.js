// Adapted from Lokféierer, luxtram-traffic.js. Pool one draw per body type.
const T=THREE,clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),lerp=(a,b,t)=>a+(b-a)*t;
export function mulberry(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ================================================================ vehicle models
   * One merged geometry holds every type; each vertex carries its type id, the instance picks its type (the other types collapse outside the clip volume).
   * Local frame: forward = -Z, right = +X, y = 0 on the road, z = 0 mid-wheelbase.
   * Vertex data: colour (fixed), aMark = (paint, glow): paint 1 = multiplied by the instance's body colour, glow 1 = lamp that lights up at night. */
  const TYPES = ['hatch', 'sedan', 'estate', 'suv', 'van', 'truck', 'taxi', 'avl', 'rgtr'];
  const TID = {}; TYPES.forEach((n, i) => { TID[n] = i; });
  const GLASS = [0.1, 0.14, 0.18];
  const GLASS_FRONT = [0.16, 0.21, 0.26];
  const DARK = [0.06, 0.06, 0.07];
  const UNDER = [0.05, 0.05, 0.055];
  const WHITE = [1, 1, 1];
  const LAMP_HEAD = [1, 0.96, 0.82];
  const LAMP_TAIL = [0.85, 0.05, 0.04];
  const CHROME = [0.62, 0.64, 0.66];

  class Mesher {
    constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.t = []; this.i = []; this.type = 0; }
    quadOut(a, b, c, d, col, paint, glow, hint) {
      // flat quad, normal from the points, flipped to face `hint` (a vector pointing out of the solid)
      const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
      const vx = d[0] - a[0]; const vy = d[1] - a[1]; const vz = d[2] - a[2];
      let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) return;
      nx /= l; ny /= l; nz /= l;
      let pts = [a, b, c, d];
      if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { nx = -nx; ny = -ny; nz = -nz; pts = [a, d, c, b]; }
      const base = this.p.length / 3;
      for (let k = 0; k < 4; k++) {
        this.p.push(pts[k][0], pts[k][1], pts[k][2]); this.n.push(nx, ny, nz);
        this.c.push(col[0], col[1], col[2]); this.m.push(paint, glow); this.t.push(this.type);
      }
      this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    tri(a, b, c, col, paint, glow, hint) {
      const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
      const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
      let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) return;
      nx /= l; ny /= l; nz /= l;
      let pts = [a, b, c];
      if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { nx = -nx; ny = -ny; nz = -nz; pts = [a, c, b]; }
      const base = this.p.length / 3;
      for (let k = 0; k < 3; k++) {
        this.p.push(pts[k][0], pts[k][1], pts[k][2]); this.n.push(nx, ny, nz);
        this.c.push(col[0], col[1], col[2]); this.m.push(paint, glow); this.t.push(this.type);
      }
      this.i.push(base, base + 1, base + 2);
    }
  }

  /* axis-aligned box */
  function box(m, cx, cy, cz, sx, sy, sz, col, paint, glow) {
    const x0 = cx - sx / 2; const x1 = cx + sx / 2; const y0 = cy - sy / 2; const y1 = cy + sy / 2; const z0 = cz - sz / 2; const z1 = cz + sz / 2;
    const P = (x, y, z) => [x, y, z];
    const g = glow || 0; const pa = paint || 0;
    m.quadOut(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), col, pa, g, [0, 0, -1]);
    m.quadOut(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), col, pa, g, [0, 0, 1]);
    m.quadOut(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), col, pa, g, [-1, 0, 0]);
    m.quadOut(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), col, pa, g, [1, 0, 0]);
    m.quadOut(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), col, pa, g, [0, 1, 0]);
    m.quadOut(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), col, pa, g, [0, -1, 0]);
  }

  /* lofted hull through cross sections (front to back, z ascending): { z, y0, y1, w0, w1 } = bottom / top height and half width at the bottom / top.
   * style(face, seg) -> [col, paint]: face = 'l' | 'r' | 't' | 'b' | 'f' | 'k' (front cap / back cap). */
  function hull(m, secs, style) {
    let cx = 0; let cy = 0; let cz = 0;
    secs.forEach((s) => { cx += 0; cy += (s.y0 + s.y1) / 2; cz += s.z; });
    cy /= secs.length; cz /= secs.length;
    const C = [cx, cy, cz];
    const out = (p) => [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
    const bl = (s) => [-s.w0, s.y0, s.z]; const br = (s) => [s.w0, s.y0, s.z];
    const tl = (s) => [-s.w1, s.y1, s.z]; const tr = (s) => [s.w1, s.y1, s.z];
    const draw = (face, seg, a, b, c, d) => {
      const st = style(face, seg); if (!st) return;
      const mid = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
      m.quadOut(a, b, c, d, st[0], st[1] || 0, st[2] || 0, out(mid));
    };
    for (let i = 0; i + 1 < secs.length; i++) {
      const a = secs[i]; const b = secs[i + 1];
      draw('l', i, bl(a), bl(b), tl(b), tl(a));
      draw('r', i, br(a), br(b), tr(b), tr(a));
      draw('t', i, tl(a), tr(a), tr(b), tl(b));
      draw('b', i, bl(a), br(a), br(b), bl(b));
    }
    const f = secs[0]; const k = secs[secs.length - 1];
    draw('f', 0, bl(f), br(f), tr(f), tl(f));
    draw('k', secs.length - 2, bl(k), br(k), tr(k), tl(k));
  }

  /* wheel (axis along X): tyre ring, a lighter hub disc on the outer side */
  function wheel(m, cx, cy, cz, r, w, sideSign) {
    const N = 10;
    const TYRE = [0.045, 0.045, 0.05]; const HUB = [0.55, 0.57, 0.6];
    const x0 = cx - w / 2; const x1 = cx + w / 2;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2; const a1 = ((i + 1) / N) * Math.PI * 2;
      const y0 = cy + Math.sin(a0) * r; const z0 = cz + Math.cos(a0) * r;
      const y1 = cy + Math.sin(a1) * r; const z1 = cz + Math.cos(a1) * r;
      m.quadOut([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], TYRE, 0, 0, [0, (y0 + y1) / 2 - cy, (z0 + z1) / 2 - cz]);
      const xo = sideSign > 0 ? x1 : x0; const xh = xo + sideSign * 0.006; const hr = r * 0.62;
      const hy0 = cy + Math.sin(a0) * hr; const hz0 = cz + Math.cos(a0) * hr; const hy1 = cy + Math.sin(a1) * hr; const hz1 = cz + Math.cos(a1) * hr;
      m.tri([xh, cy, cz], [xh, hy0, hz0], [xh, hy1, hz1], HUB, 0, 0, [sideSign, 0, 0]);
      const xi = sideSign > 0 ? x0 : x1;
      m.tri([xi, cy, cz], [xi, y0, z0], [xi, y1, z1], TYRE, 0, 0, [-sideSign, 0, 0]);
      m.tri([xo, cy, cz], [xo, y0, z0], [xo, y1, z1], TYRE, 0, 0, [sideSign, 0, 0]);   // outer sidewall under the hub
    }
  }
  /* dark wheel-arch disc on the body side behind each wheel (the tyre pokes 2 cm out of it) */
  function arch(m, x, cy, cz, r, sd) {
    const N = 10; const ARCH = [0.03, 0.03, 0.035];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2; const a1 = ((i + 1) / N) * Math.PI * 2;
      m.tri([x, cy, cz], [x, cy + Math.sin(a0) * r, cz + Math.cos(a0) * r], [x, cy + Math.sin(a1) * r, cz + Math.cos(a1) * r], ARCH, 0, 0, [sd, 0, 0]);
    }
  }
  function wheels(m, spec) {
    const hz = spec.wb / 2; const hx = spec.tw / 2; const w = spec.ww || 0.22;
    [[-hz, -1], [-hz, 1], [hz, -1], [hz, 1]].forEach((q) => {
      wheel(m, q[1] * hx, spec.wr, q[0], spec.wr, w, q[1]);
      arch(m, q[1] * (spec.W / 2 + 0.004), spec.wr + 0.05, q[0], spec.wr * 1.06, q[1]);
    });
    if (spec.dual) [-1, 1].forEach((sd) => wheel(m, sd * (hx - w * 1.0), spec.wr, hz, spec.wr, w, sd));
  }
  function lamps(m, zf, zr, hw, yh, yt, sz) {
    // head lamps + grille at the front (z = zf, forward = -Z), tail lamps at the rear
    [-1, 1].forEach((sd) => {
      box(m, sd * hw * 0.74, yh, zf - 0.012, hw * 0.46, sz, 0.05, LAMP_HEAD, 0, 1);
      box(m, sd * hw * 0.78, yt, zr + 0.012, hw * 0.4, sz * 0.8, 0.05, LAMP_TAIL, 0, 1);
    });
  }

  /* passenger car family: hatch, sedan, estate, suv (+ taxi = sedan with a roof sign).  p = proportions */
  function passenger(m, p) {
    const L = p.L; const W = p.W; const hw = W / 2; const zf = -L / 2; const zr = L / 2;
    const belt = p.belt; const roof = p.roof;
    const hood = belt - 0.1;
    const body = [
      { z: zf, y0: p.sill + 0.08, y1: belt - 0.28, w0: hw * 0.9, w1: hw * 0.88 },
      { z: zf + 0.16, y0: p.sill, y1: hood - 0.08, w0: hw * 0.97, w1: hw * 0.94 },
      { z: zf + p.hoodLen, y0: p.sill, y1: hood, w0: hw, w1: hw * 0.95 },
      { z: zr - p.tail, y0: p.sill, y1: p.deck, w0: hw, w1: hw * 0.95 },
      { z: zr - 0.1, y0: p.sill + 0.04, y1: p.deck - 0.04, w0: hw * 0.97, w1: hw * 0.92 },
      { z: zr, y0: p.sill + 0.1, y1: p.deck - 0.2, w0: hw * 0.9, w1: hw * 0.86 },
    ];
    hull(m, body, (face) => (face === 'b' ? [UNDER, 0] : face === 'f' ? [DARK, 0] : [WHITE, 1]));
    // greenhouse
    const g0 = zf + p.hoodLen; const g1 = g0 + p.wsLen; const g2 = zr - p.tail - p.rwLen + (p.cabinShift || 0) - 0.0; const g3 = zr - p.tail;
    const gz = [g0, g1, Math.max(g1 + 0.4, g2 - 0.0), Math.max(g1 + 0.8, g3 + (p.rearBase || 0))];
    const gy = belt - 0.04;
    const gh = [
      { z: gz[0], y0: gy, y1: belt + 0.02, w0: hw * 0.93, w1: hw * 0.86 },
      { z: gz[1], y0: gy, y1: roof, w0: hw * 0.92, w1: hw * 0.8 },
      { z: gz[2], y0: gy, y1: roof, w0: hw * 0.92, w1: hw * 0.8 },
      { z: gz[3], y0: gy, y1: p.deck + 0.02, w0: hw * 0.93, w1: hw * 0.86 },
    ];
    hull(m, gh, (face, seg) => {
      if (face === 'b' || face === 'f' || face === 'k') return null;
      if (face === 't') return seg === 1 ? [WHITE, 1] : [GLASS_FRONT, 0];
      return [GLASS, 0];
    });
    // pillars (body colour) between the side windows
    [-1, 1].forEach((sd) => {
      const px = (w) => sd * (w + 0.004);
      box(m, px(hw * 0.92 - 0.02), (belt + roof) / 2 - 0.02, (gz[1] + gz[2]) / 2, 0.05, roof - belt, 0.09, WHITE, 1, 0);
      box(m, px(hw * 0.915 - 0.02), (belt + roof) / 2 - 0.04, gz[2] + 0.05, 0.05, roof - belt - 0.05, 0.14, WHITE, 1, 0);
      // door lines + mirror
      box(m, sd * (hw + 0.005), (p.sill + belt) / 2, (gz[0] + gz[2]) / 2, 0.012, belt - p.sill - 0.18, 0.012, DARK, 0, 0);
      box(m, sd * (hw + 0.07), belt + 0.02, g0 + 0.08, 0.14, 0.1, 0.1, WHITE, 1, 0);
    });
    // bumpers, grille, plates, lamps
    box(m, 0, p.sill + 0.12, zf - 0.015, W * 0.9, 0.17, 0.05, DARK, 0, 0);
    box(m, 0, p.sill + 0.12, zr + 0.015, W * 0.9, 0.17, 0.05, DARK, 0, 0);
    box(m, 0, p.sill + 0.3, zf - 0.012, W * 0.32, 0.12, 0.05, CHROME, 0, 0);
    box(m, 0, p.sill + 0.12, zf - 0.045, 0.5, 0.11, 0.02, [0.92, 0.92, 0.9], 0, 0);
    box(m, 0, p.sill + 0.26, zr + 0.045, 0.5, 0.11, 0.02, [0.92, 0.92, 0.9], 0, 0);
    lamps(m, zf, zr, hw, hood - 0.12, p.deck - 0.16, 0.11);
    if (p.sign) box(m, 0, roof + 0.07, (gz[1] + gz[2]) / 2, 0.55, 0.14, 0.18, [1, 0.88, 0.45], 0, 1);
    wheels(m, p);
  }

  function van(m, p) {
    const L = p.L; const W = p.W; const hw = W / 2; const zf = -L / 2; const zr = L / 2;
    const body = [
      { z: zf, y0: 0.42, y1: 0.95, w0: hw * 0.9, w1: hw * 0.88 },
      { z: zf + 0.25, y0: 0.32, y1: 1.08, w0: hw * 0.97, w1: hw * 0.95 },
      { z: zf + 1.15, y0: 0.32, y1: 1.22, w0: hw, w1: hw * 0.97 },
      { z: zf + 1.75, y0: 0.32, y1: 2.0, w0: hw, w1: hw * 0.96 },
      { z: zf + 2.35, y0: 0.32, y1: p.H, w0: hw, w1: hw * 0.94 },
      { z: zr - 0.05, y0: 0.32, y1: p.H - 0.04, w0: hw, w1: hw * 0.94 },
      { z: zr, y0: 0.36, y1: p.H - 0.1, w0: hw * 0.97, w1: hw * 0.92 },
    ];
    hull(m, body, (face, seg) => {
      if (face === 'b') return [UNDER, 0];
      if (face === 'f') return [DARK, 0];
      if (face === 't' && seg === 2) return [GLASS_FRONT, 0];     // windscreen
      return [WHITE, 1];
    });
    [-1, 1].forEach((sd) => {
      box(m, sd * (hw + 0.006), 1.55, zf + 1.35, 0.012, 0.5, 1.15, GLASS, 0, 0);          // cab window
      box(m, sd * (hw + 0.006), 1.0, zf + 1.4, 0.012, 0.9, 0.012, DARK, 0, 0);            // door line
      box(m, sd * (hw + 0.1), 1.45, zf + 1.1, 0.16, 0.26, 0.1, DARK, 0, 0);              // mirror
    });
    box(m, 0, 0.5, zf - 0.02, W * 0.92, 0.2, 0.06, DARK, 0, 0);
    box(m, 0, 0.5, zr + 0.02, W * 0.92, 0.2, 0.06, DARK, 0, 0);
    box(m, 0, 0.62, zf - 0.04, 0.5, 0.11, 0.02, [0.92, 0.92, 0.9], 0, 0);
    box(m, 0, 0.62, zr + 0.04, 0.5, 0.11, 0.02, [0.92, 0.92, 0.9], 0, 0);
    lamps(m, zf, zr, hw, 0.82, 0.78, 0.12);
    wheels(m, p);
  }

  function lorry(m, p) {
    const L = p.L; const W = p.W; const hw = W / 2; const zf = -L / 2; const zr = L / 2;
    // chassis, cab, box body
    box(m, 0, 0.62, 0, W * 0.8, 0.22, L * 0.96, UNDER, 0, 0);
    const cab = [
      { z: zf, y0: 0.45, y1: 1.5, w0: hw * 0.95, w1: hw * 0.93 },
      { z: zf + 0.4, y0: 0.45, y1: 1.62, w0: hw, w1: hw * 0.97 },
      { z: zf + 0.95, y0: 0.45, y1: 2.5, w0: hw, w1: hw * 0.95 },
      { z: zf + 2.0, y0: 0.45, y1: 2.55, w0: hw, w1: hw * 0.95 },
    ];
    hull(m, cab, (face, seg) => (face === 'b' ? [UNDER, 0] : face === 'f' ? [DARK, 0] : face === 't' && seg === 1 ? [GLASS_FRONT, 0] : [WHITE, 1]));
    const bx = [
      { z: zf + 2.1, y0: 0.82, y1: 3.05, w0: hw * 0.97, w1: hw * 0.97 },
      { z: zr, y0: 0.82, y1: 3.05, w0: hw * 0.97, w1: hw * 0.97 },
    ];
    hull(m, bx, (face) => (face === 'b' ? [UNDER, 0] : [[0.9, 0.9, 0.9], 0]));
    [-1, 1].forEach((sd) => {
      box(m, sd * (hw + 0.006), 1.95, zf + 0.95, 0.012, 0.55, 0.9, GLASS, 0, 0);
      box(m, sd * (hw * 0.97 + 0.005), 1.6, (zf + 2.1 + zr) / 2, 0.01, 0.9, (zr - zf - 2.1) * 0.6, [0.18, 0.4, 0.62], 0, 0);   // side panel stripe
      box(m, sd * (hw + 0.12), 2.2, zf + 0.55, 0.18, 0.4, 0.1, DARK, 0, 0);
    });
    box(m, 0, 0.6, zf - 0.04, W * 0.95, 0.24, 0.1, DARK, 0, 0);
    box(m, 0, 0.62, zr + 0.03, W * 0.9, 0.2, 0.06, DARK, 0, 0);
    lamps(m, zf, zr, hw, 0.95, 0.85, 0.14);
    wheels(m, p);
  }

  /* city bus (Mercedes Citaro class), 12 m.  avl = baked multi-colour stripes ("multiplicity" livery), rgtr = white with a body-coloured lower band and front */
  const AVL_STRIPES = [[1, 0.46, 0.04], [1, 0.06, 0.46], [0.95, 0.04, 0.1], [0.06, 0.42, 1], [0.12, 0.85, 0.16], [1, 0.8, 0.02], [1, 1, 1]];   // saturated: lit by the hemisphere light they read ~30 % duller than the livery
  function bus(m, p, avl) {
    const L = p.L; const W = p.W; const hw = W / 2; const zf = -L / 2; const zr = L / 2;
    const stripe = (seg) => AVL_STRIPES[seg % AVL_STRIPES.length];
    const N = 12; const secs = [];
    for (let i = 0; i <= N; i++) secs.push({ z: zf + (L * i) / N, y0: 0.32, y1: 1.18, w0: hw * (i === 0 || i === N ? 0.96 : 1), w1: hw * (i === 0 || i === N ? 0.95 : 1) });
    hull(m, secs, (face, seg) => {
      if (face === 'b') return [UNDER, 0];
      if (face === 'f') return avl ? [[0.97, 0.6, 0.12], 0] : [WHITE, 1];
      if (face === 'k') return avl ? [[0.9, 0.9, 0.9], 0] : [WHITE, 1];
      if (face === 't') return [[0.85, 0.85, 0.85], 0];
      return avl ? ((seg + (face === 'r' ? 1 : 0)) % 2 === 1 ? [stripe(seg + (face === 'r' ? 3 : 0)), 0] : [[1, 1, 1], 0]) : [WHITE, 1];
    });
    const winY0 = 1.18; const winY1 = 2.42;
    const win = [
      { z: zf + 0.02, y0: winY0, y1: winY1, w0: hw * 0.985, w1: hw * 0.96 },
      { z: zf + 0.5, y0: winY0, y1: winY1, w0: hw * 1.0, w1: hw * 0.97 },
      { z: zr - 0.3, y0: winY0, y1: winY1, w0: hw * 1.0, w1: hw * 0.97 },
      { z: zr - 0.02, y0: winY0, y1: winY1, w0: hw * 0.985, w1: hw * 0.96 },
    ];
    const BUS_GLASS = [0.08, 0.12, 0.19];
    hull(m, win, (face) => (face === 'b' || face === 't' ? null : face === 'f' ? [[0.24, 0.31, 0.38], 0] : [BUS_GLASS, 0]));
    const roofSecs = [
      { z: zf + 0.02, y0: winY1, y1: 2.88, w0: hw * 0.96, w1: hw * 0.86 },
      { z: zf + 0.7, y0: winY1, y1: 3.0, w0: hw * 0.97, w1: hw * 0.88 },
      { z: zr - 0.3, y0: winY1, y1: 3.0, w0: hw * 0.97, w1: hw * 0.88 },
      { z: zr - 0.02, y0: winY1, y1: 2.9, w0: hw * 0.96, w1: hw * 0.86 },
    ];
    const ROOFW = [0.93, 0.93, 0.93];
    hull(m, roofSecs, (face) => (face === 'b' ? null : face === 't' ? [[0.8, 0.82, 0.84], 0] : face === 'f' ? (avl ? [[0.97, 0.6, 0.12], 0] : [ROOFW, 0]) : [ROOFW, 0]));
    // window pillars + doors on the right side
    [-1, 1].forEach((sd) => {
      if (avl) {
        // full-height colour bands: the lower stripe continues over the window zone (same cells as the lower hull segments)
        for (let k = 1; k < N; k += 2) {
          const kk = sd > 0 ? k + 1 : k;
          if (kk >= N) continue;
          box(m, sd * (hw * 1.0 + 0.006), (winY0 + winY1) / 2, zf + (L * (kk + 0.5)) / N, 0.02, winY1 - winY0 - 0.05, L / N * 0.8, stripe(kk + (sd > 0 ? 3 : 0)), 0, 0);
        }
      } else {
        for (let i = 1; i < 8; i++) box(m, sd * (hw * 1.0 + 0.004), (winY0 + winY1) / 2, zf + 1.6 + i * 1.28, 0.03, winY1 - winY0, 0.09, [0.93, 0.93, 0.93], 0, 0);
      }
    });
    [[zf + 1.35, 1.1], [zf + 5.05, 1.2], [zf + 8.7, 1.2]].forEach((d) => box(m, hw + 0.012, 1.3, d[0] + 0.55, 0.02, 1.85, d[1], [0.07, 0.09, 0.11], 0, 0));
    [-1, 1].forEach((sd) => box(m, sd * (hw + 0.2), 2.05, zf + 0.45, 0.14, 0.4, 0.1, DARK, 0, 0));   // mirrors
    // destination sign, bumpers, lamps, plates
    box(m, 0, 2.62, zf - 0.005, W * 0.62, 0.22, 0.05, [1, 0.62, 0.12], 0, 1);
    box(m, 0, 0.42, zf - 0.03, W * 0.96, 0.2, 0.08, DARK, 0, 0);
    box(m, 0, 0.42, zr + 0.03, W * 0.96, 0.2, 0.08, DARK, 0, 0);
    box(m, 0, 0.66, zf - 0.07, 0.5, 0.11, 0.02, [0.92, 0.92, 0.9], 0, 0);
    [-1, 1].forEach((sd) => {
      box(m, sd * hw * 0.82, 0.78, zf - 0.02, 0.32, 0.2, 0.05, LAMP_HEAD, 0, 1);
      box(m, sd * hw * 0.86, 0.9, zr + 0.015, 0.22, 0.34, 0.05, LAMP_TAIL, 0, 1);
    });
    wheels(m, p);
  }

  /* per-type physical size: L, W, wb (wheelbase), tw (track between wheel centres), wr (wheel radius), vmax range (m/s) */
export const SPEC = {
    hatch: { L: 4.25, W: 1.8, wb: 2.6, wr: 0.31, sill: 0.2, belt: 0.93, roof: 1.47, deck: 0.97, hoodLen: 1.05, wsLen: 0.95, rwLen: 0.5, tail: 0.22, rearBase: 0.0, dual: false },
    sedan: { L: 4.7, W: 1.82, wb: 2.75, wr: 0.32, sill: 0.2, belt: 0.95, roof: 1.45, deck: 0.98, hoodLen: 1.25, wsLen: 1.0, rwLen: 0.85, tail: 1.0, rearBase: 0.15, dual: false },
    estate: { L: 4.72, W: 1.83, wb: 2.8, wr: 0.32, sill: 0.2, belt: 0.95, roof: 1.5, deck: 1.0, hoodLen: 1.2, wsLen: 1.0, rwLen: 0.28, tail: 0.1, rearBase: 0.0, dual: false },
    suv: { L: 4.55, W: 1.92, wb: 2.75, wr: 0.38, sill: 0.3, belt: 1.15, roof: 1.72, deck: 1.18, hoodLen: 1.15, wsLen: 0.9, rwLen: 0.3, tail: 0.12, rearBase: 0.0, dual: false },
    taxi: { L: 4.7, W: 1.82, wb: 2.75, wr: 0.32, sill: 0.2, belt: 0.95, roof: 1.45, deck: 0.98, hoodLen: 1.25, wsLen: 1.0, rwLen: 0.85, tail: 1.0, rearBase: 0.15, dual: false, sign: true },
    van: { L: 5.4, W: 2.0, wb: 3.4, wr: 0.36, H: 2.4, ww: 0.24, dual: true },
    truck: { L: 7.0, W: 2.4, wb: 4.1, wr: 0.46, ww: 0.3, dual: true },
    avl: { L: 12.0, W: 2.55, wb: 5.9, wr: 0.5, ww: 0.3, dual: true },
    rgtr: { L: 12.0, W: 2.55, wb: 5.9, wr: 0.5, ww: 0.3, dual: true },
  };
  SPEC.van.dual = false;   // single rear wheels: keeps the geometry small (twin tyres only matter on the lorry / bus)
  Object.keys(SPEC).forEach((k) => { const q = SPEC[k]; q.ww = q.ww || 0.22; q.tw = q.W + 0.04 - q.ww; });   // wheel centres: the tyre pokes 2 cm out of the body side

  function buildVehicleGeometry(name) {
    const m = new Mesher();
    m.type = TID[name];
    const p = SPEC[name];
    if (name === 'van') van(m, p);
    else if (name === 'truck') lorry(m, p);
    else if (name === 'avl') bus(m, p, true);
    else if (name === 'rgtr') bus(m, p, false);
    else passenger(m, p);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(m.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(m.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(m.c, 3));
    g.setAttribute('aMark', new T.Float32BufferAttribute(m.m, 2));
    g.setIndex(new T.Uint16BufferAttribute(m.i, 1));
    g.computeBoundingSphere();
    return g;
  }

  /* colour pools (body paint, multiplied by lighting) */
  const PAINT = [
    { w: 22, c: [0.9, 0.9, 0.9] }, { w: 22, c: [0.06, 0.06, 0.07] }, { w: 17, c: [0.62, 0.64, 0.66] }, { w: 17, c: [0.33, 0.35, 0.38] },
    { w: 6, c: [0.12, 0.22, 0.46] }, { w: 5, c: [0.55, 0.08, 0.08] }, { w: 3, c: [0.42, 0.36, 0.28] }, { w: 2, c: [0.1, 0.3, 0.18] },
    { w: 3, c: [0.45, 0.58, 0.7] }, { w: 2, c: [0.85, 0.6, 0.12] }, { w: 1, c: [0.5, 0.52, 0.45] },
  ];
  const PAINT_VAN = [{ w: 60, c: [0.92, 0.92, 0.92] }, { w: 14, c: [0.65, 0.67, 0.7] }, { w: 10, c: [0.3, 0.32, 0.35] }, { w: 8, c: [0.15, 0.25, 0.5] }, { w: 5, c: [0.6, 0.1, 0.1] }, { w: 3, c: [0.95, 0.75, 0.1] }];
  const PAINT_TAXI = [{ w: 55, c: [0.92, 0.92, 0.9] }, { w: 25, c: [0.07, 0.07, 0.08] }, { w: 20, c: [0.95, 0.45, 0.1] }];
  const PAINT_RGTR = [{ w: 5, c: [0.72, 0.1, 0.1] }, { w: 3, c: [0.1, 0.12, 0.14] }, { w: 2, c: [0.1, 0.5, 0.25] }];
  const PAINT_WHITE = [{ w: 1, c: [0.93, 0.93, 0.93] }];
  const pick = (rng, pool) => {
    let tot = 0; pool.forEach((e) => { tot += e.w; });
    let r = rng() * tot;
    for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) return pool[i].c; }
    return pool[0].c;
  };
  /* type weights by road class */
  const MIX_MAJOR = { hatch: 20, sedan: 14, estate: 12, suv: 18, van: 10, truck: 4, taxi: 5, avl: 9, rgtr: 8 };
  const MIX_MID = { hatch: 22, sedan: 14, estate: 12, suv: 18, van: 9, truck: 3, taxi: 4, avl: 3, rgtr: 3 };
  const MIX_MINOR = { hatch: 30, sedan: 16, estate: 14, suv: 20, van: 7, truck: 1, taxi: 2, avl: 0, rgtr: 0 };
export const pickType = (rng, cls) => {
    const mix = cls <= 2 ? MIX_MAJOR : cls === 3 ? MIX_MID : MIX_MINOR;
    let tot = 0; TYPES.forEach((n) => { tot += mix[n]; });
    let r = rng() * tot;
    for (let i = 0; i < TYPES.length; i++) { r -= mix[TYPES[i]]; if (r <= 0) return TYPES[i]; }
    return 'hatch';
  };
  const paintPool = (type) => (type === 'van' || type === 'truck' ? PAINT_VAN : type === 'taxi' ? PAINT_TAXI : type === 'rgtr' ? PAINT_RGTR : type === 'avl' ? PAINT_WHITE : PAINT);

  function makeMaterial(uniforms, white) {
    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uNight: uniforms.uNight, uSnow: uniforms.uSnow, uWhite: { value: white } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aMark;\nattribute vec3 iBody;\nattribute vec4 iSus;\nattribute vec2 iDim;\nvarying float vGlow;\nvarying vec3 vUp;')
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = color.rgb * mix(vec3(1.0), iBody, aMark.x);\nvGlow = aMark.y;\nvUp = vec3(normalize(normal).y, position.xz);')
        /* suspension: the body is warped by the vertical offsets of its four wheels (front left / right, rear left / right) so every wheel rests on the road even where the surface is not one plane (a rigid body cannot) */
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float su = clamp(position.x / iDim.x * 0.5 + 0.5, 0.0, 1.0); float sv = clamp(position.z / iDim.y * 0.5 + 0.5, 0.0, 1.0); transformed.y += mix(mix(iSus.x, iSus.y, su), mix(iSus.z, iSus.w, su), sv); }')
        ;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying vec3 vUp;\nuniform float uNight, uSnow, uWhite;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n{ float lie = smoothstep(0.45, 0.8, vUp.x + 0.12 * sin(vUp.y * 5.0) * sin(vUp.z * 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.80, 0.90), lie * uSnow * uWhite); }')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow * max(uNight, 0.18) * 1.5;');
    };
    mat.customProgramCacheKey = () => 'luxtraffic-v3';
    return mat;
  }

// Give each body type its own small instance buffer. A bus never pays
// the vertex cost of rendering all the other models.
/** `white`: how much of the snow stays on the roofs, all of it on parked cars. */
export function trafficModels(scene,capacity,uniforms,white){
 const types=new Map(),material=makeMaterial(uniforms,white);
 const dummy=new T.Object3D();
 const shadow=new T.InstancedMesh(new T.CircleGeometry(1,14),new T.MeshBasicMaterial({color:0x151d27,opacity:.38,transparent:true,depthWrite:false}),capacity);
 shadow.frustumCulled=false;shadow.count=0;scene.add(shadow);
 function batch(type){
  if(types.has(type))return types.get(type);
  const g=buildVehicleGeometry(type);
  for(const [name,n] of [['iBody',3],['iDim',2],['iSus',4]])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(n*capacity),n));
  const mesh=new T.InstancedMesh(g,material,capacity);
  mesh.count=0;
  mesh.frustumCulled=false;
  scene.add(mesh);types.set(type,mesh);return mesh;
 }
 function paint(type,rng){return pick(rng,paintPool(type))}
 function draw(cars){
  for(const mesh of types.values())mesh.count=0;
  shadow.count=0;
  for(const c of cars){
    if(!c.e)continue;
    const mesh=batch(c.type),i=mesh.count++,spec=SPEC[c.type];
    const {iDim,iSus,iBody}=mesh.geometry.attributes;
    iDim.setXY(i,spec.tw,spec.wb);
    iSus.setXYZW(i,0,0,0,0);
    iBody.setXYZ(i,...c.paint);
    dummy.rotation.set(c.pitch,-c.h-Math.PI/2,0,'YXZ');
    dummy.position.set(c.x,c.y+.085,c.z);
    dummy.scale.set(1,1,1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
    dummy.position.y+=.037;
    dummy.rotation.x-=Math.PI/2;
    dummy.scale.set(c.width*.67,c.length*.61,1);
    dummy.updateMatrix();shadow.setMatrixAt(shadow.count++,dummy.matrix);
  }
  shadow.instanceMatrix.needsUpdate=true;
  for(const mesh of types.values()){
    mesh.visible=mesh.count>0;
    if(!mesh.visible)continue;
    mesh.instanceMatrix.needsUpdate=true;
    const {iDim,iSus,iBody}=mesh.geometry.attributes;
    iDim.needsUpdate=iSus.needsUpdate=iBody.needsUpdate=true;
  }
 }
 return {draw,paint,types,capacity}
}
