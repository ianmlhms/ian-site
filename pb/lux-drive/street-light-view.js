/* The street lights on screen: the lamps near the camera as ONE instanced mesh, and at dusk and at night a soft pool of warm
 * light around each: a small light map that all materials read (street-light-map.js), and a point of light on the far ones.
 *
 * The positions come from street-lights.js (all the lamps of the city, a few thousand); only the ones within SHOW_RADIUS of
 * the camera are given a matrix, and the set is refreshed when the camera has moved.  The height of the foot of a lamp is
 * read from the ground once and remembered. */
import { PartBuilder } from './part-builder.js';
import { createPartMaterial } from './part-material.js';
import { LIGHT_MAP, paintLightMap, snapToTexel } from './street-light-map.js';

const THREE = window.THREE;
const SHOW_RADIUS = 230;               // m
const CAPACITY = 520;                  // lamps drawn at most (the nearest ones)
const REFRESH = 25;                    // m the camera moves before the set is rebuilt
const CELL = 64;                       // m, the cell of the spatial hash
const GLOW_RADIUS = 1000, GLOW_CAPACITY = 2600, GLOW_REFRESH = 80;      // m, points, m: the lamps seen from far away as points of light
const FEET_PER_FRAME = 60;             // heights of far lamps read per frame (reading them all at once would hitch)
const HEAD_OUT = 1.45;                  // m from the pole to the middle of the lit head
const SMALL_SCALE = 0.8;               // the lamps of the side streets are lower
const NIGHT_ON = 0.06;                 // the lamps give light from this much night
const BRIGHT = 1.15;                   // the light under a lamp at night

const POLE = [0.24, 0.28, 0.27], HEAD = [1.0, 0.93, 0.68], HOUSING = [0.30, 0.31, 0.31];

function lampGeometry() {
  const b = new PartBuilder();
  b.box(-0.16, 0.16, -0.05, 0.25, -0.16, 0.16, [0.36, 0.38, 0.37]);          // the foot
  b.box(-0.055, 0.055, 0.2, 6.15, -0.055, 0.055, POLE);                          // the pole
  b.box(-0.04, 0.04, 6.05, 6.2, 0.0, 1.55, POLE);                                // the arm
  b.box(-0.22, 0.22, 5.86, 6.0, 0.95, 1.95, HEAD, 1);                            // the lit head (it keeps its colour at night)
  b.box(-0.26, 0.26, 6.0, 6.12, 0.9, 2.0, HOUSING);                              // its cap
  return b.build(THREE);
}

export function createStreetLightView({ scene, lights, ground, env }) {
  const land = ground.surface || ground;          // a lamp stands on the land (none stands on a bridge): ground.height would put a lamp under a deck on the deck when the car is up there
  const material = createPartMaterial(env);
  const lamps = new THREE.InstancedMesh(lampGeometry(), material, CAPACITY);
  lamps.frustumCulled = false; lamps.count = 0;
  scene.add(lamps);
  // the light map around the camera (street-light-map.js), read by every material
  const cellsN = LIGHT_MAP.size * LIGHT_MAP.size, side = LIGHT_MAP.size * LIGHT_MAP.texel;
  const light = new Float32Array(cellsN), weight = new Float32Array(cellsN), footMap = new Float32Array(cellsN), half = new Uint16Array(cellsN * 2);
  const map = new THREE.DataTexture(half, LIGHT_MAP.size, LIGHT_MAP.size, THREE.RGFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  env.uniforms.uStreetMap.value = map;
  // a soft point of light on every lamp as far as one sees: the streets of the city stay visible as rows of lights
  const glowGeometry = new THREE.BufferGeometry();
  const glowAt = new THREE.BufferAttribute(new Float32Array(GLOW_CAPACITY * 3), 3);
  glowGeometry.setAttribute('position', glowAt); glowGeometry.setDrawRange(0, 0);
  const glowPoints = new THREE.Points(glowGeometry, new THREE.ShaderMaterial({
    uniforms: { uNight: env.uniforms.uNight, uFogDensity: env.uniforms.uFogDensity, uPixels: { value: 700 } },
    vertexShader: `uniform float uPixels, uFogDensity, uNight; varying float vA; void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); float d = length(mv.xyz); gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(uPixels * 2.2 / d, uPixels * 0.013, uPixels * 0.15); vA = uNight * exp(-pow(d * uFogDensity * 0.8, 2.0)) * mix(0.42, 1.0, smoothstep(20.0, 160.0, d)) * (1.0 - smoothstep(${(GLOW_RADIUS * 0.8).toFixed(1)}, ${GLOW_RADIUS.toFixed(1)}, d)); }`,
    fragmentShader: `precision highp float; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(clamp(1.0 - r, 0.0, 1.0), 2.2) * vA; gl_FragColor = vec4(vec3(1.0, 0.72, 0.38) * a, 1.0); }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  glowPoints.name = 'luxdrive-lamp-glow'; glowPoints.frustumCulled = false; glowPoints.visible = false;
  const buffer = new THREE.Vector2();
  glowPoints.onBeforeRender = (renderer) => { glowPoints.material.uniforms.uPixels.value = renderer.getDrawingBufferSize(buffer).y; };
  scene.add(glowPoints);

  // the spatial hash of the lamps
  const cells = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  for (let i = 0; i < lights.count; i++) {
    const k = key(Math.floor(lights.x[i] / CELL), Math.floor(lights.z[i] / CELL));
    const list = cells.get(k);
    if (list) list.push(i); else cells.set(k, [i]);
  }
  const foot = new Float32Array(lights.count).fill(NaN);          // the height of the foot of every lamp (read on first use)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let lastX = 1e9, lastZ = 1e9;

  function refresh(cx, cz) {
    const picks = [];
    const r = Math.ceil(SHOW_RADIUS / CELL);
    const ci = Math.floor(cx / CELL), cj = Math.floor(cz / CELL);
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        const list = cells.get(key(i, j));
        if (!list) continue;
        for (const n of list) {
          const d = Math.hypot(lights.x[n] - cx, lights.z[n] - cz);
          if (d < SHOW_RADIUS) picks.push([d, n]);
        }
      }
    }
    picks.sort((a, b) => a[0] - b[0]);
    const n = Math.min(CAPACITY, picks.length), near = [];
    for (let k = 0; k < n; k++) {
      const i = picks[k][1];
      if (Number.isNaN(foot[i])) foot[i] = land.height(lights.x[i], lights.z[i]);
      const s = lights.size[i] ? 1 : SMALL_SCALE;
      q.setFromAxisAngle(up, lights.yaw[i]);
      pos.set(lights.x[i], foot[i], lights.z[i]); sc.set(s, s, s);
      m4.compose(pos, q, sc);
      lamps.setMatrixAt(k, m4);
      near.push({ x: lights.x[i] + Math.sin(lights.yaw[i]) * HEAD_OUT * s, z: lights.z[i] + Math.cos(lights.yaw[i]) * HEAD_OUT * s, y: foot[i], tall: lights.size[i] > 0 });
    }
    lamps.count = n;
    lamps.instanceMatrix.needsUpdate = true;
    const mx = snapToTexel(cx), mz = snapToTexel(cz), base = near.length ? near[0].y : 0;
    paintLightMap(near, mx, mz, base, light, weight, footMap);
    for (let k = 0; k < cellsN; k++) { half[k * 2] = THREE.DataUtils.toHalfFloat(light[k]); half[k * 2 + 1] = THREE.DataUtils.toHalfFloat(footMap[k]); }
    map.needsUpdate = true;
    env.uniforms.uStreetRect.value.set(mx - side / 2, mz - side / 2, 1 / side, env.uniforms.uStreetRect.value.w); env.uniforms.uStreetBase.value = base;
  }

  let glowX = 1e9, glowZ = 1e9, far = [], unread = [];
  function placeGlow() {
    let n = 0;
    for (const i of far) {
      if (n >= GLOW_CAPACITY) break;
      if (Number.isNaN(foot[i])) continue;
      const s = lights.size[i] ? 1 : SMALL_SCALE;
      glowAt.setXYZ(n++, lights.x[i] + Math.sin(lights.yaw[i]) * HEAD_OUT * s, foot[i] + 5.8 * s, lights.z[i] + Math.cos(lights.yaw[i]) * HEAD_OUT * s);
    }
    glowGeometry.setDrawRange(0, n); glowAt.needsUpdate = true;
  }
  function updateGlow(cx, cz) {
    if (Math.hypot(cx - glowX, cz - glowZ) > GLOW_REFRESH) {
      glowX = cx; glowZ = cz; far = [];
      for (let i = 0; i < lights.count; i++) if (Math.hypot(lights.x[i] - cx, lights.z[i] - cz) < GLOW_RADIUS) far.push(i);
      unread = far.filter((i) => Number.isNaN(foot[i]));
      placeGlow();
    }
    if (!unread.length) return;
    for (const i of unread.splice(0, FEET_PER_FRAME)) foot[i] = land.height(lights.x[i], lights.z[i]);
    placeGlow();
  }

  function update(camX, camZ) {
    if (Math.hypot(camX - lastX, camZ - lastZ) > REFRESH) { lastX = camX; lastZ = camZ; refresh(camX, camZ); }
    const night = env.uniforms.uNight.value, on = night > NIGHT_ON;
    env.uniforms.uStreetRect.value.w = on ? BRIGHT * Math.min(1, night * 2) : 0;
    glowPoints.visible = on;
    if (on) updateGlow(camX, camZ);
  }
  return { update, lamps, glowPoints, count: lights.count };
}
