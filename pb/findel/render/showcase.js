/* After a purchase: the camera goes to the new thing, and what the world does not build itself (vehicles, a new airline's plane) rolls in. */
import { STAND_BY_ID } from '../airport.js';
import { CATALOG_BY_ID, AIRLINES } from '../sim/career.js';
import { vehicleKindOf } from '../ui/shop.js';

const ROLL_S = 2.4, ROLL_M = 34;
/** places of the things the world grows by itself (world/extras.js): x, z, distance, and the way to look (+90° from the forecourt, -90° from the apron) */
const AIRSIDE = -Math.PI / 2, LANDSIDE = Math.PI / 2;
const SPOT = { terminal: [780, -580, 230, AIRSIDE], shops: [750, -660, 120, LANDSIDE], gardens: [765, -678, 100, LANDSIDE], terrace: [706, -536, 90, AIRSIDE], tower2: [262, -585, 220, AIRSIDE], tower: [-217, -345, 200, AIRSIDE] };

export function createShowcase(THREE, { scene, models, rig, shots, groundY }) {
  let thing = null, t = 0;
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  function clear() { if (!thing) return; scene.remove(thing); thing = null; }
  /** stands behind it along its own +x, so it drives forwards onto the spot */
  function roll(object, x, z, h) {
    thing = object; t = 0;
    to.set(x, groundY(x, z), z); from.set(x - Math.cos(h) * ROLL_M, to.y, z - Math.sin(h) * ROLL_M);
    object.rotation.y = -h; object.position.copy(rig.reducedMotion ? to : from); scene.add(object);
  }
  const fly = (x, z, dist, yaw) => rig.flyTo(yaw === undefined ? { x, z, dist } : { x, z, dist, yaw, tilt: 0.12 }, 1.8);
  return {
    clear,
    /** `owned` = the stand ids of the airport with the new thing */
    show(id, owned) {
      clear();
      const entry = CATALOG_BY_ID[id];
      if (!entry) return;
      const home = STAND_BY_ID[owned[0]], base = id.split(':')[0];
      if (entry.effect.stand) { const s = STAND_BY_ID[entry.effect.stand]; fly(s.x, s.z, 150); return; }
      if (entry.effect.vehicle && home) {
        const x = home.x + Math.cos(home.h) * 4, z = home.z + Math.sin(home.h) * 4;
        roll(models.createVehicle(THREE, { kind: vehicleKindOf(id) }), x, z, home.h + Math.PI / 2); fly(x, z, 55); return;
      }
      if (entry.effect.airline && home) {
        const plane = models.createPlane(THREE, { type: AIRLINES[entry.effect.airline].ladder[0][0], airline: entry.effect.airline });
        roll(plane.group ?? plane, home.x, home.z, home.h); fly(home.x, home.z, 90); return;
      }
      if (entry.effect.tier) {
        const list = Object.values(STAND_BY_ID).filter(s => s.tier === entry.effect.tier);
        if (list.length) { fly(list.reduce((n, s) => n + s.x, 0) / list.length, list.reduce((n, s) => n + s.z, 0) / list.length, 420); return; }
      }
      const spot = SPOT[base];
      if (spot) fly(...spot); else shots.go(base === 'lights' || base === 'ils' ? 'runway' : 'apron', 1.8);
    },
    update(dt) {
      if (!thing || t >= 1) return;
      t = rig.reducedMotion ? 1 : Math.min(1, t + dt / ROLL_S);
      thing.position.lerpVectors(from, to, 1 - (1 - t) ** 3);
    },
  };
}
