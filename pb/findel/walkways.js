/* Where people walk between a plane and the building: from the foot of the stairs to a real door. The world paints it, the renderer walks it.
 * Stands out on the apron (bus) and bridge stands have none. */
import { STANDS, SIZES } from './airport.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const PIER_DOOR_Z = -415.2;      // south end of pier B

function build(s) {
  if (s.kind !== 'pax' || /^V(2|3)|^G/.test(s.id) || (s.bridge && !/^A1[24]$/.test(s.id) && s.id[0] !== 'B')) return null;
  const { nose, body } = SIZES[s.size], c = Math.cos(s.h), n = Math.sin(s.h), a = nose - 5, w = -(body + 10.5);
  const start = [s.x + c * a - n * w, s.z + n * a + c * w];
  if (s.id[0] === 'V') {      // V10 to V13: beside the service roads to the end of the pier
    const east = s.x > 465, x = east ? 472 : 459.5;
    return [start, [x, start[1]], [x, -411], [east ? 468 : 462, PIER_DOOR_Z]];
  }
  if (s.id[0] === 'B') {      // the glass staircase with the gate number on the side of the pier
    const e = s.x > 465 ? 1 : -1, low = clamp(s.z, -552, -420);
    return [start, [465 + e * 10.5, low + 3], [465 + e * 8.1, low + 0.3]];
  }
  if (/^A1[24]$/.test(s.id)) return [start, [start[0], -552.8]];
  return null;
}
export const WALKWAYS = Object.fromEntries(STANDS.map((s) => [s.id, build(s)]));
