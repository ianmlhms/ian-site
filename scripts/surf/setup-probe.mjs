/* Surf Spot: how the autopilot sets up the barrel (4 Dec 2026). Headless, the real modules at 120 Hz, ap.tube on every wave.
 * Prints, while it stalls for the curl (ap.inSetup), how high on the face he is (height / wave height: median, share above 0.7) and the
 * tube lengths. Usage: node scripts/surf/setup-probe.mjs [seconds=300] [seeds=3] */
import { createOcean } from "../../pb/surf/ocean.js";
import { createSurfer } from "../../pb/surf/surfer.js";
import { createScoring } from "../../pb/surf/scoring.js";
import { createAutopilot } from "../../pb/surf/autopilot.js";
import { createLineupReturn, peakSpot } from "../../pb/surf/lineup.js";

const [SECS = 300, SEEDS = 3] = process.argv.slice(2).map(Number);
const PEAK = { x: 16, z: 5 }, STEP = 1 / 120;
const rels = [], tubes = [];
let setupT = 0;
for (let seed = 1; seed <= SEEDS; seed++) {
  const ocean = createOcean({ seed: seed * 17 });
  ocean.prime(13);
  const events = [];
  const player = createSurfer({ ocean, onEvent: (type, data) => events.push({ type, data }) });
  const scoring = createScoring({});
  const { ap, input } = createAutopilot({ ocean, peak: PEAK });
  ap.on = true; ap.tube = true; ap.seed = seed;
  const lineup = createLineupReturn();
  player.place(PEAK.x - 4, PEAK.z - 22, Math.PI / 2);
  let riding = false;
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  for (let i = 0; i < SECS * 120; i++) {
    ocean.step(STEP);
    const s = player.s;
    player.step(STEP, input(s, STEP));
    while (events.length) {
      const { type, data } = events.shift();
      if (type === "takeoff") { riding = true; scoring.start(s.waveId, { late: data.late }); }
      else if ((type === "wipe" || type === "rideEnd") && riding) { riding = false; scoring.end(type === "rideEnd"); lineup.rideEnded(); }
    }
    if (riding) { scoring.frame(s, STEP, 3); }
    if (lineup.frame(STEP, { s, riding, peakDist: Math.hypot(PEAK.x - s.x, PEAK.z - s.z) }) === "go") player.place(...peakSpot(ocean, PEAK, Math.random));
    if (s.mode === "ride" && ap.inSetup) { ocean.sample(s.x, s.z, s.y + 0.3, smp); if (smp.h > 1) { rels.push(s.y / smp.h); setupT += STEP; } }
    const tt = scoring.st.tubes; while (tt.length) tubes.push(tt.shift());
  }
}
rels.sort((a, b) => a - b);
tubes.sort((a, b) => a - b);
const q = (arr, f) => (arr.length ? arr[Math.floor(arr.length * f)].toFixed(2) : "-");
console.log(JSON.stringify({ setupSeconds: +setupT.toFixed(1), relMedian: q(rels, 0.5), relP90: q(rels, 0.9), above07: rels.length ? +(rels.filter((r) => r > 0.7).length / rels.length).toFixed(2) : 0,
  tubes: tubes.length, tubeMedian: q(tubes, 0.5), short: tubes.filter((t) => t < 2).length, list: tubes.map((t) => +t.toFixed(1)).join(" ") }));
