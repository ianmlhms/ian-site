/* `flood`: the variant of the famous buildings - warm floodlights from the ground at night (attribute aFlood = metres above the foot).
 * A plain vertex-colour material with the shared painted lighting, for small built things (the bridge railing, signposts). */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const THREE = window.THREE;
const VERTEX = `
  attribute vec3 color;
  #ifdef FLOOD
    attribute float aFlood; varying float vFlood;
  #endif
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist;
  void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vC = color; vWorld = wp.xyz;
  #ifdef FLOOD
    vFlood = aFlood;
  #endif
  vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const FRAGMENT = `
  precision highp float; varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist;
  #ifdef FLOOD
    varying float vFlood;
  #endif
  ${PAINT_LIGHT_GLSL}
  void main(){ vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 c = paintLightW(vC * (1.0 - 0.2 * uWet), N, mix(1.0, 0.8, uCloud * 0.6), 1.15, vWorld);
  #ifdef FLOOD
    c += vC * vec3(1.0, 0.70, 0.38) * (uNight * (0.30 + 0.75 * exp(-vFlood / 16.0)) * (1.0 - 0.75 * abs(N.y)));
  #endif
  gl_FragColor = vec4(applyFogW(pow(c, vec3(0.97)), vDist, vWorld.y), 1.0); }
`;
export function createSolidMaterial(env, { flood = false } = {}) {
  return new THREE.ShaderMaterial({ defines: flood ? { FLOOD: 1 } : {}, uniforms: { ...env.uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide });
}
