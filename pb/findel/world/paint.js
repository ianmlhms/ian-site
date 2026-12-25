/* Flat paint: every surface and every line of the airfield and the roads in ONE mesh. Later triangles paint over earlier ones (no depth writes, so nothing
 * flickers), lines never get thinner than a pixel, edges stay sharp at every zoom. The surface kinds are painted in the fragment shader. */
import { patch, SLOT_GLSL } from './core.js';
import { POOL_GLSL } from './pools.js';

export const KIND = { paint: 0, runway: 1, asphalt: 2, concrete: 3, grass: 4, road: 5, dirt: 6, parking: 7, pavers: 8, gravel: 9 };

/* strokes of the painted letters, in a 4 x 6 box (y up) */
export const FONT = {
  0: '0060 6064 6404 0400', 1: '0262 5162', 2: '6064 6434 3430 3000 0004', 3: '6064 6404 0400 3034', 4: '6030 3034 6404', 5: '6460 6030 3034 3404 0400', 6: '6460 6000 0004 0434 3430', 7: '6064 6402', 8: '0060 6064 6404 0400 3034', 9: '3430 3060 6064 6404 0400',
  A: '0050 5062 6254 5404 2024', B: '0060 6063 6354 5443 4330 4334 3414 1403 0300', C: '6460 6000 0004', D: '0060 6062 6244 4424 2402 0200', E: '6460 6000 0004 3033', É: '6460 6000 0004 3033 7183', F: '6460 6000 3033', G: '6460 6000 0004 0434 3432', H: '0060 0464 3034', I: '0262', J: '6404 0400 0020', K: '0060 3064 3004', L: '6000 0004', M: '0060 6032 3264 6404', N: '0060 6004 0464', O: '0060 6064 6404 0400', P: '0060 6064 6434 3430', R: '0060 6064 6434 3430 3204', S: '6460 6030 3034 3404 0400', T: '6064 6202', U: '6000 0004 0464', V: '6002 0264', W: '6001 0132 3203 0364', X: '6004 6400', Y: '6032 6432 3202', Z: '6064 6400 0004',
};

export class Paint {
  constructor(THREE, slots, height = () => 0) { Object.assign(this, { THREE, slots, height, pos: [], col: [], info: [], side: [], index: [], slot: 0, lift: 0 }); }
  /** everything drawn inside fn belongs to that slot */
  within(slot, fn) { const was = this.slot; this.slot = this.slots.id(slot); fn(); this.slot = was; }
  vertex(x, z, colour, kind, sx = 0, sz = 0, extra = 0, y = null) {
    this.pos.push(x, y ?? this.height(x, z) + this.lift, z); this.col.push(colour >> 16, (colour >> 8) & 255, colour & 255); this.info.push(kind, this.slot, extra); this.side.push(sx, sz);
    return this.pos.length / 3 - 1;
  }
  /** rings: [[x, z, x, z ...], hole, ...]; uv(x, z) -> [u, v] local metres for kinds that need them */
  area(rings, colour, kind = 0, { scale = 1, uv = null, extra = 0 } = {}) {
    const { Vector2, ShapeUtils } = this.THREE;
    const loops = rings.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new Vector2(r[i] * scale, r[i + 1] * scale)); return o; });
    if (ShapeUtils.isClockWise(loops[0])) loops[0].reverse();
    const all = loops.flat(), base = all.map((p) => { const t = uv ? uv(p.x, p.y) : [0, 0]; return this.vertex(p.x, p.y, colour, kind, t[0], t[1], extra); });
    for (const [a, b, c] of ShapeUtils.triangulateShape(loops[0], loops.slice(1))) {
      const A = all[a], B = all[b], C = all[c], up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0;
      this.index.push(base[a], up ? base[b] : base[c], up ? base[c] : base[b]);
    }
  }
  rect(x0, z0, x1, z1, colour, kind = 0, o) { this.area([[x0, z0, x1, z0, x1, z1, x0, z1]], colour, kind, o); }
  /** a turned rectangle: centre, length along the heading, width */
  slab(x, z, h, long, wide, colour, kind = 0, o) { const c = Math.cos(h), s = Math.sin(h), p = (a, b) => [x + c * a - s * b, z + s * a + c * b], l = long / 2, w = wide / 2; this.area([[...p(-l, -w), ...p(l, -w), ...p(l, w), ...p(-l, w)]], colour, kind, o); }
  /** a line of real width (metres); pts = [[x, z], ...]; thin lines keep at least about a pixel on screen */
  line(pts, width, colour, { kind = 0, closed = false, dash = null, offset = 0, extra = 0, hold = true, ys = null } = {}) {
    if (dash) { for (const piece of dashes(closed ? [...pts, pts[0]] : pts, ...dash)) this.line(piece, width, colour, { kind, offset, extra, hold }); return; }
    const n = pts.length, end = closed ? n + 1 : n; let last = null;
    for (let k = 0; k < end; k++) {
      const i = k % n, a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[i], c = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1;
      ux /= lu; uz /= lu; vx /= lv; vz /= lv; if (lu === 1 && !ux && !uz) { ux = vx; uz = vz; } if (!vx && !vz) { vx = ux; vz = uz; }
      let nx = -(uz + vz), nz = ux + vx; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const miter = 1 / Math.max(0.5, nx * -uz + nz * ux), w = width / 2 * miter, y = ys ? ys[i] : null, cx = b[0] + nx * offset * miter, cz = b[1] + nz * offset * miter;
      const now = hold ? [this.vertex(cx, cz, colour, kind, -nx * w, -nz * w, extra, y), this.vertex(cx, cz, colour, kind, nx * w, nz * w, extra, y)]
        : [this.vertex(cx - nx * w, cz - nz * w, colour, kind, 0, 0, extra, y), this.vertex(cx + nx * w, cz + nz * w, colour, kind, 0, 0, extra, y)];
      if (last) this.index.push(last[0], last[1], now[0], last[1], now[1], now[0]);
      last = now;
    }
  }
  /** painted letters: h = the direction the text reads along, size = height in metres */
  text(str, x, z, h, size, colour, weight = 0.16, wide = 0.62) {
    const c = Math.cos(h), s = Math.sin(h), step = size * wide * 1.42, x0 = -(str.length - 1) * step / 2;
    [...str].forEach((ch, i) => {
      for (const stroke of (FONT[ch] || '').split(' ').filter(Boolean)) {
        const at = (q) => { const u = x0 + i * step + (+stroke[q + 1] / 4 - 0.5) * size * wide, v = -(+stroke[q] / 6 - 0.5) * size; return [x + c * u - s * v, z + s * u + c * v]; };
        const a = at(0), b = at(2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = size * weight * 0.5; const dx = (b[0] - a[0]) / l * e, dz = (b[1] - a[1]) / l * e;
        this.line([[a[0] - dx, a[1] - dz], [b[0] + dx, b[1] + dz]], size * weight, colour);
      }
    });
  }
  build(material) {
    const T = this.THREE, g = new T.BufferGeometry(), n = this.pos.length / 3, nor = new Int8Array(n * 4); for (let i = 0; i < n; i++) nor[i * 4 + 1] = 127;
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true));
    g.setAttribute('aCol', new T.BufferAttribute(new Uint8Array(this.col), 3, true)); g.setAttribute('aInfo', new T.BufferAttribute(new Uint8Array(this.info), 3)); g.setAttribute('aSide', new T.Float32BufferAttribute(this.side, 2));
    g.setIndex(this.index); const m = new T.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; m.triangles = this.index.length / 3;
    this.pos = this.col = this.info = this.side = this.index = null; return m;
  }
}

export function dashes(pts, on, off, start = 0) {
  const out = []; let piece = null, left = start || on, draw = !start;
  if (draw) piece = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    let [ax, az] = pts[i - 1]; const [bx, bz] = pts[i]; let l = Math.hypot(bx - ax, bz - az);
    while (l > left) { const f = left / l; ax += (bx - ax) * f; az += (bz - az) * f; l -= left; if (draw) { piece.push([ax, az]); out.push(piece); piece = null; } else piece = [[ax, az]]; draw = !draw; left = draw ? on : off; }
    left -= l; if (draw) piece.push([bx, bz]);
  }
  if (draw && piece && piece.length > 1) out.push(piece);
  return out;
}

const VERTEX_PARS = `attribute vec3 aCol; attribute vec3 aInfo; attribute vec2 aSide; uniform float uPixels; varying vec3 vCol; varying vec3 vW; varying vec2 vUv2; varying float vSee; flat varying float vKind; flat varying float vExtra; ${SLOT_GLSL}`;
const VERTEX = `
vCol = pow(aCol, vec3(2.2)); vKind = aInfo.x; vExtra = aInfo.z; vUv2 = aSide; vSee = slotOf(aInfo.y);
if (vKind != 7.0) {
  float hw = length(aSide);
  if (hw > 0.0) { float px = distance(cameraPosition, transformed) * uPixels, want = max(hw, px * 0.62); transformed.xz += aSide * (want / hw); vSee *= pow(hw / want, 0.8); }
}
vW = transformed;
if (vSee < 0.004) transformed = vec3(0.0, -9000.0, 0.0);`;
const FRAGMENT_PARS = 'uniform sampler2D uNoise; varying vec3 vCol; varying vec3 vW; varying vec2 vUv2; varying float vSee; flat varying float vKind; flat varying float vExtra; float gGloss;';
const COLOUR = /* glsl */`{
  vec2 p = vW.xz; vec3 c = vCol; float a = vSee, dist = distance(cameraPosition, vW), kind = floor(vKind + 0.5);
  vec4 big = texture2D(uNoise, p * 0.0037), mid = texture2D(uNoise, p * 0.021), fine = texture2D(uNoise, p * 0.13);
  float near = 1.0 - smoothstep(120.0, 620.0, dist); gGloss = 0.92;
  if (kind == 0.0) { a *= 1.0 - 0.42 * smoothstep(0.52, 0.8, fine.b * 0.6 + mid.g * 0.4) * near - 0.1 * mid.r; gGloss = 0.7; }
  else if (kind == 1.0) {
    vec4 streak = texture2D(uNoise, vec2(p.x * 0.0011, p.y * 0.055)), hair = texture2D(uNoise, vec2(p.x * 0.004, p.y * 0.33));
    c *= 0.90 + 0.16 * big.r + 0.16 * (streak.g - 0.5) + 0.10 * (fine.b - 0.5) * near;
    float seam = min(abs(fract(p.y / 7.5) - 0.5), 0.5) * 7.5; seam = abs(seam - 3.75); c *= 1.0 - 0.13 * (1.0 - smoothstep(0.05, 0.05 + fwidth(p.y) * 1.2 + 0.04, seam)) * near;
    float bay = floor(p.x / 96.0 + 0.3); c *= 0.97 + 0.06 * fract(sin(bay * 91.7) * 43758.5);
    float along = 1938.0 - abs(p.x), touch = smoothstep(130.0, 330.0, along) * (1.0 - smoothstep(560.0, 1050.0, along)), lane = exp(-pow(abs(abs(p.y) - 4.4) / 4.2, 2.0)) * 0.85 + exp(-p.y * p.y / 220.0) * 0.45;
    float rub = touch * lane * smoothstep(0.18, 0.62, hair.g * 0.55 + streak.b * 0.6); rub += 0.2 * exp(-pow((abs(p.y) - 4.6) / 3.0, 2.0)) * smoothstep(0.35, 0.7, streak.g);
    c = mix(c, vec3(0.016, 0.017, 0.019), clamp(rub, 0.0, 0.88)); gGloss = 0.86;
  } else if (kind == 2.0 || kind == 5.0) {
    c *= 0.86 + 0.2 * big.g + 0.14 * (mid.r - 0.3) + 0.14 * (fine.b - 0.5) * near;
    vec2 q = floor(p / vec2(31.0, 23.0) + big.rg * 1.2); float patchTone = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); c *= 1.0 + 0.10 * (patchTone - 0.5);
    c *= 1.0 - 0.3 * smoothstep(0.72, 0.9, mid.g) * smoothstep(0.4, 0.7, fine.r) * near; gGloss = 0.88;
  } else if (kind == 3.0) {
    vec2 g = p / 7.5, f = abs(fract(g) - 0.5), w = fwidth(g); vec2 id = floor(g); float t = fract(sin(dot(id, vec2(41.3, 289.1))) * 43758.5453);
    float joint = max(smoothstep(0.5 - 0.010 - w.x * 1.1, 0.5 - 0.004, f.x), smoothstep(0.5 - 0.010 - w.y * 1.1, 0.5 - 0.004, f.y)) * min(1.0, 0.03 / max(w.x + w.y, 0.03));
    c *= 0.92 + 0.13 * t + 0.10 * (mid.r - 0.5) + 0.09 * (fine.b - 0.5) * near; c *= 1.0 - 0.42 * joint;
    c *= 1.0 - 0.38 * smoothstep(0.66, 0.86, mid.b * 0.5 + big.b * 0.55) * smoothstep(0.35, 0.65, fine.g); gGloss = 0.8;
  } else if (kind == 4.0) {
    // Multi-angle incommensurate noise removes repeating tiles and stripes from the airfield grass
    vec2 r1 = mat2(0.80, 0.60, -0.60, 0.80) * p;
    vec2 r2 = mat2(0.92, -0.39, 0.39, 0.92) * p;
    vec4 gA = texture2D(uNoise, p * 0.0017 + vec2(0.13, 0.41));
    vec4 gB = texture2D(uNoise, r1 * 0.0053 + (gA.rg - 0.5) * 0.18);
    vec4 gC = texture2D(uNoise, r2 * 0.0173 + vec2(0.61, 0.27));
    float strip = 1.0 - smoothstep(42.0, 68.0, abs(p.y));
    float closeMow = (1.0 - smoothstep(80.0, 260.0, dist)) * strip;
    float mow = sin(p.y * 0.52 + (gA.b - 0.5) * 1.4) * 0.5 + 0.5;
    float wild = smoothstep(0.38, 0.66, gA.g * 0.55 + gB.r * 0.35 + gC.g * 0.10) * (1.0 - strip * 0.55);
    float damp = smoothstep(0.55, 0.82, gA.r * 0.6 + gB.b * 0.4);
    vec3 meadow = c * mix(vec3(0.96, 1.02, 0.92), vec3(0.84, 0.92, 0.80), damp);
    meadow *= 1.0 + (mow - 0.5) * 0.07 * closeMow;
    vec3 gold = vec3(0.34, 0.38, 0.15);
    c = mix(meadow, mix(meadow, gold, 0.48), wild);
    float micro = (gB.g - 0.5) * 0.18 + (gC.r - 0.5) * 0.16 + (fine.b - 0.5) * 0.24 * near;
    c *= 0.92 + 0.16 * gA.b + micro;
    c = mix(c, vec3(0.42, 0.48, 0.18), 0.24 * smoothstep(0.74, 0.90, gC.b) * wild * near);
    gGloss = 1.0;
  } else if (kind == 6.0) {
    c *= 0.72 + 0.5 * mid.g + 0.4 * (fine.b - 0.5) * near; float rut = smoothstep(0.75, 1.0, sin((p.x * 0.6 + p.y * 0.25 + 5.0 * mid.r) * 1.3)); c *= 1.0 - 0.22 * rut * near; gGloss = 1.0;
  } else if (kind == 7.0) {
    c *= 0.88 + 0.2 * mid.r + 0.12 * (fine.b - 0.5) * near;
    float row = mod(vUv2.y, 16.5), inBay = step(row, 5.0) + step(11.5, row), fu = abs(fract(vUv2.x / 2.5) - 0.5) * 2.5, wu = fwidth(vUv2.x);
    c = mix(c, vec3(0.72), inBay * smoothstep(1.25 - 0.06 - wu, 1.25 - 0.05, fu) * min(1.0, 0.14 / max(wu, 0.05)) * 0.8);
  } else if (kind == 8.0) {
    vec2 g = p / vec2(1.2, 0.6), w = fwidth(g); vec2 f = abs(fract(g) - 0.5); float t = fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 43758.5), see = clamp(1.2 - (w.x + w.y) * 1.6, 0.0, 1.0);
    c *= mix(1.0, (0.92 + 0.14 * t) * (1.0 - 0.25 * max(step(0.47, f.x), step(0.45, f.y))), see) * (0.9 + 0.2 * mid.r); gGloss = 0.8;
  } else c *= 0.75 + 0.35 * mid.r + 0.6 * (fine.a - 0.5) * near;
  diffuseColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

export function paintMaterial(THREE, slots, noise, pools) {
  const uniforms = { ...pools.uniforms, uSlots: slots.uniform, uNoise: { value: noise }, uPixels: { value: 0.0007 } };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6 }), uniforms,
    { vertexPars: VERTEX_PARS, vertex: VERTEX, fragmentPars: `${POOL_GLSL} ${FRAGMENT_PARS}`, colour: COLOUR, rough: 'roughnessFactor = gGloss;', emissive: 'totalEmissiveRadiance += diffuseColor.rgb * poolAt(vW.xz);' }, 'findel-paint');
  m.userData.uniforms = uniforms; return m;
}
