/* Draws sim.state.vehicles (kept and reused per kind) and the passengers who walk between the stairs and the bus. The sim parks a vehicle somewhere next to
 * the plane; here it slides the last metres to the real door, hold or wing of that model. */
import { STAND_BY_ID } from '../airport.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/* these stand with the nose at the plane: the anchor of the model they must touch. Bus, tanker and tug stay where the sim puts them. */
const DOCK = { stairs: 'stairsFront', bags: 'bags', belt: 'bags', catering: 'catering' };
const OFF_SHARE = 0.42;       // of the people time in the sim: first everybody gets off, then the others get on
const COATS = [0x2c4a7c, 0xb5452f, 0x3d6b4f, 0xd9a441, 0x59423a, 0x8a8f98, 0xefe9dc, 0x7a3e6b, 0x2a2d33, 0x4f8fb5];
const MAX_PEOPLE = 140, FAR = 900;

export function createVehicles(THREE, { scene, models, env, mirror, groundY, blobs, glows, planes, quality }) {
  const live = new Map(), spare = new Map(), v = new THREE.Vector3(), local = new THREE.Vector3(); let level = quality, clock = 0;
  const crowd = models.createCrowd(THREE, { max: MAX_PEOPLE, quality }); scene.add(crowd.group); if (mirror) mirror.add(crowd.group);

  function build(kind) {
    const kept = spare.get(kind); if (kept && kept.length) { const o = kept.pop(); o.visible = true; return o; }
    const o = models.createVehicle(THREE, { kind, quality: level }), box = new THREE.Box3().setFromObject(o), s = box.getSize(new THREE.Vector3()); o.userData.size = { l: s.x, w: s.z, h: s.y };
    o.traverse((n) => { if (n.isMesh) for (const m of [].concat(n.material)) if (!m.defines || !m.defines.ATM_ACTOR) { m.defines = { ...m.defines, ATM_ACTOR: 1 }; m.needsUpdate = true; } });
    if (mirror) mirror.add(o); scene.add(o); return o;
  }
  function drop(a) { a.o.visible = false; if (!spare.has(a.kind)) spare.set(a.kind, []); spare.get(a.kind).push(a.o); live.delete(a.id); }

  /** the exact place at the plane, or false while the vehicle still drives */
  function dock(a, q) {
    const name = DOCK[q.kind]; if (!name || !q.busy || Math.abs(q.speed) > 0.3) return false;
    let plane = null, near = 45 * 45;
    for (const p of planes.live.values()) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < near && p.plane.phase === 'parked') { near = d; plane = p; } }
    const at = plane && plane.shown.userData.anchors[name]; if (!at) return false;
    const c = Math.cos(plane.h), n = Math.sin(plane.h), dx = q.x - plane.x, dz = q.z - plane.z, side = Math.sign(dz * c - dx * n) || 1;
    if (Math.abs(dx * c + dz * n - at.x) > 9 || Math.abs(Math.sin(q.h - plane.h)) < 0.7) return false;        // waits somewhere near, not at this door
    planes.toWorld(plane.id, local.set(at.x, 0, side * (Math.abs(at.z) + a.o.userData.size.l / 2 + 0.15)), v); a.dx = v.x; a.dz = v.z; a.dh = q.h; a.sill = at.y; return true;
  }

  let people = 0;
  /** passengers in a line between the stairs and the bus (or away to the terminal): first out, then in */
  function passengers(p) {
    const moved = p.plane.service && p.plane.service.pax; if (!(moved > 0 && moved < 1) || p.plane.phase !== 'parked' || STAND_BY_ID[p.plane.stand].bridge) return;
    const at = p.shown.userData.anchors.stairsFront; if (!at || p.dist > FAR) return;
    let bus = null; for (const a of live.values()) if (a.kind === 'bus' && Math.hypot(a.x - p.x, a.z - p.z) < 60) bus = a;
    planes.toWorld(p.id, local.set(at.x, 0, at.z - 9), v); const x0 = v.x, z0 = v.z;
    if (bus) v.set(bus.x, 0, bus.z); else planes.toWorld(p.id, local.set(at.x + 26, 0, at.z - 26), v);
    const x1 = v.x, z1 = v.z, len = Math.hypot(x1 - x0, z1 - z0), n = Math.min(14, Math.floor(len / 2.2)), boarding = moved > OFF_SHARE, dir = boarding ? -1 : 1, h = Math.atan2(z1 - z0, x1 - x0) + (boarding ? Math.PI : 0);
    for (let i = 0; i < n && people < MAX_PEOPLE; i++) {
      const k = (((i + (clock * 1.3 * dir) / 2.2) % n) + n) % n / n, id = (p.id * 7 + i * 3) % COATS.length, off = Math.sin(i * 5.1 + p.id) * 0.8, x = x0 + (x1 - x0) * k - Math.sin(h) * off, z = z0 + (z1 - z0) * k + Math.cos(h) * off;
      crowd.set(people++, x, groundY(x, z), z, h, clock * 2 + i * 0.37, COATS[id]);
    }
  }

  return {
    live,
    update(state, dt, real, camera) {
      clock += real; const ease = 1 - Math.exp(-real * 2.2);
      for (const q of state.vehicles) {
        let a = live.get(q.id);
        if (a && a.kind !== q.kind) { drop(a); a = null; }
        if (!a) { a = { id: q.id, kind: q.kind, o: build(q.kind), x: q.x, z: q.z, h: q.h, k: 0, dx: 0, dz: 0, dh: 0, sill: 2, lift: 0, seen: 0 }; live.set(q.id, a); }
        a.seen = clock; const at = dock(a, q); a.k += ((at ? 1 : 0) - a.k) * ease; if (a.k < 0.002) a.k = 0;
        a.x = q.x + (a.dx - q.x) * a.k; a.z = q.z + (a.dz - q.z) * a.k; a.h = q.h + wrap(a.dh - q.h) * a.k;
        const o = a.o, A = o.userData.anim, y = groundY(a.x, a.z), dist = Math.hypot(a.x - camera.position.x, a.z - camera.position.z); o.visible = dist < 2200;
        if (!o.visible) continue;
        o.position.set(a.x, y, a.z); o.rotation.y = -a.h;
        const s = o.userData.size; if (dist < FAR) { blobs.add(a.x, y, a.z, s.l * 1.25, s.w * 1.45, a.h); }
        A.wheels((q.speed || 0) * dt); a.lift += ((at ? clamp(a.sill / 5.2, 0.15, 1) : 0) - a.lift) * ease; A.lift(a.lift); A.load(q.load || 0); A.beacon(q.busy ? clock : 0);
        if (q.busy && dist < 1300 && (clock * 1.3 + a.id * 0.29) % 1 < 0.18) glows.add(a.x, y + s.h + 0.15, a.z, 1, 0.55, 0.08, 1.8 + 2.4 * env.night, 0.5 + 0.5 * env.night);
        if (env.night > 0.25 && Math.abs(q.speed) > 0.5) { const c = Math.cos(a.h), n = Math.sin(a.h); for (const k of [1, -1]) glows.add(a.x + c * s.l * 0.5 - n * k * s.w * 0.35, y + 0.8, a.z + n * s.l * 0.5 + c * k * s.w * 0.35, 1, 0.94, 0.78, 2.2, 0.8 * env.night); }
      }
      for (const a of live.values()) if (a.seen !== clock) drop(a);
      people = 0; for (const p of planes.live.values()) if (p.shown) passengers(p);
      crowd.commit(people); crowd.group.visible = people > 0;
    },
    setQuality(q) { level = q; for (const a of [...live.values()]) { scene.remove(a.o); a.o.userData.anim.dispose?.(); live.delete(a.id); } for (const list of spare.values()) for (const o of list) { scene.remove(o); o.userData.anim.dispose?.(); } spare.clear(); },
    clear() { for (const a of [...live.values()]) drop(a); crowd.commit(0); },
  };
}
