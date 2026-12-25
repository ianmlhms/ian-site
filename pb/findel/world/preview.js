/* Preview of the world alone: preview.html?view=term&time=10&weather=sun&q=medium ; drag to turn, wheel to zoom. The shot script uses window.__shot. */
import { createWorld } from './index.js';
import { createEnv } from '../env/index.js';

const THREE = window.THREE, q = new URLSearchParams(location.search), quality = q.get('q') || 'medium';
/* camera position and target, from the builder view, the final approach and close to each landmark */
export const VIEWS = {
  all: [-900, 1100, 1500, 300, 0, -300], term: [620, 260, 60, 640, 0, -480], termlow: [560, 60, -330, 740, 10, -560], front: [760, 45, -800, 745, 12, -600], pier: [330, 90, -300, 470, 5, -500],
  tower: [-60, 90, -190, -215, 25, -360], cargo: [1250, 230, -30, 1560, 0, -450], cargolow: [1400, 50, -250, 1650, 10, -480], hangars: [90, 170, -120, 60, 0, -460], maint: [-1000, 120, 330, -1190, 10, 560], west: [-850, 260, 60, -850, 0, -330],
  rwy24: [2060, 12, 0, 1500, 0, 0], rwy06: [-2060, 12, 0, -1500, 0, 0], fin24: [2000 + 1800, 110, 0, 1700, 0, 0], fin24far: [10000, 440, 0, 1700, 0, 0], fin06: [-2000 - 1800, 110, 0, -1700, 0, 0], fin06far: [-10000, 440, 0, -1700, 0, 0],
  kirch: [300, 220, -100, -5000, 0, -1700], south: [400, 300, -900, 300, 0, 1500], tram: [900, 60, -800, 870, 5, -655], fire: [-640, 60, -230, -690, 8, -380], motor: [1300, 200, -500, 2100, 0, -1000], ground: [480, 14, -250, 700, 6, -480], top: [640, 700, -399, 640, 0, -400], topall: [0, 3600, 1, 0, 0, 0],
};
const canvas = document.createElement('canvas'); document.body.append(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 1, 40000), target = new THREE.Vector3();
const env = createEnv(THREE, { scene, renderer, quality, time: +(q.get('time') || 10), weather: q.get('weather') || 'sun' });
const site = await (await fetch('../data/site.json')).json();
const t0 = performance.now(), world = createWorld(THREE, { site, quality, stage: q.get('stage') ? JSON.parse(q.get('stage')) : null });
scene.add(world.group); await world.ready; const built = Math.round(performance.now() - t0);
window.world = world; window.env = env; window.camera = camera; window.renderer = renderer;

function size() { renderer.setPixelRatio(+(q.get('pr') || Math.min(devicePixelRatio, 1.5))); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();
function look(v) { camera.position.set(v[0], v[1], v[2]); target.set(v[3], v[4], v[5]); camera.near = v[1] < 60 ? 0.6 : 2; camera.updateProjectionMatrix(); camera.lookAt(target); camera.updateMatrixWorld(); }
look(q.get('cam') ? q.get('cam').split(',').map(Number) : VIEWS[q.get('view') || 'term']);
const label = document.getElementById('s');
function draw(dt) {
  env.update(dt, camera); world.update(dt, env, camera); renderer.info.reset(); renderer.render(scene, camera);
  const i = renderer.info; window.__info = { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, built, stats: world.stats() };
  label.textContent = `${i.render.calls} calls (with sky, shadow)  ${Math.round(i.render.triangles / 1000)}k tris  built ${built} ms`;
}
let live = !q.has('still'), last = 0;
window.__shot = async (view, time, weather, act) => {
  live = false; label.style.display = 'none'; look(Array.isArray(view) ? view : VIEWS[view]); env.set({ time, weather, instant: true }); if (act) act(world);
  await env.prepare(() => null); for (let i = 0; i < 4; i++) draw(i ? 0.03 : 2); return window.__info;
};
window.VIEWS = VIEWS;
canvas.addEventListener('pointermove', (e) => { if (!e.buttons) return; const o = camera.position.clone().sub(target), s = new THREE.Spherical().setFromVector3(o); if (e.buttons === 1) { s.theta -= e.movementX * 0.005; s.phi = Math.min(1.55, Math.max(0.05, s.phi - e.movementY * 0.005)); } else { target.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), -e.movementX * s.radius * 0.001); target.z -= e.movementY * s.radius * 0.001; } camera.position.setFromSpherical(s).add(target); camera.lookAt(target); });
canvas.addEventListener('wheel', (e) => { camera.position.sub(target).multiplyScalar(Math.exp(e.deltaY * 0.001)).add(target); }, { passive: true });
requestAnimationFrame(function loop(t) { requestAnimationFrame(loop); if (live && !document.hidden) draw(Math.min(0.05, (t - last) / 1000)); last = t; });
window.__ready = true;
