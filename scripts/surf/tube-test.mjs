/* Surf Spot: headless checks of the tube and air rules (3 Dec 2026). node scripts/surf/tube-test.mjs (exit 1 on a failure)
 * - scoring: inside the tube the points are banked every SCORE.tubeBank s; a wipeout only loses the open rest; a clean exit gives the
 *   same total as before (the whole tube's value)
 * - the foam ball closes in over the tube time (foamDist), the guide's never does
 * - airs: a turn held into a small hop does not spin (no "Schlecht gelant" from a carve); a released 180 always comes round
 * - the autopilot in the simulator (pb/surf/ code): tubes mostly 2-7 s, none of 12 s+, few foam wipeouts; airs land clean */
import { createScoring, tubePoints } from "../../pb/surf/scoring.js";
import { createSurfer, foamDist } from "../../pb/surf/surfer.js";
import { createOcean } from "../../pb/surf/ocean.js";
import { createAutopilot } from "../../pb/surf/autopilot.js";
import { createLineupReturn, peakSpot } from "../../pb/surf/lineup.js";
import { SCORE, SURF } from "../../pb/surf/config.js";

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails++; };
const STEP = 1 / 120;

// ---- scoring: tube banking
{
  const banks = [], lost = [];
  const sc = createScoring({ onTubeBank: (b) => banks.push(b), onLost: (l) => lost.push(l.pts) });
  sc.start(1);
  const s = { mode: "ride", inTube: true, vx: 0, steerRate: 0, y: 0, phi: 0 };
  for (let t = 0; t < 5.3; t += STEP) sc.frame(s, STEP, 3.5);
  ok(banks.length === 2 && Math.abs(banks[1].t - 4) < 0.02, `5.3 s in the tube: banked at 2 s and 4 s (${banks.map((b) => b.t.toFixed(2)).join(", ")})`);
  const safe = sc.total();
  ok(Math.abs(safe - Math.round(tubePoints(banks[1].t))) <= 2 && safe === banks[1].total, `the safe points are the 4 s tube's value (${safe} vs ${Math.round(tubePoints(banks[1].t))})`);
  const end = sc.end(false);
  ok(end === safe && lost.length === 1 && lost[0] > 0 && lost[0] < tubePoints(5.3) - tubePoints(4) + 50, `a wipeout in the tube keeps ${end}, loses only the open part (${lost[0]})`);

  const sc2 = createScoring({});
  sc2.start(2);
  for (let t = 0; t < 5.3; t += STEP) sc2.frame(s, STEP, 3.5);
  sc2.frame({ ...s, inTube: false }, STEP, 3.5);
  const moves = sc2.st.chain.map((m) => `${m.name} +${m.pts} (shown ${m.shown})`);
  const clean = sc2.end(true);
  const want = Math.round(tubePoints(sc2.st.tubes[0]) * (1 + SCORE.kickout));
  ok(Math.abs(clean - want) < 30, `a clean exit: the whole tube counts (${clean} ~ ${want}; ${moves.join(", ")})`);
}

// ---- re-entries (4 Dec): out of the barrel for less than SCORE.tubeMerge s and back in = one tube, not two
{
  const run = (parts) => {
    const sc = createScoring({});
    sc.start(3);
    for (const [inTube, secs] of parts) for (let t = 0; t < secs; t += STEP) sc.frame({ mode: "ride", inTube, vx: 0, steerRate: 0, y: 0, phi: 0 }, STEP, 3.5);
    return sc.st.tubes.slice();
  };
  const merged = run([[true, 1.0], [false, 0.5], [true, 1.2], [false, 1.5]]);
  ok(merged.length === 1 && Math.abs(merged[0] - 2.2) < 0.05, `in 1 s, out 0.5 s, in 1.2 s: one tube of 2.2 s (${merged.join(", ")})`);
  const two = run([[true, 1.0], [false, 1.5], [true, 1.0], [false, 1.5]]);
  ok(two.length === 2, `out for 1.5 s between them: two tubes (${two.join(", ")})`);
}

// ---- the foam ball
{
  const d = [0, 2, 4, 6, 8, 10, 12, 14].map((t) => +foamDist(t, 1).toFixed(2));
  ok(d.every((v, i) => i === 0 || v < d[i - 1]) && d[0] >= 8.5 && d[3] < 3 && d[7] <= -1.5, `the foam ball closes in over the tube time (${d.join(" ")} m)`);
  ok(foamDist(12, 1, true) === foamDist(0, 1, true), "the guide's tube never closes");
}

// ---- airs: forgiving landings
function airTest(steerFn, vy, label) {
  const ocean = createOcean({ seed: 3 }); ocean.prime(13);
  const ev = [];
  const p = createSurfer({ ocean, onEvent: (t, d) => ev.push([t, d]) });
  p.place(30, -60, 0); p.forceRide(0, 9);
  const s = p.s;
  s.y = ocean.sample(s.x, s.z, 5, { y: 0 }).y;
  s.vy = vy; s.mode = "air"; s.airT = 0; s.spin = 0; s.spinVel = 0; s.spinHeld = false; s.airLeft = 1;
  for (let i = 0; i < 600 && s.mode === "air"; i++) { ocean.step(STEP); p.step(STEP, { steer: steerFn(s), up: false, down: false, jumpPressed: false }); }
  const land = ev.find(([t]) => t === "land");
  return land ? land[1] : { quality: "none" };
}
{
  const hop = airTest(() => 1, 1.6, "hop");
  ok(hop.quality === "clean" && hop.halves === 0, `a small hop with the steering held lands clean, no spin (${JSON.stringify(hop)})`);
  const r180 = airTest((s) => (s.airT < 0.3 ? 1 : 0), 4.2, "180");
  ok(r180.quality === "clean" && r180.halves === 1, `a released spin finishes its 180 (${JSON.stringify(r180)})`);
  const held = airTest(() => 1, 4.2, "held");
  ok(held.quality !== "crash", `a spin held until touch-down finishes itself (${JSON.stringify(held)})`);
}

// ---- the autopilot (a decent player) in the simulator
{
  const tubes = [], lands = { clean: 0, sketchy: 0, crash: 0 }, wipes = {};
  for (const seed of [1, 2, 3, 4]) {
    const ocean = createOcean({ seed }); ocean.prime(13);
    const ev = [];
    const p = createSurfer({ ocean, onEvent: (t, d) => ev.push([t, d]) });
    const PEAK = { x: 16, z: 5 };
    const { ap, input } = createAutopilot({ ocean, peak: PEAK });
    ap.on = true; ap.trick = true; ap.spin = 1; ap.mix = true;
    p.place(PEAK.x - 4, PEAK.z - 22, Math.PI / 2);
    const back = createLineupReturn();
    let riding = false, tubeT = 0, r = seed;
    const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    for (let i = 0; i < 240 * 120; i++) {
      ocean.step(STEP); const s = p.s;
      p.step(STEP, input(s, STEP));
      let ended = null;
      for (const [t, d] of ev.splice(0)) {
        if (t === "takeoff") riding = true;
        if (t === "land") lands[d.quality]++;
        if (t === "wipe") wipes[d.reason] = (wipes[d.reason] || 0) + 1;
        if ((t === "wipe" || t === "rideEnd") && riding) { riding = false; ended = t === "wipe" ? d.reason : "end"; back.rideEnded(); }
      }
      if (s.mode === "ride" && s.inTube) tubeT += STEP;
      else if (tubeT > 0 && (ended || s.mode !== "wipe")) { if (tubeT >= 0.5) tubes.push(+tubeT.toFixed(1)); tubeT = 0; }
      if (back.frame(STEP, { s, riding, peakDist: Math.hypot(PEAK.x - s.x, PEAK.z - s.z) }) === "go") p.place(...peakSpot(ocean, PEAK, rnd));
    }
  }
  const sorted = tubes.slice().sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)] || 0;
  const inRange = tubes.filter((t) => t >= 2 && t <= 7).length / Math.max(1, tubes.length);
  console.log(`     tubes (${tubes.length}): ${sorted.join(" ")}`);
  ok(tubes.length >= 8 && mid >= 2.5 && mid <= 6.5 && inRange >= 0.6, `autopilot tubes: median ${mid} s, ${Math.round(inRange * 100)} % between 2 and 7 s`);
  ok(Math.max(0, ...tubes) < 12, `no 12 s+ tube for the autopilot (longest ${Math.max(0, ...tubes)} s)`);
  const nl = lands.clean + lands.sketchy + lands.crash;
  ok(nl >= 8 && lands.crash === 0 && lands.clean / nl >= 0.9, `autopilot airs land clean (${JSON.stringify(lands)})`);
  ok((wipes.foam || 0) <= 3, `the autopilot rarely gets caught by the foam ball (${JSON.stringify(wipes)})`);
}
console.log(fails ? `${fails} FAILED` : "all ok");
process.exit(fails ? 1 : 0);
