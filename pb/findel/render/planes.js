/* Draws sim.state.planes: one model per plane (kept and reused per type and airline with bounded LRU spare pool),
 * moved smoothly between the steps of the sim, with everything that moves on it, its lamps, its soft contact shadow,
 * smoke at touchdown and spray on a wet or white runway. */
import { TYPES, toLocal } from '../models/types.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const AIR = new Set(['approach', 'final', 'landing', 'climb', 'takeoff']);
const LANDING_LIGHT = new Set(['approach', 'final', 'landing', 'rollout', 'lineup', 'takeoff', 'climb']);
const SPECIAL_AIRCRAFT = new Set(['heli', 'bizjet', 'oldie']);
const SIDES = [1, -1];
const MAX_SPARE_PER_KEY = 2, MAX_SPARE_TOTAL = 12;

/** Purely visual seasonal paint (~1 in 25 arrivals on normal airlines), seeded from the flight number. */
export function liveryOf(p, specials) {
  if (!specials?.length || p.special || !p.flight || SPECIAL_AIRCRAFT.has(p.type)) return p.airline;
  let h = 2166136261;
  for (let i = 0; i < p.flight.length; i++) h = Math.imul(h ^ p.flight.charCodeAt(i), 16777619);
  h >>>= 0;
  return h % 25 === 0 ? specials[Math.floor(h / 25) % specials.length] : p.airline;
}

function hasService(svc) {
  if (!svc) return false;
  for (const k in svc) if (svc[k] > 0) return true;
  return false;
}

/** where the lamps sit, in model space */
function lampsOf(type) {
  const s = TYPES[type], last = s.wing.stations[s.wing.stations.length - 1], tip = toLocal(s, s.wing.X + last[1] + last[2] * 0.4, s.wing.y + last[0] * s.wing.dihedral + 0.2, last[0]);
  return { tip, tail: toLocal(s, s.length - 0.6, s.body.h * 0.3, 0), top: toLocal(s, s.length * 0.42, s.body.h * (s.upperDeck ? 0.62 : 0.55), 0), belly: toLocal(s, s.length * 0.48, -s.body.h * 0.62, 0), nose: [s.gearX - s.gear.nose.X + 0.4, 1.5, 0], root: toLocal(s, s.wing.X + 0.5, s.wing.y, s.body.w * 0.7) };
}

export function createPlanes(THREE, { scene, models, env, mirror, groundY, blobs, glows, puffs, quality }) {
  const live = new Map(), spare = new Map(), spareOrder = [], lamps = {}, hidden = new Set();
  const v = new THREE.Vector3(), m = new THREE.Matrix4(); let level = quality, clock = 0, effects = 1;
  for (const type of Object.keys(TYPES)) lamps[type] = lampsOf(type);

  function disposePlaneObj(o) {
    scene.remove(o);
    o.userData?.anim?.dispose?.();
  }
  function build(type, airline, q) {
    const key = `${type}|${airline}|${q}`, kept = spare.get(key);
    if (kept && kept.length) {
      const o = kept.pop();
      const idx = spareOrder.indexOf(o); if (idx >= 0) spareOrder.splice(idx, 1);
      if (!kept.length) spare.delete(key);
      o.visible = true;
      return o;
    }
    const o = models.createPlane(THREE, { type, airline, quality: q }); o.userData.key = key;
    o.traverse((n) => { if (n.isMesh) for (const mat of [].concat(n.material)) if (!mat.defines || !mat.defines.ATM_ACTOR) { mat.defines = { ...mat.defines, ATM_ACTOR: 1 }; mat.needsUpdate = true; } });
    if (mirror) mirror.add(o); scene.add(o); return o;
  }
  function park(o) {
    o.visible = false;
    const key = o.userData.key;
    let list = spare.get(key);
    if (list && list.length >= MAX_SPARE_PER_KEY) { disposePlaneObj(o); return; }
    if (!list) { list = []; spare.set(key, list); }
    list.push(o);
    spareOrder.push(o);
    while (spareOrder.length > MAX_SPARE_TOTAL) {
      const old = spareOrder.shift();
      const oldList = spare.get(old.userData.key);
      if (oldList) {
        const i = oldList.indexOf(old); if (i >= 0) oldList.splice(i, 1);
        if (!oldList.length) spare.delete(old.userData.key);
      }
      disposePlaneObj(old);
    }
  }
  function clearSpare() {
    for (const o of spareOrder) disposePlaneObj(o);
    spareOrder.length = 0;
    spare.clear();
  }

  function make(p) { return { id: p.id, type: p.type, airline: liveryOf(p, models.SPECIAL_IDS), shown: null, x: p.x, y: p.y, z: p.z, h: p.h, pitch: p.pitch || 0, roll: p.roll || 0, px: p.x, pz: p.z, ph: p.h, vh: 0, v: 0, gear: p.gear ?? 1, flaps: p.flaps || 0, eng: p.engines || 0, doors: 0, steer: 0, cabin: 0, spin: 0, wasAir: AIR.has(p.phase), px2: 0, plane: p, puff: 0 }; }
  function drop(a) { if (a.shown) { park(a.shown); a.shown = null; } live.delete(a.id); }

  /** rubber on the runway */
  function touch(a) {
    const s = TYPES[a.type], main = s.gear.main[0].z, c = Math.cos(a.h), n = Math.sin(a.h), wet = Math.max(env.wet, env.snow);
    const count = effects >= 0.5 ? 7 : 3;
    for (const side of SIDES) for (let i = 0; i < count; i++) puffs.emit(a.x - n * main * side - c * i * 2.2, a.y + 0.6, a.z + c * main * side - n * i * 2.2, c * 14, 1.5 + i * 0.35, n * 14, 2 + i * 0.4, 5.5, 1.2 + i * 0.16, wet > 0.4 ? 0.35 : 0.62);
  }
  function wake(a, dt, speed) {      // spray on a wet runway, blown snow
    if (effects < 0.35) return;
    const wet = env.wet, snow = env.snow; if (a.y > 1 || speed < 22 || wet + snow < 0.25) return;
    a.puff -= dt * clamp(speed / 14, 1, 6); if (a.puff > 0) return; a.puff = effects < 0.7 ? 0.38 : 0.22;
    const s = TYPES[a.type], c = Math.cos(a.h), n = Math.sin(a.h), k = clamp(speed / 70, 0.3, 1);
    for (const side of SIDES) puffs.emit(a.x - n * s.gear.main[0].z * side - c * 4, a.y + 0.8, a.z + c * s.gear.main[0].z * side - n * 4, c * speed * 0.35 - n * side * 5, 2.5 + 3 * k, n * speed * 0.35 + c * side * 5, 2.2, 9 * k, 1.1, (snow > wet ? 0.5 : 0.34) * k);
  }

  const lamp = (o, p, r, g, b, size, power) => { v.set(p[0], p[1], p[2]).applyMatrix4(o.matrixWorld); glows.add(v.x, v.y, v.z, r, g, b, size, power); };
  const mirrorZ = [0, 0, 0], flipped = (p) => { mirrorZ[0] = p[0]; mirrorZ[1] = p[1]; mirrorZ[2] = -p[2]; return mirrorZ; };
  function lights(a, p, o) {
    const L = lamps[a.type], on = p.lights !== false && (p.lights || a.eng > 0.05), dark = clamp(env.night * 1.4 + env.fog * 0.6 + env.rain * 0.4, 0, 1), blink = (clock * 0.9 + (a.phase0 || 0)) % 1, strobe = (clock * 0.75 + (a.phase0 || 0)) % 1;
    if (on) {
      const k = 0.25 + 0.75 * dark, big = 0.7 + 1.9 * dark;
      lamp(o, flipped(L.tip), 1, 0.08, 0.05, 1.7 * big, k); lamp(o, L.tip, 0.05, 1, 0.25, 1.7 * big, k); lamp(o, L.tail, 1, 1, 0.95, 1.4 * big, k * 0.8);
      if (blink < 0.12) { lamp(o, L.top, 1, 0.12, 0.05, 3.6 * big, 0.5 + 0.6 * dark); lamp(o, L.belly, 1, 0.12, 0.05, 3 * big, 0.4 + 0.5 * dark); }
      if (strobe < 0.05 && (a.y > 1 || p.phase === 'takeoff' || p.phase === 'lineup')) { lamp(o, L.tip, 1, 1, 1, 5 * big, 0.9); lamp(o, flipped(L.tip), 1, 1, 1, 5 * big, 0.9); }
    }
    if (LANDING_LIGHT.has(p.phase)) { const k = (0.5 + 0.5 * dark) * a.face; if (k > 0.04) { lamp(o, L.root, 1, 0.95, 0.82, 3.5 + 11 * dark, k); lamp(o, flipped(L.root), 1, 0.95, 0.82, 3.5 + 11 * dark, k); lamp(o, L.nose, 1, 0.95, 0.82, 2.5 + 7 * dark, k); } }
    else if (on && a.eng > 0.05 && a.eng < 0.6 && dark > 0.1) lamp(o, L.nose, 1, 0.94, 0.8, 5, 0.6 * dark);
    o.userData.anim.lights({ nav: on, beacon: on, landing: LANDING_LIGHT.has(p.phase), cabin: a.cabin }, clock);
  }

  return {
    live, hidden,
    get spareCount() { return spareOrder.length; },
    get: (id) => live.get(id) || null,
    setProfile(p) { if (p && Number.isFinite(p.effects)) effects = p.effects; },
    /** state = sim.state, dt = play seconds of this picture (0 in a pause), real = real seconds */
    update(state, dt, real, camera, height) {
      const safeReal = clamp(Number.isFinite(real) ? real : 0, 0, 0.1);
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.5);
      clock += safeReal;
      const fast = 1 - Math.exp(-safeReal * 5), slow = 1 - Math.exp(-safeReal * 0.9), scale = height / (2 * Math.tan(camera.fov * Math.PI / 360));
      for (const p of state.planes) {
        if (p.phase === 'gone' || hidden.has(p.id)) { const a = live.get(p.id); if (a) drop(a); continue; }
        let a = live.get(p.id); if (!a) { a = make(p); a.phase0 = (live.size * 0.37) % 1; live.set(p.id, a); }
        a.plane = p; a.seen = clock;
        // the sim already blends its fixed steps, so its pose is drawn as it is; only the turn rate is measured here (nose wheel, rudder)
        if (safeDt > 0) { a.vh += (wrap(p.h - a.ph) / safeDt - a.vh) * fast; a.v = Math.hypot(p.x - a.px, p.z - a.pz) / safeDt; a.px = p.x; a.pz = p.z; a.ph = p.h; }
        a.x = p.x; a.y = p.y; a.z = p.z; a.h = p.h;
        a.pitch += ((p.pitch || 0) - a.pitch) * fast; a.roll += ((p.roll || 0) - a.roll) * fast; a.gear += ((p.gear ?? 1) - a.gear) * fast; a.flaps += ((p.flaps || 0) - a.flaps) * (1 - Math.exp(-safeReal * 2)); a.eng += ((p.engines || 0) - a.eng) * (1 - Math.exp(-safeReal * 1.4));
        const s = TYPES[p.type], base = s.gearX - s.gear.nose.X, speed = Math.abs(p.speed || 0), nose = a.y < 1 && a.v > 0.3 ? clamp(Math.atan2(a.vh * base, Math.max(2, a.v)) * (p.phase === 'pushback' ? -1 : 1), -1.1, 1.1) : 0;
        a.steer += (nose - a.steer) * fast;
        const open = p.phase === 'parked' && hasService(p.service) ? 1 : 0; a.doors += (open - a.doors) * slow * 1.6;
        const dark = clamp(env.night * 1.5 + env.rain * 0.35 + env.fog * 0.3, 0, 1); a.cabin += (dark - a.cabin) * slow;
        const air = p.y > 0.5; if (a.wasAir && !air && (p.phase === 'landing' || p.phase === 'rollout')) touch(a); a.wasAir = air; if (safeDt > 0) wake(a, safeDt, speed);
        const dist = Math.hypot(a.x - camera.position.x, a.y - camera.position.y, a.z - camera.position.z); a.dist = dist;
        a.face = Math.max(0, ((camera.position.x - a.x) * Math.cos(a.h) + (camera.position.z - a.z) * Math.sin(a.h)) / Math.max(1, dist)) ** 1.5;      // a lamp dazzles only from the front
        a.px2 = s.length * scale / Math.max(1, dist);
        if (!a.shown) a.shown = build(a.type, a.airline, level);
        const o = a.shown, A = o.userData.anim; o.position.set(a.x, a.y + (a.y < 60 ? groundY(a.x, a.z) : 0), a.z); o.rotation.set(a.roll, -a.h, a.pitch, 'YZX'); o.updateMatrixWorld();
        A.gear(a.gear); A.flaps(a.flaps); A.engines(a.eng, safeReal); A.doors(clamp(a.doors, 0, 1)); A.steer(a.steer); A.rudder(clamp(a.vh * 1.5, -0.4, 0.4)); A.elevator(clamp(-(p.pitch || 0) * 0.8, -0.3, 0.3)); A.aileron(clamp((p.roll || 0) - a.roll, -0.4, 0.4));
        if (a.px2 > 5) lights(a, p, o);
        if (a.y < 30 && a.px2 > 14) {
          const k = 1 - a.y / 30, gy = groundY(a.x, a.z), c = Math.cos(a.h), n = Math.sin(a.h), mid = s.gearX - s.length / 2;
          if (k > 0.3) {
            blobs.add(a.x + c * mid, gy, a.z + n * mid, s.length * 1.02 * k, s.body.w * 2.3, a.h);
            if (s.heli) blobs.add(a.x + c * 0.8, gy, a.z + n * 0.8, s.span * 0.65 * k, s.span * 0.65 * k, a.h);
            else blobs.add(a.x, gy, a.z, s.span * 0.2 * k, s.span * 0.8, a.h);
          }
        }
        if (effects >= 0.65 && !s.heli && a.eng > 0.75 && a.y < 40 && safeDt > 0 && a.px2 > 60 && ((clock * 9 + a.phase0 * 9) % 1) < safeReal * 9) { const e = s.engines[0], c = Math.cos(a.h), n = Math.sin(a.h); for (const side of SIDES) puffs.emit(a.x - n * e.z * side - c * 8, a.y + s.body.cy + e.y, a.z + c * e.z * side - n * 8, -c * 18, 0.4, -n * 18, 1.6, 6, 0.8, 0.07); }
      }
      for (const a of live.values()) if (a.seen !== clock) drop(a);
    },
    setQuality(q) {
      level = q;
      for (const a of live.values()) if (a.shown) { disposePlaneObj(a.shown); a.shown = null; }
      clearSpare();
    },
    clear() { for (const a of [...live.values()]) drop(a); hidden.clear(); },
    dispose() {
      for (const a of [...live.values()]) { if (a.shown) disposePlaneObj(a.shown); live.delete(a.id); }
      clearSpare();
      hidden.clear();
    },
    /** model point (metres, plane space) -> world */
    toWorld(id, local, out) { const a = live.get(id); if (!a || !a.shown) return null; m.copy(a.shown.matrixWorld); return out.copy(local).applyMatrix4(m); },
  };
}
