/* Light and air for EVERY built-in material on the page: height fog that glows towards the sun, drifting cloud shadows, wet ground, snow cover and one
 * colour grade. It patches three's shader chunks once, before the first material is compiled, so the world, the planes and the vehicles all sit in the
 * same air without knowing about it. Needs scene.fog (any FogExp2): materials with fog:false stay untouched. */

const PARS = /* glsl */`
uniform vec4 atmA;      // haze per metre, ground fog per metre, height of the ground fog, cloud shadows
uniform vec4 atmSun;    // direction of the light, wet
uniform vec4 atmFog;    // colour of the air, snow
uniform vec4 atmGlow;   // colour of the air towards the sun, clock (s)
uniform vec4 atmView;   // 1 / drawing buffer size, mirror picture on, rain on the ground
uniform vec4 atmMood;   // night, fog, snow, actor extras (off on the lowest step)
uniform sampler2D atmNoise;
varying vec3 vAtmRay;`;

const FOG_PARS_VERTEX = `#ifdef USE_FOG
varying float vFogDepth; varying vec3 vAtmRay;
#endif`;
const FOG_VERTEX = `#ifdef USE_FOG
vFogDepth = -mvPosition.z; vAtmRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
const FOG_PARS_FRAGMENT = `#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear; uniform float fogFar;
#endif
${PARS}
vec3 atmAir(vec3 dir, float valleyMix) {
  float s = max(dot(dir, atmSun.xyz), 1e-4);
  // Subtle Rayleigh cool shift away from sun, warm Mie forward scatter towards sun
  vec3 cool = atmFog.rgb * mix(vec3(0.95, 0.98, 1.05), vec3(1.0), s);
  vec3 farAir = mix(cool, atmGlow.rgb, 0.48 * s * s * s + 0.26 * s + 0.14 * pow(s, 8.0));
  vec3 lowMist = mix(atmFog.rgb * 1.04, atmGlow.rgb, 0.32 * s * s + 0.16 * s);
  return mix(farAir, lowMist, clamp(valleyMix, 0.0, 0.85));
}
vec3 atmAir(vec3 dir) { return atmAir(dir, 0.0); }
vec2 atmLayers(vec3 ray) {
  float d = length(ray), dy = ray.y;
  // Layer 1: weather ground fog anchored at airfield level (y = 0)
  float y0 = max(cameraPosition.y, 0.0), y1 = max(cameraPosition.y + dy, 0.0);
  float H = max(atmA.z, 12.0);
  float lowInt = abs(dy) < 0.5 ? exp(-y0 / H) * d : H * d / max(abs(dy), 0.5) * abs(exp(-y1 / H) - exp(-y0 / H));
  // Layer 2: gentle valley mist pooling in hollows below the Findel plateau (y < 0), visible from 200-600 m height
  float vy0 = max(cameraPosition.y + 48.0, 0.0), vy1 = max(cameraPosition.y + dy + 48.0, 0.0), vH = 48.0;
  float vInt = abs(dy) < 0.5 ? exp(-vy0 / vH) * d : vH * d / max(abs(dy), 0.5) * abs(exp(-vy1 / vH) - exp(-vy0 / vH));
  float valleyDepth = smoothstep(20.0, -55.0, cameraPosition.y + dy);
  float valleyTau = (atmA.y * lowInt) + (0.00018 * vInt * smoothstep(600.0, 2400.0, d) * (0.30 + 0.70 * valleyDepth));
  // Layer 3: aerial distance haze + soft far-horizon blend so terrain at 12-15 km dissolves seamlessly into the sky
  float farDist = max(d - 260.0, 0.0);
  float horizonFade = smoothstep(5500.0, 14200.0, d);
  float farTau = atmA.x * farDist + horizonFade * horizonFade * 2.2;
  // fog and snowfall lie thinner over the airport than behind it, so the planes stay readable
  vec3 p = cameraPosition + ray;
  float away = smoothstep(0.0, 1400.0, length(max(abs(p.xz - vec2(0.0, -290.0)) - vec2(2100.0, 420.0), 0.0)));
  float thin = mix(1.0, mix(0.28, 1.0, away), max(atmMood.y, atmMood.z));
  valleyTau *= thin; farTau *= thin;
  float total = 1.0 - exp(-(farTau + valleyTau));
  float valleyShare = valleyTau / max(farTau + valleyTau, 1e-4);
  return vec2(total, valleyShare);
}
float atmAmount(vec3 ray) { return atmLayers(ray).x; }
vec3 atmApply(vec3 c) {
  vec2 layers = atmLayers(vAtmRay);
  #ifdef ATM_ACTOR
  layers.x *= 0.45;      // planes, vehicles and people cut through the haze a little
  #endif
  return mix(c, atmAir(normalize(vAtmRay), layers.y), layers.x);
}
float atmCloud() {
  if (atmA.w <= 0.0) return 1.0;
  vec3 p = cameraPosition + vAtmRay; vec2 q = p.xz - atmSun.xz / max(atmSun.y, 0.25) * p.y + vec2(atmGlow.w * 6.0, atmGlow.w * 2.4);
  vec2 qr = mat2(0.80, 0.60, -0.60, 0.80) * q;
  float n = texture2D(atmNoise, q * 0.00038).r * 0.65 + texture2D(atmNoise, qr * 0.00105 + 0.3).r * 0.35;
  return 1.0 - atmA.w * smoothstep(0.45, 0.68, n);
}
#endif`;

/* wet and snow change the paint and the gloss of a surface before the lights are worked out */
const SURFACE = (gloss) => `
#if defined(USE_FOG) && !defined(ATM_ACTOR)
float atmMirror = 0.0;
if (atmSun.w + atmFog.w > 0.001) {
  vec3 atmN = inverseTransformDirection(normal, viewMatrix), atmP = cameraPosition + vAtmRay;
  float up = smoothstep(0.55, 0.9, atmN.y), low = 1.0 - smoothstep(0.7, 1.4, atmP.y), top = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  float green = smoothstep(0.04, 0.2, (diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) / max(top, 0.02));
  float n = texture2D(atmNoise, atmP.xz * 0.011).r, m = texture2D(atmNoise, atmP.xz * 0.073).g;
  float hard = up * low * (1.0 - green), wet = atmSun.w * hard * (1.0 - atmFog.w);
  float pool = smoothstep(0.66, 0.34, n + (m - 0.5) * 0.12);
  diffuseColor.rgb *= 1.0 - wet * (0.38 + 0.2 * pool);
  diffuseColor.rgb *= 1.0 - 0.12 * atmSun.w * green;
  ${gloss ? 'roughnessFactor = mix(roughnessFactor, mix(0.34, 0.07, pool), wet);' : ''}
  atmMirror = wet * mix(0.45, 1.0, pool);
  float cover = atmFog.w * up * smoothstep(0.0, 0.35, atmFog.w * 1.2 - (1.0 - n) * 0.5 + 0.12);
  // the airport's own paving is ploughed: dark and wet-looking between white grass, so runway, taxiways and planes stand out
  float swept = hard * step(abs(atmP.x), 2250.0) * step(-720.0, atmP.z) * step(atmP.z, 140.0);
  diffuseColor.rgb *= 1.0 - 0.45 * atmFog.w * swept;
  cover *= mix(mix(1.0, 0.1 + 0.42 * smoothstep(0.25, 0.85, n * 0.75 + m * 0.25), hard), 0.05 * m, swept);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.95), cover);
  ${gloss ? 'roughnessFactor = mix(roughnessFactor, 0.82, cover);' : ''}
}
#endif
`;

/* the wet apron shows the picture of the planes and buildings, painted once a frame from below the ground (render/mirror.js), broken up a little */
const MIRROR = `
#if defined(USE_FOG) && defined(STANDARD) && !defined(ATM_ACTOR)
if (atmMirror > 0.01 && atmView.z > 0.0) {
  vec3 mp = cameraPosition + vAtmRay; vec2 uv = gl_FragCoord.xy * atmView.xy; uv.x = 1.0 - uv.x;      // (the picture is taken the other way round)
  vec2 wob = vec2(texture2D(atmNoise, mp.xz * 0.09 + atmGlow.w * 0.03).g, texture2D(atmNoise, mp.xz * 0.07 - atmGlow.w * 0.021).a) - 0.5;
  uv += wob * vec2(0.010, 0.03) * (1.0 + atmView.w);
  vec4 r = texture2D(atmPicture, uv) * 0.5 + texture2D(atmPicture, uv + vec2(0.0, 0.006)) * 0.25 + texture2D(atmPicture, uv - vec2(0.0, 0.006)) * 0.25;
  r = clamp(r, vec4(0.0), vec4(6.0, 6.0, 6.0, 1.0));      // lamps add up beyond 1: without the limit the light below turns negative (coloured noise)
  float cosV = clamp(-normalize(vAtmRay).y, 0.0, 1.0), fres = 0.24 + 0.74 * pow(1.0 - cosV, 3.0);
  reflectedLight.directSpecular += r.rgb * atmMirror * fres * atmView.z;
  reflectedLight.indirectSpecular *= 1.0 - r.a * atmMirror * 0.9;
}
#endif
`;

/* highlights roll off softly and keep their hue, shadows lean blue, lights lean warm, colours a touch richer */
const GRADE = `vec3 CustomToneMapping(vec3 color) {
  color *= toneMappingExposure;
  float peak = max(color.r, max(color.g, color.b));
  float to = peak < 0.6 ? peak : 1.0 - 0.16 / (peak - 0.6 + 0.4);
  color *= to / max(peak, 1e-5);
  color = mix(color, vec3(to), 0.55 * smoothstep(1.2, 9.0, peak));
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(mix(vec3(l), color, 1.13), 0.0);
  color = mix(color, color * color * (3.0 - 2.0 * color), 0.16);
  color += vec3(-0.002, 0.001, 0.011) * (1.0 - smoothstep(0.0, 0.35, l));
  color *= mix(vec3(1.0), vec3(1.025, 1.004, 0.965), smoothstep(0.25, 0.9, l));
  return clamp(color, 0.0, 1.0);
}`;

/* planes, vehicles and people: with distance a little more colour and a soft edge light (no outline); at night the light of the apron masts */
const ACTOR = `#if defined(USE_FOG) && defined(ATM_ACTOR) && defined(STANDARD)
if (atmMood.w > 0.5) {
  float atmFar = smoothstep(60.0, 260.0, length(vAtmRay)), murk = max(atmMood.y, atmMood.z);
  vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.0 + atmFar * (0.14 + 0.34 * murk)), 0.0);
  float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0), top = saturate(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  c += rim * atmFar * (0.12 + 0.2 * murk + 0.2 * atmMood.x) * mix(vec3(1.0, 0.92, 0.78), vec3(0.6, 0.74, 1.0), atmMood.x);
  c += diffuseColor.rgb * vec3(1.0, 0.8, 0.55) * atmMood.x * (0.16 + 0.34 * top);
  gl_FragColor.rgb = c;
}
#endif
`;

let installed = null;
/** Patches the chunks (once per page) and returns the shared uniforms (spread them into an own ShaderMaterial that uses the fog chunks). */
export function installAtmosphere(THREE) {
  if (installed) return installed;
  const u = {
    atmA: { value: new THREE.Vector4(0, 0, 40, 0) }, atmSun: { value: new THREE.Vector4(0, 1, 0, 0) }, atmFog: { value: new THREE.Vector4(0.6, 0.7, 0.8, 0) },
    atmGlow: { value: new THREE.Vector4(0.9, 0.8, 0.7, 0) }, atmView: { value: new THREE.Vector4(1, 1, 0, 0) }, atmMood: { value: new THREE.Vector4() }, atmNoise: { value: null }, atmPicture: { value: null },
  };
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = FOG_PARS_VERTEX;
  C.fog_vertex = FOG_VERTEX;
  C.fog_pars_fragment = FOG_PARS_FRAGMENT;
  // the air belongs into the light, before the tone curve; a shader of its own without the tone chunk still gets it at the end
  C.tonemapping_fragment = `#ifdef USE_FOG
#define ATM_DONE
#endif
${ACTOR}#ifdef USE_FOG
gl_FragColor.rgb = atmApply(gl_FragColor.rgb);
#endif
${C.tonemapping_fragment}`;
  C.fog_fragment = `#if defined(USE_FOG) && !defined(ATM_DONE)
gl_FragColor.rgb = atmApply(gl_FragColor.rgb);
#endif`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		#ifdef USE_FOG
		directLight.color *= atmCloud();
		#endif`);
  C.lights_fragment_maps = C.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');      // the hemisphere light is the only soft light, on every quality level
  C.lights_physical_fragment = SURFACE(true) + C.lights_physical_fragment;
  C.lights_lambert_fragment = SURFACE(false) + C.lights_lambert_fragment;
  C.lights_physical_pars_fragment = '#ifdef USE_FOG\nuniform sampler2D atmPicture;\n#endif\n' + C.lights_physical_pars_fragment;
  C.lights_fragment_end += MIRROR;
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, GRADE);
  if (!C.tonemapping_pars_fragment.includes('float peak')) throw new Error('atmosphere: tone mapping chunk not found (another three.js?)');
  // three copies the uniforms for every material: ours stay the same objects, so one write reaches them all
  const clone = THREE.UniformsUtils.clone;
  THREE.UniformsUtils.clone = (src) => { const held = u.atmPicture.value; u.atmPicture.value = null; const copy = clone(src); u.atmPicture.value = held; for (const key in u) if (src[key]) copy[key] = u[key]; return copy; };
  for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms && lib.uniforms.fogColor) Object.assign(lib.uniforms, u);
  installed = u;
  return u;
}
