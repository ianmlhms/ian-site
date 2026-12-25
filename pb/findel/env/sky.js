/* The sky dome: gradient that knows where the sun stands, the painted cloud map (pb/surf/clouds.js: ray-marched once into a round map, a strip of it is
 * renewed every frame), sun, moon, stars with colours, the last band of evening light. A second scene with the same sky is baked into the environment
 * map that glass, metal and wet ground reflect. */
import { SKY_GLSL, SKY_MAP_SCALE } from '../../surf/env.js';

const VS = 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const FS = /* glsl */`varying vec3 vDir;
uniform vec3 uGlowDir, uMoonDir; uniform float uFlash, uAir, uStars; uniform vec4 uFogTint;
#define SMOOTH_SKY
${SKY_GLSL}
vec3 dusk(vec3 dir) {
  float h = max(dir.y, 0.0), side = dot(dir.xz, uGlowDir.xz) / max(1e-4, length(dir.xz) * length(uGlowDir.xz)) * 0.5 + 0.5, sd = max(dot(dir, uGlowDir), 0.0);
  vec3 hor = mix(mix(uAnti, uHorizon, smoothstep(0.05, 0.6, side)), uGlow, smoothstep(0.5, 1.0, side) * exp(-h * 3.2));
  vec3 col = mix(hor, uZenith, 1.0 - exp(-h * (2.6 + 1.6 * smoothstep(0.1, 0.5, uGlowDir.y))));
  return col + uSunColor * (pow(sd, 6.0) * 0.05 + pow(sd, 48.0) * 0.16) * (1.0 - uNight);
}
float star(vec3 d, float n, float keep) {
  vec3 a = abs(d); vec2 p = a.y > a.x && a.y > a.z ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 7.0 : d.xy / a.z + 13.0;
  vec2 g = floor(p * n), f = fract(p * n) - 0.5; float r = hash12(g);
  vec2 o = vec2(hash12(g + 3.1), hash12(g + 9.7)) * 0.7 - 0.35;
  float size = 0.05 + 0.08 * fract(r * 71.0);
  return step(1.0 - keep, r) * smoothstep(size, 0.0, length(f - o)) * (0.65 + 0.35 * sin(uTime * (1.0 + 3.0 * fract(r * 37.0)) + r * 60.0));
}
void main() {
  vec3 d = normalize(vDir); float sd = dot(d, uSunDir);
  vec3 col = dusk(d);
  vec4 c = skyMap(d.xz / (1.0 + max(d.y, 0.0)) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5);
  float clear = 1.0 - c.a;
  if (uStars > 0.01 && d.y > -0.02) {
    float low = smoothstep(0.0, 0.22, d.y);
    vec3 s = vec3(1.0, 0.95, 0.85) * star(d, 70.0, 0.05) * 1.8 + vec3(0.75, 0.86, 1.0) * star(d, 130.0, 0.05) * 0.9;
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.35, -0.6))), 2.0) * 22.0);      // the milky way, faint
    s += vec3(0.05, 0.065, 0.11) * band * (0.5 + textureLod(uCloudTex, d.xz * 1.4, 0.0).r);
    float md = dot(d, uMoonDir), r = acos(clamp(md, -1.0, 1.0)) / 0.022;
    vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    float disc = smoothstep(1.0, 0.94, r), spots = textureLod(uCloudTex, vec2(dot(d, side), d.y) * 9.0, 0.0).r;
    float lit = smoothstep(-0.5, 0.35, dot(d - uMoonDir * md, normalize(side + vec3(0.0, 0.5, 0.0))) / 0.022);
    col = mix(col, vec3(1.9, 1.85, 1.7) * (0.55 + 0.6 * spots) * (0.06 + lit) * uStars, disc * uStars);
    col += (s * low * (1.0 - disc) + vec3(0.32, 0.4, 0.6) * (exp(-r * 0.55) * 0.5 + exp(-r * 0.09) * 0.10)) * uStars;
  }
  col = col * clear + c.rgb * c.rgb * 4.0;
  if (uNight < 0.5 && sd > 0.96) {
    float open = smoothstep(0.75, 0.3, textureLod(uSkyMap, uSunDir.xz / (1.0 + uSunDir.y) * ${SKY_MAP_SCALE.toFixed(3)} + 0.5, 4.5).a);
    col += uSunColor * DISC * (smoothstep(0.99925, 0.9998, sd) * 3.0 * clear * open + pow(sd, 900.0) * 0.45 * mix(0.5, clear, open) + pow(sd, 220.0) * 0.35 * (1.0 - open));
  }
  col += vec3(0.55, 0.62, 0.9) * uFlash * (0.25 + 0.9 * c.a);
  // the air near the horizon is the same air the airfield lies in
  col = mix(col, uFogTint.rgb, clamp(uFogTint.a, 0.0, 1.0) * smoothstep(0.35, -0.02, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(THREE, { scene, renderer, uniforms, reflect }) {
  const dome = (disc) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 40, 20), new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, defines: { DISC: disc }, side: THREE.BackSide, depthWrite: false, fog: false }));
    mesh.frustumCulled = false; mesh.renderOrder = 4;      // drawn after the solid things: no pixel twice
    return mesh;
  };
  const sky = dome('1.0'); sky.name = 'sky';
  scene.add(sky);
  let pmrem = null, room = null, floor = null, current = null;
  if (reflect) {
    pmrem = new THREE.PMREMGenerator(renderer); room = new THREE.Scene();
    const inner = dome('0.25'); room.add(inner); inner.scale.setScalar(0.05);
    floor = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false })); floor.position.y = -2; room.add(floor);
  }
  return {
    dome: sky,
    update(camera) { sky.position.copy(camera.position); },
    /** the reflections of the sky (a few milliseconds: call it now and then) */
    bake(groundColor) {
      if (!reflect) return;
      floor.material.color.copy(groundColor);
      const next = pmrem.fromScene(room, 0, 0.1, 200);
      scene.environment = next.texture;
      if (current) current.dispose();
      current = next;
    },
    dispose() { scene.remove(sky); if (current) current.dispose(); if (pmrem) pmrem.dispose(); },
  };
}
