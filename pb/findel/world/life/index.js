/* The living airport (world part): draws what landside.js and airside.js decide, in at most five instanced draws: people, cars, special vehicles,
 * birds and, only while it sprays, water. Nothing on the lowest quality; nothing is written for what is far away or off screen. */
import { mulberry32 } from '../core.js';
import { folkMesh } from '../../models/folk.js';
import { carShape, bigShape, trafficMesh, KIND } from '../../models/traffic.js';
import { createLandside } from './landside.js';
import { createAirside, BIRDS } from './airside.js';
import { heights } from './paths.js';

/* the caps keep the worst case under 40k triangles */
const CARS = 152, BIGS = 8, FOLK = 110, FAR = 900, DROPS = 700;

function birdMesh(THREE, uniforms) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([0.3, 0.1, 0, -0.3, 0.12, 0, -0.05, 0.24, 0, /* wings */ 0.15, 0.16, 0, -0.2, 0.16, 0, -0.1, 0.18, -0.75, 0.15, 0.16, 0, -0.1, 0.18, 0.75, -0.2, 0.16, 0]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const air = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS), 1); air.setUsage(THREE.DynamicDrawUsage); g.setAttribute('air', air);
  const material = new THREE.MeshLambertMaterial({ color: 0x3a3f46, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float air; uniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  float wing = abs(position.z); transformed.z *= mix(0.25, 1.0, air); transformed.y += wing * air * sin(uTime * 14.0 + instanceMatrix[3].x) * 0.7;');
  };
  material.customProgramCacheKey = () => 'findel-apron-birds'; material.defines = { ATM_ACTOR: 1 };
  const mesh = new THREE.InstancedMesh(g, material, BIRDS); mesh.name = 'birds apron';
  return { mesh, air };
}

/* two arcs of drops from the engines' monitors that meet high above the middle */
function waterArch(THREE, uniforms) {
  const rnd = mulberry32(31), a = new Float32Array(DROPS * 4);
  for (let i = 0; i < DROPS; i++) a.set([rnd(), i % 2 ? 1 : -1, rnd() - 0.5, rnd() - 0.5], i * 4);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3)); g.setAttribute('drop', new THREE.BufferAttribute(a, 4));
  const u = { uTime: uniforms.uTime, uAt: { value: new THREE.Vector3() }, uSide: { value: new THREE.Vector2() }, uK: { value: 0 }, uLight: { value: 1 }, uPx: { value: 600 } };
  const material = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 drop; uniform float uTime, uK, uPx; uniform vec3 uAt; uniform vec2 uSide; varying float vA;
      void main() { float s = fract(drop.x + uTime * 0.55), k = s * 1.12, side = drop.y, reach = mix(36.0, 0.0, k);
        vec3 p = uAt; p.xz += uSide * side * reach; p.y = 4.2 + 23.0 * sin(k * 1.5708); p += vec3(drop.z, drop.w, drop.z * drop.w) * (0.6 + 5.0 * s * s);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp((0.9 + 2.8 * s) * uPx / -mv.z, 1.5, 40.0); vA = uK * (0.85 - 0.45 * s); }`,
    fragmentShader: `uniform float uLight; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(mix(vec3(0.82, 0.91, 1.0), vec3(0.95, 0.99, 1.0), uLight), min(1.0, vA * (1.0 - d * d) * (1.0 + 0.6 * uLight))); }` });      // at night the engines' floodlights light the water
  const mesh = new THREE.Points(g, material); mesh.name = 'water'; mesh.frustumCulled = false; mesh.renderOrder = 6;
  return { mesh, u };
}

export function createLife(THREE, { slots, groundY, quality, bays, tram }) {
  const rng = mulberry32(2412), land = createLandside({ rng, bays }), air = createAirside({ rng }), heightAt = heights(groundY);
  const uniforms = { uNight: { value: 0 }, uTime: { value: 0 } };
  const folk = folkMesh(THREE, FOLK), cars = trafficMesh(THREE, carShape(), CARS, uniforms, 'life cars'), bigs = trafficMesh(THREE, bigShape(), BIGS, uniforms, 'life vehicles');
  const birds = birdMesh(THREE, uniforms), water = waterArch(THREE, uniforms), meshes = [folk.mesh, cars.mesh, bigs.mesh, birds.mesh, water.mesh];
  for (const m of meshes) { m.visible = false; if (m.isInstancedMesh) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); } }
  const colour = new THREE.Color(), m = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
  for (const x of [folk, cars, bigs]) { x.mesh.setColorAt(0, colour.set(0xffffff)); x.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  const view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 6);
  const calmQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const ctxLand = { clock: 0, schedule: null, rain: false, tram: tram?.info }, ctxAir = { planes: null, snow: false, rain: false, calm: false, terrace: false };
  let off = quality === 'low', state = null, eye = null, time = 0, nFolk = 0, nCars = 0, nBigs = 0;

  function seen(x, y, z, far = FAR) {
    if (!eye) return true;
    ball.center.set(x, y, z);
    return eye.position.distanceToSquared(ball.center) < far * far && frustum.intersectsSphere(ball);
  }
  function put(mesh, i, x, y, z, h, scale) { mesh.setMatrixAt(i, m.compose(at.set(x, y, z), turn.setFromAxisAngle(up, -h), size.set(scale, scale, scale))); }
  function person(o, walking) {
    if (!o.on || o.state === 'hidden' || nFolk >= FOLK) return;
    const y = (o.y ?? heightAt(o.x, o.z)) + (o.lift || 0);
    if (!seen(o.x, y, o.z, 650)) return;
    put(folk.mesh, nFolk, o.x, y, o.z, o.h, o.scale); folk.mesh.setColorAt(nFolk, colour.setHex(o.colour));
    folk.act.setXYZW(nFolk, walking ? o.phase : -1, o.arms, o.bits, o.seed); nFolk++;
  }
  function vehicle(o) {
    if (!o.on) return;
    const big = o.kind > KIND.taxi, set = big ? bigs : cars, i = big ? nBigs : nCars;
    if (i >= (big ? BIGS : CARS)) return;
    const y = heightAt(o.x, o.z); if (!seen(o.x, y, o.z)) return;
    put(set.mesh, i, o.x, y, o.z, o.h, 1); set.mesh.setColorAt(i, colour.setHex(o.colour)); set.kind.setX(i, o.kind);
    if (big) nBigs++; else nCars++;
  }
  function commit(set, n, extra) {
    set.mesh.count = n; set.mesh.visible = n > 0; if (!n) return;
    set.mesh.instanceMatrix.needsUpdate = true; if (set.mesh.instanceColor) set.mesh.instanceColor.needsUpdate = true; if (extra) extra.needsUpdate = true;
  }

  return {
    meshes, land, air,
    /** the sim state (or the demo's): clock, planes, schedule. Objects are reused by the sim, so the reference is enough. */
    state(next) { state = next; },
    salute(plane) { return !off && air.salute(plane); },
    quality(q) { off = q === 'low'; if (off) for (const o of meshes) o.visible = false; },
    update(dt, env, camera) {
      if (off) return;
      time = (time + dt) % 3600; uniforms.uTime.value = time; uniforms.uNight.value = env.night;
      const rain = env.weather === 'rain' || env.weather === 'storm', snow = env.weather === 'snow';
      ctxLand.clock = ctxAir.clock = state?.clock ?? env.time * 60; ctxLand.schedule = state?.schedule; ctxLand.rain = rain;
      ctxAir.planes = state?.planes; ctxAir.rain = rain; ctxAir.snow = snow; ctxAir.calm = !!calmQuery?.matches; ctxAir.terrace = slots.value('item:terrace') > 0.5;
      land.step(dt, ctxLand); air.step(dt, ctxAir);
      eye = camera || null; if (eye) frustum.setFromProjectionMatrix(view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
      nFolk = nCars = nBigs = 0;
      for (let i = 0; i < land.people.length; i++) { const o = land.people[i]; person(o, o.state === 'walk'); }
      for (let i = 0; i < air.spotters.length; i++) person(air.spotters[i], false);
      for (let i = 0; i < air.kids.length; i++) person(air.kids[i], false);
      for (let i = 0; i < air.shovellers.length; i++) person(air.shovellers[i], false);
      for (let i = 0; i < land.movers.length; i++) vehicle(land.movers[i]);
      for (let i = 0; i < land.parked.length; i++) vehicle(land.parked[i]);
      vehicle(air.patrol); vehicle(air.mower); vehicle(air.engines[0]); vehicle(air.engines[1]);
      commit(folk, nFolk, folk.act); commit(cars, nCars, cars.kind); commit(bigs, nBigs, bigs.kind);
      let n = 0;
      for (let i = 0; i < air.birds.length; i++) { const b = air.birds[i]; if (!seen(b.x, b.y, b.z, 500)) continue; put(birds.mesh, n, b.x, b.y + 0.02, b.z, b.h, 1); birds.air.setX(n, b.up > 0 ? 1 : 0); n++; }
      commit(birds, n, birds.air);
      const a = air.arch; water.mesh.visible = a.on && a.k > 0;
      if (water.mesh.visible) { water.u.uAt.value.set(a.x, 0, a.z); water.u.uSide.value.set(-Math.sin(a.h), Math.cos(a.h)); water.u.uK.value = a.k; water.u.uLight.value = env.night; }
    },
    dispose() { for (const o of meshes) { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } },
  };
}
