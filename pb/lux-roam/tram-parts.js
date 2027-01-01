/* The parts beside the track of the Luxtram, drawn in the painted low-poly look: a catenary pole and a stop shelter (the vehicle: pb/lux-drive/tram-body.js).
 * Pure geometry on a PartBuilder: the view wraps it, the Node probes can count its faces. */
import { TRAM } from './config.js';

/** A catenary pole at the origin. Its arm reaches `arm` metres towards +z and holds the contact wire there.  Heights are above the rail head. */
export function buildPole(b, { arm = TRAM.catenary.arm } = {}) {
  const COL = [0.34, 0.37, 0.39], INS = [0.62, 0.42, 0.34], wire = TRAM.catenary.height, top = wire + 1.5;
  // a round mast, slimmer towards the top, on its foot
  const SIDES = 8, ring = (y, r) => Array.from({ length: SIDES + 1 }, (_, i) => [Math.cos((i / SIDES) * 2 * Math.PI) * r, y, Math.sin((i / SIDES) * 2 * Math.PI) * r]);
  const low = ring(-0.4, 0.115), high = ring(top, 0.075);
  for (let i = 0; i < SIDES; i++) b.quad(low[i], low[i + 1], high[i + 1], high[i], COL, 0, [0, 1, 0]);
  b.box(-0.2, 0.2, -0.45, 0.12, -0.2, 0.2, [0.45, 0.46, 0.45]);
  // a slim bar in the plane of the arm, from [y, z] to [y, z]
  const bar = ([y0, z0], [y1, z1], r, colour) => {
    const l = Math.hypot(y1 - y0, z1 - z0), ny = ((z1 - z0) / l) * r, nz = (-(y1 - y0) / l) * r, mid = [0, (y0 + y1) / 2, (z0 + z1) / 2];
    for (const s of [-1, 1]) {
      b.quad([-r, y0 + s * ny, z0 + s * nz], [r, y0 + s * ny, z0 + s * nz], [r, y1 + s * ny, z1 + s * nz], [-r, y1 + s * ny, z1 + s * nz], colour, 0, mid);
      b.quad([s * r, y0 - ny, z0 - nz], [s * r, y0 + ny, z0 + nz], [s * r, y1 + ny, z1 + nz], [s * r, y1 - ny, z1 - nz], colour, 0, mid);
    }
  };
  const root = [wire + 0.75, 0.08], end = [wire + 0.62, arm + 0.25];
  bar(root, [wire + 0.74, 0.42], 0.055, INS);
  bar(root, end, 0.032, COL);
  bar([top - 0.12, 0.05], [wire + 0.66, arm * 0.72], 0.016, COL);        // the stay
  bar([wire + 0.64, arm - 0.45], [wire + 0.12, arm - 0.3], 0.018, COL);  // the light arm that holds the wire
  bar([wire + 0.13, arm - 0.32], [wire + 0.02, arm], 0.014, COL);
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
