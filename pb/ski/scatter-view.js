/* Trees and boulders in the scene: instanced, painted (vertex colours + the shared light), two detail levels for the trees.
 * The instance lists are rebuilt from scatter.js blocks when the camera has moved REBUILD m (the blocks themselves are cached). */
import { BLOCK } from './scatter.js';
import { SHADOW_GLSL, instancedDepthMaterial } from './shadows.js';
import { FOG_GLSL } from './snow-shader.js';
import { closeTree, FROND_GLSL } from './tree-close.js';

const THREE = window.THREE;
const REBUILD = 30, CLOSE_STEP = 4, CLOSE_BAND = 9;          // m travelled before the lists / the split into close and near firs are made again; m over which one model dissolves into the other

/* ---------------- geometry (pure arrays) ---------------- */
function pushCone(pos, nrm, col, cx, y0, y1, r, sides, colour, snow, rot = 0) {
  for (let i = 0; i < sides; i++) {
    const a0 = rot + i / sides * Math.PI * 2, a1 = rot + (i + 1) / sides * Math.PI * 2;
    const p0 = [Math.cos(a0) * r, y0, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, y0, Math.sin(a1) * r], tip = [0, y1, 0];
    const am = (a0 + a1) / 2, slope = r / (y1 - y0);
    const nn = [Math.cos(am), slope, Math.sin(am)];
    const l = Math.hypot(...nn);
    for (const p of [p0, tip, p1]) {
      pos.push(p[0] + cx, p[1], p[2]);
      nrm.push(nn[0] / l, nn[1] / l, nn[2] / l);
      const isTip = p === tip;
      col.push(colour[0], colour[1], colour[2], isTip ? snow * 0.6 : snow);
    }
  }
}
/* Distant tier. A ragged skirt, white shoulder and notched lower edge, using one triangle per side. */
function pushTier(pos, nrm, col, y0, y1, r, n, colour, rot, load = 1.19) {
  const tip = [0, y1, 0];
  const rim = i => {
    const a = rot + i / n * Math.PI * 2;
    const k = i % 2 ? 0.83 : 1.08;
    return [Math.cos(a) * r * k, y0 + (i % 2 ? 0.34 : -0.22) + Math.sin(3 * a) * 0.15, Math.sin(a) * r * k];
  };
  for (let i = 0; i < n; i++) {
    const p = rim(i), q = rim((i + 1) % n);
    pushTri(pos, nrm, col, p, tip, q, [0, 1, 0], [0, 0.28, 0],
      shadeOf(colour, 0.8, 0.27), shadeOf(colour, 1, load), shadeOf(colour, 0.8, 0.27));
  }
}
function pushPrism(pos, nrm, col, y0, y1, r, sides, colour, rTop = r) {          // R7-D: rTop tapers it (a trunk)
  for (let i = 0; i < sides; i++) {
    const a0 = i / sides * Math.PI * 2, a1 = (i + 1) / sides * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const am = (a0 + a1) / 2, nx = Math.cos(am), nz = Math.sin(am);
    for (const [x, y, z] of [[c0 * r, y0, s0 * r], [c0 * rTop, y1, s0 * rTop], [c1 * rTop, y1, s1 * rTop], [c0 * r, y0, s0 * r], [c1 * rTop, y1, s1 * rTop], [c1 * r, y0, s1 * r]]) {
      pos.push(x, y, z); nrm.push(nx, 0, nz); col.push(colour[0], colour[1], colour[2], 0);
    }
  }
}
function build(fn) {
  const pos = [], nrm = [], col = [];
  fn(pos, nrm, col);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}
const SPRUCE = [0.13, 0.27, 0.22], SPRUCE_DARK = [0.09, 0.2, 0.17], BARK = [0.3, 0.22, 0.17], LARCH = [0.4, 0.36, 0.33], LARCH_TWIG = [0.33, 0.29, 0.27];          // R7-D: a little greyer (bare twigs)
/* Near trees with branches, one instanced draw per kind. Spruce 232 or 304 triangles, larch 319. */
/** One triangle whose normal faces `ref` (outwards / up / down), the vertex normal softened towards `soft`; colours rgba (a = snow). */
function pushTri(pos, nrm, col, a, b, c, ref, soft, ca, cb = ca, cc = ca) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * ref[0] + ny * ref[1] + nz * ref[2] < 0) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1;
  nx = nx / l + soft[0]; ny = ny / l + soft[1]; nz = nz / l + soft[2];
  const m = Math.hypot(nx, ny, nz) || 1;
  for (const [p, q] of [[a, ca], [b, cb], [c, cc]]) { pos.push(p[0], p[1], p[2]); nrm.push(nx / m, ny / m, nz / m); col.push(q[0], q[1], q[2], q[3]); }
}
/** A small seeded random: the trees look the same on every load. */
function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const shadeOf = (c, k, snow) => [c[0] * k, c[1] * k, c[2] * k, snow];
/* A spruce / fir tier with real branches: every tip its own length and droop (a few long jagged ones), a shoulder between the trunk and
 * the tips. Snow piles up on the shoulder and thins down to the needles. The underside follows the notches.
 * The rounded lip of a loaded bough adds two triangles per tip on Mëttel and Héich. */
function pushSpruceTier(pos, nrm, col, rnd, { y0, y1, r, tips, colour, snow, rot, rounded, jag = 0.18 }) {
  const A = [0, y1, 0], T = [], M = [];
  for (let i = 0; i < tips; i++) {
    const a = rot + (i + (rnd() - 0.5) * 0.43) / tips * Math.PI * 2;
    const long = rnd() < jag ? 1.22 : 1;
    const ri = r * (0.73 + 0.48 * rnd()) * long, droop = -0.1 + 0.55 * rnd() + (long > 1 ? 0.12 : 0);
    T.push([Math.cos(a) * ri, y0 - droop, Math.sin(a) * ri, a, ri]);
    const ym = y0 + (y1 - y0) * (0.31 + rnd() * 0.14) - droop * 0.62;
    M.push([Math.cos(a) * ri * 0.81, ym, Math.sin(a) * ri * 0.81]);
  }
  const tipsC = T.map(() => shadeOf(colour, 0.88 + 0.24 * rnd(), 0.12 + rnd() * 0.28));
  const lips = rounded && T.map(([x, y, z], i) => [x * 1.01, y * 0.36 + M[i][1] * 0.64 + r * 0.035, z * 1.01]);
  const lipC = shadeOf(colour, 1, snow * 0.83);
  const cA = shadeOf(colour, 0.82, snow * 0.68), cM = shadeOf(colour, 0.96, snow), cG = shadeOf(colour, 0.8, snow * 0.46), cU = shadeOf(colour, 0.67, 0);
  const C = [0, y0 + 0.28, 0];
  for (let i = 0; i < tips; i++) {
    const j = (i + 1) % tips, t0 = T[i], t1 = T[j], m0 = M[i], m1 = M[j];
    const ga = (t0[3] + t1[3]) / 2 + (j === 0 ? Math.PI : 0), gr = 0.52 * (t0[4] + t1[4]) / 2;
    const G = [Math.cos(ga) * gr, y0 + 0.23 + 0.44 * rnd(), Math.sin(ga) * gr];
    const out0 = [Math.cos(t0[3]), 0.6, Math.sin(t0[3])], outG = [Math.cos(ga), 0.6, Math.sin(ga)];
    const soft0 = [Math.cos(t0[3]) * 0.45, 0.25, Math.sin(t0[3]) * 0.45], softG = [Math.cos(ga) * 0.45, 0.25, Math.sin(ga) * 0.45];
    // Fold down into the shaded notch G between two loaded branches.
    pushTri(pos, nrm, col, A, m0, G, [0, 1, 0], [0, 0.3, 0], cA, cM, cG);
    pushTri(pos, nrm, col, A, G, m1, [0, 1, 0], [0, 0.3, 0], cA, cG, cM);
    if (rounded) {
      pushTri(pos, nrm, col, m0, lips[i], G, out0, soft0, cM, lipC, cG);
      pushTri(pos, nrm, col, lips[i], t0, G, out0, soft0, lipC, tipsC[i], cG);
      pushTri(pos, nrm, col, m1, G, lips[j], outG, softG, cM, cG, lipC);
      pushTri(pos, nrm, col, lips[j], G, t1, outG, softG, lipC, cG, tipsC[j]);
    } else {
      pushTri(pos, nrm, col, m0, t0, G, out0, soft0, cM, tipsC[i], cG);
      pushTri(pos, nrm, col, m1, G, t1, outG, softG, cM, cG, tipsC[j]);
    }
    pushTri(pos, nrm, col, C, t0, G, [0, -1, 0], [0, -0.3, 0], cU);
    pushTri(pos, nrm, col, C, G, t1, [0, -1, 0], [0, -0.3, 0], cU);
  }
}
/* Three small hanging forks along a tapered winter larch bough. Both sides share the same soft twig light. */
function pushLarchBranch(pos, nrm, col, rnd, y, a, L, colour, snow) {
  const ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
  const droop = 0.12 + 0.34 * rnd(), w = 0.085 + 0.04 * rnd();
  const P = (d, h, s) => [ca * d + px * s, y + h, sa * d + pz * s];
  const B = P(0, w, 0), T = P(L, -droop, 0), D = P(0, -w * 0.5, w), E = P(0, -w * 0.5, -w);
  const stem = shadeOf(colour, 0.9 + 0.12 * rnd(), snow), tip = shadeOf(colour, 1.15, snow * 0.3), twig = shadeOf(colour, 1.08, 0);
  const lit = [ca * 0.8, 0.9, sa * 0.8];                                         // thin twigs: lit from every side
  pushTri(pos, nrm, col, B, D, T, [px, 1, pz], lit, stem, tip, stem);
  pushTri(pos, nrm, col, B, E, T, [-px, 1, -pz], lit, stem, tip, stem);
  pushTri(pos, nrm, col, D, E, T, [0, -1, 0], lit, twig);
  for (let k = 0; k < 3; k++) {
    const t = 0.17 + k * 0.28 + rnd() * 0.08, side = k === 1 ? 1 : -1;
    const edge = (f) => P(L * f, -droop * f - w * 0.5 * (1 - f), side * w * (1 - f));
    const A = edge(t), C = edge(t + 0.18);
    const tipDown = P(L * (t + 0.28), -droop * t - 0.18 - 0.32 * rnd(), side * (0.18 + rnd() * 0.22));
    for (const f of [1, -1]) pushTri(pos, nrm, col, A, C, tipDown, [px * f, 0, pz * f], lit, stem, tip, twig);
  }
}
const spruceNear = (rounded = true) => build((p, n, c) => {
  const rnd = seeded(7);
  pushPrism(p, n, c, -0.3, 2.2, 0.21, 5, BARK, 0.15);                               // the trunk shows under the lowest skirt
  const tiers = [[1.3, 3.12, 2.42, 7, 0.28], [2.46, 4.34, 2.24, 7, 0.21], [3.65, 5.6, 1.91, 6, 0.16], [4.95, 6.81, 1.54, 6, 0.11], [6.05, 8.06, 1.26, 5, 0.1], [7.22, 9.09, 0.91, 5, 0.1]];
  tiers.forEach(([y0, y1, r, tips, jag], k) => pushSpruceTier(p, n, c, rnd, { y0, y1, r, tips, jag, rounded, colour: k % 2 ? SPRUCE : SPRUCE_DARK, snow: 0.86 + k * 0.03, rot: k * 0.9 + rnd() }));
  pushTier(p, n, c, 8.28, 10.1, 0.63, 6, SPRUCE, 0.31);
});
const spruceFar = () => build((p, n, c) => {
  pushTier(p, n, c, 0.92, 5.38, 2.43, 7, SPRUCE_DARK, 0);
  pushTier(p, n, c, 3.32, 7.65, 1.97, 6, SPRUCE, 0.63);
  pushTier(p, n, c, 5.98, 10.1, 1.28, 5, SPRUCE, 1.91);
});
/* a larch in winter: a straight tapering trunk to the top and whorls of bare drooping branches, airy: the snow behind shows through */
const larchNear = () => build((p, n, c) => {
  const rnd = seeded(11);
  pushPrism(p, n, c, -0.3, 10.6, 0.2, 5, BARK, 0.05);
  for (let k = 0; k < 8; k++) {
    const y = 1.8 + k * 1.05, L = 1.6 * (1 - k / 9) + 0.32, n5 = k < 4 ? 5 : k < 6 ? 4 : 3;
    for (let b = 0; b < n5; b++) pushLarchBranch(p, n, c, rnd, y + (rnd() - 0.5) * 0.55, k * 2.4 + (b + (rnd() - 0.5) * 0.5) / n5 * Math.PI * 2, L * (0.85 + 0.3 * rnd()), b % 2 ? LARCH_TWIG : LARCH, 0.72);
  }
  pushCone(p, n, c, 0, 9.58, 11.0, 0.19, 3, LARCH_TWIG, 0.68);
});
const larchFar = () => build((p, n, c) => {
  pushPrism(p, n, c, -0.3, 4.0, 0.16, 3, BARK);
  pushTier(p, n, c, 1.7, 5.86, 1.42, 4, LARCH_TWIG, 0, 0.87);
  pushTier(p, n, c, 4.19, 8.0, 1.12, 4, LARCH, 0.63, 0.86);
  pushTier(p, n, c, 6.62, 10.7, 0.75, 4, LARCH_TWIG, 1.18, 0.87);
});
function treeClose(kind, tints) {
  const { pos, nrm, col, frond } = closeTree(kind, { seeded, tints, bark: BARK });
  const g = build((p, n, c) => { for (const [to, from] of [[p, pos], [n, nrm], [c, col]]) for (const v of from) to.push(v); });
  g.setAttribute('aFrond', new THREE.Float32BufferAttribute(frond, 2));
  return g;
}
const spruceClose = () => treeClose('fir', [SPRUCE_DARK, SPRUCE]), larchClose = () => treeClose('larch', [LARCH, LARCH_TWIG]);
/** R7-D: the tree geometries (the look checks count their triangles). */
export const TREE_GEOMETRY = Object.freeze({ spruceClose, larchClose, spruceNear, spruceFar, larchNear, larchFar });

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 0.78 + 0.32 * Math.abs(Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 + x));
    pos.setXYZ(i, x * k * 1.15, y * k * 0.8, z * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const col = [];
  for (let i = 0; i < pos.count; i++) col.push(0.4, 0.37, 0.35, Math.max(0, n.getY(i) - 0.35) * 1.6);
  const ig = new THREE.InstancedBufferGeometry();
  ig.setAttribute('position', g.attributes.position);
  ig.setAttribute('normal', g.attributes.normal);
  ig.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  ig.setIndex(g.index);
  return ig;
}

/* ---------------- material ---------------- */
const SCATTER_VERTEX = `
      #ifdef FROND
      attribute vec2 aFrond; varying vec2 vFrond;
      #endif
      attribute vec4 color; attribute vec4 aInst; attribute float aSeed;
      varying vec4 vCol; varying vec3 vN; varying float vSeed; varying float vH; varying vec3 vW;
      #ifdef SWAP
      varying float vTree;
      #endif
      void main(){
        #ifdef SWAP
        vTree = distance(aInst.xz, cameraPosition.xz);
        #endif
        float a = aSeed * 6.2831;
        float c = cos(a), s = sin(a);
        vec3 p = position * aInst.w;
        #ifdef FROND
        vFrond = aFrond;
        #endif
        // A little wind lean on the leaders. The depth material uses this same vertex shader.
        p.xz *= 1.0 + smoothstep(0.9, 2.2, position.y) * (fract(aSeed * 8.13) - 0.4) * 0.32;
        p.x += max(position.y - 2.5, 0.0) * (aSeed - 0.5) * 0.13 * aInst.w;
        p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 n = normal; n.xz = mat2(c, -s, s, c) * n.xz;
        vec4 w = vec4(p + aInst.xyz, 1.0);
        vCol = color; vN = n; vSeed = aSeed; vH = position.y; vW = w.xyz;
        gl_Position = projectionMatrix * (viewMatrix * w);
      }`;
/** frond: 0 = plain geometry, 1 = fir boughs, 2 = bare larch boughs (tree-close.js). close = { value: m }: where the bough models give way to
 *  the plain ones; both are drawn in the band before it and share its pixels (a fine dither), so no tree changes shape in one frame. */
function scatterMaterial(env, cheap, frond = 0, close = null) {
  return new THREE.ShaderMaterial({
    uniforms: close ? { ...env.u, uClose: close } : env.u,
    defines: { ...(cheap && { CHEAP: 1 }), ...(frond && { FROND: frond }), ...(close && { SWAP: CLOSE_BAND.toFixed(1) }) },
    side: frond ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: frond > 0,
    vertexShader: SCATTER_VERTEX,
    fragmentShader: `
      #include <packing>
      ${SHADOW_GLSL}
      uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor; uniform float uFogDensity, uShadowOn; uniform sampler2D uShadow; uniform vec4 uShadowRect;
      uniform sampler2D uNoise;
      ${FOG_GLSL}
      varying vec4 vCol; varying vec3 vN; varying float vSeed; varying float vH; varying vec3 vW;
      #ifdef FROND
      ${FROND_GLSL}
      #endif
      #ifdef SWAP
      varying float vTree; uniform float uClose;
      #endif
      void main(){
        #ifdef SWAP
        {
          float plain = smoothstep(uClose - SWAP, uClose, vTree), k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          #ifdef FROND
          if (k < plain) discard;
          #else
          if (k >= plain) discard;
          #endif
        }
        #endif
        vec3 N = normalize(vN);
        vec4 tufts = texture2D(uNoise, (vW.xz + vW.y * vec2(-0.49, 0.76)) * 0.154) - 0.5;
        float cover = 1.0;
        #ifdef FROND
        vec2 leaf = frond(tufts);
        cover = leaf.x;
        if (cover < 0.04) discard;
        bool below = !gl_FrontFacing && vFrond.y >= 0.0;
        if (below) N = -N;
        else if (vFrond.y >= 0.0) N = normalize(N + vec3(tufts.r + tufts.b, 0.0, tufts.g - tufts.a) * 1.5);          // pillows of snow, not a flat sheet
        #endif
        float nl = dot(N, uSunDir);
        float vis = mix(1.0, texture2D(uShadow, (vW.xz - uShadowRect.xy) / uShadowRect.zw).r, uShadowOn);
        #ifndef CHEAP
        vis = min(vis, sunMapShadow(vW, N));
        #endif
        float lit = smoothstep(-0.15, 0.7, nl) * vis;
        lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.3);
        vec3 amb = mix(uAmbGround, uAmbSky, 0.5 + 0.5 * N.y) * (0.72 + 0.28 * smoothstep(0.0, 8.0, vH));     // darker deep inside / low in the crown
        vec3 base = vCol.rgb * (0.86 + 0.28 * vSeed);
        // A continuous depth of snow from shoulder to tip. Break the edge into small tufts in world space.
        float load = vCol.a + (fract(vSeed * 7.49) - 0.5) * 0.36;
        load += dot(tufts, vec4(0.20, 0.34, 0.48, 0.32)) * (0.72 + uAir.w * 0.12);
        base *= 1.0 + 0.27 * tufts.a;
        float snow = smoothstep(0.38, 0.57, load) * smoothstep(0.0, 0.24, vCol.a);
        #ifdef FROND
        // lumps of snow lie on the twigs, green shows between them and along the rim; from below only needles
        float green = smoothstep(0.5, 0.95, abs(vFrond.x) + tufts.b * 0.8) * step(0.0, vFrond.y);
        snow = below ? 0.0 : snow * (1.0 - green * (1.0 - 0.45 * leaf.y));
        if (vFrond.y >= 0.0) base *= (below ? 0.7 : 1.15) * (0.62 + 0.76 * leaf.y);
        #endif
        vec3 col = base * (amb * 0.76 + uSunColor * lit * 0.75) + vec3(0.028, 0.046, 0.074);
        #ifdef FROND
        col += base * amb * 0.28;          // light that comes through the thin fronds
        #endif
        vec3 fill = mix(vec3(0.55, 0.655, 0.815), vec3(0.78, 0.835, 0.92), uMilk);
        vec3 sun = mix(vec3(1.0, 0.99, 0.965), vec3(1.0, 0.856, 0.681), uAir.y);
        float mound = 0.71 + 0.15 * clamp(N.y, 0.0, 1.0) + 0.14 * smoothstep(0.46, 1.04, load);
        #ifndef CHEAP
          mound += dot(tufts.gba, vec3(0.08, 0.09, 0.04)) * (0.25 + 0.4 * uAir.w);
        #endif
        col = mix(col, mix(fill, sun, lit * uAir.z) * mound, snow);
        gl_FragColor = vec4(applyFog(col, vW, 0.0), cover);
      }`,
  });
}

/* Niddreg: a soft blue-grey blob under each near tree (and rock), stretched away from the sun, laid onto the slope. */
const BLOB_VERTEX = `
  attribute vec4 aInst; attribute vec3 aNrm;
  uniform vec3 uSunDir;
  varying vec2 vUv; varying float vDist;
  void main(){
    vec3 n = normalize(aNrm);
    vec2 away = -uSunDir.xz / max(length(uSunDir.xz), 1e-3);
    float stretch = 1.0 + 1.4 * (1.0 - smoothstep(0.1, 0.9, uSunDir.y));
    vec2 q = position.xz * aInst.w * 0.32;
    vec2 d2 = q + away * dot(q, away) * (stretch - 1.0) + away * aInst.w * 0.16 * stretch;
    vec3 p = aInst.xyz + vec3(d2.x, 0.12 - dot(d2, n.xz) / max(n.y, 0.25), d2.y);      // on the plane of the slope
    vUv = position.xz;
    vec4 mv = viewMatrix * vec4(p, 1.0); vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
function blobMaterial(env) {
  return new THREE.ShaderMaterial({
    uniforms: env.u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: BLOB_VERTEX,
    fragmentShader: `
      uniform float uOvercast;
      varying vec2 vUv; varying float vDist;
      void main(){
        float r = length(vUv);
        float a = (1.0 - smoothstep(0.35, 1.0, r)) * (0.3 - 0.2 * uOvercast) * (1.0 - smoothstep(60.0, 90.0, vDist));
        gl_FragColor = vec4(0.28, 0.34, 0.5, a);
      }`,
  });
}
function blobGeometry() {
  const g = new THREE.InstancedBufferGeometry();
  const pos = [], idx = [];
  const n = 10;
  pos.push(0, 0, 0);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a), 0, Math.sin(a)); idx.push(0, 1 + ((i + 1) % n), 1 + i); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function instanced(geometry, material, capacity) {
  const inst = new Float32Array(capacity * 4), seed = new Float32Array(capacity);
  geometry.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, inst, seed, capacity, count: 0 };
}

export function createScatterView({ scene, scatter, env, quality, normalAt }) {
  const closeAt = { value: quality.treeClose };
  const plain = (cheap, close) => scatterMaterial(env, cheap, 0, close ? closeAt : null);
  let material = plain(quality.cheapSnow, false), nearMaterial = quality.treeClose ? plain(quality.cheapSnow, true) : material;
  const depthMaterial = instancedDepthMaterial(SCATTER_VERTEX);
  const cap = 26000;
  const sets = {
    spruceNear: instanced(spruceNear(!quality.cheapSnow), nearMaterial, 6000), spruceFar: instanced(spruceFar(), material, cap),
    spruceClose: instanced(spruceClose(), scatterMaterial(env, false, 1, closeAt), 400), larchClose: instanced(larchClose(), scatterMaterial(env, false, 2, closeAt), 400),
    larchNear: instanced(larchNear(), nearMaterial, 4000), larchFar: instanced(larchFar(), material, cap),
    rocks: instanced(rockGeometry(), material, 4000),
  };
  for (const k of ['spruceClose', 'larchClose', 'spruceNear', 'larchNear', 'rocks', 'spruceFar', 'larchFar']) { sets[k].mesh.castShadow = true; sets[k].mesh.customDepthMaterial = depthMaterial; }
  for (const [k, st] of Object.entries(sets)) st.mesh.name = `ski-${k}`;          // R7-D: named (the look checks find each kind)
  // blob shadows (Niddreg only)
  const blobGeo = blobGeometry();
  const BLOB_CAP = 3000;
  const blobInst = new Float32Array(BLOB_CAP * 4), blobNrm = new Float32Array(BLOB_CAP * 3);
  blobGeo.setAttribute('aInst', new THREE.InstancedBufferAttribute(blobInst, 4).setUsage(THREE.DynamicDrawUsage));
  blobGeo.setAttribute('aNrm', new THREE.InstancedBufferAttribute(blobNrm, 3).setUsage(THREE.DynamicDrawUsage));
  blobGeo.instanceCount = 0;
  const blobs = new THREE.Mesh(blobGeo, blobMaterial(env));
  blobs.frustumCulled = false; blobs.renderOrder = 2; blobs.name = 'ski-blobs';
  const group = new THREE.Group();
  group.name = 'ski-scatter';
  for (const s of Object.values(sets)) group.add(s.mesh);
  group.add(blobs);
  scene.add(group);
  const nrm = { x: 0, y: 1, z: 0 };
  let last = { x: 1e9, z: 1e9 }, lastSplit = last;
  const nearTrees = { spruce: [], larch: [] };          // x, y, z, scale, seed of every tree within treeNear: splitClose deals them out
  let q = quality;
  const stats = { trees: 0, near: 0, rocks: 0 };

  function put(set, x, y, z, scale, seed) {
    if (set.count >= set.capacity) return;
    const i = set.count++;
    set.inst[i * 4] = x; set.inst[i * 4 + 1] = y; set.inst[i * 4 + 2] = z; set.inst[i * 4 + 3] = scale; set.seed[i] = seed;
  }
  function commit(set) {
    const g = set.mesh.geometry;
    g.instanceCount = set.count;
    const a = g.getAttribute('aInst'), b = g.getAttribute('aSeed');
    a.clearUpdateRanges ? a.clearUpdateRanges() : null;
    a.needsUpdate = true; b.needsUpdate = true;
  }

  /** The trees within treeClose get the frond models, the other near ones the plain models (Niddreg: treeClose 0). */
  function splitClose(px, pz) {
    const c2 = q.treeClose ? (q.treeClose + CLOSE_STEP) ** 2 : 0, in2 = Math.max(0, q.treeClose - CLOSE_BAND - CLOSE_STEP) ** 2;
    for (const [kind, list] of Object.entries(nearTrees)) {
      const close = sets[kind + 'Close'], near = sets[kind + 'Near'];
      close.count = near.count = 0;
      for (let i = 0; i < list.length; i += 5) {
        const dx = list[i] - px, dz = list[i + 2] - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < c2) put(close, list[i], list[i + 1], list[i + 2], list[i + 3], list[i + 4]);
        if (d2 >= in2) put(near, list[i], list[i + 1], list[i + 2], list[i + 3], list[i + 4]);
      }
      commit(close); commit(near);
      close.mesh.visible = close.count > 0;
    }
    lastSplit = { x: px, z: pz };
  }

  const pending = [];
  const pendingKeys = new Set();
  let dirty = false, sinceRebuild = 0;
  /** Only blocks that are already generated are drawn; missing ones are queued and generated within a time budget per frame. */
  const ready = (bx, bz) => {
    if (scatter.has(bx, bz)) return true;
    const k = bx + ',' + bz;
    if (!pendingKeys.has(k)) { pendingKeys.add(k); pending.push([bx, bz]); }
    return false;
  };

  function rebuild(px, pz) {
    for (const s of Object.values(sets)) s.count = 0;
    nearTrees.spruce.length = nearTrees.larch.length = 0;
    pending.length = 0; pendingKeys.clear();
    const R = q.treeRadius, near2 = q.treeNear * q.treeNear, R2 = R * R;
    const b0x = Math.floor((px - R) / BLOCK), b1x = Math.floor((px + R) / BLOCK);
    const b0z = Math.floor((pz - R) / BLOCK), b1z = Math.floor((pz + R) / BLOCK);
    for (let bz = b0z; bz <= b1z; bz++) {
      for (let bx = b0x; bx <= b1x; bx++) {
        const cx = Math.max(bx * BLOCK, Math.min(px, (bx + 1) * BLOCK)) - px, cz = Math.max(bz * BLOCK, Math.min(pz, (bz + 1) * BLOCK)) - pz;
        if (cx * cx + cz * cz > R2) continue;
        if (!ready(bx, bz)) continue;
        const t = scatter.treeBlock(bx, bz);
        for (let i = 0; i < t.length; i += 6) {
          if (t[i + 5] > q.treeDensity) continue;
          const dx = t[i] - px, dz = t[i + 2] - pz, d2 = dx * dx + dz * dz;
          if (d2 > R2) continue;
          const larch = t[i + 4] > 0.5;
          if (d2 < near2) nearTrees[larch ? 'larch' : 'spruce'].push(t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 5]);
          else put(larch ? sets.larchFar : sets.spruceFar, t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 5]);
        }
      }
    }
    const RR = q.rockRadius, RR2 = RR * RR;
    for (let bz = Math.floor((pz - RR) / BLOCK); bz <= Math.floor((pz + RR) / BLOCK); bz++) {
      for (let bx = Math.floor((px - RR) / BLOCK); bx <= Math.floor((px + RR) / BLOCK); bx++) {
        if (!ready(bx, bz)) continue;
        const r = scatter.rockBlock(bx, bz);
        for (let i = 0; i < r.length; i += 5) {
          const dx = r[i] - px, dz = r[i + 2] - pz;
          if (dx * dx + dz * dz < RR2) put(sets.rocks, r[i], r[i + 1], r[i + 2], r[i + 3], r[i + 4]);
        }
      }
    }
    for (const s of Object.values(sets)) commit(s);
    splitClose(px, pz);
    // blobs under the near trees and rocks (Niddreg: there is no shadow map)
    let nb = 0;
    if (q.cheapSnow && normalAt) {
      for (const set of [sets.spruceNear, sets.larchNear, sets.rocks]) {
        const rock = set === sets.rocks;
        for (let i = 0; i < set.count && nb < BLOB_CAP; i++) {
          const x = set.inst[i * 4], z = set.inst[i * 4 + 2];
          const dx = x - px, dz = z - pz;
          if (dx * dx + dz * dz > 85 * 85) continue;
          normalAt(x, z, nrm);
          blobInst[nb * 4] = x; blobInst[nb * 4 + 1] = set.inst[i * 4 + 1] + (rock ? 0 : 0.25); blobInst[nb * 4 + 2] = z; blobInst[nb * 4 + 3] = set.inst[i * 4 + 3] * (rock ? 2.2 : 9);
          blobNrm[nb * 3] = nrm.x; blobNrm[nb * 3 + 1] = nrm.y; blobNrm[nb * 3 + 2] = nrm.z;
          nb++;
        }
      }
    }
    blobGeo.instanceCount = nb;
    blobGeo.getAttribute('aInst').needsUpdate = true; blobGeo.getAttribute('aNrm').needsUpdate = true;
    blobs.visible = nb > 0;
    stats.near = (nearTrees.spruce.length + nearTrees.larch.length) / 5;
    stats.trees = stats.near + sets.spruceFar.count + sets.larchFar.count;
    stats.rocks = sets.rocks.count;
    last = { x: px, z: pz };
  }

  // Reuse the visible near instances. Only the most heavily laden firs shed, and only on a close pass.
  function nearBough(x, y, z) {
    const { count, inst, seed } = sets.spruceClose;          // Héich only (spray.js), where every fir this near is a close one
    for (let i = 0; i < count; i++) {
      const j = i * 4, dx = x - inst[j], dz = z - inst[j + 2], scale = inst[j + 3];
      const d2 = dx * dx + dz * dz;
      if (d2 > 8 * scale * scale || d2 < 0.5 || seed[i] * 7.49 % 1 < 0.71) continue;
      const h = inst[j + 1] + 1.84 * scale;
      if (h < y + 0.8 || h > y + 3.7) continue;
      const f = scale * 1.85 / Math.sqrt(d2);
      return { x: inst[j] + dx * f, y: h, z: inst[j + 2] + dz * f };
    }
    return null;
  }

  return {
    group, stats, nearBough,
    /** budgetMs: wall-clock time for generating missing blocks this frame (Infinity on the loading screen). */
    update(px, pz, force = false, budgetMs = 2.5, dt = 0.016) {
      sinceRebuild += dt;
      if (force || Math.hypot(px - last.x, pz - last.z) > REBUILD) rebuild(px, pz);
      else if (q.treeClose && Math.hypot(px - lastSplit.x, pz - lastSplit.z) > CLOSE_STEP) splitClose(px, pz);
      if (!pending.length) return;
      const t0 = performance.now();
      // nearest first
      pending.sort((a, b) => Math.hypot(a[0] * BLOCK + 40 - px, a[1] * BLOCK + 40 - pz) - Math.hypot(b[0] * BLOCK + 40 - px, b[1] * BLOCK + 40 - pz));
      while (pending.length && performance.now() - t0 < budgetMs) { const [bx, bz] = pending.shift(); scatter.treeBlock(bx, bz); scatter.rockBlock(bx, bz); dirty = true; }
      if (dirty && (!pending.length || sinceRebuild > 0.6)) { dirty = false; sinceRebuild = 0; rebuild(px, pz); }
    },
    pending: () => pending.length,
    setQuality(next) {
      closeAt.value = next.treeClose;
      if (next.cheapSnow !== q.cheapSnow || !next.treeClose !== !q.treeClose) {
        material.dispose(); nearMaterial.dispose();
        material = plain(next.cheapSnow, false); nearMaterial = next.treeClose ? plain(next.cheapSnow, true) : material;
        for (const [k, st] of Object.entries(sets)) if (!k.endsWith('Close')) st.mesh.material = k.endsWith('Near') ? nearMaterial : material;
        const mesh = sets.spruceNear.mesh, old = mesh.geometry;
        mesh.geometry = spruceNear(!next.cheapSnow);
        mesh.geometry.setAttribute('aInst', old.getAttribute('aInst'));
        mesh.geometry.setAttribute('aSeed', old.getAttribute('aSeed'));
        mesh.geometry.instanceCount = old.instanceCount;
        old.dispose();
      }
      q = next; last = { x: 1e9, z: 1e9 };
    },
    invalidate(rect) {
      // Distant height tiles cannot change any tree or rock in this instance buffer.
      // Include the whole outer block since the generator evicts it as a unit.
      const r = Math.max(q.treeRadius, q.rockRadius) + BLOCK;
      if (rect && (last.x + r < rect[0] || last.z + r < rect[1] || last.x - r > rect[2] || last.z - r > rect[3])) return;
      last = { x: 1e9, z: 1e9 };
    },
  };
}
