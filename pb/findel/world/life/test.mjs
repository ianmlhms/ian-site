/* node pb/findel/world/life/test.mjs : routes and rules of the living airport, on the real car park of data/world.json. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { paintAirfield } from '../airfield.js';
import { mulberry32 } from '../core.js';
import { NODES, EDGES } from '../../airport.js';
import { createLandside, demandAt, fillAt } from './landside.js';
import { createAirside, runwayClear, STRIP, MOWER_BOX, BIRD_SPOTS } from './airside.js';
import * as P from './paths.js';
import { KIND } from '../../models/traffic.js';

const read = (n) => JSON.parse(fs.readFileSync(new URL(`../../data/${n}`, import.meta.url)));
const data = read('world.json'), site = read('site.json'), stub = { lift: 0, area() {}, line() {}, dot() {}, text() {}, word() {} };
const painter = new Proxy(stub, { get: (t, k) => (k in t ? t[k] : () => {}) });
const { bays } = paintAirfield(painter, { site, data, groundY: () => 10 });
assert(bays.length > 40, `car park has bays (${bays.length})`);

/* walls: the terminal (doors are at its front face), the gate wing, the shelters and planters of the forecourt */
const WALLS = [[698, -642, 800.6, -545], [693, -678.2, 707, -677.8], [723, -678.2, 737, -677.8], [763, -678.2, 777, -677.8]];
for (let k = 0; k < 11; k++) WALLS.push([690 + k * 14.4 - 5.25, -682.1, 690 + k * 14.4 + 5.25, -679.1]);
for (let k = 0; k < 3; k++) WALLS.push([716 + k * 34 - 6, -654.5, 716 + k * 34 + 6, -649.5]);
const inRect = (x, z, [x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1;
const bayRect = (b) => { const along = Math.abs(Math.cos(b.h)) > 0.7; return [b.x - (along ? 2.15 : 0.92), b.z - (along ? 0.92 : 2.15), b.x + (along ? 2.15 : 0.92), b.z + (along ? 0.92 : 2.15)]; };
function samples(path, fn) { for (let i = 1; i < path.length; i++) { const [ax, az] = path[i - 1], [bx, bz] = path[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25); for (let k = 0; k <= n; k++) fn(ax + (bx - ax) * k / (n || 1), az + (bz - az) * k / (n || 1), i); } }
function clearOfWalls(path, what, skip = null) {
  samples(path, (x, z) => {
    for (const w of WALLS) assert(!inRect(x, z, w), `${what} walks into a wall at ${x.toFixed(1)},${z.toFixed(1)}`);
    for (const b of bays) if (b !== skip) assert(!inRect(x, z, bayRect(b)), `${what} walks through a parked car at ${x.toFixed(1)},${z.toFixed(1)}`);
    if (z > -671.4 && z < -663.1 && x > 560 && x < 900) assert(Math.abs(x - P.CROSSING_X) < 2.1 || z > -664, `${what} crosses the road off the zebra at ${x.toFixed(1)},${z.toFixed(1)}`);
  });
}
for (const d of P.DOORS) {
  for (const b of bays) clearOfWalls(P.walkFromCar(b, d), 'somebody from the car park', b);
  for (const x of [P.BUS_STOP_X + 4.9, ...P.KERB_STOPS.taxi, ...P.KERB_STOPS.car]) clearOfWalls(P.walkFromKerb(x, d), 'somebody from the kerb');
  for (const k of [1, 3, 5]) clearOfWalls(P.walkFromTram(884 + k * 6.65, d), 'somebody from the tram');
}
/* right-hand traffic: the middle of the avenue is z = -667.3; the access road of the car park runs north-south */
for (const [x, z] of P.KERB_ROAD) if (x >= 670 && x <= 908) assert(z > -667.2, 'eastbound traffic keeps the southern (right) lane');
const mid = (z) => (z > -677 ? 800 : z > -696 ? 798 : z > -723 ? 796.3 : 797.5);
for (const b of bays) {
  const inn = P.carIn(b), out = P.carOut(b);
  samples(inn, (x, z) => { if (z < -686 && z > b.az + 3 && x > 794.5 && x < 806) assert(x > mid(z) - 0.3, `northbound car on the right of the access road (${x.toFixed(1)},${z.toFixed(0)})`); });
  samples(out, (x, z) => { if (z < -686 && z > b.az + 3 && x > 794.5 && x < 806) assert(x < mid(z) + 0.3, `southbound car on the right of the access road (${x.toFixed(1)},${z.toFixed(0)})`); });
}

/* an hour of play: nobody appears or vanishes in the open, no car drives into another one */
const land = createLandside({ rng: mulberry32(3), bays }), schedule = Array.from({ length: 30 }, (_, i) => ({ dep: 420 + i * 30 }));
const tram = { cycle: 0, stopped: false, since: 0, left: 0 };
const doorway = (x, z) => (Math.abs(z - P.DOOR_Z) < 1.6 && P.DOORS.some((d) => Math.abs(x - d) < 1.6)) || (z > -652.5 && z < -651 && x > 884 && x < 930)
  || land.movers.some((c) => c.on && Math.hypot(c.x - x, c.z - z) < 8) || land.parked.some((c) => Math.hypot(c.x - x, c.z - z) < 3);
const farEnd = (x, z) => x < 480 || x > 1000 || bays.some((b) => Math.hypot(b.x - x, b.z - z) < 3);
const was = land.people.map((o) => o.on), moversWas = land.movers.map((o) => o.on);
let clock = 420, t = 0, most = 0, taxis = 0, fromBus = 0, drove = 0;
land.step(0.1, { clock, schedule, tram });
for (const [i, o] of land.people.entries()) was[i] = o.on; for (const [i, o] of land.movers.entries()) moversWas[i] = o.on;
for (let n = 0; n < 36000; n++) {
  const dt = 0.1; t += dt; clock = 420 + t * 0.2; const c = t % 104; if (c < dt) tram.cycle++; tram.stopped = c >= 38 && c < 56; tram.since = c - 38; tram.left = 56 - c;
  land.step(dt, { clock, schedule, tram });
  land.people.forEach((o, i) => { assert(Number.isFinite(o.x + o.z)); if (o.on !== was[i]) assert(doorway(o.x, o.z), `a person ${o.on ? 'appears' : 'vanishes'} in the open at ${o.x.toFixed(1)},${o.z.toFixed(1)}`); was[i] = o.on; });
  land.movers.forEach((o, i) => {
    if (o.on !== moversWas[i]) { assert(farEnd(o.x, o.z), `a vehicle ${o.on ? 'appears' : 'vanishes'} in the open at ${o.x.toFixed(1)},${o.z.toFixed(1)}`); if (o.on) { if (o.kind === KIND.taxi) taxis++; if (o.kind === KIND.bus) fromBus++; if (o.bay >= 0) drove++; } moversWas[i] = o.on; }
    if (o.on && o.z > -668 && o.x > 560) for (const [j, b] of land.movers.entries()) if (j > i && b.on && b.z > -668 && Math.cos(o.h - b.h) > 0.9) assert(Math.abs(o.x - b.x) > 3.5 || Math.abs(o.z - b.z) > 1.5, `two vehicles in each other at ${o.x.toFixed(1)}`);
  });
  most = Math.max(most, land.people.filter((o) => o.on).length);
}
assert(most > 15 && taxis > 5 && fromBus > 3 && drove > 5, `it lives (people ${most}, taxis ${taxis}, buses ${fromBus}, car park trips ${drove})`);
assert(demandAt(30, schedule) < 0.1 && demandAt(500, schedule) > 0.8, 'busy before departures, quiet at night');
assert(fillAt(5 * 60) < 0.2 && fillAt(10 * 60) > 0.8 && fillAt(22 * 60) < 0.25, 'the car park fills and empties');

/* the airfield */
const air = createAirside({ rng: mulberry32(4) });
let planes = [];
const run = (s, extra = {}) => { for (let i = 0; i < s * 20; i++) air.step(0.05, { planes, ...extra }); };
run(60); assert(Math.abs(air.patrol.z) < STRIP, 'the inspection car uses the long gap');
for (const phase of ['final', 'takeoff', 'lineup', 'taxiOut']) {
  planes = []; run(60); planes = [{ phase, x: 1500, y: 40, z: 0, speed: 70, type: 'jumbo' }]; run(4);
  assert(Math.abs(air.patrol.z) >= STRIP, `out of the strip 4 s after a plane is ${phase}`); run(60); assert(Math.abs(air.patrol.z) >= STRIP, 'and stays out');
}
assert(runwayClear([{ phase: 'approach', etaS: 90 }]) && !runwayClear([{ phase: 'approach', etaS: 30 }]));
const seg = (px, pz, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(px - a.x - dx * k, pz - a.z - dz * k); };
const free = (x, z, m, what) => { for (const [a, b] of EDGES) assert(seg(x, z, NODES[a], NODES[b]) > m, `${what} too near a taxiway at ${x},${z}`); };
for (let x = MOWER_BOX.x0; x <= MOWER_BOX.x1; x += 10) for (const z of [MOWER_BOX.z0, MOWER_BOX.z1]) free(x, z, 40, 'mower');
for (const [x, z] of BIRD_SPOTS) { free(x, z, 40, 'birds'); assert(Math.abs(z) > STRIP + 10); }
for (let x = -950; x <= 950; x += 10) free(x, 56, 40, 'waiting place of the inspection car');
const ring = data.fence[0][0], out = (x, z) => { let c = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) { const ax = ring[i] / 10, az = ring[i + 1] / 10, bx = ring[j] / 10, bz = ring[j + 1] / 10; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return !c; };
for (const o of air.spotters) assert(out(o.x, o.z), `a spotter stands inside the fence at ${o.x.toFixed(0)},${o.z.toFixed(0)}`);
/* the water arch: the engines leave the fire station, never jump, spray beside the stand's lead-in and end up at home again */
const { STATION } = await import('./fire.js'), { STANDS } = await import('../../airport.js');
for (const stand of STANDS) {
  const crew = createAirside({ rng: mulberry32(4) }), plane = { x: stand.x, z: stand.z, h: stand.h, stand: stand.id, phase: 'parked' };
  assert(crew.salute(plane), 'the arch starts'); const last = crew.engines.map((e) => ({ x: e.x, z: e.z })), seen = new Set();
  assert(Math.hypot(last[0].x - STATION.x, last[0].z - STATION.z) < 1, 'from the station');
  let t = 0;
  for (; crew.arch.on && t < 400; t += 0.1) {
    crew.step(0.1, { planes: [] }); seen.add(crew.arch.phase);
    crew.engines.forEach((e, i) => { assert(Math.hypot(e.x - last[i].x, e.z - last[i].z) < 4, `an engine jumps on the way to ${stand.id}`); last[i] = { x: e.x, z: e.z }; });
  }
  assert(!crew.arch.on && seen.has('spray'), `${stand.id}: sprayed and drove home`); assert(t < 260, `${stand.id}: the whole visit takes ${t.toFixed(0)} s`);
}

console.log(`life ok: ${bays.length} bays, up to ${most} people, ${taxis} taxis, ${fromBus} buses, ${drove} car park trips`);
