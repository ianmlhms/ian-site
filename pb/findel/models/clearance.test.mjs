/* node pb/findel/models/clearance.test.mjs : no ground vehicle and no waiting person goes through a plane, at any stand, for any type: the drive in, the dock, the drive away. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const THREE = createRequire(import.meta.url)('../../../assets/vendor/three/three-0.160.0.min.js');
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 500 }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 1, height: 1 }) };
const M = await import('./index.js');
const { dockTarget, clearPose, crewSpots } = await import('./clearance.js');
const { drivePlan, sampleRoad, slotOf, areaOf } = await import('../sim/roads.js');
const { STANDS, fits } = await import('../airport.js');
const { TYPES: SIM } = await import('../sim/types.js');

const CELL = 0.3, BIN = 0.4;

/** every triangle of a posed (skinned) model as points about CELL apart */
function surface(root) {
  const out = [], seen = new Set(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], p = new THREE.Vector3(), m = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || mesh.material.transparent) return;
    mesh.skeleton.update();
    const { position: P, skinIndex: J } = mesh.geometry.attributes, index = mesh.geometry.index, count = index ? index.count : P.count;
    for (let t = 0; t + 2 < count; t += 3) {
      for (let k = 0; k < 3; k++) { const i = index ? index.getX(t + k) : t + k; v[k].fromBufferAttribute(P, i).applyMatrix4(m.fromArray(mesh.skeleton.boneMatrices, J.getX(i) * 16)); }
      const n = Math.max(1, Math.ceil(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])) / CELL));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
        p.set(0, 0, 0).addScaledVector(v[0], i / n).addScaledVector(v[1], j / n).addScaledVector(v[2], 1 - (i + j) / n);
        const key = `${Math.round(p.x / CELL)},${Math.round(p.y / CELL)},${Math.round(p.z / CELL)}`;
        if (!seen.has(key)) { seen.add(key); out.push([p.x, p.y, p.z]); }
      }
    }
  });
  return out;
}

const planes = {}, vehicles = {};
for (const type of Object.keys(M.PLANE_TYPES)) planes[type] = surface(M.createPlane(THREE, { type, airline: 'gutland', level: 'near' }));
/** a vehicle as slices along its length: [minY, maxY, minZ, maxZ] */
function envelope(kind, lift) {
  const key = kind + lift.toFixed(2); if (vehicles[key]) return vehicles[key];
  const o = M.createVehicle(THREE, { kind }); o.userData.anim.lift(lift); o.userData.anim.load(1);
  const bins = new Map(); let r = 0;
  for (const [x, y, z] of surface(o)) {
    if (y < 0.12) continue;
    const i = Math.floor(x / BIN), b = bins.get(i) || [y, y, z, z]; bins.set(i, [Math.min(b[0], y), Math.max(b[1], y), Math.min(b[2], z), Math.max(b[3], z)]); r = Math.max(r, Math.hypot(x, z));
  }
  return (vehicles[key] = { bins, r });
}

const REACH = new Set(['stairs', 'catering', 'belt', 'fuel', 'tug']);      // these touch the plane at their contact point on purpose
const CONTACT_M = 1.7, GRAZE = 4;      // points 0.3 m apart: four are a touch (a propeller tip), not a hole
function hits(type, v, pose, plane, contact) {
  const env = envelope(v.kind, v.lift), c = Math.cos(pose.h), n = Math.sin(pose.h), pc = Math.cos(plane.h), pn = Math.sin(plane.h), d = M.DOCK[v.kind];
  const rx = plane.x - pose.x, rz = plane.z - pose.z, far = env.r + 0.5;
  let count = 0, at = null;
  for (const p of planes[type]) {
    const wx = rx + p[0] * pc - p[2] * pn, wz = rz + p[0] * pn + p[2] * pc;
    if (Math.abs(wx) > far || Math.abs(wz) > far) continue;
    const x = wx * c + wz * n, z = wz * c - wx * n, b = env.bins.get(Math.floor(x / BIN));
    if (!b || p[1] < b[0] + 0.05 || p[1] > b[1] - 0.05 || z < b[2] + 0.05 || z > b[3] - 0.05) continue;
    if (contact && REACH.has(v.kind) && Math.hypot(x - d.x, z - d.z) < CONTACT_M) continue;
    count++; at ??= p;
  }
  return count ? { count, at } : null;
}

const worst = new Map();
function note(what, stand, hit) {
  if (!hit || hit.count <= GRAZE) return;
  const old = worst.get(what);
  if (!old) worst.set(what, { stands: new Set([stand]), ...hit }); else { old.stands.add(stand); if (hit.count > old.count) Object.assign(old, hit); }
}

const STEP_M = 1.5;
let poses = 0;
for (const stand of STANDS) for (const [type, sim] of Object.entries(SIM)) {
  if (!fits(sim.size, stand.size) || (sim.needs.belt && areaOf(stand.id) !== 'cargo')) continue;
  const plane = { type, x: stand.x, z: stand.z, h: stand.h };
  const kinds = [...Object.keys(sim.needs), ...(sim.people && !stand.bridge ? ['bus'] : [])];
  for (const kind of kinds) {
    if (kind === 'stairs' && stand.bridge) continue;
    const task = { stand: stand.id, kind, size: sim.size, type };
    const home = slotOf(areaOf(stand.id), homeSlot(stand));
    const legs = [...drivePlan({ x: home.x, z: home.z, home }, task), ...drivePlan({ x: 0, z: 0, ...task }, { area: areaOf(stand.id), slot: homeSlot(stand) })];
    let end = null;
    for (const [n, leg] of legs.entries()) {
      const q = { x: 0, z: 0, h: 0 };
      for (let s = 0; s <= leg.length; s += STEP_M) {
        sampleRoad(leg, s, q);
        if (Math.hypot(q.x - plane.x, q.z - plane.z) > 75) continue;
        const pose = clearPose(plane, kind, q.x, q.z, q.h, M.dockPose, {}); poses++;
        const hit = hits(type, { kind, lift: 0 }, pose, plane, false);
        note(`${type} ${kind} driving`, stand.id, hit);
      }
      if (n === 0) end = q;
    }
    const q = { kind, busy: true, speed: 0, x: end.x, z: end.z, h: end.h }, at = {};
    const docked = dockTarget(plane, q, M.dockPose, at);
    const to = docked ? { x: at.dx, z: at.dz, h: at.dh } : clearPose(plane, kind, end.x, end.z, end.h, M.dockPose, {});
    note(`${type} ${kind} parked${docked ? '' : ' (waiting)'}`, stand.id, hits(type, { kind, lift: docked ? at.up : 0 }, to, plane, true));
    if (docked) for (let k = 0.2; k < 1; k += 0.2) {
      const from = clearPose(plane, kind, end.x, end.z, end.h, M.dockPose, {}), turn = Math.atan2(Math.sin(at.dh - from.h), Math.cos(at.dh - from.h)), pose = { x: from.x + (at.dx - from.x) * k, z: from.z + (at.dz - from.z) * k, h: from.h + turn * k };
      note(`${type} ${kind} sliding`, stand.id, hits(type, { kind, lift: 0 }, pose, plane, true));
    }
  }
}
function homeSlot(stand) { return areaOf(stand.id) === 'pax' ? +(process.env.SLOT || 14) : 0; }      // the north yard (the pier yard drives past the noses of V11/V13)

/* people: the ramp workers, then everybody on foot in a whole played day */
const { createPassengers } = await import('../render/passengers.js');
const { createSim } = await import('../sim/index.js');
const { newCareer, CATALOG } = await import('../sim/career.js');
const TYPES = M.PLANE_TYPES;

function personHit(type, lx, y, lz, anchors) {
  if (Math.hypot(lx - anchors.stairsFront.x, lz - anchors.stairsFront.z) < 1.3) return null;      // in the door
  let count = 0, at = null;
  for (const p of planes[type]) if (Math.abs(p[0] - lx) < 0.25 && Math.abs(p[2] - lz) < 0.25 && p[1] > y + 0.25 && p[1] < y + 1.65) { count++; at ??= p; }
  return count ? { count, at } : null;
}
const anchorsOf = Object.fromEntries(Object.keys(TYPES).map((type) => [type, M.createPlane(THREE, { type, airline: 'gutland', level: 'near' }).userData.anchors]));
for (const type of Object.keys(SIM)) {
  const a = anchorsOf[type], nose = a.tug.x;
  for (const [x, z] of [...crewSpots.bags(a.bags), ...crewSpots.pushback(nose, TYPES[type])]) note(`${type} ramp worker`, '-', personHit(type, x, 0, z, a));
}

let walked = 0;
for (const seed of [1, 2, 3]) {
  const save = { ...newCareer(seed), tier: 6, bought: CATALOG.map((e) => e.id) };
  const sim = createSim({ save, seed, autopilot: true });
  const seen = [], crowd = { set: (i, x, y, z) => { seen[i] = [x, y, z]; } };
  const live = new Map();
  const stubPlanes = { live, toWorld(id, local, out) { const p = live.get(id), c = Math.cos(p.h), n = Math.sin(p.h); return out.set(p.x + local.x * c - local.z * n, local.y, p.z + local.x * n + local.z * c); } };
  const passengers = createPassengers(THREE, { crowd, models: M, planes: stubPlanes, groundY: () => 0 });
  for (let step = 0; step < 2400 && !sim.state.over; step++) {
    sim.step(0.5);
    live.clear();
    for (const p of sim.state.planes) if (p.phase !== 'gone' && p.y < 1) live.set(p.id, { id: p.id, type: p.type, x: p.x, z: p.z, h: p.h, dist: 0, plane: p, shown: { userData: { anchors: anchorsOf[p.type] } } });
    const buses = new Map();
    for (const q of sim.state.vehicles) if (q.kind === 'bus' && !q.hidden) buses.set(q.id, { q, x: q.x, z: q.z, h: q.h, o: { visible: true } });
    const n = passengers.update(sim.state, buses, 0, 140, 1e9, { position: { x: 600, y: 50, z: -450 } });
    for (let i = 0; i < n; i++) {
      const [x, y, z] = seen[i];
      for (const p of live.values()) {
        const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz > 45 * 45) continue;
        walked++;
        const c = Math.cos(p.h), m = Math.sin(p.h);
        note(`${p.type} passenger`, p.plane.stand, personHit(p.type, dx * c + dz * m, y, dz * c - dx * m, anchorsOf[p.type]));
      }
    }
  }
}
console.log(walked, 'passenger places');
assert.ok(walked > 1000, 'the played days had people on foot');

for (const [what, w] of [...worst].sort((a, b) => b[1].count - a[1].count)) console.log(what.padEnd(34), String(w.count).padStart(5), 'points at plane', w.at.map((n) => n.toFixed(1)).join(' '), `(${w.stands.size} stands: ${[...w.stands].slice(0, 5).join(' ')})`);
console.log(poses, 'poses');
if (worst.size) { console.error(`clearance: ${worst.size} cases go through a plane`); process.exit(1); }
console.log('clearance ok');
