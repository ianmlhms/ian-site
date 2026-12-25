/* Everything that is drawn from the state of the sim: planes, vehicles, people, their shadows, lamps and smoke. */
import { createPlanes } from './planes.js';
import { createVehicles } from './vehicles.js';
import { createBlobs, createGlows, createPuffs, createTrails } from './effects.js';
import { createMirror } from './mirror.js';

export function createActors(THREE, { stage, env, world, models, quality }) {
  const { scene, renderer } = stage, mirror = createMirror(THREE, { renderer, scene, air: env.air }); mirror.enabled = quality !== 'low';
  const blobs = createBlobs(THREE, { scene }), glows = createGlows(THREE, { scene, renderer, air: env.air }), puffs = createPuffs(THREE, { scene, renderer, env }), trails = createTrails(THREE, { scene, env });
  glows.points.layers.enable(2);
  const shared = { scene, models, env, mirror, groundY: world.groundY, blobs, glows, puffs, quality };
  const planes = createPlanes(THREE, shared), vehicles = createVehicles(THREE, { ...shared, planes, world });
  stage.onBeforeRender = (cam) => mirror.render(cam, env.wet);
  return {
    planes, vehicles, mirror, puffs,
    /** dt = play seconds, real = real seconds */
    update(state, dt, real) {
      const camera = stage.view || stage.camera; blobs.begin(); glows.begin();
      if (state) { planes.update(state, dt, real, camera, stage.size.h); vehicles.update(state, dt, real, camera); }
      blobs.end((env.sun.castShadow ? 0.34 : 0.52) * (1 - 0.35 * env.night)); glows.end(1 + env.fog * 0.8 + env.rain * 0.3); puffs.update(real); trails.update(real);
    },
    setQuality(q) { mirror.enabled = q !== 'low'; planes.setQuality(q); vehicles.setQuality(q); },
    setProfile(p) {
      if (!p) return;
      mirror.setProfile(p);
      planes.setProfile(p);
      vehicles.setProfile(p);
      trails.setEnabled(p.effects >= 0.45);
    },
    clear() { planes.clear(); vehicles.clear(); puffs.clear(); },
    dispose() {
      stage.onBeforeRender = null;
      planes.dispose();
      vehicles.dispose();
      mirror.dispose();
      blobs.dispose();
      glows.dispose();
      puffs.dispose();
      trails.dispose();
    },
  };
}
