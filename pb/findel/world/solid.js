/* Everything that stands up: a builder for simple shapes with painted faces, and the one material that paints them (windows, glass halls, ribbed metal,
 * roofs, doors, signs). All windows live in the shader, so a whole town is one draw call. Slots (core.js) let parts grow out of the ground. */
import { patch, SLOT_GLSL } from './core.js';
import { FONT } from './paint.js';
import { POOL_GLSL } from './pools.js';

export const PAT = { plain: 0, house: 1, office: 2, glass: 3, ribs: 4, gravel: 5, tiles: 6, door: 7, sign: 8, soffit: 9, wood: 10, hall: 11, panels: 12, stripes: 13, stone: 14, louvre: 15, bays: 16, flats: 17, lamp: 18, fins: 19, garden: 20, workshop: 21 };

export class Solid {
  constructor(THREE, slots) { Object.assign(this, { THREE, slots, pos: [], nor: [], col: [], face: [], info: [], index: [], slot: 0, seed: 0 }); }
  within(slot, fn) { const was = this.slot; this.slot = this.slots.id(slot); fn(); this.slot = was; }
  vertex(p, n, colour, pat, u, v) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); this.col.push(colour >> 16, (colour >> 8) & 255, colour & 255); this.face.push(u, v); this.info.push(pat, this.slot, this.seed & 255); return this.pos.length / 3 - 1; }
  /** corners against the clock seen from outside; u runs a->b, v runs a->d, both in metres (v0 = height where the pattern starts) */
  quad(a, b, c, d, colour, pat = 0, { u0 = 0, v0 = 0, n = null, uv = null } = {}) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let N = n; if (!N) { const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; N = [x / l, y / l, z / l]; }
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), t = uv || [[u0, v0], [u0 + w, v0], [u0 + w, v0 + h], [u0, v0 + h]], o = [a, b, c, d].map((p, i) => this.vertex(p, Array.isArray(N[0]) ? N[i] : N, colour, pat, t[i][0], t[i][1]));
    this.index.push(o[0], o[1], o[2], o[0], o[2], o[3]);
  }
  tri(a, b, c, colour, pat = 0) { this.quad(a, b, c, c, colour, pat); this.index.length -= 3; }
  /** walls (and roof) over a ground plan [[x, z], ...] in either direction */
  prism(ring, y0, y1, wall, pat = 0, { roof = 0x8d8b86, roofPat = PAT.gravel, base = y0, parapet = 0, bottom = false } = {}) {
    const pts = this.ccw(ring), top = y1 + parapet; let u = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); this.quad([p[0], base, p[1]], [q[0], base, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], wall, pat, { u0: u, v0: base - y0 }); u += l; });
    if (roof !== null) this.flat(pts, y1, roof, roofPat, 1); if (bottom) this.flat(pts, y0, wall, 0, -1);
  }
  /** order the plan so walls face outwards */
  ccw(ring) { let a = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a > 0 ? [...ring].reverse() : ring; }
  flat(pts, y, colour, pat = 0, up = 1) {
    const v = pts.map((p) => new this.THREE.Vector2(p[0], p[1])), n = [0, up, 0], id = pts.map((p) => this.vertex([p[0], y, p[1]], n, colour, pat, p[0], p[1]));
    for (const [a, b, c] of this.THREE.ShapeUtils.triangulateShape(v, [])) { const u = (v[b].x - v[a].x) * (v[c].y - v[a].y) - (v[b].y - v[a].y) * (v[c].x - v[a].x) < 0; this.index.push(id[a], id[u === up > 0 ? b : c], id[u === up > 0 ? c : b]); }
  }
  box(x, z, w, d, y0, y1, colour, pat = 0, { h = 0, ...o } = {}) { const c = Math.cos(h) / 2, s = Math.sin(h) / 2, p = (a, b) => [x + c * a * w - s * b * d, z + s * a * w + c * b * d]; this.prism([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], y0, y1, colour, pat, { roof: colour, roofPat: 0, ...o }); }
  tube(x, z, r0, r1, y0, y1, colour, { seg = 8, pat = 0, cap = null, turn = 0, capPat = 0 } = {}) {
    const at = (k, r, y) => { const a = turn - k / seg * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }, slope = (r0 - r1) / (y1 - y0 || 1);
    for (let k = 0; k < seg; k++) { const a = turn - k / seg * Math.PI * 2, b = turn - (k + 1) / seg * Math.PI * 2, l = Math.hypot(1, slope), N = (q) => [Math.cos(q) / l, slope / l, Math.sin(q) / l], u = k / seg * Math.PI * 2 * Math.max(r0, r1), w = Math.PI * 2 * Math.max(r0, r1) / seg;
      this.quad(at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1), colour, pat, { n: seg > 6 && !pat ? [N(a), N(b), N(b), N(a)] : null, uv: [[u, 0], [u + w, 0], [u + w, y1 - y0], [u, y1 - y0]] }); }
    if (cap !== null) this.flat(Array.from({ length: seg }, (_, k) => { const p = at(k, r1, y1); return [p[0], p[2]]; }), y1, cap, capPat);
  }
  beam(a, b, t, colour) {      // a square bar between two points
    const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), u = Math.abs(d[1]) > l * 0.9 ? [1, 0, 0] : [0, 1, 0], x = cross(d, u), y = cross(x, d), X = scale(x, t / 2 / Math.hypot(...x)), Y = scale(y, t / 2 / Math.hypot(...y)), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => X.map((v, i) => v * p + Y[i] * q));
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; this.quad(add(a, p), add(a, q), add(b, q), add(b, p), colour); }
  }
  /** a wall-mounted word; dir = reading direction on the ground plan, letters stand up */
  word(str, x, y, z, h, size, colour, { pat = PAT.sign, weight = 0.17, depth = 0.25 } = {}) {
    const c = Math.cos(h), s = Math.sin(h), wide = 0.62, step = size * wide * 1.45, x0 = -(str.length - 1) * step / 2;
    [...str].forEach((ch, i) => { for (const k of (FONT[ch] || '').split(' ').filter(Boolean)) {
      const at = (q) => [x0 + i * step + (+k[q + 1] / 4 - 0.5) * size * wide, y + (+k[q] / 6 - 0.5) * size], a = at(0), b = at(2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = size * weight / 2, ux = (b[0] - a[0]) / l * e, uy = (b[1] - a[1]) / l * e;
      const P = (u, v, o) => [x + c * u - s * o, v, z + s * u + c * o], q = [[a[0] - ux + uy, a[1] - uy - ux], [b[0] + ux + uy, b[1] + uy - ux], [b[0] + ux - uy, b[1] + uy + ux], [a[0] - ux - uy, a[1] - uy + ux]];
      this.quad(...q.map((w) => P(w[0], w[1], depth)), colour, pat);
    } });
  }
  dome(x, y, z, r, colour, { rows = 5, seg = 10, from = -0.6, pat = 0 } = {}) {
    const at = (i, k) => { const a = from + (Math.PI / 2 - from) * i / rows, b = -k / seg * Math.PI * 2; return [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)]; };
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const N = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]; this.quad(...N.map((n) => [x + n[0] * r, y + n[1] * r, z + n[2] * r]), colour, pat, { n: N }); }
  }
  get triangles() { return this.index.length / 3; }
  build(material, depth) {
    const T = this.THREE, g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(this.nor), 4, true)); g.setAttribute('aCol', new T.BufferAttribute(new Uint8Array(this.col), 3, true));
    g.setAttribute('aFace', new T.Float32BufferAttribute(this.face, 2)); g.setAttribute('aInfo', new T.BufferAttribute(new Uint8Array(this.info), 3)); g.setIndex(this.index); g.computeBoundingSphere();
    const m = new T.Mesh(g, material); m.castShadow = !!depth; m.receiveShadow = true; m.matrixAutoUpdate = false; if (depth) m.customDepthMaterial = depth;
    this.pos = this.nor = this.col = this.face = this.info = this.index = null; return m;
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], scale = (a, k) => a.map((v) => v * k), add = (a, b) => a.map((v, i) => v + b[i]);

const GROW = 'float grown = slotOf(aInfo.y); transformed.y *= grown * (2.0 - grown); if (grown < 0.004) transformed = vec3(0.0, -9000.0, 0.0);';
const VERTEX_PARS = `attribute vec3 aCol; attribute vec3 aInfo; attribute vec2 aFace; varying vec3 vCol; varying vec3 vW; varying vec2 vFace; flat varying float vPat; flat varying float vSeed; ${SLOT_GLSL}`;
const FRAGMENT_PARS = /* glsl */`uniform sampler2D uNoise; uniform vec4 uSky; uniform float uLit; varying vec3 vCol; varying vec3 vW; varying vec2 vFace; flat varying float vPat; flat varying float vSeed; float gGloss; vec3 gGlow;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed * 7.31) * 43758.5453); }
/* a rectangle in every cell, soft when it is small on screen */
float cellBox(vec2 g, vec2 halfSize, out float far) { vec2 w = fwidth(g) * 0.75, a = smoothstep(halfSize + w, halfSize - w, abs(fract(g) - 0.5)); far = smoothstep(0.3, 0.9, max(w.x, w.y) * 1.4); return mix(a.x * a.y, 4.0 * halfSize.x * halfSize.y, far); }
float groove(float x, float every, float wide) { float w = fwidth(x), d = abs(fract(x / every) - 0.5) * every, m = smoothstep(every * 0.5 - wide - w, every * 0.5 - wide * 0.4, d); return m * min(1.0, wide * 2.5 / max(w, wide * 2.5)); }`;
const COLOUR = /* glsl */`{
  vec3 c = vCol; vec2 f = vFace; float pat = floor(vPat + 0.5), night = uSky.w, far = 0.0, glass = 0.0; gGloss = 0.86; gGlow = vec3(0.0);
  vec4 n = texture2D(uNoise, vW.xz * 0.011 + vW.y * vec2(0.013, 0.017)), n2 = texture2D(uNoise, f * 0.031 + vSeed * 0.13);
  vec3 toEye = normalize(cameraPosition - vW); float fres = 0.18 + 0.82 * pow(1.0 - clamp(abs(dot(toEye, normalize(vNormalW))), 0.0, 1.0), 4.0);
  vec3 warm = vec3(1.0, 0.72, 0.38), cool = vec3(0.82, 0.92, 1.0);
  c *= 0.93 + 0.14 * n.r;
  if (pat == 1.0 || pat == 17.0 || pat == 2.0) {
    vec2 size = pat == 1.0 ? vec2(2.9, 2.75) : pat == 17.0 ? vec2(2.65, 2.9) : vec2(1.85, 3.4);
    vec2 halfS = pat == 1.0 ? vec2(0.22, 0.25) : pat == 17.0 ? vec2(0.28, 0.27) : vec2(0.41, 0.28);
    float gf = step(0.0, f.y) * step(f.y, size.y);
    // Stone/concrete plinth along the base of every building
    float plinthH = pat == 2.0 ? 0.55 : 0.65;
    float plinth = smoothstep(plinthH + 0.12, plinthH - 0.05, f.y) * step(-0.5, f.y);
    c = mix(c, c * vec3(0.68, 0.67, 0.66), plinth * 0.72);
    vec2 g = f / size; vec2 id = floor(g); float win = cellBox(g, halfS, far), r = h21(id), lit = step(pat == 2.0 ? 0.56 : 0.50, h21(id + 17.0)) * step(0.0, f.y);
    // Village house: painted window frames, sills, optional coloured shutters, and a front entrance door on the ground floor
    float doorBay = 0.0;
    if (pat == 1.0) {
      float doorCol = floor(mod(vSeed * 1.37, 4.0));
      doorBay = step(abs(mod(id.x, 4.0) - doorCol), 0.1) * gf;
      vec2 dg = vec2(fract(g.x), f.y / 2.35);
      float dBox = smoothstep(0.22, 0.19, abs(dg.x - 0.5)) * step(0.0, dg.y) * smoothstep(1.02, 0.96, dg.y) * doorBay * (1.0 - far);
      float dFr = smoothstep(0.27, 0.23, abs(dg.x - 0.5)) * step(0.0, dg.y) * smoothstep(1.08, 1.01, dg.y) * doorBay * (1.0 - far);
      float sPick = fract(vSeed * 0.37);
      vec3 dCol = sPick < 0.25 ? vec3(0.16, 0.24, 0.18) : sPick < 0.5 ? vec3(0.32, 0.14, 0.14) : sPick < 0.75 ? vec3(0.15, 0.20, 0.30) : vec3(0.30, 0.21, 0.13);
      c = mix(c, vec3(0.82, 0.80, 0.76), max(0.0, dFr - dBox) * 0.85);
      c = mix(c, dCol, dBox);
      win *= 1.0 - doorBay;
      float fTmp;
      float fr = cellBox(g, halfS + vec2(0.04, 0.035), fTmp);
      c = mix(c, vec3(0.84, 0.83, 0.80), max(0.0, fr - win) * 0.85 * (1.0 - far) * (1.0 - doorBay));
      // Subtle painted shutters on ~55% of houses (never on the front door bay)
      if (fract(vSeed * 0.61) > 0.45) {
        float sh = cellBox(g, halfS + vec2(0.13, 0.01), fTmp);
        float shPick = fract(vSeed * 0.29);
        vec3 shCol = shPick < 0.33 ? vec3(0.24, 0.33, 0.42) : shPick < 0.66 ? vec3(0.25, 0.34, 0.24) : vec3(0.46, 0.34, 0.26);
        c = mix(c, shCol, max(0.0, sh - fr) * 0.85 * (1.0 - far) * (1.0 - doorBay));
      }
    }
    // Offices: glazed ground-floor lobby/entrance, horizontal spandrel bands, mullions and drawn blinds
    if (pat == 2.0) {
      float spandrel = groove(f.y + 1.7, 3.4, 0.18);
      c *= 1.0 - 0.22 * spandrel;
      float mullion = groove(f.x, 1.85, 0.05) * (1.0 - far);
      c *= 1.0 - 0.10 * mullion;
      // Ground-floor lobby glass & entrance canopy shadow (computed unconditionally to keep fwidth derivatives uniform)
      float fTmp;
      float lobby = cellBox(vec2(f.x / 3.7, f.y / 3.4), vec2(0.43, 0.42), fTmp) * gf;
      win = max(win, lobby * 0.92);
      float canopy = smoothstep(0.22, 0.0, abs(f.y - 3.28)) * gf;
      c = mix(c, vec3(0.18, 0.20, 0.22), canopy * 0.85);
      lit = max(lit, 0.72 * lobby);
    }
    // Flats: horizontal slab/balcony ledges and ground entrance
    if (pat == 17.0) {
      c *= 1.0 - 0.16 * groove(f.y, 2.9, 0.12);
      float fTmp;
      float fr = cellBox(g, halfS + vec2(0.03, 0.03), fTmp);
      c = mix(c, vec3(0.76, 0.76, 0.74), max(0.0, fr - win) * 0.7 * (1.0 - far));
    }
    float blind = pat == 2.0 ? smoothstep(0.55, 0.92, r) * step(fract(g.y), 0.55) * 0.35 : 0.0;
    vec3 paneBase = mix(vec3(0.045, 0.06, 0.08), vec3(0.32, 0.34, 0.36), blind);
    vec3 pane = mix(paneBase, uSky.rgb * 0.64, clamp(fres + 0.22 * r, 0.0, 1.0));
    c = mix(c, pane, win); glass = win;
    gGlow = mix(warm, cool, pat == 2.0 ? 0.52 * r : 0.12) * win * mix(lit, 0.44, far) * (0.55 + 0.65 * r) * uLit * night;
  } else if (pat == 3.0 || pat == 11.0) {
    vec2 g = f / vec2(1.8, pat == 3.0 ? 1.75 : 2.1), id = floor(g); float pane = cellBox(g, vec2(0.468, 0.462), far), r = h21(id); pane = mix(pane, 0.9, far * 0.5);
    float lvl = fract(vW.y / 5.0), deep = smoothstep(0.0, 0.16, lvl) * smoothstep(1.0, 0.9, lvl);
    vec3 tint = pat == 3.0 ? vec3(0.055, 0.115, 0.125) : vec3(0.060, 0.150, 0.150); vec3 mirrored = uSky.rgb * mix(0.55, 1.0, clamp(0.5 + 0.03 * (vW.y - 6.0) + 0.25 * (n.g - 0.5), 0.0, 1.0));
    if (pat == 11.0) mirrored *= vec3(0.50, 0.68, 0.64);
    vec3 pc = mix(tint * (0.75 + 0.6 * deep), mirrored, clamp(fres * 0.9 + 0.20 + 0.10 * (r - 0.5), 0.0, 0.92));
    c = mix(c, pc, pane); glass = pane;
    // at night somebody stands behind some panes: head and shoulders against the light, on the floors of the hall
    float spot = f.x / 2.4, who = h21(vec2(floor(spot), floor(vW.y / 5.0)) + 41.0); vec2 q = vec2((fract(spot) - 0.3 - 0.4 * fract(who * 7.3)) * 2.4, fract(vW.y / 5.0) * 5.0 / (0.7 + 0.45 * fract(who * 13.7))); float soft = fwidth(f.x) + 0.04;
    float sil = max(smoothstep(0.24 + soft, 0.24, length(q - vec2(0.0, 1.95))), smoothstep(0.34 + soft, 0.34, abs(q.x)) * step(0.2, q.y) * step(q.y, 1.66)) * step(0.72, who) * (1.0 - smoothstep(0.2, 0.6, soft)) * night * pane;
    c *= 1.0 - 0.6 * sil;
    float people = 0.75 + 0.25 * sin(f.x * 0.9 + n2.r * 9.0); gGlow = mix(vec3(1.0, 0.84, 0.52), vec3(0.72, 1.0, 0.80), pat == 11.0 ? 0.42 : 0.2) * pane * (0.30 + 0.75 * deep) * people * (pat == 11.0 ? 0.78 + 0.3 * h21(vec2(floor(g.x / 5.0), floor(vW.y / 5.0))) : mix(0.10 + 0.95 * step(0.42, h21(vec2(floor(g.x / 4.0), floor(vW.y / 4.2)))), 0.62, far)) * (0.7 + 0.4 * r) * (pat == 11.0 ? 0.95 : 0.62) * uLit * (night * 0.95 + 0.05); gGlow *= 1.0 - 0.92 * sil;
  } else if (pat == 4.0) { c *= 0.90 + 0.18 * (0.5 + 0.5 * sin(f.x * 6.2831 / 0.9)) * (1.0 - smoothstep(0.2, 0.7, fwidth(f.x))) + 0.06 * (n.g - 0.5); c *= 1.0 - 0.18 * groove(f.y, 6.0, 0.08) ; c *= 1.0 - 0.18 * smoothstep(0.55, 0.85, n2.g) * smoothstep(5.0, 0.0, f.y); gGloss = 0.55; }
  else if (pat == 5.0) { c *= 0.80 + 0.34 * n.g + 0.12 * (n2.b - 0.5); c *= 1.0 - 0.20 * max(groove(vW.x, 9.0, 0.12), groove(vW.z, 14.0, 0.12)); c *= 1.0 - 0.22 * smoothstep(0.6, 0.85, n.b); gGloss = 0.95; }
  else if (pat == 6.0) { float row = fract(f.y / 0.42); c *= mix(0.94, 0.80 + 0.26 * row, 1.0 - smoothstep(0.12, 0.42, fwidth(f.y))); c *= 0.84 + 0.32 * n2.g; gGloss = 0.8; }
  else if (pat == 7.0) { c *= 1.0 - 0.34 * groove(f.x, 6.0, 0.12) - 0.16 * groove(f.y, 2.2, 0.07); c *= 0.94 + 0.10 * h21(floor(f / vec2(6.0, 99.0))); float g1; float win = cellBox(vec2(f.x / 1.5, (f.y - 1.6) / 40.0 + 0.5), vec2(0.38, 0.018), g1); c = mix(c, uSky.rgb * 0.4, win); gGloss = 0.6; }
  else if (pat == 8.0) { gGlow = vCol * 1.5 * uLit * night; gGloss = 0.5; }
  else if (pat == 9.0) { c *= 1.0 - 0.30 * max(groove(f.x, 3.0, 0.05), groove(f.y, 1.5, 0.05)); gGlow = vec3(0.78, 0.92, 0.62) * uLit * night * (0.14 + 0.62 * exp(-abs(vW.z + 645.0) / 7.0) * step(vW.z, -600.0) + 0.42 * exp(-abs(vW.z + 545.0) / 6.0) * step(-600.0, vW.z)) * (0.8 + 0.4 * n.r); }
  else if (pat == 10.0) { float s = floor(f.x / 0.5); c *= 0.80 + 0.36 * h21(vec2(s, 1.0)) * (1.0 - smoothstep(0.15, 0.5, fwidth(f.x))) + 0.12 * n2.g; }
  else if (pat == 12.0) { c *= 1.0 - 0.26 * max(groove(f.x, 3.0, 0.05), groove(f.y, 1.6, 0.04)); c *= 0.95 + 0.10 * h21(floor(f / vec2(3.0, 1.6))); gGloss = 0.5; }
  else if (pat == 13.0) { float w = fwidth(f.x), s = smoothstep(-w, w, abs(fract(f.x / 3.0) - 0.5) * 3.0 - 0.75); c = mix(c, vec3(0.9), mix(s, 0.5, smoothstep(0.6, 1.5, w))); }
  else if (pat == 14.0) { c *= 1.0 - 0.16 * max(groove(f.x, 2.4, 0.03), groove(f.y, 1.2, 0.03)); c *= 0.86 + 0.24 * n2.r; }
  else if (pat == 15.0) { float g1, g2; float win = cellBox(vec2(f.x / 6.0, f.y / 3.6), vec2(0.44, 0.42), g1); float slat = 0.75 + 0.35 * (0.5 + 0.5 * sin(f.y * 9.0)) * (1.0 - smoothstep(0.1, 0.4, fwidth(f.y))); c = mix(c, vec3(0.045, 0.06, 0.09) * slat + uSky.rgb * 0.10 * fres, win); gGloss = mix(0.9, 0.35, win); }
  else if (pat == 16.0) {
    // Larger maintenance / cargo halls: ribbed cladding, concrete dado plinth, roller doors and high clerestory windows
    c *= 0.93 + 0.12 * (0.5 + 0.5 * sin(f.x * 6.2831 / 1.1)) * (1.0 - smoothstep(0.2, 0.7, fwidth(f.x)));
    c = mix(c, c * 0.68, smoothstep(1.1, 0.85, f.y) * step(-0.5, f.y) * 0.65);
    float g1; vec2 g = vec2(f.x / 7.5, f.y / 40.0 + 0.5 - 2.3 / 40.0); float d = cellBox(g, vec2(0.30, 2.3 / 40.0), g1); float r = h21(vec2(floor(g.x), 3.0));
    vec3 leaf = mix(vec3(0.20, 0.23, 0.26), vec3(0.50, 0.52, 0.54), r) * (1.0 - 0.25 * groove(f.y, 0.7, 0.05)); c = mix(c, leaf, d);
    float cl = cellBox(vec2(f.x / 3.2, (f.y - 6.6) / 1.2 + 0.5), vec2(0.42, 0.36), g1) * step(5.6, f.y) * step(f.y, 7.6);
    c = mix(c, mix(vec3(0.06, 0.09, 0.11), uSky.rgb * 0.55, fres), cl); glass = cl;
    gGlow = warm * (d * step(0.72, r) * 0.55 + cl * 0.75) * uLit * night; gGloss = 0.6;
  }
  else if (pat == 21.0) {
    // Low airport annexes, workshops and utility buildings (e.g. beside the red maintenance hall): plinth, painted panels, window row, roller bays and entrance door
    c *= 1.0 - 0.14 * max(groove(f.x, 3.2, 0.05), groove(f.y, 2.2, 0.04));
    float dado = smoothstep(1.15, 0.92, f.y) * step(-0.5, f.y);
    c = mix(c, c * vec3(0.68, 0.70, 0.72), dado * 0.75);
    float g1;
    // Upper strip of workshop windows (y = 2.0..3.5 m)
    vec2 wg = vec2(f.x / 2.6, (f.y - 2.75) / 1.45 + 0.5);
    float wBox = cellBox(wg, vec2(0.39, 0.42), g1) * step(1.9, f.y) * step(f.y, 3.6);
    float wFr = cellBox(wg, vec2(0.43, 0.46), g1) * step(1.82, f.y) * step(f.y, 3.68);
    // Periodic service roller door bay (every 13 m) and pedestrian door (offset 6.5 m), anti-aliased with fwidth
    float bayX = mod(f.x + vSeed * 0.3, 13.0), wx = fwidth(f.x) * 0.75 + 0.08, wy = fwidth(f.y) * 0.75 + 0.08;
    float roller = smoothstep(1.8 + wx, 1.8 - wx, abs(bayX - 3.2)) * step(0.0, f.y) * smoothstep(3.5 + wy, 3.5 - wy, f.y);
    float pDoor = smoothstep(0.62 + wx, 0.62 - wx, abs(bayX - 9.2)) * step(0.0, f.y) * smoothstep(2.22 + wy, 2.22 - wy, f.y);
    float awning = smoothstep(0.95 + wx, 0.95 - wx, abs(bayX - 9.2)) * smoothstep(0.16 + wy, 0.0, abs(f.y - 2.38));
    wBox *= 1.0 - max(roller, pDoor); wFr *= 1.0 - max(roller, pDoor);
    c = mix(c, vec3(0.24, 0.27, 0.30), max(0.0, wFr - wBox) * 0.85);
    vec3 wPane = mix(vec3(0.05, 0.08, 0.10), uSky.rgb * 0.58, clamp(fres + 0.18, 0.0, 1.0));
    c = mix(c, wPane, wBox);
    vec3 rollCol = vec3(0.42, 0.45, 0.48) * (1.0 - 0.26 * groove(f.y, 0.45, 0.04));
    c = mix(c, rollCol, roller);
    c = mix(c, vec3(0.19, 0.26, 0.33), pDoor);
    c = mix(c, vec3(0.15, 0.17, 0.20), awning * 0.9);
    glass = wBox; gGloss = mix(0.74, 0.48, roller);
    float wr = h21(vec2(floor(wg.x), 5.0));
    gGlow = mix(warm, cool, 0.35 * wr) * wBox * (0.45 + 0.55 * step(0.35, wr)) * 0.85 * uLit * night;
  }
  else if (pat == 18.0) { gGlow = vCol * 2.6 * uLit * max(night, 0.02); }
  else if (pat == 19.0) {      /* slanted copper blades in front of the panes: seen from one side they close, from the other they open */
    vec3 N = normalize(vNormalW); float along = dot(toEye, vec3(N.z, 0.0, -N.x)) / max(dot(toEye, N), 0.12), open = clamp(0.28 + 0.17 * along, 0.02, 0.38);
    vec2 g = f / vec2(1.5, 4.1); vec2 id = floor(g); float win = cellBox(g, vec2(open, 0.41), far), r = h21(id); if (abs(N.y) > 0.5) win = 0.0;
    c *= 0.84 + 0.34 * h21(vec2(id.x, id.y + 5.0)) * (1.0 - far) + 0.17 * far; c *= 1.0 - 0.25 * groove(f.y + 2.05, 4.1, 0.10) * (1.0 - far);
    c = mix(c, mix(vec3(0.05, 0.065, 0.08), uSky.rgb * 0.72, clamp(fres + 0.16 + 0.22 * r, 0.0, 1.0)), win); glass = win; gGloss = 0.42;
    gGlow = mix(warm, vec3(1.0, 0.86, 0.62), r) * win * mix(step(0.45, h21(vec2(floor(id.x / 4.0), id.y) + 9.0)), 0.5, far) * (0.45 + 0.4 * r) * uLit * night; }
  else if (pat == 20.0) {      /* roof gardens: long beds between timber walks */
    float r = h21(vec2(floor(f.x / 13.0 + 0.5 * h21(vec2(floor(f.y / 2.4), 2.0))), floor(f.y / 2.4))), soft = smoothstep(0.6, 2.4, max(fwidth(f.x), fwidth(f.y)));
    vec3 bed = mix(vec3(0.085, 0.150, 0.042), vec3(0.19, 0.27, 0.075), n.g); c = mix(mix(c, bed, step(r, 0.45)), mix(c, bed, 0.45), soft); c = mix(c, vec3(0.40, 0.27, 0.15), step(0.86, r) * (1.0 - soft)); c *= 0.86 + 0.28 * n2.g; gGloss = 0.95; }
  vec3 out3 = normalize(vNormalW); gGlow += c * poolAt(vW.xz + out3.xz * 7.0) * (0.55 + 0.45 * abs(out3.x + out3.z)) * exp(-max(vW.y - 2.0, 0.0) / 16.0) * (1.0 - glass) * 0.75;
  if (glass > 0.5) gGloss = 0.14;
  diffuseColor.rgb = c;
}`;

export function solidMaterial(THREE, slots, noise, pools) {
  const uniforms = { ...pools.uniforms, uSlots: slots.uniform, uNoise: { value: noise }, uSky: { value: new THREE.Vector4(0.5, 0.68, 0.9, 0) }, uLit: { value: 1 } };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 1 }), uniforms, {
    vertexPars: `${VERTEX_PARS} varying vec3 vNormalW;`, vertex: `vCol = pow(aCol, vec3(2.2)); vPat = aInfo.x; vSeed = aInfo.z; vFace = aFace; vNormalW = normal; ${GROW} vW = transformed;\n#ifdef USE_INSTANCING\nvW = (instanceMatrix * vec4(transformed, 1.0)).xyz; vNormalW = normalize(mat3(instanceMatrix) * normal);\n#ifdef USE_INSTANCING_COLOR\nif (aInfo.z < 253.5) vCol *= instanceColor;\n#endif\n#endif\n`,
    fragmentPars: `varying vec3 vNormalW; ${POOL_GLSL} ${FRAGMENT_PARS}`, colour: COLOUR, rough: 'roughnessFactor = gGloss;', emissive: 'totalEmissiveRadiance = gGlow;',
  }, 'findel-solid');
  m.userData.uniforms = uniforms;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => { s.uniforms.uSlots = slots.uniform; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aInfo; ${SLOT_GLSL}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${GROW}`); };
  depth.customProgramCacheKey = () => 'findel-solid-depth';
  return { material: m, depth };
}
