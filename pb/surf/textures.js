/* Painted textures, generated at load (nothing to download): the noise atlas (clouds, foam, caustics), the ripple normal map and the
 * seabed (albedo + height in one RGBA texture the water shader reads to see the reef through the water). */
import { fbmTile, vnoiseTile, clamp, lerp, sstep } from './noise.js';
import { seabedY, coralAt } from './ocean.js';

const THREE = window.THREE;

export const SEA_RECT = Object.freeze({ x: -440, z: -330, w: 980, d: 780 });     // the seabed texture / mesh covers this rectangle
export const SEABED_MIN = -27, SEABED_SPAN = 30;

function dataTexture(data, size, { repeat = true, linearMip = true } = {}) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = linearMip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.generateMipmaps = linearMip;
  tex.needsUpdate = true;
  return tex;
}

/** R: soft clouds (fbm), G: foam detail, B: caustic cells, A: fine noise. All tile. */
export function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const P1 = 6, P2 = 16, P3 = 10, P4 = 32;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size, o = (j * size + i) * 4;
      const r = fbmTile(u * P1, v * P1, P1, 5);
      const g = fbmTile(u * P2 + 3.1, v * P2 + 7.7, P2, 4);
      // caustic cells: a ridged warped noise
      const w = fbmTile(u * P3 + 1.7, v * P3 + 9.2, P3, 3);
      const bb = 1 - Math.abs(vnoiseTile(u * P3 * 1.5 + w * 2.2, v * P3 * 1.5 - w * 1.7, P3 * 1.5) * 2 - 1);
      const a = vnoiseTile(u * P4, v * P4, P4);
      data[o] = clamp(Math.round((r - 0.18) / 0.64 * 255), 0, 255);
      data[o + 1] = clamp(Math.round((g - 0.2) / 0.6 * 255), 0, 255);
      data[o + 2] = clamp(Math.round(bb * 255), 0, 255);
      data[o + 3] = Math.round(a * 255);
    }
  }
  return dataTexture(data, size);
}

/** Small ripples: a tiling normal map from layered noise heights. */
export function makeNormalTexture(size = 256) {
  const h = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    h[j * size + i] = fbmTile(u * 8, v * 8, 8, 4) + 0.5 * fbmTile(u * 24 + 5, v * 24 + 1, 24, 2);
  }
  const data = new Uint8Array(size * size * 4);
  const at = (i, j) => h[((j + size) % size) * size + ((i + size) % size)];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = (at(i + 1, j) - at(i - 1, j)) * 7, dz = (at(i, j + 1) - at(i, j - 1)) * 7;
    const l = Math.hypot(dx, dz, 1), o = (j * size + i) * 4;
    data[o] = Math.round((-dx / l * 0.5 + 0.5) * 255);
    data[o + 1] = Math.round((-dz / l * 0.5 + 0.5) * 255);
    data[o + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    data[o + 3] = 255;
  }
  return dataTexture(data, size);
}

/** The seabed: painted albedo (sand, reef rock, coral, dry beach, grass) in RGB, height in A. */
export function makeSeabedTexture(size = 384) {
  const data = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const z = SEA_RECT.z + (j + 0.5) / size * SEA_RECT.d;
    for (let i = 0; i < size; i++) {
      const x = SEA_RECT.x + (i + 0.5) / size * SEA_RECT.w;
      const y = seabedY(x, z);
      heights[j * size + i] = y;
      const coral = coralAt(x, z);
      const grain = fbmTile(i / size * 40, j / size * 40, 40, 2);
      // sand -> reef rock by height, coral patches on top
      let r = 0.86, g = 0.8, b = 0.62;
      const rock = sstep(-6.5, -3.2, y) * sstep(-0.8, -2.2, y);
      r = lerp(r, 0.6, rock * 0.55); g = lerp(g, 0.56, rock * 0.55); b = lerp(b, 0.46, rock * 0.55);
      const coralCol = grain > 0.52 ? [0.32, 0.36, 0.24] : [0.46, 0.33, 0.3];
      r = lerp(r, coralCol[0], coral); g = lerp(g, coralCol[1], coral); b = lerp(b, coralCol[2], coral);
      const dry = sstep(0.05, 0.6, y);
      r = lerp(r, 0.95, dry); g = lerp(g, 0.88, dry); b = lerp(b, 0.7, dry);
      const grass = sstep(2.6, 4.2, y + (grain - 0.5) * 1.5);
      r = lerp(r, 0.36, grass); g = lerp(g, 0.52, grass); b = lerp(b, 0.24, grass);
      const shade = 0.88 + grain * 0.24;
      const o = (j * size + i) * 4;
      data[o] = clamp(Math.round(r * shade * 255), 0, 255);
      data[o + 1] = clamp(Math.round(g * shade * 255), 0, 255);
      data[o + 2] = clamp(Math.round(b * shade * 255), 0, 255);
      data[o + 3] = clamp(Math.round((y - SEABED_MIN) / SEABED_SPAN * 255), 0, 255);
    }
  }
  const tex = dataTexture(data, size, { repeat: false, linearMip: true });
  return { tex, heights, size };
}

/** A soft round sprite (spray, bubbles, rain). */
export function makeSpriteTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = (i + 0.5) / size * 2 - 1, dy = (j + 0.5) / size * 2 - 1;
    const r = Math.hypot(dx, dy);
    const a = clamp(1 - r, 0, 1);
    const o = (j * size + i) * 4;
    data[o] = data[o + 1] = data[o + 2] = 255;
    data[o + 3] = Math.round(Math.pow(a, 1.6) * 255);
  }
  return dataTexture(data, size, { repeat: false, linearMip: true });
}
