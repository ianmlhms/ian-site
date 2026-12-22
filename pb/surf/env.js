/* Time of day and weather (chosen in the menu, random by default, changeable while surfing: T / G).
 * One set of shared uniforms (env.uniforms) feeds the sky, the water, the seabed, the particles and the post pass; the lights and
 * the fog follow the same preset. Changing a preset eases over ~1.5 s. */
import { sstep } from './noise.js';

const THREE = window.THREE;

export const TIMES = {
  moien: { label: 'Moien', sun: [-0.62, 0.21, 0.76], sunColor: [1.0, 0.78, 0.54], sunPower: 2.9, zenith: [0.13, 0.34, 0.74], horizon: [0.86, 0.7, 0.55], ambient: 0.85 },
  mettes: { label: 'Mëttes', sun: [0.28, 0.83, 0.48], sunColor: [1.0, 0.97, 0.92], sunPower: 3.1, zenith: [0.07, 0.24, 0.62], horizon: [0.42, 0.6, 0.8], ambient: 1.0 },
  nomettes: { label: 'Nomëttes', sun: [0.5, 0.52, 0.69], sunColor: [1.0, 0.93, 0.83], sunPower: 3.0, zenith: [0.11, 0.31, 0.68], horizon: [0.52, 0.66, 0.8], ambient: 0.95 },
  owes: { label: 'Owes', sun: [0.36, 0.1, 0.93], sunColor: [1.0, 0.58, 0.3], sunPower: 2.6, zenith: [0.13, 0.22, 0.5], horizon: [0.98, 0.6, 0.4], ambient: 0.7 },
  nuecht: { label: 'Nuecht', sun: [-0.3, 0.55, 0.78], sunColor: [0.62, 0.74, 1.0], sunPower: 1.0, zenith: [0.022, 0.04, 0.105], horizon: [0.085, 0.14, 0.25], ambient: 0.45, night: 1 },
};
export const WEATHERS = {
  klor: { label: 'Klor', cover: 0.16, fog: 0.00055, wind: 0.55, swell: 0.9, dim: 1, gray: 0 },
  wollekeg: { label: 'Wollekeg', cover: 0.46, fog: 0.0007, wind: 0.75, swell: 1.0, dim: 0.95, gray: 0.05 },
  bedeckt: { label: 'Bedeckt', cover: 0.9, fog: 0.0011, wind: 0.9, swell: 1.05, dim: 0.42, gray: 0.6 },
  reen: { label: 'Reen', cover: 1.0, fog: 0.0019, wind: 1.35, swell: 1.25, dim: 0.3, gray: 0.75, rain: 1 },
  niwwel: { label: 'Niwwel', cover: 0.6, fog: 0.0065, wind: 0.4, swell: 0.85, dim: 0.55, gray: 0.55 },
};
export const TIME_IDS = Object.keys(TIMES);
export const WEATHER_IDS = Object.keys(WEATHERS);
const RANDOM_TIMES = ['moien', 'mettes', 'mettes', 'nomettes', 'nomettes', 'owes', 'nuecht'];
const RANDOM_WEATHERS = ['klor', 'klor', 'wollekeg', 'wollekeg', 'wollekeg', 'bedeckt', 'reen', 'niwwel'];

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const c3 = (a, k = 1) => new THREE.Color(a[0] * k, a[1] * k, a[2] * k);

export function createEnv({ time = 'random', weather = 'random', random = Math.random } = {}) {
  const pick = (list) => list[Math.floor(random() * list.length) % list.length];
  const choice = { time, weather };
  const state = { timeId: time === 'random' ? pick(RANDOM_TIMES) : time, weatherId: weather === 'random' ? pick(RANDOM_WEATHERS) : weather };
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(3, 3, 3) },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.0007 },
    uCloudCover: { value: 0.4 },
    uNight: { value: 0 },
    uWind: { value: 0.7 },
    uAmbient: { value: 1 },
    uUnder: { value: 0 },                  // camera under water (0/1, eased)
    uCloudTex: { value: null },
  };
  // the targets and the current (eased) values as plain numbers
  const cur = {}, tgt = {};
  function compose() {
    const T = TIMES[state.timeId], W = WEATHERS[state.weatherId];
    const gray = W.gray;
    const mixGray = (c, g) => { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; return [c[0] + (l - c[0]) * g, c[1] + (l - c[1]) * g, c[2] + (l - c[2]) * g]; };
    const night = T.night || 0;
    const zen = mixGray(T.zenith, gray * 0.8), hor = mixGray(T.horizon, gray * 0.7);
    const fogCol = W.fog > 0.003 ? mixGray([hor[0] * 0.95 + 0.05, hor[1] * 0.95 + 0.05, hor[2] * 0.95 + 0.05], 0.4) : hor;
    tgt.sun = T.sun.slice(); tgt.sunColor = T.sunColor.map((c) => c * T.sunPower * W.dim);
    tgt.zenith = zen.map((c) => c * (night ? 1 : 1 - 0.25 * gray)); tgt.horizon = hor.map((c) => c * (night ? 1 : 1 - 0.18 * gray));
    tgt.fog = fogCol.map((c) => c * (night ? 1 : 1 - 0.2 * gray)); tgt.fogDensity = W.fog * (night ? 1.4 : 1);
    tgt.cover = W.cover; tgt.night = night; tgt.wind = W.wind; tgt.ambient = T.ambient * (0.75 + 0.25 * W.dim);
    tgt.swell = W.swell; tgt.rain = W.rain ? 1 : 0;
  }
  compose();
  Object.keys(tgt).forEach((k) => { cur[k] = Array.isArray(tgt[k]) ? tgt[k].slice() : tgt[k]; });
  const listeners = new Set();

  function apply() {
    const u = uniforms;
    u.uSunDir.value.set(cur.sun[0], cur.sun[1], cur.sun[2]).normalize();
    u.uSunColor.value.setRGB(cur.sunColor[0], cur.sunColor[1], cur.sunColor[2]);
    u.uZenith.value.setRGB(cur.zenith[0], cur.zenith[1], cur.zenith[2]);
    u.uHorizon.value.setRGB(cur.horizon[0], cur.horizon[1], cur.horizon[2]);
    u.uFogColor.value.setRGB(cur.fog[0], cur.fog[1], cur.fog[2]);
    u.uFogDensity.value = cur.fogDensity;
    u.uCloudCover.value = cur.cover; u.uNight.value = cur.night; u.uWind.value = cur.wind; u.uAmbient.value = cur.ambient;
  }
  apply();

  return {
    uniforms, state, choice,
    get swell() { return cur.swell; },
    get rain() { return cur.rain; },
    get night() { return cur.night; },
    get sunDir() { return uniforms.uSunDir.value; },
    get sunColor() { return uniforms.uSunColor.value; },
    setTime(id) { choice.time = id; state.timeId = id === 'random' ? pick(RANDOM_TIMES) : id; compose(); listeners.forEach((f) => f()); },
    setWeather(id) { choice.weather = id; state.weatherId = id === 'random' ? pick(RANDOM_WEATHERS) : id; compose(); listeners.forEach((f) => f()); },
    cycleTime() { const i = TIME_IDS.indexOf(state.timeId); this.setTime(TIME_IDS[(i + 1) % TIME_IDS.length]); return state.timeId; },
    cycleWeather() { const i = WEATHER_IDS.indexOf(state.weatherId); this.setWeather(WEATHER_IDS[(i + 1) % WEATHER_IDS.length]); return state.weatherId; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Eases towards the preset (instant = true jumps). */
    update(dt, instant = false) {
      const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
      for (const key of Object.keys(tgt)) {
        if (Array.isArray(tgt[key])) for (let i = 0; i < tgt[key].length; i++) cur[key][i] += (tgt[key][i] - cur[key][i]) * k;
        else cur[key] += (tgt[key] - cur[key]) * k;
      }
      apply();
    },
    /** Light and fog for the standard materials (the surfers, the beach props). */
    applyLights({ sunLight, hemi, scene }) {
      const sc = uniforms.uSunColor.value, z = uniforms.uZenith.value, h = uniforms.uHorizon.value;
      sunLight.color.copy(sc).multiplyScalar(0.9);
      sunLight.intensity = 1;
      hemi.color.copy(z).lerp(h, 0.35).multiplyScalar(1.6 * cur.ambient + 0.1);
      hemi.color.r += 0.24 * cur.night; hemi.color.g += 0.34 * cur.night; hemi.color.b += 0.55 * cur.night;       // moonlight on the surfers
      hemi.groundColor.setRGB(0.05, 0.28, 0.32).multiplyScalar(0.9 * cur.ambient + 0.1);
      if (scene.fog) { scene.fog.color.copy(uniforms.uFogColor.value); scene.fog.density = cur.fogDensity; }
    },
    sstep,
  };
}

/** GLSL shared by the sky dome and the water reflections: skyColor(dir). Needs the env uniforms. */
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uFogColor;
uniform float uFogDensity; uniform float uCloudCover; uniform float uNight; uniform float uTime; uniform float uWind; uniform float uAmbient; uniform float uUnder;
uniform sampler2D uCloudTex;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 skyBase(vec3 dir) {
  float h = max(dir.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.45));
  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.25, dir.y));
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 6.0) * 0.07 + pow(sd, 48.0) * 0.18) * (1.0 - uNight * 0.6);
  // a low sun: a warm band along the horizon, strongest on the sun's side
  col += uSunColor * vec3(0.13, 0.075, 0.03) * exp(-h * 7.0) * (0.35 + 0.65 * sd * sd) * smoothstep(0.35, 0.05, uSunDir.y) * (1.0 - uNight) * (1.0 - uCloudCover * 0.7);
  return col;
}
float cloudDensity(vec3 dir, float lod) {
  if (dir.y <= 0.005) return 0.0;
  vec2 uv = dir.xz / (dir.y + 0.1) * 0.16 + vec2(uTime * 0.0016 * (0.4 + uWind), uTime * 0.0009);
  float n = texture2D(uCloudTex, uv).r * 0.65 + texture2D(uCloudTex, uv * 2.7 + 0.31).r * 0.35;
  float c = smoothstep(1.0 - uCloudCover - 0.02, 1.0 - uCloudCover + 0.16 + lod, n);
  return c * smoothstep(0.0, 0.14, dir.y);
}
vec3 skyColor(vec3 dir) {
  vec3 col = skyBase(dir);
  float c = cloudDensity(dir, 0.0);
  if (c > 0.0) {
    float sd = max(dot(dir, uSunDir), 0.0);
    vec3 lit = mix(vec3(0.86, 0.89, 0.93) * (uZenith * 0.5 + 0.75), uSunColor * 0.45 + uHorizon * 0.4, 0.35 + 0.25 * pow(sd, 4.0));
    lit *= 0.82 + 0.18 * smoothstep(0.2, 0.9, texture2D(uCloudTex, dir.xz / (dir.y + 0.1) * 0.5).g);
    lit = mix(lit, uHorizon * 0.9 + 0.1, smoothstep(0.35, 0.0, dir.y) * 0.5);
    lit *= mix(1.0, 0.55, uCloudCover * uCloudCover);
    lit = mix(lit, uZenith * 2.5 + 0.02, uNight * 0.85);
    col = mix(col, lit, c);
  }
  if (uNight > 0.0) {
    vec2 sp = dir.xz / (dir.y + 0.3) * 220.0;
    float s = step(0.9965, hash12(floor(sp))) * smoothstep(0.05, 0.3, dir.y) * (1.0 - c);
    col += vec3(s) * uNight * 0.9;
    float md = max(dot(dir, uSunDir), 0.0);
    col += vec3(0.9, 0.95, 1.0) * smoothstep(0.9993, 0.9996, md) * uNight * 1.5;
  } else {
    float sd = max(dot(dir, uSunDir), 0.0);
    col += uSunColor * (smoothstep(0.9993, 0.99985, sd) * 3.0 + pow(sd, 900.0) * 0.45) * (1.0 - c * 0.9);   // soft rim and a glow: a hard edge looks like a paper disc
  }
  return col;
}
// under water: brighter and bluer towards the surface and the sun, dark towards the deep
vec3 waterHaze(vec3 dir) {
  float up = smoothstep(-0.35, 0.6, dir.y), sd = max(dot(dir, normalize(uSunDir + vec3(0.0, 0.7, 0.0))), 0.0);
  return mix(vec3(0.004, 0.09, 0.1), vec3(0.03, 0.34, 0.32), up + 0.5 * pow(sd, 4.0)) * (uSunColor.g * 0.22 + 0.06);
}
vec3 applyFog(vec3 col, float dist, vec3 dir) {
  float f = 1.0 - exp(-dist * uFogDensity);
  vec3 fc = mix(uFogColor, skyBase(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z))), 0.5);
  return mix(col, fc, clamp(f, 0.0, 1.0));
}
`;
