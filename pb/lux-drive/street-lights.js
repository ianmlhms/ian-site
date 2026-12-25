/* The street lights of Lux Drive: where they stand.  Pure (no THREE), deterministic: the bake does not know about lamps, the
 * game places them along the urban streets from the road network.
 *
 * A lamp stands on the pavement beside a street that has built-up surroundings, every `spacing` metres, on alternating
 * sides (the way the municipal lighting of Luxembourg does it on the through streets).  It never stands in a carriageway,
 * on a bridge or in a house; outside the built-up area (a field road, a forest track, the motorway outside the city)
 * there are no lamps. */
import { sampleDensity } from './world-map.js';
import { ROAD } from './config.js';
import { createWallFootprint } from './retaining-walls.js';

export const LIGHT = Object.freeze({
  spacing: { primary: 26, secondary: 26, trunk: 30, tertiary: 28, unclassified: 32, residential: 30, living_street: 26, service: 0, pedestrian: 26 },
  minDensity: 0.045,            // the built share of the neighbourhood from which the street is lit
  mainReach: 130,               // m: a main street is lit when there is a built-up place this near (Boulevard Roosevelt runs along the edge of the valley)
  clearAhead: 0.45,             // m between the foot of the lamp and the kerb
  keepOffBuildings: 0.5,        // m: a lamp never stands closer than this to a house
  roadClear: 0.6,               // m: the foot of a lamp stands at least this far outside EVERY carriageway (its own street puts it ~0.9 m out; another street's carriageway once had a
                                // lamp 0.13 m beside it, on the paint of the 1 m lattice: QA TR02, the roundabout of Rue Johannes Gutenberg)
  bridgeClear: 1.8,             // m beside the lanes of a bridge: the car on the deck must not touch a lamp that stands under or next to it
  keepOffWalls: 0.4,            // m: a lamp never stands in (or this close to) the block of a retaining wall (QA W03)
});

const BRIDGE_CELL = 40;           // m, the cell of the hash of the bridge segments

/** (x, z) -> true when the point lies under or right beside the carriageway of a bridge. */
function createBridgeCheck(roads) {
  const cells = new Map(), key = (i, j) => i * 100003 + j;
  for (const road of roads) {
    if (!(road.bridge || road.over || road.layer > 0)) continue;
    const reach = road.width / 2 + LIGHT.bridgeClear;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], segment = { ax, az, bx, bz, reach };
      for (let cx = Math.floor((Math.min(ax, bx) - reach) / BRIDGE_CELL); cx <= Math.floor((Math.max(ax, bx) + reach) / BRIDGE_CELL); cx++) {
        for (let cz = Math.floor((Math.min(az, bz) - reach) / BRIDGE_CELL); cz <= Math.floor((Math.max(az, bz) + reach) / BRIDGE_CELL); cz++) {
          const list = cells.get(key(cx, cz));
          if (list) list.push(segment); else cells.set(key(cx, cz), [segment]);
        }
      }
    }
  }
  return (x, z) => (cells.get(key(Math.floor(x / BRIDGE_CELL), Math.floor(z / BRIDGE_CELL))) || []).some((s) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.reach;
  });
}

/**
 * roads: decoded roads, network: field.network (carve), buildings: the building index, map: buildWorldMap result, walls: the retaining walls (optional).
 * Returns { count, x, z, yaw, size }: typed arrays; yaw is the direction the arm reaches (towards the street), size 0 = a small lamp, 1 = a tall one.
 */
export function placeStreetLights({ roads, network, buildings, map, walls = [] }) {
  const inWall = createWallFootprint(walls);
  const nearBridge = createBridgeCheck(roads);
  const xs = [], zs = [], yaws = [], sizes = [];
  const info = { coverage: 0, sdCar: 9, sdPave: 9, band: 0 };
  for (const road of roads) {
    const spacing = LIGHT.spacing[road.kind];
    if (!spacing || road.tunnel || road.bridge || road.over || road.layer !== 0) continue;
    const half = Math.max(0.8, road.width / 2);
    const lat = half + ROAD.kerbWidth + LIGHT.clearAhead + (road.sidewalk >= 1.2 ? 0.1 : 0.7);     // on the pavement, or on the verge where the street has none
    const reaches = road.kind === 'primary' || road.kind === 'secondary' ? [0, LIGHT.mainReach, -LIGHT.mainReach] : [0];
    let carry = spacing * 0.5, side = road.id % 2 ? 1 : -1;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      let d = carry;
      while (d <= len) {
        const cx = ax + dx * d, cz = az + dz * d;
        d += spacing;
        side = -side;
        if (!reaches.some((r) => sampleDensity(map, cx - dz * r, cz + dx * r) >= LIGHT.minDensity)) continue;
        // right of the way = (-dz, dx) in this frame (x east, z south); the lamp stands on `side` of it, or across the street when there is no room
        for (const at of [side, -side]) {
          const px = cx - dz * lat * at, pz = cz + dx * lat * at;
          network.carve(px, pz, info);
          if (info.sdCar < LIGHT.roadClear) continue;                 // a carriageway (this street's own side, or another street's)
          if (nearBridge(px, pz)) continue;
          if (inWall(px, pz, LIGHT.keepOffWalls)) continue;
          if (buildings.collide(px, pz, LIGHT.keepOffBuildings)) continue;
          xs.push(px); zs.push(pz);
          yaws.push(Math.atan2(dz * at, -dx * at));                  // the arm reaches towards the street: the opposite of the side the lamp stands on
          sizes.push(road.kind === 'primary' || road.kind === 'secondary' || road.kind === 'trunk' ? 1 : 0);
          break;
        }
      }
      carry = d - len;
    }
  }
  return { count: xs.length, x: Float32Array.from(xs), z: Float32Array.from(zs), yaw: Float32Array.from(yaws), size: Uint8Array.from(sizes) };
}
