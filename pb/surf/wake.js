/* What the board does to the water. The track: the cut and the foam it leaves behind, painted from above into a small map that the water shader
 * reads, so it lies on the water exactly, up the face too (a ribbon of its own floated over the face or stood up as a blade). The fan: the
 * sheet of water a rail throws up in a turn: a ribbon of slices that fly on their own arcs, tearing into threads and drops. */
import { WAVE } from './config.js';
import { SKY_GLSL } from './env.js';

const THREE = window.THREE;
const TRACK_M = 46;                // m: the side of the map
const TRACK_LIFE = 4.2;            // s
const FAN_LIFE = 0.85;             // s
const FAN_ROWS = 7;                // points from the rail to the top of a slice
const FAN_STEP = 0.02;             // s between two slices
const GRAVITY = 9.81;

const TRACK_VS = /* glsl */`
attribute vec4 aWake; varying vec4 vWake; uniform vec4 uTrailRect;
void main() { vWake = aWake; gl_Position = vec4((position.xz - uTrailRect.xy) * uTrailRect.z * 2.0 - 1.0, 0.0, 1.0); }`;
// r = foam, g = the cut the fins leave
const TRACK_FS = /* glsl */`
varying vec4 vWake;              // across (-1..1), age (0..1), shown (0..1), how hard the board turned (0..1)
void main() {
  float across = abs(vWake.x), age = vWake.y;
  float railAt = 0.42 + 0.2 * age, rail = 1.0 - smoothstep(0.05, 0.22 + 0.32 * age + 1.2 * fwidth(vWake.x), abs(across - railAt));      // (never thinner than the map's dots, or the line falls apart into crumbs)
  float churn = (1.0 - smoothstep(0.35, 0.95, across)) * (0.3 + 0.4 * vWake.w) * smoothstep(0.0, 0.12, age);
  float foam = max(rail * (0.72 + 0.28 * vWake.w), churn) * pow(1.0 - age, 0.8) * smoothstep(1.0, 0.8, across) * smoothstep(0.006, 0.03, age);     // (it starts behind the back foot)
  float cut = (1.0 - smoothstep(0.05, 0.24, across)) * (1.0 - smoothstep(0.05, 0.6, age));
  gl_FragColor = vec4(foam, cut, 0.0, 1.0) * vWake.z;
}`;

export function createTrack({ renderer, env, quality }) {
  const n = quality.wakeN, size = quality.trackMap;
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const rect = env.uniforms.uTrailRect.value;
  env.uniforms.uTrail.value = rt.texture;
  const pos = new Float32Array(n * 6), attr = new Float32Array(n * 8), index = [];
  for (let i = 0; i < n - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aWake = new THREE.BufferAttribute(attr, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aWake', aWake); geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({ uniforms: { uTrailRect: env.uniforms.uTrailRect }, vertexShader: TRACK_VS, fragmentShader: TRACK_FS, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const clearWas = new THREE.Color();
  let points = [], frame = 0;
  return {
    /** The board is on the water at (x, z) at time t; turning = 0..1. z is height + z, as the water shader's w: by z alone one dot of the map would cover the whole height of a steep face. */
    add(x, z, t, turning) {
      const last = points[points.length - 1], moved = last ? Math.hypot(x - last.x, z - last.z) : 0;
      if (last && moved < 0.28) return;
      const isNew = !last || moved > 3 || t - last.t > 0.4;                   // he was in the air: no line from there to here
      if (last && isNew) last.end = true;
      points.push({ x, z, t, turning, end: isNew });
      if (points.length > n) points.shift();
    },
    clear() { points = []; rect.w = 0; },
    update(t) {
      points = points.filter((p) => t - p.t < TRACK_LIFE);
      const m = points.length;
      if (m < 2) { rect.w = 0; return; }
      if (rect.w && frame++ % quality.trackEvery) return;                   // it lies still on the water: a new picture every few frames will do
      const head = points[m - 1], tail = points[0], texel = TRACK_M / size;
      const mid = (a, b) => a + Math.max(-TRACK_M * 0.42, Math.min(TRACK_M * 0.42, (b - a) / 2)) - TRACK_M / 2;       // the board always inside, the oldest part cut off
      rect.set(Math.round(mid(head.x, tail.x) / texel) * texel, Math.round(mid(head.z, tail.z) / texel) * texel, 1 / TRACK_M, 1);
      for (let i = 0; i < n; i++) {
        const p = points[Math.min(i, m - 1)], q = points[Math.min(m - 1, i + 1)], o = points[Math.max(0, Math.min(i, m - 1) - 1)];
        const l = Math.hypot(q.x - o.x, q.z - o.z) || 1, tx = (q.x - o.x) / l, tz = (q.z - o.z) / l;
        const age = (t - p.t) / TRACK_LIFE, w = (0.4 + 0.26 * p.turning) * (1 + age * 1.5);
        for (let k = 0; k < 2; k++) {
          const side = k * 2 - 1, v = i * 2 + k;
          pos[v * 3] = p.x - tz * w * side; pos[v * 3 + 2] = p.z + tx * w * side;
          attr[v * 4] = side; attr[v * 4 + 1] = age; attr[v * 4 + 2] = p.end ? 0 : 1; attr[v * 4 + 3] = p.turning;
        }
      }
      aPos.needsUpdate = true; aWake.needsUpdate = true;
      const before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      renderer.getClearColor(clearWas);
      renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(true, false, false);
      const auto = renderer.autoClear; renderer.autoClear = false;
      renderer.render(scene, cam);
      renderer.autoClear = auto; renderer.setRenderTarget(before); renderer.setClearColor(clearWas, alpha);
    },
  };
}

const FAN_VS = /* glsl */`
attribute vec4 aFan; varying vec4 vFan; varying vec3 vWorld;
void main() { vFan = aFan; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FAN_FS = /* glsl */`
varying vec4 vFan;               // from the rail (0) to the top (1), age (0..1), strength (0..1), a seed that runs along the sheet
varying vec3 vWorld;
${SKY_GLSL}
void main() {
  float u = vFan.x, age = vFan.y, k = vFan.z;
  if (k < 0.01) discard;
  // threads of water that fly outwards: they are drawn long, then break up
  float n1 = texture2D(uCloudTex, vec2(vFan.w * 0.21 + u * 0.14, u * (0.16 + 0.4 * age) - age * 0.22)).g, n2 = texture2D(uCloudTex, vec2(vFan.w * 0.4 + u * 0.3, u * 0.5 - age * 0.5)).a;
  float cover = (0.34 + 0.5 * min(1.0, k * 1.2)) * (1.0 - 0.55 * age) * (1.0 - 0.5 * u);
  float body = n1 * 0.62 + n2 * 0.5;
  float a = smoothstep(1.0 - cover, 1.42 - cover, body) * min(1.0, 0.35 + k * 1.4);
  a = max(a, 0.3 * k * (1.0 - u) * max(0.0, 1.0 - age * 2.5));     // the clear film between the threads
  a *= smoothstep(0.0, 0.05 + 0.9 * age, u + (n2 - 0.35) * 0.5 * smoothstep(0.0, 0.2, age));      // it lets go of the water from below, torn (cut straight it hangs there like a lace curtain)
  a *= smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.55, 1.0, age)) * (1.0 - smoothstep(0.72, 1.0, u));
  vec3 V = cameraPosition - vWorld; float d = length(V); V /= d;
  a *= smoothstep(1.3, 3.2, d);                          // not a white wall right at the lens
  if (a < 0.012) discard;
  vec3 L = normalize(uSunDir), sunL = uSunColor * (0.3 + 0.7 * clamp(L.y, 0.0, 1.0)) * (1.0 - uCloudCover * 0.6), ambL = (uZenith * 0.7 + uHorizon * 0.5) * uAmbient;
  float fwd = pow(max(dot(-V, L), 0.0), 5.0);
  // thin water is clear and green-blue, the torn edge white
  vec3 col = mix(vec3(0.42, 0.8, 0.84), vec3(0.94, 0.98, 1.0), smoothstep(0.15, 0.75, a + (n2 - 0.5) * 0.9)) * (sunL * (0.3 + 0.25 * n1) + ambL * 0.85) + sunL * fwd * 0.8;
  col = applyFog(col, d, -V);
  gl_FragColor = vec4(col, a * 0.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createFan({ scene, env, quality }) {
  const n = quality.fanN, V = n * FAN_ROWS;
  const pos = new Float32Array(V * 3), attr = new Float32Array(V * 4), index = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < FAN_ROWS - 1; j++) { const a = i * FAN_ROWS + j, b = a + FAN_ROWS; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aFan = new THREE.BufferAttribute(attr, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aFan', aFan); geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: FAN_VS, fragmentShader: FAN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  mesh.frustumCulled = false; mesh.renderOrder = 4.5; mesh.visible = false;
  scene.add(mesh);
  let slices = [], seed = 0;
  return {
    mesh,
    /** Every frame while the board is on the water: (dx, dz) where it points, side = where the sheet goes (+1 right of the board), k = 0..1. */
    feed(x, y, z, dx, dz, side, k, speed, t) {
      const last = slices[slices.length - 1];
      if (last && t - last.t < FAN_STEP) return;
      const ox = -dz * side, oz = dx * side, out = 1 + 3.6 * k, flips = last && last.side !== side;
      seed += last ? Math.min(1, Math.hypot(x - last.x, z - last.z)) : 0;
      slices.push({ x: x - dx * 0.5 + ox * 0.16, y: y + 0.02, z: z - dz * 0.5 + oz * 0.16, vx: ox * out + dx * speed * 0.3, vy: 0.7 + 1.4 * k + 3.4 * k * k, vz: oz * out + dz * speed * 0.3 - WAVE.speed * 0.2 * k, k: flips || !last || t - last.t > 0.1 ? 0 : k, side, t, seed });
      if (slices.length > n) slices.shift();
    },
    clear() { slices = []; mesh.visible = false; },
    update(t) {
      slices = slices.filter((s) => t - s.t < FAN_LIFE);
      const m = slices.length;
      mesh.visible = m > 1;
      if (m < 2) return;
      geo.setDrawRange(0, (m - 1) * (FAN_ROWS - 1) * 6);
      slices.forEach((s, i) => {
        const age = t - s.t, fly = (1 - Math.exp(-1.1 * age)) / 1.1;
        for (let j = 0; j < FAN_ROWS; j++) {
          const u = j / (FAN_ROWS - 1), v = i * FAN_ROWS + j, go = 0.12 + 0.88 * u;
          pos[v * 3] = s.x + s.vx * go * fly; pos[v * 3 + 1] = s.y + s.vy * Math.pow(u, 0.75) * age - GRAVITY / 2 * age * age * (0.35 + 0.65 * u); pos[v * 3 + 2] = s.z + s.vz * go * fly;
          attr[v * 4] = u; attr[v * 4 + 1] = age / FAN_LIFE; attr[v * 4 + 2] = s.k; attr[v * 4 + 3] = s.seed;
        }
      });
      aPos.needsUpdate = true; aFan.needsUpdate = true;
    },
  };
}
