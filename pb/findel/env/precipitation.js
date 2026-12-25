/* Rain and snow: one draw call each, moved in the vertex shader inside a box that travels with the camera (it grows with the height of the camera, so
 * the drops stay readable from the builder view). */
const HEAD = `attribute vec4 seed; uniform vec3 uCenter, uSize, uWindV; uniform float uClock, uAmount, uScale; varying float vA; varying vec2 vQ;
vec3 place(float fall) {
  vec3 p = seed.xyz * uSize + uWindV * uClock * (0.8 + 0.4 * seed.w); p.y -= fall * uClock * (0.8 + 0.4 * seed.w);
  return mod(p - uCenter, uSize) - uSize * 0.5 + uCenter;
}`;
const RAIN_VS = `${HEAD}
void main() {
  vQ = position.xy; vec3 p = place(uSize.y * 0.62);
  vec3 dir = normalize(vec3(uWindV.x, -uSize.y * 0.62, uWindV.z)), side = normalize(cross(dir, p - cameraPosition));
  p += dir * position.y * uScale * (0.7 + 0.6 * seed.w) + side * position.x * uScale * 0.0125;
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  vA = step(seed.w * 0.999, uAmount) * smoothstep(0.5, 0.35, length((p - uCenter) / uSize)) * smoothstep(uSize.x * 0.1, uSize.x * 0.28, -mv.z);
}`;
const RAIN_FS = `uniform vec3 uTint; varying float vA; varying vec2 vQ;
void main() { float a = vA * (1.0 - abs(vQ.x) * 1.6) * smoothstep(-0.5, 0.5, -vQ.y); if (a < 0.01) discard; gl_FragColor = vec4(uTint, a * 0.42);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const SNOW_VS = `${HEAD}
uniform float uPx;
void main() {
  vec3 p = place(uSize.y * 0.085); float w = uClock * (0.7 + seed.w); p.x += sin(w + seed.x * 40.0) * uSize.x * 0.012; p.z += cos(w * 0.8 + seed.y * 40.0) * uSize.x * 0.012;
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; vQ = vec2(0.0);
  gl_PointSize = clamp(uPx * uScale * (0.028 + 0.045 * seed.w * seed.w) / -mv.z, 2.0, uPx * 0.0085);      // small flakes in depth, no blobs
  vA = step(seed.w * 0.999, uAmount) * smoothstep(0.5, 0.4, length((p - uCenter) / uSize)) * smoothstep(uSize.x * 0.08, uSize.x * 0.34, -mv.z);      // hardly any right in front of the camera
}`;
const SNOW_FS = `uniform vec3 uTint; varying float vA;
void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = vA * smoothstep(1.0, 0.25, d); if (a < 0.01) discard; gl_FragColor = vec4(uTint, a * 0.9);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

const COUNT = { low: 700, medium: 1500, high: 2600 };

export function createPrecipitation(THREE, { scene, renderer, quality }) {
  const n = COUNT[quality] || COUNT.medium, seeds = new Float32Array(n * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = (Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1 + (Math.sin(i * 127.1 + 11.7) * 43758.5453 < 0 ? 1 : 0);
  const uniforms = () => ({ uCenter: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector3(80, 60, 80) }, uWindV: { value: new THREE.Vector3() }, uClock: { value: 0 }, uAmount: { value: 0 }, uScale: { value: 1 }, uPx: { value: 800 }, uTint: { value: new THREE.Color(1, 1, 1) } });
  const material = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const quad = new THREE.PlaneGeometry(1, 1), streaks = new THREE.InstancedBufferGeometry();
  streaks.index = quad.index; streaks.setAttribute('position', quad.getAttribute('position')); streaks.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); streaks.instanceCount = n;
  const dots = new THREE.BufferGeometry(); dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); dots.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const rain = new THREE.Mesh(streaks, material(RAIN_VS, RAIN_FS)), snow = new THREE.Points(dots, material(SNOW_VS, SNOW_FS));
  for (const o of [rain, snow]) { o.frustumCulled = false; o.renderOrder = 30; o.visible = false; scene.add(o); }
  const forward = new THREE.Vector3(), buffer = new THREE.Vector2();
  return {
    update(dt, camera, { rain: r, flakes, wind, light }) {
      rain.visible = r > 0.02; snow.visible = flakes > 0.02;
      if (!rain.visible && !snow.visible) return;
      const size = Math.min(150, Math.max(26, camera.position.y * 0.42));
      camera.getWorldDirection(forward); renderer.getDrawingBufferSize(buffer);
      for (const [mesh, amount] of [[rain, r], [snow, flakes]]) {
        const u = mesh.material.uniforms;
        u.uClock.value += dt; u.uAmount.value = amount; u.uSize.value.set(size, size * 0.8, size); u.uScale.value = size * 0.045;
        u.uCenter.value.copy(camera.position).addScaledVector(forward, size * 0.34);
        u.uWindV.value.copy(wind).multiplyScalar(size * (mesh === rain ? 0.012 : 0.005)); u.uTint.value.copy(light); u.uPx.value = buffer.y;
      }
      rain.material.uniforms.uScale.value = size * 0.042;
      snow.material.uniforms.uScale.value = size * 0.16;
    },
    dispose() { for (const o of [rain, snow]) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); } },
  };
}
