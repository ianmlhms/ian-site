/* Lux Drive: the city buses without a browser (bus-sim.js on the real world).
 *   node scripts/flows/luxdrive_bus.mjs [--minutes=40]
 * The lines: a closed way in the right-hand lane, no bend a bus cannot turn, nothing solid in the body, the doors at the kerb.  The drive: it stops for the player's car and goes
 * on, never touches another bus, a tram or the car, never turns on the spot, comes round the whole line, and is the same every time. */
import { loadBusWorld, createKerb } from '../luxdrive/bus_world.mjs';
import { createBusSim } from '../../pb/lux-drive/bus-sim.js';
import { createTramSim } from '../../pb/lux-drive/tram-sim.js';
import { BUS_ROUTES } from '../../pb/lux-drive/bus-routes.js';
import { BUS } from '../../pb/lux-drive/bus-config.js';
import { TRAM } from '../../pb/lux-drive/config.js';
import { isCarRoad } from '../../pb/lux-drive/road-index.js';

const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) || '').split('=')[1]) || 40;
const DT = 1 / 30;
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`); };

const world = await loadBusWorld();
const kerb = createKerb(world);
const trams = () => createTramSim(world.tramNetwork, TRAM);
const START = world.data.places.start;
const make = () => { const tramSim = trams(), sim = createBusSim(BUS_ROUTES, { tramSim, start: START }); tramSim.setBuses(sim); return { tramSim, sim }; };
const { sim } = make();
const p = {}, q = {}, r = {};

// ---- the lines
check('there are 4 lines and at most 10 buses', sim.lines.length === 4 && sim.buses.length <= 10 && sim.buses.length >= 8, `${sim.buses.length} buses, ${(sim.lines.reduce((a, l) => a + l.length, 0) / 1000).toFixed(1)} km`);
const roads = new Map();
for (const w of world.data.roads) if (isCarRoad(w) && !w.tunnel) for (let i = 1; i < w.pts.length; i++) {
  const [a, b] = [w.pts[i - 1], w.pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10);
  for (let k = 0; k <= n; k++) { const key = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / 20)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / 20)}`; const s = roads.get(key) || roads.set(key, new Set()).get(key); s.add({ w, a, b }); }
}
/** The street the line runs along at a point: is it driven in its direction and on its right half? */
function sideOfStreet(x, z, dx, dz) {
  let best = null;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const { w, a, b } of roads.get(`${Math.floor(x / 20) + i},${Math.floor(z / 20) + j}`) || []) {
    const ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez); if (l < 0.1) continue;
    const cos = (ex * dx + ez * dz) / l; if (Math.abs(cos) < 0.97) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l))), d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
    if (!best || d < best.d) best = { d, w, cos, right: ((x - a[0]) * -ez + (z - a[1]) * ex) / l * Math.sign(cos) };
  }
  return best && best.d < best.w.width / 2 ? best : null;
}
// (the bank under the end of a bridge is for a car under it: the road of the line runs over it)
const SOLID = world.game.parts.filter(([name]) => name !== 'bank' && name !== 'area');
const solid = [], off = [], wrong = [], steps = [];
let tightAt = '', tightest = Infinity, offSum = 0, samples = 0, along = 0;
sim.lines.forEach((line, li) => {
  const artic = line.route.buses.includes('artic') ? BUS.artic : BUS.solo;
  let lastY = null;
  for (let s = 0; s < line.length; s += 1) {
    samples++;
    line.at(s - 4, p); line.at(s, q); line.at(s + 4, r);
    const turn = Math.abs(Math.atan2((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x), (q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z)));
    if (4 / Math.max(turn, 1e-6) < tightest) { tightest = 4 / turn; tightAt = `line ${line.route.line} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`; }
    const y = world.level(q.x, q.z, q.dx, q.dz);
    if (lastY !== null && Math.abs(y - lastY) > 0.6) steps.push(`line ${line.route.line} at ${q.x.toFixed(0)},${q.z.toFixed(0)}: ${(y - lastY).toFixed(2)} m`);
    lastY = y;
    const street = sideOfStreet(q.x, q.z, q.dx, q.dz);
    if (street && turn < 0.03) { along++; if (street.w.oneway ? street.cos < 0 : street.right < BUS.halfWidth - 0.35) wrong.push(`line ${line.route.line} ${street.w.name} ${q.x.toFixed(0)},${q.z.toFixed(0)}${street.w.oneway ? ' (one-way)' : ` ${street.right.toFixed(1)} m of ${street.w.width.toFixed(1)}`}`); }
    for (const sec of [...BUS.solo.sections, ...artic.sections]) {
      line.at(s - sec.at, p); line.at(s - sec.at - sec.base, r);
      const l = Math.hypot(p.x - r.x, p.z - r.z), dx = (p.x - r.x) / l, dz = (p.z - r.z) / l, over = world.ground.levelAt(p.x, p.z, 1e9) - world.surface.height(p.x, p.z) > 0.5;
      for (let u = sec.nose; u >= -sec.base - sec.tail; u -= 0.75) for (const w of [-1.2, 0, 1.2]) {
        const x = p.x + dx * u - dz * w, z = p.z + dz * u + dx * w, what = SOLID.find(([, collide]) => collide(x, z, 0.075, y));
        if (what) solid.push(`line ${line.route.line} at ${x.toFixed(0)},${z.toFixed(0)}: ${what[0]}`);
      }
      if (!over) for (const side of [-1.15, 1.15]) { const k = kerb(p.x - dz * side, p.z + dx * side); if (k > 0.1) { offSum++; off.push([k, `line ${line.route.line} at ${p.x.toFixed(0)},${p.z.toFixed(0)}: ${k.toFixed(2)} m`]); } }
    }
  }
});
off.sort((a, b) => b[0] - a[0]);
check('no bend is tighter than a bus can turn (7.5 m)', tightest >= 7.5, `${tightest.toFixed(1)} m ${tightAt}`);
check('the body never overlaps a house, a tree, a lamp, a wall or a parapet', solid.length === 0, `${solid.length} of ${samples} m; ${[...new Set(solid)].slice(0, 6).join('; ')}`);
check('the tyres stay on the street (at most 0.65 m over the kerb in a tight corner, less than 1 % of the way)', (!off.length || off[0][0] < 0.65) && offSum < samples * 0.01, `${offSum} tyres off; ${off.slice(0, 4).map((o) => o[1]).join('; ')}`);
check('the buses drive on the right, one-way streets in their direction (0.6 %: the turns at the junctions)', wrong.length < along * 0.006, `${wrong.length} of ${along} m; ${[...new Set(wrong)].filter((_, i) => i % 8 === 0).slice(0, 12).join('; ')}`);
check('the road under a line has no step', steps.length === 0, steps.slice(0, 5).join('; '));
const kerbs = [];
sim.lines.forEach((line, li) => { for (const st of sim.stops[li]) for (const back of [-1.5, 2, 5]) { line.at(st.s - back, p); let g = 0; while (g < 3 && kerb(p.x - p.dz * (BUS.halfWidth + g), p.z + p.dx * (BUS.halfWidth + g)) < 0) g += 0.05; kerbs.push([g, `${line.route.line} ${st.name}`]); } });
kerbs.sort((a, b) => b[0] - a[0]);
check('every line has 2 stops or more, the doors at most 1 m from the kerb', sim.stops.every((s) => s.length >= 2) && kerbs[0][0] <= 1.05, `${sim.stops.map((s) => s.length).join('/')} stops, widest gap ${kerbs[0][0].toFixed(2)} m (${kerbs[0][1]})`);
console.log(`     zones: ${sim.zones.map((z, i) => `line ${sim.lines[i].route.line}: ${z.map((k) => `${k.from.toFixed(0)}-${k.to.toFixed(0)}${k.trams.length ? 'T' : ''}`).join(' ')}`).join(' | ')}`);

// ---- the drive
const bodies = (sections, half) => sections.map((s) => ({ x: s.cx, z: s.cz, dx: s.dx, dz: s.dz, l: s.half, w: half }));
const tramBodies = (t) => t.sections.map((s) => { const l = Math.hypot(s.fx - s.rx, s.fz - s.rz) || 1; return { x: (s.fx + s.rx) / 2, z: (s.fz + s.rz) / 2, dx: (s.fx - s.rx) / l, dz: (s.fz - s.rz) / l, l: l / 2, w: TRAM.width / 2 }; });
function overlap(a, b) {                                   // two boxes: the separating axis test, the depth (0: apart)
  let depth = Infinity;
  for (const [ux, uz] of [[a.dx, a.dz], [-a.dz, a.dx], [b.dx, b.dz], [-b.dz, b.dx]]) {
    const ra = Math.abs(a.dx * ux + a.dz * uz) * a.l + Math.abs(-a.dz * ux + a.dx * uz) * a.w, rb = Math.abs(b.dx * ux + b.dz * uz) * b.l + Math.abs(-b.dz * ux + b.dx * uz) * b.w;
    depth = Math.min(depth, ra + rb - Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz));
  }
  return Math.max(0, depth);
}
{
  const { sim: s, tramSim } = make();
  let clashBus = '', clashTram = '', worstStand = 0, standAt = '', spin = 0, top = 0;
  const stand = s.buses.map(() => 0), way = s.buses.map(() => 0), dwells = s.buses.map(() => 0), last = s.buses.map((b) => ({ dx: b.sections[0].dx, dz: b.sections[0].dz, s: b.s, mode: b.mode }));
  const t0 = performance.now();
  let spent = 0;
  for (let i = 0; i < (MINUTES * 60) / DT; i++) {
    const a = performance.now(); tramSim.update(DT); s.update(DT); spent += performance.now() - a;
    s.buses.forEach((b, k) => {
      const L = s.lines[b.line].length, sec = b.sections[0], o = last[k], moved = (b.s - o.s + L) % L;
      way[k] += moved; top = Math.max(top, b.v);
      const turn = Math.abs(Math.atan2(o.dx * sec.dz - o.dz * sec.dx, o.dx * sec.dx + o.dz * sec.dz));
      if (turn > moved * 0.16 + 1e-3) spin = Math.max(spin, turn);
      if (b.mode === 'dwell' && o.mode !== 'dwell') dwells[k]++;
      if (moved > 1e-5) stand[k] = 0; else { stand[k] += DT; if (stand[k] > worstStand) { worstStand = stand[k]; standAt = `bus ${k} line ${s.lines[b.line].route.line} at ${sec.cx.toFixed(0)},${sec.cz.toFixed(0)} (${b.mode} ${b.waits})`; } }
      o.dx = sec.dx; o.dz = sec.dz; o.s = b.s; o.mode = b.mode;
    });
    if (i % 6) continue;
    const boxes = s.buses.map((b) => bodies(b.sections, BUS.halfWidth));
    for (let a1 = 0; a1 < boxes.length; a1++) {
      const A = boxes[a1];
      for (let b1 = a1 + 1; b1 < boxes.length; b1++) { if (Math.hypot(A[0].x - boxes[b1][0].x, A[0].z - boxes[b1][0].z) > 40) continue; for (const u of A) for (const v of boxes[b1]) { const d = overlap(u, v); if (d > 0.02 && !clashBus) clashBus = `buses ${a1} and ${b1}, ${d.toFixed(2)} m at ${u.x.toFixed(0)},${u.z.toFixed(0)}, ${(i * DT).toFixed(0)} s`; } }
      for (const t of tramSim.trams) { if (t.hidden || Math.hypot(A[0].x - t.sections[2].fx, A[0].z - t.sections[2].fz) > 60) continue; for (const u of A) for (const v of tramBodies(t)) { const d = overlap(u, v); if (d > 0.02 && !clashTram) clashTram = `bus ${a1} and tram ${t.id}, ${d.toFixed(2)} m at ${u.x.toFixed(0)},${u.z.toFixed(0)}, ${(i * DT).toFixed(0)} s`; } }
    }
  }
  check(`no bus touches another bus in ${MINUTES} min`, !clashBus, clashBus);
  check('no bus touches a tram', !clashTram, clashTram);
  check('no bus stands longer than 75 s', worstStand < 75, `${worstStand.toFixed(0)} s: ${standAt}`);
  check('no bus turns on the spot', spin === 0, spin.toFixed(3));
  check('every bus comes round its whole line and stops on the way', way.every((w, k) => w > s.lines[s.buses[k].line].length || w > MINUTES * 60 * 3) && dwells.every((d) => d >= 2), way.map((w, k) => `${(w / 1000).toFixed(1)} km / ${dwells[k]}`).join(', '));
  check('a sensible speed (at most 50 km/h)', top <= 14 && top > 10, `${(top * 3.6).toFixed(0)} km/h`);
  console.log(`     ${(spent / ((MINUTES * 60) / DT) * 1000).toFixed(0)} us per step for ${s.buses.length} buses and the trams (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}
{
  const a = make(), b = make();
  for (let i = 0; i < 9000; i++) for (const w of [a, b]) { w.tramSim.update(DT); w.sim.update(DT); }
  check('the same steps give the same drive', a.sim.buses.every((x, k) => x.s === b.sim.buses[k].s && x.v === b.sim.buses[k].v));
}

{                                                            // a bus that gets stuck on the rails (the player blocks it): the trams wait for it and go on afterwards
  const { sim: s, tramSim } = make(), onRails = (b) => tramSim.tracks.some((t) => { for (let q = 0; q < t.length; q += 2) { t.at(q, p); if (Math.hypot(p.x - b.sections[0].cx, p.z - b.sections[0].cz) < 14 && s.reach(b, p.x, p.z, 1.3) > 0) return true; } return false; });
  let stuck = 0, hits = '', waited = 0, late = '';
  for (let i = 0, next = 0; i < 90000 && stuck < 8; i++) {
    tramSim.update(DT); s.update(DT);
    if (i < next || i % 10) continue;
    const bus = s.buses.find((b) => s.zones[b.line].some((z) => z.trams.length && b.s > z.from && b.s < z.to) && onRails(b));
    if (!bus) continue;
    stuck++; next = i + 3000;
    for (let k = 0; k < 240 / DT; k++) {                     // (all buses stand still until every tram had to pass)
      tramSim.update(DT);
      if (k % 6) continue;
      for (const t of tramSim.trams) if (!t.hidden) for (const u of bodies(bus.sections, BUS.halfWidth)) for (const v of tramBodies(t)) if (overlap(u, v) > 0.02 && !hits) hits = `line ${s.lines[bus.line].route.line} at ${bus.sections[0].cx.toFixed(0)},${bus.sections[0].cz.toFixed(0)} after ${(k * DT).toFixed(0)} s`;
    }
    const held = tramSim.trams.filter((t) => t.mode === 'run' && t.v === 0), from = held.map((t) => t.s);
    waited += held.length;
    for (let k = 0; k < 60 / DT; k++) { tramSim.update(DT); s.update(DT); }
    held.forEach((t, k) => { if (t.mode === 'run' && t.s === from[k]) late = `tram ${t.id} still stands`; });
  }
  check('a tram waits for a bus that is stuck on the rails and goes on afterwards', stuck >= 4 && waited > 0 && !hits && !late, `${stuck} times, ${waited} trams waited ${hits} ${late}`);
}

// ---- the player's car
const carBox = (x, z, h) => ({ x, z, dx: Math.cos(h), dz: Math.sin(h), l: 2.2, w: 0.9 });
{
  const bad = [];
  make().sim.buses.forEach((_, k) => {                       // a car parked in the lane of every bus in turn, 60 m ahead of the running bus; then it drives away
    const { sim: s, tramSim } = make(), bus = s.buses[k], line = s.lines[bus.line];
    let i = 0;
    while (i++ < 9000 && !(bus.mode === 'run' && bus.v > 7)) { tramSim.update(DT); s.update(DT); }
    line.at(bus.s + 60, p);
    const h = Math.atan2(p.dz, p.dx);
    s.setObstacle(p.x, p.z, h);
    let touched = false;
    for (let t = 0; t < 60; t += DT) { tramSim.update(DT); s.update(DT); if (bodies(bus.sections, BUS.halfWidth).some((u) => overlap(u, carBox(p.x, p.z, h)) > 0)) touched = true; }
    const gap = Math.hypot(p.x - bus.sections[0].cx, p.z - bus.sections[0].cz) - 2.2 - bus.sections[0].half;
    if (touched || bus.v > 0 || (gap < 1 && bus.mode === 'run')) bad.push(`bus ${k}: ${touched ? 'touched' : `v ${bus.v.toFixed(1)} gap ${gap.toFixed(1)}`}`);
    s.setObstacle(null);
    const from = bus.s;
    for (let t = 0; t < 45; t += DT) { tramSim.update(DT); s.update(DT); }
    if ((bus.s - from + line.length) % line.length < 15) bad.push(`bus ${k} does not go on`);
  });
  check('every bus stops behind a car in its lane and goes on when it is gone', bad.length === 0, bad.join('; '));
}
{
  // a car that is put right in front of and beside moving buses, in every place and direction: the bus never moves into it
  const { sim: s, tramSim } = make();
  let deep = 0, where = '', n = 0;
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let round = 0; round < 400; round++) {
    const bus = s.buses[round % s.buses.length];
    s.setObstacle(null);
    for (let i = 0; i < 90; i++) { tramSim.update(DT); s.update(DT); }
    const sec = bus.sections[Math.floor(rnd() * bus.sections.length)], u = (rnd() - 0.3) * 24, w = (rnd() - 0.5) * 9, h = rnd() * 6.283;
    const x = sec.cx + sec.dx * u - sec.dz * w, z = sec.cz + sec.dz * u + sec.dx * w;
    if (Math.max(s.reach(bus, x + Math.cos(h) * 1.25, z + Math.sin(h) * 1.25, 1), s.reach(bus, x - Math.cos(h) * 1.25, z - Math.sin(h) * 1.25, 1)) > 0) continue;
    n++;
    s.setObstacle(x, z, h);
    for (let i = 0; i < 150; i++) {
      tramSim.update(DT); s.update(DT);
      for (const o of [1.25, -1.25]) { const d = s.reach(bus, x + Math.cos(h) * o, z + Math.sin(h) * o, 1); if (d > deep) { deep = d; where = `round ${round}`; } }
    }
  }
  check(`a bus never drives into the player (${n} places)`, deep <= 0.001, `${deep.toFixed(3)} m ${where}`);
  const b = s.buses[0], c = b.sections[0], hit = s.collide(c.cx - c.dz * 1.6, c.cz + c.dx * 1.6, 1);
  check("the player's car is pushed out of a bus", !!hit && Math.abs(hit.pen - 0.675) < 0.01 && Math.abs(hit.nx + c.dz) < 1e-6, hit ? hit.pen.toFixed(2) : 'no hit');
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
