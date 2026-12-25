/* The world of Findel: ground, airfield, buildings, surroundings (contract 4.4 in DESIGN.md, how it works: NOTES-world.md).
 *   const world = createWorld(THREE, { site, quality, stage });  scene.add(world.group);  await world.ready;
 * Everything is loaded and built after the call; groundY is 0 everywhere until then. */
import { createSlots, crownTexture, noiseTexture } from './core.js';
import { loadWorldData } from './data.js';
import { createTerrain } from './terrain.js';
import { Paint, paintMaterial } from './paint.js';
import { paintAirfield } from './airfield.js';
import { Solid, solidMaterial } from './solid.js';
import { buildHeroes } from './heroes.js';
import { buildKirchberg, buildTown } from './town.js';
import { buildLights } from './lights.js';
import { createPools } from './pools.js';
import { buildBridges } from './bridges.js';
import { buildCars, buildSocks, buildTrees } from './nature.js';
import { buildBirds, buildTerracePeople, buildTram } from './life.js';
import { buildExtras, buildFence } from './extras.js';
import { createStandMarks } from './marks.js';
import { applyStage } from './stage.js';
import { createLife } from './life/index.js';
import { buildLifeFixed } from './life/fixed.js';

const CHUNK = 2600;      // m; one draw call per square of buildings

export function createWorld(THREE, { site, quality = 'medium', stage = null }) {
  const group = new THREE.Group(), own = [], live = [], nature = [], slots = createSlots(THREE), size = new THREE.Vector2();
  group.name = 'world'; let career = stage, built = false, dead = false, terrain = null, paint = null, lights = null, bridges = null, life = null, simState = null, qualityNow = quality;
  const keep = (o) => { own.push(o); return o; }, marks = keep(createStandMarks(THREE)); group.add(marks.mesh); live.push(marks);

  function stageNow(instant) { const st = applyStage(slots, career, instant); lights.floodlights = st.all || st.bought.has('floodlights'); }
  async function build() {
    const data = await loadWorldData(THREE); if (dead) return;
    keep(data.land); keep(data.landFar); keep(slots);
    const noise = keep(noiseTexture(THREE)), crown = keep(crownTexture(THREE)), pools = keep(createPools(THREE));
    terrain = keep(createTerrain(THREE, { data, noise, crown, quality, pools })); group.add(...terrain.meshes);
    const p = new Paint(THREE, slots, terrain.groundY), flat = paintAirfield(p, { site, data, groundY: terrain.groundY, quality });
    paint = keep(paintMaterial(THREE, slots, noise, pools)); const mesh = p.build(paint); mesh.name = 'paint'; mesh.renderOrder = -10; mesh.frustumCulled = false; keep(mesh.geometry); group.add(mesh);
    mesh.onBeforeRender = (r, s, camera) => { r.getDrawingBufferSize(size); paint.userData.uniforms.uPixels.value = 2 / (camera.projectionMatrix.elements[5] * size.y); };
    const { material, depth } = solidMaterial(THREE, slots, noise, pools), sky = material.userData.uniforms.uSky.value, chunks = new Map(); keep(material); keep(depth);
    const chunk = (x, z) => { const k = `${Math.floor((x + CHUNK / 2) / CHUNK)},${Math.floor((z + CHUNK / 2) / CHUNK)}`; if (!chunks.has(k)) chunks.set(k, new Solid(THREE, slots)); return chunks.get(k); };
    buildHeroes(chunk, site); buildTown(chunk, data, terrain.groundY, quality === 'low' ? 0.34 : 1); buildKirchberg(chunk(-4700, -1900), terrain.groundY);
    buildExtras({ chunk, site, groundY: terrain.groundY }); buildLifeFixed(chunk, terrain.groundY);
    lights = keep(buildLights(THREE, { slots, site, data, groundY: terrain.groundY, pools, chunk, paths: flat.paths })); group.add(lights.points); live.push(lights);
    bridges = keep(buildBridges(THREE, { slots, chunk, material, depth })); group.add(...bridges.meshes); live.push(bridges);
    const about = { data, slots, flat, groundY: terrain.groundY, noise, crown, quality, material, chunk, size: CHUNK };
    for (const part of [buildTrees(THREE, about), buildCars(THREE, about), buildSocks(THREE, about), buildFence(THREE, about), buildBirds(THREE, about), buildTram(THREE, about), buildTerracePeople(THREE, about)]) { keep(part); nature.push(part); group.add(...part.meshes); if (part.update) live.push(part); }
    const tram = nature.find((part) => part.info);
    life = keep(createLife(THREE, { slots, groundY: terrain.groundY, quality: qualityNow, bays: flat.bays, tram })); group.add(...life.meshes); life.state(simState); live.push(life); nature.push({ quality: life.quality });
    const solidMeshes = [];
    for (const [k, s] of chunks) if (s.triangles) {
      const [cx, cz] = k.split(',').map(Number), core = Math.abs(cx) <= 1 && Math.abs(cz) <= 1;
      // On medium only the core airport/terminal/maintenance chunks cast shadows; distant villages skip the shadow pass
      const m = s.build(material, depth); m.castShadow = quality === 'high' || (quality === 'medium' && core); m.userData.core = core; m.name = `solid ${k}`; keep(m.geometry); group.add(m); solidMeshes.push(m);
    }
    nature.push({ quality(q) { for (const m of solidMeshes) m.castShadow = q === 'high' || (q === 'medium' && m.userData.core); } });
    live.push({ update(dt, env) { const c = env.hemi.color; sky.set(c.r, c.g, c.b, env.night); } });
    built = true; stageNow(true);
  }
  const ready = build();
  return {
    group, ready,
    setStage(next) { career = next; if (built) stageNow(false); },
    update(dt, env, camera) { slots.update(dt); for (const part of live) part.update(dt, env, camera); },
    groundY: (x, z) => (terrain ? terrain.groundY(x, z) : 0),
    standMarks: { show: marks.show, hide: marks.hide }, 
    bridge: (standId, t, door) => bridges?.set(standId, t, door),
    quality(q) { qualityNow = q; nature.forEach((part) => part.quality?.(q)); },
    /** the living airport: `life(sim.state)` for schedule and planes, `salute(plane)` for the water arch of a new airline's first flight */
    life(state) { simState = state; life?.state(state); },
    salute: (plane) => !!life?.salute(plane),
    stats() {
      let tris = 0, meshes = 0; const parts = {};
      group.traverse((o) => { const g = o.geometry; if (!g) return; meshes++; if (!o.isMesh) return; const n = Math.round((g.index?.count ?? g.attributes.position?.count ?? 0) / 3 * (o.isInstancedMesh ? o.count : 1)), k = o.name.split(' ')[0]; tris += n; parts[k] = (parts[k] ?? 0) + n; });
      return { meshes, tris, parts };
    },
    dispose() { dead = true; group.removeFromParent(); own.forEach((o) => o.dispose()); },
  };
}
