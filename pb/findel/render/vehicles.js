/* Draws sim.state.vehicles (kept and reused per kind with bounded spare pool) and the people: passengers between the
 * stairs and the bus, ramp workers, the marshaller. The sim parks a vehicle somewhere next to the plane; here it
 * slides the last metres to the real door, hold or wing of that model. */
import { STANDS, STAND_BY_ID } from '../airport.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const QUEUE = { heli: 3, bizjet: 4 };       // people walking at the same time; 14 for every other type
const OFF_SHARE = 0.42;       // of the people time in the sim: first everybody gets off, then the others get on
const COATS = [0x2c4a7c, 0xb5452f, 0x3d6b4f, 0xd9a441, 0x59423a, 0x8a8f98, 0xefe9dc, 0x7a3e6b, 0x2a2d33, 0x4f8fb5];
const MAX_PEOPLE = 140, FAR = 900;
const SIDES = [1, -1];
const MAX_SPARE_PER_KIND = 4, MAX_SPARE_TOTAL = 20;

export function createVehicles(THREE, { scene, models, env, mirror, groundY, blobs, glows, planes, world, quality }) {
  const live = new Map(), spare = new Map(), spareOrder = [], v = new THREE.Vector3(), local = new THREE.Vector3(), docks = new Map();
  let level = quality, clock = 0, peopleScale = 1, effectsScale = 1;
  const crowd = models.createCrowd(THREE, { max: MAX_PEOPLE, quality }); scene.add(crowd.group); if (mirror) mirror.add(crowd.group);

  function disposeVehicleObj(o) {
    scene.remove(o);
    o.userData?.anim?.dispose?.();
  }
  function build(kind) {
    const kept = spare.get(kind);
    if (kept && kept.length) {
      const o = kept.pop();
      const idx = spareOrder.indexOf(o); if (idx >= 0) spareOrder.splice(idx, 1);
      if (!kept.length) spare.delete(kind);
      o.visible = true;
      return o;
    }
    const o = models.createVehicle(THREE, { kind, quality: level }), box = new THREE.Box3().setFromObject(o), s = box.getSize(new THREE.Vector3());
    o.userData.size = { l: s.x, w: s.z, h: s.y }; o.userData.poolKind = kind;
    o.traverse((n) => { if (n.isMesh) for (const m of [].concat(n.material)) if (!m.defines || !m.defines.ATM_ACTOR) { m.defines = { ...m.defines, ATM_ACTOR: 1 }; m.needsUpdate = true; } });
    scene.add(o); return o;
  }
  function park(o, kind) {
    o.visible = false;
    let list = spare.get(kind);
    if (list && list.length >= MAX_SPARE_PER_KIND) { disposeVehicleObj(o); return; }
    if (!list) { list = []; spare.set(kind, list); }
    list.push(o);
    spareOrder.push(o);
    while (spareOrder.length > MAX_SPARE_TOTAL) {
      const old = spareOrder.shift();
      const oldList = spare.get(old.userData.poolKind);
      if (oldList) {
        const i = oldList.indexOf(old); if (i >= 0) oldList.splice(i, 1);
        if (!oldList.length) spare.delete(old.userData.poolKind);
      }
      disposeVehicleObj(old);
    }
  }
  function clearSpare() {
    for (const o of spareOrder) disposeVehicleObj(o);
    spareOrder.length = 0;
    spare.clear();
  }
  function drop(a) { park(a.o, a.kind); live.delete(a.id); }

  /** the exact place at the plane, or false while the vehicle still drives. The model side may be the other one than in the sim: then mirrored. */
  function dock(a, q) {
    if (!q.busy || Math.abs(q.speed) > 0.3) return false;
    let plane = null, near = 45 * 45;
    for (const p of planes.live.values()) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < near && (p.plane.phase === 'parked' || p.plane.phase === 'ready')) { near = d; plane = p; } }
    if (!plane) return false; const key = plane.type + q.kind; if (!docks.has(key)) docks.set(key, models.dockPose(plane.type, q.kind));
    const D = docks.get(key), c = Math.cos(plane.h), n = Math.sin(plane.h), dx = q.x - plane.x, dz = q.z - plane.z, lx = dx * c + dz * n, lz = dz * c - dx * n, side = Math.abs(lz - D.z) <= Math.abs(lz + D.z) ? 1 : -1;
    const maxDist = plane.type === 'heli' ? 12.5 : 9;
    if (Math.hypot(lx - D.x, lz - D.z * side) > maxDist || Math.cos(plane.h + D.h * side - q.h) < 0.5) return false;        // waits somewhere near, not at this door
    a.dx = plane.x + D.x * c - D.z * side * n; a.dz = plane.z + D.x * n + D.z * side * c; a.dh = plane.h + D.h * side; a.up = D.lift; return true;
  }

  let people = 0, peopleCap = MAX_PEOPLE, peopleFar = FAR;
  /** passengers in a line between the stairs and the bus (or away to the terminal): first out, then in */
  function passengers(p) {
    if (peopleCap <= 0) return;
    const moved = p.plane.service && p.plane.service.pax; if (!(moved > 0 && moved < 1) || p.plane.phase !== 'parked' || STAND_BY_ID[p.plane.stand]?.bridge) return;
    const at = p.shown.userData.anchors.stairsFront; if (!at || p.dist > peopleFar) return;
    let bus = null; for (const a of live.values()) if (a.kind === 'bus' && Math.hypot(a.x - p.x, a.z - p.z) < 60) bus = a;
    planes.toWorld(p.id, local.set(at.x, 0, at.z - 9), v); const x0 = v.x, z0 = v.z;
    if (bus) v.set(bus.x, 0, bus.z); else planes.toWorld(p.id, local.set(at.x + 26, 0, at.z - 26), v);
    const x1 = v.x, z1 = v.z, len = Math.hypot(x1 - x0, z1 - z0), n = Math.min(Math.max(1, Math.round((QUEUE[p.type] ?? 14) * peopleScale)), Math.floor(len / 2.2)), boarding = moved > OFF_SHARE, dir = boarding ? -1 : 1, h = Math.atan2(z1 - z0, x1 - x0) + (boarding ? Math.PI : 0);
    for (let i = 0; i < n && people < peopleCap; i++) {
      const k = (((i + (clock * 1.3 * dir) / 2.2) % n) + n) % n / n, id = (p.id * 7 + i * 3) % COATS.length, off = Math.sin(i * 5.1 + p.id) * 0.8, x = x0 + (x1 - x0) * k - Math.sin(h) * off, z = z0 + (z1 - z0) * k + Math.cos(h) * off;
      crowd.set(people++, x, groundY(x, z), z, h, (clock * 0.87 + i * 0.37) % 1, COATS[id]);
    }
  }

  const worker = (p, x, z, turn, pose) => { if (people >= peopleCap) return; planes.toWorld(p.id, local.set(x, 0, z), v); crowd.set(people++, v.x, groundY(v.x, v.z), v.z, p.h + turn, pose, models.WORKER); };
  function crew(p) {
    if (peopleCap <= 0 || p.dist > peopleFar || p.y > 1) return;
    const phase = p.plane.phase, spec = p.shown.userData.spec, nose = p.shown.userData.anchors.tug.x;
    if (phase === 'taxiIn' && p.plane.stand) { const s = STAND_BY_ID[p.plane.stand], d = Math.hypot(s.x - p.x, s.z - p.z); if (d > 110 || d < 0.5) return; const c = Math.cos(s.h), n = Math.sin(s.h), x = s.x + c * (nose + 15), z = s.z + n * (nose + 15); if (people < peopleCap) crowd.set(people++, x, groundY(x, z), z, s.h + Math.PI, models.POSE.MARSHAL, models.WORKER); }
    else if (phase === 'parked' && p.plane.service && p.plane.service.bags > 0 && p.plane.service.bags < 1) { const b = p.shown.userData.anchors.bags; worker(p, b.x + 1.2, b.z + 2.2, -1.6, models.POSE.CARRY); worker(p, b.x - 1.4, b.z + 3, 0.4, (clock * 0.7) % 1); }
    else if (phase === 'pushback') worker(p, nose + 1, spec.body.w + 3.5, 0, (clock * 0.7) % 1);
  }

  /** the bridge stays at the door until the last passenger is on board */
  function gangway(p) {
    const q = p.plane, stand = q.stand && STAND_BY_ID[q.stand]; if (!stand || !stand.bridge) return;
    const s = q.phase === 'parked' && q.service; world.bridge(q.stand, s && s.bridge !== undefined && !(s.pax >= 1) ? 1 : 0, p.shown.userData.anchors.bridge);
  }

  return {
    live,
    get spareCount() { return spareOrder.length; },
    setProfile(p) {
      if (!p) return;
      if (Number.isFinite(p.people)) {
        peopleScale = clamp(p.people, 0, 1);
        peopleCap = Math.round(MAX_PEOPLE * peopleScale);
        peopleFar = peopleScale <= 0 ? 0 : FAR * (0.4 + 0.6 * peopleScale);
        if (peopleCap <= 0) { crowd.commit(0); crowd.group.visible = false; }
      }
      if (Number.isFinite(p.effects)) effectsScale = clamp(p.effects, 0, 1);
    },
    update(state, dt, real, camera) {
      const safeReal = clamp(Number.isFinite(real) ? real : 0, 0, 0.1);
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.5);
      clock += safeReal; const ease = 1 - Math.exp(-safeReal * 2.2);
      const blobFar = FAR * (0.45 + 0.55 * effectsScale);
      const glowFar = 1300 * (0.45 + 0.55 * effectsScale);
      for (const q of state.vehicles) {
        let a = live.get(q.id);
        if (a && a.kind !== q.kind) { drop(a); a = null; }
        if (!a) { a = { id: q.id, kind: q.kind, o: build(q.kind), x: q.x, z: q.z, h: q.h, k: 0, dx: 0, dz: 0, dh: 0, up: 0, lift: 0, seen: 0 }; live.set(q.id, a); }
        a.seen = clock; if (mirror && a.shines !== q.busy) { a.shines = q.busy; mirror.add(a.o, false, q.busy); }      // the parked ones save their second picture
        const at = dock(a, q); a.k += ((at ? 1 : 0) - a.k) * ease; if (a.k < 0.002) a.k = 0;
        a.x = q.x + (a.dx - q.x) * a.k; a.z = q.z + (a.dz - q.z) * a.k; a.h = q.h + wrap(a.dh - q.h) * a.k;
        const o = a.o, A = o.userData.anim, y = groundY(a.x, a.z), dist = Math.hypot(a.x - camera.position.x, a.z - camera.position.z); o.visible = dist < 2200;
        if (!o.visible) continue;
        o.position.set(a.x, y, a.z); o.rotation.y = -a.h;
        const s = o.userData.size; if (dist < blobFar) { blobs.add(a.x, y, a.z, s.l * 1.25, s.w * 1.45, a.h); }
        A.wheels((q.speed || 0) * safeDt); a.lift += ((at ? a.up : 0) - a.lift) * ease; A.lift(a.lift); A.load(q.load || 0); A.beacon(q.busy ? clock : 0);
        if (q.busy && dist < glowFar && (clock * 1.3 + a.id * 0.29) % 1 < 0.18) glows.add(a.x, y + s.h + 0.15, a.z, 1, 0.55, 0.08, 1.8 + 2.4 * env.night, 0.5 + 0.5 * env.night);
        if (env.night > 0.25 && Math.abs(q.speed) > 0.5 && dist < glowFar) { const c = Math.cos(a.h), n = Math.sin(a.h); for (const k of SIDES) glows.add(a.x + c * s.l * 0.5 - n * k * s.w * 0.35, y + 0.8, a.z + n * s.l * 0.5 + c * k * s.w * 0.35, 1, 0.94, 0.78, 2.2, 0.8 * env.night); }
      }
      for (const a of live.values()) if (a.seen !== clock) drop(a);
      people = 0; for (const p of planes.live.values()) if (p.shown) { passengers(p); crew(p); gangway(p); }
      crowd.commit(people); crowd.group.visible = people > 0;
    },
    setQuality(q) {
      level = q;
      for (const a of [...live.values()]) { disposeVehicleObj(a.o); live.delete(a.id); }
      clearSpare();
    },
    clear() { for (const a of [...live.values()]) drop(a); crowd.commit(0); crowd.group.visible = false; for (const q of STANDS) if (q.bridge) world.bridge(q.id, 0); },
    dispose() {
      for (const a of [...live.values()]) { disposeVehicleObj(a.o); live.delete(a.id); }
      clearSpare();
      scene.remove(crowd.group);
      crowd.dispose?.();
    },
  };
}
