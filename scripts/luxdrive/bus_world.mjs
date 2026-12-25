/* The world as the buses meet it, in Node: what main.js builds (houses, trees, lamps, walls, tram poles) without the car.  For the route bake (bake_bus_routes.mjs)
 * and the bus test (scripts/flows/luxdrive_bus.mjs). */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorld } from './world_node.mjs';
import { TRAM } from '../../pb/lux-drive/config.js';
import { createBuildingIndex } from '../../pb/lux-drive/buildings.js';
import { createLandmarks } from '../../pb/lux-drive/landmarks.js';
import { createPortals, portalRoadAt, portalBlocked } from '../../pb/lux-drive/portals.js';
import { createPlayArea } from '../../pb/lux-drive/play-area.js';
import { createTreeIndex, keepWaysClear } from '../../pb/lux-drive/trees.js';
import { createDeckNetwork } from '../../pb/lux-drive/decks.js';
import { buildWorldMap } from '../../pb/lux-drive/world-map.js';
import { createTramNetwork } from '../../pb/lux-drive/tram-network.js';
import { createRailGround } from '../../pb/lux-drive/rail-ground.js';
import { tubeShells, wallsOutsideShells } from '../../pb/lux-drive/tunnel-tubes.js';
import { isCarRoad } from '../../pb/lux-drive/road-index.js';
import { buildGameCollider } from '../../pb/lux-drive/harness-drive12.js';

export async function loadBusWorld() {
  const world = await loadWorld();
  const { data, field, surface, ground, deckNetwork, tubes } = world;
  const area = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../pb/lux-drive/data/area.json', import.meta.url)), 'utf8'));
  const height = (x, z) => surface.height(x, z);
  const landmarks = createLandmarks({ buildings: data.buildings, decks: ground.decks, ground: height, roads: data.roads });
  const buildings = createBuildingIndex(data.buildings, { hidden: landmarks.hiddenBuildings, groundAt: (x, z) => field.height(x, z), landAt: (x, z) => field.baseHeight(x, z) });
  const playArea = createPlayArea(area);
  const portals = createPortals(data.roads, height, (r) => field.network.isDrawn(r.id), (x, z) => playArea.inside(x, z), portalRoadAt(field.network), portalBlocked(buildings, deckNetwork), tubes.ids);
  const maps = buildWorldMap({ classes: data.classes, classInfo: data.classInfo, canopy: data.canopy, buildings: data.buildings });
  const treeDecks = createDeckNetwork([...ground.decks, ...landmarks.footprints]);
  const shells = tubeShells(tubes.tubes, height);
  const walls = wallsOutsideShells(data.walls, shells.inShell, tubes.network.roofAt);
  const trees = keepWaysClear(data.trees, { network: field.network, field, treeDecks, treeFree: landmarks.treeFree }).filter((t) => !shells.inShell(t.x, t.z, 1.5));
  const forest = createTreeIndex({ map: maps, field, network: field.network, buildings, trees, clearings: [...landmarks.clearings, ...shells.clearings], treeDecks });
  const { game } = buildGameCollider({ data: { ...data, walls }, surface, ground, net: field.network, buildings, landmarks, portals, forest, playArea, maps, deckNetwork });
  const tramNetwork = createTramNetwork(data.lines, data.stops, TRAM);
  return { ...world, game, tramNetwork, level: createRailGround(surface, deckNetwork) };
}

/** kerb(x, z): the distance to the kerb, negative on the carriageway of a street. */
export function createKerb({ data, surface }) {
  const info = {};
  // (the world's own distance field sdMajor leaves out the residential streets, sdCar takes in the footpaths: the streets of the map fill the gap)
  const streets = new Map();
  for (const r of data.roads) if (isCarRoad(r) && r.kind !== 'service' && !r.tunnel) for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], seg = [ax, az, bx - ax, bz - az, r.width / 2];
    for (let cx = Math.floor((Math.min(ax, bx) - 12) / 32); cx <= Math.floor((Math.max(ax, bx) + 12) / 32); cx++) for (let cz = Math.floor((Math.min(az, bz) - 12) / 32); cz <= Math.floor((Math.max(az, bz) + 12) / 32); cz++) {
      const k = cx * 100003 + cz; (streets.get(k) || streets.set(k, []).get(k)).push(seg);
    }
  }
  return (x, z) => {
    surface.roadInfoAt(x, z, info);
    let d = Math.min(info.sdMajor ?? 9, 9);
    for (const [ax, az, ex, ez, half] of streets.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32)) || []) {
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t) - half);
    }
    return d;
  };
}
