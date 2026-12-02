/* The autopilot (flows, screenshots, scripts/surf/sim.mjs): paddles to the peak, duck dives under whitewater, takes the next wave,
 * rides it with turns, airs on request. Pure (no THREE, no DOM): the game and the headless simulator use the same code. */
import { clamp, wrapAngle } from './noise.js';
import { dangerAhead } from './surfer.js';

export function createAutopilot({ ocean, peak }) {
  const ap = { on: false, trick: false, stall: false, tube: false, duck: true, spin: 0, flip: false, flipped: false, jumpAt: 0, rideT: 0 };
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  const tmp = { b: 0, hf: 1, h: 0, e: 0 };

  /** One frame of input for surfer state s. */
  function input(s, dt) {
    const inp = { steer: 0, up: false, down: false, jump: false, jumpPressed: false, downPressed: false };
    if (s.mode === 'paddle') {
      ap.rideT = 0;
      const nxt = ocean.nextArrival();
      const d = Math.hypot(peak.x - s.x, peak.z - s.z);
      let want;
      const go = nxt && nxt.in < 3.4 && nxt.in > -1.5 && d < 30;
      if (go) want = -Math.PI / 2;
      else if (d > 3) want = Math.atan2(peak.z - s.z, peak.x - s.x);
      else want = -Math.PI / 2;
      inp.steer = clamp(wrapAngle(want - s.phi) * 2, -1, 1);
      inp.up = go || d > 3;
      if (s.caught) inp.jumpPressed = true;
      // whitewater about to reach him: duck dive (what a player does when the HUD says so)
      else if (ap.duck && !go && s.duckCool <= 0) {
        if (dangerAhead(ocean, s.x, s.z, 3, tmp)) inp.downPressed = true;
      }
    } else if (s.mode === 'duck') {
      inp.up = true; inp.down = true;
    } else if (s.mode === 'ride') {
      ap.rideT += dt;
      ocean.sample(s.x, s.z, s.y + 0.3, smp);
      const h = Math.max(1.5, smp.h || 3);
      const rel = s.y / h;
      const late = smp.b > 0.85;
      let target = ap.rideT < 0.8 ? -1.25 : -0.35 - (late ? 0.25 : 0) - (rel - (ap.trick && !late ? 0.68 : late ? 0.3 : 0.45)) * 2.2;
      if (ap.stall) { target = 0.25; inp.down = true; }
      if (ap.tube && smp.w && ap.rideT > 0.8) {
        // tube riding: hold the pocket (on the lower face, about 0.8 L in front of the crest) a few metres behind the peeling curl
        const behind = ocean.peelX(smp.w) - s.x, L = smp.w.L;
        const pErr = clamp((smp.p - 0.8 * L) / L, -1, 1);
        target = clamp(-0.22 + pErr * 0.5 + (behind < 1.5 ? 0.1 : 0), -0.6, 0.25);
        inp.down = behind > -2 && behind < 3; inp.up = behind > 5;
      }
      inp.steer = clamp(wrapAngle(target - s.phi) * 2, -1, 1);
      if (ap.trick && ap.rideT > 2.2 && rel > 0.55 && smp.gz > 0.15) { inp.jumpPressed = true; ap.jumpAt = ocean.time; }
    } else if (s.mode === 'air') {
      inp.steer = ap.spin && s.airT < 0.35 ? ap.spin : 0;
      inp.up = !ap.flip && s.airT > 0.1 && s.airT < 0.6;
      if (ap.flip && !ap.flipped && s.airT > 0.06) { inp.jumpPressed = true; ap.flipped = true; }
    }
    if (s.mode !== 'air') ap.flipped = false;
    return inp;
  }
  return { ap, input };
}
