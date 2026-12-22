/* The island behind the beach: jungle hills, a headland with cliffs that runs out into the sea ahead of the rider, mountains in the haze, palms and
 * a few huts on the sand. Original, stylised shapes, painted by height and steepness; lit and hazed by the same env uniforms as the sky and the water. */
import { SKY_GLSL, SKY_MAP_SCALE } from './env.js';
import { WAVE } from './config.js';
import { SEA_RECT } from './textures.js';
import { mulberry32, vnoise, fbm, lerp, clamp, sstep } from './noise.js';
import { seabedY } from './ocean.js';

const THREE = window.THREE;
const AREA = Object.freeze({ x0: -1100, x1: 1900, z0: -1050, z1: 60 });
const HEAD = Object.freeze({ ax: 600, az: -560, bx: 830, bz: -70, h: 104, w: 105 });     // the headland: from the hills to its tip, height, half width
const STACKS = [[905, -8, 34, 20], [868, 28, 16, 13]];            // rocks off the tip: x, z, height, radius
const HUTS = [[-64, -283, 0.5], [-38, -290, -0.2], [96, -286, 0.3], [262, -289, 0.1]];

const ridged = (x, z, octaves = 4) => { let sum = 0, amp = 0.55, f = 1; for (let i = 0; i < octaves; i++) { const n = 1 - Math.abs(vnoise(x * f + i * 31.7, z * f - i * 12.3) * 2 - 1); sum += n * n * amp; amp *= 0.48; f *= 2.1; } return sum; };

/** Height of the land (m) and how much of it is bare cliff. */
function landAt(x, z) {
  const beach = Math.max(-7, Math.min(5, (WAVE.beachZ - z) * 0.075 - 0.9));
  const inland = sstep(-318, -760, z), wide = sstep(-1100, -640, x);
  let y = beach + sstep(-296, -330, z) * 5 * wide + inland * wide * (26 + 210 * ridged(x * 0.0036 + 3, z * 0.0036) * lerp(0.62, 1.15, sstep(-200, 800, x)));
  y += sstep(-300, -420, z) * wide * 34 * ridged(x * 0.011, z * 0.011);
  // mountains far off, past the headland
  const far = sstep(880, 1350, x) * sstep(40, -420, z);
  if (far > 0) y += far * (60 + 430 * ridged(x * 0.0021 + 7.3, z * 0.0021 + 1.9, 3));
  // the headland: a long back with steep flanks that drops into the sea
  const ex = HEAD.bx - HEAD.ax, ez = HEAD.bz - HEAD.az, t = clamp(((x - HEAD.ax) * ex + (z - HEAD.az) * ez) / (ex * ex + ez * ez), 0, 1);
  const d = Math.hypot(x - HEAD.ax - ex * t, z - HEAD.az - ez * t), rough = fbm(x * 0.016, z * 0.016, 3);
  const w = HEAD.w * lerp(1.25, 0.62, t) * (0.62 + rough * 0.8);
  const back = HEAD.h * lerp(1.15, 0.6, t * t) * (0.72 + 0.55 * ridged(x * 0.008 + 5, z * 0.008));
  const k = sstep(w, w * 0.52, d), headY = back * k * (0.72 + 0.28 * sstep(w * 0.6, 0, d)) - 7 * (1 - k);
  let cliff = headY > y ? 1 : 0;
  y = Math.max(y, headY);
  for (const [sx, sz, h, r] of STACKS) { const s = h * sstep(r * 1.25, r * 0.45, Math.hypot(x - sx, z - sz)) - 5; if (s > y) { y = s; cliff = 1; } }
  return { y, cliff };
}

const SAND = [0.62, 0.5, 0.33], GRASS = [0.2, 0.29, 0.07], JUNGLE = [0.045, 0.13, 0.04], JUNGLE2 = [0.1, 0.19, 0.045], ROCK = [0.21, 0.15, 0.1], ROCK2 = [0.105, 0.085, 0.07];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function landGeometry(step) {
  const nx = Math.round((AREA.x1 - AREA.x0) / step) + 1, nz = Math.round((AREA.z1 - AREA.z0) / step) + 1, n = nx * nz;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), rock = new Float32Array(n), cliff = new Uint8Array(n), index = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = AREA.x0 + i * step, z = AREA.z0 + j * step, p = landAt(x, z);
    pos.set([x, p.y, z], k * 3); cliff[k] = p.cliff;
  }
  const Y = (i, j) => pos[(clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)) * 3 + 1];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
    const slope = Math.hypot(Y(i + 1, j) - Y(i - 1, j), Y(i, j + 1) - Y(i, j - 1)) / (2 * step);
    const hollow = (Y(i + 1, j) + Y(i - 1, j) + Y(i, j + 1) + Y(i, j - 1)) / 4 - y, n1 = vnoise(x * 0.013, z * 0.013), n2 = vnoise(x * 0.05, z * 0.05);
    let c = mix3(JUNGLE, JUNGLE2, sstep(0.35, 0.75, n1 * 0.6 + n2 * 0.4));
    c = mix3(c, GRASS, Math.max(sstep(0.62, 0.85, n1) * 0.7, sstep(14, 6, y)) * (1 - sstep(0.5, 0.9, slope)));
    const bare = clamp(sstep(cliff[k] ? 0.6 : 1.2, cliff[k] ? 1.1 : 2.1, slope + (n2 - 0.5) * 0.4) + (cliff[k] ? sstep(16, 5, y) : 0), 0, 1);
    c = mix3(c, mix3(ROCK, ROCK2, sstep(0.3, 0.7, n2)), bare);
    if (!cliff[k]) c = mix3(c, SAND, sstep(9, 5, y + n2 * 3));
    const ao = 1 - clamp(hollow / step * 1.6, -0.25, 0.55);             // valleys darker, ridges lighter
    col.set([c[0] * ao, c[1] * ao, c[2] * ao], k * 3); rock[k] = bare;
    if (i < nx - 1 && j < nz - 1) {
      const a = k, b = k + 1, d = k + nx, e = d + 1, top = Math.max(Y(i, j), Y(i + 1, j), Y(i, j + 1), Y(i + 1, j + 1));
      if (top > -1.5) index.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aRock', new THREE.BufferAttribute(rock, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const VS = /* glsl */`
#ifdef LAND
attribute float aRock;
#endif
varying vec3 vWorld; varying vec3 vN; varying vec3 vCol; varying float vRock; uniform float uTime; uniform float uWind;
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = normal;
  vRock = 0.0;
  #ifdef LAND
  vRock = aRock;
  #endif
  #ifdef USE_INSTANCING
  p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  float sway = position.y * position.y * 0.0035 * uWind;                       // palms bend with the wind
  p.x += sway * (0.6 + sin(uTime * 1.3 + instanceMatrix[3].x)); p.z += sway * 0.5 * sin(uTime * 1.7 + position.x + instanceMatrix[3].x);
  #endif
  vec4 wp = modelMatrix * p; vWorld = wp.xyz; vN = n; vCol = color;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FS = /* glsl */`
varying vec3 vWorld; varying vec3 vN; varying vec3 vCol; varying float vRock;
${SKY_GLSL}
void main() {
  vec3 N = normalize(vN), L = normalize(uSunDir), V = cameraPosition - vWorld; float dist = length(V); V /= dist;
  vec3 alb = vCol, sunL = uSunColor * (1.0 - uCloudCover * 0.65);
  #ifdef LAND
  // tree crowns, and layers in the bare rock
  vec2 q = vec2(vWorld.x + vWorld.y * 0.4, vWorld.z + vWorld.y * 0.9);
  vec4 t1 = texture2D(uCloudTex, q * 0.021), t2 = texture2D(uCloudTex, q * 0.007 + 0.3);
  float crowns = (t1.r - 0.5) * 1.1 + (t2.g - 0.5) * 0.7, layers = texture2D(uCloudTex, vec2((vWorld.x + vWorld.z) * 0.004, vWorld.y * 0.03)).r - 0.5;
  float near = 1.0 - 0.75 * smoothstep(450.0, 1300.0, dist);          // far off the detail would only flicker
  alb *= 1.0 + near * mix(crowns * 1.5, layers * 1.3 + crowns * 0.9, vRock);
  N = normalize(N + vec3(t1.r - 0.5, 0.0, t1.g - 0.5) * 0.9 * near);
  #else
  if (!gl_FrontFacing) N = -N;
  #endif
  float nd = dot(N, L), wrap = max(0.0, nd * 0.75 + 0.25);
  vec3 col = alb * (sunL * wrap * 0.75 + (uZenith * (0.55 + 0.35 * N.y) + uHorizon * 0.4) * uAmbient * 0.75);
  #ifndef LAND
  col += alb * sunL * pow(max(dot(-V, L), 0.0), 3.0) * 0.5;                     // leaves let the light through
  #endif
  #ifdef LAND
  // the sea breaks white at the foot of the cliffs
  float surge = texture2D(uCloudTex, vWorld.xz * 0.02 + vec2(uTime * 0.012, 0.0)).r;
  col = mix(col, (sunL * 0.3 + uHorizon * 0.6 * uAmbient) * 0.95, vRock * smoothstep(1.0, 0.0, vWorld.y - surge * 5.0 * (0.7 + 0.3 * sin(uTime * 0.7 + vWorld.x * 0.05))) * 0.85);
  #endif
  // the air between: hills behind hills go pale and take the colour of the sky behind them, its clouds included (blurred)
  vec3 dir = normalize(vec3(-V.x, max(-V.y, 0.03), -V.z));
  vec4 cloud = textureLod(uSkyMap, dir.xz / (1.0 + dir.y) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5, 5.0);
  vec3 behind = skyBase(dir) * (1.0 - cloud.a) + cloud.rgb * cloud.rgb * 4.0;
  col = mix(col, mix(uFogColor, behind, 0.8), 1.0 - exp(-dist * (0.6 + dist * 0.0007) * uFogDensity));
  if (uUnder > 0.5) col = mix(col, waterHaze(-V), 1.0 - exp(-dist * 0.07));       // (from under the water it was a white line)
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Collects triangles with one colour each into a geometry. */
function shapes() {
  const pos = [], col = [];
  const tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(...k); };
  return {
    tri, quad(a, b, c, d, k) { tri(a, b, c, k); tri(a, c, d, k); },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
  };
}

function palmGeometry(rnd, detail) {
  const S = shapes(), h = 11 + rnd() * 5, lean = 1 + rnd() * 2.6, ring = 5, segs = 6;
  const at = (t, a) => { const r = 0.24 - 0.12 * t + (t === 0 ? 0.14 : 0); return [lean * t * t + Math.cos(a) * r, h * t, Math.sin(a) * r]; };
  for (let i = 0; i < segs; i++) for (let j = 0; j < ring; j++) {
    const a = j / ring * 6.2832, b = (j + 1) / ring * 6.2832, k = 0.85 + 0.3 * (i % 2);
    S.quad(at(i / segs, a), at((i + 1) / segs, a), at((i + 1) / segs, b), at(i / segs, b), [0.2 * k, 0.145 * k, 0.095 * k]);
  }
  // fronds: a rib that rises and hangs over, leaflets along it (the zigzag edge), folded down like a roof
  const fronds = detail > 6 ? 13 : 9;
  for (let f = 0; f < fronds; f++) {
    const az = f / fronds * 6.2832 * 2.0 + rnd() * 0.5, up = f < fronds * 0.4 ? 1.5 + rnd() * 0.6 : 0.2 + rnd() * 0.7, len = 4.4 + rnd() * 1.3, ca = Math.cos(az), sa = Math.sin(az);
    const green = [0.09 + rnd() * 0.06, 0.22 + rnd() * 0.08, 0.035], dry = f === fronds - 1 ? [0.3, 0.22, 0.09] : green;
    const rib = (t) => [lean + ca * len * t * (1 - 0.18 * t), h + up * t * 2.2 - (3.4 + up * 0.5) * t * t, sa * len * t * (1 - 0.18 * t)];
    const edge = (t, side, wide) => { const c = rib(Math.min(1, t + 0.05)), w = 1.2 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * t)) * wide + 0.04; return [c[0] - sa * w * side, c[1] - w * 0.55, c[2] + ca * w * side]; };
    for (let i = 0; i < detail; i++) for (const side of [-1, 1]) {
      const t0 = i / detail, t1 = (i + 1) / detail, k = side > 0 ? dry : dry.map((v) => v * 0.8);
      S.tri(rib(t0), rib(t1), edge(t0 + 0.5 / detail, side, 1), k);
      S.tri(rib(t1), edge(t1, side, 0.62), edge(t0 + 0.5 / detail, side, 1), k);
    }
  }
  return S.geometry();
}

function shrubGeometry(rnd) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 0.75 + vnoise(x * 3 + 9, z * 3 + y * 5) * 0.6, k = 0.7 + 0.5 * y;
    p.setXYZ(i, x * r, Math.max(-0.2, y * r * 0.75), z * r);
    col.set([0.085 * k, 0.17 * k, 0.045 * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** A beach hut on stilts with a thatched roof. */
function hutGeometry() {
  const S = shapes(), wood = [0.24, 0.15, 0.085], dark = [0.05, 0.035, 0.03], thatch = [0.36, 0.26, 0.12], thatch2 = [0.27, 0.19, 0.09];
  const box = (x, y, z, w, h, d, k) => {
    const c = (i, j, l) => [x + w * (i - 0.5), y + h * j, z + d * (l - 0.5)];
    S.quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1), k); S.quad(c(1, 0, 0), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), k);
    S.quad(c(1, 0, 1), c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), k); S.quad(c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0), k); S.quad(c(0, 1, 1), c(1, 1, 1), c(1, 1, 0), c(0, 1, 0), k);
  };
  for (const x of [-3, 3]) for (const z of [-2.2, 3.4]) box(x, -1.5, z, 0.25, 5.2, 0.25, wood);
  box(0, 0.7, 0.5, 6.8, 0.22, 6.6, wood); box(0, 0.9, -0.6, 5.6, 2.7, 3.8, [0.33, 0.22, 0.13]); box(0.4, 1.0, 1.32, 1.3, 2.1, 0.06, dark); box(-1.7, 1.8, 1.32, 1, 0.9, 0.06, dark);
  const r = (x, y, z) => [x, y, z];
  S.quad(r(-4.4, 3.2, 4.6), r(4.4, 3.2, 4.6), r(2.4, 6.3, 0.4), r(-2.4, 6.3, 0.4), thatch); S.quad(r(4.4, 3.2, -3.6), r(-4.4, 3.2, -3.6), r(-2.4, 6.3, 0.4), r(2.4, 6.3, 0.4), thatch2);
  S.tri(r(4.4, 3.2, 4.6), r(4.4, 3.2, -3.6), r(2.4, 6.3, 0.4), thatch2); S.tri(r(-4.4, 3.2, -3.6), r(-4.4, 3.2, 4.6), r(-2.4, 6.3, 0.4), thatch2);
  return S.geometry();
}

export function createCoast({ scene, env, quality }) {
  const rnd = mulberry32(31), group = new THREE.Group(), isLow = quality.cols < 100;
  const material = (defines) => new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: VS, fragmentShader: FS, vertexColors: true, fog: false, defines, side: defines.LAND ? THREE.FrontSide : THREE.DoubleSide });
  const land = new THREE.Mesh(landGeometry(isLow ? 28 : 15), material({ LAND: 1 }));
  group.add(land);
  const plants = material({});
  const groundY = (x, z) => (x > SEA_RECT.x + 6 && x < SEA_RECT.x + SEA_RECT.w - 6 && z > SEA_RECT.z + 6 ? Math.max(seabedY(x, z), landAt(x, z).y) : landAt(x, z).y);
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const scatter = (geo, count, place) => {
    const mesh = new THREE.InstancedMesh(geo, plants, count);
    for (let i = 0; i < count; i++) {
      const { x, z, s, sy = s } = place(i);
      mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, groundY(x, z) - 0.25, z), q.setFromEuler(e.set(0, rnd() * 6.283, 0)), new THREE.Vector3(s, sy, s)));
    }
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  // palms stand in groups along the edge of the sand, some lean out over the beach
  const clumps = Array.from({ length: isLow ? 13 : 22 }, () => [-430 + rnd() * 980, -272 - rnd() * 26]);
  const palmAt = (i) => { const c = clumps[i % clumps.length]; return { x: c[0] + (rnd() - 0.5) * 34, z: Math.min(-264, c[1] + (rnd() - 0.5) * 22), s: 1.15 + rnd() * 0.85 }; };
  for (let v = 0; v < 3; v++) scatter(palmGeometry(rnd, quality.plants < 0.5 ? 4 : quality.plants < 1 ? 6 : 9), Math.round(34 * quality.plants), (i) => palmAt(i * 3 + v));
  scatter(shrubGeometry(rnd), Math.round(190 * quality.plants * quality.plants), () => { const s = 1.6 + rnd() * 3.4; return { x: -440 + rnd() * 1000, z: -284 - rnd() * 40, s, sy: s * (0.7 + rnd() * 0.5) }; });
  const hut = hutGeometry();
  for (const [x, z, turn] of HUTS) { const m = new THREE.Mesh(hut, plants); m.position.set(x, groundY(x, z) + 0.6, z); m.rotation.y = turn; group.add(m); }
  scene.add(group);
  return { group };
}
