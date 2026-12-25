/* First simple stage: right sizes, right anchors, all hooks. The detailed models replace the bodies behind the same API. */
import { TYPES, anchorPoints, toLocal } from './types.js';
const COLOURS = { gutland: 0x1f8a4c, eislek: 0x17356e, minett: 0xb5482f, musel: 0x7b1e3a, kueb: 0x26262b, nordpol: 0x8fd0ea, sonn: 0xf28a1e, grouss: 0x6a3fa0 };
const clamp = (v) => Math.min(1, Math.max(0, v));
const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };

export function createPlane(THREE, { type, airline }) {
  const s = TYPES[type]; if (!s) throw new Error('unknown plane type ' + type);
  const g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: .5 }), col = new THREE.MeshStandardMaterial({ color: COLOURS[airline] ?? 0x888888, roughness: .5 }), dark = new THREE.MeshStandardMaterial({ color: 0x333338 });
  const add = (key, make, mat, p, parent = g) => { const m = new THREE.Mesh(cached(type + key, make), mat); m.position.set(...p); m.castShadow = true; parent.add(m); return m; };
  add('body', () => new THREE.CapsuleGeometry(s.body.h / 2, s.length - s.body.h, 6, 18).rotateZ(Math.PI / 2), white, toLocal(s, s.length / 2, 0, 0));
  const slab = (st, dih, t) => { const p = [], quad = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d); for (const side of [1, -1]) for (let i = 1; i < st.length; i++) for (const y of [t / 2, -t / 2]) { const [z0, x0, c0] = st[i - 1], [z1, x1, c1] = st[i], a = [-x0, y + z0 * dih, z0 * side], b = [-x1, y + z1 * dih, z1 * side], c = [-x1 - c1, y + z1 * dih, z1 * side], d = [-x0 - c0, y + z0 * dih, z0 * side]; quad(a, b, c, d); quad(d, c, b, a); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.computeVertexNormals(); return q; };
  add('wing', () => slab(s.wing.stations, s.wing.dihedral, .3), white, toLocal(s, s.wing.X, s.wing.y, 0));
  const st = s.stab; add('stab', () => slab([[0, 0, st.chord], [st.span / 2, st.sweep * st.span / 2, st.tip]], st.dihedral, .2), white, toLocal(s, st.X, st.tee ? s.fin.top : st.y, 0));
  const f = s.fin, h = f.top - s.body.h * .4; add('fin', () => slab([[0, 0, f.chord], [h, f.sweep * h, f.tip]], 0, .3).rotateX(-Math.PI / 2), col, toLocal(s, f.X, s.body.h * .4, 0));
  for (const e of s.engines) for (const side of e.z ? [1, -1] : [1]) add('eng' + s.engines.indexOf(e), () => new THREE.CylinderGeometry(e.r, e.r * .8, e.len, 18).rotateZ(-Math.PI / 2), col, toLocal(s, (e.X ?? s.wing.X + e.z * .6 - e.ahead) + e.len / 2, e.y, e.z * side));
  const gear = new THREE.Group(); g.add(gear);
  for (const m of [{ ...s.gear.nose, z: 0 }, ...s.gear.main]) for (const side of m.z ? [1, -1] : [1]) add('wheel' + m.z + (m.X ?? ''), () => new THREE.CylinderGeometry(m.r, m.r, .9, 14).rotateX(Math.PI / 2), dark, [m.X ? s.gearX - m.X : 0, m.r, m.z * side], gear);
  const none = () => {};
  g.userData.anim = { gear: (v) => { gear.visible = clamp(v) > .02; gear.scale.y = Math.max(.02, clamp(v)); }, flaps: none, engines: none, lights: none, doors: none, steer: none, rudder: none, elevator: none, aileron: none, dispose: () => [white, col, dark].forEach((m) => m.dispose()) };
  g.userData.anchors = Object.fromEntries(Object.entries(anchorPoints(s)).map(([k, v]) => [k, new THREE.Vector3(...v)]));
  g.userData.spec = s; return g;
}

const VEHICLES = { bags: [3.2, 1.7, 1.5, 0xf2c230], fuel: [9, 3, 2.6, 0x2f7fd0], stairs: [8, 4, 2.4, 0xf0f0f0], bus: [13, 3, 3, 0x2fa36b], catering: [8.5, 3.8, 2.5, 0xffffff], tug: [6, 1.6, 2.8, 0xf2c230], belt: [7.5, 1.6, 2.1, 0xf08020], follow: [4.6, 1.9, 2, 0xffd800], snow: [10, 3.4, 4, 0xf08020], deice: [9, 3.6, 2.6, 0xf6f6f6], fire: [11, 3.6, 3, 0xd8241f] };
export function createVehicle(THREE, { kind }) {
  const [l, h, w, c] = VEHICLES[kind] || VEHICLES.bags, g = new THREE.Group(), m = new THREE.Mesh(cached('v' + kind, () => new THREE.BoxGeometry(l, h, w).translate(0, h / 2 + .3, 0)), cached('m' + kind, () => new THREE.MeshStandardMaterial({ color: c })));
  m.castShadow = true; g.add(m); const none = () => {}; g.userData.anim = { wheels: none, beacon: none, lift: none, load: none, dispose: none }; return g;
}

export function createCrowd(THREE, { max }) {
  const mesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.25, 1.2, 3, 8).translate(0, .85, 0), new THREE.MeshStandardMaterial(), max), m = new THREE.Matrix4(), c = new THREE.Color();
  mesh.frustumCulled = false; const group = new THREE.Group(); group.add(mesh);
  return { group, set: (i, x, y, z, h, pose, colour) => { mesh.setMatrixAt(i, m.makeRotationY(-h).setPosition(x, y, z)); mesh.setColorAt(i, c.set(colour)); }, commit: (n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }, dispose: () => mesh.dispose() };
}

export function createCockpit(THREE, { type }) {
  const g = new THREE.Group(), none = () => {}, dash = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, 2.2), new THREE.MeshStandardMaterial({ color: 0x3a4048 })); dash.position.set(.95, -.62, .53); g.add(dash);
  g.userData.anim = { yoke: none, throttle: none, needles: none, lights: none, dispose: none }; g.userData.eye = new THREE.Vector3(0, 0, 0); return g;
}
