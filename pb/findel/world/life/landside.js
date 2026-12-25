/* What happens in front of the terminal: tram, city bus, taxis, private cars, the car park and everybody walking there. Pure logic (no THREE);
 * index.js draws the pools. People appear and vanish only through doors and vehicles, vehicles only far down the roads. */
import { KIND, LENGTH } from '../../models/traffic.js';
import { ARMS, PROP } from '../../models/folk.js';
import * as P from './paths.js';

const PEOPLE = 84, MOVERS = 16, WALK = 1.45, DRIVE = 9;
const COATS = [0xd6455a, 0x2f6fa3, 0xe8a828, 0x3b7d52, 0x6c5694, 0xd46a3a, 0x3b444c, 0xc9c6bc, 0x2c8a8a, 0x9b3b4e];
export const PAINTS = [0xf2f3f1, 0xd9dcdd, 0x9ea5a9, 0x5b6268, 0x26292c, 0x7f1d1d, 0x23466f, 0x35556b, 0xb9b3a5, 0xc7362c, 0x3d5a45];
const TRAM_DOORS = [1, 3, 5].map((k) => 884 + k * 6.65);
/* share of the car park in use by hour of the day */
const FILL = [[0, 0.12], [5, 0.14], [7, 0.45], [9, 0.82], [12, 0.88], [16, 0.78], [19, 0.45], [21.5, 0.22], [24, 0.12]];
export const fillAt = (clock) => { const h = (clock / 60) % 24; let i = 1; while (i < FILL.length - 1 && FILL[i][0] < h) i++; const [a, u] = FILL[i - 1], [b, v] = FILL[i]; return u + (v - u) * (h - a) / (b - a); };
/** 0..1: how busy the forecourt is: departures in the next two hours; nearly nothing at night */
export function demandAt(clock, schedule) {
  if (clock < 330 || clock > 1350) return 0.06;
  if (!schedule?.length) return 0.55;
  let n = 0; for (let i = 0; i < schedule.length; i++) { const d = schedule[i].dep; if (d != null && d > clock && d < clock + 120) n++; }
  return Math.min(1, 0.2 + n / 5);
}

export function createLandside({ rng, bays }) {
  const person = () => ({ on: false, x: 0, z: 0, h: 0, path: null, i: 0, phase: 0, arms: 0, bits: 0, colour: 0, scale: 1, t: 0, state: '', then: null, door: 0, stay: 0, seed: rng() * 6 });
  const people = Array.from({ length: PEOPLE }, person);
  const vehicle = () => ({ on: false, x: 0, z: 0, h: 0, path: null, i: 0, back: false, kind: 0, colour: 0, state: '', t: 0, stop: 0, bay: -1, v: DRIVE });
  const movers = Array.from({ length: MOVERS }, vehicle);
  const parked = bays.map((b) => ({ ...vehicle(), x: b.x, z: b.z, h: b.h, colour: PAINTS[Math.floor(rng() * PAINTS.length)] }));
  const busy = new Uint8Array(bays.length);          // 1 a car drives in, 2 somebody walks to it, 3 it drives off
  let demand = 0.5, clock = 480, nextKerb = 2, nextBus = 8, nextPark = 0, nextStroll = 0, tramCycle = -1, started = false, rain = false;

  const door = () => P.DOORS[Math.floor(rng() * P.DOORS.length)];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const luggage = () => (rng() < 0.75 ? PROP.case : 0);
  function walker(path, { bits = luggage(), then = 'gone', wait = 0, colour = pick(COATS) } = {}) {
    for (let i = 0; i < PEOPLE; i++) {
      const o = people[i]; if (o.on) continue;
      P.place(o, path); o.on = true; o.arms = ARMS.swing; o.bits = bits; o.then = then; o.colour = colour; o.scale = rng() < 0.16 ? 0.68 : 0.94 + rng() * 0.12;
      o.t = wait; o.state = wait > 0 ? 'hidden' : 'walk'; o.phase = rng(); o.h = Math.atan2(path[1][1] - path[0][1], path[1][0] - path[0][0]);
      return o;
    }
    return null;
  }
  function drive(path, kind, colour) {
    for (let i = 0; i < MOVERS; i++) { const o = movers[i]; if (o.on && Math.hypot(o.x - path[0][0], o.z - path[0][1]) < LENGTH[kind] + 3) return null; }
    for (let i = 0; i < MOVERS; i++) {
      const o = movers[i]; if (o.on) continue;
      P.place(o, path); o.on = true; o.kind = kind; o.colour = colour; o.state = 'go'; o.t = 0; o.stop = 0; o.bay = -1; o.back = false; o.v = DRIVE; o.h = Math.atan2(path[1][1] - path[0][1], path[1][0] - path[0][0]);
      return o;
    }
    return null;
  }

  /* ---- the kerb: cars and taxis let somebody out ---- */
  function kerbVisitor() {
    const taxi = rng() < 0.5, stops = P.KERB_STOPS[taxi ? 'taxi' : 'car'];
    const o = drive(P.KERB_ROAD, taxi ? KIND.taxi : KIND.car, taxi ? 0xe9e4cf : pick(PAINTS)); if (o) o.stop = pick(stops);
  }
  function setDown(car) {
    const taxi = car.kind === KIND.taxi, a = walker(P.walkFromKerb(car.x + 0.4, door()), { bits: PROP.case }), b = !taxi && walker(P.walkFromKerb(car.x - 0.7, P.DOORS[0]), { bits: 0 });
    if (a) a.scale = 1; if (b) b.scale = 0.95;      // grown-ups: no child travels alone
    if (a) { a.state = 'greet'; a.t = taxi ? 1.2 : 2.4; a.arms = taxi ? ARMS.wave : ARMS.hug; a.h = b ? Math.PI : -Math.PI / 2; a.stay = 0; }
    if (b) { b.state = 'greet'; b.t = 5.5; b.arms = ARMS.hug; b.h = 0; b.then = 'back'; }
    car.state = 'stand'; car.t = taxi ? 3 : 7;
  }
  /* ---- city bus ---- */
  function bus() {
    const o = drive(P.KERB_ROAD, KIND.bus, 0xf0c230); if (!o) return;
    o.stop = P.BUS_STOP_X;
    const wait = Math.round(demand * 4);
    for (let i = 0; i < wait; i++) {      // they come out of the terminal and queue at the kerb
      const path = P.reversed(P.walkFromKerb(P.BUS_STOP_X + 5.4 - i * 1.1, door())), w = walker(path, { then: 'queue', wait: i * 1.3 }); if (w) w.door = i;
    }
  }
  function busArrives(o) {
    o.state = 'bus'; o.t = 9 + demand * 6;
    const n = 1 + Math.round(demand * 6);
    for (let i = 0; i < n; i++) walker(P.walkFromKerb(o.x + (i % 2 ? -0.4 : 4.9), door()), { wait: 0.4 + i * 0.9 });
    for (let i = 0; i < PEOPLE; i++) { const w = people[i]; if (w.on && w.state === 'queue') { w.state = 'walk'; w.then = 'gone'; P.place(w, [[w.x, w.z], [o.x + 4.9, -662.8], [o.x + 4.9, -663.9]]); w.t = 0; } }
  }
  /* ---- tram: info comes from world/life.js ---- */
  function tram(info, dt) {
    if (!info) return;
    if (info.cycle !== tramCycle) {
      tramCycle = info.cycle;
      /* people who take the next one walk out of the terminal to the platform while this one is still there or gone */
      const n = Math.round(demand * 5);
      for (let i = 0; i < n; i++) { const x = TRAM_DOORS[i % 3], w = walker(P.reversed(P.walkFromTram(x + (i > 2 ? 1.4 : 0), door())), { then: 'platform', wait: 2 + i * 2.5 }); if (w) w.door = x; }
    }
    if (info.stopped && info.since < dt * 1.5) {
      const n = 2 + Math.round(demand * 9);
      for (let i = 0; i < n; i++) walker(P.walkFromTram(TRAM_DOORS[i % 3] + (rng() - 0.5) * 0.6, door()), { wait: 0.8 + i * 0.55 });
    }
    if (info.stopped && info.since > 6 && info.left > 2) for (let i = 0; i < PEOPLE; i++) { const w = people[i]; if (w.on && w.state === 'platform') { w.state = 'walk'; w.then = 'gone'; P.place(w, [[w.x, w.z], [w.door, -652.8], [w.door, -651.4]]); } }
  }
  /* ---- car park ---- */
  function fill(dt) {
    if ((nextPark -= dt) > 0 || !bays.length) return;
    nextPark = 0.5;
    const want = Math.round(fillAt(clock) * bays.length);
    let have = 0, driving = 0;
    for (let i = 0; i < bays.length; i++) { if (busy[i] === 1 || (parked[i].on && busy[i] !== 2)) have++; if (busy[i]) driving++; }
    if (driving >= 7 || Math.abs(want - have) < 1) return;
    const arriving = want > have, from = Math.floor(rng() * bays.length);
    for (let k = 0; k < bays.length; k++) {
      const i = (from + k) % bays.length; if (busy[i] || parked[i].on === arriving) continue;
      if (arriving) { const o = drive(P.carIn(bays[i]), KIND.car, parked[i].colour); if (o) { o.bay = i; o.state = 'park'; busy[i] = 1; } }
      else { const w = walker(P.reversed(P.walkFromCar(bays[i], door())), { then: 'drive' }); if (w) { w.door = i; busy[i] = 2; } }
      return;
    }
  }
  function snapPark() {
    const want = Math.round(fillAt(clock) * bays.length);
    for (let i = 0; i < bays.length; i++) parked[i].on = false, busy[i] = 0;
    for (let i = 0; i < MOVERS; i++) if (movers[i].bay >= 0) movers[i].on = false, movers[i].bay = -1;
    for (let i = 0; i < PEOPLE; i++) if (people[i].then === 'drive') people[i].on = false;
    for (let n = 0, k = 0; n < want && k < bays.length * 20; k++) { const i = Math.floor(rng() * bays.length); if (!parked[i].on) { parked[i].on = true; n++; } }
  }

  /** something ahead in my lane (a vehicle going my way, or a person on the road): wait */
  function blocked(o) {
    const way = o.back && o.i === 1 ? -1 : 1, c = Math.cos(o.h) * way, s = Math.sin(o.h) * way, mine = LENGTH[o.kind] / 2, wide = o.z < -675 ? 1 : 1.5;
    for (let i = 0; i < MOVERS; i++) {
      const b = movers[i]; if (b === o || !b.on) continue;
      const dx = b.x - o.x, dz = b.z - o.z, along = dx * c + dz * s;
      if (along > 0 && along < mine + LENGTH[b.kind] / 2 + 1.8 && Math.abs(dz * c - dx * s) < 1.6 && Math.cos(b.h - o.h) > 0.5) return true;
    }
    for (let i = 0; i < PEOPLE; i++) {
      const w = people[i]; if (!w.on || w.state === 'hidden') continue;
      const dx = w.x - o.x, dz = w.z - o.z, along = dx * c + dz * s;
      if (along > 0 && along < mine + 4 && Math.abs(dz * c - dx * s) < wide) return true;
    }
    return false;
  }
  /* a car from the car park stops at the avenue until the kerb lane is free */
  function givesWay(o) {
    if (o.state !== 'leave' || o.x < 794 || o.x > 802 || o.z < -673 || o.z > -669.5) return false;
    for (let i = 0; i < MOVERS; i++) { const b = movers[i]; if (b !== o && b.on && b.z > -668.5 && b.x > 778 && b.x < 812 && b.state !== 'stand' && b.state !== 'bus') return true; }
    return false;
  }
  function moveVehicle(o, dt) {
    if (o.state === 'stand' || o.state === 'bus') { if ((o.t -= dt) <= 0) { o.state = 'go'; o.stop = 0; } return; }
    if ((givesWay(o) || blocked(o)) && (o.t += dt) < 20) return;      // never stuck for good
    o.t = 0;
    const near = o.stop ? Math.max(0, o.stop - o.x) : 99, turning = o.state === 'park' && o.i > o.path.length - 3;
    let v = o.back && o.i === 1 ? 1.8 : turning ? 2.5 : o.x > 780 && o.x < 802 && o.z < -668 ? 5 : DRIVE;
    if (near < 14) v = Math.max(1.2, v * near / 14);
    const done = P.follow(o, v * dt);
    if (o.stop && o.x >= o.stop && o.z > -668) { o.x = o.stop; o.kind === KIND.bus ? busArrives(o) : setDown(o); return; }
    if (!done) return;
    o.on = false;
    if (o.state === 'park') { const i = o.bay, p = parked[i]; p.on = true; p.h = o.h; busy[i] = 0; walker(P.walkFromCar(bays[i], door())); }
    o.bay = -1;
  }
  function movePerson(o, dt) {
    if (o.state === 'hidden') { if ((o.t -= dt) <= 0) o.state = 'walk'; return; }
    if (o.state === 'greet') {
      o.seed += dt * 7;
      if ((o.t -= dt) > 0) { if (o.then === 'back' && o.t < 3.6) { o.arms = ARMS.wave; o.h = 0.4; } return; }
      o.arms = ARMS.swing;
      if (o.then === 'back') { o.on = false; return; }      // back into the car
      o.state = 'walk';
    }
    if (o.state === 'queue' || o.state === 'platform') { o.seed += dt; if (o.state === 'queue') o.h = Math.PI / 2; else o.h = Math.PI / 2; return; }
    if (rain) o.bits |= PROP.umbrella; else o.bits &= ~PROP.umbrella;
    o.arms = rain ? ARMS.umbrella : ARMS.swing;
    const speed = WALK * (o.scale < 0.8 ? 0.92 : 0.9 + (o.seed % 1) * 0.35);
    o.phase = (o.phase + speed * dt / 1.5) % 1;
    if (!P.follow(o, speed * dt)) return;
    if (o.then === 'queue' || o.then === 'platform') { o.state = o.then; o.h = Math.PI / 2; return; }
    o.on = false;
    if (o.then === 'drive') { const i = o.door, car = drive(P.carOut(bays[i]), KIND.car, parked[i].colour); if (car) { car.back = true; car.h = parked[i].h; car.bay = i; parked[i].on = false; busy[i] = 3; car.state = 'leave'; } else busy[i] = 0; }
  }

  function tick(dt, info) {
    if ((nextKerb -= dt) <= 0) { kerbVisitor(); nextKerb = 7 + (1 - demand) * 30 + rng() * 5; }
    if ((nextBus -= dt) <= 0) { bus(); nextBus = 55 + (1 - demand) * 90; }
    if ((nextStroll -= dt) <= 0) {      // somebody just walks along the front
      const a = door(), b = door(); if (a !== b) walker([[a, P.DOOR_Z], [a, P.PAVE_Z], [b, P.PAVE_Z], [b, P.DOOR_Z]], { bits: 0 });
      nextStroll = 3 + (1 - demand) * 30;
    }
    tram(info, dt); fill(dt);
    for (let i = 0; i < MOVERS; i++) { const o = movers[i]; if (!o.on) continue; moveVehicle(o, dt); if (o.bay >= 0 && !o.on) { busy[o.bay] = 0; o.bay = -1; } }
    for (let i = 0; i < PEOPLE; i++) if (people[i].on) movePerson(people[i], dt);
    /* a car that left its bay frees it once it is out of the aisle */
    for (let i = 0; i < MOVERS; i++) { const o = movers[i]; if (o.on && o.state === 'leave' && o.bay >= 0 && o.i > 4) { busy[o.bay] = 0; o.bay = -1; } }
  }

  return {
    people, movers, parked,
    get demand() { return demand; },
    /** ctx = { clock, schedule, rain, tram } */
    step(dt, ctx) {
      const jumped = !started || Math.abs(ctx.clock - clock) > 25;
      clock = ctx.clock; demand = demandAt(clock, ctx.schedule); rain = !!ctx.rain;
      if (jumped) snapPark();
      if (!started) { started = true; for (let i = 0; i < 80; i++) tick(0.5, null); }      // the forecourt is not empty when the game opens
      tick(dt, ctx.tram);
    },
  };
}
