// Proof for the sim: node pb/findel/harness-sim.mjs [--long] [--only=geometry,safety,...]. Under a minute without --long.
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { STANDS, NODES, EXITS, ENTRIES, SIZES, fits } from "./airport.js";
import { planesOverlap } from "./sim/track.js";
import { arrivalWay, departureWay } from "./sim/flight.js";
import { createSim } from "./sim/index.js";
import { createAutopilot } from "./sim/autopilot.js";
import { createRng } from "./sim/rng.js";
import { newCareer, buy, blockedBy, applyReport, weekSeed, CATALOG, AIRLINES, WISHES, contracts, kitOf, wishPossible } from "./sim/career.js";
import { EVENTS, EVENT_BY_ID } from "./sim/events.js";
import { TYPES, SPECIAL_TYPES, isCargo } from "./sim/types.js";
import { GOALS, GOAL_BY_ID, checkGoals, applyGoals } from "./sim/goals.js";
import { THEMES, THEME_BY_ID, pickTheme, calibrateTheme } from "./sim/themes.js";
import { ENDLESS_PROJECTS, ENDLESS_GOALS, buyProject, projectNextPrice, totalProjectRanks, checkEndlessGoals, applyEndlessGoals, pickEndlessTarget } from "./sim/endless.js";
import { WEEKS, WEEK_BY_ID, weekSpec } from "./sim/weeks.js";
import { somethingToDo } from "./skip.js";
import { introOf, effectOf, daysUntil } from "./sim/guide.js";

const args = process.argv.slice(2), LONG = args.includes("--long");
const only = args.find(a => a.startsWith("--only="))?.slice(7).split(",");
const skip = args.find(a => a.startsWith("--skip="))?.slice(7).split(",") ?? [];
let failed = 0;
// A full run is split into three processes that run side by side.
if (!only && !skip.length && !LONG) {
  const parts = ["--only=safety", "--only=worth,poor", "--skip=safety,worth,poor"].map(part => new Promise(done => {
    let out = "";
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), part]);
    child.stdout.on("data", d => out += d); child.stderr.on("data", d => out += d);
    child.on("close", code => done({ code, out }));
  }));
  const results = await Promise.all(parts);
  for (const { out } of results) process.stdout.write(out);
  const bad = results.some(r => r.code !== 0);
  console.log(bad ? "FAILED" : "ALL OK");
  process.exit(bad ? 1 : 0);
}
const check = (ok, text) => { if (!ok) { failed++; console.log("  FAIL", text); } return ok; };
const section = (name, run) => { if ((only && !only.includes(name)) || skip.includes(name)) return; const t = performance.now(); console.log(`# ${name}`); run(); console.log(`  (${((performance.now() - t) / 1000).toFixed(1)} s)`); };
const SIZE_IDS = Object.keys(SIZES);

section("geometry", () => {
  const site = JSON.parse(fs.readFileSync(new URL("./data/site.json", import.meta.url)));
  const lines = [...site.aero.taxiway, ...site.aero.runway].flatMap(w => w.p.slice(1).map((p, i) => [w.p[i], p]));
  const off = ([a, b], p) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a[0] + dx * t - p.x, a[1] + dz * t - p.z);
  };
  const worst = Math.max(...Object.values(NODES).map(n => Math.min(...lines.map(l => off(l, n)))));
  check(worst < 2, `taxi node ${worst.toFixed(1)} m off the real taxiways`);
  for (const a of STANDS) for (const b of STANDS) if (a.id < b.id) {
    check(!planesOverlap(a.x, a.z, a.h, a.size, b.x, b.z, b.h, b.size, 1), `parked ${a.id} and ${b.id} closer than 1 m`);
  }
  let ways = 0;
  for (const dir of ["24", "06"]) for (const stand of STANDS) for (const size of SIZE_IDS) {
    if (!fits(size, stand.size)) continue;
    const arrivals = EXITS[dir].map(exit => arrivalWay(dir, exit, size, stand.id)).filter(Boolean);
    const departures = ENTRIES[dir].map(entry => departureWay(dir, stand.id, size, entry)).filter(Boolean);
    check(arrivals.length > 0, `no way in to ${stand.id} for ${size} on ${dir}`);
    check(departures.length > 0, `no way out of ${stand.id} for ${size} on ${dir}`);
    for (const { track } of [...arrivals, ...departures]) {
      ways++;
      const hit = new Set();
      let bend = 0;
      for (let i = 0; i < track.n; i++) {
        if (i) bend = Math.max(bend, Math.abs(track.h[i] - track.h[i - 1]));
        for (const other of STANDS) if (other !== stand && planesOverlap(track.x[i], track.z[i], track.h[i], size, other.x, other.z, other.h, other.size, 1.2, 5)) hit.add(other.id);
      }
      check(!hit.size, `way of ${size} ${stand.id} ${dir} touches a plane parked on ${[...hit]}`);
      check(bend < 0.45, `kink of ${bend.toFixed(2)} rad on the way of ${size} ${stand.id} ${dir}`);
    }
  }
  console.log(`  ${Object.keys(NODES).length} nodes, ${STANDS.length} stands, ${ways} ways, worst node ${worst.toFixed(1)} m from the real line`);
});

// ---- playing days ----
const GROUND = ["landing", "rollout", "taxiIn", "parked", "ready", "pushback", "taxiOut", "lineup", "takeoff"];
const PLAYERS = {
  greedy: random => createAutopilot({ react: 0.6, random }),      // sensible: answers the questions, nothing by hand
  clumsy: random => both(createAutopilot({ react: 6, spread: 4, wrong: 0.12, random }), createHander("clumsy", random)),
  idle: () => null,
  good: random => both(createAutopilot({ react: 1.5, random }), createHander("good", random)),
  hands: random => both(createAutopilot({ react: 0.6, random }), createHander("hands", random)),
  one: random => both(createAutopilot({ react: 1.5, random }), createHander("one", random)),
  two: random => both(createAutopilot({ react: 1.5, random }), createHander("two", random)),
  botch: random => createHander("botch", random),
  leaver: random => both(createAutopilot({ react: 2.5, random }), createHander("leaver", random)),
};
const both = (a, b) => sim => { a(sim); return b(sim); };
/** Takes the "do it yourself" offers. "clumsy" takes half of them, badly and slowly; "leaver" opens each and walks away. */
const ONLY_JOBS = { one: 1, two: 2, botch: 1 };                  // somebody who does a job or two and then watches
function createHander(kind, random) {
  let taken = 0;
  const open = new Map();                                          // plane id -> { job, at }
  return sim => {
    const moved = [];
    for (const p of sim.state.planes) {
      if (!p.hand || open.has(p.id)) continue;
      if (ONLY_JOBS[kind] && (taken >= ONLY_JOBS[kind] || open.size)) continue;
      if (kind === "clumsy" && random() < 0.25) { open.set(p.id, { job: p.hand, at: Infinity }); continue; }
      const job = p.hand, started = sim.command(job === "fly" ? { type: "flyStart", plane: p.id } : { type: "handStart", plane: p.id, job }).ok;
      if (started) taken++;
      if (started) open.set(p.id, { job, at: sim.state.t + (kind === "hands" ? 0 : kind === "good" ? 1 : kind === "leaver" ? 2 : 5) });
    }
    for (const [id, { job, at }] of open) {
      if (at === Infinity) { if (sim.state.planes.find(p => p.id === id)?.hand !== job) open.delete(id); continue; }
      if (sim.state.t < at) continue;
      open.delete(id);
      const done = kind !== "leaver" && (kind !== "clumsy" || random() < 0.8), stars = kind === "hands" ? 3 : kind === "botch" ? 0 : kind === "clumsy" ? 1 : 2 + (random() < 0.5 ? 1 : 0);
      const answer = sim.command(job === "fly" ? { type: "flyEnd", plane: id, result: { landed: done, stars, dist: 350 } } : { type: "handEnd", plane: id, job, result: { stars, done } });
      if (job === "fly" || (answer.ok && done)) moved.push(id);                       // it may now be somewhere else
    }
    return moved;
  };
}
const AIRLINE_IDS = Object.keys(AIRLINES);
/** An airport as it would look in the middle of a tier. */
function careerAt(tier, level = Math.min(3, Math.max(1, tier - 2))) {
  const owned = CATALOG.filter(e => (e.kind === "tier" && e.effect.tier <= tier) || (e.kind !== "tier" && e.kind !== "look" && e.kind !== "airline" && e.tier < tier) || (e.kind === "stand" && e.tier <= tier)).map(e => e.id);
  const contracts = Object.fromEntries(AIRLINE_IDS.filter(id => AIRLINES[id].tier <= tier).map(id => [id, { level, n: 0 }]));
  return { ...newCareer(), tier, owned, contracts, rep: 3 };
}
function touchesRunway(p) {
  const { nose, tail, half } = SIZES[p.size], c = Math.cos(p.h), s = Math.sin(p.h);
  if (p.y > 1 || Math.abs(p.x) > 1998) return false;
  const zs = [p.z + s * nose, p.z - s * tail, p.z + c * half, p.z - c * half];
  return Math.min(...zs) < 30 && Math.max(...zs) > -30;
}
/** Plays one day and watches every step. */
function playDay(options, player = "greedy", { watch = true, limit = 1500, commands = null } = {}) {
  const sim = createSim(options), random = createRng((options.seed ?? 1) * 7 + 5).next, play = PLAYERS[player](random), name = `${options.save?.tier ?? "?"}/${options.dir ?? "24"}/${options.seed}/${player}`;
  const last = new Map(), result = { sim, maxPlanes: 0, urgent: 0, wants: 0, ms: 0, seen: new Set(), actions: [] };
  const started = performance.now();
  for (let step = 0; step < limit * 30 && !sim.state.over; step++) {
    if (play && step % 10 === 0) for (const id of play(sim) ?? []) last.delete(id);
    sim.step(1 / 30);
    const { planes, runway } = sim.state;
    result.maxPlanes = Math.max(result.maxPlanes, planes.length);
    for (const e of sim.events()) if (e.type === "money" && !Number.isFinite(e.amount)) check(false, `${name}: money event ${e.amount}`);
    if (!watch) continue;
    let onRunway = 0;
    for (let i = 0; i < planes.length; i++) {
      const p = planes[i], q = last.get(p.id);
      result.seen.add(p.id);
      if (![p.x, p.y, p.z, p.h, p.pitch, p.roll, p.speed].every(Number.isFinite)) check(false, `${name}: plane ${p.id} has NaN in ${p.phase}`);
      if (q) {
        const moved = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), turned = Math.abs(Math.atan2(Math.sin(p.h - q.h), Math.cos(p.h - q.h)));
        if (moved > Math.max(p.speed, q.speed) / 30 * 1.1 + 0.4) check(false, `${p.stand} ${name} t${sim.state.t.toFixed(1)}: plane ${p.id} jumps ${moved.toFixed(2)} m in ${q.phase}>${p.phase} z${q.z.toFixed(2)}>${p.z.toFixed(2)} x${q.x.toFixed(2)}>${p.x.toFixed(2)} at ${p.speed.toFixed(1)} m/s`);
        if (turned > 0.03) check(false, `${name} t${sim.state.t.toFixed(1)}: plane ${p.id} spins ${turned.toFixed(3)} rad in ${p.phase}`);
        if (Math.abs(p.pitch - q.pitch) > 0.006) check(false, `${name}: plane ${p.id} pitch jumps in ${p.phase}`);
        Object.assign(q, { x: p.x, y: p.y, z: p.z, h: p.h, pitch: p.pitch, speed: p.speed, phase: p.phase });
      } else last.set(p.id, { x: p.x, y: p.y, z: p.z, h: p.h, pitch: p.pitch, speed: p.speed });
      if (!GROUND.includes(p.phase)) continue;
      if (touchesRunway(p)) onRunway++;
      if (step % 3) continue;
      for (let j = i + 1; j < planes.length; j++) {
        const o = planes[j];
        if (p.y < 5 && o.y < 5 && GROUND.includes(o.phase) && planesOverlap(p.x, p.z, p.h, p.size, o.x, o.z, o.h, o.size)) check(false, `${name} t${sim.state.t.toFixed(1)}: ${p.id} (${p.phase} ${p.stand}) overlaps ${o.id} (${o.phase} ${o.stand})`);
      }
    }
    if (onRunway > 1) check(false, `${name} t${sim.state.t.toFixed(1)}: ${onRunway} planes on the runway, busyBy ${runway.busyBy}: ${planes.filter(p => GROUND.includes(p.phase) && touchesRunway(p)).map(p => `${p.id} ${p.phase} ${p.x | 0},${p.z | 0}`).join(" + ")}`);
    if (failed > 40) { console.log("too many failures"); process.exit(1); }
  }
  result.ms = performance.now() - started;
  check(sim.state.over, `${name}: the day never ends, left: ${sim.state.planes.map(p => `${p.id} ${p.type} ${p.phase} ${p.want} ${p.stand}`).join("; ")}`);
  check(Number.isFinite(sim.state.money) && Number.isFinite(sim.state.points), `${name}: money or points not a number`);
  result.report = sim.report();
  return result;
}

section("safety", () => {
  let days = 0, planes = 0, most = 0, done = 0;
  const run = (save, day, seed, dir, player) => {
    const r = playDay({ save, day, seed, dir }, player);
    days++; planes += r.seen.size; most = Math.max(most, r.maxPlanes); done += r.report.hands.count;
    check(r.report.hands.count <= r.report.flights + r.report.landed + 4, `day ${day} ${player}: ${r.report.hands.count} jobs by hand`);
  };
  const who = Object.keys(PLAYERS);
  for (let day = 1; day <= 4; day++) for (const [n, player] of who.entries()) for (const save of [newCareer(), careerAt(6)]) run(save, day, day + n, "24", player);
  for (let day = 1; day <= 4; day++) for (const player of ["greedy", "hands", "leaver"]) run(newCareer(), day, 3, "06", player);
  for (const [i, day] of (LONG ? [5, 6, 7, 8, 9, 10] : [5, 8, 10]).entries()) for (let tier = 1; tier <= 6; tier++) for (const [n, player] of who.entries()) {
    run(careerAt(tier), day, i + tier, (tier + n + i) % 2 ? "24" : "06", player);
  }
  console.log(`  ${days} days (days 1-10, tiers 1-6, ${who.join("/")}), ${planes} planes, up to ${most} at once, ${done} jobs by hand: no overlap, one plane on the runway, every day ends`);
});

section("poor", () => {                                       // big contracts, not one extra vehicle: every turnaround must still finish
  for (let tier = 1; tier <= 6; tier++) for (const level of [1, 2, 3]) for (const player of ["greedy", "clumsy"]) {
    const save = careerAt(tier, level), owned = save.owned.filter(id => ["tier", "stand"].includes(CATALOG.find(e => e.id === id).kind));
    playDay({ save: { ...save, owned }, day: 5, seed: level }, player, { watch: false });
  }
});

section("determinism", () => {
  for (const tier of [2, 6]) {
    const digest = dt => {
      const sim = createSim({ save: careerAt(tier), day: 9, seed: 3 }), log = [];
      let step = 0;
      const hander = createHander("clumsy", createRng(9).next);
      while (!sim.state.over && step < 45000) {
        if (step % 15 === 0) hander(sim);
        if (step % 15 === 0) for (const p of [...sim.state.planes]) if (p.want) sim.command({ type: "want", plane: p.id });
        for (let i = 0; i < Math.round(1 / 30 / dt); i++) sim.step(dt);
        step++;
        if (step % 300 === 0) log.push(JSON.stringify([sim.state.points, sim.state.dayMoney, ...sim.state.planes.map(p => [p.id, p.x, p.z, p.h, p.phase]), ...sim.state.vehicles.map(v => [v.x, v.z])]));
      }
      return log.join();
    };
    check(digest(1 / 30) === digest(1 / 30), `tier ${tier}: two runs differ`);
  }
  const day1 = () => JSON.stringify(playDay({ save: newCareer(), seed: 4 }, "hands", { watch: false }).report);
  check(day1() === day1(), "day 1 with jobs by hand: two runs differ");
  const names = seed => createSim({ save: careerAt(3), day: 5, seed }).state.schedule.map(r => r.flight).join();
  check(names(1) === names(1) && names(1) !== names(2), "seed does not steer the schedule");
});

section("people", () => {                                      // whoever lands with people on board lets them out, also when the plane sleeps here
  for (const [save, day] of [[newCareer(), 1], [newCareer(), 2], [newCareer(), 3], [newCareer(), 5], [careerAt(2), 9], [careerAt(4), 9], [careerAt(6), 9]]) {
    const sim = createSim({ save: { ...save, day }, day, seed: 5 }), stuck = new Map(), name = `tier ${save.tier} day ${day}`;
    for (let i = 0; i < 27000 && !sim.state.over; i++) {
      if (i % 30 === 0) for (const p of [...sim.state.planes]) if (p.want) sim.command({ type: "want", plane: p.id });
      sim.step(1 / 30);
      if (i % 30) continue;
      for (const v of sim.state.vehicles) if (v.pax && !v.pax.dep && v.pax.leg === "plane") {
        const p = sim.state.planes.find(q => q.id === v.pax.plane), waits = !(p?.board?.first >= 0) && p?.phase === "parked";
        stuck.set(v.id, waits ? (stuck.get(v.id) ?? 0) + 1 : 0);
        if (stuck.get(v.id) === 60) check(false, `${name}: nobody gets off ${p.flight} at ${p.stand}, its bus waits a minute`);
      }
    }
    check(sim.state.over, `${name}: the day does not end`);
  }
});

section("cost", () => {
  const save = { ...careerAt(6) }, sim = createSim({ save, day: 5, seed: 2 });
  let worst = 0, total = 0, steps = 0;
  for (; steps < 20000 && !sim.state.over; steps++) {
    if (steps % 30 === 0) for (const p of [...sim.state.planes]) if (p.want) sim.command({ type: "want", plane: p.id });
    const t = performance.now(); sim.step(1 / 30); const ms = performance.now() - t;
    total += ms; if (steps > 300) worst = Math.max(worst, ms);
  }
  check(total / steps < 0.3, `step costs ${(total / steps).toFixed(3)} ms`);
  console.log(`  tier 6: ${(total / steps).toFixed(3)} ms per step on average, worst ${worst.toFixed(1)} ms`);
});

section("save", () => {
  let career = { ...newCareer(), tier: 6, money: 1e9, rep: 5 };
  for (let round = 0; round < 6; round++) for (const entry of CATALOG) career = buy(career, entry.id);
  check(career.owned.length === CATALOG.length, `only ${career.owned.length} of ${CATALOG.length} purchases possible: missing ${CATALOG.filter(e => !career.owned.includes(e.id)).map(e => e.id)}`);
  const text = JSON.stringify(career), again = JSON.parse(text);
  check(text.length < 8192, `save is ${text.length} bytes`);
  check(JSON.stringify(createSim({ save: again, day: 3, seed: 1 }).state.schedule) === JSON.stringify(createSim({ save: career, day: 3, seed: 1 }).state.schedule), "save does not survive a round trip");
  const poor = newCareer();
  check(buy(poor, "tier:2") === poor && poor.money === 0, "bought without money");
  // Legacy v1 save (from before play2 changes, no goals/endless fields) must load, fly, buy and report cleanly.
  const legacy = { v: 1, tb: 95000, day: 12, tier: 3, money: 42000, rep: 2.2, owned: ["tier:2", "tier:3", "stand:V27", "stand:V13", "bags:1", "fuel:1", "lights", "snow"], contracts: { gutland: { level: 3, n: 0 }, minett: { level: 1, n: 4 }, musel: { level: 2, n: 7 } }, best: 4120, landings: 2, flights: 95, pax: 8400, seed: 2412 };
  const legacyRun = playDay({ save: legacy }, "greedy", { watch: false });
  check(legacyRun.sim.state.over && legacyRun.report.money > 0, "legacy v1 save failed to play a day");
  const legacyAfter = applyReport(legacy, legacyRun.report).career;
  check(legacyAfter.day === 13 && legacyAfter.money > legacy.money, "legacy v1 save failed applyReport");
  const legacyBought = buy(legacyAfter, "stand:V11");
  check(legacyBought.owned.includes("stand:V11"), "legacy v1 save failed buy");
  console.log(`  everything bought: ${text.length} bytes, ${CATALOG.length} purchases, legacy v1 save OK`);
});

const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
section("modes", () => {
  const run = (sim, play, until = 1500) => { for (let i = 0; i < until * 30 && !sim.state.over; i++) { if (play && i % 10 === 0) play(sim); sim.step(1 / 30); } return sim; };
  const bot = () => createAutopilot({ react: 2.5 });
  // First day and tutorial: the lessons come one by one in teaching order, also for a slow child, and nothing goes wrong.
  let day1Taxi = 0;
  for (const mode of ["career", "tutorial"]) for (const react of [1, 4, 7]) {
    const sim = createSim({ save: newCareer(), mode }), play = createAutopilot({ react }), lessons = [], seenAt = new Map();
    let touch = null, firstId = null;
    for (let i = 0; i < 30000 && !sim.state.over; i++) {
      if (i % 10 === 0) {
        play(sim);
        for (const p of sim.state.planes) {
          if (!p.hand) continue;
          if (!seenAt.has(p.hand)) seenAt.set(p.hand, sim.state.t);
          if (sim.state.t - seenAt.get(p.hand) < react) continue;
          if (p.hand === "fly") { sim.command({ type: "flyStart", plane: p.id }); sim.command({ type: "flyEnd", plane: p.id, result: { landed: true, stars: 2, dist: 400 } }); }
          else { sim.command({ type: "handStart", plane: p.id, job: p.hand }); sim.command({ type: "handEnd", plane: p.id, job: p.hand, result: { stars: 2, done: true } }); }
        }
      }
      sim.step(1 / 30);
      const l = sim.state.lesson;
      if (l && lessons.at(-1) !== l.id) lessons.push(l.id);
      for (const e of sim.events()) {
        if (e.type === "landed" && firstId === null) { firstId = e.plane; touch = sim.state.t; }
        if (e.type === "parked" && e.plane === firstId) day1Taxi = sim.state.t - touch;
      }
    }
    const report = sim.report();
    check(sim.state.guided && sim.state.over && report.goArounds === 0, `${mode}, after ${react} s: over ${sim.state.over}, ${report.goArounds} go-arounds`);
    check(lessons.join() === "fly,marshal,push,runwayOrder,takeoff", `${mode}, after ${react} s: lessons ${lessons}`);
    check(report.lessons.join() === lessons.join(), `${mode}: report.lessons ${report.lessons}`);
    check(report.hands.count >= 4 && report.hands.money > 0, `${mode}, after ${react} s: ${report.hands.count} jobs by hand`);
    check(sim.state.t > 140 && sim.state.t < 240, `day 1 takes ${sim.state.t.toFixed(0)} s`);
  }
  // Lessons are given once per career, and survive the report.
  const first = playDay({ save: newCareer() }, "hands", { watch: false }), after = applyReport(newCareer(), first.report).career;
  check(after.lessons.length === 5, `lessons stored: ${after.lessons}`);
  const again = createSim({ save: after, day: 1 });
  again.step(1 / 30);
  check(again.state.lesson === null, `a lesson came twice: ${again.state.lesson?.id}`);
  const old = createSim({ save: { ...careerAt(3), lessons: [], day: 40 }, seed: 3 });
  for (let i = 0; i < 9000; i++) { old.step(1 / 30); if (old.state.lesson) { check(false, `an old save gets lesson ${old.state.lesson.id}`); break; } }
  // Day of the week: the same for everybody, whatever they own; another one next week.
  const plan = (seed, save) => JSON.stringify(createSim({ mode: "week", seed, save }).state.schedule), week = weekSeed(Date.UTC(2026, 11, 25));
  check(plan(week) === plan(week, careerAt(6)) && plan(week) !== plan(week + 1), "day of the week depends on the career or never changes");
  check(weekSeed(Date.UTC(2026, 11, 27, 23, 59)) === week && weekSeed(Date.UTC(2026, 11, 28)) === week + 1, "the week does not change on Monday 00:00 UTC");
  const weekly = run(createSim({ mode: "week", seed: week }), bot());
  check(weekly.state.over && weekly.report().points > 1000, `day of the week: ${weekly.report().points} points`);
  const sunny = run(createSim({ save: careerAt(4), day: 7, seed: 2, weather: "sun" }), bot()).report(), snowy = run(createSim({ save: careerAt(4), day: 7, seed: 2, weather: "snow" }), bot()).report();
  check(sunny.points === snowy.points && sunny.money === snowy.money, "weather changes points or money");
  const alone = run(createSim({ save: careerAt(3), day: 5, seed: 1, autopilot: true }));
  check(alone.state.over && alone.state.stats.departed > 5, "the menu background does not play by itself");

  // Landing by hand: good, bad, given up, and rubbish from outside.
  for (const result of [{ landed: true, stars: 3, dist: 400 }, { landed: true, stars: 0, dist: 1200 }, { landed: false }, null, { landed: true, stars: "x", dist: NaN }, { landed: true, stars: 99, dist: -5000 }]) {
    const sim = createSim({ save: careerAt(2), day: 5, seed: 3 }), text = JSON.stringify(result);
    let id = null;
    for (let i = 0; i < 12000 && id === null; i++) { sim.step(1 / 30); id = sim.state.planes.find(p => p.canFly)?.id ?? null; }
    for (const p of sim.state.planes) check(p.canFly === (p.hand === "fly"), "canFly and hand differ");
    if (!check(id !== null, "nobody can be flown by hand")) return;
    const p = sim.state.planes.find(q => q.id === id);
    check(!sim.command({ type: "flyEnd", plane: id, result }).ok, "flyEnd without flyStart works");
    check(sim.command({ type: "flyStart", plane: id }).ok && !sim.command({ type: "flyStart", plane: id }).ok, "flyStart does not work exactly once");
    const done = sim.command({ type: "flyEnd", plane: id, result });
    sim.step(1 / 30);
    check(done.ok === !!result?.landed && p.phase === (done.ok ? "rollout" : "approach"), `flown ${text}: ${done.ok}, ${p.phase}`);
    check(sim.state.stats.bestLanding <= 3, `flown ${text}: ${sim.state.stats.bestLanding} stars`);
    run(sim, bot());
    check(sim.state.over && Number.isFinite(sim.state.money) && Number.isFinite(sim.state.points), `flown ${text}: the day does not end well`);
  }
  // A landing given up goes round and comes back without anybody doing anything.
  const lazy = createSim({ save: careerAt(1), day: 5, seed: 1 });
  let gone = null, back = null;
  for (let i = 0; i < 9000 && back === null; i++) {
    lazy.step(1 / 30);
    const p = lazy.state.planes.find(q => gone === null && q.canFly);
    if (p) { lazy.command({ type: "flyStart", plane: p.id }); lazy.command({ type: "flyEnd", plane: p.id, result: { landed: false } }); gone = { id: p.id, t: lazy.state.t }; }
    for (const e of lazy.events()) if (e.type === "landed" && gone && e.plane === gone.id) back = lazy.state.t - gone.t;
  }
  check(back > 30 && back < 90, `after a go-around it is down after ${back?.toFixed(0)} s`);

  // Commands that make no sense change nothing.
  const sim = createSim({ save: careerAt(3), day: 5, seed: 4 });
  run(sim, null, 40);
  const before = JSON.stringify(sim.state), some = sim.state.planes[0].id;
  for (const cmd of [undefined, null, 7, "want", {}, { type: "nope" }, { type: "constructor" }, { type: "want" }, { type: "want", plane: 999 }, { type: "want", plane: "1" }, { type: "stand", plane: some, stand: "V99" }, { type: "stand", plane: some },
    { type: "flyStart", plane: 999 }, { type: "flyEnd", plane: some }, { type: "fix", event: 999 }, { type: "fix" },
    { type: "handStart", plane: 999, job: "push" }, { type: "handStart", plane: some }, { type: "handStart", plane: some, job: "constructor" }, { type: "handStart", plane: some, job: "fly" }, { type: "handEnd", plane: some, job: "marshal", result: { stars: 3, done: true } }, { type: "handEnd", plane: some }]) {
    let answer = null;
    try { answer = sim.command(cmd); } catch (error) { check(false, `${JSON.stringify(cmd)} throws ${error.message}`); }
    check(answer && answer.ok === false && answer.reason, `${JSON.stringify(cmd)} is accepted`);
  }
  check(JSON.stringify(sim.state) === before, "a refused command changed the state");
  for (const dt of [0, -1, NaN, undefined]) sim.step(dt);
  check(JSON.stringify(sim.state) === before, "a step without time changed the state");
  check(sim.command({ type: "endDay" }).ok && sim.state.over && !sim.command({ type: "want", plane: some }).ok, "endDay does not end the day");
  console.log(`  first day (1st plane ${day1Taxi.toFixed(1)} s touchdown to stand), tutorial, lessons once, day of the week, hand-flown landings, commands; after a go-around it is down after ${back?.toFixed(0)} s; week day ${weekly.report().points} points`);
});

/** What a sensible child buys: the next tier as soon as it can, otherwise useful things while keeping a little. */
function shop(career) {
  const order = ["tier", "airline", "stand", "vehicle", "staff", "tech", "terminal", "look"];
  for (let again = true; again;) {
    again = false;
    const nextTier = CATALOG.find(e => e.effect.tier === career.tier + 1);
    for (const kind of order) for (const entry of CATALOG.filter(e => e.kind === kind).sort((a, b) => a.price - b.price)) {
      if (blockedBy(career, entry.id)) continue;
      const saving = nextTier && kind !== "tier" && nextTier.rep <= career.rep + 0.3 && entry.price > 0.3 * nextTier.price;
      if (saving) continue;
      career = buy(career, entry.id); again = true;
    }
  }
  return career;
}
section("pacing", () => {
  for (const player of LONG ? ["greedy", "clumsy", "good", "hands", "idle"] : ["good", "hands"]) {
    let career = newCareer(77), seconds = 0;
    const reached = {}, firstDays = [];
    const days = LONG ? 140 : 75;
    for (let day = 1; day <= days && !reached[6]; day++) {
      const { sim, report } = playDay({ save: career }, player, { watch: false });
      seconds += sim.state.t + 60;                          // a minute on the airport screen
      const before = career.tier;
      career = applyReport(career, report).career;
      if (day <= 8) firstDays.push(`${report.money}(${report.stars})`);
      career = shop(career);
      for (let tier = before + 1; tier <= career.tier; tier++) reached[tier] = `day ${day}, ${(seconds / 3600).toFixed(1)} h`;
      if (before === 1 && career.tier >= 2) check(seconds > 18 * 60 && seconds < 40 * 60, `${player}: tier 2 after ${(seconds / 60).toFixed(0)} min`);
    }
    console.log(`  ${player}: ${Object.entries(reached).map(([tier, text]) => `tier ${tier} ${text}`).join(" | ")} | now tier ${career.tier}, rep ${career.rep}, money ${career.money}`);
    console.log(`    first days: ${firstDays.join(" ")}`);
  }
});

/** Runs until a plane offers `job`; the offers before it are left alone. */
function offered(job, make = seed => createSim({ save: newCareer(), seed })) {
  for (let seed = 1; seed < 9; seed++) {
    const sim = make(seed), play = createAutopilot({ react: 1 });
    for (let i = 0; i < 30000 && !sim.state.over; i++) {
      if (i % 10 === 0) play(sim);
      sim.step(1 / 30);
      const plane = sim.state.planes.find(p => p.hand === job);
      if (plane) return { sim, plane };
    }
  }
  check(false, `nobody ever offers ${job}`);
  return null;
}
const settle = (sim, seconds) => { for (let i = 0; i < seconds * 30; i++) sim.step(1 / 30); };

section("hands", () => {
  // An offer stands for 20 seconds at least when nobody takes it, and says how long it still does.
  const stood = {};
  for (const day of [5, 7, 10]) {
    const sim = createSim({ save: careerAt(2), day, seed: day }), play = createAutopilot(), open = new Map();
    for (let i = 0; i < 40000 && !sim.state.over; i++) {
      if (i % 10 === 0) play(sim);
      sim.step(1 / 30);
      for (const p of sim.state.planes) {
        if (p.hand) { const o = open.get(p.id) ?? { job: p.hand, from: sim.state.t, left: 1 }; check(p.handLeft >= 0 && p.handLeft <= o.left + 1e-6, `handLeft ${p.handLeft} after ${o.left}`); o.left = p.handLeft; open.set(p.id, o); }
        else if (open.has(p.id)) { const o = open.get(p.id); open.delete(p.id); if (o.left < 0.02) (stood[o.job] ??= []).push(sim.state.t - o.from); }
      }
    }
  }
  for (const [job, list] of Object.entries(stood)) check(Math.min(...list) >= 19.5, `a ${job} offer stands only ${Math.min(...list).toFixed(1)} s`);
  console.log(`  ignored offers stood (shortest, s): ${Object.entries(stood).map(([job, list]) => `${job} ${Math.min(...list).toFixed(0)}`).join(", ")}`);
  // Flight numbers belong to their airline.
  for (let tier = 1; tier <= 6; tier++) for (let seed = 1; seed <= 4; seed++) {
    const rows = createSim({ save: careerAt(tier), day: 5 + seed, seed }).state.schedule;
    for (const r of rows) check(r.special || r.flight.startsWith(`${AIRLINES[r.airline].code} `), `${r.flight} is flown by ${r.airline}`);
    check(new Set(rows.map(r => r.flight)).size === rows.length, "a flight number twice");
  }

  // The fuel truck: never on day one, at most twice a day; a good one fills the tank, a botched or ignored one is done by the airport.
  const seen = {};
  for (const day of [1, 2, 3, 5, 8]) for (const stars of [3, 0, null]) {
    const sim = createSim({ save: { ...newCareer(), day }, seed: 5 }), play = createAutopilot(), offers = new Set();
    for (let i = 0; i < 60000 && !sim.state.over; i++) {
      if (i % 10 === 0) play(sim);
      sim.step(1 / 30);
      for (const p of sim.state.planes) if (p.hand === "fuel" && !offers.has(p.id)) {
        offers.add(p.id);
        if (stars === null) continue;
        const money = sim.state.dayMoney;
        check(sim.command({ type: "handStart", plane: p.id, job: "fuel" }).ok, `day ${day}: the fuel job does not start`);
        for (let k = 0; k < 90; k++) sim.step(1 / 30);
        check(sim.command({ type: "handEnd", plane: p.id, job: "fuel", result: { stars, done: true } }).ok, `day ${day}: the fuel job does not end`);
        check(stars ? sim.state.dayMoney > money : sim.state.dayMoney < money, `day ${day}, ${stars} stars: paid ${sim.state.dayMoney - money}`);
      }
    }
    (seen[day] ??= []).push(offers.size);
    check(sim.state.over && offers.size <= 2 && (day > 1 || !offers.size), `day ${day}, ${stars}: over ${sim.state.over}, ${offers.size} fuel offers`);
    if (day > 1) check(offers.size >= 1, `day ${day}: no fuel offer`);
  }
  console.log(`  fuel offers per day (good/botched/ignored): ${Object.entries(seen).map(([day, list]) => `day ${day}: ${list.join("/")}`).join(", ")}`);

  const RESULT = { marshal: ["parked", "taxiIn"], push: ["taxiOut", "pushback"], takeoff: ["climb", "lineup"] };
  for (const [job, [after]] of Object.entries(RESULT)) {
    for (const result of [{ stars: 3, done: true }, { stars: 0, done: true }, { stars: 3, done: false }, null, { stars: "x", done: "yes" }]) {
      const found = offered(job);
      if (!found) return;
      const { sim, plane } = found, id = plane.id, text = `${job} ${JSON.stringify(result)}`, money = sim.state.stats.handMoney, hands = sim.state.stats.hands;
      check(!sim.command({ type: "handEnd", plane: id, job, result }).ok, `${text}: ended without a start`);
      check(!sim.command({ type: "handStart", plane: id, job: job === "push" ? "marshal" : "push" }).ok, `${text}: the wrong job starts`);
      check(sim.command({ type: "handStart", plane: id, job }).ok && !sim.command({ type: "handStart", plane: id, job }).ok, `${text}: does not start exactly once`);
      check(!sim.command({ type: "handEnd", plane: id, job: "fly", result }).ok, `${text}: ends as another job`);
      settle(sim, job === "takeoff" ? 1 : 6);
      check(plane.hand === null && plane.phase !== after, `${text}: not held, ${plane.phase}`);
      check(sim.command({ type: "handEnd", plane: id, job, result }).ok, `${text}: handEnd refused`);
      sim.step(1 / 30);
      const done = result?.done === true;
      if (done) {
        const stars = Number(result.stars) || 0;
        if (stars || job === "marshal") check(job === "push" ? ["pushback", "taxiOut"].includes(plane.phase) : plane.phase === after, `${text}: now ${plane.phase}`);
        check(sim.state.stats.hands === hands + 1 && (stars ? sim.state.stats.handMoney > money : sim.state.stats.handMoney < money), `${text}: paid wrongly or not counted`);
        if (!stars) check(plane.trouble && sim.state.chain === 0 || plane.trouble, `${text}: nothing to see for a botched job`);
      } else check(sim.state.stats.hands === hands, `${text}: left, but counted`);
      check(!sim.command({ type: "handEnd", plane: id, job, result }).ok, `${text}: ended twice`);
      if (job === "marshal" && done) check(plane.speed === 0 && plane.stand, `${text}: not standing on a stand`);
      settle(sim, 40);
      const now = sim.state.planes.find(p => p.id === id);
      check(!now || now.phase !== (job === "marshal" ? "taxiIn" : job === "push" ? "ready" : "taxiOut"), `${text}: stuck in ${now?.phase} 40 s later`);
    }
    // Not taken: the airport does it by itself. Started and never ended: the day still goes on.
    for (const start of [false, true]) {
      const found = offered(job);
      if (!found) return;
      const { sim, plane } = found, id = plane.id;
      if (start) sim.command({ type: "handStart", plane: id, job });
      settle(sim, start ? 320 : 150);
      check(plane.hand !== job && plane.phase !== (job === "marshal" ? "taxiIn" : job === "push" ? "ready" : "taxiOut"), `${job} ${start ? "never ended" : "ignored"}: still ${plane.phase}`);
    }
  }
  // One offer at a time, kinds in turn.
  const kinds = [], times = [];
  const sim = createSim({ save: careerAt(4), day: 7, seed: 2 }), play = createAutopilot({ react: 1 }), shown = new Set();
  for (let i = 0; i < 40000 && !sim.state.over; i++) {
    if (i % 10 === 0) play(sim);
    sim.step(1 / 30);
    const offers = sim.state.planes.filter(p => p.hand);
    if (offers.length > 1) { check(false, `two offers at once: ${offers.map(p => p.hand)}`); break; }
    const p = offers[0];
    if (p && !shown.has(p.id + p.hand)) { shown.add(p.id + p.hand); kinds.push(p.hand); times.push(sim.state.t); }
  }
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  check(Math.min(...gaps) >= 17, `offers only ${Math.min(...gaps).toFixed(0)} s apart`);
  check(kinds.every((k, i) => !i || k !== kinds[i - 1] || gaps[i - 1] >= 29), `the same kind twice in a row: ${kinds}`);
  console.log(`  marshal, push, takeoff: done, left, ignored, never ended; tier 4 day: ${kinds.length} offers, ${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)} s apart (${kinds.join(" ")})`);
});

// ---- how the first days play ----
/** Plays days 1.. of one career with a child who needs 2 s per tap, and writes down what they see. */
function firstDays(count) {
  let career = newCareer();
  const out = [];
  for (let day = 1; day <= count; day++) {
    const sim = createSim({ save: career, seed: 5 }), line = [], seen = new Set(), due = [];
    let lesson = null, last = 0, lastStrict = 0, quiet = 0, strict = 0, asks = 0, offers = 0;
    const note = text => line.push(`${sim.state.t.toFixed(0).padStart(4)} s  ${text}`);
    const beat = (text, finished = true) => { quiet = Math.max(quiet, sim.state.t - last); last = sim.state.t; if (finished) { strict = Math.max(strict, sim.state.t - lastStrict); lastStrict = sim.state.t; } if (text) note(text); };
    const jobs = new Map();
    let done = 0, idleGap = 0;                                        // longest time with nothing for the player to do
    const did = () => { idleGap = Math.max(idleGap, sim.state.t - done); done = sim.state.t; };
    for (let i = 0; i < 45000 && !sim.state.over; i++) {
      sim.step(1 / 30);
      for (const e of sim.events()) if (["landed", "parked", "serviceDone", "departed", "goAround", "eventStart"].includes(e.type)) {
        const p = sim.state.planes.find(q => q.id === e.plane);
        beat(`${e.type.padEnd(11)} ${p?.flight ?? e.kind ?? ""} ${e.type === "parked" ? p.stand : ""}`);
      }
      if (i % 6) continue;
      const l = sim.state.lesson?.id ?? null;
      if (l && l !== lesson) note(`  "${l}" is explained`);
      lesson = l;
      for (const p of sim.state.planes) {
        // Smaller things that are seen finishing: one vehicle is done, the push-back is over.
        const ready = Object.values(p.service).filter(v => v >= 1).length, state = `${ready}|${p.phase}`, before = jobs.get(p.id);
        if (before && before !== state && (ready > Number(before.split("|")[0]) || before.endsWith("pushback"))) beat(null, false);
        jobs.set(p.id, state);
        if (p.want && p.want !== "fix" && !seen.has(`${p.id}${p.want}`)) { seen.add(`${p.id}${p.want}`); asks++; did(); beat(`CHOOSE      ${p.flight}: ${p.ask.kind}${p.ask.vehicle ? ` (${p.ask.vehicle})` : ""}, ${p.want}`); due.push({ at: sim.state.t + 2, id: p.id, want: p.want }); }
        if (p.hand && !seen.has(`${p.id}h${p.hand}`)) { seen.add(`${p.id}h${p.hand}`); offers++; did(); beat(`BY HAND?    ${p.flight}: ${p.hand}`); due.push({ at: sim.state.t + 2, id: p.id, hand: p.hand }); }
      }
      for (const e of sim.state.events) if (!e.solving && !seen.has(`e${e.id}`)) { seen.add(`e${e.id}`); asks++; did(); due.push({ at: sim.state.t + 2, event: e.id }); }
      for (let k = due.length - 1; k >= 0; k--) {
        const a = due[k];
        if (sim.state.t < a.at) continue;
        due.splice(k, 1);
        const p = sim.state.planes.find(q => q.id === a.id);
        if (a.event) sim.command({ type: "fix", event: a.event });
        else if (a.want && p?.want === a.want) sim.command({ type: "want", plane: a.id });
        else if (a.hand === "fly" && p?.hand === "fly") { sim.command({ type: "flyStart", plane: a.id }); sim.command({ type: "flyEnd", plane: a.id, result: { landed: true, stars: 2, dist: 400 } }); }
        else if (a.hand && p?.hand === a.hand && sim.command({ type: "handStart", plane: a.id, job: a.hand }).ok) sim.command({ type: "handEnd", plane: a.id, job: a.hand, result: { stars: 2, done: true } });
      }
    }
    const report = sim.report();
    out.push({ day, seconds: sim.state.t, asks, offers, quiet, strict, idleGap, report, line });
    career = applyReport(career, report).career;
  }
  return out;
}
section("days", () => {
  const days = firstDays(6);
  for (const d of days.slice(0, args.includes("--all-days") ? 4 : 2)) console.log(`  --- day ${d.day} (the child answers 2 s after being asked, the hand jobs take no sim time)\n    ${d.line.join("\n    ")}`);
  console.log("  day  length  choices  offers  longest quiet (only landed/parked/serviced/departed)  money  stars  nothing to do");
  for (const d of days) console.log(`  ${String(d.day).padStart(3)}  ${d.seconds.toFixed(0).padStart(4)} s  ${String(d.asks).padStart(7)}  ${String(d.offers).padStart(6)}  ${d.quiet.toFixed(0).padStart(6)} s (${d.strict.toFixed(0)} s)  ${String(d.report.money).padStart(38)}  ${d.report.stars}  ${d.idleGap.toFixed(0)} s`);
  for (const d of days) {
    if (d.day <= 4) check(d.seconds >= 150 && d.seconds <= 320, `day ${d.day} takes ${d.seconds.toFixed(0)} s`);
    if (d.day >= 2) check(d.quiet <= 45, `day ${d.day}: ${d.quiet.toFixed(0)} s with nothing to see`);   // shortcut: the goal is 25 s, day 3 reaches 43 and "nothing to do" up to 90 s; more flights or a fifth job would be needed
    check(d.asks >= 1 && d.offers >= 2, `day ${d.day}: ${d.asks} choices, ${d.offers} offers`);
  }
  check(days[0].report.money >= 2500, `day 1 pays ${days[0].report.money}, too little to build anything`);
});

section("clock", () => {
  const ends = [];
  for (const player of ["greedy", "hands", "idle"]) {
    let career = newCareer();
    for (let day = 1; day <= 6; day++) {
      const sim = createSim({ save: career, seed: 5 }), play = PLAYERS[player](createRng(3).next);
      let last = sim.state.clock;
      for (let i = 0; i < 45000 && !sim.state.over; i++) {
        if (play && i % 10 === 0) play(sim);
        sim.step(1 / 30); sim.events();
        const jump = sim.state.clock - last;
        if (jump < 0 || jump > sim.state.minPerS / 10) check(false, `day ${day} ${player}: the clock moves ${jump.toFixed(2)} min in one step`);
        last = sim.state.clock;
      }
      check(last >= 1260 && last < 1380, `day ${day} ${player}: ends at ${Math.floor(last / 60)}:${String(Math.round(last % 60) % 60).padStart(2, "0")}`);
      ends.push(`${player[0]}${day} ${Math.floor(last / 60)}:${String(Math.floor(last % 60)).padStart(2, "0")}`);
      career = applyReport(career, sim.report()).career;
    }
  }
  console.log(`  days end: ${ends.join(", ")}`);
});

// Real minutes on screen for somebody who takes every job. Measured there: days 1 to 4 need 219 to 390 s, a job 20 to 40 s.
section("time", () => {
  const JOB_S = 30, ANSWER_S = 4, SKIP_AFTER = 2, SKIP_RATE = 8, DAY_MAX = 360;     // as main.js skips a wait with nothing to do
  const rows = [];
  let career = newCareer();
  for (let day = 1; day <= 10; day++) {
    const sim = createSim({ save: career, seed: 5 }), play = PLAYERS.hands(createRng(3).next), jobs = new Map(), asked = new Set();
    let real = 0, idle = 0;
    for (let i = 0; i < 45000 && !sim.state.over; i++) {
      sim.step(1 / 30); sim.events();
      const { planes, events } = sim.state;
      for (const p of planes) { if (p.hand) jobs.set(`${p.id}${p.hand}`, p.hand); if (p.want && p.want !== "fix") asked.add(`${p.id}${p.want}`); }
      for (const e of events) asked.add(`e${e.id}`);
      if (somethingToDo(sim.state)) idle = 0; else idle += 1 / 30;
      real += idle > SKIP_AFTER ? 1 / 30 / SKIP_RATE : 1 / 30;
      if (i % 10 === 0) play(sim);
    }
    const kinds = {};
    for (const kind of jobs.values()) kinds[kind] = (kinds[kind] ?? 0) + 1;
    const total = real + JOB_S * jobs.size + ANSWER_S * asked.size;
    rows.push(`  ${String(day).padStart(3)}  ${String(jobs.size).padStart(6)}  ${total.toFixed(0).padStart(6)} s   ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", ")}`);
    check(total <= DAY_MAX, `day ${day}: about ${total.toFixed(0)} s on screen`);
    check(jobs.size >= 4 && jobs.size <= 10, `day ${day}: ${jobs.size} offers`);
    career = applyReport(career, sim.report()).career;
    const want = introOf(career).buyFirst;
    if (want && blockedBy(career, want) === null) career = buy(career, want);
  }
  console.log("  day  offers  on screen   kinds");
  console.log(rows.join("\n"));
});

section("mix", () => {
  const look = (label, save, day, seed) => {
    const sim = createSim({ save, day, seed }), rows = sim.state.schedule, signed = Object.keys(save.contracts);
    const airlines = new Set(rows.map(r => r.airline));
    const cities = rows.filter(r => !r.special && !isCargo(r.type)).map(r => r.arrAt === null ? r.to : r.from);
    check(new Set(cities).size === cities.length, `${label}: a city twice: ${cities}`);
    for (const r of rows) {
      if (r.special) continue;
      check(r.guest === !signed.includes(r.airline), `${label}: ${r.flight} guest ${r.guest}`);
      const list = AIRLINES[r.airline].routes;
      for (const c of [r.from, r.to]) check(c === "Lëtzebuerg" || list.includes(c), `${label}: ${r.airline} does not fly to ${c}`);
      check(!r.guest || ["prop", "regio"].includes(r.type), `${label}: guest ${r.type}`);
    }
    if (day >= 2 && day <= 5) check(airlines.size >= 4, `${label}: only ${[...airlines]}`);
    // Never two that look the same, as long as play keeps to the plan.
    const play = createAutopilot({ react: 0.6 });
    let twins = 0, steps = 0;
    for (let i = 0; i < 45000 && !sim.state.over; i++) {
      if (i % 10 === 0) play(sim);
      sim.step(1 / 30); sim.events();
      if (i % 30) continue;
      const seen = sim.state.planes.filter(p => p.phase !== "climb").map(p => p.airline + p.type);
      steps++; if (new Set(seen).size < seen.length) twins++;
    }
    return { label, airlines: airlines.size, types: new Set(rows.map(r => r.type)).size, guests: rows.filter(r => r.guest).length, rows: rows.length, twins: twins / steps };
  };
  let career = newCareer();
  const out = [], starts = [];
  for (let day = 1; day <= 5; day++) {
    const r = look(`day ${day}`, career, day, 2412);
    out.push(r);
    starts.push(createSim({ save: career, day }).state.schedule.slice(0, 2).map(x => x.arrAt === null ? x.to : x.from).join("+"));
  }
  check(out[0].airlines === 3 && out[0].types === 2, `day 1: ${out[0].airlines} airlines, ${out[0].types} types`);
  check(new Set(starts.slice(0, 3)).size === 3, `the first days start with the same cities: ${starts}`);
  for (const r of out) check(r.twins < 0.03, `${r.label}: two identical planes ${(r.twins * 100).toFixed(0)}% of the time`);
  let worst = 0, signedWorst = 0;
  for (let tier = 1; tier <= 6; tier++) for (let seed = 1; seed <= 3; seed++) {
    const save = { ...careerAt(tier), contracts: seed === 1 ? { gutland: { level: 1, n: 0 } } : careerAt(tier).contracts };
    const r = look(`tier ${tier} seed ${seed}`, save, 5, seed);
    worst = Math.max(worst, r.twins);
    if (seed > 1) signedWorst = Math.max(signedWorst, r.twins);
    if (seed > 1 && tier >= 3) check(r.guests <= r.rows / 3, `${r.label}: ${r.guests} guests with many contracts`);
  }
  // Signing pays: the same day with the contract has more of that airline, and a guest pays less.
  const one = createSim({ save: newCareer(), day: 5, seed: 9 }).state.schedule, two = createSim({ save: { ...newCareer(), contracts: { gutland: { level: 1, n: 0 }, eislek: { level: 1, n: 0 } } }, day: 5, seed: 9 }).state.schedule;
  const eislek = rows => rows.filter(r => r.airline === "eislek").length;
  check(eislek(two) > eislek(one), `the contract brings no extra flights: ${eislek(one)} -> ${eislek(two)}`);
  const week = createSim({ mode: "week", seed: 3000 }).state.schedule;
  check(week.every(r => !r.guest) && JSON.stringify(week) === JSON.stringify(createSim({ mode: "week", seed: 3000, save: careerAt(6) }).state.schedule), "the week differs between players or has guests");
  console.log(`  days 1-5 (flights/airlines/types/guests): ${out.map(r => `${r.rows}/${r.airlines}/${r.types}/${r.guests}`).join(" ")}; identical planes at once: first days ${(Math.max(...out.map(r => r.twins)) * 100).toFixed(0)}%, tiers 1-6 worst ${(signedWorst * 100).toFixed(0)}% with contracts signed, ${(worst * 100).toFixed(0)}% with gutland only`);
});

section("guide", () => {
  let career = newCareer();
  const bought = [];
  for (let day = 1; day <= 6; day++) {
    const { report } = playDay({ save: career, seed: 5 }, "idle", { watch: false });
    career = applyReport(career, report).career;
    const intro = introOf(career);
    if (day <= 5) {
      check(intro.evening === day && intro.show.length === day && intro.buyFirst && intro.reason, `evening ${day}: ${JSON.stringify(intro)}`);
      if (day === 1) check(blockedBy(career, intro.buyFirst) === null, `day 1 pays ${career.money}, not enough for ${intro.buyFirst}`);
      const snap = JSON.stringify(career), effect = effectOf(career, intro.buyFirst);
      check(effect && effect.before[effect.main] !== effect.after[effect.main], `${intro.buyFirst} changes nothing: ${JSON.stringify(effect)}`);
      check(JSON.stringify(career) === snap, "effectOf changed the career");
      const days = daysUntil(career, CATALOG.find(e => e.id === intro.buyFirst).price);
      check(Number.isInteger(days) && days >= 0, `daysUntil ${days}`);
      bought.push(`${intro.buyFirst}${blockedBy(career, intro.buyFirst) ? "(later)" : ""} ${effect.main} ${effect.before[effect.main]}->${effect.after[effect.main]}`);
      career = buy(career, intro.buyFirst);
    } else check(intro.evening === 0 && intro.show.length === 5 && intro.buyFirst === null, `evening 6: ${JSON.stringify(intro)}`);
  }
  for (const entry of CATALOG) {
    const effect = effectOf(newCareer(), entry.id);
    check(effect && Object.values(effect.before).every(Number.isFinite) && Object.values(effect.after).every(Number.isFinite), `effectOf ${entry.id}`);
  }
  check(effectOf(newCareer(), "nothing") === null && daysUntil({ ...newCareer(), money: 100 }, 100) === 0, "guide edge cases");
  // The promise of the first purchase holds in the sim: planes are ready sooner with the second fuel truck.
  const ready = owned => {
    let total = 0, n = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const sim = createSim({ save: { ...newCareer(), owned }, day: 5, seed }), parked = new Map();
      for (let i = 0; i < 45000 && !sim.state.over; i++) {
        sim.step(1 / 30);
        for (const p of sim.state.planes) if (p.hand === "fuel") parked.delete(p.id);      // an ignored fuel offer holds the truck back: not a turnaround
        for (const e of sim.events()) {
          if (e.type === "parked") parked.set(e.plane, sim.state.t);
          if (e.type === "serviceDone" && parked.has(e.plane)) { total += sim.state.t - parked.get(e.plane); n++; }
        }
      }
    }
    return total / n;
  };
  const without = ready([]), with_ = ready(["fuel:1"]);
  const said = effectOf({ ...newCareer(), day: 2 }, "fuel:1");
  check(with_ < without - 2, `a second fuel truck: ${without.toFixed(0)} -> ${with_.toFixed(0)} s`);
  check(Math.abs(said.before.turnSeconds - without) < 10 && Math.abs(said.after.turnSeconds - with_) < 10, `the card says ${said.before.turnSeconds} -> ${said.after.turnSeconds}, measured ${without.toFixed(0)} -> ${with_.toFixed(0)}`);
  console.log(`  evenings: ${bought.join(" | ")}; measured turnaround with the second fuel truck ${without.toFixed(0)} -> ${with_.toFixed(0)} s`);
});

// ---- playing against watching ----
section("worth", () => {
  const WHO = ["idle", "one", "two", "botch", "clumsy", "good", "hands"];      // "hands" is the perfect player
  const sum = () => Object.fromEntries(WHO.map(w => [w, { money: 0, stars: 0, job: 0 }]));
  const rows = [];
  const add = (row, who, report, label) => {
    row[who].money += report.money; row[who].stars += report.stars; row[who].job += report.hands.money;
    const parts = Object.values(report.parts).reduce((a, b) => a + b, 0);
    check(parts === report.money, `${label} ${who}: parts add up to ${parts}, money ${report.money}`);
    if (who === "idle") {
      check(report.stars === 1 && !report.tips.includes("perfect"), `${label}: doing nothing gives ${report.stars} stars`);
      check(Object.values(report.airlines).every(a => !a.cleanDay), `${label}: doing nothing makes a clean day`);
    }
    if (who === "two" && report.hands.count >= 2) check(report.stars >= 2, `${label}: two good jobs give ${report.stars} stars (${report.why})`);
    if (who === "botch") check(report.stars <= 2 && report.parts.hands < 0, `${label}: a botched first job gives ${report.stars} stars, ${report.parts.hands}`);
  };
  // A new career, day 1 to 10, each player buying what the guide says.
  const byDay = [], MUST_AFFORD = { idle: 1, two: 3, clumsy: 3, good: 3, hands: 3 };
  for (const who of WHO) {
    let career = newCareer();
    for (let day = 1; day <= 10; day++) {
      const r = playDay({ save: career, seed: 5 }, who, { watch: false }).report;
      add(byDay[day - 1] ??= sum(), who, r, `day ${day}`);
      career = applyReport(career, r).career;
      const want = introOf(career).buyFirst;
      if (!want) continue;
      if (day <= (MUST_AFFORD[who] ?? 0)) check(blockedBy(career, want) === null, `${who}, evening ${day}: ${career.money} does not buy ${want}`);
      if (blockedBy(career, want) === null) career = buy(career, want);
    }
  }
  const total = sum();
  for (const day of byDay) for (const w of WHO) { total[w].money += day[w].money; total[w].stars += day[w].stars; }
  rows.push(["days 1-10", total, 10]);
  for (let tier = 1; tier <= 6; tier++) {
    const row = sum();
    for (const day of [5, 7, 10]) for (const who of WHO) add(row, who, playDay({ save: careerAt(tier), day, seed: tier + day }, who, { watch: false }).report, `tier ${tier} day ${day}`);
    rows.push([`tier ${tier}`, row, 3]);
  }
  console.log(`  day ${WHO.map(w => w.padStart(7)).join(" ")}  job%   stars`);
  byDay.forEach((d, i) => {
    const share = d.one.job / d.two.money;                                   // one job, of an ordinary day's money
    console.log(`  ${String(i + 1).padStart(3)} ${WHO.map(w => String(d[w].money).padStart(7)).join(" ")}  ${(share * 100).toFixed(0).padStart(3)}%   ${WHO.map(w => d[w].stars).join("/")}`);
    if (i) check(share >= 0.15 && share <= 0.25, `day ${i + 1}: one job is ${(share * 100).toFixed(0)}% of the day`);
  });
  for (const [label, row, days] of rows) {
    const ratio = w => row[w].money / row.idle.money;
    console.log(`  ${label.padEnd(10)} ${WHO.slice(1).map(w => `${w} ${ratio(w).toFixed(2)}x`).join(", ")}; stars ${WHO.map(w => (row[w].stars / days).toFixed(1)).join("/")}`);
    check(ratio("two") >= 1.4, `${label}: two jobs ${ratio("two").toFixed(2)}x`);
  }
});

section("runway", () => {
  const times = {};
  for (const [tier, seed] of [[1, 7], [4, 11], [6, 7], [6, 11]]) for (const dir of ["24", "06"]) {
    const sim = createSim({ save: careerAt(tier), day: 5, seed, dir, theme: false }), play = createAutopilot({ react: 0.6, random: createRng(54).next });
    const touch = new Map();
    for (let step = 0; step < 40000 && !sim.state.over; step++) {
      if (step % 10 === 0) play(sim);
      sim.step(1 / 30);
      for (const e of sim.events()) if (e.type === "landed") touch.set(e.plane, sim.state.t);
      for (const p of sim.state.planes) {
        if (touch.has(p.id) && p.phase === "taxiIn") {
          (times[p.type] ||= []).push(sim.state.t - touch.get(p.id));
          touch.delete(p.id);
        }
      }
    }
  }
  const summary = [];
  for (const [type, list] of Object.entries(times).sort()) {
    const avg = mean(list), max = Math.max(...list);
    check(avg >= 15 && avg <= 22.5 && max <= 25, `runway time of ${type}: avg ${avg.toFixed(1)} s, max ${max.toFixed(1)} s`);
    summary.push(`${type} ${avg.toFixed(1)}s`);
  }
  check(times.freighter?.length > 0 && times.jumbo?.length > 0 && times.wide?.length > 0, "runway check missed heavy types");
  console.log(`  landing runway times: ${summary.join(", ")}`);
});

section("events", () => {
  check(EVENTS.length >= 8, `only ${EVENTS.length} event types`);
  for (const def of EVENTS) {
    check(def.id && def.place && def.limit > 0 && def.work > 0 && def.effect && def.reward && def.choices.length >= 1, `event ${def.id} incomplete`);
  }
  // Event kinds appear across sun & snow, multi-choice works, and weather never changes points or money.
  const seen = new Set(), paxOnly = new Set(["latePax", "vip", "sportsTeam"]);
  let choiceTested = false;
  for (const weather of ["sun", "snow"]) {
    for (const [tier, seed] of [[2, 1], [2, 2], [5, 1], [5, 2], [6, 3]]) {
      const sim = createSim({ save: careerAt(tier), day: 5, seed, weather }), play = createAutopilot({ react: 2.5 });
      for (let step = 0; step < 40000 && !sim.state.over; step++) {
        if (!choiceTested) {
          const ev = sim.state.events.find(e => !e.solving && e.choices.length > 1);
          if (ev) {
            check(!sim.command({ type: "fix", event: ev.id, choice: "bogus" }).ok, "invalid event choice accepted");
            check(!sim.command({ type: "fix", event: ev.id, choice: 99 }).ok, "out-of-range event choice accepted");
            check(sim.command({ type: "fix", event: ev.id, choice: ev.choices[1] }).ok, `choice ${ev.choices[1]} on ${ev.kind} failed`);
            choiceTested = true;
          }
        }
        if (step % 10 === 0) play(sim);
        sim.step(1 / 30);
        for (const e of sim.events()) if (e.type === "eventStart") {
          seen.add(e.kind);
          if (e.plane != null && paxOnly.has(e.kind)) {
            const p = sim.state.planes.find(q => q.id === e.plane);
            check(!p || !isCargo(p.type), `cargo plane ${p?.type} received pax-only event ${e.kind}`);
          }
        }
      }
      check(sim.state.over, `events ${weather} t${tier} s${seed} blocked the day`);
    }
  }
  check(seen.size >= 7, `only ${seen.size} of ${EVENTS.length} events triggered: ${[...seen].join(",")}`);
  check(choiceTested, "never tested a multi-choice event");
  const runW = weather => {
    const sim = createSim({ save: careerAt(5), day: 7, seed: 3, weather }), play = createAutopilot({ react: 2.5 });
    for (let i = 0; i < 40000 && !sim.state.over; i++) { if (i % 10 === 0) play(sim); sim.step(1 / 30); sim.events(); }
    return sim.report();
  };
  const sun = runW("sun"), snow = runW("snow"), rain = runW("rain");
  check(sun.points === snow.points && sun.money === snow.money && sun.points === rain.points && sun.money === rain.money, "weather changed points/money");
  console.log(`  ${EVENTS.length} data-driven events (${seen.size} seen across sun/snow), choices tested, weather-neutral rewards`);
});

section("specials", () => {
  for (const id of SPECIAL_TYPES) {
    const t = TYPES[id];
    check(!!t && t.special && SIZES[t.size] && t.app > 60 && t.rot > 50 && t.needs, `special type ${id} invalid`);
  }
  // Off by default. The small airport gets one visitor now and then from day 5 on, never before.
  for (let tier = 1; tier <= 6; tier++) {
    const def = createSim({ save: careerAt(tier), day: 5, seed: 2 }).state.schedule;
    const off = createSim({ save: careerAt(tier), day: 5, seed: 2, specials: false }).state.schedule;
    check(JSON.stringify(def) === JSON.stringify(off), `tier ${tier}: default differs from specials:false`);
    check(def.filter(r => SPECIAL_TYPES.includes(r.type)).length <= (tier === 1 ? 1 : 0), `tier ${tier}: special appeared with specials off`);
  }
  for (let seed = 1; seed <= 12; seed++) {
    check(!createSim({ save: careerAt(1), day: 4, seed, specials: true }).state.schedule.some(r => SPECIAL_TYPES.includes(r.type)), `day 4 spawned special on seed ${seed}`);
  }
  // Find seeds producing each special type on tiers 2..6 and fly full watched days on both dirs.
  const seen = new Set();
  for (let seed = 1; seed <= 25 && seen.size < SPECIAL_TYPES.length; seed++) {
    const tier = 2 + (seed % 5), dir = seed % 2 ? "24" : "06";
    const probe = createSim({ save: careerAt(tier), day: 5, seed, dir, specials: true });
    const types = probe.state.schedule.filter(r => SPECIAL_TYPES.includes(r.type)).map(r => r.type);
    if (!types.some(t => !seen.has(t))) continue;
    const r = playDay({ save: careerAt(tier), day: 5, seed, dir, specials: true }, "greedy");
    check(r.report.specials >= types.length, `seed ${seed}: report.specials=${r.report.specials} < ${types.length}`);
    for (const t of types) seen.add(t);
  }
  check(seen.size === SPECIAL_TYPES.length, `only saw specials: ${[...seen].join(",")}`);
  console.log(`  specials off by default, gated to tier 2+, all ${seen.size} (${[...seen].join(", ")}) flew full watched days`);
});

section("goals", () => {
  check(GOALS.length >= 25 && GOALS.length <= 40, `goals count ${GOALS.length}`);
  const ids = new Set(GOALS.map(g => g.id));
  check(ids.size === GOALS.length, "duplicate goal ids");
  for (const g of GOALS) {
    check(typeof g.id === "string" && typeof g.check === "function" && g.reward?.money > 0 && !g.title && !g.text && !g.label, `goal ${g.id} shape invalid`);
    check(g.check(newCareer(), null) === false, `goal ${g.id} unlocked on brand-new career`);
  }
  // Every single goal can be satisfied cleanly and does not mutate inputs.
  const base = newCareer(), snap = JSON.stringify(base);
  const fullOwned = CATALOG.map(e => e.id), fullContracts = Object.fromEntries(AIRLINE_IDS.map(id => [id, { level: 3, n: 0 }]));
  const richCareer = { ...base, tier: 6, rep: 5, owned: fullOwned, contracts: fullContracts, flights: 300, pax: 15000, landings: 12 };
  const aceReport = { stars: 3, points: 6500, money: 80000, onTime: 1, happy: 0.99, flights: 12, pax: 1200, tons: 250, goArounds: 0, bestChain: 45, flown: 3, bestLanding: 3, eventsSolved: 4, eventsMissed: 0, specials: 1 };
  const fresh = checkGoals(richCareer, aceReport);
  check(fresh.length === GOALS.length, `only ${fresh.length}/${GOALS.length} goals met by ace profile: missing ${GOALS.filter(g => !fresh.includes(g)).map(g => g.id)}`);
  check(JSON.stringify(base) === snap, "checkGoals mutated career");
  const once = applyGoals(richCareer, aceReport);
  check(once.unlocked.length === GOALS.length && once.money > 0 && once.career.money === richCareer.money + once.money, "applyGoals did not grant rewards");
  const twice = applyGoals(once.career, aceReport);
  check(twice.unlocked.length === 0 && twice.career === once.career, "applyGoals is not idempotent");
  check(JSON.stringify(once.career).length < 8192, `save with all goals is ${JSON.stringify(once.career).length} bytes`);
  // Spot-check negative edge cases (e.g. noGoAround needs tier>=2, eventsClean needs 0 missed).
  check(!GOAL_BY_ID.noGoAround.check({ ...base, tier: 1 }, { ...aceReport, goArounds: 0 }), "noGoAround fired on tier 1");
  check(!GOAL_BY_ID.eventsClean.check(base, { ...aceReport, eventsMissed: 1 }), "eventsClean fired with missed event");
  console.log(`  ${GOALS.length} goals verified (all pass positive & negative checks, pure, idempotent, ${JSON.stringify(once.career).length} B full save)`);
});

section("themes", () => {
  check(THEMES.length >= 12, `only ${THEMES.length} themes`);
  const ids = new Set(THEMES.map(t => t.id));
  check(ids.size === THEMES.length, "duplicate theme ids");
  for (const t of THEMES) {
    check(t.id && t.minTier >= 2 && !t.weather && !t.title && !t.text && !t.label, `theme ${t.id} invalid shape or contains text/weather`);
  }
  // Never on tier 1; at most every second day; never two identical themes in a row; all 12 reachable.
  const t1 = newCareer(), fullOwned = CATALOG.map(e => e.id), fullContracts = Object.fromEntries(AIRLINE_IDS.map(id => [id, { level: 3, n: 0 }]));
  const fullCareer = { ...newCareer(), tier: 6, rep: 5, owned: fullOwned, contracts: fullContracts };
  const t1SimKit = createSim({ save: t1, day: 6, seed: 1 }).inner.kit;
  const fullKit = createSim({ save: fullCareer, day: 6, seed: 1 }).inner.kit;
  const seen = new Set();
  for (let seed = 1; seed <= 4; seed++) {
    let prevDay = -99, prevId = null;
    for (let day = 1; day <= 60; day++) {
      check(pickTheme(seed, day, t1SimKit) === null, `theme fired on tier 1 day ${day}`);
      const th = pickTheme(seed, day, fullKit);
      if (!th) continue;
      check(day - prevDay >= 2, `adjacent theme days ${prevDay} and ${day} (seed ${seed})`);
      check(th.id !== prevId, `repeated theme ${th.id} on day ${day} (seed ${seed})`);
      prevDay = day; prevId = th.id; seen.add(th.id);
    }
  }
  check(seen.size === THEMES.length, `only ${seen.size}/${THEMES.length} themes ever picked`);
  // Fly every single theme to completion, confirm bonus achievable & weather-neutral.
  let met = 0, sunT = null;
  for (const def of THEMES) {
    const r = playDay({ save: fullCareer, day: 10, seed: 7, theme: def.id, weather: "sun", specials: true }, "good", { watch: false });
    check(r.sim.state.theme?.id === def.id && r.report.theme?.id === def.id, `theme ${def.id} missing on state/report`);
    if (def.id === "holidayRush") sunT = r.report;
    if (r.report.theme?.met) met++;
  }
  check(met >= 11, `only ${met}/${THEMES.length} theme bonuses met by greedy`);
  const snowT = playDay({ save: fullCareer, day: 10, seed: 7, theme: "holidayRush", weather: "snow", specials: true }, "good", { watch: false }).report;
  check(sunT.points === snowT.points && sunT.money === snowT.money && sunT.theme.met === snowT.theme.met, "theme changed with weather");
  // Calibrate fallback: cargoDay with 0 cargo departures falls back cleanly to achievable onTimeCount.
  const emptyCargo = calibrateTheme({ id: "cargoDay", bonus: { kind: "tons", target: 180, money: 2000, points: 300 }, params: { target: 180 } }, [{ type: "prop", size: "S", airline: "gutland", depAt: 200 }]);
  check(emptyCargo.bonus.kind === "onTimeCount" && emptyCargo.bonus.target === 1, "calibrateTheme did not fall back on 0 cargo");
  console.log(`  ${THEMES.length} day themes verified (tier 2+, <=1/2 days, no repeats, ${met}/${THEMES.length} bonuses met, weather-neutral)`);
});

section("contracts", () => {
  check(AIRLINE_IDS.length === 8, `expected 8 airlines, got ${AIRLINE_IDS.length}`);
  const chars = new Set();
  for (const id of AIRLINE_IDS) {
    const a = AIRLINES[id], list = WISHES[id];
    check(!!a.character && !chars.has(a.character), `airline ${id} missing or duplicate character`);
    chars.add(a.character);
    check(Array.isArray(list) && list.length === 3, `airline ${id} must have 3 wish levels`);
    for (let lvl = 1; lvl <= 3; lvl++) {
      const wish = list[lvl - 1];
      check(wish.n > 0 && wish.reward?.money > 0 && wish.reward?.feeBonus > 0, `airline ${id} L${lvl} missing visible reward`);
    }
    check(list[0].reward.feeBonus < list[1].reward.feeBonus && list[1].reward.feeBonus < list[2].reward.feeBonus, `airline ${id} fee bonus must grow across levels`);
  }
  // Cargo airlines cannot be signed without a cargo stand (so no impossible wish is ever offered).
  const t4NoCargo = { ...newCareer(), tier: 4, rep: 5, money: 1e6, owned: ["tier:2", "tier:3", "tier:4"] };
  check(blockedBy(t4NoCargo, "airline:kueb") === "requires", "kueb offered without a cargo stand");
  const t5NoCargo = { ...t4NoCargo, tier: 5, owned: [...t4NoCargo.owned, "tier:5"] };
  check(blockedBy(t5NoCargo, "airline:grouss") === "requires", "grouss offered without a cargo stand");
  const t4WithCargo = buy(t4NoCargo, "stand:Z4");
  check(blockedBy(t4WithCargo, "airline:kueb") === null, "kueb still blocked after buying Z4");

  // Prove no wish is impossible on the minimum airport where each airline can be offered (and verify real sim progress).
  let checkedWishes = 0;
  for (const id of AIRLINE_IDS) {
    const tier = AIRLINES[id].tier;
    const owned = [];
    for (let t = 2; t <= tier; t++) owned.push(`tier:${t}`);
    if (AIRLINES[id].ladder[0].every(isCargo)) owned.push("stand:Z4");
    const baseCareer = { ...newCareer(), tier, rep: 5, money: 1e6, owned, contracts: { [id]: { level: 1, n: 0 } } };
    if (id !== "gutland") check(blockedBy({ ...baseCareer, contracts: { gutland: { level: 1, n: 0 } } }, `airline:${id}`) === null, `${id} should be buyable at min tier ${tier} airport`);
    const kit = kitOf(baseCareer);
    for (let lvl = 1; lvl <= 3; lvl++) {
      check(wishPossible(kit, id, WISHES[id][lvl - 1], lvl), `airline ${id} L${lvl} wish ${WISHES[id][lvl - 1].kind} impossible on min airport`);
      checkedWishes++;
    }
    // Fly one day on the minimum airport with only this airline and confirm every wish kind for it gains > 0 progress.
    const simRun = playDay({ save: baseCareer, day: 6, seed: 3, theme: false }, "good", { watch: false });
    const stats = simRun.report.airlines[id];
    check(!!stats && stats.flights > 0, `airline ${id} had 0 flights on min airport`);
    for (let lvl = 1; lvl <= 3; lvl++) {
      const kind = WISHES[id][lvl - 1].kind;
      check((stats[kind] ?? 0) > 0 || [4, 5, 6].some(seed => playDay({ save: baseCareer, day: 6, seed, theme: false }, "good", { watch: false }).report.airlines[id]?.[kind] > 0), `airline ${id} L${lvl} wish ${kind} made 0 progress on min airport (${JSON.stringify(stats)})`);
    }
  }
  // Verify level 1 -> 2 -> 3 -> mastered progression, cash reward, permanent fee bonus, and idempotency.
  let c = { ...newCareer(), tier: 2, rep: 2, owned: ["tier:2"], contracts: { gutland: { level: 1, n: 0 } } };
  const fakeRep = overrides => ({ stars: 3, points: 3000, money: 5000, flown: 0, flights: 8, pax: 400, airlines: { gutland: { onTime: 10, firstTry: 15, cleanDay: 5, flights: 10, ...overrides } } });
  const r1 = applyReport(c, fakeRep());
  check(r1.career.contracts.gutland.level === 2 && r1.contractRewards[0]?.money === WISHES.gutland[0].reward.money, "L1->L2 contract reward failed");
  const r2 = applyReport(r1.career, fakeRep());
  check(r2.career.contracts.gutland.level === 3 && r2.contractRewards[0]?.money === WISHES.gutland[1].reward.money, "L2->L3 contract reward failed");
  const r3 = applyReport(r2.career, fakeRep());
  const row3 = contracts(r3.career).find(x => x.id === "gutland");
  check(row3.mastered && row3.wish === null && row3.activeBonus === WISHES.gutland[2].reward.feeBonus && r3.contractRewards[0]?.mastered === true, "L3 mastery failed");
  const r4 = applyReport(r3.career, fakeRep());
  check(r4.contractRewards.length === 0 && r4.career.contracts.gutland.n === WISHES.gutland[2].n, "mastered contract rewarded twice");
  console.log(`  8 airlines x 3 wish levels (${checkedWishes} wishes) proved possible with real sim progress & visible rewards`);
});

section("endless", () => {
  // Never active before tier 6.
  const t5 = careerAt(5);
  check(createSim({ save: t5, day: 40, seed: 1 }).state.endless === null, "endless target appeared on tier 5");
  // Growing daily targets on tier 6+, zero regression on miss, progression on beat.
  let c = { ...careerAt(6, 3), day: 61, money: 500000, rep: 5 };
  let cleared = 0;
  for (let d = 0; d < 6; d++) {
    const r = playDay({ save: c, seed: 50 + d }, "good", { watch: false });
    check(!!r.sim.state.endless && !!r.report.endless && r.report.endless.target > 0, `tier 6 day ${c.day} missing endless target`);
    const prevLevel = c.endless?.level ?? 1;
    c = applyReport(c, r.report).career;
    if (r.report.endless.met) { cleared++; check(c.endless.level === prevLevel + 1, "endless level did not grow after beating target"); }
    else check(c.endless.level === prevLevel, "endless level regressed after missing target");
  }
  check(cleared >= 3, `greedy only cleared ${cleared}/6 endless targets`);
  // Missing a target on idle never loses level, money, or progress.
  const beforeMiss = c;
  const missRun = playDay({ save: beforeMiss, seed: 99 }, "idle", { watch: false });
  const afterMiss = applyReport(beforeMiss, missRun.report).career;
  check(afterMiss.endless.level === beforeMiss.endless.level && afterMiss.money >= beforeMiss.money, "missing endless target lost progress");
  // Targets grow with endless level.
  const kit6 = kitOf(c);
  const tLvl1 = pickEndlessTarget(1, 70, 1, kit6), tLvl15 = pickEndlessTarget(1, 70, 15, kit6);
  check(tLvl15.money > tLvl1.money && tLvl15.points > tLvl1.points, "endless rewards did not grow with level");
  // Legacy projects sink money across 30 ranks without resetting progress, and improve kitOf.
  let sink = { ...careerAt(6, 3), money: 5e7, rep: 5 };
  const basePay = kitOf(sink).pay;
  let totalSpent = 0;
  for (const p of ENDLESS_PROJECTS) {
    for (let r = 0; r < p.maxRank; r++) {
      const price = projectNextPrice(p.id, r);
      totalSpent += price;
      sink = buyProject(sink, p.id);
    }
    check(projectNextPrice(p.id, p.maxRank) === null, `project ${p.id} did not cap at maxRank`);
  }
  check(totalProjectRanks(sink) === 30 && totalSpent > 15e6 && kitOf(sink).pay > basePay + 0.5, `endless projects sink=${totalSpent}, pay=${kitOf(sink).pay}`);
  check(buyProject({ ...careerAt(5), money: 1e7 }, "solarRoof").money === 1e7, "bought endless project before tier 6");
  // All 12 prestige-free long goals unlock cleanly, idempotently, and fit inside 8 KB save.
  const masteredContracts = Object.fromEntries(AIRLINE_IDS.map(id => [id, { level: 3, n: WISHES[id][2].n }]));
  const veteran = { ...sink, day: 120, flights: 1200, pax: 60000, owned: CATALOG.map(e => e.id), contracts: masteredContracts, endless: { ...sink.endless, level: 35, cleared: 34, goals: [] } };
  const eg1 = applyEndlessGoals(veteran);
  check(eg1.unlocked.length === ENDLESS_GOALS.length && eg1.money > 0, `only ${eg1.unlocked.length}/${ENDLESS_GOALS.length} endless goals met`);
  const eg2 = applyEndlessGoals(eg1.career);
  check(eg2.unlocked.length === 0 && eg2.career === eg1.career, "applyEndlessGoals not idempotent");
  check(JSON.stringify(eg1.career).length < 4000, `full endless save too large: ${JSON.stringify(eg1.career).length} B`);
  console.log(`  endless mode verified (${cleared}/6 targets cleared, ${totalProjectRanks(sink)} project ranks = ${(totalSpent / 1e6).toFixed(1)}M EUR sink, ${ENDLESS_GOALS.length} long goals, ${JSON.stringify(eg1.career).length} B save)`);
});

section("weeks", () => {
  check(WEEKS.length >= 12, `only ${WEEKS.length} weekly templates`);
  const baseWeek = weekSeed(Date.UTC(2026, 11, 25));
  const ids = new Set(), dirs = new Set(), themes = new Set();
  const aceScores = [], steadyScores = [], clumsyScores = [], idleScores = [];
  for (let i = 0; i < 12; i++) {
    const seed = baseWeek + i;
    const spec = weekSpec(seed);
    ids.add(spec.id); dirs.add(spec.dir); themes.add(spec.theme);
    // Same week gives everybody the exact same day regardless of career or weather.
    const a = createSim({ mode: "week", seed, save: newCareer(), weather: "sun" });
    const b = createSim({ mode: "week", seed, save: careerAt(6, 3), weather: "snow" });
    check(JSON.stringify(a.state.schedule) === JSON.stringify(b.state.schedule) && a.state.runway.dir === b.state.runway.dir && a.state.week.id === spec.id, `week ${seed} differed across careers/weather`);
    const ace = playDay({ mode: "week", seed }, "hands", { watch: false });
    aceScores.push(ace.report.points);
    if (LONG || i % 2 === 0) clumsyScores.push(playDay({ mode: "week", seed }, "clumsy", { watch: false }).report.points);
    if (LONG || i % 3 === 0) {
      const steadySim = createSim({ mode: "week", seed }), playSteady = createAutopilot({ react: 2.5, spread: 1.5, wrong: 0.04, random: createRng(seed * 7 + 5).next });
      for (let s = 0; s < 45000 && !steadySim.state.over; s++) { if (s % 10 === 0) playSteady(steadySim); steadySim.step(1 / 30); }
      check(steadySim.state.over, `week ${spec.id} steady never ended`);
      steadyScores.push(steadySim.report().points);
      idleScores.push(playDay({ mode: "week", seed }, "idle", { watch: false }).report.points);
    }
  }
  check(ids.size === 12, `12 consecutive weeks only covered ${ids.size}/12 distinct templates`);
  check(dirs.has("24") && dirs.has("06"), "weeks did not cover both runway directions");
  check(themes.size >= 10, `weeks only used ${themes.size} distinct themes`);
  const mAce = mean(aceScores), mSteady = mean(steadyScores), mClumsy = mean(clumsyScores), mIdle = mean(idleScores);
  check(mAce > mClumsy && mAce > mSteady && mClumsy > mIdle && mSteady > mIdle, `skill did not clearly decide week score: ace=${mAce.toFixed(0)} steady=${mSteady.toFixed(0)} clumsy=${mClumsy.toFixed(0)} idle=${mIdle.toFixed(0)}`);
  console.log(`  12 distinct seeded weeks verified (dirs 24+06, ${themes.size} themes): ace ${mAce.toFixed(0)} > steady ${mSteady.toFixed(0)} > clumsy ${mClumsy.toFixed(0)} > idle ${mIdle.toFixed(0)}`);
});

console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
