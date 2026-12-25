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
import { createStandMarks } from './marks.js';
import { applyStage } from './stage.js';

const CHUNK = 2600;      // m; one draw call per square of buildings

export function createWorld(THREE, { site, quality = 'medium', stage = null }) {
  const group = new THREE.Group(), own = [], live = [], slots = createSlots(THREE), size = new THREE.Vector2();
  group.name = 'world'; let career = stage, built = false, dead = false, terrain = null, paint = null;
  const keep = (o) => { own.push(o); return o; }, marks = keep(createStandMarks(THREE)); group.add(marks.mesh); live.push(marks);

  async function build() {
    const data = await loadWorldData(THREE); if (dead) return;
    keep(data.land); keep(data.landFar); keep(slots);
    const noise = keep(noiseTexture(THREE)), crown = keep(crownTexture(THREE));
    terrain = keep(createTerrain(THREE, { data, noise, crown, quality })); group.add(...terrain.meshes);
    const p = new Paint(THREE, slots, terrain.groundY), flat = paintAirfield(p, { site, data, groundY: terrain.groundY });
    paint = keep(paintMaterial(THREE, slots, noise)); const mesh = p.build(paint); mesh.name = 'paint'; mesh.renderOrder = -10; mesh.frustumCulled = false; keep(mesh.geometry); group.add(mesh);
    mesh.onBeforeRender = (r, s, camera) => { r.getDrawingBufferSize(size); paint.userData.uniforms.uPixels.value = 2 / (camera.projectionMatrix.elements[5] * size.y); };
    void flat;
    const { material, depth } = solidMaterial(THREE, slots, noise), sky = material.userData.uniforms.uSky.value, chunks = new Map(); keep(material); keep(depth);
    const chunk = (x, z) => { const k = `${Math.floor((x + CHUNK / 2) / CHUNK)},${Math.floor((z + CHUNK / 2) / CHUNK)}`; if (!chunks.has(k)) chunks.set(k, new Solid(THREE, slots)); return chunks.get(k); };
    buildHeroes(chunk, site); buildTown(chunk, data, terrain.groundY, quality === 'low' ? 0.6 : 1); buildKirchberg(chunk(-4700, -1900), terrain.groundY);
    for (const [k, s] of chunks) if (s.triangles) { const m = s.build(material, depth); m.name = `solid ${k}`; keep(m.geometry); group.add(m); }
    live.push({ update(dt, env) { const c = env.hemi.color; sky.set(c.r, c.g, c.b, env.night); } });
    built = true; applyStage(slots, career, true);
  }
  const ready = build();
  return {
    group, ready,
    setStage(next) { career = next; if (built) applyStage(slots, career, false); },
    update(dt, env, camera) { slots.update(dt); for (const part of live) part.update(dt, env, camera); },
    groundY: (x, z) => (terrain ? terrain.groundY(x, z) : 0),
    standMarks: { show: marks.show, hide: marks.hide }, bridge() {}, quality() {},
    stats() { let tris = 0, meshes = 0; group.traverse((o) => { if (o.isMesh || o.isPoints) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } }); return { meshes, tris: Math.round(tris), parts: Object.fromEntries(group.children.map((o) => [o.name || o.type, Math.round((o.geometry?.index?.count ?? o.geometry?.attributes.position.count ?? 0) / 3 * (o.count ?? 1))])) }; },
    dispose() { dead = true; group.removeFromParent(); own.forEach((o) => o.dispose()); },
  };
}
