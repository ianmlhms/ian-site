/* Small things that make it feel alive, each one draw call: soft contact shadows, light glows, puffs (tyre smoke, spray, exhaust) and condensation trails
 * high in the sky. Everything is pooled; nothing is allocated while playing, and every GPU resource has dispose(). */
const SPRITE_PX = 64;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function blobTexture(THREE) {
  const c = document.createElement('canvas'); c.width = c.height = SPRITE_PX; const g = c.getContext('2d'), r = SPRITE_PX / 2, f = g.createRadialGradient(r, r, 0, r, r, r);
  f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(0.45, 'rgba(0,0,0,.72)'); f.addColorStop(0.75, 'rgba(0,0,0,.22)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  return new THREE.CanvasTexture(c);
}

/** begin() / add(x, y, z, length, width, h, strength) / end(): dark soft ovals on the ground */
export function createBlobs(THREE, { scene, max = 160 }) {
  const tex = blobTexture(THREE);
  const material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geometry, material, max); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.count = 0; scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); let n = 0;
  return {
    begin() { n = 0; },
    add(x, y, z, length, width, h) { if (n < max) mesh.setMatrixAt(n++, m.compose(p.set(x, y + 0.06, z), q.setFromAxisAngle(up, -h), s.set(length, 1, width))); },
    end(strength) { mesh.count = n; mesh.visible = n > 0; material.opacity = strength; mesh.instanceMatrix.needsUpdate = true; },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); tex.dispose(); mesh.dispose?.(); },
  };
}

const GLOW_VS = `attribute vec4 tint; attribute float size; uniform float uPx, uGrow; varying vec4 vTint;
#include <fog_pars_vertex>
void main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; gl_Position.z -= 0.0006 * gl_Position.w; vTint = tint;
  float px = size * uGrow * uPx * projectionMatrix[1][1] * 0.5 / max(1.0, -mvPosition.z); gl_PointSize = clamp(px, 3.0, 220.0); vTint.a *= clamp(px / 3.0, 0.25, 1.0);
  #include <fog_vertex>
}`;
const GLOW_FS = `varying vec4 vTint;
#include <common>
#include <fog_pars_fragment>
void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float core = smoothstep(0.22, 0.05, d), halo = pow(1.0 - d, 2.6);
  float keep = 1.0; 
  #ifdef USE_FOG
  keep = 1.0 - atmAmount(vAtmRay) * 0.85;
  #endif
  gl_FragColor = vec4((vTint.rgb * halo * 0.6 + (vTint.rgb * 0.5 + 0.5) * core * 1.4) * vTint.a * keep, 1.0);
  #include <colorspace_fragment>
}`;

/** begin() / add(x, y, z, r, g, b, metres, power) / end(): round lights with a halo */
export function createGlows(THREE, { scene, renderer, air, max = 400 }) {
  const pos = new Float32Array(max * 3), tint = new Float32Array(max * 4), size = new Float32Array(max), geometry = new THREE.BufferGeometry(), buffer = new THREE.Vector2();
  const P = new THREE.BufferAttribute(pos, 3), T = new THREE.BufferAttribute(tint, 4), S = new THREE.BufferAttribute(size, 1); for (const a of [P, T, S]) a.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', P); geometry.setAttribute('tint', T); geometry.setAttribute('size', S);
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...air, uPx: { value: 800 }, uGrow: { value: 1 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, toneMapped: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; points.renderOrder = 12; scene.add(points); let n = 0;
  return {
    points,
    begin() { n = 0; },
    add(x, y, z, r, g, b, metres, power = 1) { if (n >= max || power <= 0.01) return; pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z; tint[n * 4] = r; tint[n * 4 + 1] = g; tint[n * 4 + 2] = b; tint[n * 4 + 3] = power; size[n++] = metres; },
    end(grow) { geometry.setDrawRange(0, n); points.visible = n > 0; P.needsUpdate = T.needsUpdate = S.needsUpdate = true; renderer.getDrawingBufferSize(buffer); uniforms.uPx.value = buffer.y; uniforms.uGrow.value = grow; },
    dispose() { scene.remove(points); geometry.dispose(); material.dispose(); },
  };
}

const PUFF_VS = `attribute vec2 look; attribute float size; uniform float uPx; varying vec2 vLook;
#include <fog_pars_vertex>
void main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; vLook = look; gl_PointSize = clamp(size * uPx * projectionMatrix[1][1] * 0.5 / max(1.0, -mvPosition.z), 0.0, 260.0);
  #include <fog_vertex>
}`;
const PUFF_FS = `uniform vec3 uLight; uniform sampler2D uNoise; varying vec2 vLook;
#include <common>
#include <fog_pars_fragment>
void main() { vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0, n = texture2D(uNoise, gl_PointCoord * 0.35 + vLook.y * 7.0).g; float a = vLook.x * smoothstep(1.0, 0.25, d + (n - 0.5) * 0.7); if (a < 0.01) discard;
  gl_FragColor = vec4(uLight * (0.82 + 0.35 * (0.5 - p.y)) * mix(0.75, 1.05, n), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** emit(x, y, z, vx, vy, vz, size, grow, life, alpha): a soft puff that grows, slows down and fades */
export function createPuffs(THREE, { scene, renderer, env, max = 260 }) {
  const pos = new Float32Array(max * 3), look = new Float32Array(max * 2), size = new Float32Array(max), state = new Float32Array(max * 7), geometry = new THREE.BufferGeometry(), buffer = new THREE.Vector2();
  const P = new THREE.BufferAttribute(pos, 3), L = new THREE.BufferAttribute(look, 2), S = new THREE.BufferAttribute(size, 1); for (const a of [P, L, S]) a.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', P); geometry.setAttribute('look', L); geometry.setAttribute('size', S);
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...env.air, uPx: { value: 800 }, uLight: { value: new THREE.Color() }, uNoise: { value: env.noise } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: PUFF_VS, fragmentShader: PUFF_FS, transparent: true, depthWrite: false, fog: true });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; points.renderOrder = 11; points.visible = false; scene.add(points); let next = 0, alive = 0;
  return {
    emit(x, y, z, vx, vy, vz, s, grow, life, alpha) {
      const i = next; next = (next + 1) % max;
      const p3 = i * 3, p2 = i * 2, o = i * 7;
      pos[p3] = x; pos[p3 + 1] = y; pos[p3 + 2] = z;
      look[p2] = 0; look[p2 + 1] = (i * 0.618) % 1;
      size[i] = s;
      state[o] = vx; state[o + 1] = vy; state[o + 2] = vz; state[o + 3] = grow; state[o + 4] = life; state[o + 5] = life; state[o + 6] = alpha;
      alive = Math.max(alive, 1);
    },
    clear() { state.fill(0); size.fill(0); look.fill(0); alive = 0; points.visible = false; },
    update(dt) {
      if (!alive) { points.visible = false; return; }
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      alive = 0; const drag = Math.exp(-step * 1.6);
      for (let i = 0; i < max; i++) {
        const o = i * 7; if (state[o + 4] <= 0) { if (size[i]) { size[i] = 0; look[i * 2] = 0; } continue; }
        alive++; state[o + 4] -= step; const k = Math.max(0, state[o + 4] / state[o + 5]);
        pos[i * 3] += (state[o] + env.wind.x * 0.4) * step; pos[i * 3 + 1] += state[o + 1] * step; pos[i * 3 + 2] += (state[o + 2] + env.wind.z * 0.4) * step; state[o] *= drag; state[o + 1] *= drag; state[o + 2] *= drag;
        size[i] += state[o + 3] * step; look[i * 2] = state[o + 6] * k * Math.min(1, (1 - k) * 8 + 0.2);
      }
      points.visible = alive > 0; P.needsUpdate = L.needsUpdate = S.needsUpdate = true; renderer.getDrawingBufferSize(buffer); uniforms.uPx.value = buffer.y;
      const h = env.hemi, s = env.sun; uniforms.uLight.value.copy(h.color).multiplyScalar(h.intensity * 0.32); uniforms.uLight.value.r += s.color.r * s.intensity * 0.17; uniforms.uLight.value.g += s.color.g * s.intensity * 0.17; uniforms.uLight.value.b += s.color.b * s.intensity * 0.17;
    },
    dispose() { scene.remove(points); geometry.dispose(); material.dispose(); },
  };
}

const TRAIL_FS = `uniform vec3 uTint; uniform float uK; varying vec2 vUv; uniform sampler2D uNoise;
void main() { float w = mix(0.12, 1.0, vUv.x), d = abs(vUv.y - 0.5) * 2.0 / w, n = texture2D(uNoise, vec2(vUv.x * 5.0, vUv.y * 0.4)).r; float a = uK * smoothstep(1.0, 0.2, d + (n - 0.5) * vUv.x) * smoothstep(0.0, 0.015, vUv.x) * (1.0 - vUv.x) * 0.85; if (a < 0.01) discard; gl_FragColor = vec4(uTint, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Two airliners that cross very high above the airport and draw a white line behind them (only where the sky is open). */
export function createTrails(THREE, { scene, env }) {
  let enabled = true;
  const trails = [[0.4, 26000, 5200, 1], [2.3, 30000, 7400, -1]].map(([dir, span, off, side], i) => {
    const uniforms = { uTint: { value: new THREE.Color() }, uK: { value: 0 }, uNoise: { value: env.noise } };
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2);
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(0.5 - position.x, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }', fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(6500, 1, 110); mesh.rotation.y = -dir; mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
    return { mesh, geometry, material, uniforms, dir, span, off: off * side, t: i * 0.43 + 0.25 };
  });
  return {
    setEnabled(on) { enabled = Boolean(on); if (!enabled) for (const t of trails) t.mesh.visible = false; },
    update(dt) {
      if (!enabled) { for (const t of trails) t.mesh.visible = false; return; }
      const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      const open = (env.weather === 'sun' ? 1 : env.weather === 'clouds' ? 0.4 : 0) * (1 - env.night);
      for (const t of trails) {
        t.uniforms.uK.value += (open - t.uniforms.uK.value) * Math.min(1, step); t.mesh.visible = t.uniforms.uK.value > 0.02; t.t = (t.t + step * 215 / t.span) % 1; if (!t.mesh.visible) continue;
        const s = (t.t - 0.5) * t.span - 3250, c = Math.cos(t.dir), n = Math.sin(t.dir); t.mesh.position.set(c * s - n * t.off, 4300, n * s + c * t.off);
        const u = env.uniforms; t.uniforms.uTint.value.copy(u.uGlow.value).lerp(u.uSunColor.value, 0.22).multiplyScalar(0.9);
      }
    },
    dispose() { for (const t of trails) { scene.remove(t.mesh); t.geometry.dispose(); t.material.dispose(); } },
  };
}
