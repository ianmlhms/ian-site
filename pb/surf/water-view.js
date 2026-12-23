/* The water: one dynamic grid around the camera (x columns, denser near the camera; rows = the profile of every nearby wave plus sparse
 * rows of open sea between them), rebuilt on the CPU every frame from ocean.js so it is exactly the surface physics rides on; a flat far
 * ring to the horizon; the seabed mesh (seen when under water and as the beach). One custom shader paints the water: depth colour with the
 * reef seen through it, Fresnel sky reflection with clouds, the sun's glint, light shining through the thin lip, foam that streaks down
 * the face and fills the broken wave, the surfer's shadow. */
import { WAVE, SWELL } from './config.js';
import { NP, NSEG, HERO_COUNTS, HERO_SUM, prepKnots, evalCR, seabedY } from './ocean.js';
import { SKY_GLSL, SKY_MAP_SCALE } from './env.js';
import { SEA_RECT, SEABED_MIN, SEABED_SPAN } from './textures.js';
import { sstep } from './noise.js';

const THREE = window.THREE;
const BORE_SPEED = (WAVE.speed * 0.85).toFixed(2);      // m/s: the foam pattern of the whitewater rolls along a little slower than the wave
const HALF_W = 330;                 // m: the grid reaches this far left / right of the camera

const SWELL_GLSL = `float swellH(vec2 p, float t) { return ${SWELL.map((s) => `${s[0].toFixed(4)} * sin(${s[1].toFixed(4)} * p.x + ${s[2].toFixed(4)} * p.y - ${s[3].toFixed(4)} * t + ${s[4].toFixed(4)})`).join(' + ')}; }
vec2 swellG(vec2 p, float t) { vec2 g = vec2(0.0); ${SWELL.map((s) => `{ float c = ${s[0].toFixed(4)} * cos(${s[1].toFixed(4)} * p.x + ${s[2].toFixed(4)} * p.y - ${s[3].toFixed(4)} * t + ${s[4].toFixed(4)}); g += vec2(${s[1].toFixed(4)}, ${s[2].toFixed(4)}) * c; }`).join(' ')} return g; }`;

const WATER_VS = /* glsl */`
attribute vec4 aWave;
uniform float uTime; uniform float uSwellAmp; uniform vec2 uCam; uniform sampler2D uNoiseTex;
varying vec3 vWorld; varying vec3 vNormal; varying vec4 vWave;
${SWELL_GLSL}
void main() {
  vec3 p = position;
  #ifdef FAR
    vWave = vec4(0.0, -1.0, 0.0, 0.0);
    vec3 n = vec3(0.0, 1.0, 0.0);
  #else
    vWave = aWave;
    vec3 n = normal;
    // the whitewater is a tumbling pile, not a smooth ramp: its front and top are pushed out into lumps
    // (not right at the camera: there the lumps are only a few triangles each)
    float pile = aWave.z * smoothstep(1.45, 1.8, aWave.x) * smoothstep(3.0, 5.0, aWave.y * ${NSEG.toFixed(1)}) * (1.0 - smoothstep(13.0, 15.0, aWave.y * ${NSEG.toFixed(1)}));
    if (pile > 0.01) p += n * pile * 1.1 * smoothstep(2.0, 16.0, distance(p.xz, uCam)) * (texture2D(uNoiseTex, vec2(p.x, p.z + uTime * ${BORE_SPEED} + p.y) * 0.07).g - 0.42);
    // the lip's edge is torn: fingers of water hang and fly ahead of it
    float tip = smoothstep(0.86, 1.0, aWave.x) * (1.0 - smoothstep(1.35, 1.6, aWave.x)) * exp(-pow((aWave.y * ${NSEG.toFixed(1)} - 8.0) / 0.85, 2.0));
    if (tip > 0.02) { float q = textureLod(uNoiseTex, vec2(p.x * 0.05, uTime * 0.03), 3.0).g + 0.7 * textureLod(uNoiseTex, vec2(p.x * 0.13, uTime * 0.05 + 0.5), 3.5).g - 0.85; p += vec3(0.0, -0.75, -0.5) * q * tip * 0.95; }
    p.y = max(p.y, min(position.y, 0.08));      // both only down to the water, not through it: from below they were splinters and wedges
    float fade = 1.0 - smoothstep(250.0, 325.0, max(abs(p.x - uCam.x), abs(p.z - uCam.y)));
    float a = uSwellAmp * fade;
    p.y += swellH(p.xz, uTime) * a;
    vec2 g = swellG(p.xz, uTime) * a;
    n = normalize(n + vec3(-g.x, 0.0, -g.y) * max(n.y, 0.0));
  #endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz; vNormal = n;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FS = /* glsl */`
uniform sampler2D uSeabed; uniform vec4 uSeaRect; uniform sampler2D uNormTex; uniform sampler2D uNoiseTex;
uniform vec4 uShadow; uniform vec4 uBoard; uniform vec3 uBoardDir; uniform float uRipple; uniform vec4 uHole; uniform sampler2D uTrail; uniform vec4 uTrailRect;
varying vec3 vWorld; varying vec3 vNormal; varying vec4 vWave;
${SKY_GLSL}
vec4 seabedAt(vec2 xz) { return texture2D(uSeabed, (xz - uSeaRect.xy) / uSeaRect.zw); }
float seabedH(vec4 t) { return t.a * ${SEABED_SPAN.toFixed(1)} + (${SEABED_MIN.toFixed(1)}); }
float caustic(vec2 p) {
  float a = texture2D(uNoiseTex, p * 0.045 + vec2(uTime * 0.021, uTime * 0.012)).b;
  float b = texture2D(uNoiseTex, p * 0.057 - vec2(uTime * 0.015, -uTime * 0.019)).b;
  return pow(min(a, b), 5.0) * 2.2;
}
void main() {
  #ifdef FAR
    if (vWorld.x > uHole.x && vWorld.x < uHole.z && vWorld.z > uHole.y && vWorld.z < uHole.w) discard;
  #endif
  vec3 V = cameraPosition - vWorld; float dist = length(V); V /= dist;
  vec3 N = normalize(vNormal);
  float b = vWave.x, s = vWave.y, foamBase = vWave.z, thin = vWave.w;
  float onWave = step(0.0, s);
  // 0 at the wave's outer rows, 1 on the wave: what only a wave has must fade in there, or a straight line crosses the sea
  float waveK = onWave * smoothstep(0.0, 1.5, s * ${NSEG.toFixed(1)}) * (1.0 - smoothstep(${(NSEG - 1).toFixed(1)}, ${NSEG.toFixed(1)}, s * ${NSEG.toFixed(1)}));
  vec3 L = normalize(uSunDir);
  float lod = smoothstep(60.0, 260.0, dist);
  // the water's own skin: laid out by x and by the way up the face (z + y), so it runs on without a seam from the sea onto the wave, and as the
  // wave rolls on it is drawn up the face like the real thing
  vec2 w = vec2(vWorld.x, vWorld.z + vWorld.y);
  float si = s * ${NSEG.toFixed(1)};
  float tubeK = onWave * smoothstep(0.9, 1.08, b) * (1.0 - smoothstep(1.62, 1.8, b));
  float over = tubeK * smoothstep(8.0, 9.4, si) * (1.0 - smoothstep(12.0, 13.0, si));                       // hangs over: the curtain and the roof
  float drawn = waveK * max(smoothstep(0.1, 0.6, 1.0 - abs(N.y)), 0.75 * smoothstep(0.7, 0.95, b) * smoothstep(4.5, 6.0, si)) * smoothstep(5.0, 6.5, si) * (1.0 - over) * (1.0 - smoothstep(1.45, 1.7, b));       // how steep the face is: the water is pulled into long bands there
  vec2 dn = vec2(0.0); float bands = 0.5;
  #ifndef FAR
  {
    vec3 d1 = texture2D(uNormTex, w * 0.045 + vec2(uTime * 0.018, uTime * 0.011)).xyz * 2.0 - 1.0;
    vec3 d2 = texture2D(uNormTex, w * 0.13 - vec2(uTime * 0.027, -uTime * 0.017)).xyz * 2.0 - 1.0;
    dn = d1.xy + d2.xy * 0.65;
    #ifndef LOW
    // fine wind chop close by: it breaks the sun's reflection up into small glints
    if (dist < 70.0) dn += (texture2D(uNormTex, w * 0.41 + vec2(uTime * 0.05, -uTime * 0.03)).xy * 2.0 - 1.0) * 0.7 * (1.0 - smoothstep(12.0, 70.0, dist));
    #endif
    dn *= (0.13 + 0.22 * uWind) * uRipple * (1.0 - lod * 0.75);
    if (drawn > 0.01) {
      // long bands up the face, leaning with the peel, and finer threads between them
      vec2 up = vec2(vWorld.x + vWorld.y * 0.55, w.y);
      vec4 b1 = texture2D(uNoiseTex, up * vec2(0.085, 0.016));
      vec3 d3 = texture2D(uNormTex, up * vec2(0.16, 0.028)).xyz * 2.0 - 1.0;
      bands = b1.g;
      dn = dn * mix(1.0, 0.8, drawn) + vec2(d3.x, d3.y * 0.4) * 0.42 * drawn * uRipple;
      #ifndef LOW
      vec3 d4 = texture2D(uNormTex, up * vec2(0.55, 0.075) + 0.3).xyz * 2.0 - 1.0;
      dn += vec2(d4.x, d4.y * 0.5) * 0.26 * drawn * (1.0 - smoothstep(15.0, 60.0, dist));
      bands = b1.g * 0.65 + b1.a * 0.35;
      #endif
    }
  }
  #endif
  if (uUnder > 0.5) {
    // seen from under the water: its own haze; through the steep wall of a wave the daylight comes in (it was a black slab with splinters of sky)
    vec3 D = -V;
    vec3 col = waterHaze(vec3(D.x, D.y + 0.4 * (1.0 - N.y), D.z)) * 0.9;
    float fb = foamBase;
    // the light dances in the ripples overhead; foam floats there like clouds
    col += vec3(0.25, 0.75, 0.65) * uSunColor.g * 0.5 * caustic(vWorld.xz * 2.6) * smoothstep(0.0, 0.5, D.y) * (1.0 - uCloudCover * 0.6);
    float nn = texture2D(uNoiseTex, vWorld.xz * 0.05 + uTime * 0.01).g * 0.65 + texture2D(uNoiseTex, vWorld.xz * 0.21).r * 0.4;
    col = mix(col, vec3(0.5, 0.82, 0.84) * (uAmbient * 0.5 + 0.3) * (0.6 + 0.6 * nn), smoothstep(1.0 - fb, 1.4 - fb, nn) * 0.85);
    col = mix(col, waterHaze(-V), 1.0 - exp(-dist * 0.07));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  // tilted in the surface's own plane (on the wall of the wave the ripples stand upright)
  { vec3 across = normalize(cross(vec3(1.0, 0.0, 0.0), N) + vec3(0.0, 0.0, 1e-4)); N = normalize(N + vec3(1.0, 0.0, 0.0) * dn.x + across * dn.y); }
  float NdV = max(dot(N, V), 0.0);
  float F = min(0.02 + 0.98 * pow(1.0 - NdV, 5.0), 0.5);
  vec3 R = reflect(-V, N); R.y = abs(R.y) * 0.95 + 0.015; R = normalize(R);
  #ifdef LOW
  vec3 refl = skyBase(R) * vec3(0.62, 0.84, 1.0);
  #else
  vec3 refl = skyColor(R) * vec3(0.62, 0.84, 1.0);
  #endif
  float sunVis = 1.0 - uCloudCover * 0.82;
  float rl = max(dot(R, L), 0.0);
  // far away the ripples are smaller than a pixel: there the sun's path is a wide soft shimmer instead of single glints
  vec3 specCol = uSunColor * (pow(rl, mix(1400.0, 260.0, lod)) * mix(90.0, 5.0, lod) + pow(rl, mix(160.0, 50.0, lod)) * mix(2.2, 0.7, lod) + pow(rl, 18.0) * 0.06) * sunVis * (1.0 - uNight * 0.7) * (1.0 - 0.8 * smoothstep(0.7, 1.0, uCloudCover));      // (hardly a glint without a sun)
  // light reaching into the water
  float sunUp = clamp(L.y, 0.0, 1.0);
  vec3 sunL = uSunColor * (0.3 + 0.7 * sunUp);
  #ifndef LOW
  // the shadows of the clouds wander over the sea (not close by: he would surf in the dark for a minute)
  if (dist > 50.0) {
    vec3 toCloud = normalize(vec3((vWorld.xz - cameraPosition.xz) / 240.0, 0.0).xzy + L / max(L.y, 0.3));
    float shade = smoothstep(0.45, 0.95, textureLod(uSkyMap, toCloud.xz / (1.0 + toCloud.y) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5, 2.0).a) * smoothstep(50.0, 220.0, dist) * (1.0 - smoothstep(0.6, 0.95, uCloudCover));
    sunL *= 1.0 - 0.6 * shade; specCol *= 1.0 - 0.85 * shade; refl *= 1.0 - 0.18 * shade;
  }
  #endif
  vec3 ambL = (uZenith * 0.75 + uHorizon * 0.45) * uAmbient;
  vec4 sb = seabedAt(vWorld.xz);
  float depth = max(vWorld.y - seabedH(sb), 0.0);
  vec3 rd = refract(-V, N, 0.75);
  float path = min(depth / max(-rd.y, 0.28), 40.0);
  vec2 hitXZ = vWorld.xz + rd.xz * path * 0.8;
  vec4 sb2 = seabedAt(hitXZ);
  #ifdef LOW
  float caus = 0.0;
  #else
  float caus = depth < 10.0 ? caustic(hitXZ) * smoothstep(10.0, 1.0, depth) * sunVis : 0.0;
  #endif
  vec3 floorCol = sb2.rgb * sb2.rgb * vec3(0.5, 0.82, 0.78) * (sunL * sunUp * (0.32 + 1.25 * caus) + ambL * 0.24);
  vec3 absorb = vec3(0.75, 0.2, 0.16);
  vec3 Tm = exp(-absorb * path);
  vec3 scatterC = vec3(0.0, 0.062, 0.16) * (sunL * 0.3 + ambL * 0.4);
  vec3 body = floorCol * Tm + scatterC * (1.0 - Tm);
  // inside the barrel (profile index si: 8 the lip's tip, 8-10.5 the inside of the lip, 10.5-12.2 the roof, 12.2-14 the back wall,
  // 14-16 the floor). The tube is lit mostly through its walls: glassy dark teal where the water is thick, cyan only where it is thin.
  float lipInK = tubeK * smoothstep(8.0, 8.5, si) * (1.0 - smoothstep(9.4, 10.1, si));
  float roofK = tubeK * smoothstep(9.4, 10.1, si) * (1.0 - smoothstep(12.0, 12.7, si));
  float wallK = tubeK * smoothstep(12.0, 12.7, si) * (1.0 - smoothstep(14.2, 15.0, si));
  float floorK = tubeK * smoothstep(13.6, 14.3, si) * (1.0 - smoothstep(15.8, 16.4, si));
  float insideK = lipInK + roofK + wallK + floorK;
  // light through the wave: the thin lip and the upper face glow green-cyan, most when looking towards the sun through it
  float hN = clamp(vWorld.y / 3.6, 0.0, 1.3);
  float back = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  float sss = onWave * (thin * (0.3 + 0.85 * back) + hN * hN * hN * (0.09 + 0.36 * back) * (1.0 - min(1.0, insideK)));
  sss *= 1.0 + drawn * (bands - 0.5) * 2.2;                       // thick and thin water, band by band
  float close = 1.0 - smoothstep(4.0, 14.0, dist);       // right in front of the falling lip: water and foam, not a lime green sheet with soft grey patches
  // a low sun shines flat through the wave: the light is not weaker there, and it turns the thin water golden green
  float lowSun = (1.0 - smoothstep(0.08, 0.5, L.y)) * sunVis * (1.0 - uNight);
  vec3 sssCol = mix(vec3(0.03, 0.8, 0.62), vec3(0.2, 0.7, 0.24), lowSun * clamp(0.2 + thin, 0.0, 1.0) * (1.0 - 0.6 * close)) * (mix(sunL, uSunColor * 0.62, lowSun) * 0.26 + ambL * 0.28);
  body += sssCol * sss * (1.0 - min(1.0, insideK));
  body *= mix(1.0, mix(0.36 + 0.5 * uNight + 0.34 * lowSun, 1.0, smoothstep(0.05, 0.8, hN + (bands - 0.5) * 0.35)), max(drawn, waveK * 0.7));
  vec3 deepTeal = vec3(0.012, 0.15, 0.17) * (sunL * 0.32 + ambL * 0.55);
  // the back wall: deep teal, a little lighter towards the top where the lip leaves it
  body = mix(body, deepTeal * (1.0 + 0.5 * smoothstep(13.6, 12.4, si)) + sssCol * 0.12 * smoothstep(12.9, 12.1, si), wallK * 0.85);
  // the floor of the tube is stirred up and full of air: lighter, greener
  body = mix(body, vec3(0.05, 0.36, 0.4) * (sunL * 0.32 + ambL * 0.55), floorK * 0.55);
  // the inside of the lip: a glassy curtain, dark teal where it is thick, the sky's light coming through it where it thins out
  if (lipInK > 0.002) {
    #ifndef LOW
    vec3 skyThru = skyColor(normalize(vec3(-V.x, max(0.05, -V.y + 0.25), -V.z)));
    #else
    vec3 skyThru = skyBase(normalize(vec3(-V.x, max(0.05, -V.y + 0.25), -V.z)));
    #endif
    vec3 glass = mix(deepTeal * 1.1, skyThru * vec3(0.1, 0.3, 0.32), clamp(thin * 0.5 - 0.12, 0.0, 0.32));
    body = mix(body, glass, lipInK);
  }
  body += onWave * vec3(0.0, 0.04, 0.05) * smoothstep(0.3, 1.0, hN) * uAmbient * (1.0 - min(1.0, insideK));
  // an approaching swell reads as a dark line on the sea: its front face reflects less sky and looks deeper
  float swellK = onWave * (1.0 - smoothstep(0.45, 0.75, b)) * smoothstep(4.4, 5.6, si) * (1.0 - smoothstep(12.5, 15.0, si)) * smoothstep(12.0, 45.0, dist);
  body *= 1.0 - 0.38 * swellK;
  // the surfer's shadow (a soft blob projected along the sun)
  float sh = 1.0 - smoothstep(uShadow.z * 0.35, uShadow.z, length(vec3(vWorld.xz - uShadow.xy, vWorld.y - uBoard.y)));
  body *= 1.0 - uShadow.w * sh * sunVis;
  vec3 col = mix(body, refl, F * (1.0 - 0.6 * min(1.0, insideK)) * (1.0 - 0.45 * swellK)) + specCol * (1.0 - sh * uShadow.w) * (1.0 - 0.7 * min(1.0, insideK));
  // inside the barrel: the water is drawn up the back wall and thrown over, in rings round the tube that screw slowly towards the mouth. The light
  // comes in at the mouth (b = 1) and through the thin curtain, and dies away towards the back
  if (insideK > 0.004) {
    float deep = smoothstep(1.02, 1.5, b);
    float ring = si * 0.42 - uTime * 0.9;
    #ifndef LOW
    float r1 = texture2D(uNoiseTex, vec2(vWorld.x * 0.16 + si * 0.055, ring * 0.05)).g, r2 = texture2D(uNoiseTex, vec2(vWorld.x * 0.47 + si * 0.12, ring * 0.11 + 0.4)).a;
    float lines = smoothstep(0.42, 0.78, r1 * 0.68 + r2 * 0.36);
    #else
    float lines = smoothstep(0.4, 0.75, texture2D(uNoiseTex, vec2(vWorld.x * 0.16 + si * 0.055, ring * 0.05)).g);
    #endif
    float walls = min(1.0, lipInK * 0.8 + roofK + wallK);
    vec3 mouth = (uHorizon * 0.55 + uZenith * 0.45) * uAmbient + sunL * 0.12;
    float light = mix(1.25, 0.34, deep);
    // clear dark water between the lines, the sky's light sliding along them; the roof is thinner than the wall
    vec3 clear = mix(deepTeal * 1.5, sssCol * 0.75 + deepTeal, roofK * 0.45 + lipInK * 0.6 + wallK * 0.35 * smoothstep(14.0, 12.4, si));
    vec3 tube = clear * light + mouth * vec3(0.62, 0.86, 0.9) * lines * light * (0.34 + 0.3 * roofK);
    tube += mouth * pow(1.0 - NdV, 3.0) * 0.32 * light;
    col = mix(col, tube, walls * 0.94);
  }
  // the thin lip glows where the light comes through it (cyan-green), brightest at the very edge
  float rim = thin * thin * thin * tubeK * (1.0 - min(1.0, insideK));
  col += sssCol * rim * (0.35 + 0.9 * back);
  float trans = thin * 0.55 * smoothstep(0.75, 1.0, b) * (1.0 - smoothstep(1.4, 1.6, b)) * (1.0 - lipInK);
  #ifdef LOW
  trans *= 0.5;
  #endif
  if (trans > 0.0) {
    vec3 td = normalize(-V + N * 0.3); td.y = max(td.y, 0.04);
    col = mix(col, skyColor(normalize(td)) * vec3(0.2, 0.66, 0.66) + sssCol * 0.9, trans * 0.36);
  }
  // the lip's leading edge (the mouth of the tube): one crisp bright line
  float edge = onWave * smoothstep(0.85, 1.0, b) * exp(-(si - 8.0) * (si - 8.0) / 0.05) * (1.0 - smoothstep(1.3, 1.45, b));
  col = mix(col, vec3(0.7, 0.95, 0.95) * (sunL * 0.42 + ambL * 0.9), edge * 0.9);
  // the board's track: a milky stripe with foam along both edges and the cut of the fins in the middle
  vec2 trail = vec2(0.0);
  #ifndef FAR
  if (uTrailRect.w > 0.5) {
    vec2 tu = (w - uTrailRect.xy) * uTrailRect.z, ed = smoothstep(0.0, 0.03, tu) * smoothstep(1.0, 0.97, tu);
    trail = textureLod(uTrail, tu, 0.0).rg * ed.x * ed.y * (1.0 - min(1.0, over + lipInK + roofK)) * (1.0 - smoothstep(1.4, 1.7, b));
    col = mix(col, vec3(0.2, 0.62, 0.64) * (sunL * 0.3 + ambL * 0.6), trail.r * 0.42) * (1.0 - 0.45 * trail.g * (1.0 - 0.8 * drawn * smoothstep(0.3, 0.7, hN)));
  }
  #endif
  // foam: the broken wave, the lip line, streaks down the face, lace behind the whitewater, the shore break
  float fb = clamp(foamBase + smoothstep(0.9, 0.12, depth) * 0.6, 0.0, 1.0);
  vec3 bd = vWorld - uBoard.xyz;
  bool atBoard = uBoard.w > 0.0 && dot(bd, bd) < 2.5;
  vec2 boreUv = vec2(vWorld.x, vWorld.z + uTime * ${BORE_SPEED} + vWorld.y * 1.1);      // (z and y both fall down its front: added, or the foam hangs there in long folds like a curtain)
  // the pattern's own gradients: where it changes over, the pixel next door has another uv and the automatic mip level draws a dotted line
  vec2 bx = dFdx(boreUv), by = dFdy(boreUv), sx = dFdx(vec2(vWorld.x + vWorld.y * 0.55, w.y)), sy = dFdy(vec2(vWorld.x + vWorld.y * 0.55, w.y));
  if (fb > 0.001 || floorK > 0.01 || atBoard || trail.r > 0.02) {
    float ragged = texture2D(uNoiseTex, vWorld.xz * 0.05).g;             // where one foam pattern meets the next: never in a straight line
    bool onIt = waveK > 0.1 + 0.8 * ragged;
    bool bore = b > 1.5 + 0.32 * ragged && onIt;                                         // its foam tumbles along with the wave
    bool face = onIt && !bore;
    // on the face it lies still on the water (w), so it slides up the wave as the wave comes through, pulled long on the way
    vec2 fp = bore ? boreUv : face ? vec2(vWorld.x + vWorld.y * 0.55, w.y) : w;
    vec2 fx = face ? sx : bx, fy = face ? sy : by;
    vec2 fk = bore ? vec2(0.06) : face ? vec2(0.075, 0.034) : vec2(0.045);
    float n1 = textureGrad(uNoiseTex, fp * fk + vec2(0.0, bore || face ? 0.0 : uTime * 0.004), fx * fk, fy * fk).g;
    float n2 = texture2D(uNoiseTex, w * 0.17 + vec2(uTime * 0.012, 0.0)).g;
    float nn = n1 * 0.62 + n2 * 0.38;
  #ifndef LOW
    if (close > 0.0 && fb > 0.12) nn += close * ((textureGrad(uNoiseTex, fp * fk * 5.3, fx * fk * 5.3, fy * fk * 5.3).g - 0.5) * 0.45 + (textureGrad(uNoiseTex, fp * fk * 19.0, fx * fk * 19.0, fy * fk * 19.0).g - 0.5) * 0.25);
  #endif
    float foam = fb > 0.001 ? smoothstep(1.0 - fb, 1.0 - fb + 0.22, nn + fb * 0.32) * smoothstep(0.12, 0.28, fb) : 0.0;      // (hardly any foam: no lone white crumbs on the glassy face)
  #ifndef LOW
    if (fb > 0.001) {
      // old foam thins out into a net of white threads round dark holes
      vec2 lk = face ? vec2(0.085, 0.042) : vec2(0.055), lp = fp * lk + (vec2(n1, n2) - 0.5) * 0.12;
      float inPatch = smoothstep(0.38, 0.6, n1), net = max(textureGrad(uNoiseTex, lp, fx * lk, fy * lk).b, textureGrad(uNoiseTex, lp * 2.3 + 0.37, fx * lk * 2.3, fy * lk * 2.3).b * 0.92);
      foam = max(foam, inPatch * smoothstep(1.02 - fb * 0.5, 1.13 - fb * 0.3, net + n1 * 0.16) * (face ? smoothstep(0.13, 0.32, fb) * 0.7 : smoothstep(0.0, 0.12, fb) * 0.85));
    }
    if (floorK > 0.01) {
      // whitewater on the floor of the tube, sucked across it towards the wall
      vec2 fl = vec2(vWorld.x * 0.11 + w.y * 0.02, w.y * 0.05);
      float f1 = texture2D(uNoiseTex, fl + (n2 - 0.5) * 0.05).b, f2 = texture2D(uNoiseTex, fl * 2.7 + 0.37).g;
      foam = max(foam * (1.0 - floorK * 0.85), smoothstep(0.98, 1.32, f1 * 0.8 + f2 * 0.5 + 0.26 * smoothstep(1.1, 1.55, b)) * floorK * 0.9);
    }
  #endif
    // where the board sits in the water: a dark patch under it and a broken white line along its rails
    if (atBoard) {
      float al = dot(bd, uBoardDir), el = length(vec2(al, sqrt(max(0.0, dot(bd, bd) - al * al)) * 3.0));
      col *= 1.0 - 0.45 * (1.0 - smoothstep(0.7, 1.25, el));
      foam = max(foam, uBoard.w * smoothstep(0.35, 0.6, uBoard.w) * smoothstep(0.75, 0.95, el) * (1.0 - smoothstep(1.0, 1.3, el)) * smoothstep(0.55, -0.35, al) * (0.45 + 0.55 * texture2D(uNoiseTex, vWorld.xz * 0.9 - uBoardDir.xz * uTime).g));
    }
    if (trail.r > 0.02) {
      float tn = texture2D(uNoiseTex, w * vec2(0.8, 0.4)).g * 0.6 + texture2D(uNoiseTex, w * vec2(2.3, 1.1) + 0.3).a * 0.45;
      foam = max(foam, smoothstep(0.3, 0.85, trail.r + (tn - 0.5) * (0.6 - 0.25 * trail.r)) * (1.0 - 0.55 * drawn * smoothstep(0.35, 0.8, hN)));
    }
    if (foam > 0.004) {
      // thick foam is lumpy: lit from the sun's side, blue shade in the hollows
      vec2 nk = bore ? vec2(0.1) : face ? vec2(0.13, 0.07) : vec2(0.11);
      vec2 fb2 = textureGrad(uNormTex, fp * nk, fx * nk, fy * nk).xy * 2.0 - 1.0;
      vec3 fN = normalize(N + vec3(fb2.x, 0.25, fb2.y) * 1.5);
      float fd = max(dot(fN, L), 0.0);
      vec3 foamCol = mix(vec3(0.42, 0.66, 0.76), vec3(0.93, 0.97, 1.0), smoothstep(0.2, 0.75, nn * 0.75 + fd * 0.45)) * (mix(sunL, uSunColor * 0.75, lowSun) * (0.12 + 0.88 * fd) * 0.36 + mix(ambL, vec3(dot(ambL, vec3(0.3, 0.5, 0.2))), 0.45) * 0.78 + sssCol * sss * 0.5);
      if (bore) {
        // the pile: heads of foam with shade between them
        float lumps = textureGrad(uNoiseTex, boreUv * 0.13, bx * 0.13, by * 0.13).r * 0.62 + textureGrad(uNoiseTex, boreUv * 0.37 + 0.2, bx * 0.37, by * 0.37).r * 0.38;
        foamCol *= mix(vec3(0.62, 0.76, 0.82), vec3(1.0), smoothstep(0.28, 0.6, lumps)) * (0.95 + 0.35 * lumps);
      }
      col = mix(col, foamCol, foam * 0.96);
    }
  }
  col = applyFog(col, dist, -V);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Foam and see-through amounts of a grid vertex on a wave: profile index si (0..17, see KEYS in ocean.js: 5 top, 6-7 outside of the lip,
 * 8 its tip, 9-10 inside of the lip, 11 roof, 12-13 back wall, 14-15 floor of the tube), break state b, decay e. */
const LACE = 0.36;      // foam right behind a broken wave
const EDGE = 6;         // m: it thins out this far to both sides of where the wave broke (it ended in a straight line, cut with a knife)
const bump = (x, c, w) => Math.exp(-((x - c) * (x - c)) / (w * w));
/* soft = how broken the wave is here on average some metres to both sides: the foam it leaves behind it thins out sideways. */
function foamOf(b, si, e, soft) {
  let f = 0;
  // a little white feathering on the crest as it steepens
  if (b > 0.55 && b < 1.05) f = Math.max(f, 0.22 * bump(si, 5.6, 0.9) * sstep(0.6, 0.95, b));
  // streaks running down the face
  if (b > 0.7 && b < 1.6) f = Math.max(f, 0.16 * sstep(12.6, 13.4, si) * (1 - sstep(15.2, 15.9, si)) * sstep(0.7, 1.0, b));
  // old foam drawn up the open face, thickest at its foot
  if (b > 0.4 && b < 1.5) f = Math.max(f, 0.3 * sstep(12, 15.5, si) * (1 - sstep(16, 17, si)) * sstep(0.4, 0.8, b) * (1 - sstep(1.05, 1.4, b)));
  // the lip goes white from its edge upwards as it is thrown
  if (b > 0.85 && b < 1.7) f = Math.max(f, (0.5 + 0.35 * sstep(1.0, 1.3, b)) * sstep(6.4, 7.9, si) * (1 - sstep(8.3, 9.3, si)) * sstep(0.85, 1.02, b));
  // where the lip lands: a white explosion around the tip and the trough under it
  if (b > 1.22 && b < 2) f = Math.max(f, 0.95 * bump(si, 8, 0.75) * sstep(1.22, 1.34, b));
  if (b > 1.15 && b < 2) f = Math.max(f, 0.75 * sstep(15.2, 15.8, si) * (1 - sstep(16.3, 16.8, si)) * sstep(1.15, 1.35, b));
  // the floor of the tube churns, more the further behind the curl; the roof gets foam lines once the tube closes
  if (b > 1.02 && b < 2) f = Math.max(f, (0.58 + 0.4 * sstep(1.3, 1.6, b)) * sstep(13.4, 14.2, si) * (1 - sstep(15.8, 16.4, si)) * sstep(1.02, 1.18, b));
  if (b > 1.35 && b < 2) f = Math.max(f, 0.7 * sstep(9.5, 10.2, si) * (1 - sstep(13.2, 14, si)) * sstep(1.4, 1.62, b));
  // the outside of the lip whitens as it lands and turns into the whitewater pile
  const sharp = sstep(1.48, 1.78, b), wh = soft + (sharp - soft) * sstep(3.8, 5, si);
  if (wh > 0) f = Math.max(f, wh * (si > 4 ? 0.9 : LACE + 0.13 * si) * (1 - 0.6 * e) * (1 - sstep(14, 15.6, si)));
  return Math.min(1, f);
}
function thinOf(b, si) {
  // thinnest at the lip's tip, thick over the top of the tube; the back wall lets a little light through near its top
  const lip = sstep(5.4, 6.6, si) * (1 - sstep(10.2, 11.4, si)) * (0.55 + 0.45 * bump(si, 8, 1.3));
  const wall = 0.25 * bump(si, 12.6, 0.8);
  let t = (lip + wall) * sstep(0.62, 0.95, b) * (1 - sstep(1.45, 1.72, b));
  // the crest of the steepening swell glows before it pitches
  if (b < 0.9) t = Math.max(t, 0.38 * bump(si, 6.2, 1.6) * sstep(0.1, 0.6, b));
  return t;
}

/** Column offsets from the camera: C columns, `core` m apart up to `coreW` m out, then the spacing grows linearly up to HALF_W. */
function columnOffsets(C, core, coreW) {
  const half = (C - 1) / 2;
  const reach = (g) => { let x = 0; for (let k = 0; k < half; k++) x += x < coreW ? core : core + (x - coreW) * g; return x; };
  let lo = 0, hi = 5;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (reach(mid) < HALF_W) lo = mid; else hi = mid; }
  const side = [0];
  let x = 0;
  for (let k = 0; k < half; k++) { x += x < coreW ? core : core + (x - coreW) * hi; side.push(x); }
  const out = new Float64Array(C);
  const mid = Math.floor(C / 2);
  for (let j = 0; j < C; j++) { const k = j - mid; out[j] = k < 0 ? -side[Math.min(side.length - 1, -k)] : side[Math.min(side.length - 1, k)]; }
  return out;
}

export function createWaterView({ scene, ocean, env, quality, textures }) {
  const q = quality;
  const C = q.cols, RMAX = q.maxRows, NV = C * RMAX;
  const pos = new Float32Array(NV * 3), nrm = new Float32Array(NV * 3), wav = new Float32Array(NV * 4);
  const index = new Uint32Array((C - 1) * (RMAX - 1) * 6);
  let k = 0;
  for (let r = 0; r < RMAX - 1; r++) for (let j = 0; j < C - 1; j++) {
    const a = r * C + j, b = a + 1, c = a + C, d = c + 1;
    index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c;   // counter-clockwise seen from the air side
  }
  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aNrm = new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage);
  const aWav = new THREE.BufferAttribute(wav, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('normal', aNrm); geo.setAttribute('aWave', aWav);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  const shared = env.uniforms;
  const uniforms = {
    ...shared,
    uSwellAmp: { value: 1 }, uCam: { value: new THREE.Vector2() },
    uSeabed: { value: textures.seabed }, uSeaRect: { value: new THREE.Vector4(SEA_RECT.x, SEA_RECT.z, SEA_RECT.w, SEA_RECT.d) },
    uNormTex: { value: textures.normal }, uNoiseTex: { value: textures.noise },
    uShadow: { value: new THREE.Vector4(0, 0, 1, 0) }, uRipple: { value: q.ripples > 1 ? 1 : 0.75 }, uBoard: { value: new THREE.Vector4() }, uBoardDir: { value: new THREE.Vector3(1, 0, 0) },
    uHole: { value: new THREE.Vector4() },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS, side: THREE.DoubleSide, fog: false, defines: q.ripples > 1 ? {} : { LOW: 1 } });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);

  const farMat = new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS, defines: q.ripples > 1 ? { FAR: 1 } : { FAR: 1, LOW: 1 }, fog: false });
  const far = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2), farMat);
  far.position.y = -0.12;
  far.frustumCulled = false;
  far.renderOrder = 0;
  scene.add(far);

  // ---- columns: evenly dense (q.core m apart) within q.coreW m of the camera, so the curl's edge stays round up close, then growing
  // linearly to reach HALF_W with the remaining columns (the growth rate is found once by bisection)
  const colOff = columnOffsets(C, q.core, q.coreW);
  const centreSpacing = q.core;
  const colX = new Float64Array(C);
  const scale = (counts, rows) => counts.map((c) => Math.max(1, Math.round(c * rows / HERO_SUM)));
  const heroCounts = scale(HERO_COUNTS, q.heroRows), bandCounts = scale(HERO_COUNTS, q.bandRows);
  const rowKind = new Uint8Array(RMAX), rowZ = new Float64Array(RMAX), rowW = new Int16Array(RMAX), rowS = new Uint8Array(RMAX), rowU = new Float64Array(RMAX);
  const cp = new Float64Array(2 * NP), knots = new Float64Array(NSEG * 4), tmp = new Float64Array(2), stOut = { b: 0, hf: 1, h: 0, e: 0 };
  const info = { rows: 0, bands: 0, ms: 0 };
  let nRows = 0;

  function buildRows(camZ, heroId) {
    const zTop = Math.min(camZ + 340, WAVE.spawnZ + 35), zBot = Math.max(camZ - 300, WAVE.beachZ - 75);
    const bands = [], lumps = [];
    for (const w of ocean.waves) {
      const { hi: top, lo: bot } = rowsEnd(w);
      if (bot > zTop || top < zBot) continue;
      if (Math.abs(w.zc - camZ) < 215 || w.id === heroId) bands.push({ w, top, bot, hero: false });
      else lumps.push(w);
    }
    if (bands.length) {
      let hero = bands.find((b) => b.w.id === heroId);
      if (!hero) hero = bands.reduce((m, b) => (Math.abs(b.w.zc - camZ) < Math.abs(m.w.zc - camZ) ? b : m), bands[0]);
      hero.hero = true;
    }
    bands.sort((p, q2) => q2.top - p.top);
    let factor = 1;
    for (let attempt = 0; attempt < 6; attempt++) {
      let n = 0, z = zTop, bi = 0;
      const push = (kind, zz, wi, s, u) => { if (n < RMAX) { rowKind[n] = kind; rowZ[n] = zz; rowW[n] = wi; rowS[n] = s; rowU[n] = u; } n++; };
      while (z > zBot) {
        while (bi < bands.length && bands[bi].bot >= z) bi++;
        const step = (2.2 + 0.05 * Math.abs(z - camZ)) * factor;
        if (bi < bands.length && z - step <= bands[bi].top) {
          const band = bands[bi], counts = band.hero ? heroCounts : bandCounts, wi = ocean.waves.indexOf(band.w);
          for (let s = 0; s < NSEG; s++) for (let c = 0; c < counts[s]; c++) push(1, 0, wi, s, c / counts[s]);
          push(1, 0, wi, NSEG - 1, 1);
          push(0, band.bot, -1, 0, 0);           // the open sea starts right at the wave's last row (across a gap the profile index ran
                                                 // backwards through the whole wave: a thin dark dashed line on the sea)
          z = band.bot - 1.5 * factor;
          bi++;
          continue;
        }
        push(0, z, -1, 0, 0);
        z -= step;
      }
      push(0, zBot, -1, 0, 0);
      if (n <= RMAX) { nRows = n; info.bands = bands.length; return lumps; }
      factor *= 1.4;
    }
    nRows = RMAX;
    return lumps;
  }

  const bTab = new Float64Array(16 * C), hTab = new Float64Array(16 * C), oldFoam = new Float64Array(16 * C), softTab = new Float64Array(16 * C);
  /** The wave that left its foam on the water at z: the nearest one in front of it (towards the beach), or null. next = the wave whose front
   *  rows are at z (two close waves overlap there). */
  function waveBefore(z, next = null) {
    let best = null, dist = 70;
    for (const w of ocean.waves) { const back = z - (w.zc + 10 * w.L); if ((next ? w.zc < next.zc : back >= -5) && back < dist) { best = w; dist = back; } }
    return best;
  }
  /** Where the rows of wave w end { lo, hi }: two waves close together share the flat water between them half and half (their rows ran on over each
   *  other, two sheets with different foam: hard straight cuts in it). */
  function rowsEnd(w) {
    let lo = w.zc - 10 * w.L, hi = w.zc + 10 * w.L;
    for (const o of ocean.waves) {
      if (o.zc > w.zc) hi = Math.min(hi, Math.max(w.zc, (hi + o.zc - 10 * o.L) / 2)); else if (o.zc < w.zc) lo = Math.max(lo, Math.min(w.zc, (lo + o.zc + 10 * o.L) / 2));
    }
    return { lo, hi };
  }
  /** How much of it is left at z: laceAt(w, z) for the row, times oldFoam[row.k + j] for its column j. */
  const laceAt = (w, z) => ({ k: ocean.waves.indexOf(w) * C, fall: Math.exp(-Math.max(0, z - w.zc - 10 * w.L) / 30) });
  function update(camX, camZ, heroId, t) {
    const t0 = performance.now();
    const cx = Math.round(camX / centreSpacing) * centreSpacing;
    for (let j = 0; j < C; j++) colX[j] = cx + colOff[j];
    const lumps = buildRows(camZ, heroId);
    const waves = ocean.waves;
    // per wave and column: break state and height (lace behind broken waves, lumps far away)
    const nw = Math.min(16, waves.length);
    for (let wi = 0; wi < nw; wi++) for (let j = 0; j < C; j++) { ocean.stateAt(waves[wi], colX[j], stOut); bTab[wi * C + j] = stOut.b; hTab[wi * C + j] = stOut.h; oldFoam[wi * C + j] = 1 - 0.6 * stOut.e; }
    for (let wi = 0; wi < nw; wi++) for (let j = 0, lo = 0, hi = 0, sum = 0; j < C; j++) {      // (a running average over the columns within EDGE)
      while (hi < C && colX[hi] <= colX[j] + EDGE) sum += sstep(1.48, 1.78, bTab[wi * C + hi++]);
      while (colX[lo] < colX[j] - EDGE) sum -= sstep(1.48, 1.78, bTab[wi * C + lo++]);
      softTab[wi * C + j] = Math.max(0, sum) / (hi - lo);
      oldFoam[wi * C + j] *= LACE * softTab[wi * C + j];
    }
    const fadeX = new Float64Array(C);
    for (let j = 0; j < C; j++) fadeX[j] = 1 - sstep(250, 325, Math.abs(colX[j] - camX));
    // band rows: wave by wave, column by column
    let r = 0;
    while (r < nRows) {
      if (rowKind[r] !== 1) { r++; continue; }
      const wi = rowW[r];
      let r1 = r;
      while (r1 < nRows && rowKind[r1] === 1 && rowW[r1] === wi) r1++;
      const w = waves[wi], before = waveBefore(w.zc - 10 * w.L, w), lace = before && laceAt(before, w.zc - 10 * w.L);      // (as at its last row, where the open sea's foam goes on)
      const end = rowsEnd(w);
      for (let j = 0; j < C; j++) {
        const x = colX[j];
        ocean.controlPoints(w, x, cp, stOut);
        prepKnots(cp, knots);
        const b = stOut.b, e = stOut.e, f = fadeX[j];
        for (let rr = r; rr < r1; rr++) {
          evalCR(cp, knots, rowS[rr], rowU[rr], tmp, 0);
          const vi = rr * C + j;
          pos[vi * 3] = x; pos[vi * 3 + 1] = tmp[1] * f; pos[vi * 3 + 2] = Math.min(end.hi, Math.max(end.lo, w.zc - tmp[0]));
          const si = rowS[rr] + rowU[rr];
          wav[vi * 4] = b; wav[vi * 4 + 1] = si / NSEG; wav[vi * 4 + 2] = lace && si > 15 ? Math.max(foamOf(b, si, e, softTab[wi * C + j]), lace.fall * oldFoam[lace.k + j] * sstep(15, NSEG, si)) : foamOf(b, si, e, softTab[wi * C + j]); wav[vi * 4 + 3] = thinOf(b, si);
        }
      }
      r = r1;
    }
    // sparse rows: open sea with the far waves as soft lumps, foam lace behind broken waves
    for (let rr = 0; rr < nRows; rr++) {
      if (rowKind[rr] !== 0) continue;
      const z = rowZ[rr], fz = 1 - sstep(250, 330, Math.abs(z - camZ)), before = waveBefore(z), lace = before && laceAt(before, z);
      for (let j = 0; j < C; j++) {
        const x = colX[j];
        let y = 0;
        for (const w of lumps) { const p = (w.zc - z) / w.L / 4; if (p > -2.6 && p < 2.6) y += hTab[waves.indexOf(w) * C + j] * Math.exp(-p * p); }
        const vi = rr * C + j;
        pos[vi * 3] = x; pos[vi * 3 + 1] = y * fadeX[j] * fz; pos[vi * 3 + 2] = z;
        wav[vi * 4] = 0; wav[vi * 4 + 1] = -1; wav[vi * 4 + 2] = lace ? lace.fall * oldFoam[lace.k + j] : 0; wav[vi * 4 + 3] = 0;
      }
    }
    // unused rows: copies of the last one (degenerate triangles)
    for (let rr = nRows; rr < RMAX; rr++) {
      pos.copyWithin(rr * C * 3, (nRows - 1) * C * 3, nRows * C * 3);
      wav.copyWithin(rr * C * 4, (nRows - 1) * C * 4, nRows * C * 4);
    }
    computeNormals();
    aPos.needsUpdate = true; aNrm.needsUpdate = true; aWav.needsUpdate = true;
    uniforms.uCam.value.set(camX, camZ);
    uniforms.uSwellAmp.value = ocean.st.swellAmp;
    const zTopUsed = pos[2], zBotUsed = pos[((nRows - 1) * C) * 3 + 2];
    uniforms.uHole.value.set(colX[0] + 1, Math.min(zTopUsed, zBotUsed) + 1, colX[C - 1] - 1, Math.max(zTopUsed, zBotUsed) - 1);
    far.position.x = camX; far.position.z = camZ;
    info.rows = nRows; info.ms = performance.now() - t0;
    void t;
  }

  function computeNormals() {
    for (let r = 0; r < nRows; r++) {
      const isFlat = rowKind[r] === 0 || rowS[r] < 3 || rowS[r] >= 15;      // the sea and a wave's outer rows: always facing up, also where two close waves overlap and the grid folds
      const ra = Math.max(0, r - 1), rb = Math.min(nRows - 1, r + 1);
      for (let j = 0; j < C; j++) {
        const ja = Math.max(0, j - 1), jb = Math.min(C - 1, j + 1);
        const ia = (r * C + ja) * 3, ib = (r * C + jb) * 3, ka = (ra * C + j) * 3, kb = (rb * C + j) * 3;
        const xx = pos[ib] - pos[ia], xy = pos[ib + 1] - pos[ia + 1], xz = pos[ib + 2] - pos[ia + 2];
        const sx = pos[kb] - pos[ka], sy = pos[kb + 1] - pos[ka + 1], sz = pos[kb + 2] - pos[ka + 2];
        let nx = xy * sz - xz * sy, ny = xz * sx - xx * sz, nz = xx * sy - xy * sx;
        const l = Math.hypot(nx, ny, nz);
        const vi = (r * C + j) * 3;
        if (l < 1e-9) { nx = 0; ny = 1; nz = 0; } else { const k = isFlat && ny < 0 ? -1 / l : 1 / l; nx *= k; ny *= k; nz *= k; }
        nrm[vi] = nx; nrm[vi + 1] = ny; nrm[vi + 2] = nz;
      }
    }
    for (let rr = nRows; rr < RMAX; rr++) nrm.copyWithin(rr * C * 3, (nRows - 1) * C * 3, nRows * C * 3);
  }

  return {
    mesh, far, material, uniforms, info,
    update,
    setShadow(x, z, radius, strength) { uniforms.uShadow.value.set(x, z, radius, strength); },
    /** The board on the water at (x, y, z), pointing along (dx, dy, dz); foam 0..1 = the white line along its rails, 0 = not on the water. */
    setBoard(x, y, z, dx, dy, dz, foam) { uniforms.uBoard.value.set(x, y, z, foam); uniforms.uBoardDir.value.set(dx, dy, dz).normalize(); },
    setQualityRipple(v) { uniforms.uRipple.value = v; },
    dispose() { scene.remove(mesh); scene.remove(far); geo.dispose(); material.dispose(); farMat.dispose(); },
  };
}

/* ---------------------------------------------------------------- the seabed (reef, lagoon, beach) */

const SEABED_VS = /* glsl */`
varying vec3 vWorld; varying vec3 vN;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const SEABED_FS = /* glsl */`
uniform sampler2D uSeabed; uniform vec4 uSeaRect; uniform sampler2D uNoiseTex;
varying vec3 vWorld; varying vec3 vN;
${SKY_GLSL}
void main() {
  vec4 t = texture2D(uSeabed, (vWorld.xz - uSeaRect.xy) / uSeaRect.zw);
  vec3 alb = t.rgb * t.rgb;
  vec3 L = normalize(uSunDir);
  float nd = max(dot(normalize(vN), L), 0.0);
  vec3 sunL = uSunColor * (1.0 - uCloudCover * 0.7);
  vec3 ambL = (uZenith * 0.7 + uHorizon * 0.5) * uAmbient;
  vec3 col;
  vec3 V = cameraPosition - vWorld; float dist = length(V); V /= dist;
  if (vWorld.y < 0.15) {
    float depth = -vWorld.y;
    vec2 p = vWorld.xz;
    if (uUnder > 0.5) {
      // the reef from close by: heads of coral in patches, sand with ripples between them
      vec4 r1 = texture2D(uNoiseTex, p * 0.045), r2 = texture2D(uNoiseTex, p * 0.17), r3 = texture2D(uNoiseTex, p * 0.63);
      float coral = smoothstep(0.47, 0.56, r1.r * 0.55 + r2.r * 0.45), knob = r2.r * 0.45 + r3.r * 0.55;
      vec3 kinds = mix(mix(vec3(0.42, 0.12, 0.2), vec3(0.5, 0.27, 0.07), smoothstep(0.4, 0.6, r1.g)), vec3(0.12, 0.3, 0.26), smoothstep(0.5, 0.65, r1.a));
      vec3 sand = vec3(0.62, 0.55, 0.38) * (0.72 + 0.4 * smoothstep(0.2, 0.9, sin(p.y * 3.4 + p.x * 0.9 + r2.g * 9.0) * 0.5 + 0.5));
      alb = mix(sand * (0.7 + 0.5 * smoothstep(0.42, 0.25, r1.r * 0.55 + r2.r * 0.45)), kinds * (0.15 + 1.7 * knob * knob), coral);
      p *= 2.4;
    }
    float a = texture2D(uNoiseTex, p * 0.045 + vec2(uTime * 0.021, uTime * 0.012)).b;
    float b = texture2D(uNoiseTex, p * 0.057 - vec2(uTime * 0.015, -uTime * 0.019)).b;
    float caus = pow(min(a, b), 5.0) * 2.2 * smoothstep(12.0, 1.0, depth);
    col = alb * vec3(0.7, 0.9, 0.85) * (sunL * nd * (0.3 + 1.6 * caus) * exp(-depth * vec3(0.4, 0.1, 0.09)) + ambL * 0.22);
    // seen from under water: the blue-green haze
    if (uUnder > 0.5) col = mix(col, waterHaze(-V), 1.0 - exp(-dist * 0.07));
    else col = applyFog(col, dist, -V);
  } else {
    col = alb * (sunL * nd * 0.6 + ambL * 0.55);
    col = applyFog(col, dist, -V);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSeabed({ scene, env, textures, quality }) {
  const n = quality.seabed;
  const geo = new THREE.PlaneGeometry(SEA_RECT.w, SEA_RECT.d, n, n).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + SEA_RECT.x + SEA_RECT.w / 2, z = p.getZ(i) + SEA_RECT.z + SEA_RECT.d / 2;
    p.setXYZ(i, x, seabedY(x, z), z);
  }
  geo.computeVertexNormals();
  const uniforms = { ...env.uniforms, uSeabed: { value: textures.seabed }, uSeaRect: { value: new THREE.Vector4(SEA_RECT.x, SEA_RECT.z, SEA_RECT.w, SEA_RECT.d) }, uNoiseTex: { value: textures.noise } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: SEABED_VS, fragmentShader: SEABED_FS, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;                  // after the water that covers nearly all of it
  scene.add(mesh);
  return { mesh };
}
