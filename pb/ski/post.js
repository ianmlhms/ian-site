/* The picture pipeline (round 5): the scene is drawn into an offscreen target at an INTERNAL resolution (multisampled where WebGL 2 gives
 * it), then one full-screen pass puts it on the canvas at the screen's own resolution: edge antialiasing (FXAA, for what MSAA cannot see:
 * alpha-tested trees, thin lines in shaders), a gentle sharpen that makes the upscale crisp, a touch of grade and a dither against banding
 * in the sky. The HUD is DOM, so it is always sharp.
 *
 * Dynamic resolution: the internal pixel ratio moves between a floor and a ceiling per Grafik level (config.js QUALITY.res) so the frame
 * rate holds. The controller only knows frame times (Safari has no GPU timer): frames over budget that are NOT explained by our own
 * JavaScript (cpuMs) step the resolution down fast; a calm stretch tries one step up, and a step up that fails is remembered (the retry
 * wait doubles), so it does not saw. Steps are ~9 % apart, each a re-allocation of the target (rare, a few ms). */
const THREE = window.THREE;

const STEP = 1.09;                 // ratio between two resolution steps
const OVER = 1.17;                 // smoothed frame time above budget x this = too slow
const CALM = 1.07;                 // ... below budget x this = on the display's beat
const CPU_SHARE = 0.72;            // our own JS takes more than this share of the frame: the GPU is not the limit, resolution will not help
const DOWN_AFTER_MS = 450, UP_AFTER_MS = 2600, RETRY_MS = 12000, RETRY_MAX_MS = 90000;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uSharpen;
  uniform vec4 uAir, uSolar;
  varying vec2 vUv;
  float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
  // The sky writes how much light gets through the clouds into 1-alpha. Opaque roofs, firs, peaks and the rider
  // block the same samples. Only look up the mask in a patch around a low, on-screen sun. No extra render target.
  float lightAt(vec2 uv){ return 1.0 - texture2D(tSrc, uv).a; }
  vec3 scatter(vec3 col, float noise){
    if (uSolar.z <= 0.0) return col;
    vec2 delta = vUv - uSolar.xy;
    vec2 tangent = delta * uSolar.zw;
    float r2 = dot(tangent, tangent);
    if (r2 > 0.45) return col;
    vec2 rim = min(uSolar.xy, 1.0 - uSolar.xy);
    float fade = smoothstep(0.0, 0.065, min(rim.x, rim.y));
    // Dither two perpendicular diameters. A passing cable should not switch a quarter of the glow off in one frame.
    vec2 spoke = vec2(noise, 1.0 - noise) * 0.018;
    vec2 h = spoke / uSolar.zw, k = vec2(spoke.y, -spoke.x) / uSolar.zw;
    float visible = 0.25 * (lightAt(uSolar.xy + h) + lightAt(uSolar.xy - h)
                           + lightAt(uSolar.xy + k) + lightAt(uSolar.xy - k));
    float glow = 0.36 * exp(-r2 * 115.0) + 0.14 * exp(-r2 * 25.0);
    if (uAir.w > 1.5) {
      // Short stratified radial integral. Screen-stable jitter breaks up repeated copies of a skyline.
      float shafts = 0.0;
      for (int i = 0; i < 10; i++) {
        float s = (float(i) + noise) * 0.1;
        shafts += lightAt(uSolar.xy + delta * (0.045 + 0.84 * s)) * (1.0 - s * 0.5);
      }
      glow += shafts * 0.049 * (1.0 - smoothstep(0.015, 0.45, r2));
    }
    return col + (1.0 - col) * vec3(1.0, 0.81, 0.56) * glow * fade * visible * smoothstep(0.12, 0.97, uAir.y);
  }
  // The painted materials are authored in display values. A lifted toe, cooler low tones and a smooth shoulder
  // for sunlit snow preserve that palette and leave a final sliver of white for the disc.
  vec3 grade(vec3 col){
    float l = luma(col);
    float warm = uAir.y * uAir.z;
    float shade = 1.0 - smoothstep(0.04, 0.67, l);
    float strength = 0.78 + 0.11 * uAir.w;
    col = mix(vec3(l), col, 1.17 - 0.06 * warm);
    vec3 c = clamp(col, 0.0, 1.0);
    col = mix(col, c * c * (3.0 - 2.0 * c), 0.22 * (1.0 - smoothstep(0.7, 0.95, l)));          // a soft S-curve below the sunlit snow: the haze no longer washes out firs, rock and rider
    col += strength * (shade * vec3(0.014, 0.022, 0.04) + warm * smoothstep(0.4, 0.95, l) * vec3(0.013, 0.003, -0.014));
    vec3 hi = max(col - 0.8, 0.0);
    return min(col, 0.8) + hi / (1.0 + 0.82 * hi);
  }
  void main(){
    vec3 m = texture2D(tSrc, vUv).rgb;
    vec3 nw = texture2D(tSrc, vUv + vec2(-0.5, -0.5) * uTexel).rgb, ne = texture2D(tSrc, vUv + vec2(0.5, -0.5) * uTexel).rgb;
    vec3 sw = texture2D(tSrc, vUv + vec2(-0.5, 0.5) * uTexel).rgb, se = texture2D(tSrc, vUv + vec2(0.5, 0.5) * uTexel).rgb;
    float lM = luma(m), lNW = luma(nw), lNE = luma(ne), lSW = luma(sw), lSE = luma(se);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    float contrast = lMax - lMin;
    vec3 col = m;
    if (contrast > max(0.035, lMax * 0.11)) {                      // an edge: blend along it (FXAA, the short console form)
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -8.0, 8.0) * uTexel;
      vec3 a = 0.5 * (texture2D(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
      vec3 b = a * 0.5 + 0.25 * (texture2D(tSrc, vUv - dir * 0.5).rgb + texture2D(tSrc, vUv + dir * 0.5).rgb);
      float lB = luma(b);
      col = (lB < lMin || lB > lMax) ? a : b;
    } else {
      // flat or textured area: unsharp mask with the four diagonal taps (never on the hard edges: no halos, no jaggies back)
      col += (m - (nw + ne + sw + se) * 0.25) * uSharpen;
    }
    // dither: half a step of noise hides the 8-bit bands of the sky gradient and the fog
    float n = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    col = grade(scatter(col, n));
    gl_FragColor = vec4(col + (n - 0.5) / 255.0, 1.0);
  }`;

/** spec = QUALITY[level].res: { start, min, max, samples, sharpen, supersample } (pixel ratios against CSS pixels). */
export function createPost({ renderer, spec, first = null, env }) {
  let cfg = spec, cssW = 1, cssH = 1, ratio = spec.start, target = null, dynamic = true, safe = 0;      // safe: round 7 (A) fallback level
  let BUDGET_MS = 1000 / 60;         // 28 Nov 2026: the frame the display allows (quality-ctl.js: 1/60 s, or 1/30 s under a 30 fps cap)
  const solar = new THREE.Vector4(), dir = new THREE.Vector3();
  function projectSun(camera) {
    solar.z = 0;
    const air = env.u.uAir.value;
    if (!air.w || air.z <= 0.22 || air.y <= 0.12) return;
    dir.copy(env.u.uSunDir.value).transformDirection(camera.matrixWorldInverse);
    if (dir.z > -0.01) return;
    const m = camera.projectionMatrix.elements;
    const x = 0.5 - 0.5 * m[0] * dir.x / dir.z, y = 0.5 - 0.5 * m[5] * dir.y / dir.z;
    if (x > 0 && x < 1 && y > 0 && y < 1) solar.set(x, y, 2 / m[0], 2 / m[5]);
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) }, uSharpen: { value: 0.4 }, uAir: env.u.uAir, uSolar: { value: solar } },
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, fog: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.info.autoReset = false;                   // two render calls a frame: the numbers of a frame are reset by hand below
  // `first` = the first mesh of the main pass (the sky): the counters restart there, after the shadow pass, as three's own reset does
  if (first) first.onBeforeRender = () => renderer.info.reset();

  const screenRatio = () => Math.min(window.devicePixelRatio || 1, 2);
  const limits = () => {
    const top = Math.min(cfg.max, Math.max(screenRatio(), cfg.supersample || 1));    // never more than the screen can show (Héich may supersample a 1x screen)
    return { top, floor: Math.min(cfg.min, top) };
  };
  // controller state
  const ctl = { ema: BUDGET_MS, cpu: 0, over: 0, calm: 0, failedAt: Infinity, retryAt: 0, upAt: -1e9, holdUntil: 0, retryWait: RETRY_MS, sum: 0, n: 0, changes: 0 };

  function allocate() {
    const w = Math.max(2, Math.round(cssW * ratio)), h = Math.max(2, Math.round(cssH * ratio));
    if (target && target.samples === (safe >= 1 ? 0 : cfg.samples)) target.setSize(w, h);
    else {
      if (target) target.dispose();
      target = new THREE.WebGLRenderTarget(w, h, { samples: safe >= 1 ? 0 : cfg.samples, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    }
    material.uniforms.tSrc.value = target.texture;
    material.uniforms.uTexel.value.set(1 / w, 1 / h);
    // the more the picture is stretched, the more the sharpen may do; 28 Nov 2026: up to 1.25 x (was 1.6 x: on Niddreg at its floor,
    // 0.9 x on a 2 x screen, the strong unsharp mask turned the upscaled corduroy and grain into a crunchy block pattern)
    material.uniforms.uSharpen.value = cfg.sharpen * Math.min(1.25, Math.max(0.6, screenRatio() / ratio));
  }
  function setRatio(next) {
    const { top, floor } = limits();
    const r = Math.min(top, Math.max(floor, next));
    if (Math.abs(r - ratio) < 1e-3 && target) return false;
    ratio = r;
    allocate();
    ctl.changes++;
    return true;
  }

  /* round 7 (A): Safari / WebKit safety net. If the picture comes out broken (a shader that did not compile, an MSAA target the GPU
   * refuses), main.js steps down: 1 = no MSAA in the scene target, 2 = no post pass at all (the scene straight onto the canvas). The
   * look stays the painted look either way; only the antialiasing / sharpening is lost. */
  return {
    /** Steps the safety level up (1: no MSAA, 2: direct). Returns the new level. */
    fallback(level) { if (level > safe) { safe = level; if (safe === 2) renderer.setPixelRatio(Math.min(screenRatio(), 1.5)); allocate(); } return safe; },
    get safe() { return safe; },
    /** The canvas takes the screen's resolution (CSS size x device pixel ratio, at most 2); the scene target the internal one. */
    setSize(w, h) {
      cssW = w; cssH = h;
      renderer.setPixelRatio(screenRatio());
      renderer.setSize(w, h, false);
      const { top, floor } = limits();
      ratio = Math.min(top, Math.max(floor, ratio));
      allocate();
    },
    setSpec(next) {
      cfg = next;
      ctl.failedAt = Infinity; ctl.retryAt = 0; ctl.retryWait = RETRY_MS; ctl.over = 0; ctl.calm = 0;
      const { top, floor } = limits();
      ratio = Math.min(top, Math.max(floor, cfg.start));
      allocate();
    },
    render(scene, camera) {
      renderer.info.reset();
      if (safe >= 2) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }       // round 7 (A): the direct fallback
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      projectSun(camera);
      renderer.setRenderTarget(null);
      renderer.render(quadScene, quadCam);
    },
    /** Once a frame while the game runs: frameMs = time since the last frame, cpuMs = our own JavaScript in it. */
    tick(frameMs, cpuMs) {
      if (frameMs > 250) return;                                  // a hitch (tab switch, a tile burst): not the steady state
      if (performance.now() < ctl.holdUntil) { ctl.over = 0; ctl.calm = 0; ctl.ema = BUDGET_MS; return; }   // a run just started: tiles, trees and shaders are still settling
      ctl.ema += (frameMs - ctl.ema) * 0.12; ctl.cpu += (cpuMs - ctl.cpu) * 0.12;
      ctl.sum += ratio; ctl.n++;
      if (!dynamic) return;
      const now = performance.now();
      const { top, floor } = limits();
      const gpuBound = ctl.cpu < ctl.ema * CPU_SHARE;
      if (ctl.ema > BUDGET_MS * OVER && gpuBound) { ctl.over += frameMs; ctl.calm = 0; }
      else if (ctl.ema < BUDGET_MS * CALM) { ctl.calm += frameMs; ctl.over = Math.max(0, ctl.over - frameMs); }
      else { ctl.over = Math.max(0, ctl.over - frameMs * 0.5); ctl.calm = 0; }
      if (ctl.over > DOWN_AFTER_MS && ratio > floor + 1e-3) {
        if (now < ctl.upAt + 6000) { ctl.failedAt = ratio; ctl.retryAt = now + ctl.retryWait; ctl.retryWait = Math.min(RETRY_MAX_MS, ctl.retryWait * 2); }   // the last step up was too much
        setRatio(ratio / (ctl.ema > BUDGET_MS * 1.7 ? STEP * STEP : STEP));
        ctl.over = 0; ctl.calm = 0; ctl.ema = BUDGET_MS * 1.05;
      } else if (ctl.calm > UP_AFTER_MS && ratio < top - 1e-3) {
        const next = Math.min(top, ratio * STEP);
        if (next < ctl.failedAt - 1e-3 || now > ctl.retryAt) { setRatio(next); ctl.upAt = now; }
        ctl.calm = 0;
      }
    },
    setDynamic(on) { dynamic = on; },
    /** No resolution changes for this long (the first seconds of a run are full of one-off work that is not the steady state). */
    hold(ms) { ctl.holdUntil = performance.now() + ms; },
    /** The internal pixel ratio (point sprites size themselves by it). */
    ratio: () => ratio,
    atFloor: () => ratio <= limits().floor + 1e-3,
    atTop: () => ratio >= limits().top - 1e-3,
    /** Our own JavaScript takes most of the frame: a lower resolution would not help (quality-ctl.js may still step the level). */
    cpuBound: () => ctl.ema > BUDGET_MS * OVER && ctl.cpu >= ctl.ema * CPU_SHARE,
    /** The frame time the controller aims at (the display's beat, at least 1/60 s). */
    setBudget(ms) { if (ms > 0 && Math.abs(ms - BUDGET_MS) > 0.1) { BUDGET_MS = ms; ctl.ema = ms; ctl.over = 0; ctl.calm = 0; } },
    get budget() { return BUDGET_MS; },
    stats: () => ({ ratio: +ratio.toFixed(3), average: ctl.n ? +(ctl.sum / ctl.n).toFixed(3) : ratio, width: target ? target.width : 0, height: target ? target.height : 0, samples: cfg.samples, screen: screenRatio(), changes: ctl.changes, frameEma: +ctl.ema.toFixed(1), cpuEma: +ctl.cpu.toFixed(1) }),
    resetStats() { ctl.sum = 0; ctl.n = 0; },
  };
}
