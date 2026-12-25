/* Findel, fly part: approach frame (s, y, c) to airport frame (x, y, z) and back. */
import { RUNWAY } from "../airport.js";
export function createFrame(dir) {
  const back = dir !== "06";       // "24" flies towards -x
  const sign = back ? -1 : 1, x0 = back ? RUNWAY.x1 - RUNWAY.thresholdOffset : RUNWAY.x0 + RUNWAY.thresholdOffset, h0 = back ? Math.PI : 0;
  return {
    sign, h0,
    x: (s) => x0 + sign * s, z: (c) => sign * c, h: (psi) => h0 + psi,
    /** Wind given in the airport frame (blowing towards `dir` radians, `kt` knots) as along / cross in m/s. */
    wind: (towards, kt) => ({ along: Math.cos(towards - h0) * kt * 0.514444, cross: Math.sin(towards - h0) * kt * 0.514444 }),
  };
}
