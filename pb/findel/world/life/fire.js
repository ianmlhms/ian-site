/* The water arch for a new airline: two engines leave the fire station, drive the taxiways to the plane's stand, wait beside its lead-in,
 * spray while it rolls under, and drive home. Pure logic (no THREE). */
import { NODES, STAND_BY_ID, route, roundPath } from '../../airport.js';
import { KIND } from '../../models/traffic.js';

export const ARCH_S = 26, ARCH_HALF = 40;        // seconds of water; metres of each engine from the plane's line
export const STATION = { x: -708, z: -348 };
const GATE = [[STATION.x, STATION.z], [-722, -344], [-745, -328], [-745, -270], [-700, -215], [-600, -175]];       // station yard -> taxiway B
const SPEED = 34, ACCEL = 8, STEP = 4, NEAR = 150, LEAD = 50, PATIENCE = 200, GAP = 16;

const nodeNear = (x, z) => Object.keys(NODES).reduce((best, id) => (Math.hypot(NODES[id].x - x, NODES[id].z - z) < Math.hypot(NODES[best].x - x, NODES[best].z - z) ? id : best));

/** the way from the station to `spot`, along the taxiways as far as they go */
function wayTo(node, spot) {
  const onWays = route(nodeNear(...GATE[GATE.length - 1]), node, 'S').map((id) => NODES[id]);
  return roundPath([...GATE.map(([x, z]) => ({ x, z })), ...onWays.slice(1), spot], STEP, 20);
}

export function createFireCrew(colour) {
  const engines = [0, 1].map(() => ({ on: false, x: STATION.x, z: STATION.z, h: 0, kind: KIND.fire, colour }));
  const arch = { on: false, t: 0, x: 0, z: 0, h: 0, k: 0, phase: 'home' };
  let ways = [], s = 0, v = 0, plane = null, stand = null;

  function place(i, back) {
    const way = ways[i], e = engines[i], d = Math.max(0, Math.min(way.length - 1.001, (s - i * GAP) / STEP)), k = Math.floor(d), f = d - k, a = way[k], b = way[k + 1];
    e.x = a.x + (b.x - a.x) * f; e.z = a.z + (b.z - a.z) * f; e.h = Math.atan2(b.z - a.z, b.x - a.x) + (back ? Math.PI : 0);
  }
  const lengthOf = () => Math.max(...ways.map((w, i) => (w.length - 1) * STEP + i * GAP));
  function drive(dt, goal) {
    v = Math.min(SPEED, v + ACCEL * dt, Math.sqrt(2 * ACCEL * Math.abs(goal - s)) + 1);
    s = goal > s ? Math.min(goal, s + v * dt) : Math.max(goal, s - v * dt);
    engines.forEach((e, i) => place(i, goal === 0));
    return s === goal;
  }

  return {
    engines, arch,
    /** p = the sim's plane { x, z, h, stand, phase } (or a bare { x, z, h }: the arch is then just ahead of it) */
    salute(p, ahead = 55) {
      if (arch.on) return false;
      plane = p; stand = (p.stand && STAND_BY_ID[p.stand]) || null;
      const h = stand ? stand.h : p.h, x = stand ? stand.x - Math.cos(h) * LEAD : p.x + Math.cos(h) * ahead, z = stand ? stand.z - Math.sin(h) * LEAD : p.z + Math.sin(h) * ahead;
      const node = stand?.entry ?? nodeNear(x, z);
      ways = [-1, 1].map((side) => wayTo(node, { x: x - Math.sin(h) * side * ARCH_HALF, z: z + Math.cos(h) * side * ARCH_HALF }));
      Object.assign(arch, { on: true, phase: 'out', t: 0, k: 0, x, z, h });
      s = 0; v = 0; engines.forEach((e, i) => { e.on = true; place(i, false); });
      return true;
    },
    step(dt) {
      if (!arch.on) return;
      arch.t += dt;
      const next = (phase) => { arch.phase = phase; arch.t = 0; v = 0; };
      if (arch.phase === 'out') {
        if (drive(dt, lengthOf())) { engines.forEach((e) => { e.h = Math.atan2(arch.z - e.z, arch.x - e.x); }); next('wait'); }
      } else if (arch.phase === 'wait') {
        const close = Math.hypot(plane.x - arch.x, plane.z - arch.z) < NEAR || (stand && plane.stand === stand.id && plane.phase === 'parked');
        if (close) next('spray'); else if (arch.t > PATIENCE || plane.phase === 'gone') next('home');
      } else if (arch.phase === 'spray') {
        arch.k = Math.max(0, Math.min(1, arch.t * 1.2, (ARCH_S - arch.t) * 1.2));
        if (arch.t >= ARCH_S) { arch.k = 0; next('home'); }
      } else if (drive(dt, 0)) { arch.on = false; engines.forEach((e) => { e.on = false; }); }
    },
  };
}
