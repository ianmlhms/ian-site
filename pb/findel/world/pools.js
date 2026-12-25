/* The light that lamps throw on the ground: one map over the airport, red = apron, green = cargo aprons, blue = streets. */
const MAP = { x0: -2100, z0: -1300, w: 4400, d: 2100, nx: 1024, nz: 512 };

export const POOL_GLSL = `uniform sampler2D uPool; uniform vec4 uPoolPower; vec3 poolAt(vec2 p) { vec3 t = texture2D(uPool, (p - vec2(${MAP.x0}.0, ${MAP.z0}.0)) / vec2(${MAP.w}.0, ${MAP.d}.0)).rgb; return (vec3(1.0, 0.86, 0.64) * (t.r * uPoolPower.x + t.g * uPoolPower.y) + vec3(1.0, 0.60, 0.26) * t.b * uPoolPower.z) * uPoolPower.w; }`;

export function createPools(THREE) {
  const data = new Uint8Array(MAP.nx * MAP.nz * 4), texture = new THREE.DataTexture(data, MAP.nx, MAP.nz, THREE.RGBAFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  const uniforms = { uPool: { value: texture }, uPoolPower: { value: new THREE.Vector4(1, 1, 1, 0) } };
  return {
    uniforms, power: uniforms.uPoolPower.value,
    add(x, z, r, channel, power) {
      const sx = MAP.w / MAP.nx, sz = MAP.d / MAP.nz, i0 = Math.max(1, Math.floor((x - r - MAP.x0) / sx)), i1 = Math.min(MAP.nx - 2, Math.ceil((x + r - MAP.x0) / sx)), j0 = Math.max(1, Math.floor((z - r - MAP.z0) / sz)), j1 = Math.min(MAP.nz - 2, Math.ceil((z + r - MAP.z0) / sz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(MAP.x0 + (i + 0.5) * sx - x, MAP.z0 + (j + 0.5) * sz - z) / r; if (d < 1) { const o = (j * MAP.nx + i) * 4 + channel; data[o] = Math.min(255, data[o] + 255 * power * (1 - d * d) ** 2); } }
    },
    done() { texture.needsUpdate = true; }, dispose: () => texture.dispose(),
  };
}
