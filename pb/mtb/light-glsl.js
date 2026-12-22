/* The shared painted lighting, written once as a GLSL chunk that every material includes (ground, trees, rocks, water, rider, effects):
 *   - gouache sun (soft bands, shoulder instead of clipping), sky / ground ambient;
 *   - the rider's bike lamp (a spot cone + a warm glow around the rider, on at dusk and at night);
 *   - fog: distance fog plus a HEIGHT fog that pools in the valleys (mist layering through the trees);
 *   - the forest (paintLightW): under the canopy map the light is cool, green and dim, the sun only falls through as flecks that lie the same way on the ground, the
 *     trunks, the rocks and the rider; the air between the trunks is lit, brighter towards the sun (env.js setForest: how deep in the trees the camera is).
 *   - the shadow of the rider: what he never rides on (leaves, water, houses, himself) defines NO_RIDER_SHADE before the chunk and does not pay for it.
 * The chunk declares the uniforms every material shares (they all come from env.js), so a material must NOT declare them again. */
export const COMMON_UNIFORMS_GLSL = `
  uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor, uLampPos, uLampDir, uLampColor;
  uniform float uFogDensity, uFogBase, uFogHD, uFogHF, uLampOn, uWet, uCloud, uSeason, uNight, uTime, uRain;
  uniform sampler2D uCanopyTex, uFleckTex; uniform vec2 uWorldInv; uniform vec3 uUnderTint, uAirColor, uAirSun; uniform float uAir, uFine; uniform vec4 uRider, uRiderF;
`;

export const PAINT_LIGHT_GLSL = `
  ${COMMON_UNIFORMS_GLSL}
  #ifdef LOW
    #define FINE false
  #else
    #define FINE (uFine > 0.5)
  #endif
  float lightUnder = 1.0;             // set by the leaves before paintLightW: 1 below the canopy .. 0 on top of the crowns
  float lightCover = -1.0;            // the canopy above this point, when the material has looked it up already (the ground)
  vec3 ambTint = vec3(1.0);
  vec3 airDir = vec3(0.0);            // camera -> point, left by paintLightW for the air in applyFogW
  // holes in the leaf roof, followed along the sun's rays: about half a metre wide, in loose groups
  float sunFlecks(vec3 P){
    vec2 q = P.xz - uSunDir.xz / max(uSunDir.y, 0.28) * P.y + uTime * vec2(0.012, 0.007);
    if (!FINE) return smoothstep(0.49, 0.62, dot(texture2D(uFleckTex, q * 0.066).rgb, vec3(0.42, 0.4, 0.18)));      // (low graphics: one lookup for all three sizes)
    float f = texture2D(uFleckTex, q * 0.031).r * 0.42 + texture2D(uFleckTex, q * 0.093 + 0.31).g * 0.4 + texture2D(uFleckTex, q * 0.21).b * 0.18;
    return smoothstep(0.5, 0.6, f);
  }
  float rodK(vec2 q, vec2 a, vec2 b, float r, float soft){ vec2 u = b - a, w = q - a; return smoothstep(r - soft, r + soft, length(w - u * clamp(dot(w, u) / dot(u, u), 0.0, 1.0))); }
  // the shadow of the rider: the ray towards the sun meets the plane of the bike, there the silhouette is a few rings and rods (no shadow map: it works at every graphics level).
  // x = sunlight left, y = ambient left (the dark contact patch under the tyres, also there when no sun falls)
  vec2 riderShade(vec3 P){
    vec3 d = P - uRider.xyz;
    if (uRider.w < 0.5) return vec2(1.0);
    vec3 F = vec3(uRiderF.x, uRiderF.w, uRiderF.y), S = normalize(vec3(-uRiderF.y, uRiderF.z, uRiderF.x)), U = cross(S, F);
    vec2 c = vec2(dot(d, F) / 0.85, dot(d, S) / 0.3);
    float contact = 1.0 - 0.5 * exp(-dot(c, c) * 1.6 - abs(dot(d, U)) * 3.0);
    vec3 L = normalize(uSunDir);
    float ls = dot(L, S), t = -dot(d, S) / (max(abs(ls), 0.3) * (ls < 0.0 ? -1.0 : 1.0));
    if (t < -0.12) return vec2(1.0, contact);
    vec3 h = d + L * max(t, 0.0);
    vec2 q = vec2(dot(h, F), dot(h, U));
    float s = 0.02 + 0.02 * max(t, 0.0);
    float k = min(smoothstep(0.03 - s, 0.03 + s, abs(length(q - vec2(-0.56, 0.37)) - 0.34)), smoothstep(0.03 - s, 0.03 + s, abs(length(q - vec2(0.56, 0.37)) - 0.34)));
    if (!FINE) return vec2(min(k, min(rodK(q, vec2(-0.1, 0.5), vec2(-0.14, 1.0), 0.09, s), rodK(q, vec2(-0.14, 1.0), vec2(0.34, 1.5), 0.13, s))), contact);      // (low graphics: wheels, legs, body)
    k = min(k, min(rodK(q, vec2(-0.56, 0.37), vec2(-0.17, 0.82), 0.02, s), rodK(q, vec2(0.02, 0.32), vec2(0.46, 0.74), 0.035, s)));
    k = min(k, min(rodK(q, vec2(-0.17, 0.8), vec2(0.45, 0.85), 0.025, s), rodK(q, vec2(0.56, 0.37), vec2(0.44, 0.92), 0.025, s)));
    k = min(k, min(rodK(q, vec2(0.05, 0.36), vec2(0.18, 0.75), 0.06, s), rodK(q, vec2(0.18, 0.75), vec2(-0.14, 0.98), 0.08, s)));
    k = min(k, min(rodK(q, vec2(-0.14, 1.0), vec2(0.26, 1.34), 0.13, s), rodK(q, vec2(0.28, 1.36), vec2(0.48, 0.95), 0.045, s)));
    k = min(k, smoothstep(0.12 - s, 0.12 + s, length(q - vec2(0.36, 1.55))));
    return vec2(k, contact);
  }
  // filmic tone mapping (an ACES fit) with a little saturation back: sunlit leaves roll off and glow instead of clipping to neon, shade stays rich instead of muddy
  vec3 tonemapPaint(vec3 c){
    vec3 x = c * 0.8;
    vec3 t = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    float l = dot(t, vec3(0.3, 0.59, 0.11));
    return clamp(mix(vec3(l), t, 1.13), 0.0, 1.0);
  }
  vec3 paintLight(vec3 albedo, vec3 N, float sunMul, float shade){
    float ndl = dot(N, normalize(uSunDir));
    float diff = smoothstep(-0.12, mix(0.36, 0.85, smoothstep(0.1, 0.5, uSunDir.y)), ndl);      // (a low sun still paints the ground gold: the eye adapts to it)
    float banded = floor(diff * 4.0 + 0.5) / 4.0;
    diff = mix(diff, banded, 0.22);
    vec3 amb = mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5);
    vec3 light = amb * ambTint * shade * 0.8 + uSunColor * diff * sunMul * 0.7;
    vec3 c = albedo * light;
    return tonemapPaint(c);
  }
  // the rider's lamp: a spot cone along the bars plus a soft warm glow around the rider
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
  vec3 paintLightW(vec3 albedo, vec3 N, float sunMul, float shade, vec3 P){
    if (lightCover < 0.0) lightCover = texture2D(uCanopyTex, P.xz * uWorldInv).r;
    float under = smoothstep(0.2, 0.7, lightCover) * lightUnder;
    ambTint = mix(vec3(1.0), uUnderTint, under);
    airDir = normalize(P - cameraPosition);
    vec2 rs = vec2(1.0);
    #ifndef NO_RIDER_SHADE
      if (dot(P - uRider.xyz, P - uRider.xyz) < 30.0) rs = riderShade(P);
    #endif
    ambTint *= rs.y;
    // the edge of the forest throws its shade onto the open land beside it (the canopy map, looked up towards the sun)
    float edge = !FINE ? 0.0 : smoothstep(0.35, 0.8, texture2D(uCanopyTex, (P.xz + uSunDir.xz / max(uSunDir.y, 0.25) * 9.0) * uWorldInv).r);
    sunMul *= rs.x * (1.0 - 0.8 * edge * (1.0 - under) * lightUnder);
    ambTint = mix(ambTint, ambTint * vec3(0.9, 1.04, 0.84), edge * (1.0 - under) * lightUnder);      // (that shade is green, not violet)
    if (under > 0.01) sunMul *= mix(1.0, sunFlecks(P) * 1.35, under);
    return paintLight(albedo, N, sunMul, shade) + albedo * lampLight(P, N);
  }
  // leaves: the same light for the many thin layers of a crown, without the map lookups (a crown is its own shade). fleck = the light that came through, for the glow.
  vec3 paintLightLeaf(vec3 albedo, vec3 N, float sunMul, float shade, vec3 P, out float fleck){
    airDir = normalize(P - cameraPosition);
    ambTint = mix(vec3(1.0), uUnderTint, lightUnder);
    fleck = FINE ? mix(1.0, sunFlecks(P), lightUnder) : 1.0 - 0.65 * lightUnder;
    return paintLight(albedo, N, sunMul * mix(1.0, fleck * 1.35, lightUnder), shade) + albedo * lampLight(P, N);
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
    // the lit air of the forest: every row of trunks a little paler, most of it towards the sun
    float air = (1.0 - exp(-dist * uAir)) * 0.72 * (1.0 - 0.8 * smoothstep(110.0, 420.0, dist));      // (what is seen farther than that is seen across a valley, not through a forest)
    float toSun = max(dot(airDir, uSunDir), 0.0);
    col = mix(col, uAirColor + uAirSun * (toSun * toSun * toSun), air);
    return mix(col, uFogColor, clamp(max(f, hf), 0.0, 1.0));
  }
`;
