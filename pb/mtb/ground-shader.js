/* The painted ground: one shader for every terrain tile (two flavours: full, and a cheaper one for the `low` quality).
 *
 * No photographs: the colour is a mix of hand-drawn canvas textures (leaf litter, moss, trail dirt, sandstone, grass) selected by
 *   - the land-cover maps (meadow, rock, built-up, water; canopy cover, wetness; field ids with their crop patterns and hedges),
 *   - the slope (steep = sandstone with horizontal strata read from the world height, moss on the ledges),
 *   - the carve coverage of the way network (trail bed, with a ragged leaf-littered edge) and of the stream channels (gravel bed, mossy banks),
 * then lit with soft banded "gouache" shading, drifting cloud shadows, wet puddles in the rain, the rider's lamp at night, and fogged. */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

export { PAINT_LIGHT_GLSL };

export const GROUND_VERTEX = `
  attribute float aCover; attribute float aStream;
  varying vec3 vWorld; varying vec3 vNormal; varying float vCover; varying float vStream; varying float vDist;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vNormal = normal; vCover = aCover; vStream = aStream;
    vec4 mv = viewMatrix * wp;
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const GROUND_FRAGMENT = `
  precision highp float;
  uniform sampler2D uGrassTex, uLitter, uMoss, uDirt, uRock, uNoise, uMapCover, uMapCanopy, uMapField;
  uniform float uTreeRadius; uniform bool uFineTone;
  uniform vec2 uWorldSize, uWind;
  varying vec3 vWorld; varying vec3 vNormal; varying float vCover; varying float vStream; varying float vDist;
  ${PAINT_LIGHT_GLSL}
  #define TRAIL_LIFT 0.36
  #ifdef LOW
    #define TRAIL_WET 0.34          // (no puddles on the low level: the whole trail is darker instead)
  #else
    #define TRAIL_WET 0.2
  #endif
  float hash1(float n){ return fract(sin(n * 127.1) * 43758.5453); }

  // crop / pasture colour of a field, with its row pattern (the rows fade out with distance: they cannot be drawn by far tiles)
  vec3 fieldColor(float fid, vec2 P, vec4 nLo, vec4 nMid, float near){
    float h1 = hash1(fid), h2 = hash1(fid + 17.0), h3 = hash1(fid + 41.0);
    float ang = h2 * 3.14159;
    vec2 dir = vec2(cos(ang), sin(ang));
    float across = dot(P, dir), alongDir = dot(P, vec2(-dir.y, dir.x));
    vec3 c; float rows = 0.0, rowAmp = 0.0, spacing = 1.0;
    if (h1 < 0.30) { c = vec3(0.42, 0.54, 0.24); rowAmp = 0.05; spacing = 6.0; }                       // pasture, mown stripes
    else if (h1 < 0.46) { c = vec3(0.50, 0.58, 0.27); rowAmp = 0.045; spacing = 2.3; }                 // meadow: rough grass, not a mown lawn
    else if (h1 < 0.60) { c = vec3(0.71, 0.61, 0.38); rowAmp = 0.10; spacing = 0.8; }                  // ripe wheat
    else if (h1 < 0.70) { c = vec3(0.62, 0.60, 0.35); rowAmp = 0.09; spacing = 0.75; }                 // barley
    else if (h1 < 0.80) { c = vec3(0.47, 0.36, 0.25); rowAmp = 0.17; spacing = 1.1; }                  // ploughed
    else if (h1 < 0.90) { c = vec3(0.33, 0.50, 0.2); rowAmp = 0.12; spacing = 0.75; }                  // maize / green crop
    else { c = vec3(0.34, 0.5, 0.26); rowAmp = 0.05; spacing = 4.0; }                                  // clover
    c *= 0.93 + 0.14 * h3 + (nLo.g - 0.5) * 0.1;
    float s = sin(across * 6.2832 / spacing);
    c *= 1.0 + rowAmp * 0.6 * s * near;
    // a slightly darker headland along the field, from the noise
    c *= 0.97 + 0.06 * nMid.r;
    return c;
  }

  // large, slow tone changes inside a material: a second look at its texture, on the low and medium levels the noise that is there already
  #ifdef LOW
    #define TONE(tex, uv, low) (low)
  #else
    #define TONE(tex, uv, low) (uFineTone ? texture2D(tex, uv) : low)
  #endif
  void main(){
    vec3 N = normalize(vNormal);
    vec2 P = vWorld.xz;
    vec2 mapUv = clamp(P / uWorldSize, 0.0, 1.0);
    vec4 mk = texture2D(uMapCanopy, mapUv);         // canopy cover, canopy height, wetness, farmland
    lightCover = mk.r;
    vec4 nLo = texture2D(uNoise, P * 0.0063);
    vec4 nMid = texture2D(uNoise, P * 0.031 + 0.37);
    vec4 nHi = texture2D(uNoise, P * 0.17 + 0.71);
    vec4 mc = texture2D(uMapCover, clamp((P + (nHi.rg - 0.5) * 2.6) / uWorldSize, 0.0, 1.0));          // grass, built, water, rock (the lookup is warped: roads and meadows end in a ragged verge, not in map cells)
    float near = 1.0 - smoothstep(180.0, 700.0, vDist);           // detail fades with distance (the fog takes over)
    float rowNear = (1.0 - smoothstep(25.0, 140.0, vDist)) * 0.45;      // crop rows are a hint, not a corduroy carpet
    #ifdef LOW
      vec2 warp = (nLo.rg - 0.5) * 2.0;
    #else
      vec2 warp = (nLo.rg - 0.5) * 2.4 + (nMid.gb - 0.5) * 0.9;
    #endif
    vec2 Q = P + warp;

    // detail normal: painterly bumps
    #ifndef LOW
      vec2 dn = texture2D(uNoise, P * 0.42).gb - 0.5;
      N = normalize(N + vec3(dn.x, 0.0, dn.y) * 0.34 * near);
    #endif

    // ---- materials
    // steep ground is painted from the side it faces (from above the picture would run down it in long streaks)
    float sideK = smoothstep(0.24, 0.44, 1.0 - N.y);
    #ifdef LOW
      sideK = 0.0;
    #endif
    vec3 sideN = abs(vNormal);
    vec2 sideU = vec2(sideN.x > sideN.z ? vWorld.z : vWorld.x, vWorld.y) + warp * 0.3;
    // leaf litter in the size of real beech leaves, two layers turned against each other (no visible repeat), greyer and pinker than the paint
    #ifdef LOW
      // one layer only: pushed about by the noise that is there already, and softer far off, or its repeat stands in rows
      vec3 litter = texture2D(uLitter, Q * 0.78 + (nHi.rb - 0.5) * 0.16, 2.2 * smoothstep(6.0, 30.0, vDist)).rgb;
    #else
      vec3 litter = texture2D(uLitter, Q * 0.78).rgb;
      litter = mix(litter, texture2D(uLitter, vec2(Q.x * 0.8 - Q.y * 0.6, Q.x * 0.6 + Q.y * 0.8) * 0.61).rgb, smoothstep(0.42, 0.58, nHi.g));
      if (sideK > 0.0) litter = mix(litter, texture2D(uLitter, sideU * 0.7).rgb, sideK);
    #endif
    litter = mix(vec3(dot(litter, vec3(0.3, 0.59, 0.11))), litter, 0.6) * vec3(1.06, 1.0, 0.98);
    litter *= 0.72 + 0.62 * TONE(uLitter, Q * 0.047, nMid).r;
    litter = mix(litter, litter * vec3(1.12, 1.02, 0.84), nLo.b * 0.5 * (1.0 - mk.r));  // open ground: warmer
    litter = mix(litter, litter * vec3(1.45, 0.86, 0.46) + vec3(0.07, 0.0, -0.03), uSeason * 0.75 * (0.55 + 0.45 * nMid.g)); // autumn: the floor turns copper
    vec3 mossC = texture2D(uMoss, Q * 0.55).rgb;
    #ifndef LOW
      if (sideK > 0.0) mossC = mix(mossC, texture2D(uMoss, sideU * 0.55).rgb, sideK);
    #endif
    mossC = mix(vec3(dot(mossC, vec3(0.3, 0.59, 0.11))), mossC, 0.72) * vec3(1.0, 0.94, 0.94) * (0.72 + 0.56 * TONE(uMoss, Q * 0.06, nMid).g);
    // the trail: packed forest earth, damp brown and not sand; the wheels keep the middle bare and dark, leaves and small stones lie towards its edges
    vec3 gritT = texture2D(uDirt, Q * 0.62).rgb, dirtC = gritT;
    dirtC = mix(vec3(dot(dirtC, vec3(0.3, 0.59, 0.11))), dirtC, 0.52) * vec3(1.0, 0.93, 0.87) * (0.76 + 0.48 * nMid.g);
    #ifndef LOW
      vec4 nFine = texture2D(uNoise, P * 0.71 + 0.13);
      float fineK = 1.0 - smoothstep(14.0, 45.0, vDist);
      float worn = smoothstep(0.8, 1.0, vCover);
      dirtC *= 1.0 - 0.1 * worn;
      dirtC = mix(dirtC, litter * 0.95, smoothstep(0.52, 0.66, nHi.b * 0.6 + nMid.a * 0.4 + 0.12 * (1.0 - worn)) * (0.62 - 0.52 * worn));
      float stoneK = smoothstep(0.66, 0.74, nFine.g) * fineK * (0.35 + 0.65 * smoothstep(0.4, 0.65, nHi.r));
      dirtC = mix(dirtC, vec3(0.6, 0.56, 0.5) * (0.7 + 0.6 * nFine.b), stoneK * 0.75);
      // roots across the trail: thin dark ridges with a lit back
      float rootN = nHi.r * 0.75 + nHi.g * 0.25, rootK = (1.0 - smoothstep(0.012, 0.03, abs(rootN - 0.5))) * smoothstep(0.5, 0.62, nMid.b) * mk.r * fineK;
      dirtC = mix(dirtC, vec3(0.3, 0.235, 0.18) * (0.8 + 0.6 * nFine.b), rootK * 0.8);
    #endif
    // meadows: calm large-scale colour (no camouflage), the fields carry their own crop pattern
    vec4 mf = texture2D(uMapField, clamp((P + (nMid.rg - 0.5) * 7.0 + (nHi.gb - 0.5) * 2.4) / uWorldSize, 0.0, 1.0));      // field id / 255, leaf type, hedge, cliff hint (the lookup is warped a few metres, ragged close up: no stair-stepped field borders)
    float fid = floor(mf.r * 255.0 + 0.5);
    vec3 grassC = mix(vec3(0.43, 0.54, 0.25), vec3(0.5, 0.58, 0.27), smoothstep(0.35, 0.7, nLo.g)) * (0.9 + 0.2 * TONE(uMoss, Q * 0.5, nHi).g * near + 0.0);
    if (fid > 0.5) {
      vec3 fc = fieldColor(fid, P, nLo, nMid, rowNear);
      grassC = mix(grassC, mix(fc, vec3(dot(fc, vec3(0.3, 0.59, 0.11))) * vec3(1.02, 1.0, 0.92), 0.2 * uWet), 0.92);      // wet corn is dull
    }
    // blades and clumps: the painted grass gives the meadow its nap; dry straw and darker lush patches in the large
    #ifdef LOW
      float blades = 0.43;
    #else
      float blades = dot(texture2D(uGrassTex, Q * 0.34).rgb, vec3(0.3, 0.59, 0.11));
    #endif
    grassC *= mix(1.0, 0.42 + 1.35 * blades, 1.0 - 0.75 * smoothstep(90.0, 400.0, vDist));
    grassC = mix(grassC, grassC * vec3(1.08, 1.02, 0.84), smoothstep(0.45, 0.7, nMid.b));
    grassC *= vec3(1.0, 0.93, 0.86);
    grassC = mix(grassC, vec3(0.7, 0.62, 0.32), uSeason * 0.25);
    // bare sandstone: the beds of the cliffs (rock-view.js) run on through the slope: grey to ochre, open joints between them, dark water streaks
    vec3 rockC = vec3(0.45);
    bool bare = N.y < 0.87 || mc.a > 0.01 || mf.a > 0.01 || vStream > 0.01;           // (most of the ground has none: do not paint what is not there)
    if (bare)
    {
      vec2 ruv = vec2((sideN.x > sideN.z ? vWorld.z : vWorld.x) * 0.23, vWorld.y * 0.3);
      rockC = texture2D(uRock, ruv).rgb;
      float bedY = vWorld.y * 0.72 + (nLo.r - 0.5) * 1.6 + (nMid.g - 0.5) * 0.5, bedF = fract(bedY);
      rockC = mix(vec3(dot(rockC, vec3(0.3, 0.59, 0.11))), rockC, 0.38) * mix(vec3(1.0, 0.95, 0.86), vec3(0.8, 0.83, 0.84), hash1(floor(bedY) + 3.0)) * (0.8 + 0.3 * nMid.g);
      rockC *= 1.0 - 0.6 * (1.0 - smoothstep(0.02, 0.14, min(bedF, 1.0 - bedF))) * smoothstep(0.35, 0.6, nHi.g);
    #ifndef LOW
        rockC *= 1.0 - 0.34 * smoothstep(0.55, 0.9, texture2D(uNoise, vec2((vWorld.x + vWorld.z) * 0.4, vWorld.y * 0.03)).g);
    #endif
    }

    // ---- weights
    float steep = smoothstep(0.86, 0.60, N.y);                                      // 0 flat .. 1 cliff
    float rockW = clamp(steep + mc.a + mf.a * 0.7 * smoothstep(0.93, 0.75, N.y), 0.0, 1.0);
    float rockMoss = smoothstep(0.35, 0.75, mk.b * 0.9 + mk.r * 0.35 + (nHi.g - 0.5) * 0.9) * 0.85;
    float mossW = clamp(mk.b * 1.3 + (nMid.a - 0.5) * 0.8 - 0.2, 0.0, 1.0);
    mossW = smoothstep(0.45, 0.85, mossW) * 0.85 * (1.0 - smoothstep(0.35, 0.55, steep)) * (1.0 - mc.r);
    float ledgeMoss = smoothstep(0.62, 0.8, N.y) * smoothstep(0.18, 0.4, steep + mc.a) * smoothstep(0.35, 0.7, nHi.r + mk.b * 0.4);
    float grassW = smoothstep(0.35, 0.7, mc.r + (nMid.g - 0.5) * 0.25) * (1.0 - rockW);
    float edgeNoise = (nHi.r - 0.5) * 0.3 + (nMid.r - 0.5) * 0.2;
    float trailW = smoothstep(0.52 + edgeNoise, 0.78 + edgeNoise, vCover);
    float streamW = smoothstep(0.35, 0.8, vStream) * (1.0 - steep * 0.9);           // (a steep wall beside a stream is mossy rock, not gravel: the pool walls of the Schiessentuempel)
    float bankW = smoothstep(0.02, 0.3, vStream) * (1.0 - streamW);

    vec3 albedo = litter;
    albedo = mix(albedo, mossC, mossW * 0.9);
    albedo = mix(albedo, grassC, grassW);
    albedo = mix(albedo, mix(rockC, mossC * vec3(0.78, 0.92, 0.7), rockMoss * (1.0 - steep * 0.55)), rockW);
    albedo = mix(albedo, mossC * vec3(0.9, 1.0, 0.85), clamp(ledgeMoss, 0.0, 1.0) * 0.8 * (1.0 - trailW));
    // seen from afar the forest is its canopy, not its floor
    float farK = smoothstep(uTreeRadius * 0.55, uTreeRadius * 1.5, vDist) * mk.r * (1.0 - rockW * 0.8) * (1.0 - grassW);
    vec3 canopyC = mix(vec3(0.19, 0.31, 0.14), vec3(0.34, 0.46, 0.2), smoothstep(0.3, 0.8, nMid.g * 0.6 + nHi.b * 0.5));
    canopyC = mix(canopyC, vec3(0.36, 0.34, 0.14), smoothstep(0.78, 0.92, nLo.g) * 0.55);
    canopyC = mix(canopyC, mix(vec3(0.82, 0.55, 0.14), vec3(0.62, 0.26, 0.08), nMid.b), uSeason * smoothstep(0.25, 0.6, nLo.b + nHi.g * 0.3) * 0.85);
    albedo = mix(albedo, canopyC * (0.8 + 0.4 * TONE(uMoss, Q * 0.2, nHi).g), farK);
    // villages, yards and roads: gardens and lawns between patches of rolled grit, leaves blown over it and lying thick along the verge
    float builtW = smoothstep(0.4, 0.6, mc.g + (nHi.b - 0.5) * 0.5), grit = dot(gritT, vec3(0.3, 0.59, 0.11));
    vec3 roadC = mix(vec3(grit), gritT, 0.55) * vec3(0.92, 0.86, 0.72) * (0.62 + 0.62 * nMid.g) * (0.8 + 0.4 * nHi.a);
    float verge = 1.0 - smoothstep(0.6, 1.0, mc.g);
    roadC = mix(roadC, litter * 0.92, mk.r * smoothstep(0.54, 0.66, nHi.b * 0.45 + nHi.g * 0.45 + 0.05 + 0.3 * verge) * 0.85);
    roadC = mix(roadC, grassC, max(smoothstep(0.31, 0.43, nMid.g * 0.5 + nLo.b * 0.5), smoothstep(0.985, 0.94, N.y)) * (1.0 - mk.r));      // (banks and slopes are lawn, never grit)
    albedo = mix(albedo, roadC, builtW);
    trailW *= 1.0 - smoothstep(110.0, 260.0, vDist);
    // the line must read two bends ahead at 30 km/h, in the shade of the trees, at dusk and in the rain: trodden earth is paler and greyer than the leaves beside it
    float shadeK = smoothstep(0.2, 0.7, mk.r);
    dirtC = mix(dirtC, vec3(dot(dirtC, vec3(0.3, 0.59, 0.11))) * vec3(1.17, 1.0, 0.8), 0.35 * shadeK);
    albedo *= 1.0 - 0.36 * smoothstep(0.05, 0.4, vCover) * (1.0 - trailW);                 // the banks beside the tread lie in its shade: the line of the trail reads from afar
    albedo = mix(albedo, dirtC * (1.0 - TRAIL_WET * uWet), trailW);
    albedo = mix(albedo, mossC * vec3(0.55, 0.7, 0.55), smoothstep(0.4, 0.8, mc.b));        // mapped ponds: dark wet mud and moss (no blue paint on the slopes)
    // stream channel: dark wet gravel and stones on the bed, mossy banks
    vec3 bedC = mix(dirtC * vec3(0.55, 0.55, 0.5), rockC * 0.62, smoothstep(0.35, 0.7, nHi.g));
    #ifndef LOW
      if (streamW > 0.0) {
        float cobble = texture2D(uNoise, P * 0.36 + 0.4).b;                              // rounded stones on the bed: pale ochre and grey, dark gaps between them
        bedC = mix(bedC * 0.8, mix(vec3(0.4, 0.35, 0.26), vec3(0.3, 0.3, 0.26), nMid.a) * (0.7 + 0.6 * nFine.g), smoothstep(0.42, 0.62, cobble) * 0.8);
      }
    #endif
    albedo = mix(albedo, mossC * vec3(0.85, 1.0, 0.8), bankW * 0.75);
    albedo = mix(albedo, bedC * 0.78, streamW);
    // hedgerows: dense dark green on the marked field borders (the bushes stand on it)
    float hedge = step(0.5, mf.b);
    albedo = mix(albedo, vec3(0.2, 0.33, 0.14) * (0.8 + 0.4 * nHi.g), hedge * 0.55 * near);
    albedo *= 1.0 - 0.28 * uWet * (1.0 - trailW);

    // ---- rain: puddles on the flat ground and the trail (dark, reflecting the sky)
    float puddle = 0.0;
    #ifndef LOW
    if (uWet > 0.0) {
      float pn = texture2D(uNoise, P * 0.21).g * 0.6 + texture2D(uNoise, P * 0.63 + 0.2).b * 0.4;
      puddle = uWet * smoothstep(0.5, 0.66, pn + trailW * 0.1) * smoothstep(0.93, 0.99, N.y) * (0.45 + 0.55 * trailW) * (1.0 - streamW) * (1.0 - rockW) * (1.0 - grassW * 0.93) * near;
      albedo = mix(albedo, albedo * 0.45, puddle);
      N = normalize(mix(N, vec3(0.0, 1.0, 0.0), puddle));
    }
    #endif

    // ---- light: cloud shadows drift over the land, the forest light is in light-glsl.js
    vec2 cw = P * 0.0019 + uWind * uTime * 0.0012;
    float cloudShadow = mix(1.0, smoothstep(0.38, 0.7, texture2D(uNoise, cw).b) * 0.55 + 0.45, uCloud * 0.8);
    #ifdef LOW
      float sunMul = 1.0;
    #else
      float sunMul = cloudShadow;
    #endif
    float shade = 0.8 + 0.2 * smoothstep(0.1, 0.9, N.y);               // (the shade of the leaves and the sun flecks: paintLightW)
    shade *= 1.0 + trailW * TRAIL_LIFT * (0.25 + 0.75 * shadeK);          // (only the light of the shade: where the sun falls on it the trail stays the brown it is)
    vec3 col = paintLightW(albedo, N, sunMul, shade, vWorld);
    // puddle sheen: the sky and the sun in the water
    if (puddle > 0.01) {
      vec3 V = normalize(cameraPosition - vWorld);
      float fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
      col = mix(col, uFogColor * 0.9, puddle * (0.25 + 0.55 * fr));
    }
    col = pow(col, vec3(0.97));
    col = applyFogW(col, vDist, vWorld.y);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createGroundMaterial(THREE, env, textures, worldMaps, worldSize, cheap = false) {
  const uniforms = {
    ...env.uniforms,
    uGrassTex: { value: textures.grass }, uLitter: { value: textures.litter }, uMoss: { value: textures.moss }, uDirt: { value: textures.dirt }, uRock: { value: textures.sandstone },
    uFineTone: { value: true }, uTreeRadius: { value: 150 }, uMapCover: { value: worldMaps.cover }, uMapCanopy: { value: worldMaps.canopy }, uMapField: { value: worldMaps.field },
    uWorldSize: { value: new THREE.Vector2(worldSize.width, worldSize.depth) },
  };
  return new THREE.ShaderMaterial({ uniforms, vertexShader: GROUND_VERTEX, fragmentShader: (cheap ? '#define LOW\n' : '') + GROUND_FRAGMENT, side: THREE.FrontSide });
}
