/* Surf Spot: what happens to a rider who does not kick out before the end of the reef (4 Dec 2026)? Headless, the real modules at 120 Hz.
 * The autopilot rides every wave (turns, no barrel) with ap.toEnd (it does not kick out at the end: what a first-timer does). Prints
 * how each ride ended and where (x relative to WAVE.endX), and for wipeouts the break state there.
 *   node scripts/surf/reef-end.mjs [seconds=600] [seeds=4] */
import { createOcean } from "../../pb/surf/ocean.js";
import { createSurfer } from "../../pb/surf/surfer.js";
import { createAutopilot } from "../../pb/surf/autopilot.js";
import { createLineupReturn, peakSpot } from "../../pb/surf/lineup.js";
import { WAVE } from "../../pb/surf/config.js";

const [SECS = 600, SEEDS = 4] = process.argv.slice(2).map(Number);
const PEAK = { x: 16, z: 5 }, STEP = 1 / 120;
const ends = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const ocean = createOcean({ seed: seed * 13 + 1 });
  ocean.prime(13);
  const events = [];
  const player = createSurfer({ ocean, onEvent: (type, data) => events.push({ type, data }) });
  const { ap, input } = createAutopilot({ ocean, peak: PEAK });
  ap.on = true; ap.toEnd = true; ap.seed = seed; ap.trick = !!process.env.TRICK; ap.mix = !!process.env.TRICK; ap.spin = process.env.TRICK ? 1 : 0;
  const lineup = createLineupReturn();
  player.place(PEAK.x - 4, PEAK.z - 22, Math.PI / 2);
  let riding = false;
  for (let i = 0; i < SECS * 120; i++) {
    ocean.step(STEP);
    const s = player.s;
    player.step(STEP, input(s, STEP));
    while (events.length) {
      const { type, data } = events.shift();
      if (type === "takeoff") riding = true;
      else if ((type === "wipe" || type === "rideEnd") && riding) {
        riding = false; lineup.rideEnded();
        ends.push(`${type === "wipe" ? "WIPE " + data.reason : "end " + data.reason} x-endX=${(s.x - WAVE.endX).toFixed(0)} b=${s.b.toFixed(2)} gap=${(s.gap || 0).toFixed(1)} pocket=${s.pocket.toFixed(1)}`);
      }
    }
    if (lineup.frame(STEP, { s, riding, peakDist: Math.hypot(PEAK.x - s.x, PEAK.z - s.z) }) === "go") player.place(...peakSpot(ocean, PEAK, Math.random));
  }
}
console.log(ends.join("\n"));

// after the ride is over, somebody who keeps hitting jump must not get a string of rides of 0 seconds (and 0 points on the wave card)
let blips = 0;
for (let seed = 1; seed <= 10; seed++) {
  const ocean = createOcean({ seed });
  ocean.prime(13);
  let up = 0, over = -1;
  const player = createSurfer({ ocean, onEvent: (type) => { if (type === "takeoff") up = ocean.time; if (type === "rideEnd") { over = ocean.time; if (ocean.time - up < 1.5) blips++; } } });
  const { ap, input } = createAutopilot({ ocean, peak: PEAK });
  ap.on = true; ap.toEnd = true;
  player.place(PEAK.x, 3, -Math.PI / 2);
  for (let i = 0; i < 70 * 120 && !(over > 0 && ocean.time - over > 5); i++) {
    ocean.step(STEP);
    player.step(STEP, over > 0 ? { steer: 0, up: true, down: false, jumpPressed: i % 20 === 0, downPressed: false } : input(player.s, STEP));
  }
}
console.log(blips ? `FAIL ${blips} rides under 1.5 s after the end` : "ok   no new ride starts on the faded wave");
process.exit(blips ? 1 : 0);
