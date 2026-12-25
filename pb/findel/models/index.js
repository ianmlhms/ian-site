/* Findel models: aircraft, ground vehicles, people, cockpit. Contract in ../DESIGN.md 4.3, details in ../NOTES-models.md. */
export { createPlane } from './plane.js';
export { TYPES as PLANE_TYPES } from './types.js';
export { createVehicle, VEHICLE_KINDS } from './vehicles.js';

export { createCrowd, POSE, WORKER } from './crowd.js';

export function createCockpit(THREE, { type }) {
  const g = new THREE.Group(), none = () => {}, dash = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, 2.2), new THREE.MeshStandardMaterial({ color: 0x3a4048 })); dash.position.set(.95, -.62, .53); g.add(dash);
  g.userData.anim = { yoke: none, throttle: none, needles: none, lights: none, dispose: none }; g.userData.eye = new THREE.Vector3(0, 0, 0); return g;
}
