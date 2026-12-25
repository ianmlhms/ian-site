/* Light and air for EVERY built-in material on the page: height fog that glows towards the sun, drifting cloud shadows, wet ground, snow cover and one
 * colour grade. It patches three's shader chunks once, before the first material is compiled, so the world, the planes and the vehicles all sit in the
 * same air without knowing about it. Needs scene.fog (any FogExp2): materials with fog:false stay untouched. */

const PARS = /* glsl */`
uniform vec4 atmA;      // haze per metre, ground fog per metre, height of the ground fog, cloud shadows
uniform vec4 atmSun;    // direction of the light, wet
uniform vec4 atmFog;    // colour of the air, snow
uniform vec4 atmGlow;   // colour of the air towards the sun, clock (s)
uniform vec4 atmView;   // 1 / drawing buffer size, mirror picture on, rain on the ground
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
vec3 atmAir(vec3 dir) { float s = max(dot(dir, atmSun.xyz), 0.0); return mix(atmFog.rgb, atmGlow.rgb, 0.55 * s * s * s + 0.3 * s); }
float atmAmount(vec3 ray) {
  float d = length(ray), dy = ray.y, y0 = max(cameraPosition.y, 0.0), y1 = max(y0 + dy, 0.0);
  float H = atmA.z, layer = abs(dy) < 0.5 ? exp(-y0 / H) * d : H * d / max(abs(dy), 0.5) * abs(exp(-y1 / H) - exp(-y0 / H));
  return 1.0 - exp(-atmA.x * max(d - 260.0, 0.0) - atmA.y * layer);      // clear air near the camera: the apron keeps its contrast
}
vec3 atmApply(vec3 c) { return mix(c, atmAir(normalize(vAtmRay)), atmAmount(vAtmRay)); }
float atmCloud() {
  if (atmA.w <= 0.0) return 1.0;
  vec3 p = cameraPosition + vAtmRay; vec2 q = p.xz - atmSun.xz / max(atmSun.y, 0.25) * p.y + vec2(atmGlow.w * 7.0, atmGlow.w * 3.0);
  float n = texture2D(atmNoise, q * 0.00042).r * 0.7 + texture2D(atmNoise, q * 0.0013 + 0.3).r * 0.3;
  return 1.0 - atmA.w * smoothstep(0.46, 0.66, n);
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
  cover *= mix(1.0, 0.1 + 0.42 * smoothstep(0.25, 0.85, n * 0.75 + m * 0.25), hard);      // the paved ground is swept: only a thin veil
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

let installed = null;
/** Patches the chunks (once per page) and returns the shared uniforms (spread them into an own ShaderMaterial that uses the fog chunks). */
export function installAtmosphere(THREE) {
  if (installed) return installed;
  const u = {
    atmA: { value: new THREE.Vector4(0, 0, 40, 0) }, atmSun: { value: new THREE.Vector4(0, 1, 0, 0) }, atmFog: { value: new THREE.Vector4(0.6, 0.7, 0.8, 0) },
    atmGlow: { value: new THREE.Vector4(0.9, 0.8, 0.7, 0) }, atmView: { value: new THREE.Vector4(1, 1, 0, 0) }, atmNoise: { value: null }, atmPicture: { value: null },
  };
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = FOG_PARS_VERTEX;
  C.fog_vertex = FOG_VERTEX;
  C.fog_pars_fragment = FOG_PARS_FRAGMENT;
  // the air belongs into the light, before the tone curve; a shader of its own without the tone chunk still gets it at the end
  C.tonemapping_fragment = `#ifdef USE_FOG
#define ATM_DONE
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
