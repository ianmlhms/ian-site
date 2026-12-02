/* Surf Spot headless simulator (no browser): the real ocean, surfer physics, scoring and autopilot from pb/surf/ at 120 Hz.
 * Plays free surf with the autopilot and prints what happens (take-offs, wipeouts, duck dives, how long it takes to get back out).
 * Usage: node scripts/surf/sim.mjs [seconds=150] [seed=7] [--trick] [--tube] [--mix] [--noduck] [--noreturn] [--log]
 * Prints take-offs, wipeouts, the tube lengths (s, how each tube ended) and the landings (clean / sketchy / crash).
 * The game's "back to the peak after a ride" rule is mirrored here through pb/surf/lineup.js. */
import { createOcean } from "../../pb/surf/ocean.js";
import { createSurfer } from "../../pb/surf/surfer.js";
import { createScoring } from "../../pb/surf/scoring.js";
import { createAutopilot } from "../../pb/surf/autopilot.js";

const args = process.argv.slice(2);
const num = args.filter((a) => !a.startsWith("--")).map(Number);
const SECS = num[0] || 150, SEED = num[1] || 7;
const flag = (f) => args.includes(f);
let lineup = null;
try { lineup = await import("../../pb/surf/lineup.js"); } catch { /* older tree */ }

const PEAK = { x: 16, z: 5 };
const STEP = 1 / 120;
const ocean = createOcean({ seed: SEED });
ocean.prime(13);
const events = [];
const player = createSurfer({ ocean, onEvent: (type, data) => events.push({ type, data }) });
const scoring = createScoring({});
const { ap, input } = createAutopilot({ ocean, peak: PEAK });
ap.on = true; ap.trick = flag("--trick"); ap.spin = ap.trick ? 1 : 0; ap.duck = !flag("--noduck"); ap.tube = flag("--tube"); ap.mix = flag("--mix");
player.place(PEAK.x - 4, PEAK.z - 22, Math.PI / 2);
const log = flag("--log");
const out = { takeoffs: [], wipes: {}, ducks: 0, pushes: 0, rides: [], returns: 0, tubes: [], lands: { clean: 0, sketchy: 0, crash: 0 } };
let tubeT = 0;
let riding = false, rideStart = 0, endT = -1, back = null;
const back0 = lineup ? lineup.createLineupReturn() : null;
for (let i = 0; i < SECS * 120; i++) {
  ocean.step(STEP);
  const s = player.s;
  player.step(STEP, input(s, STEP));
  while (events.length) {
    const { type, data } = events.shift();
    const t = ocean.time.toFixed(1);
    if (type === "takeoff") { riding = true; rideStart = ocean.time; scoring.start(s.waveId, { late: data.late }); out.takeoffs.push(+t); if (log) console.log(t, "TAKEOFF", JSON.stringify(data)); }
    else if (type === "wipe") {
      out.wipes[data.reason] = (out.wipes[data.reason] || 0) + 1;
      if (data.reason === "pushed") out.pushes++;
      if (log) console.log(t, "WIPE", data.reason, `x=${s.x.toFixed(0)} z=${s.z.toFixed(0)} dPeak=${Math.hypot(PEAK.x - s.x, PEAK.z - s.z).toFixed(0)}`);
      if (riding) { riding = false; const pts = scoring.end(false); out.rides.push({ t: +t, len: +(ocean.time - rideStart).toFixed(1), pts, end: "wipe:" + data.reason }); endT = ocean.time; }
    } else if (type === "rideEnd") { if (riding) { riding = false; const pts = scoring.end(true); out.rides.push({ t: +t, len: +(ocean.time - rideStart).toFixed(1), pts, end: data.reason }); endT = ocean.time; } if (log) console.log(t, "END", data.reason); }
    else if (type === "duck") { out.ducks++; if (log) console.log(t, "DUCK", `z=${s.z.toFixed(1)}`); }
    else if (type === "land") { scoring.landing(data); out.lands[data.quality]++; if (data.air >= 0.3 || data.halves || data.flips) out.lands.scored = (out.lands.scored || 0) + 1; }
    if (tubeT > 0 && (type === "wipe" || type === "rideEnd")) { if (tubeT >= 0.5) out.tubes.push(`${tubeT.toFixed(1)}:${type === "wipe" ? data.reason : "end"}`); tubeT = 0; }
  }
  if (riding) scoring.frame(s, STEP, 3.5);
  if (s.mode === "ride" && s.inTube) tubeT += STEP;
  else if (tubeT > 0 && s.mode !== "wipe") { if (tubeT >= 0.5) out.tubes.push(`${tubeT.toFixed(1)}:out`); tubeT = 0; }
  if (back0 && !flag("--noreturn")) {
    if (endT === ocean.time) back0.rideEnded();
    const r = back0.frame(STEP, { s, riding, peakDist: Math.hypot(PEAK.x - s.x, PEAK.z - s.z) });
    if (r === "go") { out.returns++; if (log) console.log(ocean.time.toFixed(1), "BACK TO PEAK"); player.place(...lineup.peakSpot(ocean, PEAK, Math.random)); }
  }
}
const gaps = out.takeoffs.slice(1).map((t, i) => +(t - out.takeoffs[i]).toFixed(1));
console.log(JSON.stringify({ secs: SECS, seed: SEED, takeoffs: out.takeoffs.length, firstAt: out.takeoffs[0], gaps, wipes: out.wipes, tubes: out.tubes, lands: out.lands, ducks: out.ducks, returns: out.returns, rides: out.rides }));
