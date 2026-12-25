/* The shared painted lighting, written once as a GLSL chunk that every material includes (ground, trees, rocks, water, rider, effects):
 *   - gouache sun (soft bands, shoulder instead of clipping), sky / ground ambient;
 *   - the rider's bike lamp (a spot cone + a warm glow around the rider, on at dusk and at night);
 *   - the street lamps (a light map around the camera, street-light-map.js) and the red tail lights of the car;
 *   - fog: distance fog plus a HEIGHT fog that pools in the valleys (mist layering through the trees).
 * The chunk declares the uniforms every material shares (they all come from env.js), so a material must NOT declare them again. */
export const COMMON_UNIFORMS_GLSL = `
  uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor, uLampPos, uLampDir, uLampColor;
  uniform float uFogDensity, uFogBase, uFogHD, uFogHF, uLampOn, uWet, uCloud, uSeason, uNight, uTime, uRain, uBrake, uStreetBase;
  uniform sampler2D uStreetMap; uniform vec4 uStreetRect;        // the light map: its corner x, z, 1 / its side, and how bright the lamps are
`;

export const PAINT_LIGHT_GLSL = `
  ${COMMON_UNIFORMS_GLSL}
  // filmic tone mapping (an ACES fit) with a little saturation back: sunlit leaves roll off and glow instead of clipping to neon, shade stays rich instead of muddy
  vec3 tonemapPaint(vec3 c){
    vec3 x = c * 0.8;
    vec3 t = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    float l = dot(t, vec3(0.3, 0.59, 0.11));
    return clamp(mix(vec3(l), t, 1.16), 0.0, 1.0);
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
  // the light of the street lamps at a point: read a little in front of a wall, so the side of a house that faces the street is lit; it fades above the lamps
  vec3 streetLight(vec3 P, vec3 N){
    if (uStreetRect.w < 0.01) return vec3(0.0);
    vec2 uv = (P.xz + N.xz * 3.5 - uStreetRect.xy) * uStreetRect.z;
    vec2 e = min(uv, 1.0 - uv);
    float edge = smoothstep(0.0, 0.10, min(e.x, e.y));
    if (edge <= 0.0) return vec3(0.0);
    vec2 t = texture2D(uStreetMap, uv).rg;
    float h = P.y - uStreetBase - t.g, up = max(h - 3.0, 0.0) / 4.2;
    float high = smoothstep(-6.0, -2.0, h) / (1.0 + up * up);
    float face = mix(0.35, mix(0.72, 1.25, smoothstep(0.5, 0.9, N.y)), smoothstep(-0.6, 0.0, N.y));       // (the ground under a lamp gets more than a wall beside it)
    return mix(vec3(1.0, 0.50, 0.20), vec3(1.0, 0.70, 0.38), t.r) * (t.r * high * edge * face * uStreetRect.w);
  }
  // the lit windows of a house far away (its painted windows end at 140 m): 0..1
  float farWindow(vec3 P, vec3 N){
    vec2 along = vec2(dot(P.xz, normalize(vec2(-N.z, N.x) + 1e-5)), P.y) / vec2(2.7, 3.3);
    vec2 pane = abs(fract(along) - 0.5);
    float lit = step(0.76, fract(sin(dot(floor(along), vec2(12.9898, 78.233))) * 43758.5453)) * (1.0 - step(0.35, abs(N.y)));
    float soft = clamp(max(fwidth(along.x), fwidth(along.y)), 0.02, 1.0);
    return lit * (1.0 - smoothstep(0.24 - soft, 0.24 + soft, pane.x)) * (1.0 - smoothstep(0.27 - soft, 0.27 + soft, pane.y));
  }
  // the grass and the leaves lose their green in the dark
  vec3 nightAlbedo(vec3 a){
    float green = max(a.g - max(a.r, a.b), 0.0);
    a.g -= green * 0.62 * uNight;
    return a * (1.0 - 0.30 * uNight * smoothstep(0.02, 0.14, green));
  }
  // the rider's lamp: a spot cone along the bars plus a soft warm glow around the rider
  vec3 lampLight(vec3 P, vec3 N){
    if (uLampOn < 0.01) return vec3(0.0);
    vec3 d = uLampPos - P;
    float dist = length(d);
    vec3 L = d / max(dist, 0.001);
    float cone = dot(-L, normalize(uLampDir));
    float spot = smoothstep(0.80, 0.955, cone);
    float atten = 1.0 / (1.0 + 0.0045 * dist * dist);
    float ndl = clamp(dot(N, L) * 0.75 + 0.25, 0.0, 1.0);
    float glow = 0.22 / (1.0 + 0.5 * dist * dist);
    // the tail lights: a red shine on the road behind the car, stronger when it brakes
    vec3 b = P - (uLampPos - uLampDir * 4.7);
    float behind = smoothstep(-0.4, 0.8, -dot(b, uLampDir));
    vec3 tail = vec3(1.0, 0.06, 0.03) * (behind * smoothstep(0.5, 0.85, N.y) * (4.2 + 6.0 * uBrake) / (1.0 + 0.30 * dot(b, b)));
    return uLampOn * (uLampColor * (spot * atten * 2.1 * ndl + glow) + tail);
  }
  vec3 paintLightW(vec3 albedo, vec3 N, float sunMul, float shade, vec3 P){
    albedo = nightAlbedo(albedo);
    return paintLight(albedo, N, sunMul, shade) + albedo * (lampLight(P, N) + streetLight(P, N));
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
