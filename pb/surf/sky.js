/* The sky dome (gradient, sun, painted clouds that drift, stars at night) and the backdrop: an island coast with green hills and palms
 * behind the beach. Original, stylised shapes; everything reads the shared env uniforms. */
import { SKY_GLSL } from './env.js';
import { WAVE } from './config.js';
import { mulberry32, vnoise } from './noise.js';
import { seabedY } from './ocean.js';

const THREE = window.THREE;

const SKY_VS = /* glsl */`varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FS = /* glsl */`varying vec3 vDir; ${SKY_GLSL}
void main() { vec3 d = normalize(vDir); vec3 c = skyColor(d); c = mix(c, uFogColor, clamp(uFogDensity * 140.0 - 0.1, 0.0, 0.85) * smoothstep(0.35, 0.0, d.y));
  c = mix(c, waterHaze(d), step(0.5, uUnder));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky({ scene, env }) {
  const mat = new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);
  return { dome, update(camera) { dome.position.copy(camera.position); } };
}

/* ---------------------------------------------------------------- the coast behind the beach */

/** Merges geometries (position, normal, colour) into one non-indexed geometry: one draw call per material. */
export function mergeGeometries(list) {
  let n = 0;
  const flat = list.map(({ geo, color }) => { const g = geo.index ? geo.toNonIndexed() : geo; n += g.attributes.position.count; return { g, color }; });
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const { g, color } of flat) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < c; i++) { col[(o + i) * 3] = color.r; col[(o + i) * 3 + 1] = color.g; col[(o + i) * 3 + 2] = color.b; }
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function palm(rnd, matrix, trunks, leaves) {
  const h = 6 + rnd() * 5, lean = (rnd() - 0.5) * 0.6;
  const trunkCol = new THREE.Color(0x8a6a48), leafCol = new THREE.Color().setHSL(0.27 + rnd() * 0.05, 0.55, 0.26 + rnd() * 0.08);
  const segs = 5, m = new THREE.Matrix4();
  let x = 0, y = 0;
  for (let i = 0; i < segs; i++) {
    const geo = new THREE.CylinderGeometry(0.16 - i * 0.015, 0.2 - i * 0.015, h / segs + 0.05, 6);
    const nx = x + Math.sin(lean) * (h / segs) * (0.4 + i * 0.25);
    m.makeRotationZ(-Math.atan2(nx - x, h / segs)).setPosition((x + nx) / 2, y + h / segs / 2, 0);
    geo.applyMatrix4(m).applyMatrix4(matrix);
    trunks.push({ geo, color: trunkCol });
    x = nx; y += h / segs;
  }
  for (let i = 0; i < 7; i++) {
    const geo = new THREE.PlaneGeometry(0.9, 4.2, 1, 4);
    const lp = geo.attributes.position;
    for (let k = 0; k < lp.count; k++) { const v = lp.getY(k) + 2.1; lp.setZ(k, -v * v * 0.07); lp.setX(k, lp.getX(k) * (1 - v / 4.6)); }
    geo.translate(0, 2.1, 0);
    geo.computeVertexNormals();
    const e = new THREE.Euler(1.05 + rnd() * 0.35, i / 7 * Math.PI * 2 + rnd() * 0.4, 0, 'YXZ');
    m.makeRotationFromEuler(e).setPosition(x, y, 0);
    geo.applyMatrix4(m).applyMatrix4(matrix);
    leaves.push({ geo, color: leafCol });
  }
}

export function createCoast({ scene, quality }) {
  const rnd = mulberry32(31);
  const group = new THREE.Group();
  // hills: soft low-poly mounds along the coast, greener near, bluer far (the fog does the rest)
  const hills = [];
  for (let i = 0; i < 16; i++) {
    const far = i >= 9;
    const geo = new THREE.IcosahedronGeometry(1, far ? 2 : 3);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setY(k, Math.max(y, -0.2) * (1 + (vnoise(p.getX(k) * 5 + i * 9, p.getZ(k) * 5) - 0.5) * 0.35)); }       // (by position: a corner shared by several triangles stays one corner, no cracks)
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(-560 + (far ? i - 9 : i) * (far ? 150 : 120) + rnd() * 50, -6, (far ? -660 : -370) - rnd() * 80),
      new THREE.Quaternion(), new THREE.Vector3(70 + rnd() * 90, (far ? 75 : 30) + rnd() * 40, 50 + rnd() * 40));
    geo.applyMatrix4(m);
    geo.computeVertexNormals();
    hills.push({ geo, color: new THREE.Color(far ? 0x5d7f68 : 0x4f7a3c).offsetHSL(0, 0, (rnd() - 0.5) * 0.06) });
  }
  group.add(new THREE.Mesh(mergeGeometries(hills), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
  // palms on the dry sand
  const trunks = [], leaves = [];
  const n = quality.cols > 100 ? 46 : 26;
  for (let i = 0; i < n; i++) {
    const x = -380 + rnd() * 820, z = WAVE.beachZ - 36 - rnd() * 40;
    const y = seabedY(x, z);
    if (y < 1) continue;
    const s = 0.9 + rnd() * 0.5;
    const mat = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * Math.PI * 2, 0)), new THREE.Vector3(s, s, s));
    palm(rnd, mat, trunks, leaves);
  }
  if (trunks.length) {
    group.add(new THREE.Mesh(mergeGeometries(trunks), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
    group.add(new THREE.Mesh(mergeGeometries(leaves), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })));
  }
  scene.add(group);
  return { group };
}
