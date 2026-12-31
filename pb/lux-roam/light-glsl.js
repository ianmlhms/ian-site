/* The shared painted lighting, written once as a GLSL chunk that every material includes (ground, trees, rocks, water, rider, effects):
 *   - gouache sun (soft bands, shoulder instead of clipping), sky / ground ambient;
 *   - the rider's bike lamp (a spot cone + a warm glow around the rider, on at dusk and at night);
 *   - fog: distance fog plus a HEIGHT fog that pools in the valleys (mist layering through the trees).
 * The chunk declares the uniforms every material shares (they all come from env.js), so a material must NOT declare them again. */
export const COMMON_UNIFORMS_GLSL = `
  uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor, uLampPos, uLampDir, uLampColor;
  uniform float uFogDensity, uFogBase, uFogHD, uFogHF, uLampOn, uWet, uCloud, uNight, uTime, uRain, uSnow, uShade;
  uniform vec3 uYear, uDay, uShadeDay;      // spring, autumn, winter (none: summer), the light of now against a clear morning, and what is left of it in the shade
`;

/* 1 in the sun, 0 behind a house, a tree or a car (sun-shadow.js), for vertex and fragment shaders. */
export const SUN_SHADOW_GLSL = `
  uniform highp sampler2DShadow uSunMap;
  uniform highp mat4 uSunMatrix;
  uniform vec4 uSunAt;           // the middle of the map (x, z from the camera), how much of it shows, the reach of the soft edge in texels
  float sunShadowAt(vec3 rel, vec3 N){          // rel: from the camera
    if (uSunAt.z < 0.02) return 1.0;
    float away = distance(rel.xz, uSunAt.xy);
    if (away > 66.0) return 1.0;
    vec3 q = (uSunMatrix * vec4(rel + N * (0.05 + 0.13 * (1.0 - clamp(dot(N, uSunDir), 0.0, 1.0))), 1.0)).xyz;
    if (q.z > 1.0 || max(abs(q.x - 0.5), abs(q.y - 0.5)) > 0.497) return 1.0;
    float s;
    if (uSunAt.w < 0.1) s = textureLod(uSunMap, q, 0.0);
    else {
      float e = uSunAt.w / 1536.0;
      s = 0.25 * (textureLod(uSunMap, q + vec3(-e, -0.4 * e, 0.0), 0.0) + textureLod(uSunMap, q + vec3(0.4 * e, -e, 0.0), 0.0)
        + textureLod(uSunMap, q + vec3(e, 0.4 * e, 0.0), 0.0) + textureLod(uSunMap, q + vec3(-0.4 * e, e, 0.0), 0.0));
    }
    return mix(1.0, s, uSunAt.z * (1.0 - smoothstep(46.0, 66.0, away)));
  }
  float sunShadow(vec3 P, vec3 N){ return sunShadowAt(P - cameraPosition, N); }
`;

/* The headlight of the car, for vertex and fragment shaders. */
export const LAMP_GLSL = `
  // a spot cone along the car plus a soft warm glow around it
  vec3 lampLight(vec3 P, vec3 N){
    if (uLampOn < 0.01) return vec3(0.0);
    vec3 d = uLampPos - P;
    float dist = length(d);
    vec3 L = d / max(dist, 0.001);
    float cone = dot(-L, normalize(uLampDir));
    float spot = smoothstep(0.80, 0.955, cone);
    float atten = 1.0 / (1.0 + 0.012 * dist * dist);
    float ndl = clamp(dot(N, L) * 0.75 + 0.25, 0.0, 1.0);
    float glow = 0.22 / (1.0 + 0.5 * dist * dist);
    return uLampColor * uLampOn * (spot * atten * 2.4 * ndl + glow);
  }
`;

/* Snow lies where a surface looks up. Its edge wanders a little, so that it does not follow the facets. */
export const SNOW_GLSL = `
  const vec3 SNOW = vec3(1.22, 1.24, 1.26);      // the tone mapping takes the edge off
  float snowCover(vec3 N, vec3 P){
    float ragged = sin(P.x * 1.9 + 2.0 * sin(P.z * 1.3)) * sin(P.z * 2.3 + P.y * 1.7);
    return uSnow * smoothstep(0.26, 0.50, N.y + 0.08 * ragged);
  }
  vec3 snowCoat(vec3 albedo, vec3 N, vec3 P){
    return uSnow < 0.01 ? albedo : mix(albedo, SNOW, snowCover(N, P));
  }
`;

export const PAINT_LIGHT_GLSL = `
  ${COMMON_UNIFORMS_GLSL}
  ${LAMP_GLSL}
  ${SNOW_GLSL}
  ${SUN_SHADOW_GLSL}
  // filmic tone mapping (an ACES fit) with a little saturation back: sunlit leaves roll off and glow instead of clipping to neon, shade stays rich instead of muddy
  vec3 tonemapPaint(vec3 c){
    vec3 x = c * 0.8;
    vec3 t = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    float l = dot(t, vec3(0.3, 0.59, 0.11));
    return clamp(mix(vec3(l), t, 1.16), 0.0, 1.0);
  }
  // the look of the whole picture: a little more depth in the dark tones, warm lights and cool shade
  vec3 grade(vec3 c){
    c = clamp(c, 0.0, 1.2);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.28 * step(l, 1.0));
    return c * mix(vec3(0.955, 0.985, 1.05), vec3(1.03, 1.0, 0.955), smoothstep(0.12, 0.7, l));
  }
  vec3 paintLight(vec3 albedo, vec3 N, float sunMul, float shade){
    float ndl = dot(N, normalize(uSunDir));
    float diff = smoothstep(-0.12, 0.85, ndl);
    float banded = floor(diff * 4.0 + 0.5) / 4.0;
    diff = mix(diff, banded, 0.22);
    vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
    vec3 light = amb * shade * 0.8 + uSunColor * diff * sunMul * 0.7;
    vec3 c = albedo * light;
    return tonemapPaint(c);
  }
  vec3 paintLightW(vec3 albedo, vec3 N, float sunMul, float shade, vec3 P){
    float sun = dot(N, uSunDir) > -0.1 ? sunShadow(P, N) : 1.0;
    return paintLight(albedo, N, sunMul * sun, shade) + albedo * lampLight(P, N);
  }
  // bump mapping from the luminance of the painted albedo (screen-space derivatives: no height map files). lum = luminance at this texel, k = strength.
  vec3 bumpNormal(vec3 N, vec3 P, float lum, float k){
    vec3 dpx = dFdx(P), dpy = dFdy(P);
    float dlx = dFdx(lum), dly = dFdy(lum);
    vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dlx * r1 + dly * r2);
    return normalize(abs(det) * N - k * grad);
  }
  vec3 applyFog(vec3 col, float dist){
    float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    return mix(col, uFogColor, clamp(f, 0.0, 1.0));
  }
  // distance fog + height fog (denser low in the valley than up on the rim), along the ray from the camera to the point
  vec3 applyFogW(vec3 col, float dist, float worldY){
    float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    float yMid = 0.5 * (cameraPosition.y + worldY) - uFogBase;
    float hf = 1.0 - exp(-dist * uFogHD * exp(-max(yMid, 0.0) * uFogHF));
    return mix(col, uFogColor, clamp(max(f, hf), 0.0, 1.0));
  }
`;
