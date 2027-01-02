/* The material of the schools on Campus Geesseknäppchen: painted in the shader from what a face is made of (landmark-soup.js, MAT).
 * Glass shows the sky and a dim room with blinds, render and concrete have weather on them, and every corner knows how much
 * open sky it sees (scripts/luxroam/surfaces.mjs), so there is soft shade under ledges and at the foot of walls. */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const { THREE } = globalThis;
export const GLASS = 3, WINDOW = 11; // MAT.GLASS and MAT.WINDOW of landmark-soup.js
const VERTEX = `
  attribute vec3 color; attribute vec4 surface;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying vec3 vRel; varying vec2 vOpen; flat varying vec2 vKind;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal); vC = color; vWorld = wp.xyz; vRel = wp.xyz - cameraPosition;
    vKind = surface.xy; vOpen = surface.zw;
    vec4 mv = viewMatrix * wp; gl_Position = projectionMatrix * mv;      // in two steps: the coordinates are large
  }
`;
const FRAGMENT = `
  precision highp float;
  uniform sampler2D uNoise; uniform vec3 uSkyTop, uSkyHorizon;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying vec3 vRel; varying vec2 vOpen; flat varying vec2 vKind;
  ${PAINT_LIGHT_GLSL}
  float dist;
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(mod(p, 311.0), vec2(12.99, 78.23))) * 43758.5); }
  // A thin dark line every so often, gone where it is finer than a pixel.
  float joint(float a, float every, float wide){
    float w = fwidth(a), d = (0.5 - abs(fract(a / every) - 0.5)) * every;
    return (1.0 - smoothstep(wide, wide + w, d)) * min(1.0, wide * 2.0 / max(w, 1e-4));
  }
  vec3 skyAt(vec3 R, float low){
    vec3 sky = mix(uSkyHorizon, uSkyTop, pow(max(R.y, 0.0), 0.32));      // glass takes the glare of the horizon away
    vec2 q = R.xz / (abs(R.y) + 0.35);
    float cloud = texture2D(uNoise, q * 0.11 + 0.3).r * 0.65 + texture2D(uNoise, q * 0.34).g * 0.35;
    sky = mix(sky, mix(sky, vec3(1.0, 0.99, 0.97) * max(max(sky.r, sky.g), sky.b) * 1.06, 0.75), smoothstep(0.46, 0.66, cloud) * (1.0 - uNight));
    vec3 town = mix(vec3(0.36, 0.43, 0.27), vec3(0.62, 0.59, 0.53), smoothstep(0.02, -0.10, R.y) * (0.5 + 0.5 * low)) * uDay;      // trees, houses and the yard
    return mix(sky, town, smoothstep(0.10, -0.02, R.y + 0.10 * (texture2D(uNoise, q * 0.9).b - 0.5)));
  }
  vec3 pane(vec3 N, vec3 look, float seed, float down, float up, out float glow){
    // The room behind: where the look meets its floor, its ceiling or its back wall.
    float into = max(0.05, -dot(look, N)), back = 6.5 / into;
    float fall = look.y < 0.0 ? down / max(1e-3, -look.y) : up / max(1e-3, look.y);
    float t = min(back, fall), deep = t * into;
    vec3 tangent = vec3(N.z, 0.0, -N.x), hit = vWorld + look * t;
    vec3 room = fall < back ? (look.y < 0.0 ? vec3(0.34, 0.31, 0.27) : vec3(0.66, 0.66, 0.64)) : vec3(0.58, 0.55, 0.49);
    float across = dot(hit, tangent);
    if (fall < back && look.y > 0.0) room = mix(room, vec3(1.0), 0.8 * step(abs(fract(deep / 2.2) - 0.5), 0.05) * step(0.18, abs(fract(across / 1.8) - 0.5)));
    if (fall >= back) room *= 0.82 + 0.3 * step(0.55, h2(vec2(floor(across / 1.3), seed)));
    float tables = look.y < 0.0 ? step(0.5, fract(deep / 1.6)) * step(0.3, fract(across / 1.3)) : 0.0;
    room = mix(room, vec3(0.62, 0.54, 0.42), 0.5 * tables);
    room *= mix(1.0, 0.34, smoothstep(0.0, 5.5, deep));
    float cloth = seed < 127.0 ? 0.20 + 0.75 * fract(seed * 0.377) : 0.0;
    float tall = down + up - 1.15, top = up - 0.25;
    float drawn = step(top, tall * cloth) * step(seed, 127.0);
    vec3 slats = vec3(0.60, 0.62, 0.64) * (0.72 + 0.28 * mix(0.5 + 0.5 * sin(vWorld.y * 78.0), 0.5, smoothstep(8.0, 30.0, dist)));
    vec3 inside = mix(room * 0.42, slats * 0.72, drawn);
    bool door = seed > 199.0 && seed < 205.0;
    float lit = door ? 1.0 : step(0.66, h1(seed * 1.7 + 0.3));
    glow = lit * mix(0.95, 0.35, drawn);
    vec3 day = inside * uDay, night = mix(room, slats * 0.5, drawn) * vec3(1.25, 1.02, 0.70) * (lit * 1.15 + 0.03);
    return mix(day, night, uNight);
  }
  // How much of a bar of this half width lies under the pixel.
  float bar(float d, float half_){ float w = fwidth(d); return (1.0 - smoothstep(half_ - w * 0.5, half_ + w * 0.5 + 1e-4, abs(d))) * min(1.0, 2.4 * half_ / max(w, 1e-4)); }
  const vec2 WINDOW = vec2(1.37, 1.98);                     // m, the windows of campus-lmrl.js
  // A window of the Lycée Michel Rodange: a red box with a roller blind over a casement and a low light. rgb and how much is glass.
  vec4 casement(vec3 frame, out float below){
    vec2 q = vOpen / 255.0 * WINDOW;
    float seed = vKind.y, r = h1(seed * 3.1 + 0.7), t = q.y - 0.46, red = smoothstep(-0.01, 0.01, q.y - (WINDOW.y - 0.15));
    below = q.y;
    float low = r < 0.20 ? 0.02 : r < 0.36 ? 0.50 : r < 0.46 ? 1.15 : WINDOW.y - 0.15 - 0.17 * step(0.25, fract(r * 9.0));
    float cloth = smoothstep(low - 0.01, low + 0.01, q.y);
    float frames = max(max(bar(q.x - 0.03, 0.045), bar(q.x - WINDOW.x + 0.03, 0.045)), max(bar(q.y - 0.03, 0.045), bar(t, 0.045)));
    frames = max(frames, step(0.0, t) * max(bar(q.x - 0.40, 0.05), step(0.40, q.x) * bar(t - 0.08, 0.035)));
    vec3 slats = vec3(0.86, 0.86, 0.83) * (0.95 + 0.05 * mix(sin(q.y * 125.0), 0.0, smoothstep(4.0, 16.0, dist)));
    vec3 c = mix(mix(vec3(0.5), frame, step(0.01, frames)), slats, cloth);
    c = mix(c, vec3(0.62, 0.10, 0.085), red);
    return vec4(c, (1.0 - frames) * (1.0 - cloth) * (1.0 - red));
  }
  void main(){
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    dist = length(vRel);                                    // not in the vertex shader: some faces are 90 m long
    vec3 look = vRel / max(0.001, dist), P = vWorld;
    float kind = floor(vKind.x + 0.5), open = kind == 3.0 ? 1.0 : kind == 11.0 ? 0.55 : vOpen.x / 255.0;
    bool level = abs(N.y) > 0.6;
    vec2 uv = level ? P.xz : vec2(dot(P.xz, normalize(vec2(N.z, -N.x) + 1e-5)), P.y);
    float broad = texture2D(uNoise, uv * 0.031).r, fine = texture2D(uNoise, uv * 0.37).g, close = 1.0 - smoothstep(12.0, 45.0, dist);
    vec3 c = vC;
    if (kind == 1.0) {                                       // render, with water marks below the edges
      float run = texture2D(uNoise, vec2(uv.x * 0.45, uv.y * 0.035)).g;
      c *= 0.955 + 0.08 * broad + 0.05 * close * (fine - 0.5);
      if (!level) c *= 1.0 - 0.07 * smoothstep(0.50, 0.72, run) * (0.4 + 0.6 * (1.0 - open));
      c *= mix(vec3(0.90, 0.885, 0.86), vec3(1.0), smoothstep(0.25, 0.8, open));
    } else if (kind == 2.0 || kind == 9.0) {                 // concrete in big boards, stone in slabs
      c *= 0.86 + 0.20 * broad + 0.14 * close * (fine - 0.5) + 0.03;
      if (!level) {
        float run = texture2D(uNoise, vec2(uv.x * 0.33, uv.y * 0.04)).g;
        c *= 1.0 - 0.13 * smoothstep(0.48, 0.72, run) * step(kind, 2.5);
        c *= 1.0 - 0.45 * (kind == 9.0 ? joint(uv.y - 273.7, 1.06, 0.012) : max(joint(uv.x, 3.875, 0.010), 0.6 * joint(uv.y, 1.25, 0.008)));
      }
    } else if (kind == 12.0) {                               // panels of sand-coloured concrete, washed out below and dark where the rain stands
      float run = texture2D(uNoise, vec2(uv.x * 0.16, uv.y * 0.045)).r, grit = texture2D(uNoise, uv * 2.9).b;
      c *= 0.90 + 0.17 * broad + 0.10 * close * (fine - 0.5) + 0.12 * (1.0 - smoothstep(3.0, 14.0, dist)) * (grit - 0.5);
      if (!level) {
        c *= mix(vec3(1.0), vec3(0.80, 0.77, 0.74), smoothstep(0.50, 0.70, run) * 0.40);
        if (vKind.y < 251.0) c *= 1.0 - 0.34 * joint((abs(N.x) > 0.5 ? P.z : P.x) - vKind.y / 250.0 * 1.85, 1.85, 0.011);
        c *= 1.0 - 0.22 * joint(P.y - 274.55, 3.5, 0.010);
      } else c *= vec3(0.78, 0.76, 0.74);                     // the sills never dry
      c *= mix(vec3(0.86, 0.83, 0.79), vec3(1.0), smoothstep(0.2, 0.75, open));
    } else if (kind == 4.0) {                                // small stones in rows
      vec2 q = uv / vec2(0.22, 0.11); q.x += 0.5 * mod(floor(q.y), 2.0);
      float seen = 1.0 - smoothstep(7.0, 26.0, dist);
      c *= 1.0 + seen * 0.22 * (h2(floor(q)) - 0.5);
      vec2 f = abs(fract(q) - 0.5);
      c *= 1.0 - 0.26 * seen * max(smoothstep(0.44, 0.49, f.x), smoothstep(0.41, 0.48, f.y));
      c *= 0.88 + 0.22 * broad;
    } else if (kind == 5.0) {                                // leaves
      float leaf = texture2D(uNoise, uv * 1.7).b * 0.6 + texture2D(uNoise, uv * 5.3).g * 0.4;
      c *= 0.40 + 1.15 * mix(leaf, 0.5, smoothstep(20.0, 60.0, dist));
      if (uYear.z > 0.5) c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) * vec3(1.12, 0.98, 0.78), 0.45);
    } else if (kind == 7.0) {
      c *= 0.86 + 0.16 * broad + 0.10 * fine; c *= 1.0 - 0.10 * joint(uv.x, 5.0, 0.03);
    } else if (kind == 8.0) {                                // perforated sheet
      vec2 f = fract(uv / 0.028) - 0.5;
      c *= mix(0.9, 1.0 - 0.45 * step(length(f), 0.3), 1.0 - smoothstep(1.5, 5.0, dist));
    }
    float sunMul = mix(1.0, 0.8, uCloud * 0.6), glow = 0.0;
    vec3 col;
    vec3 R = reflect(look, N);
    float grazing = pow(1.0 - abs(dot(look, N)), 3.0);
    if (kind == 3.0) {
      vec3 R2 = R; R2.xz += 0.02 * (h1(vKind.y) - 0.5);      // no two panes hang quite alike
      vec3 room = pane(N, look, vKind.y, vOpen.x / 20.0, vOpen.y / 20.0, glow);
      float clear = dot(vC, vec3(0.33));                     // dark panes let more of the room through
      float mirror = clamp(mix(0.36, 0.72, smoothstep(0.40, 0.70, clear)) + 0.6 * grazing, 0.0, 0.92) * (1.0 - 0.75 * glow * uNight);
      col = mix(room * mix(vec3(1.0), vC * 1.35, 0.5), skyAt(R2, broad) * mix(vec3(1.0), vC * 1.35, 0.35), mirror);
      col = grade(col) + uSunColor * pow(max(0.0, dot(R, uSunDir)), 400.0) * 0.5 * sunShadow(P, N);
      col += vC * lampLight(P, N) * 0.25;
    } else {
      float shade = (2.5 - 1.3 * uNight - 0.8 * uRain) * mix(0.28, 1.0, open);
      float coat = snowCover(N, P) * smoothstep(0.35, 0.75, open);
      c = mix(c * (1.0 - (level ? 0.34 : 0.14) * uWet * open), SNOW, coat);
      // Under a ledge comes light from the walls and the paving around, not only the brown of the ground.
      col = paintLightW(c * mix(vec3(1.0), vec3(0.93, 0.98, 1.06), step(N.y, 0.6)), normalize(vec3(N.x, max(N.y, 0.0), N.z) + vec3(1e-4)), sunMul * step(-0.6, N.y), shade * mix(1.0, 0.8, step(N.y, -0.6)), P);
      if (kind == 10.0) {                                    // stainless steel, rolled
        float streak = texture2D(uNoise, vec2(uv.x * 2.1, uv.y * 0.02)).g - 0.5;
        col = mix(col, mix(skyAt(normalize(R + vec3(0.0, 0.25 * streak, 0.0)), 0.8), vec3(0.74, 0.75, 0.76) * uDay, 0.55) * vC * (0.95 + 0.4 * streak), 0.66 * (1.0 - coat));
      }
      if (kind == 6.0) col = mix(col, skyAt(R, broad) * vC, (0.14 + 0.45 * grazing) * (1.0 - coat) * open);
      if (kind == 11.0) {
        float below, glow2; vec4 w = casement(vC, below);
        vec3 solid = paintLightW(w.rgb, N, sunMul, shade * mix(1.0, 0.72, smoothstep(WINDOW.y - 0.9, WINDOW.y, below)), P);
        vec3 room = pane(N, look, 128.0 + mod(vKind.y, 70.0), below + 0.85, WINDOW.y - below + 0.4, glow2);
        vec3 glass = grade(mix(room, skyAt(R, broad), clamp(0.30 + 0.6 * grazing, 0.0, 0.9) * (1.0 - 0.75 * glow2 * uNight)));
        glass += uSunColor * pow(max(0.0, dot(R, uSunDir)), 400.0) * 0.5 * sunShadow(P, N);
        col = mix(solid + w.rgb * vec3(1.0, 0.76, 0.42) * 0.22 * uNight * glow2, glass, w.a);
      }
      if (level && N.y > 0.0) col = mix(col, skyAt(R, broad), uWet * open * (0.06 + 0.5 * grazing) * smoothstep(0.35, 0.65, broad));
    }
    gl_FragColor = vec4(applyFogW(pow(col, vec3(0.97)), dist, P.y), 1.0);
  }
`;
export function createCampusMaterial(env, noise) {
  const material = new THREE.ShaderMaterial({ uniforms: { ...env.uniforms, uNoise: { value: noise } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide });
  material.userData.casts = true;
  return material;
}
