// The side of a house that looks at its street, with the place of the door and
// of the garage. The walls (building-mesh.js) and the yards (yards.js) share it.
import { hash01, isInnerCity } from './quarters.js';
import { pavedAt } from './streets.js';
import { STYLE } from './building-style.js';
const BAY = 2.9, // m of wall for a window or a door
  REACH = 34, // m from the middle of a house to its street
  SERVICE = 9,
  BEHIND_SERVICE = 9, // m: a yard road only counts if the street is much further
  FACING = 0.6,
  GARDEN = [3, 24]; // m of lawn from the house to the footway: a tall house this far back has a garden in front, no shop
export const TRAIT = Object.freeze({ front: 1, old: 2, barn: 4, garage: 8, gable: 16, upper: 32 });
export const bays = (len) => (len < 1.7 ? 0 : Math.max(1, Math.floor(len / BAY)));

function streetOf(world, x, z) {
  let best = null,
    least = Infinity;
  for (const e of world.area(x, z, REACH)) {
    if (e.tube || e.bridge || e.kind < 2) continue;
    const dx = e.b.x - e.a.x,
      dz = e.b.z - e.a.z,
      t = Math.max(0, Math.min(1, ((x - e.a.x) * dx + (z - e.a.z) * dz) / (e.len * e.len))),
      X = e.a.x + dx * t,
      Z = e.a.z + dz * t,
      dist = Math.hypot(x - X, z - Z),
      cost = dist - e.w + (e.kind === SERVICE ? BEHIND_SERVICE : 0);
    if (dist < REACH && cost < least) {
      least = cost;
      best = { e, x: X, z: Z };
    }
  }
  return best;
}

export const footway = (e) => (e.flags & 3 ? (e.kind <= 4 ? 1.85 : 1.43) + 0.75 : 0.7);
// The garden of a tall house keeps the width of a footway from a main road, even where no footway is mapped: a car on the shoulder needs it.
const MAIN_FOOTWAY = { kind: 4, flags: 1 };
export const gardenEdge = (f, e) => footway(f.tall && e.kind <= 4 ? MAIN_FOOTWAY : e);
// From the front of the house to the line behind the footway.
export function depthAt(world, f, u) {
  let v = 0;
  for (let k = 0; k < 14; k++) {
    const q = world.near(...before(f, u, v)),
      room = q ? q.dist - q.e.w - gardenEdge(f, q.e) : 10;
    if (room < 0.1) return v + room;
    v += Math.min(10, room);
    if (v > GARDEN[1]) return Infinity;
  }
  return v;
}
/** The style of a house with `depth` metres of lawn in front: a tall one far enough back has a garden and a door instead of a shop. */
export function setBack(style, depth) {
  const kind = style & 7,
    garden = (kind === STYLE.town || kind === STYLE.apartment) && depth >= GARDEN[0] && depth <= GARDEN[1];
  return { garden, style: garden ? kind : style };
}
// Metres of lawn between the middle of a front and its footway, 0 where the ground is paved.
function lawnBefore(world, f) {
  if (!f?.road || f.len < 4.5) return 0;
  const depth = depthAt(world, f, f.len / 2);
  if (!(depth >= GARDEN[0] && depth <= GARDEN[1])) return 0;
  const [x, z] = before(f, f.len / 2, depth / 2),
    [i, j] = [Math.floor(x / 250), Math.floor(z / 250)];
  return isInnerCity(i * 250, j * 250) || pavedAt(world.streets.get(i * 4096 + j), x, z) ? 0 : depth;
}

const OLD_SHARE = 0.68; // of the village houses, with stone frames and shutters
export const isOld = (b) => (b.style & 7) === STYLE.house && hash01(b.id * 7 + 3) < OLD_SHARE;

const known = new WeakMap();
export function frontOf(b, world) {
  if (known.has(b)) return known.get(b);
  const { pts, cx, cz } = b,
    n = pts.length / 2,
    road = streetOf(world, cx, cz);
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += pts[2 * j] * pts[2 * i + 1] - pts[2 * i] * pts[2 * j + 1];
  const turn = area > 0 ? 1 : -1;
  let side = null,
    most = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      ax = pts[2 * i],
      az = pts[2 * i + 1],
      dx = pts[2 * j] - ax,
      dz = pts[2 * j + 1] - az,
      len = Math.hypot(dx, dz);
    if (len < 2) continue;
    const nx = (turn * dz) / len,
      nz = (-turn * dx) / len,
      d = road && Math.hypot(road.x - cx, road.z - cz),
      facing = d ? ((road.x - cx) * nx + (road.z - cz) * nz) / d : 1;
    if (facing < FACING || len * facing <= most) continue;
    most = len * facing;
    side = { i, ax, az, dx: dx / len, dz: dz / len, nx, nz, len };
  }
  const style = b.style & 7,
    old = isOld(b),
    pick = hash01(b.id * 13 + 11);
  let front = null;
  if (side) {
    const cells = bays(side.len),
      house = style === STYLE.house && !(b.style & 8),
      last = pick * 10 - Math.floor(pick * 10) < 0.5 ? 0 : cells - 1,
      barn = house && old && side.len > 13 && b.eave > 4.2 && pick < 0.6,
      garage = house && !old && cells >= 3 && pick < 0.7;
    const door = cells < 2 ? 0 : barn || garage ? (last ? Math.floor((cells - 1) / 2) : Math.ceil(cells / 2)) : Math.floor(cells / 2);
    front = { ...side, road, cells, door, gate: barn || garage ? last : -1, barn, garage, tall: style === STYLE.town };
  }
  const result = { old, front, ...setBack(b.style, style === STYLE.town || style === STYLE.apartment ? lawnBefore(world, front) : 0) };
  known.set(b, result);
  return result;
}
// A point u metres along the front and v metres out from it.
export const before = (f, u, v) => [f.ax + f.dx * u + f.nx * v, f.az + f.dz * u + f.nz * v];
