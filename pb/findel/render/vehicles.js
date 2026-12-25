/* Draws sim.state.vehicles (kept and reused per kind) and the passengers who walk between the stairs and the bus. The sim parks a vehicle somewhere next to
 * the plane; here it slides the last metres to the real door, hold or wing of that model. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/* where a vehicle stands at the plane: anchor, heading in plane space (0 = like the plane), metres of its own nose or side to the anchor */
const DOCK = { stairs: ['stairsFront', Math.PI / 2, 4.6], bags: ['bags', 0, 4.5], belt: ['bags', -Math.PI / 2, 4.2], fuel: ['fuel', 0, 3], catering: ['catering', -Math.PI / 2, 5], tug: ['tug', Math.PI, 3.4], bus: ['stairsFront', 0, 14] };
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

  /** the place at the plane, or null while the vehicle still drives */
  function dock(a, q) {
    const rule = DOCK[q.kind]; if (!rule || !q.busy || Math.abs(q.speed) > 0.6) return null;
    let plane = null, near = 45 * 45;
    if (q.plane != null) plane = planes.get(q.plane);
    else for (const p of planes.live.values()) { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < near && p.y < 1) { near = d; plane = p; } }
    const at = plane && plane.shown && plane.shown.userData.anchors && plane.shown.userData.anchors[rule[0]]; if (!at) return null;
    const side = Math.sign(at.z) || 0, h = plane.h + rule[1]; local.set(at.x, 0, at.z + side * (rule[1] === 0 ? rule[2] - (q.kind === 'fuel' ? 3 : 0) : rule[2])); if (q.kind === 'tug') local.x += rule[2];
    planes.toWorld(plane.id, local, v); a.dx = v.x; a.dz = v.z; a.dh = h; a.sill = at.y; return plane;
  }

  let people = 0;
  /** passengers in a line between the stairs and the bus (or away to the terminal): first out, then in */
  function passengers(p) {
    const s = p.plane.service, out = s && s.stairs != null ? s.stairs : null; if (out == null || out <= 0 || p.plane.phase !== 'parked') return;
    const at = p.shown.userData.anchors.stairsFront; if (!at || p.dist > FAR) return;
    let bus = null; for (const a of live.values()) if (a.kind === 'bus' && Math.hypot(a.x - p.x, a.z - p.z) < 60) bus = a;
    planes.toWorld(p.id, local.set(at.x, 0, at.z - 9), v); const x0 = v.x, z0 = v.z;
    if (bus) v.set(bus.x, 0, bus.z); else planes.toWorld(p.id, local.set(at.x + 26, 0, at.z - 26), v);
    const x1 = v.x, z1 = v.z, len = Math.hypot(x1 - x0, z1 - z0), n = Math.min(14, Math.floor(len / 2.2)), boarding = p.plane.service.fuel != null && p.plane.service.fuel > 0.5, dir = boarding ? -1 : 1, h = Math.atan2(z1 - z0, x1 - x0) + (boarding ? Math.PI : 0);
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
