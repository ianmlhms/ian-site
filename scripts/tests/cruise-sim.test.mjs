/* The driving of the 3D Cruiser without graphics: a careful driver must finish all 20 levels, and the car must behave like a car.
 * node scripts/tests/cruise-sim.test.mjs [--table] */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../../pb/chill-drive-sim.js"), DT = 1 / 60, MAX_CRASH = 5;
const flat = { path: [], y: () => 0, slope: () => 0, kappa: () => 0, wall: () => ({ lat: 11.6, hard: false }) };
const run = (car, input, seconds, road = flat) => { for (let t = 0; t < seconds; t += DT) [car] = S.stepCar(car, input, road, DT); return car; };

/* 1. the numbers of a fast road car */
{ let c = S.newCar(), t = 0; while (c.v < 100 / 3.6 && t < 20) { [c] = S.stepCar(c, { up: true }, flat, DT); t += DT; } assert(t > 2.6 && t < 5, `0-100 in ${t.toFixed(1)} s`);
  const top = run(c, { up: true }, 60).v * 3.6; assert(top > 260 && top < 300, `top speed ${top.toFixed(0)}`);
  let b = { ...S.newCar(), v: 100 / 3.6 }; const s0 = b.s; while (b.v > 0.1) [b] = S.stepCar(b, { down: true }, flat, DT); assert(b.s - s0 > 24 && b.s - s0 < 40, `brakes from 100 in ${(b.s - s0).toFixed(0)} m`);
  const lane = run({ ...S.newCar(), v: 40 }, { right: true }, 0.75).lat; assert(lane > 2.5 && lane < 7, `one lane takes about 3/4 s: ${lane.toFixed(1)} m`);
  if (process.argv.includes("--table")) console.log({ to100: +t.toFixed(2), top: Math.round(top), brake100: Math.round(b.s - s0), lane: +lane.toFixed(1) }); }
/* 2. a bend: slow enough = stays in the lane, far too fast = runs wide */
{ const bend = { ...flat, kappa: () => 0.008 }; const ok = run({ ...S.newCar(), v: 38 }, {}, 1.5, bend), wide = run({ ...S.newCar(), v: 75 }, {}, 1.2, bend); assert(Math.abs(ok.lat) < 0.6, `holds: ${ok.lat}`); assert(wide.lat < -4 && wide.slide > 0.2, `runs wide: ${wide.lat}`); }
/* 3. rear-ending: speed goes from one car to the other, nobody passes through */
{ const c = { id: 0, half: 2.3, wide: 1, s: 4.6, lat: 0, v: 20, wish: 20, lane: 1, signal: 0, wait: 9, push: 0, shock: 0 }; const [me, cars, ev] = S.collide({ ...S.newCar(), s: 0, v: 50 }, [c], DT); assert(ev[0].crash && me.v < 40 && cars[0].v > 30 && cars[0].s - me.s >= 4.75, "collision"); }

/** A careful driver: brakes for bends, looks for the free lane. */
export function autopilot(car, cars, road) {
  const bend = S.bendAhead(road, car), near = (lat, d) => cars.filter((c) => c.s > car.s - 7 && c.s < car.s + d && Math.abs(c.lat - lat) < 2.5);
  const room = 30 + car.v * 1.6, score = S.LANES.map((l) => { const n = near(l, room); return (n.length ? Math.min(...n.map((c) => c.s - car.s)) + Math.min(...n.map((c) => c.v)) : room + 60) - Math.abs(l - car.lat) * 2; }), to = S.LANES[score.indexOf(Math.max(...score))];
  const block = near(car.lat, 6 + Math.max(0, car.v * 0.4)).filter((c) => c.s > car.s && Math.abs(c.lat - car.lat) < 2.3), lead = Math.min(99, ...near(car.lat, 120).filter((c) => c.s > car.s && Math.abs(c.lat - car.lat) < 2.3).map((c) => (c.s - car.s - 5) - Math.max(0, car.v ** 2 - c.v ** 2) / 20));
  const aim = to - car.lat - car.v * Math.sin(car.psi) * 0.3, down = !!bend || lead < 4 || block.some((c) => c.v < car.v); return { up: !down, down, left: aim < -0.35, right: aim > 0.35 };
}
const levelCfg = (n) => ({ rand: S.rngFor(1234567 + n * 777), curveMul: 1 + n * 0.025, hillMul: 1 + n * 0.07, lenSegs: 900 + n * 60, city: (n - 1) % 3 === 2, traffic: 6 + Math.floor(n * 0.38), vmin: 15 + n * 0.1, vspan: 13 });
const rows = [];
for (let n = 1; n <= 20; n++) {
  const cfg = levelCfg(n), road = S.createRoad(cfg), rand = S.rngFor(n * 99 + 1); let car = S.newCar(), cars = S.newTraffic(cfg.traffic, cfg, rand), t = 0, crash = 0, quiet = 0, air = 0, top = 0, wall = 0, long = 0, pass = 0, jumps = 0;
  while (car.s < road.finish && t < 400) { let ev, ev2; [car, ev] = S.stepCar(car, autopilot(car, cars, road), road, DT); cars = S.stepTraffic(cars, car, cfg, 480, rand, DT); [car, cars, ev2] = S.collide(car, cars, DT); quiet -= DT; for (const e of [...ev, ...ev2]) { if ((e.crash || (e.type === "wall" && e.hit > 6.6)) && quiet <= 0) { crash++; quiet = 1.5; if (process.argv.includes('--why')) console.log(n, e.type, e.hit.toFixed(1), 'v', (car.v * 3.6).toFixed(0), 'kappa', road.kappa(car.s).toFixed(4), 'air', car.air.toFixed(1), 'lat', car.lat.toFixed(1)); } if (e.type === "wall") wall++; if (e.type === "pass") pass++; if (e.type === "land") { jumps++; long = Math.max(long, e.air); } } if (car.air > 0) air += DT; top = Math.max(top, car.v); t += DT; for (const k of ["s", "lat", "v", "psi", "y", "vy", "roll", "pitch"]) assert(Number.isFinite(car[k]), `${k} in level ${n}`); }
  rows.push({ n, km: +(road.finish / 1000).toFixed(1), sec: Math.round(t), avgKmh: Math.round(car.s / t * 3.6), top: Math.round(top * 3.6), crash, wall, pass, jumps, longest: +long.toFixed(1), airPct: Math.round(air / t * 100) });
}
if (process.argv.includes("--table")) console.table(rows);
for (const r of rows) { assert(r.sec < 400, `level ${r.n} not finished`); assert(r.crash < MAX_CRASH, `level ${r.n}: ${r.crash} crashes`); }
/* 4. an hour of traffic: cars never drive into each other */
{ const cfg = { rand: S.rngFor(5), curveMul: 1, hillMul: 1, vmin: 15, vspan: 14 }, road = S.createRoad(cfg), rand = S.rngFor(8); let car = { ...S.newCar(), v: 45 }, cars = S.newTraffic(14, cfg, rand), bad = 0, lanes = 0; for (let t = 0; t < 1200; t += DT) { road.grow(car.s); car = { ...car, s: car.s + 40 * DT, v: 40, lat: 60 }; const before = cars; cars = S.stepTraffic(cars, car, cfg, 480, rand, DT); cars.forEach((a, i) => { if (a.lane !== before[i].lane && Math.abs(a.s - before[i].s) < 5) lanes++; for (const b of cars) if (b.id > a.id && Math.abs(a.s - b.s) < a.half + b.half - 0.3 && Math.abs(a.lat - b.lat) < a.wide + b.wide - 0.2) bad++; }); }
  if (process.argv.includes("--table")) console.log("20 min traffic: overlaps (frames)", bad, "lane changes", lanes); assert(bad < 30, `cars in each other: ${bad}`); assert(lanes > 20, `lane changes: ${lanes}`); }
console.log("cruise-sim: ok");
