/* Station look (26 Nov 2026; Ian: "more beautiful the stations"): the geometry and the material of the merged station meshes of lifts.js.
 *   shapeGeometry(shape, w, h, d, inset)   a part's box drawn as a roof shape instead (centred like a BoxGeometry, x = along the line a,
 *                                          z = across it b): 'gableA' (ridge along a), 'gableB' (ridge along b), 'bevel' (the top face
 *                                          inset: a soft snow cap)
 *   mergeLit(parts)                        [geometry, colour, matrix, glow] -> one geometry with vertex colours and `aGlow` (> 0 lit in
 *                                          the evening: windows, lamps; -1 snow: kept a soft grey-blue in the evening shade)
 *   stationMaterial(env)                   the painted Lambert of the stations with the warm window / lamp glow of the village (env uLamps)
 * All station parts of a resort stay in the same merged chunks as before: no extra draw call for the glow or the shapes. */
import { SNOW_LIGHT_GLSL } from './snow-shader.js';

const THREE = window.THREE;

/** Flat-shaded triangles (non-indexed): each face gets its own normal. */
function facets(tris) {
  const pos = new Float32Array(tris.length * 9), nrm = new Float32Array(tris.length * 9);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  tris.forEach(([A, B, C], k) => {
    e1.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); e2.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
    n.crossVectors(e1, e2).normalize();
    [A, B, C].forEach((P, j) => { pos.set(P, k * 9 + j * 3); nrm.set([n.x, n.y, n.z], k * 9 + j * 3); });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}
/** Two triangles of a quad A B C D (counter-clockwise seen from outside). */
const quad = (A, B, C, D) => [[A, B, C], [A, C, D]];

/** A prism over the triangle (-hz, -hy) (hz, -hy) (0, hy) in the z-y plane, along x (a gable roof with its ridge along x). */
function gableX(hx, hy, hz) {
  const P = (x, y, z) => [x, y, z];
  const l0 = P(-hx, -hy, -hz), l1 = P(-hx, -hy, hz), lt = P(-hx, hy, 0);
  const r0 = P(hx, -hy, -hz), r1 = P(hx, -hy, hz), rt = P(hx, hy, 0);
  return [
    [l0, l1, lt], [r0, rt, r1],                                   // the gable ends
    ...quad(l1, r1, rt, lt), ...quad(r0, l0, lt, rt),             // the two roof faces
    ...quad(l0, r0, r1, l1),                                      // the soffit (seen from under the eaves)
  ];
}

/** A box whose top face is inset by k (m) on every side. */
function bevel(hx, hy, hz, k) {
  const kx = Math.min(k, hx * 0.8), kz = Math.min(k, hz * 0.8);
  const b = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]];
  const t = [[-hx + kx, hy, -hz + kz], [hx - kx, hy, -hz + kz], [hx - kx, hy, hz - kz], [-hx + kx, hy, hz - kz]];
  return [
    ...quad(t[0], t[3], t[2], t[1]), ...quad(b[0], b[1], b[2], b[3]),
    ...quad(b[0], t[0], t[1], b[1]), ...quad(b[1], t[1], t[2], b[2]), ...quad(b[2], t[2], t[3], b[3]), ...quad(b[3], t[3], t[0], b[0]),
  ];
}

/** Chairs round (26 Nov 2026): the outline (x, z) of a rounded slab in plan: a rectangle x0..x1 x -hz..hz whose +x end (round >= 1) and
 *  -x end (round 2) are half discs of radius hz (segs steps each); the same point count for any size (rings of one shell line up). */
function slabOutline(x0, x1, hz, round, segs) {
  const r = Math.max(0.05, Math.min(hz, (x1 - x0) / (round === 2 ? 2 : 1)));
  const pts = [];
  const arc = (cx, a0, a1) => { for (let k = 0; k <= segs; k++) { const t = a0 + (a1 - a0) * k / segs; pts.push([cx + Math.cos(t) * r, Math.sin(t) * hz * (r / Math.max(r, hz))]); } };
  if (round >= 1) arc(x1 - r, -Math.PI / 2, Math.PI / 2); else { pts.push([x1, -hz], [x1, hz]); }
  if (round === 2) arc(x0 + r, Math.PI / 2, Math.PI * 1.5); else { pts.push([x0, hz], [x0, -hz]); }
  return pts;
}

/** Turn every triangle to face away from c (the shapes here are convex: the right winding without bookkeeping). */
function outward(tris, c) {
  return tris.map(([A, B, C]) => {
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const m = [(A[0] + B[0] + C[0]) / 3 - c[0], (A[1] + B[1] + C[1]) / 3 - c[1], (A[2] + B[2] + C[2]) / 3 - c[2]];
    return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [A, C, B] : [A, B, C];
  });
}

/** A chair terminal's shell (and its bands / snow): a rounded slab (slabOutline) extruded over -hy..hy whose top edge is chamfered by
 *  `chamfer` m (in and down) and set back `nose` m more at the front (-x): the sleek housing over the bull-wheel. form.open: the side
 *  walls only (a colour band round the shell), form.top: no bottom face (a snow cap). */
function shell(hx, hy, hz, { round = 1, segs = 5, chamfer = 0.4, nose = 0, open = false, top = false } = {}) {
  const c = Math.max(0, Math.min(chamfer, hz * 0.6, hy * 0.9)), n0 = Math.min(nose, hx);
  const lo = slabOutline(-hx, hx, hz, round, segs), hi = slabOutline(-hx + c + n0, hx - c, hz - c, round, segs);
  const yb = -hy, ym = hy - c, yt = hy, tris = [];
  const ring = (P, Q, y0, y1) => { for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; tris.push(...quad([P[i][0], y0, P[i][1]], [P[j][0], y0, P[j][1]], [Q[j][0], y1, Q[j][1]], [Q[i][0], y1, Q[i][1]])); } };
  if (c > 0.01 && !open) { ring(lo, lo, yb, ym); ring(lo, hi, ym, yt); } else ring(lo, lo, yb, yt);
  const fan = (P, y) => { for (let i = 1; i + 1 < P.length; i++) tris.push([[P[0][0], y, P[0][1]], [P[i][0], y, P[i][1]], [P[i + 1][0], y, P[i + 1][1]]]); };
  if (!open) { fan(c > 0.01 ? hi : lo, yt); if (!top) fan(lo, yb); }
  const cx = round === 2 ? 0 : -hx * 0.1;
  return outward(tris, [cx, open ? 0 : -hy * 0.2, 0]);
}

/** A rail bent round the bull-wheel: half an annulus (outer radius hz, `t` m wide) round (x = -hx, z = 0), from -z through +x to +z. */
function halfRing(hx, hy, hz, t = 0.16, segs = 8) {
  const ro = hz, ri = Math.max(0.05, hz - t), cx = -hx, tris = [];
  const P = (r, a, y) => [cx + Math.cos(a) * r, y, Math.sin(a) * r];
  for (let k = 0; k < segs; k++) {
    const a0 = -Math.PI / 2 + Math.PI * k / segs, a1 = -Math.PI / 2 + Math.PI * (k + 1) / segs;
    const q = [];
    q.push(...quad(P(ro, a0, -hy), P(ro, a1, -hy), P(ro, a1, hy), P(ro, a0, hy)));       // outer wall
    q.push(...quad(P(ri, a1, -hy), P(ri, a0, -hy), P(ri, a0, hy), P(ri, a1, hy)));       // inner wall
    q.push(...quad(P(ri, a0, hy), P(ro, a0, hy), P(ro, a1, hy), P(ri, a1, hy)));         // top
    q.push(...quad(P(ri, a1, -hy), P(ro, a1, -hy), P(ro, a0, -hy), P(ri, a0, -hy)));     // bottom
    tris.push(...q);
  }
  return tris.map(([A, B, C]) => [A, C, B]);
}

/** A slanted strut inside its box: from the bottom of the -x end to the top of the +x end (flip: the other diagonal), t m thick in x,
 *  the full depth in z (axis 'z': the slant across z instead, the full width in x). */
function strut(hx, hy, hz, { t = 0.22, flip = false, axis = 'x' } = {}) {
  const L = axis === 'z' ? hz : hx, W = axis === 'z' ? hx : hz, tt = Math.min(t, L);
  const s = flip ? -1 : 1;
  // the parallelogram in (u = along the slant axis, y): bottom edge at u = -L .. -L + tt, top edge at u = L - tt .. L (mirrored by flip)
  const pts = [[-L, -hy], [-L + tt, -hy], [L, hy], [L - tt, hy]].map(([u, y]) => [u * s, y]);
  const V = (u, y, w) => (axis === 'z' ? [w, y, u] : [u, y, w]);
  const [a, b, c, d] = pts, tris = [];
  const face = (w) => [[V(a[0], a[1], w), V(b[0], b[1], w), V(c[0], c[1], w)], [V(a[0], a[1], w), V(c[0], c[1], w), V(d[0], d[1], w)]];
  tris.push(...face(-W), ...face(W));
  const side = (p, q) => quad(V(p[0], p[1], -W), V(q[0], q[1], -W), V(q[0], q[1], W), V(p[0], p[1], W));
  tris.push(...side(a, b), ...side(b, c), ...side(c, d), ...side(d, a));
  return tris;
}

/** A ramp: the top face falls from hy at -z to -hy + lip at +z (`lip` m of the low edge stays), the box below. */
function wedgeZ(hx, hy, hz, lip = 0.06) {
  const yl = -hy + Math.min(lip, hy * 2);
  const b = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]];
  const t = [[-hx, hy, -hz], [hx, hy, -hz], [hx, yl, hz], [-hx, yl, hz]];
  return [
    ...quad(t[0], t[3], t[2], t[1]), ...quad(b[0], b[1], b[2], b[3]),
    ...quad(b[0], t[0], t[1], b[1]), ...quad(b[1], t[1], t[2], b[2]), ...quad(b[2], t[2], t[3], b[3]), ...quad(b[3], t[3], t[0], b[0]),
  ];
}

/** A wheel rim seen from below and the side: a flat ring (outer radius hx = hz, `t` m wide), segs steps round. */
function rimRing(hx, hy, t = 0.22, segs = 14) {
  const ro = hx, ri = Math.max(0.05, hx - t), tris = [];
  const P = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let k = 0; k < segs; k++) {
    const a0 = 2 * Math.PI * k / segs, a1 = 2 * Math.PI * (k + 1) / segs;
    tris.push(...quad(P(ro, a0, -hy), P(ro, a1, -hy), P(ro, a1, hy), P(ro, a0, hy)));
    tris.push(...quad(P(ri, a1, -hy), P(ri, a0, -hy), P(ri, a0, hy), P(ri, a1, hy)));
    tris.push(...quad(P(ri, a0, hy), P(ro, a0, hy), P(ro, a1, hy), P(ri, a1, hy)));
    tris.push(...quad(P(ri, a1, -hy), P(ro, a1, -hy), P(ro, a0, -hy), P(ri, a0, -hy)));
  }
  return tris.map(([A, B, C]) => [A, C, B]);
}
export { rimRing };

/** The geometry of a shaped part (w along a = local x, h = y, d along b = local z), centred on the origin. form: the shape's options
 *  (shell: round, segs, chamfer, nose, open, top; halfRing: t, segs; strut: t, flip, axis; wedge: lip). */
export function shapeGeometry(shape, w, h, d, inset = 0.4, form = null) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  if (shape === 'gableA') return facets(gableX(hx, hy, hz));
  if (shape === 'gableB') {                                       // the same prism turned a quarter: ridge along z
    const tris = gableX(hz, hy, hx).map((t) => t.map(([x, y, z]) => [z, y, -x]));
    return facets(tris);
  }
  if (shape === 'deck') return deckGeometry(hx, hy, hz);
  if (shape === 'icicles') return facets(icicles(hx, hy, hz));
  if (shape === 'bevel') return facets(bevel(hx, hy, hz, inset));
  if (shape === 'shell') return facets(shell(hx, hy, hz, form || {}));
  if (shape === 'rim') return facets(rimRing(hx, hy, form && form.t, form && form.segs));
  if (shape === 'halfRing') return facets(halfRing(hx, hy, hz, form && form.t, form && form.segs));
  if (shape === 'strut') return facets(strut(hx, hy, hz, form || {}));
  if (shape === 'wedge') return facets(outward(wedgeZ(hx, hy, hz, form && form.lip), [0, -hy * 0.5, 0]));
  if (shape === 'monoA') {                                        // a shed roof: its top falls from hy at -x to -hy + 0.08 at +x
    const yl = -hy + Math.min(0.08, h);
    const b = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]];
    const t = [[-hx, hy, -hz], [hx, yl, -hz], [hx, yl, hz], [-hx, hy, hz]];
    const tris = [...quad(t[0], t[3], t[2], t[1]), ...quad(b[0], b[1], b[2], b[3]),
      ...quad(b[0], t[0], t[1], b[1]), ...quad(b[1], t[1], t[2], b[2]), ...quad(b[2], t[2], t[3], b[3]), ...quad(b[3], t[3], t[0], b[0])];
    return facets(outward(tris, [0, -hy * 0.5, 0]));
  }
  return new THREE.BoxGeometry(w, h, d);
}

/** What a part is made of, in the glow channel (> 0 = lit): the station shader paints its grain, planks, slabs and trodden snow. */
export const MATERIAL = Object.freeze({ snow: -1, deck: -2, stone: -3, wood: -4, plain: 0 });
/** m: chase camera only, the roofs and posts right in front of it thin out (0 = off); shared by every station material. */
export const NEAR_FADE = { value: 0 };

/** A deck: a box whose top knows how near its edge is (aEdge 0 in the middle .. 1 at the edge: the trodden snow lies there). */
function deckGeometry(hx, hy, hz) {
  const k = Math.min(1.3, hx * 0.45, hz * 0.45);
  const b = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]];
  const t = [[-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz]];
  const m = [[-hx + k, hy, -hz + k], [hx - k, hy, -hz + k], [hx - k, hy, hz - k], [-hx + k, hy, hz - k]];
  const g = facets([
    ...quad(m[0], m[3], m[2], m[1]), ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return quad(t[i], m[i], m[j], t[j]); }),
    ...quad(b[0], b[1], b[2], b[3]), ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return quad(b[i], t[i], t[j], b[j]); }),
  ]);
  const p = g.attributes.position.array;
  g.setAttribute('aEdge', new THREE.BufferAttribute(Float32Array.from({ length: p.length / 3 }, (_, i) => (Math.abs(p[i * 3]) > hx - k + 1e-4 || Math.abs(p[i * 3 + 2]) > hz - k + 1e-4 ? 1 : 0)), 1));
  return g;
}

/** Icicles hanging from the top edge of the box (w long, up to h): four-sided spikes of uneven length and spacing. */
function icicles(hx, hy, hz) {
  const tris = [], n = Math.max(2, Math.round(hx * 2 / 0.34));
  for (let i = 0; i < n; i++) {
    const r1 = Math.abs(Math.sin((i + 1) * 12.9898 + hx * 7.1) * 43758.5453) % 1, r2 = (r1 * 57.31) % 1;
    if (r2 < 0.28) continue;
    const x = -hx + 0.05 + (i + 0.2 + 0.6 * r2) * (2 * hx - 0.1) / n, len = 2 * hy * (0.22 + 0.78 * r1 * r1), r = 0.018 + 0.03 * r1;
    const q = [[x - r, hy, 0], [x, hy, -r], [x + r, hy, 0], [x, hy, r]], tip = [x, hy - len, 0];
    for (let k = 0; k < 4; k++) tris.push([q[k], tip, q[(k + 1) % 4]]);
  }
  return tris.length ? tris : [[[0, hy, 0], [0, hy - 0.1, 0], [0.03, hy, 0]]];
}

/** Merge [geometry, colour, matrix, glow] parts into one geometry (position, normal, colour, aGlow).
 *  Read the source parts directly. No temporary non-indexed mesh per part and no edits to shared boxes. */
export function mergeLit(parts) {
  let count = 0;
  for (const [g] of parts) count += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), col = new Float32Array(count * 3), glw = new Float32Array(count);
  const p = new THREE.Vector3(), normal = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let o = 0;
  for (const [g, colour, matrix, glow] of parts) {
    const { position, normal: normals, aEdge: edge } = g.attributes;
    const index = g.index && g.index.array, n = index ? index.length : position.count;
    if (matrix) nm.getNormalMatrix(matrix);
    c.set(colour);
    for (let i = 0; i < n; i++, o++) {
      const j = index ? index[i] : i;
      p.fromBufferAttribute(position, j);
      normal.fromBufferAttribute(normals, j);
      if (matrix) { p.applyMatrix4(matrix); normal.applyNormalMatrix(nm); }
      p.toArray(pos, o * 3); normal.toArray(nrm, o * 3);
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b; glw[o] = (glow || 0) - (edge ? 0.49 * edge.array[j] : 0);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('aGlow', new THREE.BufferAttribute(glw, 1));
  out.computeBoundingSphere();
  return out;
}

/** The stations' material: vertex-coloured Lambert (lit by the sun and sky like the carriers), windows and lamps glow warm with the
 *  env's evening glow (env.u.uLamps, as the village windows), snow keeps the soft shade of the village roofs under a low sun. */
export function stationMaterial(env) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const u = env && env.u ? env.u : { uLamps: { value: 0 }, uOvercast: { value: 0 }, uAmbSky: { value: new THREE.Vector3(1, 1, 1) }, uAmbGround: { value: new THREE.Vector3(1, 1, 1) }, uAir: { value: new THREE.Vector4(0, 0, 1, 1) }, uNoise: { value: null }, uDetail: { value: null } };
  mat.onBeforeCompile = (sh) => {
    for (const k of ['uLamps', 'uOvercast', 'uAmbSky', 'uAmbGround', 'uAir', 'uNoise', 'uDetail']) sh.uniforms[k] = u[k];
    sh.uniforms.uNearFade = NEAR_FADE;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vWp;\nvarying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vWp = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vGlow; varying vec3 vWp; varying vec3 vWn;
        uniform float uLamps, uOvercast, uNearFade; uniform vec3 uAmbSky; uniform sampler2D uNoise, uDetail;
        uniform vec3 uAmbGround; uniform vec4 uAir;
        ${SNOW_LIGHT_GLSL}
        float plankTone(float r){ return fract(sin(r * 91.7 + 4.1) * 4375.5); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 stN = normalize(vWn), stV = cameraPosition - vWp;
        float stD = length(stV); stV /= stD;
        // a roof or a post right in front of the chase camera thins out (a fine dither), the floor never
        if (stD < uNearFade && vWp.y > cameraPosition.y - 2.2) {
          float k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (k > smoothstep(0.62, 1.0, stD / uNearFade)) discard;
        }
        {
          float flatK = step(0.6, abs(stN.y)), nearK = 1.0 - smoothstep(22.0, 80.0, stD);
          vec2 q = mix(vec2(dot(vWp.xz, normalize(vec2(-stN.z, stN.x) + 1e-5)), vWp.y), vWp.xz, flatK);
          vec4 dt = texture2D(uDetail, q * 0.37), ns = texture2D(uNoise, q * 0.047);
          vec3 c = diffuseColor.rgb;
          if (vGlow > 0.01) { }
          else if (vGlow > -0.5) c *= 0.97 + 0.16 * (ns.r - 0.5) + 0.1 * (dt.b - 0.5) * nearK;                       // painted metal
          else if (vGlow > -1.5) c *= 0.985 + 0.07 * (ns.g - 0.5) + 0.06 * (dt.b - 0.5) * nearK;                     // snow
          else if (vGlow > -2.55) {                                                                                  // a floor: worn concrete
            float edge = clamp((-vGlow - 2.0) / 0.49, 0.0, 1.0), wet = smoothstep(0.42, 0.66, ns.r * 0.6 + dt.a * 0.4);
            c *= (1.42 + 0.5 * (ns.b - 0.5) + 0.42 * (dt.b - 0.5) * nearK) * (0.86 + 0.14 * edge);
            c = mix(c, c * vec3(0.72, 0.76, 0.82), wet * 0.55);
            if (stN.y > 0.6) {
              // carried in on the skis: trodden snow along the edges, crumbs further in, a dark melted seam round it
              float s = edge * 0.95 + (ns.g - 0.5) * 1.1 + (dt.a - 0.5) * 0.5 * nearK;
              c *= 1.0 - 0.3 * smoothstep(0.22, 0.42, s) * (1.0 - smoothstep(0.5, 0.62, s));
              c = mix(c, vec3(0.80, 0.84, 0.90) * (0.84 + 0.22 * dt.b + 0.12 * dt.r), smoothstep(0.46, 0.66, s));
            }
          }
          else if (vGlow > -3.5) {                                                                                   // stone and cast concrete
            float run = texture2D(uNoise, vec2(q.x * 0.21, q.y * 0.021)).b;
            float seam = (1.0 - smoothstep(0.0, 0.035, abs(fract(q.y / 1.25) - 0.5) * 1.25)) * (1.0 - flatK) * nearK;
            c *= (0.95 + 0.42 * (ns.r - 0.5) + 0.26 * (dt.b - 0.5) * nearK) * (1.0 - 0.24 * smoothstep(0.52, 0.7, run) * (1.0 - flatK)) * (1.0 - 0.22 * seam);
            c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), dt.r * 0.7);
          }
          else {                                                                                                     // timber: planks and their grain
            float row = q.y / 0.19, f = fract(row), aa = clamp(fwidth(row) * 1.5, 0.02, 1.0);
            float gap = 1.0 - (1.0 - smoothstep(0.03, 0.05 + aa, f) * (1.0 - smoothstep(0.97 - aa, 0.99, f))) * (1.0 - smoothstep(0.35, 0.9, aa));
            float grain = texture2D(uDetail, vec2(q.x * 0.11, q.y * 1.9) + plankTone(floor(row))).b;
            c *= mix(1.0, (0.8 + 0.42 * plankTone(floor(row) + 3.0)) * (0.5 + 0.5 * gap) * (0.82 + 0.36 * grain), 0.25 + 0.75 * nearK) * (0.92 + 0.3 * (ns.g - 0.35));
          }
          diffuseColor.rgb = c;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vGlow > 0.0) totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * (vGlow * uLamps);`)
      .replace('#include <opaque_fragment>', `
        if (vGlow < -0.5 && vGlow > -1.5) {
          // the light of the snow on the ground (snow-shader.js), with the sun three has worked out here (its angle and its shadow)
          vec3 shade, shadeC, litC; float sun = 0.0;
          #if NUM_DIR_LIGHTS > 0
          sun = dot(reflectedLight.directDiffuse, vec3(1.0)) * PI / max(dot(diffuseColor.rgb * directionalLights[0].color, vec3(1.0)), 1e-3);
          #endif
          snowLight(max(stN.y, 0.2), 0.0, shade, shadeC, litC);
          outgoingLight = diffuseColor.rgb * 1.06 * mix(shadeC, litC, smoothstep(0.0, 0.6, sun));
        }
        if (vGlow > 0.4 && vGlow < 0.95) {
          // panes: the sky and the snow field in them, stronger at a flat angle, a soft slanting streak
          vec3 r = reflect(-stV, stN);
          float fr = 0.16 + 0.62 * pow(1.0 - abs(dot(stN, stV)), 3.0), st = smoothstep(0.35, 0.5, fract((dot(vWp.xz, vec2(0.31, 0.27)) + vWp.y * 0.45)));
          vec3 seen = mix(vec3(0.62, 0.68, 0.76), uAmbSky, smoothstep(-0.12, 0.3, r.y));
          outgoingLight = mix(outgoingLight, seen, fr * (0.75 + 0.35 * st) * (1.0 - 0.65 * uLamps));
        } else if (vGlow > -0.5 && vGlow < 0.01) outgoingLight += uAmbSky * 0.13 * pow(1.0 - abs(dot(stN, stV)), 3.0);      // a cold sheen on the steel
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ski-station-lit';
  return mat;
}
