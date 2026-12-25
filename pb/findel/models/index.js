/* Findel models: aircraft, ground vehicles, people, cockpit. Contract in ../DESIGN.md 4.3, details in ../NOTES-models.md. */
export { createPlane } from './plane.js';
export { TYPES as PLANE_TYPES } from './types.js';
const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };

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
