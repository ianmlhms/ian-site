/* Renderer, scene and the frame loop: sizes, adaptive iPad quality scaler (never overrides the player's own
 * settings choice), pause while the page is hidden, lost graphics context. stage.onFrame(dt) runs before every
 * picture; stage.view = another camera (the fly part) while it is set. */
import { FOV } from './camera.js';
import { createScaler, QUALITIES } from './scaler.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createStage(THREE, { canvas, quality = 'medium', qualityChoice = 'auto', fixedQuality = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 2, 14000);
  const scaler = createScaler({
    choice: qualityChoice,
    autoBase: quality,
    fixed: fixedQuality,
    devicePixelRatio: globalThis.window?.devicePixelRatio || 1,
  });
  const size = { w: 0, h: 0, dpr: 0 }, info = { calls: 0, triangles: 0, ms: 16, cpu: 0 };
  const listeners = { lost: null, restored: null, quality: null, profile: null };
  let running = false, raf = 0, last = 0, resume = false, shadowTick = 0, shadowDirty = true, disposed = false;

  const stage = {
    renderer, scene, camera, view: null, quality: scaler.profile.base, size, info, listeners, scaler,
    loading: false,
    onFrame: null, onBeforeRender: null, isPlaying: null,
    get profile() { return scaler.profile; },
    invalidateShadows() { shadowDirty = true; },
    resize(force) {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      const dpr = scaler.setDevicePixelRatio(globalThis.window?.devicePixelRatio || 1).dpr;
      if (!force && w === size.w && h === size.h && dpr === size.dpr) return;
      Object.assign(size, { w, h, dpr });
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    },
    setQualityChoice(choice, autoBase = stage.quality) {
      const prevBase = scaler.profile.base;
      const p = scaler.setChoice(choice, autoBase);
      stage.quality = p.base;
      shadowDirty = true;
      stage.resize(true);
      if (p.base !== prevBase && listeners.quality) listeners.quality(p.base);
      if (listeners.profile) listeners.profile(p);
    },
    setQuality(q) {
      if (!QUALITIES.includes(q)) return;
      const changed = q !== stage.quality || scaler.step !== 0 || scaler.choice !== q;
      if (!changed) return;
      stage.setQualityChoice(q, q);
    },
    render() {
      const cam = stage.view || camera;
      if (cam !== camera && cam.isPerspectiveCamera && Math.abs(cam.aspect - size.w / size.h) > 1e-3) {
        cam.aspect = size.w / size.h; cam.updateProjectionMatrix();
      }
      const every = scaler.profile.shadowEvery;
      if (renderer.shadowMap) {
        if (every <= 0) {
          renderer.shadowMap.autoUpdate = false;
        } else if (every === 1) {
          renderer.shadowMap.autoUpdate = true;
        } else {
          renderer.shadowMap.autoUpdate = false;
          if (shadowDirty || shadowTick % every === 0) {
            renderer.shadowMap.needsUpdate = true;
            shadowDirty = false;
          }
          shadowTick = (shadowTick + 1) % 60000;
        }
      }
      renderer.info.reset();
      if (stage.onBeforeRender) stage.onBeforeRender(cam);
      renderer.render(scene, cam);
      info.calls = renderer.info.render.calls; info.triangles = renderer.info.render.triangles;
    },
    frame(dt) {
      if (disposed) return;
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      const t = performance.now();
      stage.resize();
      if (stage.onFrame) stage.onFrame(safeDt);
      stage.render();
      info.cpu += (performance.now() - t - info.cpu) * 0.1;
    },
    start() {
      if (disposed) return;
      if (running || (typeof document !== 'undefined' && document.hidden)) { resume = resume || (typeof document !== 'undefined' && document.hidden); return; }
      running = true; last = performance.now(); raf = requestAnimationFrame(loop);
    },
    stop() { running = false; if (raf) globalThis.cancelAnimationFrame?.(raf); raf = 0; },
    dispose() {
      if (disposed) return;
      disposed = true;
      stage.stop();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHidden);
      canvas.removeEventListener?.('webglcontextlost', onLost);
      canvas.removeEventListener?.('webglcontextrestored', onRestored);
      offGfx?.(); offGfx = null;
      renderer.dispose?.();
    },
  };

  function loop(now) {
    if (!running || disposed) return;
    raf = requestAnimationFrame(loop);
    const real = (now - last) / 1000; last = now;
    stage.frame(clamp(real, 0, 0.1));
    if (Number.isFinite(real) && real > 0 && real < 0.5) info.ms += (real * 1000 - info.ms) * 0.08;
    const playing = stage.isPlaying ? Boolean(stage.isPlaying()) : true;
    const hidden = typeof document !== 'undefined' && Boolean(document.hidden);
    const next = scaler.sample(real * 1000, { playing, hidden, loading: stage.loading });
    if (next) {
      shadowDirty = true;
      stage.resize(true);
      if (listeners.profile) listeners.profile(next);
    }
  }

  const onHidden = () => {
    if (document.hidden) {
      resume = running;
      scaler.pause();
      stage.stop();
    } else if (resume) {
      resume = false;
      scaler.pause();
      stage.start();
    }
  };
  const onLost = (e) => { e.preventDefault(); resume = resume || running; scaler.pause(); stage.stop(); if (listeners.lost) listeners.lost(); };
  const onRestored = () => { shadowDirty = true; scaler.pause(); stage.resize(true); if (listeners.restored) listeners.restored(); if (resume && !(typeof document !== 'undefined' && document.hidden)) { resume = false; stage.start(); } };

  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHidden);
  canvas.addEventListener?.('webglcontextlost', onLost);
  canvas.addEventListener?.('webglcontextrestored', onRestored);
  let offGfx = globalThis.window?.ArcadeGfx?.onChange?.((q) => {
    if (scaler.choice === 'auto') stage.setQualityChoice('auto', q);
  }) || null;

  stage.resize(true);
  return stage;
}
