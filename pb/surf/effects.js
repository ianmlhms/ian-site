/* Spray, splashes, bubbles, the white wake behind the board, spray blown off the lip and the explosion where it lands, rain, and the
 * light shafts under water. One particle pool (THREE.Points, soft round sprites drawn in the shader), CPU-simulated. */
import { NSEG, prepKnots, evalCR } from './ocean.js';
import { SKY_GLSL } from './env.js';
import { mulberry32 } from './noise.js';

const THREE = window.THREE;

const PARTICLE_VS = /* glsl */`
attribute vec4 aData;            // size, alpha, kind (0 spray, 1 bubble, 2 mist), seed
uniform float uScale;
varying float vAlpha; varying float vKind; varying float vSeed; varying vec3 vWorld;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aData.x * uScale / max(0.5, -mv.z);
  vAlpha = aData.y; vKind = aData.z; vSeed = aData.w;
}`;
const PARTICLE_FS = /* glsl */`
varying float vAlpha; varying float vKind; varying float vSeed; varying vec3 vWorld;
${SKY_GLSL}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float a = vAlpha;
  vec3 sunL = uSunColor * (0.25 + 0.75 * clamp(uSunDir.y, 0.0, 1.0)) * (1.0 - uCloudCover * 0.6);
  vec3 ambL = (uZenith * 0.7 + uHorizon * 0.5) * uAmbient;
  vec3 col;
  if (vKind < 0.5) {            // spray: bright, a little blue in its shadowed half
    float shade = 0.55 + 0.45 * clamp(-c.y * 0.6 + 0.5, 0.0, 1.0);
    col = vec3(0.9, 0.96, 1.0) * (sunL * 0.42 * shade + ambL * 0.85);
    a *= pow(1.0 - r, 1.4) * (0.75 + 0.25 * fract(vSeed * 7.13));
  } else if (vKind < 1.5) {     // bubble: a ring
    col = vec3(0.75, 0.95, 1.0) * (ambL * 0.9 + 0.15);
    a *= smoothstep(0.35, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r)) + 0.15 * (1.0 - r);
  } else {                      // mist: very soft
    col = vec3(0.92, 0.96, 1.0) * (sunL * 0.35 + ambL * 0.9);
    a *= (1.0 - r) * (1.0 - r) * 0.32;
  }
  vec3 V = cameraPosition - vWorld; float d = length(V);
  col = applyFog(col, d, -V / d);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WAKE_VS = /* glsl */`
attribute vec2 aWake;            // across (-1..1), age (0..1)
varying vec2 vWake; varying vec3 vWorld;
void main() { vWake = aWake; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const WAKE_FS = /* glsl */`
uniform sampler2D uNoiseTex;
varying vec2 vWake; varying vec3 vWorld;
${SKY_GLSL}
void main() {
  float n = texture2D(uNoiseTex, vWorld.xz * 0.21 + vec2(0.0, uTime * 0.03)).g;
  float n2 = texture2D(uNoiseTex, vWorld.xz * 0.6).a;
  float across = abs(vWake.x);
  float age = vWake.y;
  float core = 1.0 - smoothstep(0.08, 0.3 + age * 0.3, across);
  float lace = smoothstep(0.42, 0.75, n * 0.7 + n2 * 0.5 + (1.0 - across) * 0.25 - age * 0.35);
  float a = max(core * (1.0 - age * 0.8), lace * 0.85) * (1.0 - smoothstep(0.65, 1.0, age)) * (1.0 - smoothstep(0.8, 1.0, across));
  vec3 sunL = uSunColor * (0.3 + 0.7 * clamp(uSunDir.y, 0.0, 1.0)) * (1.0 - uCloudCover * 0.6);
  vec3 col = vec3(0.93, 0.97, 1.0) * (sunL * 0.42 + (uZenith * 0.7 + uHorizon * 0.5) * uAmbient * 0.85);
  vec3 V = cameraPosition - vWorld; float d = length(V);
  col = applyFog(col, d, -V / d);
  gl_FragColor = vec4(col, a * 0.92);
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
const SHAFT_FS = /* glsl */`uniform float uUnder; uniform float uT; uniform float uSeed; varying vec2 vUv;
void main() {
  float x = abs(vUv.x - 0.5) * 2.0;
  float a = (1.0 - x * x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
  a *= 0.55 + 0.45 * sin(uT * 0.7 + uSeed * 6.0 + vUv.y * 3.0);
  gl_FragColor = vec4(vec3(0.7, 1.0, 0.9), a * 0.3 * uUnder);
}`;

export function createEffects({ scene, env, ocean, quality, textures }) {
  const rnd = mulberry32(99);
  const N = quality.particles;
  const pos = new Float32Array(N * 3), data = new Float32Array(N * 4);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), maxLife = new Float32Array(N), size0 = new Float32Array(N), kind = new Uint8Array(N), drag = new Float32Array(N);
  let next = 0, alive = 0;
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aData = new THREE.BufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aData', aData);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const pUniforms = { ...env.uniforms, uScale: { value: 300 } };
  const pMat = new THREE.ShaderMaterial({ uniforms: pUniforms, vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS, transparent: true, depthWrite: false, fog: false });
  const points = new THREE.Points(geo, pMat);
  points.frustumCulled = false; points.renderOrder = 5;
  scene.add(points);
  for (let i = 0; i < N; i++) { data[i * 4] = 0; data[i * 4 + 1] = 0; pos[i * 3 + 1] = -1000; }

  function emit(x, y, z, vx, vy, vz, sz, lf, k = 0, dr = 0.6) {
    const i = next; next = (next + 1) % N;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    life[i] = lf; maxLife[i] = lf; size0[i] = sz; kind[i] = k; drag[i] = dr;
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
      data[i * 4] = size0[i] * (k === 2 ? 1 + (1 - f) * 1.6 : k === 0 ? 0.7 + (1 - f) * 0.6 : 1);
      data[i * 4 + 1] = Math.min(1, f * 2.2) * (k === 2 ? 0.5 : 0.95);
      if (life[i] <= 0) { data[i * 4 + 1] = 0; pos[i * 3 + 1] = -1000; }
    }
    aPos.needsUpdate = true; aData.needsUpdate = true;
  }

  /* -------- the wake behind the board -------- */
  const WN = quality.wakeN;
  const wakePts = [];       // {x, z, t, w}
  const wPos = new Float32Array(WN * 2 * 3), wAttr = new Float32Array(WN * 2 * 2);
  const wIdx = [];
  for (let i = 0; i < WN - 1; i++) { const a = i * 2; wIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const wGeo = new THREE.BufferGeometry();
  const wPosA = new THREE.BufferAttribute(wPos, 3).setUsage(THREE.DynamicDrawUsage), wAttrA = new THREE.BufferAttribute(wAttr, 2).setUsage(THREE.DynamicDrawUsage);
  wGeo.setAttribute('position', wPosA); wGeo.setAttribute('aWake', wAttrA); wGeo.setIndex(wIdx);
  wGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const wMat = new THREE.ShaderMaterial({ uniforms: { ...env.uniforms, uNoiseTex: { value: textures.noise } }, vertexShader: WAKE_VS, fragmentShader: WAKE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const wake = new THREE.Mesh(wGeo, wMat);
  wake.frustumCulled = false; wake.renderOrder = 3;
  scene.add(wake);
  const WAKE_LIFE = 2.6;
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  let lastWake = -1;
  function addWake(x, z, width, t) {
    if (wakePts.length && t - lastWake < 0.045) { const p = wakePts[wakePts.length - 1]; p.x = x; p.z = z; return; }
    lastWake = t;
    wakePts.push({ x, z, t, w: width });
    if (wakePts.length > WN) wakePts.shift();
  }
  function updateWake(t) {
    while (wakePts.length && t - wakePts[0].t > WAKE_LIFE) wakePts.shift();
    const n = wakePts.length;
    for (let i = 0; i < WN; i++) {
      const p = wakePts[Math.min(n - 1, Math.max(0, i - (WN - n)))];
      if (!p || n < 2) { for (let k = 0; k < 2; k++) { wPos[(i * 2 + k) * 3 + 1] = -1000; } continue; }
      const j = wakePts.indexOf(p);
      const q = wakePts[Math.min(n - 1, j + 1)], o = wakePts[Math.max(0, j - 1)];
      let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const age = (t - p.t) / WAKE_LIFE;
      const w = p.w * (0.5 + age * 1.6);
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const x = p.x - tz * w * side, z = p.z + tx * w * side;
        ocean.sample(x, z, 6, smp);
        const vi = (i * 2 + k);
        wPos[vi * 3] = x; wPos[vi * 3 + 1] = smp.y + 0.05; wPos[vi * 3 + 2] = z;
        wAttr[vi * 2] = side; wAttr[vi * 2 + 1] = Math.min(1, age);
      }
    }
    wPosA.needsUpdate = true; wAttrA.needsUpdate = true;
  }

  /* -------- the lip: spray blown off it, the explosion where it lands -------- */
  const cp = new Float64Array(26), knots = new Float64Array(NSEG * 4), tip = new Float64Array(2), st = { b: 0, hf: 1, h: 0, e: 0 };
  let lipAcc = 0;
  function lipSpray(dt, camX, camZ, strength) {
    lipAcc += dt * strength;
    if (lipAcc < 0.016) return;
    const steps = Math.min(4, Math.floor(lipAcc / 0.016)); lipAcc -= steps * 0.016;
    for (const w of ocean.waves) {
      if (Math.abs(w.zc - camZ) > 90) continue;
      for (let s = 0; s < steps * (quality.particles > 1000 ? 7 : 3); s++) {
        const x = camX + r(70);
        ocean.controlPoints(w, x, cp, st);
        const b = st.b;
        if (b < 0.9 || b > 1.85) continue;
        prepKnots(cp, knots);
        evalCR(cp, knots, b < 1.3 ? 5 : 5, 0.9, tip, 0);
        const px = x, py = tip[1], pz = w.zc - tip[0];
        if (b < 1.5) {
          // feathering lip: spray lifted and blown back out to sea by the offshore breeze
          { const mist = rnd() < 0.22; emit(px + r(0.6), py + 0.1, pz + r(0.4), r(0.8), 2 + rnd() * 3.5, 3 + rnd() * 4.5 * env.uniforms.uWind.value, mist ? 0.35 + rnd() * 0.4 : 0.04 + rnd() * 0.07, 0.8 + rnd() * 0.7, mist ? 2 : 0, 0.7); }
        } else {
          // the lip lands: a white explosion
          for (let k = 0; k < 4; k++) emit(px + r(1.2), Math.max(0.2, tip[1]) + r(0.3), w.zc - (cp[12] + 0.5 * w.L) + r(1.2), r(1.5), 3 + rnd() * 6, -2 - rnd() * 2.5 + 1.5 * env.uniforms.uWind.value, k === 0 ? 0.5 + rnd() * 0.5 : 0.06 + rnd() * 0.1, 0.8 + rnd() * 0.9, k === 0 && rnd() < 0.5 ? 2 : 0, 0.7);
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
    const u = { uUnder: env.uniforms.uUnder, uT: { value: 0 }, uSeed: { value: rnd() } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.userData = { u, ox: r(12), oz: r(12), w: 1.6 + rnd() * 3.4, h: 18 + rnd() * 10 };
    m.renderOrder = 7;
    shafts.push(m); shaftGroup.add(m);
  }
  scene.add(shaftGroup);

  return {
    emit,
    /** A burst of spray from a carving rail: at (x,y,z), board direction (dx,dz), outward side sign, intensity 0..1, board speed. */
    carve(x, y, z, dx, dz, side, k, speed) {
      const n = Math.round(2 + k * 14 * (quality.particles / 900));
      for (let i = 0; i < n; i++) {
        const out = 2 + rnd() * 3 + speed * 0.25 * k;
        emit(x - dx * 0.6 + r(0.2), y + 0.05, z - dz * 0.6 + r(0.2), -dz * side * out + dx * speed * 0.35 + r(0.6), 1.6 + k * (2 + rnd() * 3.5), dx * side * out + dz * speed * 0.35 + r(0.6), 0.03 + rnd() * 0.04 + k * 0.03, 0.45 + rnd() * 0.45, 0, 1.2);
      }
    },
    /** A fan of spray (a snap, a landing, a wipeout). */
    burst(x, y, z, n, power = 1) {
      for (let i = 0; i < n; i++) emit(x + r(0.5), y + 0.1, z + r(0.5), r(3 * power), 2 + rnd() * 4 * power, r(3 * power), 0.035 + rnd() * 0.06, 0.6 + rnd() * 0.7, rnd() < 0.12 ? 2 : 0, 1.0);
    },
    bubbles(x, y, z, n) { for (let i = 0; i < n; i++) emit(x + r(0.6), y + r(0.4), z + r(0.6), r(0.4), 0.5 + rnd(), r(0.4), 0.03 + rnd() * 0.05, 1 + rnd() * 1.2, 1, 1.5); },
    splash(x, y, z, k = 1) { for (let i = 0; i < 2 * k; i++) emit(x + r(0.15), y + 0.05, z + r(0.15), r(0.8), 1 + rnd() * 1.5, r(0.8), 0.04 + rnd() * 0.04, 0.4 + rnd() * 0.3, 0, 1.2); },
    addWake,
    clearWake() { wakePts.length = 0; },
    update(dt, t, camera, { lip = 1, viewH = 600 } = {}) {
      lipSpray(dt, camera.position.x, camera.position.z, lip);
      stepParticles(dt);
      updateWake(t);
      wake.visible = env.uniforms.uUnder.value < 0.5;
      pUniforms.uScale.value = camera.projectionMatrix.elements[5] * viewH * 0.5;
      rainU.uCamPos.value.copy(camera.position); rainU.uT.value = t; rainU.uRain.value = env.rain;
      rain.visible = env.rain > 0.02;
      const under = env.uniforms.uUnder.value;
      shaftGroup.visible = under > 0.02;
      if (shaftGroup.visible) {
        const L = env.uniforms.uSunDir.value;
        for (const m of shafts) {
          const d = m.userData;
          m.scale.set(d.w, d.h, 1);
          m.position.set(camera.position.x + d.ox, -d.h * 0.45, camera.position.z + d.oz);
          m.lookAt(camera.position.x, m.position.y, camera.position.z);
          m.rotateZ(-L.x * 0.35);
          d.u.uT.value = t;
        }
      }
    },
    get alive() { return alive; },
  };
}
