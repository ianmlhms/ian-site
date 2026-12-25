/* Painted clouds for the sky dome: soft billowy cumulus and wispy high cirrus evaluated at full screen resolution on curved Earth shells.
 * Replaces the low-res stereographic ray-marched cloud map (which showed rectangular blocks, slice bands and vertical horizon smears from the cockpit).
 * One 256x256 tileable RGBA texture holds four noise fields; the sky shader samples rotated layers so there is no repeating grid and zero offscreen passes. */
import { fbmTile, clamp } from '../../surf/noise.js';

function hash2(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Anisotropic tileable fBM with independent X and Y periods so cirrus streaks wrap seamlessly. */
function fbmTileXY(x, y, px, py, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    const sx = x * f, sy = y * f, mx = px * f, my = py * f;
    const ix = Math.floor(sx), iy = Math.floor(sy);
    const fx = sx - ix, fy = sy - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const wx = (v) => ((v % mx) + mx) % mx, wy = (v) => ((v % my) + my) % my;
    const a = hash2(wx(ix), wy(iy)), b = hash2(wx(ix + 1), wy(iy)), c = hash2(wx(ix), wy(iy + 1)), d = hash2(wx(ix + 1), wy(iy + 1));
    sum += amp * (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

/** Tileable painted cloud pack:
 *  R = soft cumulus macro banks, G = billow cauliflower puffs, B = wind-combed cirrus streaks, A = soft stratus / edge feathering. */
export function createCloudPack(THREE, size = 256) {
  const data = new Uint8Array(size * size * 4);
  const billow = (u, v, f, oct) => {
    const n = fbmTile(u, v, f, oct);
    // Rounded soft billow shaping without sharp Worley edges
    const b = 1.0 - Math.abs(n * 2.0 - 1.0);
    return n * 0.55 + b * b * 0.45;
  };
  for (let j = 0, o = 0; j < size; j++) {
    const v = j / size;
    for (let i = 0; i < size; i++) {
      const u = i / size;
      // R: broad cumulus lobes
      const r1 = fbmTile(u * 4, v * 4, 4, 4);
      const r2 = fbmTile(u * 8 + 2.3, v * 8 + 5.7, 8, 3);
      const r = clamp((r1 * 0.66 + r2 * 0.34 - 0.16) / 0.68, 0, 1);

      // G: puffy cauliflower detail
      const g1 = billow(u * 6 + 4.1, v * 6 + 1.9, 6, 4);
      const g2 = billow(u * 14 + 7.3, v * 14 + 3.1, 14, 3);
      const g = clamp((g1 * 0.62 + g2 * 0.38 - 0.18) / 0.66, 0, 1);

      // B: anisotropic wind-combed high cirrus streaks with gentle domain curl (seamlessly wrapped)
      const wx = fbmTile(u * 3 + 1.1, v * 3 + 6.4, 3, 2) - 0.5;
      const wy = fbmTile(u * 3 + 5.8, v * 3 + 2.2, 3, 2) - 0.5;
      const cu = u + wx * 0.22;
      const cv = v + wy * 0.16;
      const b1 = fbmTileXY(cu * 3, cv * 14, 3, 14, 4);
      const b2 = fbmTileXY(cu * 6 + 2.4, cv * 28 + 1.7, 6, 28, 3);
      const b = clamp((b1 * 0.62 + b2 * 0.38 - 0.22) / 0.58, 0, 1);

      // A: smooth stratus / altocumulus veil & micro-feather
      const a1 = fbmTile(u * 5 + 8.1, v * 5 + 4.6, 5, 4);
      const a2 = fbmTile(u * 16 + 0.9, v * 16 + 9.3, 16, 2);
      const a = clamp((a1 * 0.68 + a2 * 0.32 - 0.16) / 0.68, 0, 1);

      data[o++] = Math.round(r * 255);
      data[o++] = Math.round(g * 255);
      data[o++] = Math.round(b * 255);
      data[o++] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** GLSL shared by the sky dome and its reflection bake. Evaluates both high cirrus and sculpted painted cumulus. */
export const CLOUD_GLSL = /* glsl */`
uniform sampler2D uCloudPack;
uniform vec4 uKind;      // x: cumulus cover, y: cumulus height, z: high cirrus weight, w: ripple share

const mat2 CLOUD_ROT = mat2(0.80, 0.60, -0.60, 0.80);

// Curved Earth shell: finite even at d.y = 0, so distant clouds shrink naturally towards the horizon without vertical smears
float cloudShell(float dy, float h) {
  float y = max(dy, 0.004);
  float b = 30.0 * y;
  return sqrt(b * b + 60.0 * h + h * h) - b;
}

vec2 cloudDrift() {
  float spd = 0.0042 * (0.45 + uWind);
  return vec2(uTime * spd, uTime * spd * 0.38);
}

// Continuous painted cumulus height field (0..1) with organic warp and rotated octaves (no rectangular grid)
float cumulusField(vec2 p, float cover, float overcast, vec2 drift, out float puffOut) {
  vec2 q = p * 0.145 + drift;
  vec2 warp = (texture2D(uCloudPack, q * 0.24 + vec2(0.17, 0.61)).ra - 0.5) * 0.48;
  vec2 qw = q + warp;
  vec4 nA = texture2D(uCloudPack, qw * 0.46);
  vec4 nB = texture2D(uCloudPack, (CLOUD_ROT * qw) * 1.08 + vec2(0.37, 0.73) + drift * 0.18);
  vec4 nC = texture2D(uCloudPack, (CLOUD_ROT * (CLOUD_ROT * qw)) * 2.35 - drift * 0.14);

  float banks = nA.r * 0.54 + nB.r * 0.30 + nA.a * 0.16;
  float puffs = nB.g * 0.56 + nC.g * 0.30 + nC.a * 0.14;
  puffOut = puffs;

  float raw = banks * 0.72 + puffs * 0.28;
  // Smooth threshold calibrated to the noise distribution: ~22% fair-weather cumulus in sun, ~50% in clouds, 100% deck in rain/storm
  float thresh = mix(0.71, 0.33, clamp(cover, 0.0, 1.0));
  float feather = mix(0.14, 0.22, overcast);
  float h = smoothstep(thresh - feather * 0.28, thresh + feather, raw);

  // Soft wispy erosion at edges on partly cloudy days; fuller continuous deck in rain/storm
  float edgeErode = (1.0 - smoothstep(0.68, 0.98, overcast)) * 0.22;
  h = clamp(h - (1.0 - puffs) * edgeErode * (1.0 - h * 0.85), 0.0, 1.0);

  // Overcast rain/storm/snow stratus ceiling smoothly fills clear gaps with textured grey belly
  float stratus = smoothstep(0.70, 0.99, overcast);
  float deck = mix(0.55, 0.92, nA.a * 0.55 + nB.a * 0.45);
  return mix(h, max(h, deck), stratus);
}

// Fast alpha-only lookup for sun disc occlusion
float cloudOcclusion(vec3 dir) {
  if (dir.y <= 0.005) return 1.0;
  vec2 drift = cloudDrift();
  float t = cloudShell(dir.y, 1.0);
  float puff;
  float h = cumulusField(dir.xz * t, uKind.x, uCloudCover, drift, puff);
  return smoothstep(0.05, 0.65, h) * smoothstep(0.0, 0.10, dir.y);
}

// Returns vec4(premultiplied cloud radiance, cloud opacity)
vec4 paintClouds(vec3 dir, vec3 skyCol, vec3 hazeCol) {
  if (dir.y < -0.01) return vec4(0.0);
  vec2 drift = cloudDrift();
  vec3 L = normalize(uSunDir);
  float low = 1.0 - smoothstep(0.06, 0.44, uGlowDir.y);
  float sd = dot(dir, uGlowDir);
  float sunDot = dot(dir, L);
  float night = uNight;
  float overcast = uCloudCover;
  float stormDark = smoothstep(0.75, 1.0, overcast);

  // ---- 1. Thin high cirrus & altocumulus ripples ----
  vec3 cirrusCol = vec3(0.0);
  float cirrusA = 0.0;
  float highWeight = uKind.z * (1.0 - stormDark * 0.85);
  if (highWeight > 0.01 && dir.y > 0.015) {
    float th = cloudShell(dir.y, 3.8);
    vec2 hp = dir.xz * th * 0.068 + drift * 1.45;
    vec2 cq = mat2(0.86, 0.51, -0.51, 0.86) * hp;
    vec2 curl = (texture2D(uCloudPack, cq * 0.42 + vec2(0.21, 0.53)).ra - 0.5) * 0.35;
    float wisp1 = texture2D(uCloudPack, cq * vec2(0.75, 1.45) + curl).b;
    float wisp2 = texture2D(uCloudPack, (CLOUD_ROT * cq) * 1.85 - curl * 0.7).b;
    float patchMask = smoothstep(0.32, 0.76, texture2D(uCloudPack, cq * 0.38 + vec2(0.6, 0.1)).a);
    float wisps = smoothstep(0.40, 0.90, wisp1 * 0.65 + wisp2 * 0.35) * patchMask;
    float ripples = smoothstep(0.46, 0.82, (sin((cq.x + curl.x * 2.2) * 18.0) * 0.5 + 0.5) * 0.38 + wisp2 * 0.62) * patchMask;
    cirrusA = mix(wisps * 0.52, max(wisps * 0.45, ripples * 0.46), uKind.w) * highWeight * smoothstep(0.015, 0.18, dir.y);

    // High clouds catch warm sunset fire from below and stay soft silvery blue at night
    vec3 dayCirrus = mix(uHorizon * 0.55 + uZenith * 0.55, vec3(1.0, 0.99, 0.97) * (uSunColor * 0.28 + uHorizon * 0.45), 0.75);
    vec3 duskCirrus = mix(uAnti * 0.75 + uGlow * 0.35, uGlow * 0.95 + uSunColor * 0.35, smoothstep(-0.35, 0.85, sd));
    vec3 cCol = mix(dayCirrus, duskCirrus, low);
    cCol += uSunColor * pow(max(sd, 1e-4), 10.0) * 0.24 * (1.0 - night);
    cCol = mix(cCol, uZenith * 1.9 + uHorizon * 0.55, night * 0.88);
    cirrusCol = mix(cCol, hazeCol, 0.55 * smoothstep(0.28, 0.02, dir.y));
  }

  // ---- 2. Soft painted cumulus & rain/storm deck ----
  vec3 cumCol = vec3(0.0);
  float cumA = 0.0;
  float cover = max(uKind.x, stormDark * 0.95);
  if (cover > 0.01 && dir.y > 0.002) {
    float t0 = cloudShell(dir.y, 1.0);
    vec2 p0 = dir.xz * t0;
    float puff0;
    float h0 = cumulusField(p0, cover, overcast, drift, puff0);

    #ifdef CLOUDS_LOW
      float H = h0;
      float puff = puff0;
      vec2 p1 = p0;
      float t1 = t0;
    #else
      // Smooth single-step height-field parallax (gives real puffy volume without discrete pancake slices)
      float lift = h0 * 0.30 * clamp(uKind.y, 0.8, 1.7) * smoothstep(0.02, 0.28, dir.y) * (1.0 - stormDark * 0.55);
      float t1 = cloudShell(dir.y, 1.0 + lift);
      vec2 p1 = dir.xz * t1;
      float puff1;
      float h1 = cumulusField(p1, cover, overcast, drift, puff1);
      float H = mix(h0, h1, 0.62);
      float puff = mix(puff0, puff1, 0.62);
    #endif

    // Clear sky gap right around a very low sun on sunny days so the sun disc is clean
    float sunClear = 1.0 - low * smoothstep(0.96, 0.988, sd) * smoothstep(0.55, 0.35, cover);
    H *= sunClear;

    // Directional self-shadowing towards the sun/moon
    vec2 sunOff = L.xz / max(L.y + 0.38, 0.46);
    float tmp;
    float hSun1 = cumulusField(p1 + sunOff * 0.26, cover, overcast, drift, tmp);
    #ifdef CLOUDS_LOW
      float hSun2 = hSun1;
    #else
      float hSun2 = cumulusField(p1 + sunOff * 0.72, cover, overcast, drift, tmp);
    #endif

    // Painted cumulus shading: sunlit billowy top crest vs cool shaded flat belly
    float slopeLit = clamp((H - hSun1) * 2.5 + 0.50, 0.0, 1.0);
    float transmit = exp(-(hSun1 * 0.52 + hSun2 * 0.82) * mix(1.25, 2.15, stormDark));
    float crown = smoothstep(0.12, 0.82, H);
    float direct = clamp(slopeLit * 0.55 + transmit * 0.45, 0.0, 1.0) * (0.48 + 0.52 * crown);

    // Sunlit colour: warm creamy daylight, peach/gold at dusk, soft moonlight at night, muted diffuse in rain
    vec3 sunLight = uSunColor * mix(0.42, 0.34, low) * (1.0 - stormDark * 0.62);
    vec3 topBase = mix(uHorizon * 0.48 + uZenith * 0.38 + sunLight, uGlow * 0.55 + sunLight * 1.15 + uAnti * 0.22, low);
    // Shaded underside: soft sky-blue belly in sun, cool lavender-violet at dusk, heavy slate-grey in rain/storm
    vec3 underDay = mix(uZenith * 0.44 + uHorizon * 0.46, uAnti * 0.48 + uHorizon * 0.34, 0.5);
    vec3 underDusk = uAnti * 0.48 + uHorizon * 0.22 + uGlow * 0.08;
    vec3 underCol = mix(underDay, underDusk, low);
    // Rain/storm thick overcast has darker textured undersides
    vec3 rainBellies = (uHorizon * 0.52 + uZenith * 0.32) * mix(0.52, 0.86, 1.0 - H * 0.65 + puff * 0.25);
    underCol = mix(underCol, rainBellies, stormDark * 0.82);

    vec3 lit = mix(underCol, topBase, direct);
    // Gentle billow sculpting inside each puff
    lit *= 0.90 + 0.18 * puff * (0.4 + 0.6 * direct);

    // Silver lining / forward scatter on thin edges near the sun
    float edge = H * (1.0 - H) * 4.0;
    float sPos = max(sunDot, 1e-4);
    float forwardScatter = (pow(sPos, 5.0) * 0.30 + pow(sPos, 22.0) * 0.48) * (0.35 + 0.65 * edge);
    lit += uSunColor * forwardScatter * (1.0 - stormDark * 0.75) * (1.0 - night * 0.75) * 0.42;

    // Night clouds: deep quiet slate-indigo, subtly silver-rimmed near the moon (never bright grey blocks)
    if (night > 0.01) {
      float md = max(dot(dir, uMoonDir), 1e-4);
      vec3 nightUnder = uZenith * 0.95 + uHorizon * 0.28;
      vec3 nightLit = uZenith * 1.55 + uHorizon * 0.62 + vec3(0.08, 0.11, 0.18) * (pow(md, 6.0) * 0.7 + pow(md, 24.0) * 1.1) * (0.35 + 0.65 * edge);
      vec3 nightCol = mix(nightUnder, nightLit, direct * 0.75 + 0.15);
      lit = mix(lit, nightCol, night);
    }

    // Lightning lights the storm deck from within
    lit += vec3(0.52, 0.60, 0.90) * uFlash * (0.35 + 0.65 * H) * (0.7 + 0.5 * puff);

    // Soft opacity and smooth aerial perspective into the horizon haze (eliminates hard horizon cut & smears)
    float horFade = smoothstep(0.004, mix(0.14, 0.08, stormDark), dir.y);
    float distHaze = 1.0 - exp(-t1 * (0.065 + uFogDensity * 220.0));
    cumCol = mix(lit, hazeCol, clamp(distHaze * 0.82, 0.0, 0.90));
    cumA = smoothstep(0.02, mix(0.68, 0.48, stormDark), H) * horFade;
  }

  // Composite cumulus in front of high cirrus (premultiplied)
  vec3 totalCol = cumCol * cumA + cirrusCol * cirrusA * (1.0 - cumA);
  float totalA = cumA + cirrusA * (1.0 - cumA);
  return vec4(totalCol, clamp(totalA, 0.0, 1.0));
}
`;
