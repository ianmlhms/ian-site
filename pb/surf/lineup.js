/* Back to the line-up after a ride (pure: the game and scripts/surf/sim.mjs use it). A ride usually ends far down the reef (100 m+
 * from the peak) with sets rolling through: paddling back takes a minute or more. So after a ride that ended more than
 * LINEUP.autoDist m from the peak, the surfer is taken back to the peak automatically, LINEUP.delay s after he is back on his board
 * (R / the wave card's button does it at once). Close to the peak he paddles himself. */
import { WAVE } from './config.js';

export const LINEUP = Object.freeze({ autoDist: 30, tutorialDist: 12, delay: 2.6 });

export function createLineupReturn() {
  let pending = false, t = 0;
  return {
    /** a ride has just ended (wipeout or clean) */
    rideEnded() { pending = true; t = LINEUP.delay; },
    cancel() { pending = false; },
    /** seconds left (for the HUD) or -1 */
    get left() { return pending ? t : -1; },
    /** once a frame; returns 'go' when it is time to go back */
    frame(dt, { s, riding, peakDist, autoDist = LINEUP.autoDist }) {
      if (!pending) return null;
      if (riding || s.mode === 'ride' || s.mode === 'air') { pending = false; return null; }
      if (peakDist <= autoDist) { pending = false; return null; }
      if (s.mode !== 'paddle') return null;            // still under water: the count starts when he is back on the board
      t -= dt;
      if (t > 0) return null;
      pending = false;
      return 'go';
    },
  };
}

/** A spot to wait at the peak: just outside where the waves pitch there (no broken water reaches it), facing out to sea.
 * Returns [x, z, phi] for surfer.place(). */
export function peakSpot(ocean, peak, rnd = Math.random) {
  void ocean;
  return [peak.x - 3 + rnd() * 6, peak.z - 4 + rnd() * 3, Math.PI / 2];
}

export const PEAK = Object.freeze({ x: WAVE.peakX + 16, z: 5 });
