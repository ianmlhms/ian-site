/* Findel, fly part: the plane in the world and the camera: cockpit, chase, replay from the grass. */
import { APPROACH, DEG, clamp, lerp, smooth } from "./config.js";

const CABIN = 10;        // the cockpit is drawn 10 times larger around the eye: same picture, and the near plane can stay far enough away for a clean depth buffer
const NEAR = 1.4, FAR = 30000, CABIN_ORDER = 50;
const SEAT_TILT = 6 * DEG;     // the whole cockpit sits a little lower around the eye: more ground over the panel, and the screens stay in the picture

export function createView(THREE, { scene }) {
  const camera = new THREE.PerspectiveCamera(50, 1, NEAR, FAR); camera.name = "fly";
  const rig = new THREE.Group(); rig.rotation.order = "YZX"; scene.add(rig);
  const cabinRig = new THREE.Group(); cabinRig.rotation.order = "YZX"; scene.add(cabinRig);
  const seat = new THREE.Group(); seat.rotation.z = -SEAT_TILT; cabinRig.add(seat);
  const eye = new THREE.Vector3(), v = new THREE.Vector3(), aim = new THREE.Vector3(), chase = new THREE.Vector3(), look = new THREE.Vector3(), q = new THREE.Quaternion(), qLook = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, "YXZ");
  // everything outside is finished (rain and smoke too) when the cockpit is drawn: wipe the depth, then nothing from outside can poke through the panel
  const wipe = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthTest: false }));     // depthWrite stays on: a closed depth mask would also block the clear
  wipe.frustumCulled = false; wipe.renderOrder = CABIN_ORDER - 1; wipe.onAfterRender = (renderer) => renderer.clearDepth(); cabinRig.add(wipe);
  let plane = null, cabin = null, type = null, mode = "cockpit", portrait = false, aspect = 1, jolt = 0, joltT = 9, lookYaw = 0, lookDown = 0, fresh = true, fovNow = 50, calm = 1, t = 0, nod = 0;

  const drop = (o) => { if (!o) return; o.parent?.remove(o); o.userData.anim?.dispose?.(); };

  return {
    camera, rig, get plane() { return plane; }, get cabin() { return cabin; }, get mode() { return mode; },
    load(models, spec, typeId, airline, quality, frame) {
      drop(plane); drop(cabin); type = spec; this.frame = frame; fresh = true; jolt = 0; joltT = 9; t = 0; nod = 0;
      calm = globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? 0 : 1;
      plane = models.createPlane(THREE, { type: typeId, airline, quality }); rig.add(plane);
      cabin = models.createCockpit(THREE, { type: typeId }); seat.add(cabin);
      cabin.traverse((o) => { o.castShadow = false; o.frustumCulled = false; o.renderOrder += CABIN_ORDER; for (const m of [].concat(o.material || [])) m.transparent = true; });
      const e = cabin.userData.eye || v.set(0, 0, 0); cabin.position.copy(e).multiplyScalar(-CABIN); cabin.scale.setScalar(CABIN);
      const at = plane.userData.anchors?.cockpit; eye.set(at ? at.x : spec.len * 0.42, at ? at.y : spec.eye, at ? at.z : 0);
    },
    setMode(m) { mode = m === "chase" ? "chase" : "cockpit"; fresh = true; },
    resize(w, h) { aspect = Math.max(0.3, w / Math.max(1, h)); portrait = aspect < 1; camera.aspect = aspect; },
    bump(power) { jolt = Math.max(jolt, clamp(power, 0, 1.4)); joltT = 0; },

    place(b, frame) {
      rig.position.set(frame.x(b.s), b.y, frame.z(b.c)); rig.rotation.set(b.phi, -frame.h(b.psi), b.theta);
      rig.updateMatrixWorld(true);
    },

    /** dt in real seconds, rough 0..1 */
    update(dt, b, frame, rough, onGround) {
      dt = Number.isFinite(dt) && dt > 0 ? clamp(dt, 0, 0.1) : 0;
      t += dt; joltT += dt;
      const speed = clamp(b.V / 75, 0, 1.2), roll = onGround ? clamp(b.us / 60, 0, 1) : 0;
      const hum = calm * (rough * 0.5 + roll * 0.35 + 0.03), hit = calm * jolt * Math.exp(-joltT * 3.2);
      const sx = (Math.sin(t * 31) + Math.sin(t * 47.3 + 1)) * 0.5, sy = (Math.sin(t * 37.7 + 2) + Math.sin(t * 59.1)) * 0.5;
      const thump = hit * Math.sin(joltT * 21);
      const inside = mode === "cockpit";
      cabinRig.visible = inside; if (plane) plane.visible = !inside;
      const base = portrait ? clamp(2 * Math.atan(Math.tan((inside ? 28 : 27) * DEG) / aspect) / DEG, 50, 80) : clamp(2 * Math.atan(Math.tan((inside ? 34 : 33) * DEG) / aspect) / DEG, 34, 58);
      const want = base * (1 + 0.05 * roll * calm); fovNow = fresh || calm === 0 ? want : fovNow + (want - fovNow) * Math.min(1, dt * 3);
      if (Math.abs(camera.fov - fovNow) > 0.01 || fresh) { camera.fov = fovNow; } camera.updateProjectionMatrix();

      if (inside) {
        cabinRig.position.copy(rig.localToWorld(v.copy(eye))); cabinRig.rotation.copy(rig.rotation);
        // the pilot looks a little towards the runway, less and less the closer it gets
        const dx = APPROACH.aim + 250 - b.s, toRunway = Math.atan2(-b.c, Math.max(80, dx)) - b.psi;
        const yaw = calm > 0 && b.y > 12 ? clamp(toRunway, -0.5, 0.5) * 0.45 * smooth(10, 60, b.y) : 0;
        lookYaw += (yaw - lookYaw) * (fresh || calm === 0 ? 1 : Math.min(1, dt * 1.6));
        const down = fovNow * (portrait ? 0.17 : 0.15) * DEG + (onGround ? 0 : b.theta * 0.45);       // horizon in the upper half, the screens below, also while the nose is up
        lookDown += (down - lookDown) * (fresh || calm === 0 ? 1 : Math.min(1, dt * 3));
        nod += ((b.g - 1) * 0.02 * calm - nod) * Math.min(1, dt * 5);
        camera.position.copy(cabinRig.position); camera.position.y += thump * 0.5 + nod + sy * hum * 0.02;
        eul.set(-lookDown + thump * 0.028 + sy * hum * 0.0035, -Math.PI / 2 - lookYaw, sx * hum * 0.003 + thump * 0.012);
        camera.quaternion.copy(rig.quaternion).multiply(q.setFromEuler(eul));
      } else {
        const back = type.len * (portrait ? 1.75 : 1.3) + 12, up = type.len * 0.36 + 5;
        const h = -frame.h(b.psi * 0.8 + Math.atan2(b.uc, Math.max(20, b.us)) * 0.2);
        v.set(-back, up, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, h).add(rig.position); v.y = Math.max(v.y - b.gamma * back * 0.6, 4);
        chase.copy(v);
        aim.set(back * (portrait ? 1.2 : 1.6), portrait ? -up * 0.1 : 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, h).add(rig.position); aim.y = Math.max(2, aim.y + b.gamma * back * 1.2);
        if (fresh) look.copy(aim); else look.lerp(aim, Math.min(1, dt * 7));
        if (fresh) camera.position.copy(chase); else { camera.position.x = chase.x; camera.position.z += (chase.z - camera.position.z) * Math.min(1, dt * 5); camera.position.y += (chase.y - camera.position.y) * Math.min(1, dt * 6); }
        camera.position.y += thump * 0.8 + sy * hum * 0.12; camera.position.z += sx * hum * 0.08;
        camera.lookAt(look); camera.rotateZ(-b.phi * 0.18 * calm + thump * 0.01);
      }
      fresh = false; camera.updateMatrixWorld();
    },

    /** From the grass beside the touchdown point; the plane rushes past. k = 0 on the first picture; card 0..1 moves the plane out from behind the score card. */
    replay(touch, frame, k, dt, card = 0) {
      if (!plane || !type) return;
      cabinRig.visible = false; plane.visible = true;
      const side = (type.span * 0.5 + 36);        // from the south-east, the terminal is behind the plane
      camera.position.set(frame.x(touch.dist + type.len * 1.5), 2.2 + type.len * 0.02, side);
      v.copy(rig.position); v.y += type.len * 0.09; v.x += frame.sign * type.len * 0.03;
      if (k === 0) look.copy(v); else look.lerp(v, Math.min(1, dt * 14));
      camera.lookAt(look);
      const d = camera.position.distanceTo(v), fit = 2 * Math.atan(type.len * (portrait ? 0.6 : 0.52) / d / Math.min(1, aspect)) / DEG;
      camera.fov = clamp(fit, 12, 76); camera.updateProjectionMatrix(); if (card) { if (portrait) camera.rotateX(-camera.fov * DEG * 0.27 * card); else camera.rotateY(-camera.fov * DEG * aspect * 0.2 * card); } camera.updateMatrixWorld(); fresh = true;
    },
    show(on) { rig.visible = on; cabinRig.visible = on && mode === "cockpit"; },
    clear() { drop(plane); drop(cabin); plane = cabin = null; },
    dispose() { this.clear(); scene.remove(rig, cabinRig); wipe.geometry.dispose(); wipe.material.dispose(); },
  };
}
export { lerp };
