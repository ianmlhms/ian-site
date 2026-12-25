/* Where the living airport happens (metres, see DESIGN.md) and how to walk or drive along it. No THREE: tests run this in node.
 * Traffic keeps right: on the forecourt the kerb lane at the terminal (z -665) runs towards +x. */
export const DECK = { x0: 676, x1: 850, z0: -684, z1: -642, y: 10.06 };
export const DOORS = [731, 767, 794];                 // x of the sliding doors in the terminal front
export const DOOR_Z = -642.3;
export const PAVE_Z = -659;                           // the walking line between bollards and shop fronts
export const CROSSING_X = 784.8;                      // zebra over the avenue
export const LANE_Z = -665.1;
export const PLATFORM = { x0: 873, x1: 938, z0: -657.5, z1: -652.5, walk: -653.6 };
export const TRAM_Z = -650.4;
export const EXIT_X = 794.2;                          // walkway along the east edge of the car park
export const BUS_STOP_X = 736;
export const KERB_STOPS = { taxi: [787, 776], car: [712, 752] };

export const KERB_ROAD = [[458, -665.6], [636, -664.6], [670, LANE_Z], [908, -664.6], [930, -668.6], [982, -669.6], [997, -674.6], [1008, -680.6], [1044, -705.6], [1054, -716], [1076, -734], [1091, -756], [1098, -779], [1112, -844], [1123, -897], [1134, -952], [1144, -998]];
/* the access road of the car park, south to north, its middle */
const ACCESS = [[800, -671], [798, -677], [798, -685], [797.6, -696], [796.2, -710], [796.2, -723], [798, -751]];
const accessAt = (z) => { for (let i = 1; i < ACCESS.length; i++) { const [ax, az] = ACCESS[i - 1], [bx, bz] = ACCESS[i]; if (z >= bz) return ax + (bx - ax) * Math.max(0, (az - z) / (az - bz)); } return ACCESS.at(-1)[0]; };
const access = (z, side) => [...ACCESS.filter((p) => p[1] > z + 3).map(([x, pz]) => [x + side, pz]), [accessAt(z) + side, z]];

/** bay = { x, z, ax, az }: the stall and the point of its aisle beside it */
export function carIn(bay) {
  const north = access(bay.az - 1.2, 1.5);
  return [[467, -665.6], [636, -664.6], [670, LANE_Z], [794, -665], ...north, [bay.ax + 2.5, bay.az - 1.2], [bay.x, (bay.z + bay.az) / 2], [bay.x, bay.z]];
}
export function carOut(bay) {
  const south = access(bay.az + 1.2, -1.5).reverse();
  return [[bay.x, bay.z], [bay.ax, bay.az + 1.2], [accessAt(bay.az) - 4, bay.az + 1.2], ...south, [803, -664.9], ...KERB_ROAD.slice(3)];
}
export function walkFromCar(bay, door) {
  return [[bay.x + 1.24, bay.z], [bay.x + 1.24, bay.az], [EXIT_X, bay.az], [EXIT_X, -683.6], [CROSSING_X, -683.6], [CROSSING_X, -661], [CROSSING_X, PAVE_Z], [door, PAVE_Z], [door, DOOR_Z]];
}
export const walkFromKerb = (x, door) => [[x, -662.6], [x, PAVE_Z], [door, PAVE_Z], [door, DOOR_Z]];
export const walkFromTram = (x, door) => [[x, -651.9], [x, PLATFORM.walk], [PLATFORM.x0, PLATFORM.walk], [862, -657], [848, PAVE_Z], [door, PAVE_Z], [door, DOOR_Z]];
export const reversed = (path) => [...path].reverse();

/** height of the ground a walker or car stands on */
export function heights(groundY) {
  const plat = Math.max(groundY(880, -655), groundY(930, -655)) + 0.45;
  return (x, z) => {
    if (x >= DECK.x0 && x <= DECK.x1 && z >= DECK.z0 && z <= DECK.z1) return DECK.y;
    if (x > DECK.x1 && x < PLATFORM.x0 && z > -661 && z < -651) return DECK.y + (plat - DECK.y) * (x - DECK.x1) / (PLATFORM.x0 - DECK.x1);
    if (x >= PLATFORM.x0 && x <= PLATFORM.x1 && z >= PLATFORM.z0 && z <= PLATFORM.z1) return plat;
    return groundY(x, z) + 0.33;
  };
}

/** moves o (x, z, h, i) along o.path by step metres; true when it has arrived. `back` = backing out of a bay: nose stays where it was. */
export function follow(o, step) {
  let left = step;
  while (o.i < o.path.length) {
    const tx = o.path[o.i][0], tz = o.path[o.i][1], dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d > 0.01) o.h = Math.atan2(dz, dx) + (o.back && o.i === 1 ? Math.PI : 0);
    if (d > left) { o.x += dx / d * left; o.z += dz / d * left; return false; }
    o.x = tx; o.z = tz; left -= d; o.i++;
  }
  return true;
}
export const place = (o, path) => { o.path = path; o.i = 1; o.x = path[0][0]; o.z = path[0][1]; return o; };
