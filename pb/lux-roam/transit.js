import { TRAM } from './config.js';
import { createTramNetwork } from './tram-network.js';
import { createTramSim } from './tram-sim.js';
import { createTramView } from './tram-view.js';
import { railway } from './railway.js';
import { clamp, mix } from './world.js';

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
  return { update, rail, tram, sim, network, railGround, keepClear };
}
