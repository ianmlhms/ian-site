/* The player's car in six looks (they all drive the same), its shadow on the ground, and the see-through cars of the ghosts. */
import { createCarModel } from '../../lux-roam/car-model.js';
import { CAR_DESIGNS, trafficDesigns } from '../../lux-roam/car-designs.js';
import { buildBody } from '../../lux-roam/car-body.js';
import { contactShadow } from '../../lux-roam/car-material.js';
import { SPEC } from '../../lux-roam/motor-pool.js';
import { headingOf } from '../car.js';
import { plainMaterial } from './materials.js';

const T = window.THREE;
const STAND = 0.5;                     // m from the ground to the middle of the car (car.js) when it stands
const other = trafficDesigns(SPEC);
const DESIGNS = { ...CAR_DESIGNS, estate: other.estate, suv: other.suv, van: other.van };
const MOVING = 2;                      // the layer of what throws a moving shadow (sun-shadow.js)

/** `needs`: how many medals, or how many of them in gold, open the look. */
export const LOOKS_OF_CARS = Object.freeze([
  { id: 'hatch', colour: 'red', medals: 0, gold: 0 }, { id: 'estate', colour: 'blue', medals: 1, gold: 0 }, { id: 'suv', colour: 'green', medals: 3, gold: 0 },
  { id: 'taxi', colour: 'yellow', medals: 0, gold: 1 }, { id: 'van', colour: 'white', medals: 7, gold: 0 }, { id: 'coupe', colour: 'orange', medals: 0, gold: 3 },
]);

export function createPlayer(env, lookId) {
  const look = (id) => LOOKS_OF_CARS.find((l) => l.id === id) || LOOKS_OF_CARS[0];
  const model = createCarModel({ colourId: look(lookId).colour, designId: 'hatch', material: { uniforms: env.uniforms } });
  const set = (id) => { model.setDesign(DESIGNS[look(id).id]); model.setColour(look(id).colour); };
  if (look(lookId).id !== 'hatch') set(lookId);
  model.group.children.find((m) => m.name === 'car-shadow').visible = false;          // it flies with the car; ours stays on the ground
  const blob = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: contactShadow(), color: 0, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  blob.renderOrder = 1;
  const up = new T.Vector3(), turn = new T.Quaternion(), Y = new T.Vector3(0, 1, 0), lampAt = new T.Vector3(), lampTo = new T.Vector3();
  const state = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, lean: 0, squat: 0, speed: 0, steer: 0, braking: false, reversing: false };
  return {
    group: model.group, blob, set,
    /** `p` is the drawn pose: place and turn between two steps; `c` the car itself. */
    show(p, c, braking, dt, surface) {
      Object.assign(state, { heading: headingOf(c), speed: c.forward, steer: c.steer * 0.5, braking: braking && c.forward > 0.5, reversing: c.forward < -0.5 });
      model.apply(state, dt, { head: env.state.lamp, night: env.state.night });
      const g = model.group; g.quaternion.copy(p.q); up.copy(Y).applyQuaternion(p.q); g.position.copy(p.p).addScaledVector(up, -STAND);
      model.wheels.forEach((w, k) => { const at = (c.press[k] - 0.14) * 0.9; w.pivot.position.y += Math.max(-0.16, Math.min(0.12, at)); });
      // the shadow on the ground shows where the car will come down
      surface.query(p.p.x, p.p.z, p.p.y + 0.3);
      const high = Math.max(0, p.p.y - surface.h - STAND), grow = 1 + high * 0.04;
      turn.setFromUnitVectors(Y, up.set(surface.nx, surface.ny, surface.nz)); blob.position.set(p.p.x, surface.h + 0.05, p.p.z);
      blob.quaternion.copy(turn).multiply(new T.Quaternion().setFromAxisAngle(Y, -state.heading)); blob.scale.set(4.9 * grow, 1, 2.5 * grow); blob.material.opacity = Math.max(0.28, 0.8 - high * 0.12);
      lampAt.copy(p.p).addScaledVector(up.set(c.fx, c.fy, c.fz), 2); lampAt.y += 0.35; lampTo.set(c.fx, c.fy - 0.1, c.fz); env.setLamp(lampAt, lampTo);
    },
  };
}

/** A ghost: one colour, see-through, and fainter the closer it is to the camera or to the player. */
export function createGhost(env, colour) {
  const body = buildBody(DESIGNS.coupe).geometry(), solid = plainMaterial(env, { colorWrite: false }), glass = plainMaterial(env, { transparent: true, depthWrite: false, depthFunc: T.LessEqualDepth });
  glass.uniforms.uColour.value.set(...colour); glass.uniforms.uGlowing.value = 0.65;
  const group = new T.Group(), a = new T.Mesh(body, solid), b = new T.Mesh(body, glass), up = new T.Vector3();
  a.renderOrder = 12; b.renderOrder = 13;                                                          // after the world and the sky: first its depth, then its colour
  group.add(a, b); group.visible = false;
  return {
    group,
    show(pose, player, camera) {
      group.visible = !!pose; if (!pose) return;
      const c = pose; group.quaternion.set(c.qx, c.qy, c.qz, c.qw); up.set(0, 1, 0).applyQuaternion(group.quaternion); group.position.set(c.x, c.y, c.z).addScaledVector(up, -STAND);
      const near = Math.min(group.position.distanceTo(camera.position) - 5, group.position.distanceTo(player) - 1.5);
      const alpha = 0.55 * Math.min(1, Math.max(0, near / 7)); glass.uniforms.uAlpha.value = alpha; group.visible = alpha > 0.03;
    },
  };
}
export { MOVING };
