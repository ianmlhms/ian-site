/* The city buses of Lux Drive: the simulation.  Pure (no THREE), the same steps give the same drive.
 *
 * Like a tram (tram-sim.js) a bus is a distance `s` along a line that was laid before (bus-routes.js: the right-hand lane of real streets, a closed loop, so a bus never has to
 * turn round): its axles are points of that line, so it stays in its lane by construction.  What it decides is its speed: the limit of the street and of the bends, the stops,
 * and what is in its way - the player's car, another bus, a tram.
 *
 * Where a line crosses a tram track, another line or itself there is a ZONE.  A bus waits in front of a zone until no other bus is in it, no tram can reach it while the bus is
 * on the rails, and there is room for the whole bus behind it - so two buses never meet face to face and none stops on the rails. */
import { BUS } from './bus-config.js';

const LOOK = 60;                      // m: how far ahead the driver looks
const LOOK_STEP = 1.5;                // m between the points of the line that are tested
const CAR_HALF = 1.0, CAR_CIRCLE = 1.25;     // m: the player's car is two circles (config.js CAR.bodyRadius, bodyCircles)
const SIDE_AIR = 0.3;                 // m of air beside the body to a thing the bus passes
const STOP_GAP = 2.6;                 // m the bus leaves to what it stops behind
const FULL_BRAKE = 4.5;               // m/s2 when something is suddenly in the way
const STOP_MARGIN = 0.25;             // m: "at the stop"
const ZONE = Object.freeze({ step: 2, bus: 2.95, lane: 1.6, tram: 3.2, tramBeside: 2.75, apart: 40, cell: 4, before: 2, room: 3, tramHalfLength: 24, safe: 2, gone: 1.5 });
const TRAM_ACCEL = 1.1, TRAM_TOP = 17;      // the fastest a tram can come (config.js TRAM)
const NOSE = BUS.solo.sections[0].nose;

/** The dense line of a route: a point about every metre, by a smooth curve through the baked points. */
export function createBusLine(route) {
  const n = route.pts.length / 2, px = new Float64Array(n), pz = new Float64Array(n);
  let x = 0, z = 0;
  for (let i = 0; i < n; i++) { x += route.pts[i * 2]; z += route.pts[i * 2 + 1]; px[i] = x / 100; pz[i] = z / 100; }
  const SUB = 4, count = n * SUB, X = new Float64Array(count), Z = new Float64Array(count);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, c = (i + 1) % n, d = (i + 2) % n;
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB, w0 = ((2 - t) * t - 1) * t / 2, w1 = ((3 * t - 5) * t * t + 2) / 2, w2 = ((4 - 3 * t) * t + 1) * t / 2, w3 = (t - 1) * t * t / 2;
      X[i * SUB + k] = px[a] * w0 + px[i] * w1 + px[c] * w2 + px[d] * w3; Z[i * SUB + k] = pz[a] * w0 + pz[i] * w1 + pz[c] * w2 + pz[d] * w3;
    }
  }
  let length = 0;
  for (let i = 0; i < count; i++) { const j = (i + 1) % count; length += Math.hypot(X[j] - X[i], Z[j] - Z[i]); }
  const per = count / length;
  const wrap = (s) => { const r = s % length; return r < 0 ? r + length : r; };
  function at(s, out) {
    const f = wrap(s) * per, i = Math.min(count - 1, Math.floor(f)), j = i + 1 === count ? 0 : i + 1, t = f - i;
    out.x = X[i] + (X[j] - X[i]) * t; out.z = Z[i] + (Z[j] - Z[i]) * t;
    const dx = X[j] - X[i], dz = Z[j] - Z[i], l = Math.hypot(dx, dz) || 1;
    out.dx = dx / l; out.dz = dz / l;
    return out;
  }
  // the speed limit at every point: the street, the bend, and early enough before a slower place
  const limit = new Float32Array(count);
  const speedAt = (s) => { let v = route.speed[0][1]; for (const [from, value] of route.speed) if (s >= from) v = value; return v; };
  for (let i = 0; i < count; i++) {
    let curve = 0;
    for (const k of [4, 7]) {
      const a = (i + count - k) % count, c = (i + k) % count, e1x = X[i] - X[a], e1z = Z[i] - Z[a], e2x = X[c] - X[i], e2z = Z[c] - Z[i];
      curve = Math.max(curve, Math.abs(Math.atan2(e1x * e2z - e1z * e2x, e1x * e2x + e1z * e2z)) / (k / per));
    }
    limit[i] = Math.min(speedAt(i / per), Math.max(BUS.minCurveSpeed, Math.sqrt(BUS.lateral / Math.max(curve, 1e-4))));
  }
  for (let k = 2 * count - 1; k >= 0; k--) { const i = k % count, j = (i + 1) % count; limit[i] = Math.min(limit[i], Math.sqrt(limit[j] * limit[j] + 2 * BUS.decel * 0.8 / per)); }
  const limitAt = (s) => limit[Math.min(count - 1, Math.floor(wrap(s) * per))];
  return { route, X, Z, count, per, length, at, wrap, limitAt };
}

/** The conflicts of the lines: per line the zones [{ from, to (m along the line), lock, trams: [{ track, t0, t1 }] }], sorted.  Zones with the same lock are one place. */
export function findZones(lines, tracks) {
  const { cell } = ZONE, grid = new Map(), key = (x, z) => Math.floor(x / cell) * 100003 + Math.floor(z / cell);
  const put = (x, z, item) => { const k = key(x, z), l = grid.get(k); if (l) l.push(item); else grid.set(k, [item]); };
  const samples = [];
  lines.forEach((line, li) => { const p = { x: 0, z: 0, dx: 0, dz: 0 }; for (let s = 0; s < line.length; s += ZONE.step) { line.at(s, p); const q = { line: li, s, x: p.x, z: p.z, dx: p.dx, dz: p.dz }; samples.push(q); put(p.x, p.z, q); } });
  const rails = [];
  tracks.forEach((track, ti) => { const p = { x: 0, z: 0, dx: 0, dz: 0 }; for (let s = 0; s < track.length; s += ZONE.step) { track.at(s, p); if (grid.has(key(p.x, p.z)) || [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => grid.has(key(p.x + a * cell, p.z + b * cell))))) rails.push({ track: ti, s, x: p.x, z: p.z, dx: p.dx, dz: p.dz }); } });
  for (const r of rails) put(r.x, r.z, r);
  const marks = lines.map(() => []);                       // per line: { s, others: [sample], trams: [rail sample] }
  for (const a of samples) {
    const others = [], trams = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of grid.get(key(a.x + i * cell, a.z + j * cell)) || []) {
      if (b === a) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z), cos = a.dx * b.dx + a.dz * b.dz;
      if (b.track !== undefined) { if (d < (Math.abs(cos) > 0.94 ? ZONE.tramBeside : ZONE.tram)) trams.push(b); continue; }
      const L = lines[a.line].length, along = a.line === b.line ? Math.min(Math.abs(a.s - b.s), L - Math.abs(a.s - b.s)) : Infinity;
      if (along < ZONE.apart || d > ZONE.bus) continue;
      if (cos > 0.9 && Math.abs((b.x - a.x) * a.dz - (b.z - a.z) * a.dx) < ZONE.lane) continue;                  // the same lane in the same direction: a bus follows the other
      others.push(b);
    }
    if (others.length || trams.length) marks[a.line].push({ s: a.s, others, trams });
  }
  // the marks of a line, closer together than a bus is long, are one zone
  const longest = BUS.artic.length, zones = marks.map((list, li) => {
    const out = [];
    for (const m of list) {
      const z = out[out.length - 1];
      if (z && m.s - z.to < longest + ZONE.room + ZONE.before + 2) { z.to = m.s; z.marks.push(m); } else out.push({ line: li, from: m.s, to: m.s, marks: [m], trams: [] });
    }
    if (out.length > 1 && out[0].from + lines[li].length - out[out.length - 1].to < longest + 6) { const last = out.pop(); out[0].from = last.from - lines[li].length; out[0].marks.push(...last.marks); }
    return out;
  });
  const all = zones.flat();
  all.forEach((z, i) => { z.lock = i; });
  const root = (z) => { let r = z; while (r.join) r = r.join; return r; };
  const holds = (z, s) => { const L = lines[z.line].length; return (s >= z.from - 1 && s <= z.to + 1) || s - L >= z.from - 1; };
  for (const z of all) for (const m of z.marks) {
    for (const b of m.others) { const o = zones[b.line].find((q) => holds(q, b.s)); if (o && root(o) !== root(z)) root(o).join = root(z); }
    for (const t of m.trams) {
      const r = z.trams.find((q) => q.track === t.track && t.s > q.t0 - 60 && t.s < q.t1 + 60);
      if (r) { r.t0 = Math.min(r.t0, t.s); r.t1 = Math.max(r.t1, t.s); } else z.trams.push({ track: t.track, t0: t.s, t1: t.s });
    }
  }
  return zones.map((list) => list.map((z) => ({ from: z.from - ZONE.before, to: z.to + 1, lock: root(z).lock, trams: z.trams })));
}

/**
 * routes: bus-routes.js; tramSim: tram-sim.js (or null): its tracks, vehicles and their length are read, never changed.
 * trams on `lines` cross in the zones.  start: { x, z } - a bus of the nearest line begins `ahead` m past this place, in front of the player.
 */
export function createBusSim(routes, { tramSim = null, start = null, ahead = 45 } = {}) {
  const lines = routes.map(createBusLine);
  const tracks = tramSim ? tramSim.tracks : [];
  const zones = findZones(lines, tracks);
  const owner = new Int32Array(1 + Math.max(0, ...zones.flat().map((z) => z.lock))).fill(-1), ownerZone = new Int32Array(owner.length).fill(-1), inside = new Int32Array(owner.length);
  const tmp = { x: 0, z: 0, dx: 0, dz: 0 };
  const car = { active: false, x: 0, z: 0, cos: 1, sin: 0, vx: 0, vz: 0 };
  const inZone = (z, L, from, to) => (from < z.to && to > z.from) || (from - L < z.to && to - L > z.from) || (from + L < z.to && to + L > z.from);
  // no stop inside a zone: a bus with open doors would block the crossing
  const stops = lines.map((line, li) => line.route.stops.filter(([s]) => !zones[li].some((z) => inZone(z, line.length, s - BUS.artic.length - 2, s + NOSE + 3))).map(([s, name]) => ({ s, name })));
  const buses = [];
  lines.forEach((line, li) => {
    let first = stops[li].length ? stops[li][0].s : 0;
    if (start) {
      let best = 30;
      for (let s = 0; s < line.length; s += 2) { line.at(s, tmp); const d = Math.hypot(tmp.x - start.x, tmp.z - start.z); if (d < best && (start.yaw === undefined || Math.cos(start.yaw) * tmp.dx + Math.sin(start.yaw) * tmp.dz > 0.5)) { best = d; first = s + ahead; } }
    }
    line.route.buses.forEach((type, k) => {
      const spec = BUS[type];
      let s = line.wrap(first + (k * line.length) / line.route.buses.length);
      for (let tries = 0; tries < 400 && zones[li].some((z) => inZone(z, line.length, s - spec.length - 3, s + NOSE + 4)); tries++) s = line.wrap(s + 2);
      buses.push({ id: buses.length, line: li, type, spec, s, v: 0, stop: 0, mode: 'run', timer: 0, doors: 0, brake: 0, spin: 0, waits: '', held: new Uint8Array(zones[li].length),
        sections: spec.sections.map((q) => ({ fx: 0, fz: 0, rx: 0, rz: 0, dx: 1, dz: 0, cx: 0, cz: 0, half: (q.nose + q.base + q.tail) / 2 })) });
    });
  });
  const ahead_ = (bus, s) => { const L = lines[bus.line].length, d = (s - bus.s) % L; return d < 0 ? d + L : d; };       // m from the front axle on to s
  function nextStop(bus, past) {
    const list = stops[bus.line];
    let best = -1, bd = Infinity;
    for (let i = 0; i < list.length; i++) { let d = ahead_(bus, list[i].s); if (d < past) d += lines[bus.line].length; if (d < bd) { bd = d; best = i; } }
    bus.stop = best;
  }

  /** The body of a bus with its front axle at s (a section: its two points, its direction, the middle and half the length of the box). */
  function pose(bus, s) {
    const line = lines[bus.line];
    for (let k = 0; k < bus.sections.length; k++) {
      const q = bus.spec.sections[k], sec = bus.sections[k];
      line.at(s - q.at, tmp); sec.fx = tmp.x; sec.fz = tmp.z;
      line.at(s - q.at - q.base, tmp); sec.rx = tmp.x; sec.rz = tmp.z;
      const dx = sec.fx - sec.rx, dz = sec.fz - sec.rz, l = Math.hypot(dx, dz) || 1, mid = (q.nose - q.tail) / 2;
      sec.dx = dx / l; sec.dz = dz / l;
      sec.cx = (sec.fx + sec.rx) / 2 + sec.dx * mid; sec.cz = (sec.fz + sec.rz) / 2 + sec.dz * mid;
    }
  }
  /** How far a circle reaches into the body (negative: the air between them); `into` gets the nearest point and the way out. */
  function reach(bus, x, z, radius, into) {
    let best = -Infinity;
    for (let k = 0; k < bus.sections.length; k++) {
      const sec = bus.sections[k], ox = x - sec.cx, oz = z - sec.cz;
      const u = ox * sec.dx + oz * sec.dz, w = -ox * sec.dz + oz * sec.dx;
      const cu = Math.max(-sec.half, Math.min(sec.half, u)), cw = Math.max(-BUS.halfWidth, Math.min(BUS.halfWidth, w));
      let nu = u - cu, nw = w - cw, d = Math.hypot(nu, nw), pen;
      if (d > 1e-6) { pen = radius - d; nu /= d; nw /= d; } else {                    // the middle of the circle is inside: out through the nearest side
        const su = sec.half - Math.abs(u), sw = BUS.halfWidth - Math.abs(w);
        if (sw <= su) { nu = 0; nw = w < 0 ? -1 : 1; pen = radius + sw; } else { nu = u < 0 ? -1 : 1; nw = 0; pen = radius + su; }
      }
      if (pen <= best) continue;
      best = pen;
      if (into) { into.nx = nu * sec.dx - nw * sec.dz; into.nz = nu * sec.dz + nw * sec.dx; into.pen = pen; into.qx = sec.cx + cu * sec.dx; into.qz = sec.cz + cu * sec.dz; into.tx = sec.dx; into.tz = sec.dz; }
    }
    return best;
  }
  const carReach = (bus) => Math.max(reach(bus, car.x + car.cos * CAR_CIRCLE, car.z + car.sin * CAR_CIRCLE, CAR_HALF), reach(bus, car.x - car.cos * CAR_CIRCLE, car.z - car.sin * CAR_CIRCLE, CAR_HALF));

  const look = { gap: Infinity, speed: 0 };
  const near = [];
  /** The first thing on the line in front of the nose within `far` m: look.gap (m of air) and look.speed (how fast it moves along the line). */
  function lookAhead(bus, far) {
    const line = lines[bus.line];
    look.gap = Infinity; look.speed = 0;
    line.at(bus.s + NOSE, tmp);
    const hx = tmp.x, hz = tmp.z, carNear = car.active && Math.hypot(car.x - hx, car.z - hz) < far + 4;
    near.length = 0;
    for (const o of buses) if (o !== bus && Math.hypot(o.sections[0].cx - hx, o.sections[0].cz - hz) < far + o.spec.length) near.push(o);
    if (!carNear && !near.length) return look;
    for (let d = 0; d <= far; d += LOOK_STEP) {
      line.at(bus.s + NOSE + d, tmp);
      if (carNear) {
        const a = Math.hypot(tmp.x - car.x - car.cos * CAR_CIRCLE, tmp.z - car.z - car.sin * CAR_CIRCLE), b = Math.hypot(tmp.x - car.x + car.cos * CAR_CIRCLE, tmp.z - car.z + car.sin * CAR_CIRCLE);
        if (Math.min(a, b) < BUS.halfWidth + CAR_HALF + SIDE_AIR) { look.gap = Math.max(0, d - CAR_HALF); look.speed = Math.max(0, car.vx * tmp.dx + car.vz * tmp.dz); return look; }
      }
      for (const o of near) {
        if (reach(o, tmp.x, tmp.z, BUS.halfWidth + SIDE_AIR) <= 0) continue;
        const sec = o.sections[0];
        look.gap = Math.max(0, d - SIDE_AIR); look.speed = Math.max(0, o.v * (sec.dx * tmp.dx + sec.dz * tmp.dz));
        return look;
      }
    }
    return look;
  }

  /** May a tram reach the rails [t0, t1] of its track within `time` s?  (Or is it on them.) */
  function tramComes(cross, time) {
    for (const t of tramSim.trams) {
      if (t.track !== cross.track) continue;
      if (t.hidden) { if (cross.t0 < 120) return true; continue; }               // it comes back at the first stop
      if (t.s - tramSim.length > cross.t1 + ZONE.safe) continue;                      // it is past
      const way = cross.t0 - ZONE.safe - t.s;
      if (way <= 0) return true;
      const v = Math.min(TRAM_TOP, t.v), up = (TRAM_TOP - v) / TRAM_ACCEL, reached = time < up ? v * time + TRAM_ACCEL * time * time / 2 : v * up + TRAM_ACCEL * up * up / 2 + TRAM_TOP * (time - up);
      if (way < reached) return true;
    }
    return false;
  }

  const front = (bus) => bus.s + NOSE;
  /** The zone the bus is in or comes to next: its index, look the distance up with zoneWay. */
  function zoneWay(bus, z) { const L = lines[bus.line].length; let d = (z.from - front(bus)) % L; if (d < -(z.to - z.from) - bus.spec.length - ZONE.gone) d += L; return d; }     // (< 0: in it)

  function step(bus, dt) {
    const line = lines[bus.line], list = zones[bus.line];
    bus.waits = '';
    if (bus.mode === 'dwell') {
      bus.timer -= dt;
      bus.doors = Math.min(1, Math.max(0, Math.min(bus.timer, BUS.dwell - bus.timer - 0.4)));
      if (bus.timer > 0) return;
      bus.doors = 0; bus.mode = 'run'; nextStop(bus, 5);
    }
    let vMax = line.limitAt(bus.s);
    // the stop
    let toStop = Infinity;
    if (bus.stop >= 0) { toStop = ahead_(bus, stops[bus.line][bus.stop].s); if (toStop > line.length - 5) toStop = 0; vMax = Math.min(vMax, Math.sqrt(2 * BUS.decel * 0.9 * Math.max(0, toStop - STOP_MARGIN / 2)) + 0.12); }
    // what is in front
    const seen = lookAhead(bus, Math.min(LOOK, 14 + (bus.v * bus.v) / (2 * BUS.decel)));
    let sudden = false;
    if (seen.gap < Infinity) {
      const v = seen.gap <= STOP_GAP ? 0 : Math.sqrt(seen.speed * seen.speed + 2 * BUS.decel * (seen.gap - STOP_GAP));
      if (v < vMax) { vMax = v; bus.waits = 'way'; sudden = true; }
    }
    // the next zone
    const brakeWay = (bus.v * bus.v) / (2 * BUS.decel) + 6;
    for (let i = 0; i < list.length; i++) {
      const z = list[i], d = zoneWay(bus, z);
      if (bus.held[i]) {                                   // (taken: given back when the tail is out of it, zoneWay then counts to the next round)
        if (d > brakeWay + 40) { bus.held[i] = 0; if (--inside[z.lock] === 0) { owner[z.lock] = -1; ownerZone[z.lock] = -1; } }
        continue;
      }
      if (d < 0 || d > brakeWay) continue;
      const span = z.to - z.from + bus.spec.length;
      let free = owner[z.lock] < 0 || ownerZone[z.lock] === bus.line * 4096 + i;
      if (free) { const room = lookAhead(bus, d + span + ZONE.room); free = room.gap >= d + span + ZONE.room || room.speed > 4; }
      if (free && z.trams.length) {
        const run = d + span, up = (6 - Math.min(6, bus.v)) / BUS.accel, slow = Math.min(6, bus.v) * up + up * up / 2;            // (through the bend at about 6 m/s)
        const time = run < slow ? (Math.sqrt(bus.v * bus.v + 2 * BUS.accel * run) - bus.v) / BUS.accel : up + (run - slow) / 5;
        for (const c of z.trams) if (tramComes(c, time + 2)) { free = false; break; }
      }
      if (free) {
        if (d < 3 || d < brakeWay - 5) { owner[z.lock] = bus.id; ownerZone[z.lock] = bus.line * 4096 + i; inside[z.lock] += 1; bus.held[i] = 1; }
        continue;
      }
      const v = Math.sqrt(2 * BUS.decel * Math.max(0, d - 0.6));
      if (v < vMax) { vMax = v; bus.waits = 'zone'; }
    }
    const before = bus.v;
    bus.v = bus.v < vMax ? Math.min(vMax, bus.v + BUS.accel * dt) : Math.max(vMax, bus.v - (sudden ? FULL_BRAKE : BUS.decel * 1.6) * dt);
    if (bus.v < 0.02 && vMax < 0.05) bus.v = 0;
    // never into the player's car, also not with the side in a bend: the bus stands until the car is gone (a move that leaves the car alone is fine)
    let way = bus.v * dt;
    if (car.active && way > 0 && Math.hypot(car.x - bus.sections[0].cx, car.z - bus.sections[0].cz) < bus.spec.length + 6) {
      const now = carReach(bus);
      pose(bus, bus.s + way);
      const then = carReach(bus);
      if (then > 0 && then > now) { bus.v = 0; way = 0; bus.waits = 'touch'; }
    }
    bus.s = line.wrap(bus.s + way); bus.spin += way;
    bus.brake = bus.v < before - 0.2 * dt || (bus.v === 0) ? 1 : 0;
    if (toStop - way <= STOP_MARGIN && bus.v < 0.8) { bus.v = 0; bus.mode = 'dwell'; bus.timer = BUS.dwell; bus.brake = 1; }
    pose(bus, bus.s);
  }

  function update(dt) { for (const bus of buses) step(bus, dt); }
  for (const bus of buses) { nextStop(bus, 2); pose(bus, bus.s); }

  const hit = { nx: 0, nz: 0, pen: 0, bus: 0, speed: 0, qx: 0, qz: 0, tx: 1, tz: 0 };
  /** The push out of a bus for a circle, as tram-sim.js collide: { nx, nz, pen, speed, qx, qz, tx, tz } or null (the same object every time). */
  function collide(x, z, radius) {
    let best = 0;
    for (const bus of buses) {
      const sec = bus.sections[0];
      if (Math.abs(x - sec.cx) > bus.spec.length + 8 || Math.abs(z - sec.cz) > bus.spec.length + 8 || reach(bus, x, z, radius) <= best) continue;
      best = reach(bus, x, z, radius, hit); hit.bus = bus.id; hit.speed = bus.v;
    }
    return best > 0 ? hit : null;
  }
  /** The player's car (null: none): the buses stop for it and follow it. */
  function setObstacle(x, z, heading = 0, vx = 0, vz = 0) {
    car.active = x !== null;
    if (car.active) { car.x = x; car.z = z; car.cos = Math.cos(heading); car.sin = Math.sin(heading); car.vx = vx; car.vz = vz; }
  }
  /** The two lines of the destination board of a bus: the index into route.boards. */
  function boardOf(bus) { const list = lines[bus.line].route.boards; let k = list.length - 1; for (let i = 0; i < list.length; i++) if (bus.s >= list[i][0]) k = i; return k; }

  return { buses, lines, zones, stops, update, collide, setObstacle, boardOf, reach };
}
