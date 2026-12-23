/* The clouds: real volumes (ray-marched with light and shadow), but painted once into a round map of the whole sky instead of on every
 * frame: the sky and the water's reflections then read one texture. A narrow strip of the map is painted again each frame, so the clouds drift
 * and a new time of day or weather flows in, for next to nothing. Two kinds: cumulus with flat bases, and high streaks and ripples. */
import { SKY_GLSL, SKY_MAP_SCALE } from './env.js';
import { mulberry32, clamp } from './noise.js';

const THREE = window.THREE;
const N3 = 48;                    // texels along each side of the noise block
const HURRY = 8;                  // times as much a frame while the light or the weather is changing
const HURRY_S = 2.6;              // s

/** A tiling block of noise: R = billows (rounded cells inside rounded cells), G = soft lumps. */
function noiseBlock() {
  const rnd = mulberry32(5), data = new Uint8Array(N3 * N3 * N3 * 2);
  const cells = (f) => { const p = new Float32Array(f * f * f * 3); for (let i = 0; i < p.length; i++) p[i] = rnd(); return p; };
  const lattice = (f) => { const p = new Float32Array(f * f * f); for (let i = 0; i < p.length; i++) p[i] = rnd(); return p; };
  const worley = (pts, f, x, y, z) => {
    const cx = Math.floor(x * f), cy = Math.floor(y * f), cz = Math.floor(z * f);
    let best = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const o = (((cz + k + f) % f) * f + ((cy + j + f) % f)) * f + ((cx + i + f) % f);
      const dx = cx + i + pts[o * 3] - x * f, dy = cy + j + pts[o * 3 + 1] - y * f, dz = cz + k + pts[o * 3 + 2] - z * f, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  const value = (g, f, x, y, z) => {
    const px = x * f, py = y * f, pz = z * f, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    const s = (t) => t * t * (3 - 2 * t), u = s(px - ix), w = s(py - iy), q = s(pz - iz), at = (i, j, k) => g[(((iz + k) % f) * f + ((iy + j) % f)) * f + ((ix + i) % f)];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(at(0, 0, 0), at(1, 0, 0), u), l(at(0, 1, 0), at(1, 1, 0), u), w), l(l(at(0, 0, 1), at(1, 0, 1), u), l(at(0, 1, 1), at(1, 1, 1), u), w), q);
  };
  const w1 = cells(4), w2 = cells(9), w3 = cells(18), v1 = lattice(4), v2 = lattice(8), v3 = lattice(16);
  let o = 0;
  for (let k = 0; k < N3; k++) for (let j = 0; j < N3; j++) for (let i = 0; i < N3; i++) {
    const x = i / N3, y = j / N3, z = k / N3;
    data[o++] = clamp(255 * (worley(w1, 4, x, y, z) * 0.6 + worley(w2, 9, x, y, z) * 0.28 + worley(w3, 18, x, y, z) * 0.12), 0, 255);
    data[o++] = 255 * (value(v1, 4, x, y, z) * 0.55 + value(v2, 8, x, y, z) * 0.29 + value(v3, 16, x, y, z) * 0.16);
  }
  const tex = new THREE.Data3DTexture(data, N3, N3, N3);
  tex.format = THREE.RGFormat; tex.type = THREE.UnsignedByteType; tex.unpackAlignment = 1;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */`
precision highp sampler3D;
varying vec2 vUv; uniform sampler3D uBlock; uniform vec4 uKind;      // cumulus cover, their height, high clouds, how far the high ones are combed into ripples
${SKY_GLSL}
const float R = 520.0;               // the earth, in cloud heights: towards the horizon the layer comes down and the clouds crowd together
float shell(float dy, float h) { float b = R * dy; return -b + sqrt(b * b + 2.0 * R * h + h * h); }
vec2 drift() { return vec2(uTime * 0.006 * (0.4 + uWind), uTime * 0.0025); }
// (textureLod: inside the march there is no neighbour to work out a mip level from)
float density(vec3 p, bool fine) {
  float h = (length(p + vec3(0.0, R, 0.0)) - R - 1.0) / uKind.y;
  if (h < 0.0 || h > 1.0) return 0.0;
  vec2 q = p.xz + drift();
  // where clouds stand, and how high each of them grows
  float field = textureLod(uCloudTex, q * 0.017 + 0.27, 0.0).r * 0.5 + textureLod(uCloudTex, q * 0.052 + 0.4, 0.0).r * 0.34 + textureLod(uCloudTex, q * 0.17 + 0.7, 0.0).r * 0.16;
  float c = smoothstep(1.0 - uKind.x, 1.0 - uKind.x + 0.26, field);
  if (c <= 0.0) return 0.0;
  float top = mix(0.22, 1.0, c * sqrt(c)), shape = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(top * 0.45, top, h));
  vec3 s = vec3(q.x, p.y, q.y);
  float b = textureLod(uBlock, s * 0.15, 0.0).r * 0.64 + textureLod(uBlock, s * 0.4 + 0.3, 0.0).r * 0.36;
  float d = b - (1.0 - c * shape * 0.92);
  if (fine && d > -0.12) { float e = textureLod(uBlock, s * 0.83 + 0.7, 0.0).r * 0.7 + textureLod(uBlock, s * 2.1, 0.0).r * 0.3; d -= (1.0 - e) * 0.34 * (1.0 - c * 0.55); }
  return clamp(d * 4.2, 0.0, 1.0);
}
void main() {
  vec2 q = (vUv - 0.5) / ${SKY_MAP_SCALE.toFixed(3)};
  float r2 = dot(q, q);
  if (r2 > 1.06) { gl_FragColor = vec4(0.0); return; }
  vec3 dir = vec3(2.0 * q.x, max(1.0 - r2, 0.012), 2.0 * q.y) / (1.0 + r2); dir = normalize(dir);
  vec3 L = normalize(uSunDir);
  float low = 1.0 - smoothstep(0.08, 0.45, L.y), sd = dot(dir, L), night = uNight;
  vec3 base = skyBase(dir), zen = uZenith * 0.8 + uHorizon * 0.25;
  vec3 sunC = uSunColor * mix(1.0, 0.8, low);
  vec3 col = vec3(0.0); float T = 1.0;
  float hazeAt = 1.0 - exp(-uFogDensity * 90.0);

  // ---- the high clouds: combed streaks, and rows of small ripples
  float th = shell(dir.y, 3.4); vec2 hp = dir.xz * th + drift() * 1.6;
  vec2 cq = mat2(0.86, 0.5, -0.5, 0.86) * hp;
  vec2 bend = (vec2(textureLod(uCloudTex, cq * 0.013, 0.0).r, textureLod(uCloudTex, cq * 0.013 + 0.37, 0.0).r) - 0.5);
  float comb = textureLod(uCloudTex, vec2(cq.x * 0.012, cq.y * 0.07) + bend * 0.22, 0.0).r * 0.6 + textureLod(uCloudTex, vec2(cq.x * 0.04, cq.y * 0.27) + bend * 0.6, 0.0).g * 0.4;
  float rows = sin((cq.x + bend.x * 9.0) * 1.5) * 0.5 + 0.5, dots = textureLod(uCloudTex, cq * 0.11 + bend * 0.4, 0.0).g;
  float patchy = smoothstep(0.36, 0.72, textureLod(uCloudTex, cq * 0.017 + 0.2, 0.0).r);
  float wisps = smoothstep(0.42, 0.95, comb) * 0.75, rip = smoothstep(0.42, 0.78, dots * 0.62 + rows * 0.34) * patchy;
  float high = mix(wisps * smoothstep(0.25, 0.7, patchy + 0.35), max(rip, wisps * 0.55), uKind.w) * uKind.z;
  high *= smoothstep(0.0, 0.1, dir.y);
  // thin: the sun shines through them; at a low sun they burn from below
  vec3 glowC = mix(vec3(0.9, 0.95, 1.0) * (sunC * 0.3 + zen * 0.55), sunC * (0.34 + 0.75 * pow(max(sd, 0.0), 5.0)) + uGlow * 0.32, low);
  glowC += sunC * pow(max(sd, 0.0), 12.0) * 0.3;
  glowC = mix(glowC, mix(uAnti, uGlow, smoothstep(-0.5, 0.8, sd)), 0.25 * low);
  glowC = mix(glowC, uZenith * 2.2 + 0.03, night * 0.85);
  vec3 highCol = mix(glowC, base, 0.5 * smoothstep(0.3, 0.0, dir.y));

  // ---- the cumulus
  float t0 = shell(dir.y, 1.0), t1 = shell(dir.y, 1.0 + uKind.y);
  float sunGap = 1.0 - low * smoothstep(0.96, 0.985, sd) * smoothstep(0.62, 0.45, uKind.x);     // on a clear day no crumbs of cloud in front of a low sun
  const int STEPS = STEP_COUNT;
  float dt = min(t1 - t0, 7.0) / float(STEPS), j = 0.35 + 0.3 * hash12(gl_FragCoord.xy), tHit = 0.0, wHit = 0.0;
  // light scatters forwards (a silver edge against the sun) and a little back
  float g1 = 0.62, g2 = -0.25;
  float phase = mix((1.0 - g2 * g2) / pow(1.0 + g2 * g2 - 2.0 * g2 * sd, 1.5), (1.0 - g1 * g1) / pow(1.0 + g1 * g1 - 2.0 * g1 * sd, 1.5), 0.42);
  phase /= 1.0 + 0.35 * low * phase;                           // (small clouds beside a low sun would shine like more suns)
  vec3 up = mix(zen * 1.15 + uHorizon * 0.25, uAnti * 0.9 + uGlow * 0.25, low) * uAmbient, under = mix(zen * 0.35 + uHorizon * 0.32 + vec3(0.0, 0.03, 0.05), uAnti * 0.5 + uGlow * 0.12, low) * uAmbient;
  vec3 Ls = normalize(vec3(L.x, max(L.y, 0.16), L.z));
  if (uKind.x > 0.01) for (int i = 0; i < STEPS; i++) {
    float t = t0 + (float(i) + j) * dt; vec3 p = dir * t;
    float d = density(p, true) * sunGap;
    if (d <= 0.0) continue;
    float od = 0.0, st = 0.06;
    for (int k = 0; k < 5; k++) { od += density(p + Ls * st * 1.4, k < 2) * st; st *= 1.75; }
    float h = clamp((length(p + vec3(0.0, R, 0.0)) - R - 1.0) / uKind.y, 0.0, 1.0);
    float beer = max(exp(-od * 6.0), exp(-od * 1.4) * 0.26), powder = 1.0 - exp(-d * 5.0 - od * 7.0) * 0.55;
    vec3 lit = sunC * beer * powder * phase * 0.46 * (1.0 - night * 0.55) + mix(under, up, smoothstep(0.0, 0.7, h)) * (0.62 + 0.38 * exp(-d * 1.5));
    lit = mix(lit, vec3(dot(lit, vec3(0.3, 0.55, 0.15))) * vec3(0.94, 0.98, 1.03), smoothstep(0.75, 1.0, uCloudCover) * 0.5);
    float a = 1.0 - exp(-d * dt * 13.0);
    // far clouds sink into the haze
    float haze = clamp(hazeAt + 1.0 - exp(-t * 0.028), 0.0, 0.96);
    col += T * a * mix(lit, base, haze); tHit += T * a * t; wHit += T * a;
    T *= 1.0 - a;
    if (T < 0.02) { T = 0.0; break; }
  }
  // the high ones shine through from behind
  col += T * high * highCol; T *= 1.0 - high;
  float edge = smoothstep(1.06, 1.0, r2);
  gl_FragColor = vec4(sqrt(clamp(col * edge * 0.25, 0.0, 1.0)), (1.0 - T) * edge);
}`;

/** size = texels across the map, steps = samples along a ray, strips = frames it takes to paint the map again. Call paintAll() (in slices: one long draw stalls a slow tablet) before the first frame. */
export function createClouds({ renderer, env, size, steps, strips }) {
  const makeMap = () => new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  // shown = the map in the picture, spare = where a changing sky is painted: strip by strip in the picture it had a hard edge between old and new weather
  let shown = makeMap(), spare = makeMap(), isChanging = false;
  const uniforms = { ...env.uniforms, uSkyMap: { value: null }, uBlock: { value: noiseBlock() } };       // (it paints the map: it must not read it)
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: { STEP_COUNT: steps } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let strip = 0, hurry = 0;
  /** paint rows y0..y1; mips = also the smaller copies (the water's reflections of far clouds read those) */
  function paint(rt, y0, y1, mips) {
    rt.scissorTest = true; rt.scissor.set(0, y0, size, y1 - y0);
    rt.texture.generateMipmaps = mips;
    const before = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(before);
    renderer.autoClear = auto;
  }
  env.onChange(() => { hurry = HURRY_S; });
  env.uniforms.uSkyMap.value = shown.texture;
  return {
    async paintAll(pause) { for (let k = 0; k < 12; k++) { paint(shown, Math.floor(k * size / 12), Math.floor((k + 1) * size / 12), k === 11); await pause(); } },
    /** once a frame, before the picture is drawn */
    update(dt) {
      if (hurry > 0 && !isChanging) { isChanging = true; strip = 0; }
      const n = isChanging ? HURRY : 1;
      hurry = Math.max(0, hurry - dt);
      const y0 = Math.floor(strip * size / strips), end = Math.min(strips, strip + n);
      paint(isChanging ? spare : shown, y0, Math.floor(end * size / strips), end === strips);
      strip = end % strips;
      if (strip || !isChanging) return;
      [shown, spare] = [spare, shown];
      env.uniforms.uSkyMap.value = shown.texture;
      isChanging = hurry > 0;
    },
  };
}
