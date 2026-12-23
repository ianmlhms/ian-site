/* Time of day and weather (chosen in the menu, random by default, changeable while surfing: T / G).
 * One set of shared uniforms (env.uniforms) feeds the sky, the water, the seabed, the particles and the post pass; the lights and
 * the fog follow the same preset. Changing a preset eases over ~1.5 s. */
import { sstep, clamp } from './noise.js';

const THREE = window.THREE;

/* horizon = the sky low down, beside the sun; glow = under the sun; anti = opposite the sun. clouds = [cover added to the weather's, height of the
 * cumulus, high clouds, share of those combed into ripples] */
export const TIMES = {
  moien: { label: 'Moien', sun: [-0.6, 0.19, 0.78], sunColor: [1.0, 0.76, 0.52], sunPower: 3.0, zenith: [0.12, 0.36, 0.8], horizon: [0.98, 0.72, 0.62], glow: [1.35, 0.82, 0.42], anti: [0.7, 0.62, 0.78], ambient: 0.9, haze: 1.35, clouds: [0.01, 0.9, 0.75, 0.35] },
  mettes: { label: 'Mëttes', sun: [0.28, 0.83, 0.48], sunColor: [1.0, 0.97, 0.92], sunPower: 3.2, zenith: [0.035, 0.17, 0.56], horizon: [0.4, 0.62, 0.86], glow: [0.5, 0.68, 0.86], anti: [0.36, 0.6, 0.86], ambient: 1.0, haze: 0.8, clouds: [0.06, 1.7, 0.4, 0] },
  nomettes: { label: 'Nomëttes', sun: [0.5, 0.52, 0.69], sunColor: [1.0, 0.92, 0.8], sunPower: 3.1, zenith: [0.07, 0.24, 0.6], horizon: [0.56, 0.68, 0.8], glow: [0.86, 0.78, 0.66], anti: [0.46, 0.62, 0.82], ambient: 0.95, haze: 1.2, clouds: [0.02, 1.4, 0.55, 0.2] },
  owes: { label: 'Owes', sun: [0.7, 0.105, 0.71], sunColor: [1.0, 0.5, 0.2], sunPower: 3.0, zenith: [0.1, 0.13, 0.4], horizon: [0.92, 0.42, 0.3], glow: [1.5, 0.62, 0.16], anti: [0.42, 0.27, 0.5], ambient: 0.78, haze: 1.5, clouds: [0.02, 1.1, 1, 0.75] },
  nuecht: { label: 'Nuecht', sun: [-0.3, 0.55, 0.78], sunColor: [0.62, 0.74, 1.0], sunPower: 1.0, zenith: [0.022, 0.04, 0.105], horizon: [0.085, 0.14, 0.25], glow: [0.11, 0.17, 0.29], anti: [0.07, 0.11, 0.22], ambient: 0.45, night: 1, haze: 1, clouds: [0, 1.1, 0.35, 0.2] },
};
/* cumulus = their cover */
export const WEATHERS = {
  klor: { label: 'Klor', cover: 0.16, cumulus: 0.45, fog: 0.00045, wind: 0.55, swell: 0.9, dim: 1, gray: 0 },
  wollekeg: { label: 'Wollekeg', cover: 0.46, cumulus: 0.56, fog: 0.0006, wind: 0.75, swell: 1.0, dim: 0.95, gray: 0.05 },
  bedeckt: { label: 'Bedeckt', cover: 0.9, cumulus: 0.78, fog: 0.0011, wind: 0.9, swell: 1.05, dim: 0.42, gray: 0.6 },
  reen: { label: 'Reen', cover: 1.0, cumulus: 0.92, fog: 0.0019, wind: 1.35, swell: 1.25, dim: 0.3, gray: 0.75, rain: 1 },
  niwwel: { label: 'Niwwel', cover: 0.6, cumulus: 0.45, fog: 0.0065, wind: 0.4, swell: 0.85, dim: 0.55, gray: 0.55 },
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
    uGlow: { value: new THREE.Color() }, uAnti: { value: new THREE.Color() },      // the horizon under the sun and opposite it
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.0007 },
    uCloudCover: { value: 0.4 },
    uNight: { value: 0 },
    uWind: { value: 0.7 },
    uAmbient: { value: 1 },
    uUnder: { value: 0 },                  // camera under water (0/1, eased)
    uCloudTex: { value: null },
    uKind: { value: new THREE.Vector4() }, uSkyMap: { value: null },      // the clouds (clouds.js)
    uTrail: { value: null }, uTrailRect: { value: new THREE.Vector4(0, 0, 1, 0) },      // the board's track seen from above (wake.js): x, z, 1 / size, on
  };
  // the targets and the current (eased) values as plain numbers
  const cur = {}, tgt = {};
  function compose() {
    const T = TIMES[state.timeId], W = WEATHERS[state.weatherId];
    const gray = W.gray;
    const mixGray = (c, g) => { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; return [c[0] + (l - c[0]) * g, c[1] + (l - c[1]) * g, c[2] + (l - c[2]) * g]; };
    const night = T.night || 0;
    const zen = mixGray(T.zenith, gray * 0.8), hor = mixGray(T.horizon, gray * 0.7), dim = night ? 1 : 1 - 0.18 * gray;
    tgt.glow = mixGray(T.glow, gray * 0.85).map((c) => c * dim); tgt.anti = mixGray(T.anti, gray * 0.7).map((c) => c * dim);
    tgt.kind = [clamp(W.cumulus + T.clouds[0], 0, 1), T.clouds[1], T.clouds[2] * (1 - 0.7 * gray), T.clouds[3]];
    const fogCol = W.fog > 0.003 ? mixGray([hor[0] * 0.95 + 0.05, hor[1] * 0.95 + 0.05, hor[2] * 0.95 + 0.05], 0.4) : hor;
    tgt.sun = T.sun.slice(); tgt.sunColor = T.sunColor.map((c) => c * T.sunPower * W.dim);
    tgt.zenith = zen.map((c) => c * (night ? 1 : 1 - 0.25 * gray)); tgt.horizon = hor.map((c) => c * (night ? 1 : 1 - 0.18 * gray));
    tgt.fog = fogCol.map((c) => c * (night ? 1 : 1 - 0.2 * gray)); tgt.fogDensity = W.fog * (W.fog > 0.003 ? 1 : T.haze) * (night ? 1.4 : 1);
    tgt.cover = W.cover; tgt.night = night; tgt.wind = W.wind; tgt.ambient = T.ambient * (0.75 + 0.25 * W.dim) * (night ? 1 + 0.6 * gray : 1);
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
    u.uGlow.value.setRGB(...cur.glow); u.uAnti.value.setRGB(...cur.anti); u.uKind.value.set(...cur.kind);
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
      const low = sstep(0.4, 0.08, uniforms.uSunDir.value.y) * (1 - cur.night);        // against a low sun he is a black shape without some light from the sky behind the camera
      hemi.color.copy(z).lerp(h, 0.35).multiplyScalar((1.6 + 1.3 * low) * cur.ambient + 0.1);
      hemi.color.r += 0.24 * cur.night; hemi.color.g += 0.34 * cur.night; hemi.color.b += 0.55 * cur.night;       // moonlight on the surfers
      hemi.groundColor.setRGB(0.05, 0.28, 0.32).multiplyScalar((0.9 + 0.6 * low) * cur.ambient + 0.1);
      if (scene.fog) { scene.fog.color.copy(uniforms.uFogColor.value); scene.fog.density = cur.fogDensity; }
    },
    sstep,
  };
}

/** How the sky lies in the round cloud map: the zenith in the middle, the horizon on a circle of this radius (of the map's width). */
export const SKY_MAP_SCALE = 0.485;

/** GLSL shared by the sky dome and the water reflections: skyColor(dir). Needs the env uniforms. */
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uFogColor; uniform vec3 uGlow; uniform vec3 uAnti;
uniform float uFogDensity; uniform float uCloudCover; uniform float uNight; uniform float uTime; uniform float uWind; uniform float uAmbient; uniform float uUnder;
uniform sampler2D uCloudTex; uniform sampler2D uSkyMap;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 skyBase(vec3 dir) {
  float h = max(dir.y, 0.0), sd = max(dot(dir, uSunDir), 0.0);
  // round the horizon: the glow under the sun, the plain horizon beside it, the cool side opposite
  float side = dot(dir.xz, uSunDir.xz) / max(1e-4, length(dir.xz) * length(uSunDir.xz)) * 0.5 + 0.5;
  vec3 hor = mix(mix(uAnti, uHorizon, smoothstep(0.05, 0.6, side)), uGlow, smoothstep(0.55, 1.0, side) * exp(-h * 2.2));
  vec3 col = mix(hor, uZenith, 1.0 - exp(-h * (2.6 + 1.6 * smoothstep(0.1, 0.5, uSunDir.y))));
  col = mix(col, hor * 0.92, smoothstep(0.0, -0.25, dir.y));
  col += uSunColor * (pow(sd, 6.0) * 0.05 + pow(sd, 48.0) * 0.16) * (1.0 - uNight * 0.6);
  return col;
}
#ifdef SMOOTH_SKY
// a texel of the map covers several pixels of the picture: read plainly the clouds had saw teeth (B-spline out of four reads)
vec4 skyMap(vec2 uv) {
  vec2 n = vec2(textureSize(uSkyMap, 0)), p = uv * n - 0.5, f = fract(p), g = 1.0 - f, i = p - f;
  vec2 w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), a = w0 + w1, b = 1.0 - a;
  vec2 lo = (i - 0.5 + w1 / a) / n, hi = (i + 1.5 + w3 / b) / n;
  return mix(mix(textureLod(uSkyMap, hi, 0.0), textureLod(uSkyMap, vec2(lo.x, hi.y), 0.0), a.x), mix(textureLod(uSkyMap, vec2(hi.x, lo.y), 0.0), textureLod(uSkyMap, lo, 0.0), a.x), a.y);
}
#else
vec4 skyMap(vec2 uv) { return texture2D(uSkyMap, uv); }
#endif
vec3 skyColor(vec3 dir) {
  vec3 col = skyBase(dir);
  vec4 c = skyMap(dir.xz / (1.0 + max(dir.y, 0.0)) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5);
  float clear = 1.0 - c.a, sd = max(dot(dir, uSunDir), 0.0);
  col = col * clear + c.rgb * c.rgb * 4.0;
  if (uNight > 0.0) {
    vec2 sp = dir.xz / (dir.y + 0.3) * 220.0;
    float s = step(0.9965, hash12(floor(sp))) * smoothstep(0.05, 0.3, dir.y) * clear;
    col += vec3(s) * uNight * 0.9 + vec3(0.9, 0.95, 1.0) * smoothstep(0.9993, 0.9996, sd) * uNight * 1.5 * clear;
  } else if (sd > 0.97) {
    // soft rim and a glow (a hard edge looks like a paper disc); behind a cloud one wide glow, not a white blob in every gap
    float open = smoothstep(0.75, 0.3, textureLod(uSkyMap, uSunDir.xz / (1.0 + uSunDir.y) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5, 4.5).a);
    col += uSunColor * (smoothstep(0.9993, 0.99985, sd) * 3.0 * clear * open + pow(sd, 900.0) * 0.45 * mix(0.6, clear, open) + pow(sd, 220.0) * 0.4 * (1.0 - open));
  }
  return col;
}
// under water: brighter and bluer towards the surface and the sun, dark towards the deep
vec3 waterHaze(vec3 dir) {
  float up = smoothstep(-0.35, 0.6, dir.y), sd = max(dot(dir, normalize(uSunDir + vec3(0.0, 0.7, 0.0))), 0.0);
  // rays of light that stand round the sun and wander slowly
  vec3 S = normalize(uSunDir + vec3(0.0, 0.7, 0.0)), A = normalize(cross(S, vec3(1.0, 0.0, 0.0))), B = cross(S, A);
  float turn = atan(dot(dir, B), dot(dir, A)) / 6.28318;
  float rays = textureLod(uCloudTex, vec2(turn * 2.0, uTime * 0.013), 1.0).g * textureLod(uCloudTex, vec2(turn * 5.0 + 0.3, 0.5 - uTime * 0.021), 1.0).g;
  float shine = smoothstep(0.2, 0.42, rays) * smoothstep(0.1, 0.8, sd) * (1.0 - smoothstep(0.93, 1.0, sd));
  return (mix(vec3(0.003, 0.055, 0.09), vec3(0.03, 0.34, 0.36), up + 0.6 * pow(sd, 4.0)) + vec3(0.1, 0.42, 0.38) * shine) * max(uSunColor.g * 0.22 + 0.06, 0.16);      // (a stormy night: still enough to see him)
}
vec3 applyFog(vec3 col, float dist, vec3 dir) {
  float f = 1.0 - exp(-dist * uFogDensity);
  vec3 fc = mix(uFogColor, skyBase(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z))), 0.5);
  return mix(col, fc, clamp(f, 0.0, 1.0));
}
`;
