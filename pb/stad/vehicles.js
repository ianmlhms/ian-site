export function createVehicles({ world }) {
  const group = new THREE.Group();
  return { model: { group, wheels: [] }, state: { x: 0, y: 0, z: 0, speed: 0, heading: 0, vx: 0, vz: 0, slip: 0 }, collide: () => null, camera: () => null, draw() {}, personVisible: true, busy: false, use: () => null, step: () => false, near: () => null, marks: () => [], beacon: () => null, stop() {}, bring() {}, reset() {}, look() {}, nextCamera() {}, jump() {} };
}
