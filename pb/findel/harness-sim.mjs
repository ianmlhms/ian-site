// Proof for the sim: node pb/findel/harness-sim.mjs [--long] [--only=geometry,safety,...]. Under a minute without --long.
import fs from "node:fs";
import { STANDS, NODES, EXITS, ENTRIES, SIZES, fits } from "./airport.js";
import { planesOverlap } from "./sim/track.js";
import { arrivalWay, departureWay } from "./sim/flight.js";
import { createSim } from "./sim/index.js";
import { createAutopilot } from "./sim/autopilot.js";
import { createRng } from "./sim/rng.js";
import { newCareer, buy, blockedBy, applyReport, CATALOG, AIRLINES } from "./sim/career.js";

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
  const seeds = LONG ? 30 : 5;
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
  console.log(`  everything bought: ${text.length} bytes, ${CATALOG.length} purchases`);
});

const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
section("balance", () => {
  const seeds = LONG ? 20 : 4;
  for (const player of Object.keys(PLAYERS)) for (let tier = 1; tier <= 6; tier++) {
    const runs = [];
    for (let seed = 11; seed < 11 + seeds; seed++) runs.push(playDay({ save: careerAt(tier), day: 5, seed }, player, { watch: false }));
    const m = key => mean(runs.map(r => r.report[key]));
    console.log(`  ${player.padEnd(6)} tier ${tier}: stars ${m("stars").toFixed(1)}  on time ${(m("onTime") * 100).toFixed(0)}%  happy ${m("happy").toFixed(2)}  money ${m("money").toFixed(0)}  points ${m("points").toFixed(0)}  go-arounds ${m("goArounds").toFixed(1)}  chain ${m("bestChain").toFixed(0)}  ends ${mean(runs.map(r => r.sim.state.t)).toFixed(0)} s`);
  }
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
  for (let tier = 0; tier <= 6; tier++) {
    const save = tier ? careerAt(tier) : newCareer(), gaps = [], pairs = [], together = [];
    for (let seed = 1; seed <= 4; seed++) {
      const sim = createSim({ save, seed, ...(tier ? { day: 5 } : null) }), play = createAutopilot({ react: 2.5 }), open = new Set();
      let last = 0, urgent = 0, busy = 0;
      for (let step = 0; step < 40000 && !sim.state.over; step++) {
        if (step % 10 === 0) play(sim);
        sim.step(1 / 30); sim.events();
        let now = 0;
        for (const p of sim.state.planes) {
          const key = `${p.id}${p.want}`;
          if (!p.want) continue;
          if (p.want !== "land" ? p.patience < 0.35 : p.etaS < 14) now++;
          if (!open.has(key)) { open.add(key); gaps.push(sim.state.t - last); last = sim.state.t; }
        }
        if (now > 1) urgent++;
        busy++;
      }
      together.push(urgent / busy);
    }
    console.log(`  ${tier ? `tier ${tier}` : "day 1 "}: something new every ${mean(gaps).toFixed(1)} s, longest pause ${Math.max(...gaps).toFixed(0)} s, two urgent things ${(mean(together) * 100).toFixed(1)}% of the time`);
  }
});

console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
