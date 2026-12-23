/* Speed sensation you can see (speed pass, 26 Oct 2026): a dust trail behind the rear wheel (earth, gravel, leaves, mud flecks, water spray, by what the tyre is on)
 * plus the leaves, clods and drops the tyres throw up, and speed lines at the edge of the screen. Both are cheap: the dust is one instanced draw call of at most 150 billboards updated on the CPU, the lines are a small
 * 2D canvas over the picture that is only drawn above 36 km/h. The numbers (what is kicked up, from which speed) are in speed-feel.js and checked in Node. */
import { createRng } from './noise.js';
import { BITS, DUST, SPEED_FEEL, bitRate, dustRate, speedLineStrength } from './speed-feel.js';

const THREE = window.THREE;
const DRAG = 2.6;                // 1/s: how fast a puff loses its speed
const RISE = 0.5;                // m/s2 of buoyancy of the dust
const GROW = 2.4;                // a puff ends up this many times as big as it starts
const PUFF = 0, LEAF = 1, CLOD = 2, DROP = 3;                       // what a particle is
const FALL = [-RISE, 3.2, 9.8, 9.8], SLOW = [DRAG, 2.2, 0.5, 0.7];      // m/s2 downwards and 1/s of drag for each of them
const LEAF_GREEN = [0.42, 0.5, 0.2], LEAF_BROWN = [0.62, 0.38, 0.2], EARTH = [0.3, 0.23, 0.16], DROP_WHITE = [0.8, 0.87, 0.88];
const REAR_WHEEL = 0.56;         // m behind the bike's centre (half the wheelbase)

/* ------------------------------------------------------------------ dust trail */
export function createDust({ scene, env, quality }) {
  const capacity = quality.id === 'low' ? 40 : quality.id === 'medium' ? 90 : 150;
  const rng = createRng(4242);
  const pos = new Float32Array(capacity * 3), vel = new Float32Array(capacity * 3);
  const age = new Float32Array(capacity).fill(1), life = new Float32Array(capacity).fill(1), size0 = new Float32Array(capacity);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index; geo.attributes = { ...quad.attributes };
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);          // xyz + age 0..1
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);          // rgb + size (m)
  aPos.setUsage(THREE.DynamicDrawUsage); aCol.setUsage(THREE.DynamicDrawUsage);
  const aKind = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);         // what it is, spin
  aKind.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iKind', aKind);
  geo.setAttribute('iPos', aPos); geo.setAttribute('iCol', aCol);
  geo.instanceCount = capacity;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...env.uniforms },
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec4 iPos; attribute vec4 iCol; attribute vec2 iKind; varying float vKind; varying float vA; varying vec3 vC; varying vec2 vUv; varying float vDist;
      void main(){
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float a = iPos.w;
        float fade = smoothstep(0.0, 0.12, a) * (1.0 - smoothstep(0.35, 1.0, a));
        vKind = iKind.x;
        vA = (vKind > 0.5 ? 1.0 - smoothstep(0.8, 1.0, a) : fade) * step(a, 0.999);
        vC = iCol.rgb; vUv = position.xy;
        float turn = iKind.y * (1.0 + a * 3.0) * step(0.5, vKind), tc = cos(turn), ts = sin(turn);
        vec2 q = vec2(position.x * tc - position.y * ts, position.x * ts + position.y * tc);
        if (vKind > 0.5 && vKind < 1.5) q.y *= 0.35 + 0.65 * abs(sin(turn * 1.7));        // a leaf tumbles
        vec3 p = iPos.xyz + (right * q.x + up * q.y) * iCol.w;
        vec4 mv = viewMatrix * vec4(p, 1.0); vDist = length(mv.xyz);
        if (vKind < 0.5) mv.xyz *= max(0.3, 1.0 - iCol.w * 0.8 / vDist);      // same place on the screen, but nearer: the ground does not cut a puff off with a straight edge
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      precision highp float; uniform vec3 uFogColor, uAmbSky; varying float vA; varying vec3 vC; varying vec2 vUv; varying float vDist; varying float vKind;
      void main(){
        if (vKind > 0.5) {                                          // a solid bit: a pointed leaf, a clod, a drop
          vec2 q = vUv * 2.0;
          float inside = vKind < 1.5 ? 1.0 - abs(q.x) - pow(abs(q.y) * 1.5, 1.4) * (1.0 + 0.3 * q.x) : 1.0 - dot(q, q);
          if (inside < 0.0 || vA < 0.05) discard;
          vec3 lit = vC * (0.35 + 0.6 * uAmbSky.g) * (0.8 + 0.5 * vUv.y + 0.2 * step(0.0, q.y));
          gl_FragColor = vec4(mix(lit, uFogColor, 1.0 - exp(-pow(vDist * 0.0006, 2.0))), vA * (vKind > 2.5 ? 0.6 : 1.0));
          return;
        }
        float r = length(vUv) * 2.0;
        float soft = 1.0 - smoothstep(0.35, 1.0, r);                 // a soft, feathered puff, not a hard-edged disc
        if (soft <= 0.0 || vA < 0.01) discard;
        float f = 1.0 - exp(-pow(vDist * 0.0006, 2.0));
        vec3 col = vC * (0.82 + 0.22 * uAmbSky.g);                   // stays the ground's own colour, never bleaches toward white
        gl_FragColor = vec4(mix(col, uFogColor, f), vA * soft * soft * 0.32);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 18; mesh.name = 'dust'; mesh.visible = false;
  scene.add(mesh);

  let next = 0, carry = 0, bitCarry = 0, live = 0;
  const kindOf = new Uint8Array(capacity);
  function claim(x, y, z, vx, vy, vz, what) {
    const i = next; next = (next + 1) % capacity;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    age[i] = 0; kindOf[i] = what; aKind.array[i * 2] = what; aKind.array[i * 2 + 1] = 2 + rng() * 9;
    return i;
  }
  /** One leaf, clod or drop thrown up by the tyre. */
  function throwBit(x, y, z, vx, vy, vz, what, color) {
    const i = claim(x, y, z, vx, vy, vz, what), tint = 0.75 + 0.5 * rng();
    life[i] = what === LEAF ? 0.9 + 0.7 * rng() : 0.5 + 0.35 * rng();
    size0[i] = what === LEAF ? 0.055 + 0.04 * rng() : what === CLOD ? 0.018 + 0.03 * rng() * rng() : 0.016 + 0.02 * rng();
    for (let c = 0; c < 3; c++) aCol.array[i * 4 + c] = Math.min(1, color[c] * tint);
  }
  function spawn(x, y, z, vx, vy, vz, kind, scale = 1) {
    const p = DUST[kind] || DUST.dirt;
    const i = claim(x, y, z, vx, vy, vz, PUFF);
    life[i] = p.life * (0.7 + 0.6 * rng());
    size0[i] = p.size * scale * (0.7 + 0.6 * rng());
    const tint = 0.9 + 0.2 * rng();
    aCol.array[i * 4] = Math.min(1, p.color[0] * tint); aCol.array[i * 4 + 1] = Math.min(1, p.color[1] * tint); aCol.array[i * 4 + 2] = Math.min(1, p.color[2] * tint);
  }

  /** bike = the physics state; surface kind + wet from the game. Emits behind the rear wheel in proportion to the speed and what the tyre is on. */
  function emit(bike, dt, kind, wet) {
    const speed = Math.hypot(bike.vx, bike.vz);
    carry += dustRate(kind, speed, wet, bike.skid, bike.grounded) * dt * (quality.id === 'low' ? 0.6 : 1);
    const fx = Math.cos(bike.heading), fz = Math.sin(bike.heading);
    const p = DUST[kind] || DUST.dirt;
    while (carry >= 1) {
      carry -= 1;
      const side = (rng() - 0.5) * 0.35;
      const back = REAR_WHEEL + rng() * 0.2;
      spawn(bike.x - fx * back - fz * side, bike.y + 0.08, bike.z - fz * back + fx * side,
        bike.vx * 0.12 + (rng() - 0.5) * 0.9, p.lift * (0.5 + rng()), bike.vz * 0.12 + (rng() - 0.5) * 0.9, kind);
    }
    bitCarry += bitRate(kind, speed, wet, bike.skid, bike.grounded) * dt * (quality.id === 'low' ? 0.5 : 1);
    const bits = BITS[kind] || BITS.dirt;
    while (bitCarry >= 1) {
      bitCarry -= 1;
      const pick = rng(), front = rng() < 0.3 ? 1 : -1;                                  // most of it comes off the driven rear wheel, some off the front one
      const leaf = bits.leaf * (1 - 0.7 * wet), clod = bits.clod * (1 - 0.35 * wet);
      const what = pick < leaf ? LEAF : pick < leaf + clod ? CLOD : DROP;
      if (what === DROP && kind !== 'water' && wet < 0.2) continue;
      const color = what === DROP ? DROP_WHITE : what === CLOD ? (kind === 'track' || kind === 'rock' || kind === 'road' ? p.color : EARTH) : kind === 'grass' || rng() < 0.15 ? LEAF_GREEN : LEAF_BROWN;
      const side = (rng() - 0.5) * 0.12, out = (rng() - 0.5) * (1.2 + speed * 0.12), at = front * REAR_WHEEL - 0.12, keep = 0.45 + 0.25 * rng();
      throwBit(bike.x + fx * at - fz * side, bike.y + 0.06, bike.z + fz * at + fx * side,
        bike.vx * keep - fz * out, (bike.vy || 0) + (0.8 + rng() * 1.6) * (0.7 + speed * 0.09), bike.vz * keep + fx * out, what, color);
    }
  }

  /** A landing or a hard touch-down throws a ring of dust. */
  function burst(bike, impact, kind, wet = 0) {
    const p = DUST[kind] || DUST.dirt;
    if (impact < SPEED_FEEL.burstImpact || p.rate === 0) return;
    const n = Math.min(Math.round((6 + impact * 1.4) * (1 - wet * p.wet)), capacity >> 1);                  // (wet earth raises no dust)
    const fx = Math.cos(bike.heading), fz = Math.sin(bike.heading);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rng();
      const v = 0.8 + rng() * (0.5 + impact * 0.18);
      spawn(bike.x - fx * 0.3, bike.y + 0.06, bike.z - fz * 0.3, Math.cos(a) * v + bike.vx * 0.15, 0.3 + rng() * 0.7, Math.sin(a) * v + bike.vz * 0.15, kind, 1.3);
    }
  }

  function update(dt) {
    live = 0;
    for (let i = 0; i < capacity; i++) {
      if (age[i] >= 1) { aPos.array[i * 4 + 3] = 1; continue; }
      age[i] = Math.min(1, age[i] + dt / life[i]);
      const drag = Math.exp(-SLOW[kindOf[i]] * dt);
      vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag - FALL[kindOf[i]] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      aPos.array[i * 4] = pos[i * 3]; aPos.array[i * 4 + 1] = pos[i * 3 + 1]; aPos.array[i * 4 + 2] = pos[i * 3 + 2]; aPos.array[i * 4 + 3] = age[i];
      aCol.array[i * 4 + 3] = size0[i] * (kindOf[i] === PUFF ? 1 + (GROW - 1) * Math.sqrt(age[i]) : 1);
      live++;
    }
    aPos.needsUpdate = true; aCol.needsUpdate = true; aKind.needsUpdate = true;
    mesh.visible = live > 0;
  }
  return { mesh, emit, burst, update, get live() { return live; }, capacity };
}

/* ------------------------------------------------------------------ speed lines (a small 2D canvas over the picture) */
const LINE_COUNT = 22;
const LINE_HOLE = 0.68;           // the middle of the screen (the rider and the trail ahead) stays clear: lines start outside this share of the half-diagonal (edges only, never the whole sky)
const LINE_REACH = 0.22;          // how far past LINE_HOLE a line's far end can reach (share of the half-diagonal): short streaks at the rim, not full-screen rain
export function createSpeedLines(container, { low = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'speedlines';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;opacity:0;transition:opacity .25s';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const rng = createRng(777);
  const count = low ? 20 : LINE_COUNT;
  const lines = Array.from({ length: count }, () => ({ a: rng() * Math.PI * 2, t: rng(), v: 0.8 + rng() * 0.9, w: 0.8 + rng() * 1.6, len: 0.5 + rng() * 0.9 }));
  let w = 0, h = 0, shown = false;
  const SCALE = 0.5;
  function resize() {
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1;
    w = Math.max(2, Math.round(cw * SCALE)); h = Math.max(2, Math.round(ch * SCALE));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  /** strength = speedLineStrength(speed); call every frame with the frame time. */
  function update(speedMs, dt, active = true) {
    const strength = active ? speedLineStrength(speedMs) : 0;
    const want = strength > 0.02;
    if (!want) {
      if (shown) { canvas.style.opacity = '0'; shown = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
      return;
    }
    if (!shown) { canvas.style.opacity = '1'; shown = true; }
    resize();
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy);
    const n = Math.max(4, Math.round(count * (0.35 + 0.65 * strength)));
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const L = lines[i];
      L.t += dt * L.v * (0.9 + 1.6 * strength);
      if (L.t >= 1) { L.t -= 1; L.a = rng() * Math.PI * 2; L.len = 0.5 + rng() * 0.9; }
      const r0 = R * (LINE_HOLE + (1 - LINE_HOLE) * L.t * L.t * 0.9 + 0.02);
      const r1 = r0 + Math.min(R * LINE_REACH, R * 0.07 * L.len * (0.5 + strength) * (0.4 + L.t));
      const alpha = Math.sin(Math.PI * L.t) * 0.4 * strength;
      const ca = Math.cos(L.a), sa = Math.sin(L.a);
      ctx.strokeStyle = `rgba(255,252,240,${alpha.toFixed(3)})`;
      ctx.lineWidth = L.w * (0.9 + L.t) * 0.9;
      ctx.beginPath(); ctx.moveTo(cx + ca * r0 * 1.15, cy + sa * r0 * 0.85); ctx.lineTo(cx + ca * r1 * 1.15, cy + sa * r1 * 0.85); ctx.stroke();
    }
  }
  return { canvas, update, dispose() { canvas.remove(); } };
}
