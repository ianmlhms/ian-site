/* Renderer, scene and the frame loop: sizes, quality steps (the player's choice from gfx-quality.js; a watchdog only ever goes down), pause while the page is
 * hidden, lost graphics context. stage.onFrame(dt) runs before every picture; stage.view = another camera (the fly part) while it is set. */
import { FOV } from './camera.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RATIO = { low: 1, medium: 1.5, high: 2 };
const ORDER = ['low', 'medium', 'high'];
const SLOW_MS = 40, WINDOW_S = 4;

export function createStage(THREE, { canvas, quality, fixedQuality = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 2, 14000);
  const size = { w: 0, h: 0, dpr: 0 }, info = { calls: 0, triangles: 0, ms: 16, cpu: 0 }, listeners = { lost: null, restored: null, quality: null };
  let running = false, raf = 0, last = 0, resume = false, watch = { t: 0, n: 0 }, warm = 0;

  const stage = {
    renderer, scene, camera, view: null, quality, size, info, listeners, onFrame: null, onBeforeRender: null,
    resize(force) {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), dpr = Math.min(window.devicePixelRatio || 1, RATIO[stage.quality]);
      if (!force && w === size.w && h === size.h && dpr === size.dpr) return;
      Object.assign(size, { w, h, dpr }); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    },
    setQuality(q) { if (!ORDER.includes(q) || q === stage.quality) return; stage.quality = q; watch = { t: 0, n: 0 }; stage.resize(true); if (listeners.quality) listeners.quality(q); },
    render() {
      const cam = stage.view || camera;
      if (cam !== camera && cam.isPerspectiveCamera && Math.abs(cam.aspect - size.w / size.h) > 1e-3) { cam.aspect = size.w / size.h; cam.updateProjectionMatrix(); }
      renderer.info.reset(); if (stage.onBeforeRender) stage.onBeforeRender(cam); renderer.render(scene, cam);
      info.calls = renderer.info.render.calls; info.triangles = renderer.info.render.triangles;
    },
    frame(dt) { const t = performance.now(); stage.resize(); if (stage.onFrame) stage.onFrame(dt); stage.render(); info.cpu += (performance.now() - t - info.cpu) * 0.1; },
    start() { if (running || document.hidden) { resume = resume || document.hidden; return; } running = true; last = performance.now(); raf = requestAnimationFrame(loop); },
    stop() { running = false; cancelAnimationFrame(raf); },
  };
  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const real = (now - last) / 1000; last = now;
    stage.frame(clamp(real, 0, 0.1)); info.ms += (real * 1000 - info.ms) * 0.08;
    if (fixedQuality || real > 0.5) return;
    if (warm < 40) { warm++; return; }      // the first pictures compile shaders
    watch.t += real; watch.n++;
    if (watch.t < WINDOW_S) return;
    if (watch.t / watch.n * 1000 > SLOW_MS && stage.quality !== 'low') stage.setQuality(ORDER[ORDER.indexOf(stage.quality) - 1]);
    watch = { t: 0, n: 0 };
  }
  const hidden = () => { if (document.hidden) { resume = running; stage.stop(); } else if (resume) { resume = false; stage.start(); } };
  document.addEventListener('visibilitychange', hidden);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); resume = resume || running; stage.stop(); if (listeners.lost) listeners.lost(); });
  canvas.addEventListener('webglcontextrestored', () => { stage.resize(true); if (listeners.restored) listeners.restored(); if (resume && !document.hidden) { resume = false; stage.start(); } });
  if (window.ArcadeGfx) window.ArcadeGfx.onChange((q) => stage.setQuality(q));
  stage.resize(true);
  return stage;
}
