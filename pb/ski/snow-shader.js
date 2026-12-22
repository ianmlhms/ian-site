/* The painted ground: snow in gouache light (warm lit side, blue shade, a few soft bands), groomed corduroy along the piste, wind-blown
 * powder off it, grey-brown rock with strata where the mountain is too steep to hold snow, darker snow under the trees, trodden snow in the
 * villages, frozen snow-covered lakes. All colours are ours: no photo or satellite texture anywhere.
 *   aInfo  = (piste, forest, rock, water - built) from the tile builder
 *   aExtra = (groom direction x, z: the nearest piste line; terrain occlusion -1 ridge .. 1 hollow; metres across the piste)
 * Light: sun (N.L, the baked mountain shadows, the near shadow map on Mëttel / Héich) + sky ambient darkened in hollows (the occlusion).
 * Round 5: a fine detail texture bends the light close by (grain, wind crust; env.js createDetailTexture, mipmapped + anisotropic, so it
 * neither shimmers nor blurs), the far grid's normal map lights the distant mountains per pixel (ridges, gullies and faces stay crisp on
 * coarse far tiles), corduroy is faded by its own pixel footprint (no moire), a low-sun sheen and sparkling grains on Mëttel / Héich,
 * craggy rock, a light-blue aerial haze that grows with distance.
 * `cheap` = the Niddreg variant (no sparkle, no shadow map but a painted forest shadow, fewer noise reads; 28 Nov 2026: the sheen
 * on every level, the lake / canopy reads only where there is a lake / canopy). */
import { SHADOW_GLSL, LEG_SHADOW_GLSL } from './shadows.js';
import { HORIZON_GLSL } from './env.js';

const THREE = window.THREE;

/** Same air for snow, streets, trees and villages. World distance keeps the haze fixed while turning the camera.
 * The inversion lies mostly below the eye on high runs, with clearer air above it and warm forward scattering at low sun. */
export const FOG_GLSL = `
  ${HORIZON_GLSL}
  uniform float uFarEnd;
  #ifndef CHEAP
  uniform sampler2D uCloudTex;
  #endif
  vec3 applyFog(vec3 col, vec3 world, float edge){
    vec3 ray = world - cameraPosition;
    float dist = length(ray);
    float toward = clamp(dot(ray, uSunDir) / max(dist, 0.1), 0.0, 1.0);
    float sunward = toward * toward * toward * toward;
    float lowSun = uAir.y * uAir.z;
    vec3 horizon = horizonLight(uFogColor, toward);
    float top = max(uAir.x, cameraPosition.y - 570.0);
    #ifndef CHEAP
    // Héich only. Broad, world-locked scallops, sampled at the same scale on either side of a material boundary.
    if (uAir.w > 1.5 && dist > 180.0 && abs(world.y - top) < 730.0) {
      vec3 wisps = textureLod(uCloudTex, world.xz * 0.00024, 0.0).rgb;
      float layer = (1.0 - smoothstep(450.0, 730.0, abs(world.y - top))) * smoothstep(180.0, 560.0, dist);
      top += dot(wisps.rb - 0.5, vec2(800.0, 260.0)) * layer;
    }
    #endif
    float pool = 1.0 - smoothstep(top - 190.0, top + 280.0, world.y);
    float aloft = smoothstep(100.0, 1250.0, world.y - top);
    float thickness = (0.000105 + lowSun * (0.000035 + 0.000045 * sunward)) * (1.0 - 0.85 * aloft);
    float aerial = 1.0 - exp(-dist * thickness);
    float mist = pool * smoothstep(140.0, 2000.0, dist) * (0.37 + lowSun * 0.3) * (0.8 + 0.1 * uAir.w);
    float veil = 1.0 - (1.0 - aerial * 0.91) * (1.0 - mist);
    // A cool veil against the snow and pale gold in the sun. The weather and the far grid fade to the sky itself.
    vec3 blue = mix(vec3(0.5, 0.65, 0.82), vec3(0.56, 0.6, 0.77), lowSun);
    vec3 air = mix(blue, horizon, clamp(0.1 + 0.26 * aerial + 0.42 * mist + sunward * sunward * 0.33, 0.0, 1.0));
    float extinction = dist * uFogDensity;
    float farEnd = max(edge, smoothstep(uFarEnd * 0.62, uFarEnd * 0.97, dist));
    float weather = max(farEnd, 1.0 - exp(-extinction * extinction));
    return mix(mix(col, air, veil), horizon, weather);
  }`;

/** Shared GLSL (streets round): the light on snow, one source for the ground and for everything painted ON the snow (roads.js): the soft
 *  blue-grey shade and the warm lit side for a surface whose normal's y is nY, ao = -1 ridge .. 1 hollow. `shade` = the raw sky light.
 *  Needs uAmbSky, uAmbGround, uOvercast and uAir (time and weather). */
export const SNOW_LIGHT_GLSL = `
  float snowBand(float x){
    float v = x * 4.0;
    return mix(x, (floor(v) + smoothstep(0.25, 0.75, fract(v))) * 0.25, 0.16);
  }
  void snowLight(float nY, float ao, out vec3 shade, out vec3 shadeC, out vec3 litC){
    float sky = 0.5 + 0.5 * nY;
    shade = mix(uAmbGround, uAmbSky, sky) * (1.0 - 0.32 * max(ao, 0.0) + 0.09 * max(-ao, 0.0));
    // Two paint colours. Diffuse sky fills hollows, turning almost white in fog. Only the sun-facing
    // snow catches the peach light. Keeping blue out of the direct light keeps a sunset from going pink.
    float warm = uAir.y * uAir.z;
    vec3 fill = mix(vec3(0.59, 0.69, 0.835), vec3(0.65, 0.705, 0.815), warm);
    fill = mix(fill, vec3(0.85, 0.885, 0.932), clamp(uOvercast * 1.25, 0.0, 1.0));
    shadeC = fill * (0.84 + 0.16 * nY) * (1.0 - 0.23 * max(ao, 0.0) + 0.09 * max(-ao, 0.0));
    vec3 ivory = mix(vec3(0.997, 0.994, 0.978), vec3(1.01, 0.899, 0.795), warm * warm);
    litC = mix(shadeC, ivory * (1.0 - ao * 0.06), smoothstep(0.06, 0.92, uAir.z));
  }`;

export function createSnowMaterial(env, { cheap = false, treeRadius = 400, forest = null, lodScale = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...env.u, uTreeRadius: { value: treeRadius }, uForestTex: { value: forest ? forest.texture : env.u.uNoise.value },
      uForestSize: { value: new THREE.Vector2(forest ? forest.width : 1, forest ? forest.depth : 1) }, uForestOn: { value: forest ? 1 : 0 },
      uFarFrom: { value: 1200 * lodScale },          // from here the far grid's normal map takes over from the (coarser and coarser) mesh normals
    },
    defines: cheap ? { CHEAP: 1 } : {},
    extensions: { derivatives: true },
    vertexShader: `
      attribute vec4 aInfo; attribute vec4 aExtra;
      varying vec3 vWorld; varying vec3 vNormal; varying vec4 vInfo; varying vec4 vExtra; varying float vDist;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vNormal = normal; vInfo = aInfo; vExtra = aExtra;
        vec4 mv = viewMatrix * w;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      #include <packing>
      uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor; uniform float uFogDensity, uTime, uOvercast, uSnowfall, uTreeRadius, uForestOuter, uShadowOn, uFarNOn, uFarFrom;
      uniform sampler2D uNoise, uShadow, uForestTex, uDetail, uFarN; uniform vec4 uShadowRect; uniform vec2 uForestSize; uniform float uForestOn;
      varying vec3 vWorld; varying vec3 vNormal; varying vec4 vInfo; varying vec4 vExtra; varying float vDist;
      ${cheap ? '' : SHADOW_GLSL + LEG_SHADOW_GLSL}
      ${FOG_GLSL}
      ${SNOW_LIGHT_GLSL}
      void main(){
        vec2 wp = vWorld.xz;
        vec3 V = normalize(cameraPosition - vWorld);
        // ---- the ground normal: the mesh close by, the far grid's normal map (40 m, per pixel) where the tiles get coarse
        vec2 fuv = (wp - uShadowRect.xy) / uShadowRect.zw;
        vec4 fn = texture2D(uFarN, fuv);
        vec3 Nf = vec3(fn.r * 2.0 - 1.0, 0.0, fn.g * 2.0 - 1.0);
        Nf.y = sqrt(max(1.0 - dot(Nf.xz, Nf.xz), 0.03));
        float farMix = uFarNOn * smoothstep(uFarFrom, uFarFrom * 2.0, vDist);
        vec3 N = normalize(mix(normalize(vNormal), Nf, farMix));
        float relief = clamp((fn.b - 0.5) * 2.0, -1.0, 1.0) * farMix;        // > 0 on ridges and edges, < 0 in gullies
        float piste = clamp(vInfo.x, 0.0, 1.0), forest = clamp(vInfo.y, 0.0, 1.0), rockCls = clamp(vInfo.z, 0.0, 1.0);
        float built = clamp(-vInfo.w, 0.0, 1.0), waterSoft = clamp(vInfo.w, 0.0, 1.0), water = smoothstep(0.4, 0.9, waterSoft);
        float occ = vExtra.z;
        float near = 1.0 - smoothstep(25.0, 140.0, vDist);
        vec4 nA = texture2D(uNoise, wp * 0.013);
        vec4 nB = texture2D(uNoise, wp * 0.071 + 0.3);
        vec4 nL = texture2D(uNoise, wp * 0.0021 + 0.7);                  // big soft patches: the snow is never one flat white
        vec4 d1 = texture2D(uDetail, wp * 0.43);                         // grain: 2.3 m repeat
        vec4 d2 = texture2D(uDetail, wp * 0.057 + 0.21);                 // lumps, wind crust, crags: 17.5 m
        vec4 d3 = texture2D(uDetail, wp * 0.0093 + 0.6);                 // big crags and drifts: 107 m (reads from across the valley)
        vec2 fall = N.xz / max(length(N.xz), 1e-3);
        // ---- corduroy: grooves along the nearest piste line (the way the groomer drove), in lanes of one groomer width (~5 m) whose
        //      phase and depth differ a little. Faded by the groove's own footprint on the screen (fwidth of its phase): crisp close by,
        //      a clean even tone where a pixel spans a groove; no moire, no shimmer.
        vec2 acr = vec2(-vExtra.y, vExtra.x);
        float across = vExtra.w;
        float lane = floor(across / 5.2);
        float laneR = fract(sin(lane * 12.9898) * 43758.5453);
        float gp = across * 46.0 + laneR * 1.9 + nA.r * 0.6;
        float gw = fwidth(across) * 46.0;
        #ifdef CHEAP
        // Niddreg (28 Nov 2026): at its lower internal resolution the grooves beat with the pixel grid into a coarse blotchy checker
        // close to the skier: they fade out while a groove still spans ~4 px (Mëttel / Héich: ~2.5 px)
        float aa = clamp(1.0 - gw * 0.62, 0.0, 1.0); aa *= aa * (1.0 - smoothstep(70.0, 160.0, vDist));
        #else
        float aa = clamp(1.0 - gw * 0.4, 0.0, 1.0); aa *= aa * (1.0 - smoothstep(70.0, 160.0, vDist));
        #endif
        float onPiste = smoothstep(0.25, 0.7, piste) * smoothstep(0.55, 0.95, dot(acr, acr));
        float cordS = sin(gp), cordC = cos(gp);
        float cord = cordS * aa * (0.5 + 0.35 * laneR) * onPiste;
        float laneEdge = smoothstep(0.464, 0.497, abs(fract(across / 5.2) - 0.5)) * onPiste * aa;
        // ---- normal detail: corduroy ridges on the piste; grain, lumps and wind ripples (sastrugi: long, along the wind) off it
        vec2 wind = vec2(0.8, 0.6);
        #ifdef CHEAP
        vec4 nW = d2.abgr;                                                   // Niddreg: one noise read less
        #else
        vec4 nW = texture2D(uNoise, vec2(dot(wp, wind) * 0.09, dot(wp, vec2(-wind.y, wind.x)) * 0.022) + 0.1);
        #endif
        float drift = (nB.g - 0.5) * 0.6 + (nW.r - 0.5) * 0.8;
        float nearK = 1.0 - smoothstep(12.0, 80.0, vDist), midK = 1.0 - smoothstep(150.0, 700.0, vDist);
        vec2 grain = (d1.rg - 0.5) * nearK * 0.9 + (d2.rg - 0.5) * midK * 1.1;
        float soft = (1.0 - water) * (1.0 - 0.72 * piste);                    // the groomer irons the piste flat: little grain there
        vec3 Nb = N;
        Nb.xz += acr * cordC * aa * (0.5 + 0.35 * laneR) * onPiste * 0.045
          + fall * drift * 0.17 * (1.0 - piste) * (1.0 - water) * (0.35 + 0.65 * near)
          + grain * soft * (0.16 + 0.04 * uAir.w);
        Nb = normalize(Nb);
        // ---- light
        float nl = dot(Nb, uSunDir);
        float sunVis = mix(1.0, texture2D(uShadow, fuv).r, uShadowOn);                                         // in a ridge's shadow?
        #ifndef CHEAP
        sunVis = min(sunVis, min(sunMapShadow(vWorld, N), legShadow(vWorld)));                                                         // trees, houses, the skier, small ridges
        #else
        // Niddreg (28 Nov 2026): no shadow map, so the woods cast a soft painted shadow: the forest share of the 10 m raster up-sun
        // of this point (two taps on coarser mips = soft), as far as a ~14 m tree's shadow reaches at this sun height
        if (uForestOn > 0.5) {
          float sh = length(uSunDir.xz);
          vec2 sd = uSunDir.xz / max(sh, 1e-3);
          float reach = clamp(14.0 * sh / max(uSunDir.y, 0.12), 6.0, 70.0);
          float upSun = texture2D(uForestTex, (wp + sd * reach * 0.35) / uForestSize, 1.0).r * 0.5 + texture2D(uForestTex, (wp + sd * reach * 0.8) / uForestSize, 1.5).r * 0.5;
          // (only inside the raster's box: beyond it the clamped edge texels would smear into stripes down the far mountains)
          vec2 fBox = min(wp, uForestSize - wp);
          upSun *= smoothstep(reach, reach + 120.0, min(fBox.x, fBox.y));
          sunVis = min(sunVis, 1.0 - 0.6 * smoothstep(0.12, 0.75, upSun) * (1.0 - uOvercast));
        }
        #endif
        float lit = snowBand(smoothstep(-0.06 + (nA.a - 0.5) * 0.12, 0.6, nl) * sunVis);
        float ao = clamp(occ - relief * 0.9, -0.7, 1.0);
        vec3 shade, shadeC, litC;
        snowLight(Nb.y, ao, shade, shadeC, litC);
        vec3 snow = mix(shadeC, litC, lit);
        snow *= 0.948 + 0.062 * nA.b + 0.045 * (nL.r - 0.5);
        // ---- groomed: smooth, compact, a touch greyer-blue than powder, corduroy shading (lit ridges, shaded grooves), lane ridges,
        //      a soft packed edge line
        float edgeLine = smoothstep(0.25, 0.5, piste) * (1.0 - smoothstep(0.5, 0.8, piste));
        vec3 packed = snow * vec3(0.976, 0.987, 1.0) * (1.0 + 0.025 * cord + 0.012 * laneEdge) * (0.99 + 0.03 * (nL.g - 0.5));
        snow = mix(snow, packed, piste);
        snow *= 1.0 - 0.05 * edgeLine;
        // ---- off-piste: wind-scoured crusts (a little greyer) and fresh powder pillows (brighter), small lumps close by
        float crust = smoothstep(0.55, 0.85, nW.g * 0.7 + nB.r * 0.3);
        float off = (1.0 - piste) * (1.0 - water);
        snow *= 1.0 - off * (0.05 * crust - 0.025 * smoothstep(0.4, 0.8, nL.b));
        // Even a fully shaded drift reflects sky from above. Pick out its top and the short broken
        // blue strokes between ridges with the same samples as the normals, softer on a packed trail.
        float brushed = (d2.a - 0.64) * 0.13 * midK + (d1.a - 0.64) * 0.09 * nearK;
        float windEdge = (smoothstep(0.26, 0.67, nW.a + drift * 0.35) - 0.55) * 0.053;
        snow *= 1.0 + vec3(1.0, 0.91, 0.69) * (brushed + windEdge * off * nearK) * (0.52 + 0.48 * off) * (0.75 + 0.125 * uAir.w);
        // ---- under the trees: blue-grey dappled shade, needle litter
        float under = forest * (0.55 + 0.45 * nB.a);
        snow = mix(snow, snow * vec3(0.8, 0.84, 0.92), under * 0.5);
        // ---- villages: trodden, ploughed snow and wet tracks
        snow = mix(snow, snow * vec3(0.9, 0.9, 0.92) * (0.92 + 0.1 * nA.g), built * 0.6);
        // ---- frozen lakes: dead flat, snow drifted in long streaks over grey-blue ice, a few pressure cracks, a darker icy shore
        vec2 wdx = dFdx(wp), wdy = dFdy(wp);                               // the lake, rock and canopy reads only where needed (most of a picture is plain snow)
        if (waterSoft > 0.04) {
          float iceShow = smoothstep(0.44, 0.72, nL.a * 0.6 + textureGrad(uNoise, wp * 0.006 + 0.4, wdx * 0.006, wdy * 0.006).b * 0.4) * smoothstep(0.75, 1.0, waterSoft);
          float crack = 1.0 - smoothstep(0.0, 0.02, abs(textureGrad(uNoise, wp * 0.0045 + 0.2, wdx * 0.0045, wdy * 0.0045).g - 0.5));
          vec3 ice = mix(vec3(0.62, 0.71, 0.8), vec3(0.74, 0.8, 0.87), nB.r) * (shade * 0.75 + uSunColor * lit * 0.45);
          float shore = smoothstep(0.08, 0.35, waterSoft) * (1.0 - smoothstep(0.45, 0.8, waterSoft));
          vec3 lake = mix(snow * vec3(0.94, 0.965, 1.0), ice, iceShow * 0.62);
          lake = mix(lake, lake * vec3(0.8, 0.86, 0.92), crack * 0.35 * aa + shore * 0.5);
          snow = mix(snow, lake, smoothstep(0.05, 0.3, waterSoft));
        }
        // ---- Crags. Two fixed, oblique cuts through the hillside. Across the strata the rock breaks into
        // short shelves. The second sample crosses the first, so gullies never turn into parallel stripes.
        // These replace the old pair of fall-line streak textures, including on Niddreg.
        float slope = 1.0 - N.y;
        vec3 col = snow;
        float rockAmt = 0.0;
        vec3 wgx = dFdx(vWorld), wgy = dFdy(vWorld);
        // flat or groomed snow never shows stone: the noise adds < 0.17 to the slope there
        if (off > 0.01 && (slope > 0.04 || rockCls > 0.1)) {
        float farK = smoothstep(220.0, 2800.0, vDist);
        // Seen from above, the stone's grain runs down a steep face as long smears: there it is laid on from the side.
        vec4 stone = d2, crags = d3;
        float steep = smoothstep(0.24, 0.42, slope);
        if (steep > 0.0) {
          vec2 sN = N.xz * N.xz; float sx = smoothstep(0.35, 0.65, sN.x / max(sN.x + sN.y, 1e-4));
          vec2 pa = vWorld.zy, pb = vWorld.xy;
          stone = mix(stone, mix(textureGrad(uDetail, pb * 0.057 + 0.21, wgx.xy * 0.057, wgy.xy * 0.057), textureGrad(uDetail, pa * 0.057 + 0.21, wgx.zy * 0.057, wgy.zy * 0.057), sx), steep);
          crags = mix(crags, mix(textureGrad(uDetail, pb * 0.0093 + 0.6, wgx.xy * 0.0093, wgy.xy * 0.0093), textureGrad(uDetail, pa * 0.0093 + 0.6, wgx.zy * 0.0093, wgy.zy * 0.0093), sx), steep);
        }
        float crag = mix(stone.a, crags.a, farK);
        float bed = vWorld.y + dot(wp, vec2(0.13, -0.084)) + 19.0 * nL.r + 4.0 * nA.g;
        vec2 axes = mat2(0.81, -0.586, 0.586, 0.81) * wp;
        mat2 turn = mat2(0.81, -0.586, 0.586, 0.81);
        vec2 agx = turn * wgx.xz, agy = turn * wgy.xz;                       // (the coordinates' own gradients: the noise in them is slow)
        float bgx = wgx.y + dot(wgx.xz, vec2(0.13, -0.084)), bgy = wgy.y + dot(wgy.xz, vec2(0.13, -0.084));
        const vec2 S1 = vec2(0.00116, 0.0039), S2 = vec2(0.00287, 0.00093), S3 = vec2(0.0043, 0.016), S4 = vec2(0.0027, 0.0049);
        vec4 strata = textureGrad(uNoise, vec2(axes.x + nL.b * 42.0, bed) * S1, vec2(agx.x, bgx) * S1, vec2(agy.x, bgy) * S1);
        vec4 seams = textureGrad(uNoise, vec2(axes.y - vWorld.y * 0.21, axes.x + vWorld.y + 32.0 * nL.g) * S2,
          vec2(agx.y - wgx.y * 0.21, agx.x + wgx.y) * S2, vec2(agy.y - wgy.y * 0.21, agy.x + wgy.y) * S2);
        float block = dot(seams.rgb - 0.5, vec3(0.49, 0.36, 0.15));
        float cuts = dot(strata.rgb - 0.5, vec3(0.44, 0.39, 0.17));
        float grit = crag - 0.5;
        #ifndef CHEAP
          // Medium picks out the smaller shelves. On high, taper in a second scale of broken stone.
          vec2 crossCut = vec2(axes.y + nA.g * 6.0, bed - wp.x * 0.245);
          vec4 ledges = textureGrad(uNoise, crossCut * S3, vec2(agx.y, bgx - wgx.x * 0.245) * S3, vec2(agy.y, bgy - wgy.x * 0.245) * S3);
          cuts += (ledges.r - 0.5) * 0.29 + (ledges.g - 0.5) * 0.19;
          if (uAir.w > 1.5) {
            grit += (textureGrad(uDetail, vec2(axes.x, bed) * S4, vec2(agx.x, bgx) * S4, vec2(agy.x, bgy) * S4).a - 0.5) * 0.68;
          }
        #endif
        // The 40 m normal grid rounds off real cliffs. Keep rock on those faces at a distance and let
        // snow collect along the crests and on the more level benches. Leave the pistes and lakes clear.
        float ridge = max(relief, 0.0);
        float exposure = slope + block * 0.23 + cuts * 0.095 + grit * 0.083 - ridge * 0.035;
        float threshold = mix(0.302, 0.225, farK);
        float face = smoothstep(threshold - 0.052, threshold + 0.075, exposure);
        float baked = smoothstep(-0.15, 0.15, rockCls - 0.52 + grit * 0.38 + block * 0.53)
          * smoothstep(0.059, 0.17, exposure);
        rockAmt = max(face, baked) * (1.0 - piste) * (1.0 - water);
        // A broken cap follows the upper side of each bed. The displaced rim catches sky light, the seam
        // immediately below it stays blue. Filter the edge by its actual footprint in the picture.
        float layer = cuts + grit * 0.23 - block * 0.25;
        float fw = clamp(fwidth(layer), 0.036, 0.3);
        // A far, steep wall (the Matterhorn from across the valley) reads by its two sides, not by its ledges: fewer snow bands up there.
        float wall = farK * smoothstep(0.3, 0.55, slope);
        float line = mix(0.07, 0.31, smoothstep(0.24, 0.61, slope)) + 0.2 * wall;
        float cap = smoothstep(line - fw, line + fw, layer);
        float runnel = smoothstep(0.14, 0.31, -block - relief * 0.17 + (nL.a - 0.5) * 0.19);
        // Beside the piste the big shapes above are flat patches: snow lies in the small cracks there, the stone gets its grain.
        float close = 1.0 - smoothstep(120.0, 700.0, vDist);
        float dust = smoothstep(0.5, 0.6, stone.g * 0.55 + nA.b * 0.3 + (1.0 - crag) * 0.25) * (1.0 - smoothstep(0.4, 0.75, slope)) * close;
        float cover = clamp(cap + 0.82 * runnel + 0.9 * dust, 0.0, 1.0);
        rockAmt *= 1.0 - cover;
        float rw = max(0.21, fwidth(rockAmt) * 1.18);
        rockAmt = smoothstep(0.45 - rw, 0.45 + rw, rockAmt);
        // Broad planes of slate and warm gneiss with small lit facets. Retain the form even in the shade.
        float plane = block + 0.31 * grit;
        vec3 Nr = normalize(N + vec3(plane, -cuts, -plane * 0.65) * (0.64 - 0.4 * wall) + vec3(crags.r - 0.5, 0.0, crags.g - 0.5) * 0.22);
        float rockLit = snowBand(smoothstep(-0.1, 0.71, dot(Nr, uSunDir)) * sunVis) * uAir.z;
        float chisel = smoothstep(-0.24, 0.24, block * 0.69 + grit * 0.62 - cuts * 0.52);
        float seam = 1.0 - smoothstep(fw, fw + 0.071, abs(layer - line + 0.083));
        vec3 slate = mix(vec3(0.161, 0.205, 0.286), vec3(0.347, 0.384, 0.465), chisel);
        vec3 ochre = mix(vec3(0.404, 0.386, 0.402), vec3(0.757, 0.689, 0.611), chisel);
        vec3 rockCol = mix(slate * (1.0 + uOvercast * 0.31), ochre * mix(vec3(1.0), uSunColor, 0.48), rockLit);
        rockCol *= (1.0 + 0.15 * relief - 0.18 * max(ao, 0.0)) * (1.0 - seam * 0.22 * (1.0 - fw * 3.0));
        rockCol *= 1.0 + close * ((crag - 0.5) * 0.95 + (stone.r - 0.5) * 0.4);
        rockCol *= 1.0 + wall * mix(-0.5, 0.3, rockLit);
        float shoulder = smoothstep(0.11, 0.34, slope) * off;
        vec3 cornice = mix(shadeC, litC, (0.32 + lit * 0.68) * sunVis);
        snow = mix(snow, cornice, cap * shoulder * 0.78);
        snow *= 1.0 + shoulder * (0.1 * ridge + 0.17 * plane - 0.09 * cuts) * (0.68 + uAir.w * 0.16);
        col = mix(snow, rockCol, rockAmt);
        }
        // ---- forests beyond the instanced trees: a dark underlay where the far tree cards stand (forest-far.js draws the trees)
        // (beyond the box the raster's clamped edge texels were smeared outward: dark stripes down the mountains beside the resort;
        //  faded out over the last 120 m inside the box, so no hard line stands at its edge)
        vec2 fEdge = min(wp, uForestSize - wp);
        float fRaster = uForestOn > 0.5 ? texture2D(uForestTex, wp / uForestSize).r * smoothstep(0.0, 120.0, min(fEdge.x, fEdge.y)) : forest;
        float canopy = fRaster * smoothstep(uTreeRadius * 0.7, uTreeRadius * 1.0, vDist) * (1.0 - piste);
        vec3 green = mix(vec3(0.11, 0.17, 0.16), vec3(0.2, 0.25, 0.24), nA.g);
        vec3 canopyCol = green * (shade * 0.75 + uSunColor * smoothstep(-0.2, 0.7, nl) * sunVis * 0.45);
        // beyond the last tree cards the ground itself is the forest (24 Nov, Laax: every far wood was a pale grey stain on the snow)
        float beyond = smoothstep(uForestOuter * 0.7, uForestOuter * 1.02, length(vWorld.xz - cameraPosition.xz));
        // crowns and gaps: two noise sizes (~20 m and ~70 m), the gaps show the snow between the trees
        if (canopy > 0.002) {
          mat2 cr = mat2(0.8, 0.6, -0.6, 0.8);
          float crowns = textureGrad(uNoise, cr * wp * 0.0063 + 0.31, cr * wdx * 0.0063, cr * wdy * 0.0063).g * 0.55 + textureGrad(uNoise, wp * 0.0017 + 0.72, wdx * 0.0017, wdy * 0.0017).b * 0.45;
          vec3 farCol = canopyCol * mix(vec3(0.62, 0.74, 0.68), vec3(1.0), crowns);
          col = mix(col, mix(canopyCol, farCol, beyond), canopy * mix(0.3, mix(0.9, 0.66, smoothstep(0.36, 0.72, crowns)), beyond));
        }
        // sheen: packed and wind-polished snow shines towards a low sun (Niddreg too since 28 Nov 2026: a few ALU, no texture)
        float clearSun = lit * (1.0 - rockAmt) * uAir.z;
        vec3 Hh = normalize(uSunDir + V);
        float ndh = max(dot(Nb, Hh), 0.0);
        float sheen = (pow(ndh, 65.0) * 0.55 + pow(ndh, 12.0) * 0.2) * clearSun * (0.46 + 0.54 * piste);
        col += (1.0 - col) * uSunColor * sheen;
        // The scene target is 8-bit. Roll off the brightest paint before it clips and save white for the crystals.
        vec3 high = max(col - 0.9, 0.0);
        col = min(col, 0.9) + high / (1.0 + high * 6.0);
        #ifndef CHEAP
        // World-locked grains flash as the view crosses their half-vector. Reuse the grain map on Mëttel.
        vec3 facet = normalize(N + vec3(d1.r - 0.5, 0.0, d1.g - 0.5) * 3.2);
        float spark = d1.b * pow(max(dot(facet, Hh), 0.0), 42.0) * 2.4;
        if (uAir.w > 1.5) {
          vec4 fine = texture2D(uDetail, wp * 0.87 + 0.13);
          vec3 flake = normalize(Nb + vec3(fine.r - 0.5, 0.0, fine.g - 0.5) * 4.0);
          spark += fine.b * pow(max(dot(flake, Hh), 0.0), 38.0) * 3.0;
        }
        col += vec3(1.0, 0.99, 0.94) * spark * nearK * clearSun * (0.33 + 0.67 * off) * (1.0 - built);
        #endif
        // round 7 (A): the far grid ends 14 km outside the resort: its last 3.5 km fade into the haze (never a cut edge)
        vec2 er = min(wp - uShadowRect.xy, uShadowRect.xy + uShadowRect.zw - wp);
        float edgeFade = 1.0 - smoothstep(0.0, 3500.0, min(er.x, er.y));
        gl_FragColor = vec4(applyFog(col, vWorld, edgeFade * smoothstep(1500.0, 6000.0, vDist)), 1.0);
      }`,
  });
}
