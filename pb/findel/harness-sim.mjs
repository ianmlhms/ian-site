// Proof for the sim: node pb/findel/harness-sim.mjs [--long] [--only=geometry,safety,...]. Under a minute without --long.
import fs from "node:fs";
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

const args = process.argv.slice(2), LONG = args.includes("--long");
const only = args.find(a => a.startsWith("--only="))?.slice(7).split(",");
let failed = 0;
const check = (ok, text) => { if (!ok) { failed++; console.log("  FAIL", text); } return ok; };
const section = (name, run) => { if (only && !only.includes(name)) return; const t = performance.now(); console.log(`# ${name}`); run(); console.log(`  (${((performance.now() - t) / 1000).toFixed(1)} s)`); };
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
  greedy: random => createAutopilot({ react: 0.6, random }),
  clumsy: random => createAutopilot({ react: 6, spread: 4, wrong: 0.12, random }),
  idle: () => null,
};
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
    if (play && step % 10 === 0) play(sim);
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
        if (moved > Math.max(p.speed, q.speed) / 30 * 1.1 + 0.12) check(false, `${name} t${sim.state.t.toFixed(1)}: plane ${p.id} jumps ${moved.toFixed(2)} m in ${p.phase} at ${p.speed.toFixed(1)} m/s`);
        if (turned > 0.03) check(false, `${name} t${sim.state.t.toFixed(1)}: plane ${p.id} spins ${turned.toFixed(3)} rad in ${p.phase}`);
        if (Math.abs(p.pitch - q.pitch) > 0.006) check(false, `${name}: plane ${p.id} pitch jumps in ${p.phase}`);
        Object.assign(q, { x: p.x, y: p.y, z: p.z, h: p.h, pitch: p.pitch, speed: p.speed });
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
  let days = 0, planes = 0, most = 0;
  const seeds = LONG ? 30 : 3;
  for (let tier = 1; tier <= 6; tier++) for (const dir of ["24", "06"]) for (const player of Object.keys(PLAYERS)) for (let seed = 1; seed <= (player === "greedy" ? seeds : Math.ceil(seeds / 2)); seed++) {
    const r = playDay({ save: careerAt(tier), day: 5, seed, dir }, player);
    days++; planes += r.seen.size; most = Math.max(most, r.maxPlanes);
  }
  console.log(`  ${days} days, ${planes} planes, up to ${most} at once: no overlap, one plane on the runway, everybody left`);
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
      while (!sim.state.over && step < 45000) {
        if (step % 15 === 0) for (const p of [...sim.state.planes]) if (p.want) sim.command({ type: "want", plane: p.id });
        for (let i = 0; i < Math.round(1 / 30 / dt); i++) sim.step(dt);
        step++;
        if (step % 300 === 0) log.push(JSON.stringify([sim.state.points, sim.state.dayMoney, ...sim.state.planes.map(p => [p.id, p.x, p.z, p.h, p.phase]), ...sim.state.vehicles.map(v => [v.x, v.z])]));
      }
      return log.join();
    };
    check(digest(1 / 30) === digest(1 / 30), `tier ${tier}: two runs differ`);
  }
  const names = seed => createSim({ save: careerAt(3), day: 2, seed }).state.schedule.map(r => r.flight).join();
  check(names(1) === names(1) && names(1) !== names(2), "seed does not steer the schedule");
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
section("balance", () => {
  const seeds = LONG ? 20 : 3;
  for (const player of Object.keys(PLAYERS)) for (let tier = 1; tier <= 6; tier++) {
    const runs = [];
    for (let seed = 11; seed < 11 + seeds; seed++) runs.push(playDay({ save: careerAt(tier), day: 5, seed }, player, { watch: false }));
    const m = key => mean(runs.map(r => r.report[key]));
    if (player === "greedy" && tier >= 5) check(m("goArounds") < 0.5, `greedy tier ${tier}: ${m("goArounds").toFixed(2)} go-arounds/day`);
    console.log(`  ${player.padEnd(6)} tier ${tier}: stars ${m("stars").toFixed(1)}  on time ${(m("onTime") * 100).toFixed(0)}%  happy ${m("happy").toFixed(2)}  money ${m("money").toFixed(0)}  points ${m("points").toFixed(0)}  go-arounds ${m("goArounds").toFixed(1)}  chain ${m("bestChain").toFixed(0)}  ends ${mean(runs.map(r => r.sim.state.t)).toFixed(0)} s`);
  }
});

section("modes", () => {
  const run = (sim, play, until = 1500) => { for (let i = 0; i < until * 30 && !sim.state.over; i++) { if (play && i % 10 === 0) play(sim); sim.step(1 / 30); } return sim; };
  const bot = () => createAutopilot({ react: 2.5 });
  // First day and tutorial: the five wants come in teaching order, nothing goes wrong even for a slow child,
  // and the first plane reaches its stand in under 30 s from touchdown without hectic turns.
  let day1Taxi = 0, day1MaxTurn = 0;
  for (const mode of ["career", "tutorial"]) for (const react of [1, 6, 12]) {
    const sim = createSim({ save: newCareer(), mode }), wants = [], play = createAutopilot({ react });
    let firstId = null, tTouch = null, tPark = null, lastH = null, maxTurn = 0;
    run(sim, s => {
      for (const p of s.state.planes) if (p.want && !wants.includes(p.want)) wants.push(p.want);
      play(s);
    });
    const report = sim.report();
    check(sim.state.guided && sim.state.over && report.goArounds === 0, `${mode}, taps after ${react} s: over ${sim.state.over}, ${report.goArounds} go-arounds`);
    check(react > 6 || wants.join() === "land,stand,service,push,takeoff", `${mode}, taps after ${react} s: taught in the order ${wants}`);
    if (mode === "career" && react === 1) {
      const m = createSim({ save: newCareer(), mode }), p = createAutopilot({ react: 1 });
      for (let i = 0; i < 6000 && tPark === null; i++) {
        if (i % 10 === 0) p(m);
        m.step(1 / 30);
        for (const e of m.events()) {
          if (e.type === "landed" && firstId === null) { firstId = e.plane; tTouch = m.state.t; }
          if (e.type === "parked" && e.plane === firstId) tPark = m.state.t;
        }
        if (firstId !== null) {
          const pl = m.state.planes.find(q => q.id === firstId);
          if (pl) {
            if (lastH !== null) maxTurn = Math.max(maxTurn, Math.abs(Math.atan2(Math.sin(pl.h - lastH), Math.cos(pl.h - lastH))));
            lastH = pl.h;
          }
        }
      }
      day1Taxi = tPark - tTouch; day1MaxTurn = maxTurn;
      check(day1Taxi > 15 && day1Taxi < 30, `day 1 first plane touchdown->stand took ${day1Taxi?.toFixed(1)} s (want < 30 s)`);
      check(day1MaxTurn < 0.026, `day 1 first plane turn rate ${day1MaxTurn.toFixed(4)} rad/step feels hectic`);
    }
  }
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
    for (let i = 0; i < 3000 && id === null; i++) { sim.step(1 / 30); id = sim.state.planes.find(p => p.canFly)?.id ?? null; }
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
  // Not cleared: goes around, asks again soon and is back at the decision point after about a minute.
  const lazy = createSim({ save: careerAt(1), day: 5, seed: 1 });
  let left = null, back = null, asks = null, first = null;
  for (let i = 0; i < 6000 && back === null; i++) {
    lazy.step(1 / 30);
    for (const e of lazy.events()) if (e.type === "goAround" && (first === null || e.plane === first)) { first = e.plane; if (left === null) left = lazy.state.t; else back = lazy.state.t - left; }
    if (left !== null && asks === null && lazy.state.planes.find(p => p.id === first)?.want === "land") asks = lazy.state.t - left;
  }
  check(asks > 10 && asks < 45 && back > asks + 10 && back < 66, `after a go-around it asks after ${asks?.toFixed(0)} s, decides after ${back?.toFixed(0)} s`);

  // Commands that make no sense change nothing.
  const sim = createSim({ save: careerAt(3), day: 5, seed: 4 });
  run(sim, null, 40);
  const before = JSON.stringify(sim.state), some = sim.state.planes[0].id;
  for (const cmd of [undefined, null, 7, "want", {}, { type: "nope" }, { type: "constructor" }, { type: "want" }, { type: "want", plane: 999 }, { type: "want", plane: "1" }, { type: "stand", plane: some, stand: "V99" }, { type: "stand", plane: some },
    { type: "flyStart", plane: 999 }, { type: "flyEnd", plane: some }, { type: "fix", event: 999 }, { type: "fix" }]) {
    let answer = null;
    try { answer = sim.command(cmd); } catch (error) { check(false, `${JSON.stringify(cmd)} throws ${error.message}`); }
    check(answer && answer.ok === false && answer.reason, `${JSON.stringify(cmd)} is accepted`);
  }
  check(JSON.stringify(sim.state) === before, "a refused command changed the state");
  for (const dt of [0, -1, NaN, undefined]) sim.step(dt);
  check(JSON.stringify(sim.state) === before, "a step without time changed the state");
  check(sim.command({ type: "endDay" }).ok && sim.state.over && !sim.command({ type: "want", plane: some }).ok, "endDay does not end the day");
  console.log(`  first day (1st plane ${day1Taxi.toFixed(1)} s, max turn ${day1MaxTurn.toFixed(3)} rad/step), tutorial, day of the week, hand-flown landings, commands; after a go-around it asks after ${asks?.toFixed(0)} s, decides after ${back?.toFixed(0)} s; week day ${weekly.report().points} points`);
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
  for (const player of LONG ? ["greedy", "clumsy"] : ["clumsy"]) {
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
    }
    console.log(`  ${player}: ${Object.entries(reached).map(([tier, text]) => `tier ${tier} ${text}`).join(" | ")} | now tier ${career.tier}, rep ${career.rep}, money ${career.money}`);
    console.log(`    first days: ${firstDays.join(" ")}`);
  }
});

section("rhythm", () => {
  const measure = (label, makeSim, seeds = 4) => {
    const gaps = [], seedMaxes = [], together = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const sim = makeSim(seed), play = createAutopilot({ react: 2.5 }), open = new Set();
      let last = 0, urgent = 0, busy = 0, seedMax = 0;
      for (let step = 0; step < 40000 && !sim.state.over; step++) {
        if (step % 10 === 0) play(sim);
        sim.step(1 / 30); sim.events();
        let now = 0;
        for (const p of sim.state.planes) {
          if (!p.want || p.want === "fix") continue;
          const key = `${p.id}:${p.want}`;
          if (p.want !== "land" ? p.patience < 0.35 : p.etaS < 14) now++;
          if (!open.has(key)) { open.add(key); const g = sim.state.t - last; gaps.push(g); seedMax = Math.max(seedMax, g); last = sim.state.t; }
        }
        for (const e of sim.state.events) {
          if (e.solving) continue;
          const key = `e:${e.id}`;
          if (!e.optional && e.left / e.total < 0.35) now++;
          if (!open.has(key)) { open.add(key); const g = sim.state.t - last; gaps.push(g); seedMax = Math.max(seedMax, g); last = sim.state.t; }
        }
        if (now > 1) urgent++;
        busy++;
      }
      seedMaxes.push(seedMax);
      together.push(urgent / busy);
    }
    const typMax = mean(seedMaxes), worst = Math.max(...seedMaxes), twoPct = mean(together) * 100;
    console.log(`  ${label}: something new every ${mean(gaps).toFixed(1)} s, longest pause ${typMax.toFixed(0)} s (worst ${worst.toFixed(0)} s), two urgent things ${twoPct.toFixed(1)}% of the time`);
    return { typMax, worst, twoPct };
  };
  const rSeeds = LONG ? 6 : 3;
  for (let day = 1; day <= 3; day++) {
    const r = measure(`day ${day} `, seed => createSim({ save: newCareer(), day, seed }), rSeeds);
    check(r.twoPct === 0, `day ${day}: two urgent things ${r.twoPct.toFixed(2)}% of the time`);
  }
  for (let tier = 1; tier <= 6; tier++) {
    const r = measure(`tier ${tier}`, seed => createSim({ save: careerAt(tier), day: 5, seed }), rSeeds);
    if (tier >= 2) check(r.typMax <= 34, `tier ${tier}: typical longest pause ${r.typMax.toFixed(0)} s > 34 s`);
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
  check(seen.size >= 8, `only ${seen.size} of ${EVENTS.length} events triggered: ${[...seen].join(",")}`);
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
  // Off by default, and never on tier 1 even when enabled.
  for (let tier = 1; tier <= 6; tier++) {
    const def = createSim({ save: careerAt(tier), day: 5, seed: 2 }).state.schedule;
    const off = createSim({ save: careerAt(tier), day: 5, seed: 2, specials: false }).state.schedule;
    check(JSON.stringify(def) === JSON.stringify(off), `tier ${tier}: default differs from specials:false`);
    check(!def.some(r => SPECIAL_TYPES.includes(r.type)), `tier ${tier}: special appeared with specials off`);
  }
  for (let seed = 1; seed <= 12; seed++) {
    check(!createSim({ save: careerAt(1), day: 5, seed, specials: true }).state.schedule.some(r => SPECIAL_TYPES.includes(r.type)), `tier 1 spawned special on seed ${seed}`);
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
    const r = playDay({ save: fullCareer, day: 10, seed: 7, theme: def.id, weather: "sun", specials: true }, "greedy", { watch: false });
    check(r.sim.state.theme?.id === def.id && r.report.theme?.id === def.id, `theme ${def.id} missing on state/report`);
    if (def.id === "holidayRush") sunT = r.report;
    if (r.report.theme?.met) met++;
  }
  check(met >= 11, `only ${met}/${THEMES.length} theme bonuses met by greedy`);
  const snowT = playDay({ save: fullCareer, day: 10, seed: 7, theme: "holidayRush", weather: "snow", specials: true }, "greedy", { watch: false }).report;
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
    const simRun = playDay({ save: baseCareer, day: 6, seed: 3, theme: false }, "greedy", { watch: false });
    const stats = simRun.report.airlines[id];
    check(!!stats && stats.flights > 0, `airline ${id} had 0 flights on min airport`);
    for (let lvl = 1; lvl <= 3; lvl++) {
      const kind = WISHES[id][lvl - 1].kind;
      check((stats[kind] ?? 0) > 0, `airline ${id} L${lvl} wish ${kind} made 0 progress on min airport (${JSON.stringify(stats)})`);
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
    const r = playDay({ save: c, seed: 50 + d }, "greedy", { watch: false });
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
    const ace = playDay({ mode: "week", seed }, "greedy", { watch: false });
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
  check(mAce > mSteady + 300 && mSteady > mClumsy + 150 && mClumsy > mIdle + 2000, `skill did not clearly decide week score: ace=${mAce.toFixed(0)} steady=${mSteady.toFixed(0)} clumsy=${mClumsy.toFixed(0)} idle=${mIdle.toFixed(0)}`);
  console.log(`  12 distinct seeded weeks verified (dirs 24+06, ${themes.size} themes): ace ${mAce.toFixed(0)} > steady ${mSteady.toFixed(0)} > clumsy ${mClumsy.toFixed(0)} > idle ${mIdle.toFixed(0)}`);
});

console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
