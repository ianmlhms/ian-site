/* What the surfer and his board are painted with: the suit's cut, seams and folds, the face, the hair's strands, the board's artwork. All of
 * it is worked out per pixel from the rest pose (vRest, vPaint), on top of three's standard material, with a wet sheen. */
const THREE = window.THREE;

const COMMON = /* glsl */`
varying vec3 vRest; varying vec3 vRestN; varying vec4 vPaint;
uniform vec3 cA; uniform vec3 cB; uniform vec3 cC; uniform vec3 cD; uniform float uCut;
float pBump = 0.0, pGloss = 0.35, pAo = 1.0;
float phash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(phash(i), phash(i + vec2(1.0, 0.0)), f.x), mix(phash(i + vec2(0.0, 1.0)), phash(i + 1.0), f.x), f.y); }
float band(float x, float c, float w) { float e = fwidth(x) + 1e-5; return 1.0 - smoothstep(w, w + e * 1.2, abs(x - c)); }
float over(float x, float c) { float e = fwidth(x) + 1e-5; return smoothstep(c - e * 0.6, c + e * 0.6, x); }
float hump(float x, float c, float w) { x = (x - c) / w; return exp(-x * x); }
`;
/* cA suit, cB the colour of the shoulders and sleeves, cC skin, uCut = m along the arm where the sleeve ends */
const BODY = /* glsl */`
vec3 paintIt() {
  vec3 p = vRest; float ax = abs(p.x), arm = vPaint.x, leg = vPaint.y, rnd = vPaint.z;
  bool limb = arm > 0.03, onLeg = !limb && leg > 0.06;
  // the shoulders: a yoke that comes down to a point between the shoulder blades and runs on into the sleeves
  float yokeY = p.y - 0.285 - ax * 0.42 + max(0.0, p.z) * 0.3;
  float yoke = limb ? 1.0 - over(arm, 0.185) : over(yokeY, 0.0) * (onLeg ? 0.0 : 1.0);
  vec3 c = mix(cA, cB, yoke);
  float line = limb ? band(arm, 0.192, 0.005) : onLeg ? 0.0 : band(yokeY, -0.006, 0.0045);
  // side panels under the arms and down the outside of the legs, knee pads with fine ribs
  float side = onLeg ? band(rnd, -0.1, 0.32) * over(leg, 0.02) * (1.0 - over(leg, 0.30)) : limb ? 0.0 : (1.0 - over(yokeY, -0.012)) * band(p.z, -0.005, 0.034) * over(ax, 0.075);
  c = mix(c, cA * 1.9 + 0.012, side * 0.7);
  float knee = onLeg ? smoothstep(0.1, 0.35, rnd) * hump(leg, 0.445, 0.085) : 0.0;
  float kneeK = smoothstep(0.42, 0.5, knee);
  c = mix(c, cA * 0.55, kneeK);
  // stitches: a fine dark groove with a lighter thread
  float seam = max(line, max(onLeg ? band(rnd, 0.24, 0.02) * (1.0 - over(leg, 0.80)) : 0.0, limb ? band(rnd, 0.0, 0.03) * over(arm, 0.2) : 0.0));
  c = mix(c, vec3(0.86, 0.9, 0.9), line * 0.9);
  c = mix(c, c * 0.45, seam * (1.0 - line));
  // folds: across the inside of the elbow and the back of the knee, round the waist, off the armpit and the hip
  float n = pnoise(p.xy * 26.0 + p.z * 19.0);
  float folds = limb ? (hump(arm, 0.29, 0.06) * 1.0 + hump(arm, 0.05, 0.05) * 0.7 + 0.16) * sin(arm * 150.0 + rnd * 2.6 + n * 5.0)
    : onLeg ? (hump(leg, 0.43, 0.075) * (0.45 - 0.55 * rnd) * 1.3 + hump(leg, 0.08, 0.08) * 0.9 + hump(leg, 0.78, 0.05) * 0.5 + 0.12) * sin(leg * 120.0 + rnd * 3.0 + n * 5.0)
    : (hump(p.y, 0.13, 0.07) + 0.22) * sin(p.y * 118.0 + ax * 26.0 * sign(p.z) + n * 5.5);
  float fine = 1.0 - smoothstep(0.004, 0.013, length(fwidth(p)));         // far away the folds are smaller than a pixel
  pBump = (folds * 0.0032 - seam * 0.0016 + kneeK * sin(leg * 520.0) * 0.0006) * fine;
  pGloss = mix(0.43, 0.52, yoke) + 0.2 * kneeK;
  // skin: hands, feet, neck, the arms below a short sleeve
  float skin = max(max(over(arm, uCut), over(leg, 0.80) * float(!limb)), limb || onLeg ? 0.0 : over(p.y - p.z * 0.25, 0.525));
  float cuff = max(limb ? band(arm, uCut - 0.012, 0.009) : 0.0, max(onLeg ? band(leg, 0.788, 0.009) : 0.0, limb || onLeg ? 0.0 : band(p.y - p.z * 0.25, 0.518, 0.008)));
  c = mix(c, cA * 0.4, cuff * (1.0 - skin));
  vec3 sk = cC * (0.93 + 0.14 * pnoise(p.xy * 60.0 + p.z * 40.0));
  c = mix(c, sk, skin); pBump *= 1.0 - skin; pGloss = mix(pGloss, 0.42, skin);
  pAo = vPaint.w;
  return c;
}`;
/* cA skin, cB hair, cC the zinc stripe */
const HEAD = /* glsl */`
vec3 paintIt() {
  vec3 p = vRest; float ax = abs(p.x);
  pAo = vPaint.w;
  if (vPaint.x > 0.5) {
    // strands run from the forehead back and down: the same angle round the head all the way
    float a = atan(p.x, p.y + 0.06 + max(0.0, -0.05 - p.y)) * 9.0 + p.x * 40.0;
    float s1 = pnoise(vec2(a * 5.0, p.z * 9.0 + p.y * 7.0)), s2 = pnoise(vec2(a * 15.0, p.z * 14.0 - p.y * 11.0));
    pBump = s1 * 0.0035 / (1.0 + fwidth(a) * 6.0); pGloss = 0.4;
    vec3 c = cB * (0.5 + 0.7 * s2 * s1 + 0.35 * s1);
    return mix(c, c * 1.5 + vec3(0.09, 0.055, 0.02), smoothstep(0.15, 0.9, vPaint.y) * (0.4 + 0.6 * s1));      // bleached by the sun towards the tips
  }
  vec3 c = cA * (0.95 + 0.1 * pnoise(p.xy * 90.0));
  float front = step(0.03, p.z);
  c = mix(c, c * vec3(1.12, 0.82, 0.76), front * 0.55 * max(hump(length(vec2(ax - 0.044, p.y + 0.028)), 0.0, 0.022), hump(length(vec2(ax * 1.2, p.y + 0.032)), 0.0, 0.018)));     // cheeks and nose
  // the eyes: narrowed against the glare
  vec2 e = vec2(ax - 0.0315, p.y - 0.0005 + (ax - 0.0315) * 0.06);
  float open = (1.0 - over(length(e / vec2(0.0142, 0.0062)), 1.0)) * front;
  c = mix(c, c * 0.62, front * hump(length(e / vec2(1.5, 1.0)), 0.0, 0.0125) * 0.7);
  c = mix(c, vec3(0.82, 0.82, 0.8), open);
  c = mix(c, vec3(0.045, 0.03, 0.02), open * (1.0 - over(length(e / vec2(1.0, 1.05)), 0.0056)));
  c = mix(c, vec3(0.03, 0.02, 0.016), front * band(e.y - 0.0052 + e.x * e.x * 26.0, 0.0, 0.0016) * (1.0 - over(abs(e.x), 0.0152)));
  float by = p.y - 0.0205 - 0.004 * (1.0 - pow((ax - 0.034) / 0.02, 2.0));
  c = mix(c, cB * 0.55, front * band(by, 0.0, 0.0034) * band(ax, 0.034, 0.019) * 0.9);
  float lips = front * (1.0 - over(length(vec2(p.x / 0.0225, (p.y + 0.0655) / 0.0108)), 1.0));
  c = mix(c, c * vec3(0.95, 0.58, 0.55), lips * 0.8);
  c = mix(c, c * 0.35, front * band(p.y + 0.0655 - p.x * p.x * 3.0, 0.0, 0.0012) * (1.0 - over(ax, 0.023)));
  // zinc against the sun
  float zinc = front * max((1.0 - over(length(vec2((ax - 0.045) / 0.017, (p.y + 0.0225 - (ax - 0.045) * 0.25) / 0.0055)), 1.0)), (1.0 - over(length(vec2(p.x / 0.0095, (p.y + 0.014) / 0.012)), 1.0)));
  c = mix(c, cC, zinc * 0.85);
  pGloss = 0.42;
  return c;
}`;
/* cA deck, cB artwork, cC bottom; x = nose, z = across */
const BOARD = /* glsl */`
vec3 paintIt() {
  vec3 p = vRest; float u = p.x / 1.86 + 0.5, az = abs(p.z), deck = smoothstep(0.0, 0.12, vRestN.y);
  vec3 c = cA * (0.97 + 0.05 * pnoise(p.xz * 40.0));
  // two slanted bands, a coloured nose, the wooden stringer
  float d = p.x + az * 0.5;
  c = mix(c, cB, max(over(d, 0.70), band(d, 0.20, 0.055)));
  c = mix(c, cC, max(band(d, 0.105, 0.017), band(d, 0.655, 0.014)));
  c = mix(c, vec3(0.42, 0.27, 0.15), band(p.z, 0.0, 0.0035) * 0.85);
  // wax where the front foot stands, a grooved pad under the back foot
  float wax = smoothstep(0.35, 0.8, pnoise(p.xz * 85.0)) * hump(p.x, 0.22, 0.3) * hump(p.z, 0.0, 0.17);
  c = mix(c, vec3(0.9, 0.92, 0.9), wax * 0.35);
  float pad = band(p.x, -0.60, 0.17) * (1.0 - over(az, 0.158 - max(0.0, -0.62 - p.x) * 0.35)) * (1.0 - band(p.z, 0.0, 0.006));
  float groove = max(band(fract((p.x + p.z) * 26.0), 0.5, 0.1), band(fract((p.x - p.z) * 26.0), 0.5, 0.1));
  c = mix(c, vec3(0.05, 0.055, 0.065) * (1.0 - 0.5 * groove) + cB * 0.4 * band(p.x, -0.44, 0.008), pad * deck);
  vec3 under = mix(cC, cB, over(p.x + az * 0.5, 0.42));
  under = mix(under, cA, band(p.x + az * 0.5, 0.40, 0.012));
  c = mix(under, c, deck);
  pGloss = mix(0.14, 0.75, max(pad, wax * 0.6) * deck);
  pBump = -groove * pad * deck * 0.0015 + wax * 0.0008;
  return c;
}`;

const PAINT = { body: BODY, head: HEAD, board: BOARD };

/** kind = body | head | board; colours a, b, c (hex); cut = where the sleeves end; k = strength of the wet edge */
export function paintedMaterial(kind, { a, b, c, cut = 0.54, k = 1, sway = null }) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0 });
  const col = (hex) => ({ value: new THREE.Color(hex) });
  const own = { cA: col(a), cB: col(b), cC: col(c), uCut: { value: cut }, ...(sway ? { uSway: { value: sway } } : {}) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${kind === 'board' ? '' : 'attribute vec4 aPaint;'} ${sway ? 'uniform vec3 uSway;' : ''} varying vec3 vRest; varying vec3 vRestN; varying vec4 vPaint;`)
      // in a deep turn his knees dip into the steep face: drawn a little nearer than they are, so the water does not cut his legs off (not the feet: they stay behind the board's rail)
      .replace('#include <project_vertex>', `#include <project_vertex>${kind === 'board' ? '' : `\nvec4 nearer = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ${kind === 'head' ? '0.5' : '0.5 * smoothstep(-0.74, -0.4, position.y)'}, 1.0); if (nearer.w > 0.1) gl_Position.z = nearer.z / nearer.w * gl_Position.w;`}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position; vRestN = normal; vPaint = ${kind === 'board' ? 'vec4(0.0, 0.0, 0.0, 1.0)' : 'aPaint'};${sway ? ' transformed += uSway * aPaint.y * aPaint.y;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}${PAINT[kind]}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = paintIt();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pGloss;')
      .replace('#include <normal_fragment_maps>', `
      { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(pBump) * r1 + dFdy(pBump) * r2)); }`)
      .replace('#include <opaque_fragment>', `
      outgoingLight *= mix(0.42, 1.0, pAo);
      #if NUM_HEMI_LIGHTS > 0
      // wet: the sky's light glances off the edges (more on what faces up), so he does not read as a flat dark shape against a bright sea
      float wetRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
      float wetUp = 0.5 + 0.5 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      outgoingLight += hemisphereLights[0].skyColor * (wetRim * (0.1 + 0.26 * wetUp) + 0.02 * wetUp * wetUp) * mix(0.3, 1.0, pAo) * ${k.toFixed(2)};
      #endif
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `surf-${kind}-${k}`;
  return mat;
}
