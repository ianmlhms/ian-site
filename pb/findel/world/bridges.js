/* Jet bridges: a fixed gangway and round head at the building (in the building meshes), then two tunnels that slide into each other, a cab that turns to the
 * plane and a leg on wheels. All bridges together are four instanced draws.
 *   bridge(standId, t, door)   t 0 = parked, 1 = at the door; door = the plane's anchors.bridge {x ahead, y sill, z sideways, left < 0}, optional */
import { STANDS } from '../airport.js';
import { PAT, Solid } from './solid.js';

const FLOOR = 4.3, MOVE_S = 5, SKIN = 0x5d86a8, FRAME = 0xd5dad9;
const PARK = { S: { x: 14, z: -13, door: { x: 8.6, y: 2.3, z: -1.5 } }, M: { x: 21.5, z: -17, door: { x: 12.6, y: 3.2, z: -2 } }, L: { x: 27, z: -23, door: { x: 24, y: 4.6, z: -2.9 } } };
const ease = (t) => t * t * (3 - 2 * t);

export function buildBridges(THREE, { slots, chunk, material, depth }) {
  const list = STANDS.filter((s) => s.bridge).map((s) => {
    const p = PARK[s.size] || PARK.L, c = Math.cos(s.h), n = Math.sin(s.h), at = (u, v) => [s.x + c * u - n * v, s.z + n * u + c * v], [rx, rz] = at(p.x, p.z), pier = s.id[0] === 'B';
    /* where the gangway leaves the building: the pier runs along z, the walkway and the gate wing along x */
    const wx = pier ? (s.x > 465 ? 472 : 458) : Math.max(rx, 676) > 822 ? 822 : s.x < 640 ? rx : Math.max(rx, 676), wz = pier ? Math.max(-560, Math.min(-412, rz)) : s.x < 640 ? -553.6 : -529.4;
    chunk(s.x, s.z).within(`stand:${s.id}`, () => {
      const q = chunk(s.x, s.z); q.seed = 1; const h = Math.atan2(rz - wz, rx - wx), l = Math.hypot(rx - wx, rz - wz);
      if (l > 1) { q.box((rx + wx) / 2, (rz + wz) / 2, l, 2.9, FLOOR - 0.3, FLOOR + 2.7, 0xb9c4c6, PAT.glass, { h, roof: FRAME, bottom: true }); if (l > 9) q.tube((rx + wx) / 2, (rz + wz) / 2, 0.4, 0.4, 0, FLOOR, FRAME, { seg: 6 }); }
      q.tube(rx, rz, 0.55, 0.55, 0, FLOOR - 0.3, 0xc3c8c8, { seg: 8 }); q.tube(rx, rz, 2.1, 2.1, FLOOR - 0.4, FLOOR + 2.95, SKIN, { seg: 10, pat: PAT.ribs, cap: FRAME });
    });
    const reach = Math.hypot(p.door.x - p.x, p.door.z - 1.8 - p.z);
    return { s, p, c, n, rx, rz, t: 0, goal: 0, door: p.door, built: -1, most: reach + 3, park: at(p.x - (s.size === 'L' ? 3 : 4), p.z + (s.size === 'L' ? 9 : 8)) };
  });
  const byId = new Map(list.map((b) => [b.s.id, b]));

  /* unit shapes along +x: tunnel 1 m long, leg 1 m high */
  const shape = (draw) => { const q = new Solid(THREE, slots); q.seed = 1; draw(q); return q.build(material, depth).geometry; };
  const tunnel = (w, h, col) => shape((q) => {
    q.quad([0, 0, w], [1, 0, w], [1, h * 0.36, w], [0, h * 0.36, w], col); q.quad([0, h * 0.72, w], [1, h * 0.72, w], [1, h, w], [0, h, w], col); q.quad([0, h * 0.36, w], [1, h * 0.36, w], [1, h * 0.72, w], [0, h * 0.72, w], 0x33424c, PAT.glass, { uv: [[0, 1], [9, 1], [9, 2.2], [0, 2.2]] });
    q.quad([1, 0, -w], [0, 0, -w], [0, h * 0.36, -w], [1, h * 0.36, -w], col); q.quad([1, h * 0.72, -w], [0, h * 0.72, -w], [0, h, -w], [1, h, -w], col); q.quad([1, h * 0.36, -w], [0, h * 0.36, -w], [0, h * 0.72, -w], [1, h * 0.72, -w], 0x33424c, PAT.glass, { uv: [[0, 1], [9, 1], [9, 2.2], [0, 2.2]] });
    q.quad([0, h, w], [1, h, w], [1, h, -w], [0, h, -w], FRAME); q.quad([0, 0, -w], [1, 0, -w], [1, 0, w], [0, 0, w], 0x6d7476); q.quad([1, 0, w], [1, 0, -w], [1, h, -w], [1, h, w], FRAME); q.quad([0, 0, -w], [0, 0, w], [0, h, w], [0, h, -w], FRAME);
  });
  const cab = shape((q) => {      // looks along +x to the plane, floor at 0
    q.box(-0.2, 0, 3.4, 3.7, -0.3, 2.9, SKIN, PAT.panels, { roof: FRAME, bottom: true }); q.box(1.75, 0, 0.7, 3.3, -0.2, 2.8, 0x22262a); q.box(1.2, 1.9, 1.1, 0.12, 1.1, 2.3, 0x33424c, PAT.glass); q.box(1.2, -1.9, 1.1, 0.12, 1.1, 2.3, 0x33424c, PAT.glass); q.box(1.9, 0, 0.5, 3.5, 2.75, 3.05, 0xf2c11c);
  });
  const leg = shape((q) => { for (const s of [-1.25, 1.25]) q.box(0, s, 0.5, 0.42, 0.06, 1, FRAME); q.box(0, 0, 0.7, 3.3, 0.06, 0.2, 0xf2c11c); for (const s of [-1.1, 1.1]) q.box(0, s, 1.1, 0.45, 0, 0.17, 0x26282b); });
  const meshes = [tunnel(1.55, 2.7, SKIN), tunnel(1.32, 2.4, 0x86a7c0), cab, leg].map((g, i) => {
    const m = new THREE.InstancedMesh(g, material, list.length); m.name = `bridge ${i}`; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; m.frustumCulled = false; return m;
  });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), P = new THREE.Vector3(), S = new THREE.Vector3();
  const put = (k, i, x, y, z, yaw, pitch, sx, sy, sz) => meshes[k].setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, -yaw, pitch)), S.set(sx, sy, sz)));

  function pose(b, i) {
    const up = Math.max(0.0001, b.built), t = ease(b.t), d = b.door, u = d.x, v = d.z - 2.1, tx = b.s.x + b.c * u - b.n * v, tz = b.s.z + b.n * u + b.c * v;
    const x = b.park[0] + (tx - b.park[0]) * t, z = b.park[1] + (tz - b.park[1]) * t, y = FLOOR + (d.y - 0.05 - FLOOR) * t, dx = x - b.rx, dz = z - b.rz, flat = Math.hypot(dx, dz), yaw = Math.atan2(dz, dx), long = Math.hypot(flat, y - FLOOR), pitch = Math.atan2(y - FLOOR, flat);
    const a = Math.min(long - 1, b.most * 0.58), from = Math.max(1, long - b.most * 0.62), dirX = dx / long, dirY = (y - FLOOR) / long, dirZ = dz / long;
    put(0, i, b.rx + dirX * 1.4, (FLOOR + dirY * 1.4) * up, b.rz + dirZ * 1.4, yaw, pitch, a, up, 1); put(1, i, b.rx + dirX * from, (FLOOR + 0.12 + dirY * from) * up, b.rz + dirZ * from, yaw, pitch, long - from, up, 1);
    put(2, i, x, y * up, z, b.s.h + Math.PI / 2, 0, up, up, up); const g = long - 2.6; put(3, i, b.rx + dirX * g, 0, b.rz + dirZ * g, yaw, 0, 1, Math.max(0.0001, (FLOOR + dirY * g) * up), 1);
  }
  let dirty = true;
  return {
    meshes,
    set(id, t, door) { const b = byId.get(id); if (!b) return; if (door) b.door = door; b.goal = t < 0 ? 0 : t > 1 ? 1 : t; },
    update(dt) {
      list.forEach((b, i) => { const built = slots.value(`stand:${b.s.id}`); if (b.t === b.goal && built === b.built && !dirty) return; const step = dt / MOVE_S; b.t += Math.max(-step, Math.min(step, b.goal - b.t)); b.built = built; pose(b, i); for (const m of meshes) m.instanceMatrix.needsUpdate = true; });
      dirty = false;
    },
    dispose() { for (const m of meshes) { m.geometry.dispose(); m.dispose(); } },
  };
}
