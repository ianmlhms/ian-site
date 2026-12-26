/* Draws sim.state.vehicles (kept and reused per kind with bounded spare pool) and the people: passengers (passengers.js),
 * ramp workers, the marshaller. The sim parks a vehicle somewhere next to the plane; here it
 * slides the last metres to the real door, hold or wing of that model. */
import { STANDS, STAND_BY_ID } from '../airport.js';
import { dockTarget, clearPose, crewSpots } from '../models/clearance.js';
import { createPassengers } from './passengers.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const MAX_PEOPLE = 140, FAR = 900;
const BUS_GLASS_FAR = 140, BUS_SHADOW_FAR = 150, CROWD_SHADOWS = 40;
const SHADOW_FAR = 130;      // m: beyond this a vehicle is a few pixels, its soft contact blob is enough: no shadow, no second picture in the puddles
const SIDES = [1, -1];
const MAX_SPARE_PER_KIND = 4, MAX_SPARE_TOTAL = 20;

export function createVehicles(THREE, { scene, models, env, mirror, groundY, blobs, glows, planes, world, quality }) {
  const live = new Map(), spare = new Map(), spareOrder = [], v = new THREE.Vector3(), local = new THREE.Vector3();
  let level = quality, clock = 0, peopleScale = 1, effectsScale = 1;
  const crowd = models.createCrowd(THREE, { max: MAX_PEOPLE, quality }); scene.add(crowd.group);      // not in the puddle picture: with whole planeloads about that costs too many triangles
  const passengers = createPassengers(THREE, { crowd, models, planes, groundY });

  function disposeVehicleObj(o) {
    scene.remove(o);
    o.userData?.anim?.dispose?.();
  }
  function build(kind, airline) {
    const key = airline ? `${kind}|${airline}` : kind, kept = spare.get(key);
    if (kept && kept.length) {
      const o = kept.pop();
      const idx = spareOrder.indexOf(o); if (idx >= 0) spareOrder.splice(idx, 1);
      if (!kept.length) spare.delete(key);
      o.visible = true;
      return o;
    }
    const o = models.createVehicle(THREE, { kind, airline, quality: level }), box = new THREE.Box3().setFromObject(o), s = box.getSize(new THREE.Vector3());
    o.userData.size = { l: s.x, w: s.z, h: s.y }; o.userData.poolKind = key;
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
  function drop(a) { park(a.o, a.o.userData.poolKind); live.delete(a.id); }

  /** the exact place at the plane, or false while the vehicle still drives */
  function dock(a, q) {
    if (!q.busy || Math.abs(q.speed) > 0.3) return false;
    let plane = null, near = 45 * 45;
    for (const p of planes.live.values()) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < near && (q.pax ? p.id === q.pax.plane : true) && (p.plane.phase === 'parked' || p.plane.phase === 'ready')) { near = d; plane = p; } }
    return Boolean(plane) && dockTarget(plane, q, models.dockPose, a);
  }

  /** the sim's place, kept out of the plane it is closest to */
  const off = { x: 0, z: 0, h: 0 };
  function clear(q) {
    let plane = null, near = 75 * 75;
    for (const p of planes.live.values()) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < near && p.y < 1) { near = d; plane = p; } }
    return plane ? clearPose(plane, q.kind, q.x, q.z, q.h, models.dockPose, off) : q;
  }

  let people = 0, peopleCap = MAX_PEOPLE, peopleFar = FAR;

  const worker = (p, x, z, turn, pose) => { if (people >= peopleCap) return; planes.toWorld(p.id, local.set(x, 0, z), v); crowd.set(people++, v.x, groundY(v.x, v.z), v.z, p.h + turn, pose, models.WORKER); };
  function crew(p) {
    if (peopleCap <= 0 || p.dist > peopleFar || p.y > 1) return;
    const phase = p.plane.phase, spec = p.shown.userData.spec, nose = p.shown.userData.anchors.tug.x;
    if (phase === 'taxiIn' && p.plane.stand) { const s = STAND_BY_ID[p.plane.stand], d = Math.hypot(s.x - p.x, s.z - p.z); if (d > 110 || d < 0.5) return; const c = Math.cos(s.h), n = Math.sin(s.h), x = s.x + c * (nose + 15), z = s.z + n * (nose + 15); if (people < peopleCap) crowd.set(people++, x, groundY(x, z), z, s.h + Math.PI, models.POSE.MARSHAL, models.WORKER); }
    else if (phase === 'parked' && p.plane.service && p.plane.service.bags > 0 && p.plane.service.bags < 1) { const [a, b] = crewSpots.bags(p.shown.userData.anchors.bags); worker(p, ...a, models.POSE.CARRY); worker(p, ...b, (clock * 0.7) % 1); }
    else if (phase === 'pushback') worker(p, ...crewSpots.pushback(nose, spec)[0], (clock * 0.7) % 1);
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
        if (q.hidden) continue;
        let a = live.get(q.id);
        if (a && a.kind !== q.kind) { drop(a); a = null; }
        if (!a) { a = { id: q.id, kind: q.kind, o: build(q.kind, q.pax?.airline), x: q.x, z: q.z, h: q.h, k: 0, dx: 0, dz: 0, dh: 0, up: 0, lift: 0, seen: 0 }; live.set(q.id, a); }
        a.seen = clock; a.q = q;
        const at = dock(a, q); a.k += ((at ? 1 : 0) - a.k) * ease; if (a.k < 0.002) a.k = 0;
        const from = clear(q);
        a.x = from.x + (a.dx - from.x) * a.k; a.z = from.z + (a.dz - from.z) * a.k; a.h = from.h + wrap(a.dh - from.h) * a.k;
        const o = a.o, A = o.userData.anim, y = groundY(a.x, a.z), dist = Math.hypot(a.x - camera.position.x, a.z - camera.position.z); o.visible = dist < 2200;
        if (!o.visible) continue;
        o.position.set(a.x, y, a.z); o.rotation.y = -a.h;
        const [body, lamps, glass] = o.children, range = Math.hypot(dist, camera.position.y);
        if (body) body.castShadow = range < (q.kind === 'bus' ? BUS_SHADOW_FAR : SHADOW_FAR);
        const shines = q.busy && q.kind !== 'bus' && range < SHADOW_FAR; if (mirror && a.shines !== shines) { a.shines = shines; mirror.add(a.o, !shines, shines); }      // the parked and far ones save their second picture
        if (q.kind === 'bus') {      // there are many buses now: from farther away one draw call each is enough
          if (lamps) lamps.visible = env.night > 0.25; if (glass) glass.visible = range < BUS_GLASS_FAR;
        }
        const s = o.userData.size; if (dist < blobFar) { blobs.add(a.x, y, a.z, s.l * 1.25, s.w * 1.45, a.h); }
        A.wheels((q.speed || 0) * safeDt); a.lift += ((q.pax ? (q.pax.leg === 'drive' ? 0 : 1) : at ? a.up : 0) - a.lift) * ease; A.lift(a.lift); A.load(q.load || 0); A.beacon(q.busy ? clock : 0);
        if (q.busy && dist < glowFar && (clock * 1.3 + a.id * 0.29) % 1 < 0.18) glows.add(a.x, y + s.h + 0.15, a.z, 1, 0.55, 0.08, 1.8 + 2.4 * env.night, 0.5 + 0.5 * env.night);
        if (env.night > 0.25 && Math.abs(q.speed) > 0.5 && dist < glowFar) { const c = Math.cos(a.h), n = Math.sin(a.h); for (const k of SIDES) glows.add(a.x + c * s.l * 0.5 - n * k * s.w * 0.35, y + 0.8, a.z + n * s.l * 0.5 + c * k * s.w * 0.35, 1, 0.94, 0.78, 2.2, 0.8 * env.night); }
      }
      for (const a of live.values()) if (a.seen !== clock) drop(a);
      if (level !== 'low' && env.snow + env.fog > 0.3) for (const p of planes.live.values()) {        // no sun to draw a shadow: a second soft one keeps the plane on the ground
        const t = p.shown?.userData.spec; if (!t || p.y > 1 || p.dist > FAR) continue;
        const c = Math.cos(p.h), n = Math.sin(p.h), mid = t.gearX - t.length / 2;
        blobs.add(p.x + c * mid, groundY(p.x, p.z), p.z + n * mid, t.length * 1.08, t.body.w * 3, p.h); blobs.add(p.x, groundY(p.x, p.z), p.z, t.span * 0.28, t.span * 0.95, p.h);
      }
      people = passengers.update(state, live, 0, peopleCap, peopleFar, camera); for (const p of planes.live.values()) if (p.shown) { crew(p); gangway(p); }
      crowd.commit(people); crowd.group.visible = people > 0; const [folk] = crowd.group.children; if (folk) folk.castShadow = people <= CROWD_SHADOWS;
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
