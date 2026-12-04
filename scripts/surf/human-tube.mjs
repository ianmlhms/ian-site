/* Surf Spot: can a human hold the barrel with the HUD's warning? (4 Dec 2026). Headless, the real modules at 120 Hz. The autopilot
 * gets him into the barrel (ap.tube, ap.greedy); inside, a "human" takes over who only knows what the HUD tells him: he stalls
 * (crouch) to stay deep, and when the HUD says "Méi séier!" (the same rule as main.js) he pumps, REACT s later, until the warning has
 * been gone for a moment; after a planned time he pumps out of the mouth. Prints how the tubes ended (out / foam / lip).
 *   node scripts/surf/human-tube.mjs [seconds=600] [react=0.3] [seeds=3] */
import { createOcean } from "../../pb/surf/ocean.js";
import { createSurfer } from "../../pb/surf/surfer.js";
import { createAutopilot } from "../../pb/surf/autopilot.js";
import { createLineupReturn, peakSpot } from "../../pb/surf/lineup.js";
import { SURF } from "../../pb/surf/config.js";

const [SECS = 600, REACT = 0.3, SEEDS = 3] = process.argv.slice(2).map(Number);
const PEAK = { x: 16, z: 5 }, STEP = 1 / 120;
const ends = { out: 0, foam: 0, lip: 0, other: 0 }, lengths = [], warnLead = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const ocean = createOcean({ seed: seed * 31 });
  ocean.prime(13);
  const events = [];
  const player = createSurfer({ ocean, onEvent: (type, data) => events.push({ type, data }) });
  const { ap, input } = createAutopilot({ ocean, peak: PEAK });
  ap.on = true; ap.tube = true; ap.greedy = true; ap.seed = seed;
  const lineup = createLineupReturn();
  player.place(PEAK.x - 4, PEAK.z - 22, Math.PI / 2);
  let riding = false, human = null, tubeStart = 0;
  const warnQueue = [];
  for (let i = 0; i < SECS * 120; i++) {
    ocean.step(STEP);
    const s = player.s, now = ocean.time;
    let inp = input(s, STEP);
    if (s.mode === "ride" && s.inTube && !human) { human = { pumpUntil: 0, plan: 3 + ((seed * 7 + i) % 50) / 10, warnOn: -1 }; tubeStart = now; }
    if (human && s.mode === "ride") {
      const gap = s.foamD - s.pocket;
      const warn = s.inTube && s.foamD < 50 && (gap < SURF.foamWarnD || (s.foamClose > 0.3 && gap / s.foamClose < SURF.foamWarnT));
      warnQueue.push({ t: now, warn });
      while (warnQueue.length && warnQueue[0].t < now - REACT) warnQueue.shift();
      const seen = warnQueue[0] && warnQueue[0].warn;           // what he saw REACT s ago
      if (warn && human.warnOn < 0) human.warnOn = now;
      if (seen) human.pumpUntil = now + 0.5;
      const leaving = now - tubeStart > human.plan;
      const pumping = leaving || now < human.pumpUntil;
      inp = { ...inp, up: pumping, down: !leaving && !(pumping && !process.env.BOTH) };
    }
    player.step(STEP, inp);
    while (events.length) {
      const { type, data } = events.shift();
      if (type === "takeoff") riding = true;
      else if (type === "wipe" || type === "rideEnd") {
        if (human) { ends[type === "wipe" ? (ends[data.reason] !== undefined ? data.reason : "other") : "out"]++; lengths.push(+(now - tubeStart).toFixed(1)); if (type === "wipe" && data.reason === "foam" && human.warnOn > 0) warnLead.push(+(now - human.warnOn).toFixed(2)); }
        riding = false; human = null; lineup.rideEnded();
      }
    }
    if (human && !s.inTube && s.mode === "ride" && s.tubeT === 0) { ends.out++; lengths.push(+(now - tubeStart).toFixed(1)); human = null; }
    if (lineup.frame(STEP, { s, riding, peakDist: Math.hypot(PEAK.x - s.x, PEAK.z - s.z) }) === "go") player.place(...peakSpot(ocean, PEAK, Math.random));
  }
}
console.log(JSON.stringify({ react: REACT, ends, foamShare: +(ends.foam / Math.max(1, ends.out + ends.foam + ends.lip + ends.other)).toFixed(2), warnBeforeFoamCatch: warnLead.sort((a, b) => a - b), tubeLengths: lengths.sort((a, b) => a - b).join(" ") }));
