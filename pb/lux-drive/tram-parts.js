/* The parts along the tram line, drawn in the painted low-poly look: a catenary pole, a stop shelter (the vehicle: tram-body.js).
 * +y is up, y = 0 the head of the rail.  Pure geometry on a PartBuilder: the view wraps it, the Node probes can count its faces. */
import { TRAM } from './config.js';

/** A catenary pole at the origin, the arm reaching towards +z (the track is on the +z side).  Heights are above the rail head. */
export function buildPole(b, { height = TRAM.catenary.height + 0.9, arm = TRAM.catenary.arm } = {}) {
  const COL = [0.34, 0.37, 0.39], INS = [0.7, 0.72, 0.7];
  b.box(-0.09, 0.09, -0.4, height, -0.09, 0.09, COL);                 // the pole (the foot is under the ground)
  b.box(-0.2, 0.2, -0.45, 0.35, -0.2, 0.2, [0.45, 0.46, 0.45]);          // the concrete foot
  b.box(-0.04, 0.04, height - 0.5, height - 0.42, 0.0, arm, COL);       // the arm
  b.box(-0.03, 0.03, height - 0.92, height - 0.5, arm - 0.06, arm + 0.02, INS);   // the insulator and the clamp for the wire
}

/** A stop shelter: a glass-and-steel canopy over the platform, open to the track, with the stop sign. Origin = the middle of the platform edge line,
 *  +z towards the back of the platform.  Heights are above the platform. */
export function buildShelter(b) {
  const STEEL = [0.32, 0.35, 0.37], GL = [0.62, 0.78, 0.82], SIGN = [0.05, 0.38, 0.62];
  for (const x of [-3.2, 3.2]) { b.box(x - 0.05, x + 0.05, 0, 2.7, 1.1, 1.2, STEEL); b.box(x - 0.05, x + 0.05, 0, 2.7, 2.2, 2.3, STEEL); }
  b.box(-3.5, 3.5, 2.7, 2.78, 0.9, 2.5, [0.86, 0.9, 0.9]);               // the roof
  b.box(-3.2, 3.2, 0.5, 2.1, 2.3, 2.34, GL, 0.5);                       // the glass back wall
  b.box(-1.6, 1.6, 0.45, 0.52, 1.5, 2.1, [0.5, 0.36, 0.22]);            // the bench
  b.box(-0.04, 0.04, 0, 2.9, 0.4, 0.48, STEEL);                          // the post of the stop sign
  b.box(-0.45, 0.45, 2.3, 3.2, 0.34, 0.4, SIGN, 0.3);                    // the sign: Luxtram blue
}
