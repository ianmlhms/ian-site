/* The autopilot (flows, screenshots, recordings, scripts/surf/sim.mjs): paddles to the peak, duck dives under whitewater, takes the next
 * wave and rides it like a decent player: down the line ahead of the curl with bottom and top turns, now and then an air at the top
 * of the face (ap.trick; a spin on every second one when ap.spin, let go in time so it lands on the half turn), the barrel on request
 * (ap.tube: holds the pocket, pumps when the foam ball comes close, kicks out of the mouth when the tube gets too tight; ap.mix: the
 * barrel on about every second wave, turns and airs on the others; ap.hold: waits in the line-up, facing the sea; ap.leave: kicks out).
 * The other surfers (bots.js) ride with it too. Pure (no
 * THREE, no DOM): the game and the headless simulator use the same code. */
import { clamp, wrapAngle } from './noise.js';
import { dangerAhead, upflow } from './surfer.js';
import { SURF, WAVE } from './config.js';

const AIR_GAP = 4.5;          // s at least between two airs (+ up to AIR_JITTER)
const AIR_JITTER = 3;
const SETUP_FRAC = 1.1;       // setting up the barrel: wave lengths in front of the crest he holds
const SETUP_STALL_REL = 0.55;   // and he stalls only below this share of the wave's height (tuned below)
const TUBE_EXIT_FOAM = 2.6;   // m: the pocket is this tight -> race out of the mouth (a decent player does not wait for the foam)

export function createAutopilot({ ocean, peak }) {
  const ap = { on: false, hold: false, leave: false, trick: false, stall: false, tube: false, duck: true, spin: 0, flip: false, flipped: false, jumpAt: 0, rideT: 0, mix: false, tubeWave: false, greedy: false, toEnd: false, phase: 'drop', nextAir: 0, airs: 0, spinNow: 0, decideT: 0, tubeCmd: 0, seed: 1 };
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: -1, crestY: 0, h: 0, e: 0 };
  const tmp = { b: 0, hf: 1, h: 0, e: 0 };
  const rand = () => { ap.seed = (ap.seed * 16807) % 2147483647; return ap.seed / 2147483647; };

  /** The angle on the face that keeps him at `frac` wave lengths in front of the crest (low on the face ~0.8): the board has to point
   * down through the water that runs up the face (upflow), plus a correction up or down. */
  function holdLine(s, frac) {
    const L = smp.w.L, m = Math.min(4, Math.hypot(1, smp.gx, smp.gz));
    const pErr = clamp((smp.p - frac * L) / L, -1, 1);          // + = too far out in front (low), - = too high up the face
    const flow = upflow(smp, m), up = 4 * pErr * m;
    const through = Math.max(2.5, Math.hypot(s.vx, up - flow));
    return Math.asin(clamp((up - flow) / through, -0.97, 0.6));
  }

  /** In the barrel (wanted, or he ended up there): hold the pocket. Decides every 0.22 s (a player's reaction), so it is not perfect. */
  function tubeRide(s, inp, dt) {
    const L = smp.w.L;
    // out of the mouth: when the pocket gets tight, after the tube he planned for this wave (1.5-5 s in, out ~2 s later), or when he did not want it
    if (!ap.exitAt) ap.exitAt = ap.greedy ? 99 : 1.5 + rand() * 3.5;
    const leave = s.foamD < TUBE_EXIT_FOAM || s.tubeT > ap.exitAt || !wantTube();
    const want = leave ? (wantTube() ? -4 : -14) : clamp(s.foamD * 0.3, 0.5, 2);      // m behind the curl he aims for
    ap.decideT -= dt;
    if (ap.decideT <= 0) {
      ap.decideT = 0.2;
      // where he will be in a moment (the curl's speed against his): + = too deep (foam side), - = too far out in front
      const e = s.pocket + (ocean.peelSpeed(smp.w) - s.vx) * 1.4 - want;
      ap.tubeCmd = e > 0.4 ? 1 : e < -0.8 ? -1 : 0;
    }
    const target = holdLine(s, 0.8);
    void L;
    inp.up = ap.tubeCmd > 0;
    inp.down = ap.tubeCmd < 0 || smp.gap < 3;                     // crouched (pumping or not) under the roof
    return target;
  }

  const wantTube = () => ap.tube || (ap.mix && ap.tubeWave);

  /** One frame of input for surfer state s. */
  function input(s, dt) {
    const inp = { steer: 0, up: false, down: false, jump: false, jumpPressed: false, downPressed: false };
    if (s.mode === 'paddle') {
      ap.rideT = 0; ap.phase = 'drop'; ap.exitAt = 0;
      const nxt = ocean.nextArrival();
      const d = Math.hypot(peak.x - s.x, peak.z - s.z);
      let want;
      const go = !ap.hold && nxt && nxt.in < 3.4 && nxt.in > -1.5 && d < 30;
      if (go) want = -Math.PI / 2;
      else if (d > 3) want = Math.atan2(peak.z - s.z, peak.x - s.x);
      else want = ap.hold ? Math.PI / 2 : -Math.PI / 2;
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
      if (ap.rideT === 0) ap.tubeWave = rand() < 0.5;
      ap.inSetup = false;
      ap.rideT += dt;
      const tube = wantTube() && s.x < WAVE.endX - 70;            // no new barrel just before the end of the reef
      ocean.sample(s.x, s.z, s.y + 0.3, smp);
      const h = Math.max(1.5, smp.h || 3);
      const rel = s.y / h;
      const curlNear = s.pocket > -3.5 && smp.b > 0.8;           // the curl is right behind him (or over him)
      let target;
      if (ap.rideT < 0.8) target = -1.25;                       // the drop
      else if (!s.inTube && (ap.leave || (!ap.toEnd && (s.x > WAVE.endX - 10 || (s.x > WAVE.endX - 40 && s.pocket < -6))))) { target = 1.45; inp.up = s.pocket < -4; }   // the reef ends (it closes out there): kick out over the back, well ahead of the curl
      else if (smp.w && (s.inTube || (tube && s.pocket > -9 && smp.b > 0.75) || (smp.gap < 3.2 && smp.b > 0.84))) target = tubeRide(s, inp, dt);   // (the lip over him: low in the pocket, out the front)
      else if (ap.stall) { target = 0.25; inp.down = true; }
      else if (tube && smp.w && s.pocket > -40 && ap.rideT > 1.6) {
        // setting up the barrel: stall low on the face (crouch, the hand in the water) until the curl catches up
        target = holdLine(s, SETUP_FRAC);
        inp.down = s.speed > 6.5 && rel < SETUP_STALL_REL;
        ap.inSetup = true;
      }
      else if (curlNear) {
        // the lip is coming down right behind him: race down the line, low on the face, pumping
        target = -0.12 - clamp((rel - 0.35) * 1.2, -0.3, 0.5);
        inp.up = true; ap.phase = 'down';
      } else if (ap.phase === 'cut' || (s.pocket < -26 && s.pocket > -90 && ap.rideT > 3 && ap.phase === 'top' && rel > 0.5 && s.speed > 7)) {
        // far out on the shoulder, away from the steep part: a cutback from high on the face, down and back towards the curl, then
        // down the line again
        if (ap.phase !== 'cut') { ap.phase = 'cut'; ap.cutDir = 1; }
        if (Math.cos(s.phi) < -0.35 || s.pocket > -16 || rel < 0.2) ap.cutDir = -1;
        target = ap.cutDir > 0 ? -2.4 : -0.35;
        if (ap.cutDir < 0 && Math.cos(s.phi) > 0.6) ap.phase = 'down';
      } else {
        // down the line with turns: a bottom turn low on the face, up to the top, a top turn back down
        if (ap.phase === 'drop' || ap.phase === 'down') { if (rel < 0.3 || (ap.phase === 'drop' && rel < 0.4)) ap.phase = 'bottom'; }
        else if (ap.phase === 'bottom') { if (s.phi > 0.45 || rel > 0.55) ap.phase = 'up'; }
        else if (ap.phase === 'up') { if (rel > (ap.trick ? 0.72 : 0.66) || (rel > 0.4 && smp.gz < 0.12) || smp.gap < 1.5) ap.phase = 'top'; }
        else if (ap.phase === 'top') { if (s.phi < -0.55) ap.phase = 'down'; }
        target = ap.phase === 'bottom' ? 0.75 : ap.phase === 'up' ? 0.4 : ap.phase === 'top' ? -0.9 : -0.55;
        inp.up = ap.phase === 'up' || (ap.phase === 'down' && rel > 0.45);
        // an air: at the top of the face going up it, fast, ahead of the curl, not too often
        if (ap.trick && (ap.phase === 'top' && s.phi < -0.1 && s.phi > -0.7) && ap.rideT > 2.2 && ocean.time > ap.nextAir && rel > 0.55 && smp.gz > 0.1 && s.speed > 8 && smp.b < 0.85 && s.pocket < -5) {
          inp.jumpPressed = true; ap.jumpAt = ocean.time;
          ap.nextAir = ocean.time + AIR_GAP + rand() * AIR_JITTER;
          ap.airs++;
          ap.spinNow = ap.spin && ap.airs % 2 === 0 ? ap.spin : 0;
        }
      }
      if (smp.gap < 3.6 && smp.b > 0.84) inp.down = true;          // a lip over him: duck under it (in time: it comes down fast)
      // smooth, firm turns (not flat-out steering all the time: like a player who rides with feel)
      inp.steer = clamp(wrapAngle(target - s.phi) * 1.8, -0.85, 0.85);
    } else if (s.mode === 'air') {
      // spin while there is time for it, let go past ~150 degrees: the board finishes the half turn on its own
      const spinning = ap.spinNow && Math.abs(s.spin) < Math.PI * 0.82 && s.airLeft > 0.32;
      inp.steer = spinning ? ap.spinNow : 0;
      inp.up = !ap.flip && s.airT > 0.1 && s.airLeft > 0.25;
      if (ap.flip && !ap.flipped && s.airT > 0.06) { inp.jumpPressed = true; ap.flipped = true; }
    }
    if (s.mode !== 'air') ap.flipped = false;
    return inp;
  }
  return { ap, input };
}
