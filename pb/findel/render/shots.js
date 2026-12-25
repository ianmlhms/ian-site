/* Where the camera goes: the passenger side as far as it is bought with its bit of runway, the runway, the apron,
 * the freight side, and the opening flight. Respects reduced motion and never overrides the player's own touch. */
import { STAND_BY_ID } from '../airport.js';

const DEG = Math.PI / 180;
/** ids = the stands the player owns */
export function createShots({ rig }) {
  let owned = [], turn = 0, cut = 0;
  const at = (list) => list.map((id) => STAND_BY_ID[id]).filter(Boolean);
  const box = (list, pad) => { const xs = list.map((s) => s.x), zs = list.map((s) => s.z), x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad; return [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]; };
  const pax = () => at(owned).filter((s) => s.kind !== 'cargo'), cargo = () => at(owned).filter((s) => s.kind === 'cargo');
  const poses = {
    overview() { const b = box(pax(), 45), mid = (b[0].x + b[1].x) / 2; return rig.frame([...b, { x: mid - 130, z: 15 }, { x: mid + 130, z: 15 }]); },
    apron() { return rig.frame(box(pax(), 32), { yaws: [-100, -60, -140, -20, -165] }); },
    cargo() { const c = cargo(); return c.length ? rig.frame(box(c, 45), { yaws: [-80, -120, -40, -160] }) : null; },
    runway() { return rig.frame([{ x: 700, z: -40 }, { x: 700, z: 40 }, { x: -620, z: 40 }, { x: -620, z: -40 }], { yaws: [-150, -168, -12, -30], margin: 0.92, tilt: -3 * DEG }); },
  };
  /** from far away: a cut to the neighbourhood and only the last bit as a flight, nobody wants to see a kilometre of grass */
  function glide(p, seconds) {
    if (rig.reducedMotion) { rig.jump(p); return; }
    const dx = rig.cur.x - p.x, dz = rig.cur.z - p.z, d = Math.hypot(dx, dz);
    if (d > 1500) rig.jump({ ...p, x: p.x + dx / d * 420, z: p.z + dz / d * 420, dist: p.dist * 1.15 });
    rig.flyTo(p, seconds);
  }
  return {
    set owned(ids) { if (ids && ids.length) owned = ids; },
    pose: (name) => poses[name](),
    go(name, seconds = 1.5) { clearTimeout(cut); cut = 0; const p = poses[name](); if (p) glide(p, seconds); return !!p; },
    /** the camera button: overview, runway, apron, freight side, the plane that wants something */
    next(planeId, follow) {
      clearTimeout(cut); cut = 0;
      const list = ['overview', 'runway', 'apron', 'cargo']; if (planeId && follow) list.push('plane');
      for (let i = 0; i < list.length; i++) { turn = (turn + 1) % list.length; const name = list[turn]; if (name === 'plane') { follow(planeId); return name; } if (this.go(name)) return name; }
      return null;
    },
    reset() { turn = 0; },
    /** beside the first plane while it is still in the air, then (unless `stay`) down to the airport; reduced motion jumps straight to overview */
    opening(follow, stay) {
      clearTimeout(cut); cut = 0;
      if (rig.reducedMotion) { rig.jump(poses.overview()); return; }
      if (!follow) { rig.jump({ x: 1750, z: 10, yaw: -178 * DEG, dist: 210, tilt: -7 * DEG }); rig.flyTo(poses.overview(), 5); return; }
      Object.assign(rig.goal, { yaw: 155 * DEG, tilt: -4 * DEG }); follow(105);
      if (!stay) cut = setTimeout(() => { cut = 0; if (rig.following != null && !rig.busy) this.go('overview', 2.6); }, 4200);
    },
    /** back out of the opening at once (a pause, a jump, a touch, the end of the day) */
    cancel() { clearTimeout(cut); cut = 0; },
    title() { const p = poses.overview(); rig.jump({ x: p.x - 40, z: p.z + 20, yaw: p.yaw + 0.5, dist: Math.max(230, p.dist * 0.5), tilt: -6 * DEG }); },
  };
}
