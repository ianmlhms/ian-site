/* The sky dome (gradient, sun, painted clouds that drift, stars at night). Everything reads the shared env uniforms. */
import { SKY_GLSL } from './env.js';

const THREE = window.THREE;

const SKY_VS = /* glsl */`varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FS = /* glsl */`varying vec3 vDir;
#define SMOOTH_SKY
${SKY_GLSL}
void main() { vec3 d = normalize(vDir); vec3 c = skyColor(d); c = mix(c, uFogColor, clamp(uFogDensity * 140.0 - 0.1, 0.0, 0.85) * smoothstep(1.2, 0.0, d.y));
  if (uUnder > 0.5) c = waterHaze(d);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky({ scene, env }) {
  const mat = new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = 4;                  // behind everything, but drawn last: no pixel is painted twice
  scene.add(dome);
  return { dome, update(camera) { dome.position.copy(camera.position); } };
}
