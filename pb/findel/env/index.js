/* The weather and the light of the whole game (contract 4.5 in DESIGN.md).
 *   env.set({ time, weather, instant })   time in hours; the clock of the day moves it on, a jump eases over about two seconds
 *   env.update(dt, camera)                once a frame, before the picture is drawn
 * Everything visible hangs on these numbers: sky, sun and its shadow, soft light, air, wet, snow, exposure. */
import { mulberry32, fbmTile, clamp, lerp } from '../../surf/noise.js';
import { createCloudPack } from './clouds.js';
import { installAtmosphere } from './atmosphere.js';
import { createSky } from './sky.js';
import { createPrecipitation } from './precipitation.js';
import { HOURS, WEATHERS, sunAt } from './presets.js';

const LEVELS = {
  low: { shadow: 0, reflect: false },
  medium: { shadow: 2048, reflect: true },
  high: { shadow: 3072, reflect: true },
};
const BAKE_EVERY = 14;
const MELT_S = 150;               // seconds until a full snow cover is gone            // s between two environment maps
const KT = 0.5144;
const RUNWAY_FROM_WEST = Math.PI;      // the usual wind blows along the runway towards +x

function noiseTexture(THREE, size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    data[o++] = clamp((fbmTile(u * 6, v * 6, 6, 5) - 0.18) / 0.64 * 255, 0, 255);
    data[o++] = clamp((fbmTile(u * 16 + 3.1, v * 16 + 7.7, 16, 4) - 0.2) / 0.6 * 255, 0, 255);
    data[o++] = clamp((fbmTile(u * 10 + 1.7, v * 10 + 9.2, 10, 3) - 0.2) / 0.6 * 255, 0, 255);
    data[o++] = clamp((fbmTile(u * 32 + 5.3, v * 32 + 2.2, 32, 2) - 0.1) / 0.8 * 255, 0, 255);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/* the blended day: one flat object, rewritten every frame */
const COLOURS = ['zenith', 'horizon', 'glow', 'anti', 'sun', 'sky', 'ground'];
function dayAt(hour, out) {
  let i = 0; while (i < HOURS.length - 2 && HOURS[i + 1].h <= hour) i++;
  const A = HOURS[i], B = HOURS[i + 1]; let k = clamp((hour - A.h) / (B.h - A.h), 0, 1); k = k * k * (3 - 2 * k) * 0.5 + k * 0.5;
  for (const key of COLOURS) for (let c = 0; c < 3; c++) out[key][c] = lerp(A[key][c], B[key][c], k);
  for (let c = 0; c < 4; c++) out.cloud[c] = lerp(A.cloud[c], B.cloud[c], k);
  out.exp = lerp(A.exp, B.exp, k); out.night = lerp(A.night, B.night, k); out.haze = lerp(A.haze, B.haze, k);
}
/* takes the colour out by g (0..1) */
function gray(c, g) { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; c[0] += (l * 0.97 - c[0]) * g; c[1] += (l - c[1]) * g; c[2] += (l * 1.06 - c[2]) * g; }

export function createEnv(THREE, { scene, renderer, quality = 'medium', time = 9, weather = 'sun' }) {
  let level = LEVELS[quality] || LEVELS.medium;
  const air = installAtmosphere(THREE), noise = noiseTexture(THREE), cloudPack = createCloudPack(THREE);
  air.atmNoise.value = noise;
  scene.fog = new THREE.FogExp2(0xa0b8cc, 0.0001);
  renderer.toneMapping = THREE.CustomToneMapping;
  const V = () => ({ value: new THREE.Vector3() }), C = () => ({ value: new THREE.Color() }), N = (value) => ({ value });
  const uniforms = {
    uTime: N(0), uSunDir: V(), uSunColor: C(), uZenith: C(), uHorizon: C(), uGlow: C(), uAnti: C(), uFogColor: C(), uFogDensity: N(0.0003), uCloudCover: N(0.4), uNight: N(0), uWind: N(0.7),
    uAmbient: N(1), uUnder: N(0), uCloudTex: N(noise), uCloudPack: N(cloudPack), uKind: { value: new THREE.Vector4() }, uSkyMap: N(null),
    uGlowDir: V(), uMoonDir: V(), uFlash: N(0), uAir: N(0), uStars: N(0), uFogTint: { value: new THREE.Vector4() },
  };
  const sky = createSky(THREE, { scene, renderer, uniforms, reflect: level.reflect, quality });
  const drops = createPrecipitation(THREE, { scene, renderer, quality });

  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(sun, sun.target, hemi);
  function shadows(size) {
    sun.castShadow = size > 0; renderer.shadowMap.enabled = size > 0; renderer.shadowMap.type = size > 2048 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.shadow.mapSize.set(size || 512, size || 512); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35; sun.shadow.radius = 1.4;
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  shadows(level.shadow);

  const day = { zenith: [0, 0, 0], horizon: [0, 0, 0], glow: [0, 0, 0], anti: [0, 0, 0], sun: [0, 0, 0], sky: [0, 0, 0], ground: [0, 0, 0], cloud: [0, 0, 0, 0], exp: 1, night: 0, haze: 1 };
  const W = {}; for (const k of Object.keys(WEATHERS.sun)) W[k] = k === 'wind' ? WEATHERS[weather].wind.slice() : WEATHERS[weather][k];
  const rnd = mulberry32(77), moon = new THREE.Vector3(-0.42, 0.44, -0.79).normalize(), real = new THREE.Vector3(), light = new THREE.Vector3(), dropLight = new THREE.Color(), floor = new THREE.Color();
  const focus = new THREE.Vector3(), look = new THREE.Vector3(), basis = new THREE.Matrix4(), inverse = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), zero = new THREE.Vector3();
  let goal = time, clock = 0, sinceBake = 1e9, bakedAt = -9, flash = 0, nextBolt = 4, gust = 0, bolt = null;

  function compose() {
    dayAt(env.time, day);
    const g = W.gray, night = day.night, open = 1 - night;
    for (const k of ['zenith', 'horizon', 'glow', 'anti']) { gray(day[k], g * (k === 'glow' ? 0.95 : 0.85)); const dim = 1 - (k === 'zenith' ? 0.34 : 0.24) * g * open * (W.bolts ? 1.7 : 1); for (let c = 0; c < 3; c++) day[k][c] *= dim; }
    gray(day.sun, g * 0.5); gray(day.sky, g * 0.55); gray(day.ground, g * 0.5);
    const u = uniforms;
    sunAt(env.time, real); u.uGlowDir.value.copy(real).setY(Math.max(real.y, 0.015)).normalize(); u.uMoonDir.value.copy(moon);
    const isMoon = night > 0.4 + 0.001;
    if (isMoon) light.copy(moon); else light.copy(real);
    u.uSunDir.value.copy(isMoon ? moon : u.uGlowDir.value); env.sunDir.copy(u.uSunDir.value);
    light.y = Math.max(light.y, 0.17); light.normalize();      // a sun on the horizon still has to light the ground a little
    const power = W.dim * (isMoon ? 0.6 + 0.4 * W.dim : 1);
    u.uSunColor.value.setRGB(...day.sun).multiplyScalar(isMoon ? 1.6 * power : power); u.uZenith.value.setRGB(...day.zenith); u.uHorizon.value.setRGB(...day.horizon); u.uGlow.value.setRGB(...day.glow); u.uAnti.value.setRGB(...day.anti);
    u.uCloudCover.value = W.cover; u.uKind.value.set(clamp(W.cumulus + day.cloud[0], 0, 1), day.cloud[1], day.cloud[2] * (1 - 0.7 * g), day.cloud[3]);
    u.uNight.value = night; u.uStars.value = clamp((night - 0.3) / 0.6, 0, 1) * (1 - 0.75 * g); u.uWind.value = 0.4 + W.wind[0] * 0.04; u.uAmbient.value = 1; u.uTime.value = clock; u.uFlash.value = flash;
    u.uFogDensity.value = W.air * 2.6 * day.haze;
    // the air: the horizon beside the sun and under it
    const F = air.atmFog.value, G = air.atmGlow.value, mist = clamp(W.layer * 90, 0, 1);
    F.set(lerp(day.horizon[0] * 0.5 + day.anti[0] * 0.5, day.horizon[0], mist * 0.6), lerp(day.horizon[1] * 0.5 + day.anti[1] * 0.5, day.horizon[1], mist * 0.6), lerp(day.horizon[2] * 0.5 + day.anti[2] * 0.5, day.horizon[2], mist * 0.6), W.snow);
    F.x += 0.25 * flash; F.y += 0.28 * flash; F.z += 0.4 * flash;
    G.set(day.glow[0], day.glow[1], day.glow[2], clock); u.uFogColor.value.setRGB(F.x, F.y, F.z); scene.fog.color.setRGB(F.x, F.y, F.z);
    air.atmA.value.set(W.air * day.haze * (1 + night * 0.4), W.layer, W.layerH, level.shadow ? W.shade * open : 0);
    air.atmMood.value.set(night, clamp(W.layer / WEATHERS.fog.layer, 0, 1), W.snow, level.shadow ? 1 : 0);
    air.atmSun.value.set(u.uSunDir.value.x, u.uSunDir.value.y, u.uSunDir.value.z, W.wet); air.atmView.value.w = W.rain;
    u.uFogTint.value.set(F.x, F.y, F.z, clamp(0.25 + W.air * 1500 + W.layer * 60, 0, 0.96));
    // the lights
    sun.color.setRGB(...day.sun); sun.intensity = power;
    sun.shadow.autoUpdate = power * Math.max(...day.sun) > 0.25;      // the moon behind rain clouds throws no shadow worth drawing
    const soft = W.soft * (1 + 0.16 * g * open) + night * 0.1;
    hemi.color.setRGB(day.sky[0] + 0.9 * flash, day.sky[1] + 1.0 * flash, day.sky[2] + 1.4 * flash); hemi.groundColor.setRGB(...day.ground); hemi.intensity = soft * 1.5;
    renderer.toneMappingExposure = day.exp;
    env.night = night; env.wet = W.wet; env.snow = W.snow; env.fog = clamp(W.layer / WEATHERS.fog.layer, 0, 1); env.rain = W.rain; env.flakes = W.flakes; env.flash = flash;
    const a = RUNWAY_FROM_WEST + Math.PI + W.wind[1] * Math.PI / 180; env.windKt = W.wind[0] * (1 + 0.18 * gust); env.windDir = a; env.wind.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(env.windKt * KT);
  }

  /** the shadow map covers what the camera looks at: a square around the point on the ground in the middle of the picture, moved in whole texels so it does not crawl */
  function fitShadow(camera) {
    camera.getWorldDirection(look);
    const reach = look.y < -0.03 ? Math.min(-camera.position.y / look.y, 1500) : 260;
    const half = clamp(reach * 0.62 * Math.max(1, Math.min(camera.aspect || 1, 1.8) * 0.8), 45, 620);
    focus.copy(camera.position).addScaledVector(look, Math.min(reach, 1100)); focus.y = 0;
    basis.lookAt(light, zero, up); inverse.copy(basis).invert();
    const texel = half * 2 / sun.shadow.mapSize.x;
    focus.applyMatrix4(inverse); focus.x = Math.round(focus.x / texel) * texel; focus.y = Math.round(focus.y / texel) * texel; focus.applyMatrix4(basis);
    if (env.rain > 0.4) focus.y -= 1e5;      // under a rain sky a shadow cannot be seen: aim the map at nothing and save the whole pass
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(light, 900); sun.target.updateMatrixWorld();
    const c = sun.shadow.camera; if (c.right !== half) { c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 100; c.far = 1800; c.updateProjectionMatrix(); }
    sun.shadow.normalBias = texel * (half > 200 ? 3 : 1.1);      // from high up a low sun draws stripes over the fields otherwise
  }

  function lightning(dt) {
    flash = Math.max(0, flash - dt * (flash > 0.5 ? 9 : 2.6));
    if (!W.bolts || W.bolts < 0.6) return;
    nextBolt -= dt;
    if (nextBolt > 0) return;
    if (bolt === null) { bolt = 1 + Math.floor(rnd() * 2.5); if (env.onFlash) env.onFlash(); }      // a stroke is two or three quick flashes
    flash = 0.55 + rnd() * 0.45; bolt--;
    if (bolt <= 0) { bolt = null; nextBolt = 7 + rnd() * 12; } else nextBolt = 0.09 + rnd() * 0.12;
  }

  const env = {
    time, weather, night: 0, wet: 0, snow: 0, fog: 0, rain: 0, flakes: 0, flash: 0, windDir: 0, windKt: 6, wind: new THREE.Vector3(), sunDir: new THREE.Vector3(0, 1, 0), sun, hemi, noise, air, onFlash: null, uniforms,
    set({ time: t, weather: w, instant = false } = {}) {
      if (Number.isFinite(t)) { goal = clamp(t, 0, 24); if (instant) env.time = goal; }
      if (w && WEATHERS[w] && w !== env.weather) env.weather = w;
      if (instant) { for (const k of Object.keys(W)) { if (k === 'wind') W.wind = WEATHERS[env.weather].wind.slice(); else W[k] = WEATHERS[env.weather][k]; } sinceBake = 1e9; }
    },
    update(dt, camera) {
      clock += dt; gust = Math.sin(clock * 0.37) * 0.6 + Math.sin(clock * 0.93 + 2) * 0.4;
      const gap = goal - env.time;
      if (Math.abs(gap) > 0.12) env.time += gap * (1 - Math.exp(-dt * 1.8)); else env.time = goal;
      const T = WEATHERS[env.weather], ease = 1 - Math.exp(-dt * 0.9);
      for (const k of Object.keys(T)) {
        if (k === 'wind') { W.wind[0] += (T.wind[0] - W.wind[0]) * ease; W.wind[1] += (T.wind[1] - W.wind[1]) * ease; continue; }
        const e = k === 'wet' ? 1 - Math.exp(-dt * (T.wet > W.wet ? 0.35 : 0.07)) : k === 'snow' ? 1 - Math.exp(-dt * 0.16) : ease;
        if (k === 'snow' && T.snow < W.snow) { W.snow = Math.max(T.snow, W.snow - dt / MELT_S); continue; }      // it melts patch by patch, it does not vanish
        W[k] += (T[k] - W[k]) * e; if (Math.abs(T[k] - W[k]) < 1e-7) W[k] = T[k];
      }
      lightning(dt); compose(); if (camera) { if (level.shadow) fitShadow(camera); else { sun.position.copy(light).multiplyScalar(900); } }
      sinceBake += dt;
      if (sinceBake > BAKE_EVERY || (sinceBake > 1.2 && Math.abs(bakedAt - env.time) > 0.6)) { floor.setRGB(...day.ground).multiplyScalar(0.55).add(dropLight.setRGB(...day.sun).multiplyScalar(0.05 * W.dim)); sky.bake(floor); sinceBake = 0; bakedAt = env.time; }
      if (!camera) return;
      sky.update(camera);
      dropLight.setRGB(day.horizon[0] * 0.8 + 0.2, day.horizon[1] * 0.8 + 0.22, day.horizon[2] * 0.8 + 0.27);
      drops.update(dt, camera, { rain: W.rain, flakes: W.flakes, wind: env.wind, light: dropLight });
    },
    /** clouds are drawn live in the sky shader now; keep the async contract for callers */
    async prepare(pause) { compose(); sinceBake = 1e9; if (pause) await pause(); },
    quality(q) { if (!LEVELS[q]) return; const was = level.shadow; level = { ...LEVELS[q], reflect: level.reflect }; if (was !== level.shadow) shadows(level.shadow); sky.quality(q); },
    dispose() { sky.dispose(); drops.dispose(); cloudPack.dispose(); noise.dispose(); scene.remove(sun, sun.target, hemi); },
  };
  compose();
  return env;
}
