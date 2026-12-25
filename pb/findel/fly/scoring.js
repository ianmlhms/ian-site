/* Findel, fly part: three questions, one star each. Soft? In the middle? In the marked zone? A really hard landing earns none. */
import { APPROACH, SCORE } from "./config.js";

export function score(ss) {
  const t = ss.touch;
  if (!t || ss.phase === "around" || ss.phase === "gone") return { landed: false, stars: 0, vs: 0, offset: 0, dist: 0, bounce: ss.bounces, reason: ss.reason };
  const zoneRange = ss.zone || APPROACH.zone;
  const soft = t.vs <= SCORE.softVs, centre = Math.abs(t.offset) <= SCORE.centre, zone = t.dist >= zoneRange[0] && t.dist <= zoneRange[1];
  const hard = t.vs > SCORE.hardVs;
  return { landed: true, stars: hard ? 0 : +soft + +centre + +zone, vs: t.vs, offset: t.offset, dist: t.dist, bounce: ss.bounces, soft: soft && !hard, centre, zone, hard };
}
