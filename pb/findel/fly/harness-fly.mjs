/* Findel, fly part: test pilots land every type in every wind. Run: node pb/findel/fly/harness-fly.mjs [-v]   (a few seconds)
 * Fails (exit 1) when a promise of the design is broken. */
import assert from "node:assert/strict";
import { FLY_TYPES, DEG } from "./config.js";
import { createSession } from "./session.js";
import { holdBot, kidBot, learnerBot, perfectBot, sleepyBot } from "./bots.js";
import { liftFactor } from "./flight.js";
import { testChallenges, testEdgeCases, testGhost } from "./tests-fly.mjs";

const WINDS = { calm: {}, breeze: { along: -5, cross: 3, gust: 0.4 }, windy: { along: -7, cross: -7, gust: 0.9 }, storm: { along: -6, cross: 11, gust: 1 } };
const DT = 1 / 60;
const verbose = process.argv.includes("-v");
const pct = (n, all) => `${Math.round((100 * n) / all)}%`.padStart(4);

export function fly(type, wind, difficulty, bot, seed, dt = DT) {
  const ss = createSession({ type, wind, difficulty, seed });
  let guard = 0;
  while (ss.phase !== "stopped" && ss.phase !== "gone") {
    ss.step(dt, bot(ss, dt));
    for (const v of [ss.body.s, ss.body.y, ss.body.c, ss.body.theta, ss.body.phi, ss.body.V]) assert.ok(Number.isFinite(v), `${type}: number broke`);
    assert.ok((guard += dt) < 180, `${type} ${difficulty} never ends (phase ${ss.phase}, s ${ss.body.s | 0}, y ${ss.body.y | 0})`);
  }
  return { ...ss.result(), time: ss.time, gates: ss.gatesHit / ss.gates.length };
}

function batch(difficulty, make, n) {
  const rows = [];
  for (const type of Object.keys(FLY_TYPES)) for (const [name, wind] of Object.entries(WINDS)) {
    const runs = Array.from({ length: n }, (_, i) => fly(type, wind, difficulty, make(i + 1), i + 1));
    const landed = runs.filter((r) => r.landed), avg = (k) => landed.reduce((a, r) => a + Math.abs(r[k]), 0) / Math.max(1, landed.length);
    rows.push({ type, name, runs, stars: [0, 1, 2, 3].map((k) => runs.filter((r) => r.stars === k).length), around: n - landed.length, vs: avg("vs"), offset: avg("offset"), dist: avg("dist"), time: avg("time"), gates: avg("gates") });
  }
  return rows;
}

const share = (all, test) => all.filter(test).length / all.length;
function print(title, rows) {
  const all = rows.flatMap((r) => r.runs), n = all.length;
  const reasons = {}; all.filter((r) => !r.landed).forEach((r) => { reasons[r.reason] = (reasons[r.reason] || 0) + 1; });
  console.log(`\n${title}: 0* ${pct(all.filter((r) => !r.stars).length, n)}  1* ${pct(all.filter((r) => r.stars === 1).length, n)}  2* ${pct(all.filter((r) => r.stars === 2).length, n)}  3* ${pct(all.filter((r) => r.stars === 3).length, n)}  go-around ${pct(all.filter((r) => !r.landed).length, n)} ${JSON.stringify(reasons)}`);
  if (verbose) for (const r of rows.filter((x) => x.time)) console.log(`  ${r.type.padEnd(10)}${r.name.padEnd(8)} stars ${r.stars.join("/").padEnd(12)} around ${String(r.around).padEnd(3)} vs ${r.vs.toFixed(2)}  off ${r.offset.toFixed(1).padStart(4)}  dist ${r.dist.toFixed(0).padStart(4)}  time ${r.time.toFixed(0)} s  gates ${(r.gates * 100).toFixed(0)}%`);
  return all;
}

const started = Date.now();
{ // the wing: more angle = more lift up to the knee, then it eases off without a cliff
  const t = FLY_TYPES.narrow; let last = -9;
  for (let a = -4; a < 16; a++) { const l = liftFactor(t, a * DEG, 1); assert.ok(l > last); last = l; }
  assert.ok(liftFactor(t, 25 * DEG, 1) < last && liftFactor(t, 25 * DEG, 1) > last * 0.7);
}
const perfectEasy = print("perfect bot, easy", batch("easy", perfectBot, 6));
const perfectRealRows = batch("real", perfectBot, 6), perfectReal = print("perfect bot, real", perfectRealRows);
const kidRows = batch("easy", kidBot, 40), kid = print("clumsy kid, easy", kidRows);
const first = print("kid, very first try, easy", batch("easy", (i) => kidBot(i, true), 40));
for (const at of [2, 1.5, 1.15, 0.8, 0.5, 0.3]) { const all = print(`holds the stick up from ${at} x flare height`, batch("easy", () => holdBot(at), 4)); if (at <= 1.2 && at >= 0.8) assert.ok(share(all, (r) => r.stars === 3) > 0.9, "pull when told and hold: 3 stars"); }
const learnerRows = batch("real", learnerBot, 12), learner = print("learner, real", learnerRows);
const sleepy = print("hands off, easy", batch("easy", sleepyBot, 8));
const coarse = print("kid at 20 fps", Object.keys(FLY_TYPES).map((type) => ({ type, name: "breeze", stars: [], around: 0, vs: 0, offset: 0, dist: 0, time: 0, gates: 0, runs: Array.from({ length: 30 }, (_, i) => fly(type, WINDS.breeze, "easy", kidBot(i + 1), i + 1, 1 / 20)) })));

assert.ok(share(perfectEasy, (r) => r.stars === 3) >= 0.97, "perfect bot in easy: 3 stars");
assert.ok(share(perfectReal, (r) => r.stars === 3) >= 0.95, "perfect bot in real mode: 3 stars");
assert.ok(share(perfectReal, (r) => r.landed) === 1, "perfect bot in real mode always lands");
const kidOk = share(kid, (r) => r.stars >= 1), kidBest = share(kid, (r) => r.stars === 3);
assert.ok(kidOk >= 0.8 && kidOk <= 0.98, `clumsy kid gets a star in ${pct(kidOk, 1)}`);
assert.ok(kidBest < 0.4 && kidBest > 0.1, "three stars must be earned");
assert.ok(share(learner, (r) => r.stars >= 1) >= 0.85, "Real mode must be learnable");
for (const heavy of ["freighter", "jumbo"]) {
  const lRuns = learnerRows.filter((r) => r.type === heavy).flatMap((r) => r.runs);
  const pRuns = perfectRealRows.filter((r) => r.type === heavy).flatMap((r) => r.runs);
  assert.ok(share(lRuns, (r) => r.stars >= 1) >= 0.85, `${heavy} in real mode too hard for learner`);
  assert.ok(share(pRuns, (r) => r.stars === 3) >= 0.95, `${heavy} in real mode should give good bot 3 stars`);
}
assert.ok(share(first, (r) => r.stars >= 1) >= 0.75, "the very first try must usually work");
for (const r of kidRows) assert.ok(share(r.runs, (x) => x.stars >= 1) >= 0.55, `${r.type} in ${r.name} is too hard for a kid`);
assert.ok(share(sleepy, (r) => r.stars >= 2) < 0.15, "doing nothing must not win");
assert.ok(Math.abs(share(coarse, (r) => r.stars >= 1) - kidOk) < 0.15, "a slow iPad must not change the difficulty");
const times = perfectEasy.map((r) => r.time);
assert.ok(Math.min(...times) > 25 && Math.max(...times) < 58, "an easy landing is short: touchdown after about 35 seconds, stopped after about 50");
testChallenges(verbose);
testGhost();
testEdgeCases();
console.log(`\nlength ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)} s, harness ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log("fly harness OK");
