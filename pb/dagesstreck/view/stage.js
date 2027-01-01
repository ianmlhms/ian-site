/* The picture of one track in one light: builds everything, draws one frame, throws it all away when the day or the light changes. */
import { createEnv } from '../../lux-roam/env.js';
import { createPaintTextures } from '../../lux-roam/paint-textures.js';
import { sunShadow } from '../../lux-roam/sun-shadow.js';
import { brushTexture, thingMaterial } from './materials.js';
import { LOOKS, rgbOf } from './look.js';
import { Soup, Frame, METAL, STROKES } from './soup.js';
import { buildThing } from './things.js';
import { buildBridges, farLand, groundMeshes, roadMeshes, waterMeshes } from './land.js';
import { buildArrows, buildPosts, createGates } from './signs.js';
import { createPlants } from './plants.js';
import { createEffects } from './effects.js';
import { createGhost, createPlayer } from './cars.js';
import { createCamera } from './camera.js';

const T = window.THREE;
/** WebKit collects large arrays far too late (700 MB after a few days of tracks): hand their memory back at once. */
const free = (a) => { const b = a && a.array && a.array.buffer; if (b && b.transfer && !b.detached) b.transfer(0); };
function freeMesh(m) {
  if (m.geometry) { Object.values(m.geometry.attributes).forEach((a) => free(a.data || a)); free(m.geometry.index); m.geometry.dispose(); }
  if (m.isInstancedMesh) { free(m.instanceMatrix); free(m.instanceColor); m.dispose(); }
}
function freeTexture(t) { t.dispose(); if (t.image instanceof HTMLCanvasElement) t.image.width = t.image.height = 0; }
const SQUARE = 150;                    // m: things are collected in squares of this size
const SHARE = Object.freeze({ low: 0.5, medium: 0.8, high: 1.15 });          // of the soft plants
const SLOW = 21, WINDOW = 50, LEAST = 0.75;                                  // ms of a frame, frames that are averaged, the lowest pixel ratio
export const GHOST_COLOURS = Object.freeze({ own: [0.45, 0.85, 1], gold: [1, 0.80, 0.25], silver: [0.86, 0.9, 0.96], bronze: [0.93, 0.58, 0.32] });

export function createStage(canvas, level) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.LinearSRGBColorSpace;                         // the shaders write display values
  const textures = createPaintTextures(renderer, level === 'low' ? 'low' : 'medium'), brush = brushTexture(renderer), cam = createCamera(), { camera } = cam;
  const rest = () => new Promise((done) => setTimeout(done));
  const maps = [];
  let scene = null, now = null, ratio = 1, elapsed = 0, height = 1, times = 0, frames = 0;

  function resize() {
    const w = window.innerWidth, h = window.innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); height = h * ratio;
  }
  const quality = (l) => { ratio = Math.min(window.devicePixelRatio || 1, { low: 1, medium: 1.4, high: 2 }[l]); times = frames = 0; resize(); };
  window.addEventListener('resize', resize);
  quality(level);

  function dispose() {
    if (!scene) return;
    const kept = new Set([textures.asphalt, textures.cobble, textures.ground, textures.noise, textures.clouds, brush]);
    scene.traverse((m) => { freeMesh(m); if (m.material) { for (const u of Object.values(m.material.uniforms || {})) if (u.value && u.value.isTexture && !kept.has(u.value)) freeTexture(u.value); m.material.dispose(); } });
    for (const m of maps.splice(0)) { m.depthTexture.dispose(); m.dispose(); }
    scene.onBeforeRender = () => {}; scene.clear(); scene = now = null;
  }

  /** Builds the track in small portions, so that the page stays awake. */
  async function load(track, light, carId, share = SHARE[level]) {
    dispose();
    const env = createEnv({ noiseTexture: textures.noise, params: light }), world = track.worldId, look = { ...LOOKS[world], signRgb: rgbOf(LOOKS[world].sign) };
    env.uniforms.uClouds.value = textures.clouds;
    const made = new T.Scene(), add = (...m) => m.forEach((x) => { x.matrixAutoUpdate = false; x.updateMatrix(); made.add(x); }), things = thingMaterial(env, brush), rows = world === 'musel' ? [Math.cos(0.9), Math.sin(0.9)] : null;
    made.fog = new T.FogExp2(0xffffff, 0.001);
    const ground = groundMeshes(track, env, textures, look, rows); add(...ground); await rest();
    add(...roadMeshes(track, env, textures, brush, look, look.signRgb, ground[0].material), ...waterMeshes(track, env, textures, look));
    const far = new T.Mesh(farLand(track, env, look, world), thingMaterial(env, brush)); far.material.userData.casts = false; add(far); await rest();
    const squares = new Map(), soupAt = (x, z) => { const k = `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`; if (!squares.has(k)) squares.set(k, new Soup()); return squares.get(k); };
    for (const p of track.props) buildThing(soupAt(p.x, p.z), p, look, world);
    await rest();
    buildBridges(track, soupAt, look, world); buildArrows(track, soupAt, look); buildPosts(track, soupAt);
    for (const l of track.lamps) { const f = new Frame(soupAt(l.x, l.z), l.x, l.y, l.z, l.a), iron = [0.16, 0.19, 0.2]; f.beam([0, -0.5, 0], [0, 5.4, 0], 0.08, iron, METAL); f.beam([0, 5.3, 0], [1.5, 5.75, 0], 0.05, iron, METAL, 0, 4); f.box(1.25, 1.85, 5.3, 5.62, -0.17, 0.17, [1, 0.86, 0.55], STROKES, { glow: 1, top: iron }); }
    for (const s of squares.values()) if (s.i.length) add(new T.Mesh(s.geometry(), things));
    await rest();
    const plants = createPlants(track, renderer, env, look, rows, share); add(...plants.meshes); await rest();
    const gates = createGates(track, look, things); add(...gates.meshes);
    const player = createPlayer(env, carId), ghosts = { own: createGhost(env, GHOST_COLOURS.own), medal: createGhost(env, GHOST_COLOURS.gold) }, effects = createEffects(env, look, light.weather);
    made.add(player.group, player.blob, ghosts.own.group, ghosts.medal.group, effects.group, env.sky);
    // the two shadow maps have no dispose of their own: note them while they are made
    const set = renderer.setRenderTarget; renderer.setRenderTarget = (t, ...rest_) => { if (t) maps.push(t); set.call(renderer, t, ...rest_); };
    try { sunShadow(made, renderer, env, plants.material); } finally { renderer.setRenderTarget = set; }
    made.matrixWorldAutoUpdate = true;
    scene = made; now = { track, env, look, gates, player, ghosts, effects, light }; cam.start(); times = frames = 0;
  }

  const body = { p: new T.Vector3(), q: new T.Quaternion() };
  return {
    renderer, camera, load, dispose, quality, cam,
    get ready() { return !!now; },
    get rain() { return now ? now.env.state.rain : 0; },
    get info() { return { ratio, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
    setCar: (id) => now && now.player.set(id),
    setMedal(colour) { if (now) now.ghosts.medal.group.children[1].material.uniforms.uColour.value.set(...GHOST_COLOURS[colour]); },
    snap() { cam.snap(); if (now) now.effects.clear(); },
    /** view = { mode: 'menu' | 'drive', race, mix 0..1 between `before` and the car, before: {x,y,z,qx..}, own, medal: ghost poses or null, braking, camera } */
    draw(dt, view) {
      if (!now) return;
      elapsed += dt; const { env, track, player, ghosts, effects, gates, look } = now, c = view.race.car, b = view.before, m = view.mix;
      body.p.set(b.x + (c.x - b.x) * m, b.y + (c.y - b.y) * m, b.z + (c.z - b.z) * m); body.q.set(b.qx, b.qy, b.qz, b.qw).slerp(new T.Quaternion(c.qx, c.qy, c.qz, c.qw), m);
      player.show(body, c, view.braking, dt, track.surface); gates.show(view.race.started ? view.race.gate : 0);
      if (view.mode === 'menu') cam.fly(track, dt); else if (view.mode === 'car') cam.around(body.p, c, dt); else cam.follow(body.p, c, view.camera, dt);
      ghosts.own.show(view.own, body.p, camera); ghosts.medal.show(view.medal, body.p, camera);
      effects.update(dt, c, view.race.sinking, camera, height);
      env.update(dt, camera, elapsed); env.setHaze(scene.fog, look.haze); env.setFogBase(track.surface.land(camera.position.x, camera.position.z));
      renderer.render(scene, camera);
    },
    /** Called with the time of every frame while driving: a slow device gets fewer pixels. */
    pace(ms) {
      if (ms > 200) return; times += ms; if (++frames < WINDOW) return;
      const mean = times / frames; times = frames = 0;
      if (mean > SLOW && ratio > LEAST) { ratio = Math.max(LEAST, ratio - 0.15); resize(); }
    },
  };
}
