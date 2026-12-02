/* The chase camera: low behind the surfer, looking along the wave (the direction he moves relative to the wave, so a trim down the line
 * looks down the line), springy, never inside the wave unless it follows him under water (duck dive, wipeout). */
import { CAMERA, WAVE } from './config.js';
import { clamp } from './noise.js';

const THREE = window.THREE;

export function createChaseCam(camera, ocean) {
  const pos = new THREE.Vector3(0, 3, 30), look = new THREE.Vector3(0, 0, 0);
  const want = new THREE.Vector3(), wantLook = new THREE.Vector3();
  let fx = 0, fz = -1, mode = 'chase';
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };

  return {
    get mode() { return mode; },
    setMode(m) { mode = m; },
    snap(t) { this.update(1, t, true); },
    /** t = { x, y, z, vx, vz, phi, mode, speed, sink, inTube } */
    update(dt, t, instant = false) {
      const riding = t.mode === 'ride' || t.mode === 'air';
      // forward: on a wave the motion relative to the wave, else the board's heading
      let dx, dz;
      if (riding) {
        dx = t.vx; dz = t.vz + WAVE.speed * 0.75;
        const l = Math.hypot(dx, dz);
        if (l > 0.6) { dx /= l; dz /= l; } else { dx = Math.cos(t.phi); dz = Math.sin(t.phi); }
        if (t.mode === 'air') { dx = fx; dz = fz; }
      } else { dx = Math.cos(t.phi); dz = Math.sin(t.phi); }
      const k = instant ? 1 : 1 - Math.exp(-dt * (riding ? 3.2 : 2.2));
      fx += (dx - fx) * k; fz += (dz - fz) * k;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const under = t.mode === 'wipe' || t.mode === 'fall' || t.mode === 'duck';
      let dist = riding ? CAMERA.dist + clamp(t.speed - 8, 0, 6) * 0.12 : CAMERA.paddleDist;
      let height = riding ? CAMERA.height : CAMERA.paddleHeight;
      if (mode === 'far') { dist *= 2.2; height *= 2.2; }
      if (t.inTube) { dist *= 1.35; height *= 0.72; }
      want.set(t.x - fx * dist, t.y + height, t.z - fz * dist);
      if (riding) { want.x += fz * 0.6; want.z -= fx * 0.6; }        // a little to the open side (the shoulder), so the face shows
      if (under) { want.set(t.x - fx * 3.2, t.y + 0.35, t.z - fz * 3.2); }
      else {
        // keep out of the water: above the top surface, unless the camera is in the air pocket of the barrel
        ocean.sample(want.x, want.z, want.y + 60, smp);
        const top = smp.y;
        if (want.y < top + 0.55) {
          ocean.sample(want.x, want.z, want.y, smp);
          const inPocket = Number.isFinite(smp.gap) && want.y > smp.y + 0.45 && want.y < smp.y + smp.gap - 0.35;
          if (!inPocket) want.y = top + 0.55;
        }
      }
      const ahead = riding ? CAMERA.lookAhead : 5;
      wantLook.set(t.x + fx * ahead, t.y + (riding ? 0.95 : 0.55), t.z + fz * ahead);
      if (under) wantLook.set(t.x + fx * 2, t.y, t.z + fz * 2);
      const kp = instant ? 1 : 1 - Math.exp(-dt * (under ? 3 : riding ? 5.5 : 3.5));
      const kl = instant ? 1 : 1 - Math.exp(-dt * 8);
      pos.lerp(want, kp); look.lerp(wantLook, kl);
      camera.position.copy(pos);
      camera.lookAt(look);
      const fov = CAMERA.fov + clamp(t.speed - 6, 0, 10) * 0.9;
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      return { focus: pos.distanceTo(want.set(t.x, t.y + 0.9, t.z)) };
    },
  };
}
