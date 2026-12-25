/* What every part of the world shares: the switchboard of what is built (slots), small random helpers, the noise picture and shader pieces. */
import { fbmTile, mulberry32 } from '../../surf/noise.js';
export { mulberry32 };
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (t) => { const k = clamp(t); return k * k * (3 - 2 * k); };
export const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/* A slot is one thing that can be there or not (a stand, a pier, a building site). Vertices carry the number of their slot; one tiny texture holds how far
 * each is built (0..1), so the whole airport stays a handful of draw calls. Slot 0 is always there. */
const SLOTS = 192, BUILD_S = 1.6;
export function createSlots(THREE) {
  const data = new Float32Array(SLOTS * 4), goal = new Float32Array(SLOTS), ids = new Map([['', 0]]);
  data[0] = goal[0] = 1;
  const texture = new THREE.DataTexture(data, SLOTS, 1, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true;
  let moving = false;
  return {
    texture, uniform: { value: texture },
    id(name = '') { if (!ids.has(name)) { if (ids.size >= SLOTS) throw new Error('world: too many slots'); ids.set(name, ids.size); } return ids.get(name); },
    names: () => ids.keys(),
    value: (name) => data[(ids.get(name) ?? 0) * 4],
    set(name, on, instant) { const i = ids.get(name); if (!i) return; goal[i] = on ? 1 : 0; if (instant) data[i * 4] = goal[i]; moving = true; },
    update(dt) {
      if (!moving) return;
      moving = false;
      for (let i = 1; i < ids.size; i++) { const v = data[i * 4], g = goal[i]; if (v !== g) { data[i * 4] = g > v ? Math.min(g, v + dt / BUILD_S) : Math.max(g, v - dt / (BUILD_S * 0.4)); moving = true; } }
      texture.needsUpdate = true;
    },
    dispose: () => texture.dispose(),
  };
}

export function noiseTexture(THREE, size = 256) {
  const d = new Uint8Array(size * size * 4), put = (v) => clamp((v - 0.2) / 0.6) * 255;
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    d[o++] = put(fbmTile(u * 5, v * 5, 5, 5)); d[o++] = put(fbmTile(u * 14 + 3, v * 14 + 7, 14, 4)); d[o++] = put(fbmTile(u * 40 + 1, v * 40 + 9, 40, 3)); d[o++] = put(fbmTile(u * 96 + 5, v * 96 + 2, 96, 1));
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); mips(THREE, t, 8); return t;
}
export function mips(THREE, t, aniso = 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; }

/* tree crowns seen from above, tileable: rg = slope of the domes, b = light in the gaps, a = tone of the tree */
export function crownTexture(THREE, size = 256, cells = 15) {
  const d = new Uint8Array(size * size * 4), h = new Float32Array(size * size), tone = new Float32Array(size * size), px = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) px.push([i + 0.15 + 0.7 * hash(i, j), j + 0.15 + 0.7 * hash(i + 99, j), 0.55 + 0.35 * hash(i, j + 77), hash(i + 31, j + 13)]);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size * cells, v = j / size * cells, ci = Math.floor(u), cj = Math.floor(v); let best = -1, bt = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const gx = ci + a, gy = cj + b, p = px[((gy + cells) % cells) * cells + (gx + cells) % cells];
      const dx = u - (p[0] + (gx - (gx + cells) % cells)), dy = v - (p[1] + (gy - (gy + cells) % cells)), k = 1 - (dx * dx + dy * dy) / (p[2] * p[2]); if (k > best) { best = k; bt = p[3]; }
    }
    h[j * size + i] = Math.sqrt(Math.max(0, best)) * (0.8 + 0.4 * bt); tone[j * size + i] = bt;
  }
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++, o += 4) {
    const at = (a, b) => h[((b + size) % size) * size + (a + size) % size];
    d[o] = clamp(0.5 - (at(i + 1, j) - at(i - 1, j)) * 1.6) * 255; d[o + 1] = clamp(0.5 - (at(i, j + 1) - at(i, j - 1)) * 1.6) * 255; d[o + 2] = clamp(at(i, j)) * 255; d[o + 3] = tone[j * size + i] * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); mips(THREE, t, 4); return t;
}

/* Replaces chunks in a built-in material; stays a normal lit material, so shadows, air, wet and snow (env/atmosphere.js) keep working. */
export function patch(material, uniforms, { vertexPars = '', vertex = '', project = '', fragmentPars = '', colour = '', normal = '', rough = '', emissive = '' }, key) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vertexPars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`).replace('#include <project_vertex>', `${project}\n#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${fragmentPars}`).replace('#include <color_fragment>', `#include <color_fragment>\n${colour}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}
export const SLOT_GLSL = 'uniform highp sampler2D uSlots; float slotOf(float id) { return texelFetch(uSlots, ivec2(int(id + 0.5), 0), 0).r; }';
