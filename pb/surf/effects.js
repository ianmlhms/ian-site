/* Spray, splashes, bubbles, spray blown off the lip and the explosion where it lands, rain, and the
 * light shafts under water. One particle pool (THREE.Points, soft round sprites drawn in the shader), CPU-simulated. */
import { NP, seabedY } from './ocean.js';
import { WAVE } from './config.js';
import { SKY_GLSL } from './env.js';
import { mulberry32, sstep } from './noise.js';
import { createTrack, createFan } from './wake.js';

const THREE = window.THREE;

const MIST_ALONG = WAVE.speed * 0.35;      // m/s towards the beach: spray off the board goes with the wave (left standing, the face rolls over it)

const PARTICLE_VS = /* glsl */`
attribute vec4 aData;            // size (m), alpha, kind (0 droplet, 1 bubble, 2 mist), seed
attribute vec3 aVel;             // m/s: droplets are drawn as fine streaks along their motion on screen
uniform float uScale; uniform vec2 uRes; uniform vec3 uFocusPos;
varying float vAlpha; varying float vKind; varying float vSeed; varying vec3 vWorld; varying vec2 vDir; varying vec2 vShape;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
  float grain = fract(aData.w * 7.31);                   // most droplets are fine dust, a few are big drops (all alike they look like tacks)
  float size = aData.x * (aData.z < 0.5 ? 0.3 + 0.8 * grain * grain * grain : 1.0) * uScale / max(0.5, -mv.z);
  vec2 dir = vec2(1.0, 0.0);
  float full = size;
  vShape = vec2(1.0, 1.0);
  if (aData.z < 0.5) {
    // a droplet: a thin streak (its width a third of its size, at least a pixel) as long as its motion in a short exposure
    float len = 0.0;
    vec4 p2 = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.009 * (0.4 + grain), 1.0));
    if (p2.w > 0.05 && gl_Position.w > 0.05) {
      vec2 d = (p2.xy / p2.w - gl_Position.xy / gl_Position.w) * uRes * 0.5;
      len = min(length(d), 90.0);
      if (len > 0.5) dir = d / length(d);
    }
    float thick = clamp(size * 0.42, 1.1, max(1.8, uRes.y / 260.0));      // fine even close to the camera
    float along = max(len + size * 0.6, thick * 1.5);
    full = min(along + thick, 200.0);
    vShape = vec2(along / full, thick / full);       // half-length and half-width as fractions of the sprite
  }
  if (aData.z > 1.5) {
    vShape.x = smoothstep(0.3, 1.6, aData.x);           // a small puff is only a breath of mist
    vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + aData.x * 0.8, -0.3), 1.0);     // it is a ball, not a card: the wave behind it does not cut it
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
  vDir = dir;
  gl_PointSize = max(full, 1.0);
  vAlpha = aData.y * (aData.z < 0.5 ? clamp(size * 0.6, 0.35, 1.0) : 1.0); vKind = aData.z; vSeed = aData.w;
  // spray right at the camera would fill the screen (white streaks): it fades out within a few metres of the lens
  float dz = -mv.z;
  vAlpha *= aData.z > 1.5 ? smoothstep(2.0, 6.5, dz) * smoothstep(0.42, 0.16, full / uRes.y) : smoothstep(0.5, 2.2, dz);      // (a puff wider than a third of the screen is only a pale ball)
  // and spray between the camera and the rider (or at his own depth: the rail spray of a hard turn) is thinned out over his body on
  // screen, from his feet to his head, so he stays visible; the fan beside and behind him stays
  vec4 fv = viewMatrix * vec4(uFocusPos, 1.0);
  vec4 fp = projectionMatrix * fv;
  vec4 fh = projectionMatrix * (viewMatrix * vec4(uFocusPos + vec3(0.0, 0.85, 0.0), 1.0));
  vec4 ff = projectionMatrix * (viewMatrix * vec4(uFocusPos - vec3(0.0, 1.0, 0.0), 1.0));
  float reach = aData.z > 1.5 ? 1.0 : 0.35;             // a puff of mist is wide: it covers him from beside too
  if (fp.w > 0.1 && fh.w > 0.1 && ff.w > 0.1 && dz < -fv.z + reach) {
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    vec2 pp = gl_Position.xy / gl_Position.w * asp, a0 = ff.xy / ff.w * asp, a1 = fh.xy / fh.w * asp;
    vec2 ab = a1 - a0; float u = clamp(dot(pp - a0, ab) / max(1e-5, dot(ab, ab)), 0.0, 1.0);
    float dseg = length(pp - (a0 + ab * u));
    float body = length(ab) * 0.28 + 0.02;             // about the rider's half-width on screen
    float inFront = smoothstep(-fv.z + reach, -fv.z - 0.2, dz);    // 1 in front of him, 0 behind him
    float keep = aData.z > 1.5 ? mix(0.04, 1.0, smoothstep(body, body * 3.0 + 0.16, dseg)) : mix(0.15, 1.0, smoothstep(body * 0.7, body * 2.2 + 0.05, dseg));
    vAlpha *= mix(1.0, keep, inFront);
  }
}`;
const PARTICLE_FS = /* glsl */`
varying float vAlpha; varying float vKind; varying float vSeed; varying vec3 vWorld; varying vec2 vDir; varying vec2 vShape;
${SKY_GLSL}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; c.y = -c.y;
  float a = vAlpha;
  vec3 L = normalize(uSunDir);
  vec3 V = cameraPosition - vWorld; float d = length(V); V /= d;
  float sunVis = 1.0 - uCloudCover * 0.6;
  vec3 sunL = uSunColor * (0.25 + 0.75 * clamp(L.y, 0.0, 1.0)) * sunVis;
  vec3 ambL = (uZenith * 0.7 + uHorizon * 0.5) * uAmbient;
  float fwd = pow(max(dot(-V, L), 0.0), 6.0);           // spray lit from behind glows
  vec3 col;
  if (vKind < 0.5) {
    // a droplet: one fine streak, round and bright at the head, thinning out along the tail
    float t = dot(c, vDir) / vShape.x;                  // -1 tail .. +1 head
    float w = dot(c, vec2(-vDir.y, vDir.x)) / vShape.y;  // across, in streak widths
    float slim = mix(0.5, 1.1, smoothstep(-1.0, 0.2, t)) * mix(1.0, 0.7, smoothstep(0.4, 1.0, t));
    float strand = exp(-w * w * 1.4 / (slim * slim)) * smoothstep(-1.0, 0.1, t) * (1.0 - smoothstep(0.45, 1.0, t));
    if (strand < 0.02) discard;
    float shade = 0.75 + 0.25 * dot(normalize(vec2(L.x, L.y) + 1e-4), vDir);
    col = vec3(0.93, 0.97, 1.0) * (sunL * 0.55 * shade + ambL * 0.85) + sunL * fwd * 0.9;
    a *= strand * (0.55 + 0.45 * fract(vSeed * 3.31));
  } else if (vKind < 1.5) {     // bubble: a ring
    float r = dot(c, c);
    if (r > 1.0 || uUnder < 0.5) discard;                // (air in the water: seen only from in there, they went on rising into the sky)
    col = vec3(0.75, 0.95, 1.0) * (ambL * 0.9 + 0.15);
    float dot1 = smoothstep(0.32, 0.08, length(c - vec2(-0.3, 0.35)));       // a rim and a spark: a ball of air
    a *= max(smoothstep(0.2, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r)) * 0.8 + 0.2 * (1.0 - r), dot1);
  } else {                      // mist: a soft sunlit puff with a wispy edge
    vec2 at = vec2(vSeed * 7.0, vSeed * 3.0);
    float torn = texture2D(uCloudTex, c * 0.35 + at.yx).r;
    float r = dot(c, c) + max(0.62 - torn, 0.0) * 2.2;       // its outline is torn: round it was a ball of smoke
    if (r > 1.0) discard;
    float n = 1.8 * smoothstep(0.38, 0.8, texture2D(uCloudTex, c * 0.22 + at).r + (1.0 - r) * 0.12);
    col = vec3(0.93, 0.97, 1.0) * (sunL * 0.45 + ambL * 0.9) + sunL * fwd * 0.6;
    col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * 1.2, 0.55);     // (all orange it looks like smoke)
    a *= exp(-r * 3.0) * (1.0 - r) * 0.11 * n * vShape.x;
  }
  col = applyFog(col, d, -V);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const RAIN_VS = /* glsl */`
attribute float aSeed; attribute float aEnd;
uniform vec3 uCamPos; uniform float uT;
varying float vA;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec3 box = vec3(60.0, 30.0, 60.0);
  vec3 p = vec3(h(aSeed), h(aSeed + 1.7), h(aSeed + 3.1)) * box;
  p.y -= uT * 13.0; p.x += uT * 2.0;
  p = mod(p - uCamPos + box * 0.5, box) + uCamPos - box * 0.5;
  p.y -= aEnd * 0.9; p.x += aEnd * 0.14;
  vA = 0.35 * (1.0 - aEnd * 0.6);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RAIN_FS = /* glsl */`uniform float uRain; varying float vA; void main() { gl_FragColor = vec4(0.82, 0.88, 0.95, vA * uRain); }`;

const SHAFT_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHAFT_FS = /* glsl */`uniform float uUnder; uniform float uT; uniform float uSeed; uniform float uLight; varying vec2 vUv;
void main() {
  float x = abs(vUv.x - 0.5) * 2.0;
  // the quad reaches from the surface to just above the sea bed: it fades out well before both ends (a quad that went 20 m down cut
  // into the reef with a hard straight edge: a lit box under water)
  float a = (1.0 - x * x) * smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
  a *= 0.55 + 0.45 * sin(uT * 0.7 + uSeed * 6.0 + vUv.y * 3.0);
  gl_FragColor = vec4(vec3(0.7, 1.0, 0.9), a * 0.3 * uUnder * uLight);
}`;

export function createEffects({ renderer, scene, env, ocean, quality }) {
  const track = createTrack({ renderer, env, quality }), fan = createFan({ scene, env, quality });
  const rnd = mulberry32(99);
  const N = quality.particles;
  const pos = new Float32Array(N * 3), data = new Float32Array(N * 4);
  const vel = new Float32Array(N * 3), floorY = new Float32Array(N), life = new Float32Array(N), maxLife = new Float32Array(N), size0 = new Float32Array(N), kind = new Uint8Array(N), drag = new Float32Array(N);
  let next = 0, alive = 0;
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aData = new THREE.BufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.BufferAttribute(vel, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aData', aData); geo.setAttribute('aVel', aVel);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const pUniforms = { ...env.uniforms, uScale: { value: 300 }, uRes: { value: new THREE.Vector2(960, 540) }, uFocusPos: { value: new THREE.Vector3(0, -50, 0) } };
  const pMat = new THREE.ShaderMaterial({ uniforms: pUniforms, vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS, transparent: true, depthWrite: false, fog: false });
  const points = new THREE.Points(geo, pMat);
  points.frustumCulled = false; points.renderOrder = 5;
  scene.add(points);
  for (let i = 0; i < N; i++) { data[i * 4] = 0; data[i * 4 + 1] = 0; pos[i * 3 + 1] = -1000; }

  function emit(x, y, z, vx, vy, vz, sz, lf, k = 0, dr = 0.6) {
    const i = next; next = (next + 1) % N;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    life[i] = lf; maxLife[i] = lf; size0[i] = sz; kind[i] = k; drag[i] = dr; floorY[i] = y - 1.2;
    data[i * 4 + 2] = k; data[i * 4 + 3] = rnd();
  }
  const r = (a = 1) => (rnd() * 2 - 1) * a;

  function stepParticles(dt) {
    alive = 0;
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) { data[i * 4 + 1] = 0; continue; }
      alive++;
      life[i] -= dt;
      const k = kind[i];
      if (k === 1) { vel[i * 3 + 1] += (2.2 - vel[i * 3 + 1]) * dt * 2; }
      else vel[i * 3 + 1] -= (k === 2 ? 1.2 : 9.81) * dt;
      const dd = Math.exp(-drag[i] * dt);
      vel[i * 3] *= dd; vel[i * 3 + 2] *= dd; if (k === 2) vel[i * 3 + 1] *= dd;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const f = life[i] / maxLife[i];
      data[i * 4] = size0[i] * (k === 2 ? 1 + (1 - f) * 2.2 : k === 0 ? 0.8 + (1 - f) * 0.5 : 1);
      data[i * 4 + 1] = Math.min(1, f * 2.4) * (k === 2 ? Math.min(1, (1 - f) * 6) : 0.95);
      // droplets that fall back into the sea are gone
      if (k === 0 && vel[i * 3 + 1] < 0 && pos[i * 3 + 1] < floorY[i]) life[i] = 0;
      if (life[i] <= 0) { data[i * 4 + 1] = 0; pos[i * 3 + 1] = -1000; }
    }
    aPos.needsUpdate = true; aData.needsUpdate = true; aVel.needsUpdate = true;
  }

  /* -------- the lip: spray feathering off it as it pitches, the explosion where it lands, the barrel's spit -------- */
  const cp = new Float64Array(2 * NP), st = { b: 0, hf: 1, h: 0, e: 0 };
  const rich = quality.particles > 1500 ? 2 : quality.particles > 800 ? 1 : 0;
  let lipAcc = 0;
  function lipSpray(dt, camX, camZ, strength) {
    lipAcc += dt * strength;
    if (lipAcc < 0.016) return;
    const steps = Math.min(4, Math.floor(lipAcc / 0.016)); lipAcc -= steps * 0.016;
    const wind = env.uniforms.uWind.value;
    for (const w of ocean.waves) {
      if (w.P <= 0 || Math.abs(w.zc - camZ) > 110) continue;
      const peel = WAVE.peakX + w.P;
      if (Math.abs(peel - camX) > 140) continue;
      const n = steps * [3, 6, 10][rich];
      for (let k = 0; k < n; k++) {
        const x = rnd() < 0.7 ? peel + rnd() * 36 - 25 : Math.min(peel - 20, camX + r(45));               // from the shoulder that is about to pitch back to the closing tube; and the whitewater near the camera
        if (x < WAVE.peakX - 4) continue;
        ocean.controlPoints(w, x, cp, st);
        const b = st.b;
        if (b > 1.8 && st.e < 0.6) {
          // the rolling pile throws up drops and a veil of mist along its top
          const mist = rnd() < 0.3;
          emit(x, cp[11] + rnd() * 0.3, w.zc - cp[10] + r(0.5), r(1.2), 1.4 + rnd() * 3.6, -WAVE.speed - rnd() * 1.5, mist ? 1 + rnd() * 1.2 : 0.04 + rnd() * 0.07, 0.6 + rnd() * 0.6, mist ? 2 : 0, 0.5);
          continue;
        }
        if (b < 0.72 || b > 1.85) continue;
        if (b < 1.2) {
          // the lip feathers and pitches: spray torn off its top, blown back out to sea by the offshore breeze
          const amt = sstep(0.72, 1.0, b);
          if (rnd() > amt) continue;
          const u = rnd();
          const pp = cp[10] + (cp[14] - cp[10]) * u, py = cp[11] + (cp[15] - cp[11]) * u;   // along the outside of the lip (5..7)
          if (rnd() < 0.45) {
            // the torn edge sheds drops: they fly on with the lip and fall into the trough
            emit(x + r(0.3), cp[17] + r(0.12), w.zc - cp[16] - 0.05 + r(0.15), r(0.5), -0.5 + rnd() * 2.2, -WAVE.speed - 0.6 - rnd() * 2.6, 0.03 + rnd() * 0.06, 0.45 + rnd() * 0.45, 0, 0.2);
            continue;
          }
          const mist = rnd() < 0.18;
          emit(x + r(0.4), py + 0.05, w.zc - pp + r(0.3), r(0.6), 1.5 + rnd() * 3 + b * 1.5, 2 + rnd() * 3 + 4.5 * wind, mist ? 0.5 + rnd() * 0.7 : 0.04 + rnd() * 0.06, 0.7 + rnd() * 0.8, mist ? 2 : 0, 0.8);
        } else if (b < 1.72) {
          // the lip lands: a white explosion out of the trough in front of the tube
          const fresh = 1 - sstep(1.35, 1.7, b);
          if (rnd() > 0.35 + fresh * 0.65) continue;
          const tp = cp[16], ty = Math.max(0.05, cp[17]);
          const zz = w.zc - tp - 0.4 - rnd() * 1.4, mist = rnd() < 0.3;
          emit(x + r(0.8), ty + rnd() * 0.5, zz, r(1.4), (mist ? 1.5 : 3.5) + rnd() * 6 * fresh, -1.5 - rnd() * 3 + 1.2 * wind, mist ? 0.8 + rnd() * 1.2 : 0.05 + rnd() * 0.09, 0.8 + rnd() * 1.0, mist ? 2 : 0, 0.7);
          // the barrel spits: compressed air blows mist and droplets out along the tube
          if (rich && b > 1.38 && rnd() < 0.3) {
            const axis = x >= WAVE.peakX ? 1 : -1;
            const cpp = (cp[22] + cp[30]) / 2, cyy = (cp[23] + cp[31]) / 2;
            const sp = 8 + rnd() * 7;
            emit(x, cyy + r(0.4), w.zc - cpp + r(0.4), axis * sp, 0.6 + rnd() * 1.4, r(1.2), rnd() < 0.5 ? 0.5 + rnd() * 0.6 : 0.04 + rnd() * 0.05, 0.6 + rnd() * 0.5, rnd() < 0.5 ? 2 : 0, 1.4);
          }
        }
      }
    }
  }

  /* -------- rain -------- */
  const RN = quality.particles > 1000 ? 900 : 450;
  const rGeo = new THREE.BufferGeometry();
  const rP = new Float32Array(RN * 2 * 3), rSeed = new Float32Array(RN * 2), rEnd = new Float32Array(RN * 2);
  for (let i = 0; i < RN; i++) { rSeed[i * 2] = rSeed[i * 2 + 1] = i * 1.618 + 0.5; rEnd[i * 2] = 0; rEnd[i * 2 + 1] = 1; }
  rGeo.setAttribute('position', new THREE.BufferAttribute(rP, 3)); rGeo.setAttribute('aSeed', new THREE.BufferAttribute(rSeed, 1)); rGeo.setAttribute('aEnd', new THREE.BufferAttribute(rEnd, 1));
  rGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const rainU = { uCamPos: { value: new THREE.Vector3() }, uT: { value: 0 }, uRain: { value: 0 } };
  const rain = new THREE.LineSegments(rGeo, new THREE.ShaderMaterial({ uniforms: rainU, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false }));
  rain.frustumCulled = false; rain.renderOrder = 6;
  scene.add(rain);

  /* -------- light shafts under water -------- */
  const shafts = [];
  const shaftGroup = new THREE.Group();
  for (let i = 0; i < quality.shafts; i++) {
    const u = { uUnder: env.uniforms.uUnder, uT: { value: 0 }, uSeed: { value: rnd() }, uLight: { value: 1 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.userData = { u, ox: r(12), oz: r(12), w: 1.6 + rnd() * 3.4, h: 18 + rnd() * 10, depth: 0.7 + rnd() * 0.25 };
    m.renderOrder = 7;
    shafts.push(m); shaftGroup.add(m);
  }
  scene.add(shaftGroup);

  return {
    emit,
    meshes: [points, fan.mesh], track, fan,
    /** A burst of spray from a carving rail: at (x,y,z), board direction (dx,dz), outward side sign, intensity 0..1, board speed. */
    carve(x, y, z, dx, dz, side, k, speed) {
      const n = Math.round(k * 9 * (quality.particles / 1200) + rnd());
      for (let i = 0; i < n; i++) {
        const out = 2 + rnd() * 3 + speed * 0.25 * k;
        emit(x - dx * 0.6 + r(0.2), y + 0.05, z - dz * 0.6 + r(0.2), -dz * side * out + dx * speed * 0.35 + r(0.6), 1.6 + k * (2 + rnd() * 3.5), dx * side * out + dz * speed * 0.35 + r(0.6), 0.018 + rnd() * 0.028 + k * 0.02, 0.45 + rnd() * 0.45, 0, 1.2);
      }
      // the drops fly out of a low sheet of white water
      if (rnd() < k) emit(x - dx * 0.7, y + 0.15, z - dz * 0.7, -dz * side * 2.5 + dx * speed * 0.3, 1.2 + k, dx * side * 2.5 - MIST_ALONG, 0.7 + rnd() * 0.5, 0.3 + rnd() * 0.2, 2, 1.1);
    },
    /** A big fan of spray thrown off the rail in a hard turn (a snap off the top, a cutback): streaky droplets high into the air
     * plus soft sunlit mist. (dx, dz) board direction, side = which way the spray goes (+1 right of the board), k 0..1. */
    plume(x, y, z, dx, dz, side, k, speed) {
      const scale = quality.particles / 1600;
      const n = Math.round((5 + 30 * k) * scale);            // the drops that tear off the fan
      const ox = -dz * side, oz = dx * side;
      for (let i = 0; i < n; i++) {
        const fan = rnd() * 2 - 1, out = 2 + rnd() * 5.5 * k, upv = 2.5 + rnd() * rnd() * 9 * k;
        const back = -1 - rnd() * 3.5 + speed * 0.25;
        emit(x - dx * 0.4 + r(0.25), y + 0.1, z - dz * 0.4 + r(0.25),
          ox * out + dx * (back + fan * 2.5) + r(0.5), upv, oz * out + dz * (back + fan * 2.5) + r(0.5),
          0.025 + rnd() * 0.045 + k * 0.025, 0.7 + rnd() * 0.7, 0, 0.9);
      }
      // mist: a few puffs (a hard carve fires this every 45 ms: more puffs piled up into a white cloud that hid the rider)
      const nm = Math.round((0.5 + 1.3 * k) * scale);
      for (let i = 0; i < nm; i++) emit(x + ox * (0.5 + rnd()), y + 0.3 + rnd() * 0.8 * k, z + oz * (0.5 + rnd()), ox * 2.5 + dx * speed * 0.15 + r(0.8), 1 + rnd() * 3 * k, oz * 2.5 - MIST_ALONG + r(0.8), 0.9 + rnd() * 1.3 * k, 0.6 + rnd() * 0.5, 2, 1.1);
    },
    /** A fan of spray (a snap, a landing, a wipeout). */
    burst(x, y, z, n, power = 1) {
      for (let i = 0; i < n; i++) emit(x + r(0.5), y + 0.1, z + r(0.5), r(3 * power), 2 + rnd() * 4 * power, r(3 * power), 0.025 + rnd() * 0.04, 0.6 + rnd() * 0.7, rnd() < 0.12 ? 2 : 0, 1.0);
    },
    bubbles(x, y, z, n) { for (let i = 0; i < n; i++) emit(x + r(0.6), y + r(0.4), z + r(0.6), r(0.4), 0.5 + rnd(), r(0.4), 0.03 + rnd() * 0.05, 1 + rnd() * 1.2, 1, 1.5); },
    splash(x, y, z, k = 1) { for (let i = 0; i < 2 * k; i++) emit(x + r(0.15), y + 0.05, z + r(0.15), r(0.8), 1 + rnd() * 1.5, r(0.8), 0.04 + rnd() * 0.04, 0.4 + rnd() * 0.3, 0, 1.2); },
    clearWake() { track.clear(); fan.clear(); },
    update(dt, t, camera, { lip = 1, viewH = 600, viewW = 960, focus = null } = {}) {
      if (focus) pUniforms.uFocusPos.value.set(focus.x, focus.y, focus.z); else pUniforms.uFocusPos.value.set(0, -50, 0);
      lipSpray(dt, camera.position.x, camera.position.z, lip);
      stepParticles(dt);
      track.update(t); fan.update(t);
      pUniforms.uRes.value.set(viewW, viewH);
      pUniforms.uScale.value = camera.projectionMatrix.elements[5] * viewH * 0.5;
      rainU.uCamPos.value.copy(camera.position); rainU.uT.value = t; rainU.uRain.value = env.rain;
      rain.visible = env.rain > 0.02 && env.uniforms.uUnder.value < 0.5;
      const under = env.uniforms.uUnder.value;
      shaftGroup.visible = under > 0.02;
      if (shaftGroup.visible) {
        const L = env.uniforms.uSunDir.value;
        // sun light only: none at night, less under clouds
        const light = sstep(-0.02, 0.3, L.y) * (1 - env.uniforms.uCloudCover.value * 0.6);
        for (const m of shafts) {
          const d = m.userData;
          const x = camera.position.x + d.ox, z = camera.position.z + d.oz;
          // from the surface down to a share of the local depth (never into the reef), always much taller than wide; none in shallow
          // water (over the reef, 2-3 m: short wide quads read as pale boxes on the bottom)
          const depth = -seabedY(x, z);
          const h = Math.min(d.h, Math.max(0.6, depth * d.depth));
          m.scale.set(Math.min(d.w, h * 0.3), h, 1);
          m.position.set(x, -h * 0.5, z);
          d.u.uLight.value = light * sstep(4.5, 9, depth);
          m.lookAt(camera.position.x, m.position.y, camera.position.z);
          m.rotateZ(-L.x * 0.35);
          d.u.uT.value = t;
        }
      }
    },
    get alive() { return alive; },
  };
}
