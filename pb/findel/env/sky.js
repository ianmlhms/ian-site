/* The sky dome: gradient that knows where the sun stands, painted cumulus and high cirrus clouds (clouds.js), sun, moon, stars with colours,
 * and a directional horizon mist band that matches atmosphere.js. A second scene with the same sky is baked into the environment map that glass,
 * metal and wet ground reflect. */
import { CLOUD_GLSL } from './clouds.js';

const VS = 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const FS = /* glsl */`varying vec3 vDir;
uniform vec3 uSunDir, uSunColor, uZenith, uHorizon, uFogColor, uGlow, uAnti, uGlowDir, uMoonDir;
uniform float uFogDensity, uCloudCover, uNight, uTime, uWind, uAmbient, uFlash, uAir, uStars;
uniform vec4 uFogTint;
uniform sampler2D uCloudTex;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

vec3 dusk(vec3 dir) {
  float h = max(dir.y, 0.0);
  float side = dot(dir.xz, uGlowDir.xz) / max(1e-4, length(dir.xz) * length(uGlowDir.xz)) * 0.5 + 0.5;
  float sd = max(dot(dir, uGlowDir), 0.0);
  vec3 hor = mix(mix(uAnti, uHorizon, smoothstep(0.05, 0.6, side)), uGlow, smoothstep(0.45, 1.0, side) * exp(-h * 3.0));
  vec3 col = mix(hor, uZenith, 1.0 - exp(-h * (2.6 + 1.6 * smoothstep(0.1, 0.5, uGlowDir.y))));
  col = mix(col, hor * 0.92, smoothstep(0.0, -0.25, dir.y));
  return col + uSunColor * (pow(sd, 6.0) * 0.05 + pow(sd, 48.0) * 0.16) * (1.0 - uNight);
}

// Horizon haze colour matching atmosphere.js atmAir(dir) so far terrain melts seamlessly into the sky
vec3 horizonHaze(vec3 dir) {
  float s = max(dot(dir, uSunDir), 1e-4);
  vec3 cool = uFogTint.rgb * mix(vec3(0.95, 0.98, 1.05), vec3(1.0), s);
  return mix(cool, uGlow, 0.48 * s * s * s + 0.26 * s + 0.14 * pow(s, 8.0));
}

${CLOUD_GLSL}

float star(vec3 d, float n, float keep) {
  vec3 a = abs(d); vec2 p = a.y > a.x && a.y > a.z ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 7.0 : d.xy / a.z + 13.0;
  vec2 g = floor(p * n), f = fract(p * n) - 0.5; float r = hash12(g);
  vec2 o = vec2(hash12(g + 3.1), hash12(g + 9.7)) * 0.7 - 0.35;
  float size = 0.05 + 0.08 * fract(r * 71.0);
  return step(1.0 - keep, r) * smoothstep(size, 0.0, length(f - o)) * (0.65 + 0.35 * sin(uTime * (1.0 + 3.0 * fract(r * 37.0)) + r * 60.0));
}

void main() {
  vec3 d = normalize(vDir);
  float sd = dot(d, uSunDir);
  vec3 col = dusk(d);
  vec3 hazeCol = horizonHaze(d);
  vec4 c = paintClouds(d, col, hazeCol);
  float clear = 1.0 - c.a;

  if (uStars > 0.01 && d.y > -0.02) {
    float low = smoothstep(0.0, 0.22, d.y);
    vec3 s = vec3(1.0, 0.95, 0.85) * star(d, 70.0, 0.05) * 1.8 + vec3(0.75, 0.86, 1.0) * star(d, 130.0, 0.05) * 0.9;
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.35, -0.6))), 2.0) * 22.0);      // the milky way, faint
    s += vec3(0.05, 0.065, 0.11) * band * (0.5 + texture2D(uCloudTex, d.xz * 1.4).r);
    float md = dot(d, uMoonDir), r = acos(clamp(md, -1.0, 1.0)) / 0.022;
    vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    float disc = smoothstep(1.0, 0.94, r), spots = texture2D(uCloudTex, vec2(dot(d, side), d.y) * 9.0).r;
    float lit = smoothstep(-0.5, 0.35, dot(d - uMoonDir * md, normalize(side + vec3(0.0, 0.5, 0.0))) / 0.022);
    col = mix(col, vec3(1.9, 1.85, 1.7) * (0.55 + 0.6 * spots) * (0.06 + lit) * uStars, disc * uStars);
    col += (s * low * (1.0 - disc) + vec3(0.32, 0.4, 0.6) * (exp(-r * 0.55) * 0.5 + exp(-r * 0.09) * 0.10)) * uStars;
  }

  col = col * clear + c.rgb;

  if (uNight < 0.5 && sd > 0.96) {
    float open = smoothstep(0.75, 0.25, cloudOcclusion(uSunDir));
    col += uSunColor * DISC * (smoothstep(0.99925, 0.9998, sd) * 3.0 * clear * open + pow(sd, 900.0) * 0.45 * mix(0.5, clear, open) + pow(sd, 220.0) * 0.35 * (1.0 - open));
  }

  col += vec3(0.45, 0.54, 0.85) * uFlash * (0.18 + 0.55 * c.a);
  // Layered directional horizon haze matching the terrain air
  float lowBand = smoothstep(0.26, -0.02, d.y);
  float mistCore = smoothstep(0.07, -0.02, d.y);
  col = mix(col, hazeCol, clamp(uFogTint.a * (0.55 * lowBand + 0.45 * mistCore), 0.0, 0.98));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SEG = { low: [24, 12], medium: [32, 16], high: [36, 18] };

export function createSky(THREE, { scene, renderer, uniforms, reflect, quality = 'medium' }) {
  const [ws, hs] = SEG[quality] || SEG.medium;
  const baseDefs = quality === 'low' ? { CLOUDS_LOW: 1 } : {};
  const dome = (disc) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1000, ws, hs),
      new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, defines: { ...baseDefs, DISC: disc }, side: THREE.BackSide, depthWrite: false, fog: false })
    );
    mesh.frustumCulled = false; mesh.renderOrder = 4;      // drawn after the solid things: no pixel twice
    return mesh;
  };
  const sky = dome('1.0'); sky.name = 'sky';
  scene.add(sky);
  let pmrem = null, room = null, floor = null, current = null, inner = null;
  if (reflect) {
    pmrem = new THREE.PMREMGenerator(renderer); room = new THREE.Scene();
    inner = dome('0.25'); room.add(inner); inner.scale.setScalar(0.05);
    floor = new THREE.Mesh(new THREE.CircleGeometry(49, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false })); floor.position.y = -2; room.add(floor);
  }
  return {
    dome: sky,
    update(camera) { sky.position.copy(camera.position); },
    quality(q) {
      const low = q === 'low';
      for (const m of [sky, inner]) if (m) {
        const had = !!m.material.defines.CLOUDS_LOW;
        if (had !== low) { if (low) m.material.defines.CLOUDS_LOW = 1; else delete m.material.defines.CLOUDS_LOW; m.material.needsUpdate = true; }
      }
    },
    /** the reflections of the sky (a few milliseconds: call it now and then) */
    bake(groundColor) {
      if (!reflect) return;
      floor.material.color.copy(groundColor);
      const next = pmrem.fromScene(room, 0, 0.1, 200);
      scene.environment = next.texture;
      if (current) current.dispose();
      current = next;
    },
    dispose() {
      scene.remove(sky); sky.geometry.dispose(); sky.material.dispose();
      if (inner) { inner.geometry.dispose(); inner.material.dispose(); }
      if (floor) { floor.geometry.dispose(); floor.material.dispose(); }
      if (current) current.dispose(); if (pmrem) pmrem.dispose();
    },
  };
}
