/* A plain vertex-colour material with the shared painted lighting, for small built things (the bridge railing, signposts). */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const { THREE } = globalThis;
const VERTEX = `
  attribute vec3 color; varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist;
  void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vC = color; vWorld = wp.xyz; vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }
`;
// Painted steel of a big bridge, along `uAxis`: cross beams and plate joints under it, stiffeners on its sides, water marks.
const STEEL = `
  uniform vec2 uAxis;
  float ridge(float a, float every, float wide){ float d = abs(fract(a / every + 0.5) - 0.5) * every, w = fwidth(a); return smoothstep(wide + w, max(0.0, wide - w), d) * (1.0 - smoothstep(every * 0.25, every * 0.6, w)); }
  float cloudy(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
  vec3 plated(vec3 c, vec3 N){
    if (c.r < 2.0 * c.g) return c;
    float along = dot(vWorld.xz, uAxis), across = dot(vWorld.xz, vec2(-uAxis.y, uAxis.x));
    bool under = abs(N.y) > 0.6;
    float rib = under ? max(0.75 * ridge(along, 4.2, 0.16), 0.45 * ridge(across, 1.15, 0.05)) : max(0.6 * ridge(along, 4.2, 0.09), 0.5 * ridge(vWorld.y, 1.7, 0.035));
    float shade = under ? ridge(along - 0.3, 4.2, 0.22) : ridge(along - 0.16, 4.2, 0.10);
    float tone = cloudy(vec2(along * 0.11, (under ? across : vWorld.y) * 0.35)) * 0.6 + cloudy(vec2(along * 0.9, (under ? across * 0.9 : vWorld.y * 0.12))) * 0.4;
    c *= 0.84 + 0.30 * tone;
    c = mix(c, c * vec3(0.62, 0.66, 0.70), 0.55 * shade);
    return c * (1.0 + 0.28 * rib) + vec3(0.02, 0.012, 0.01) * rib;
  }
`;
const FRAGMENT = (steel) => `
  precision highp float; varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist;
  ${PAINT_LIGHT_GLSL}
  ${steel ? STEEL : ''}
  void main(){ vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 own = ${steel ? 'plated(vC, N)' : 'vC'}; vec3 c = paintLightW(snowCoat(own * (1.0 - 0.2 * uWet), N, vWorld), N, mix(1.0, 0.8, uCloud * 0.6), 1.15, vWorld); gl_FragColor = vec4(applyFogW(pow(c, vec3(0.97)), vDist, vWorld.y), 1.0); }
`;
/** `clean`: snow never lies on it (a car that is driven). `axis`: [x, z] along a bridge of painted steel plates. */
export function createSolidMaterial(env, clean = false, axis = null) {
  const material = new THREE.ShaderMaterial({ uniforms: { ...env.uniforms, ...(clean && { uSnow: { value: 0 } }), ...(axis && { uAxis: { value: new THREE.Vector2(...axis).normalize() } }) }, vertexShader: VERTEX, fragmentShader: FRAGMENT(axis), side: THREE.DoubleSide });
  material.userData.casts = !clean;
  return material;
}
