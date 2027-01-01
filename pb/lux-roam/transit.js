import { TRAM } from './config.js';
import { createTramNetwork } from './tram-network.js';
import { createTramSim } from './tram-sim.js';
import { createTramView } from './tram-view.js';
import { railway } from './railway.js';
import { clamp, mix } from './world.js';
import { tramDecks } from './decks.js';

export function transit(scene, world, day) {
  const [tracks, stops, crossings, platforms] = world.transit;
  const lines = tracks
    .filter(([flags]) => flags & 1)
    .map(([, p]) => ({ kind: 2, pts: Float32Array.from(p, (x) => x / 10) }));
  const stations = stops
    .filter(([k]) => k === 'tram_stop')
    .map(([, name, x, z]) => ({ kind: 0, name, x, z }));
  const network = createTramNetwork(lines, stations, TRAM, { north: 'Findel - Luxembourg Airport' });
  const sim = createTramSim(network, TRAM, { vehicles: 5 });
  // A mapped open tram shelter can also arrive as a roof-only OSM
  // building. The new platform already includes its glass canopy.
  const routeCells = new Set();
  const cell = (x, z) => Math.floor(x / 4) * 32768 + Math.floor(z / 4);
  for (const { pts } of network.tracks)
    for (let i = 0; i < pts.length; i += 4) routeCells.add(cell(pts[i], pts[i + 1]));
  // Reserve clearance for the tram on parallel roads. OSM's two traffic
  // lanes and the actual track are less than a metre apart on Pont Rouge.
  for (const track of network.tracks) {
    for (let i = 0; i < track.length; i += 4) {
      const { x, z, dx, dz } = track.at(i, {});
      const near = world.near(x, z);
      if (!near || near.dist > 12) continue;
      for (const e of world.area(x, z, 10)) {
        if (!e.one || e.lanes < 2 || e.tube) continue;
        const vx = (e.b.x - e.a.x) / e.len,
          vz = (e.b.z - e.a.z) / e.len;
        if (Math.abs(dx * vx + dz * vz) < 0.98) continue;
        const u = (x - e.a.x) * vx + (z - e.a.z) * vz;
        const lat = (z - e.a.z) * vx - (x - e.a.x) * vz;
        if (u < 0 || u > e.len || lat < e.w * 0.68 || lat > e.w + 1.65) continue;
        e.tramEdge = Math.min(e.tramEdge ?? Infinity, lat - 3.1);
      }
    }
  }
  function keepClear(x, z, building) {
    if (building)
      return (
        !!(building.flags & 64) &&
        building.eave < 8 &&
        stations.some((s) => Math.hypot(s.x - x, s.z - z) < 38)
      );
    return routeCells.has(cell(x, z));
  }
  const rail = railway(scene, world, day, tracks, stops, crossings, platforms);
  // As in Lux Drive rail-ground, a crossing deck counts only if it runs along
  // the track. Use the actual model deck elevations on Pont Rouge and Adolphe.
  const decks = world.capital.models.filter((m) => m.profile && m.id !== 'passerelle');
  const onBridge = tramDecks(world, tracks, network);
  function railGround(x, z, tx, tz) {
    for (const m of decks) {
      if (Math.hypot(m.x - x, m.z - z) > m.radius + 20) continue;
      const [u, v, U, V, ys] = m.profile;
      const dx = U - u,
        dz = V - v,
        len = Math.hypot(dx, dz);
      const t = ((x - u) * dx + (z - v) * dz) / (len * len);
      if (
        t < -0.025 ||
        t > 1.025 ||
        Math.abs(dx * tz - dz * tx) > len * 0.42 ||
        Math.abs((x - u) * dz - (z - v) * dx) > len * 28
      )
        continue;
      const f = clamp(t) * (ys.length - 1),
        i = Math.min(ys.length - 2, Math.floor(f));
      return mix(ys[i], ys[i + 1], f - i) + 0.1;
    }
    const level = onBridge.level(x, z);
    if (level !== null) return level;
    const q = world.near(x, z);
    if (q?.e.bridge && q.dist < q.e.w + 4 && Math.abs(Math.cos(q.e.h) * tz - Math.sin(q.e.h) * tx) < 0.42)
      return q.h + 0.075;
    if (q?.e.tube) return world.elevation(x, z);
    return world.height(x, z) + 0.075;
  }
  // A single longitudinal profile per track. Filter out segments of the DEM
  // which jump to a different layer, then constrain both directions of travel.
  for (const track of network.tracks) {
    const n = Math.ceil(track.length) + 1,
      curve = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const { x, z, dx, dz } = track.at(i, {});
      curve[i] = railGround(x, z, dx, dz);
    }
    for (let pass = 0; pass < 4; pass++) {
      const prev = curve.slice();
      for (let i = 1; i < n - 1; i++) curve[i] = (prev[i - 1] + prev[i] * 2 + prev[i + 1]) / 4;
    }
    for (let i = 1; i < n; i++) curve[i] = Math.max(curve[i], curve[i - 1] - 0.085);
    for (let i = n - 2; i >= 0; i--) curve[i] = Math.max(curve[i], curve[i + 1] - 0.085);
    track.level = (s) => {
      const at = Math.min(n - 1, Math.max(0, s)),
        i = Math.min(n - 2, Math.floor(at));
      return mix(curve[i], curve[i + 1], at - i);
    };
  }
  const surface = {
    height: world.bed,
    roadInfoAt(x, z, out) {
      const q = world.near(x, z);
      out.sdCar = q && !q.e.tube ? q.dist - q.e.w : 99;
      out.sdPave = out.sdCar - 2.5;
    },
  };
  const tram = createTramView({
    scene,
    network,
    sim,
    surface,
    railGround,
    env: day.env,
    quality: { railRadius: 375 },
  });
  function update(s, dt) {
    rail.update(s);
    tram.update(dt, s.x, s.z);
  }
  return { update, rail, tram, sim, network, railGround, keepClear, deck: onBridge.build };
}
