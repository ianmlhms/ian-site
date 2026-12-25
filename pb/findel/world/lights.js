/* All lamps of the airport and the streets: one cloud of points for the lamps you see, one small map for the light they throw on the ground (read by the
 * ground, paint and building materials: pools.js). The PAPI belongs to the fly part. */
import { STANDS } from '../airport.js';
import { SLOT_GLSL } from './core.js';
import { padOf } from './airfield.js';
import { zoneOf } from './stage.js';

const WHITE = [1, 0.95, 0.84], RED = [1, 0.07, 0.04], GREEN = [0.08, 1, 0.42], BLUE = [0.12, 0.3, 1], AMBER = [1, 0.62, 0.26], FLOOD = [1, 0.9, 0.72], NONE = [0, 0, 0];
const STEADY = 0, FLASH = 1, BLINK = 2, LAMP = 3, GUIDE = 4;      // LAMP: only at night; GUIDE: night, rain and fog; the others are faintly on all day
const THRESHOLD = 1938, LAND = 10;      // LAND: level of the forecourt

const VS = /* glsl */`attribute vec3 aA; attribute vec3 aB; attribute vec4 aLook; attribute vec4 aHow; uniform vec4 uOn; uniform float uTime, uPx, uFog; varying vec4 vTint; ${SLOT_GLSL}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z -= 0.0005 * gl_Position.w;
  vec3 to = cameraPosition - position; float dist = length(to), face = dot(aLook.xy, to.xz) / max(1.0, length(to.xz)), aimed = step(0.1, length(aLook.xy));
  vec3 tint = mix(aA, mix(aB, aA, step(0.0, face)), aimed); float power = mix(1.0, 0.25 + 0.75 * smoothstep(0.05, 0.7, abs(face)), aimed) * slotOf(aHow.x);
  power *= aHow.y > 3.5 ? uOn.z : aHow.y > 2.5 ? uOn.y : aHow.y == 2.0 ? max(uOn.x, 0.48) : uOn.x;
  if (aHow.y == 1.0) power *= 1.8 * step(abs(fract(uTime * 1.6 - aHow.z) - 0.5), 0.035);
  else if (aHow.y == 2.0) { float cyc = fract(uTime * 0.68 + aHow.z); float pulse = smoothstep(0.0, 0.06, cyc) * smoothstep(0.42, 0.28, cyc); power *= 0.06 + 1.35 * pulse; }
  power *= exp(-dist * uFog); float px = aLook.z * uPx * projectionMatrix[1][1] * 0.5 / max(1.0, -mv.z) * (aHow.y == 3.0 ? 1.0 : 0.35 + 0.65 * uOn.x), least = aHow.w; gl_PointSize = min(max(px, least), 9.0 + sqrt(max(px - 9.0, 0.0)) * 2.2);
  vTint = vec4(tint, power * clamp(px / least * 1.3, 0.16, 1.0)); if (power < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FS = `varying vec4 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float core = smoothstep(0.40, 0.10, d), halo = pow(1.0 - d, 3.0);
  gl_FragColor = vec4((vTint.rgb * halo * 0.75 + (vTint.rgb * 0.62 + 0.38) * core) * vTint.a, 1.0);
  #include <colorspace_fragment>
}`;

export function buildLights(THREE, { slots, site, data, groundY, pools, chunk, paths }) {
  const pos = [], A = [], B = [], look = [], how = []; let slot = 0;
  /* dir = the side it shows colour a to (b to the other side); null = all round */
  const lamp = (x, y, z, a, { b = a, dir = null, size = 5, mode = STEADY, phase = 0, least = 2.2 } = {}) => { pos.push(x, y, z); A.push(...a); B.push(...b); look.push(dir ? dir[0] : 0, dir ? dir[1] : 0, size, 0); how.push(slot, mode, phase, least); };
  const within = (name, fn) => { slot = slots.id(name); fn(); slot = 0; };
  const walk = (pts, step, fn) => { let left = step / 2; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az); let s = left; for (; s < l; s += step) fn(ax + (bx - ax) * s / l, az + (bz - az) * s / l, (bx - ax) / l, (bz - az) / l); left = s - l; } };

  /* runway */
  for (let x = -1980; x <= 1980; x += 60) for (const z of [-31.5, 31.5]) lamp(x, 0.6, z, WHITE, { size: 6, least: 2.6 });
  within('item:lights', () => {
    for (let x = -1920; x <= 1920; x += 15) { const to = (end) => { const d = end * THRESHOLD > 0 ? THRESHOLD - x * Math.sign(end) : 0; return d < 300 ? RED : d < 900 && Math.round(x / 15) % 2 ? RED : WHITE; }; lamp(x, 0.2, 0, to(-1), { b: to(1), dir: [1, 0], mode: GUIDE, size: 3, least: 1.7 }); }
    for (const e of [-1, 1]) for (let d = 30; d <= 900; d += 30) for (const s of [-1, 1]) for (const o of [9, 10.5, 12]) lamp(e * (THRESHOLD - d), 0.2, s * o, WHITE, { b: NONE, dir: [e, 0], mode: GUIDE, size: 3, least: 1.6 });
  });
  for (const e of [-1, 1]) {
    for (let k = -10; k <= 10; k++) lamp(e * (THRESHOLD + 1), 0.5, k * 3, GREEN, { b: RED, dir: [e, 0], size: 5, least: 2.4 }); for (const s of [-1, 1]) for (let k = 0; k < 5; k++) lamp(e * (THRESHOLD + 1), 0.5, s * (34 + k * 2), GREEN, { b: NONE, dir: [e, 0], size: 5, least: 2.4 });
    for (let d = 30; d <= 900; d += 30) {      // approach lights stand level on masts where the hill falls away
      const x = e * (THRESHOLD + d), ground = groundY(x, 0), y = Math.max(1, ground + 2), bar = (z0, n, c) => { for (let k = 0; k < n; k++) lamp(x, y, z0 + (k - (n - 1) / 2) * 1.6, c, { b: NONE, dir: [e, 0], size: 7, least: 2.8 }); };
      bar(0, 5, WHITE); if (d <= 270) for (const s of [-1, 1]) bar(s * 10.5, 3, RED); if (d === 150 || d === 300) for (const s of [-1, 1]) bar(s * (d === 150 ? 9 : 11) + s * 5, d === 150 ? 5 : 8, WHITE);
      if (d >= 300) lamp(x, y + 0.6, 0, [0.9, 0.95, 1], { b: NONE, dir: [e, 0], size: 14, mode: FLASH, phase: (900 - d) / 900, least: 4 });
      if (d > 50) { const s = chunk(x, 0); s.seed = 1; for (const z of [-3, 3]) s.beam([x, Math.min(ground, y - 1) - 0.5, z], [x, y - 0.3, z], y - ground > 6 ? 0.5 : 0.22, 0xd9803a); s.beam([x, y - 0.3, -4], [x, y - 0.3, 4], 0.25, 0xd9803a); }
    }
  }
  /* taxiways: green line, blue edges, red bars in front of the runway */
  within('item:lights', () => { for (const t of site.aero.taxiway) walk(t.p, 24, (x, z) => { if (Math.abs(z) > 34) lamp(x, 0.2, z, GREEN, { mode: GUIDE, size: 2.6, least: 1.5 }); }); });
  const rings = Object.values(data.paved).flat(), inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  const paved = (x, z) => rings.some((r) => inRing(r[0], x * 10, z * 10) && !r.slice(1).some((hole) => inRing(hole, x * 10, z * 10)));
  for (const list of Object.values(data.paved)) within('', () => { for (const part of list) for (const flat of part) { const pts = []; for (let i = 0; i <= flat.length; i += 2) pts.push([flat[i % flat.length] / 10, flat[(i + 1) % flat.length] / 10]); walk(pts, 38, (x, z, ux, uz) => { if (Math.abs(z) > 48 && paved(x - uz * 6, z + ux * 6) !== paved(x + uz * 6, z - ux * 6)) lamp(x, 0.5, z, BLUE, { mode: GUIDE, size: 3.4, least: 1.7 }); }); } });
  for (const hold of site.aero.holding_position) { const [x, z] = hold.p[0]; if (Math.abs(z) < 200) for (let k = -3; k <= 3; k++) lamp(x + k * 2.6, 0.3, z, RED, { size: 3, least: 1.6 }); }

  /* floodlight masts beside the stands: clear of every taxi line */
  const masts = [], clear = (x, z) => site.aero.taxiway.every((t) => t.p.every(([ax, az], i) => { if (!i) return true; const [bx, bz] = t.p[i - 1], l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)); return Math.hypot(ax + (bx - ax) * k - x, az + (bz - az) * k - z) > 21; }));
  for (const s of STANDS) {
    const [front, , half] = padOf(s), c = Math.cos(s.h), n = Math.sin(s.h), zone = zoneOf(s.id), cargo = zone.startsWith('cargo') || zone === 'gees';
    pools.add(s.x, s.z, half * 2.6, cargo ? 1 : 0, 0.34); pools.add(s.x, s.z, half * 7, cargo ? 1 : 0, 0.05);
    for (const side of [1, -1]) {
      const u = front + 1.5, v = side * (half + 0.4), x = s.x + c * u - n * v, z = s.z + n * u + c * v; if (!clear(x, z) || masts.some((m) => Math.hypot(m[0] - x, m[1] - z) < 58)) continue;
      masts.push([x, z]); const name = '', solid = chunk(x, z), h = cargo ? 26 : 21;
      solid.within(name, () => { solid.seed = 1; solid.tube(x, z, 0.38, 0.2, 0, h, 0xaeb4b6, { seg: 6 }); solid.box(x, z, 3.6, 0.7, h - 0.3, h + 0.5, 0x6f777b, 0, { h: s.h + Math.PI / 2 }); });
      within(name, () => { for (const o of [-1.2, 0, 1.2]) lamp(x - n * o, h - 0.2, z + c * o, FLOOD, { size: 9, mode: LAMP, least: 2.4 }); });
      /* bought flood lights: the mast grows red and white with a wide yellow head (seen by day), and throws far more light (seen by night) */
      solid.within('item:floodlights', () => {
        solid.seed = 1; for (let i = 0; i < 4; i++) solid.tube(x, z, 0.5, 0.5, h + 0.5 + i * 2.6, h + 3.1 + i * 2.6, i % 2 ? 0xf4f1e8 : 0xd8432c, { seg: 5 });
        solid.box(x, z, 7.5, 1.4, h + 10.9, h + 13, 0xf2b81e, 0, { h: s.h + Math.PI / 2 });
      });
      within('item:floodlights', () => { for (const o of [-2.8, -1.4, 0, 1.4, 2.8]) lamp(x - n * o, h + 11.6, z + c * o, FLOOD, { size: 12, mode: LAMP, least: 3.2 }); });
      break;
    }
  }
  /* streets */
  for (const p of paths) {
    const far = (x, z) => Math.hypot(Math.max(0, Math.abs(x - 300) - 1500), Math.max(0, Math.abs(z + 300) - 900)) > 700; let side = 1;
    if (p.kind > 0) walk(p.pts, 46, (x, z, ux, uz) => { if (far(x, z)) return; side = -side; const lx = x - uz * side * (p.w / 2 + 1), lz = z + ux * side * (p.w / 2 + 1), y = groundY(lx, lz); pools.add(x, z, 19, 2, 0.6); lamp(lx, y + 8, lz, AMBER, { size: 6, mode: LAMP, least: 1.7 }); });
  }
  pools.add(750, -664, 80, 2, 0.8);
  /* what was bought shows at night too */
  within('item:gardens', () => { for (let k = 0; k < 11; k++) lamp(690 + k * 14.4, LAND + 1.4, -677.6, AMBER, { size: 7, mode: LAMP, least: 2.6 }); });
  within('item:terrace', () => { for (let k = 0; k < 14; k++) lamp(685 + k * 3.2, 13.6, -531, k % 2 ? AMBER : FLOOD, { size: 4.5, mode: LAMP, least: 2.4 }); });
  [0, 1, 2].forEach((i) => within(`item:shops:${i + 1}`, () => { for (const o of [-4, 0, 4]) lamp(716 + i * 34 + o, LAND + 3, -656.2, AMBER, { size: 8, mode: LAMP, least: 2.8 }); }));
  /* runway lights bought: yellow fittings along both edges, there by day */
  within('item:lights', () => { for (let x = -1950; x <= 1950; x += 30) for (const z of [-32.8, 32.8]) { const solid = chunk(x, z); solid.within('item:lights', () => { solid.seed = 1; solid.box(x, z, 1.1, 1.1, 0, 0.55, 0xf2b81e, 0); }); } });

  /* blinking red aviation obstacle beacons on every tall structure (tower, radars, hangars, terminal, Skypark, cargo, Kirchberg) */
  const beacons = [
    [-217.5, 42.4, -345], [-1031, 55.6, 609], [-1058, 25.4, 574],
    [-1286, 40.6, 598], [-1092, 40.6, 598], [-1286, 34.8, 505], [-1092, 34.8, 505],
    [-1417, 20.6, 500], [-1332, 20.6, 556], [-676, 17.6, -372],
    [696, 25.8, -656], [802, 25.8, -656], [696, 25.8, -539], [802, 25.8, -539],
    [315, 43.2, -595], [675, 43.2, -635],
    [-4700, 109, -1900], [-4638, 109, -1934], [-4578, 117, -1966], [-5060, 84, -1720], [-3940, 74, -2130],
  ];
  for (const [x, y, z] of beacons) lamp(x, y + (x < -4000 ? groundY(x, z) : 0), z, RED, { size: 10, mode: BLINK, phase: (Math.abs(x * 0.013 + z * 0.007)) % 1, least: 3.2 });
  within('item:tower2', () => { lamp(262, 60.4, -585, RED, { size: 11, mode: BLINK, phase: 0.35, least: 3.4 }); });
  within('zone:cargo', () => { for (const [x, y, z] of [[1724, 15.2, -325], [1724, 15.2, -612], [1568, 15.0, -596]]) lamp(x, y, z, RED, { size: 9, mode: BLINK, phase: (Math.abs(x * 0.017)) % 1, least: 3 }); });
  pools.done();

  const g = new THREE.BufferGeometry(), put = (name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); put('position', pos, 3); put('aA', A, 3); put('aB', B, 3); put('aLook', look, 4); put('aHow', how, 4);
  const uniforms = { uSlots: slots.uniform, uOn: { value: new THREE.Vector4() }, uTime: { value: 0 }, uPx: { value: 800 }, uFog: { value: 0 } }, size = new THREE.Vector2();
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false }));
  points.name = 'lights'; points.frustumCulled = false; points.renderOrder = 11;
  points.onBeforeRender = (r) => { r.getDrawingBufferSize(size); uniforms.uPx.value = size.y; };
  return {
    points, count: pos.length / 3, floodlights: false,
    update(dt, env) {
      const dark = Math.min(1, env.night * 1.6), dim = Math.min(1, dark + env.fog * 0.9 + env.rain * 0.45 + env.snow * 0.3); uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
      uniforms.uOn.value.set(Math.max(0.2, dim), Math.min(1, dark + env.fog * 0.5), dim, 0); uniforms.uFog.value = env.fog * 0.0022 + (env.rain + env.flakes) * 0.0002;
      const k = this.floodlights ? 1.9 : 0.8; pools.power.set(k, k, 0.9, Math.max(dark, env.snow * 0.4, env.fog * 0.3));      // warm light on the ground in bad weather too
    },
    dispose() { g.dispose(); points.material.dispose(); },
  };
}
