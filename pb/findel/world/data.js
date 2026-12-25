/* Loads the baked files (scripts/findel/bake_world.py): heights, forest, houses, trees, airfield shapes, painted land. */
import { inflateRaw } from '../../fouer/world/inflate.js';

const base = new URL('../data/', import.meta.url);
async function get(name, how) {
  const r = await fetch(new URL(name, base));
  if (!r.ok) throw new Error(`world: ${name} ${r.status}`);
  return r[how]();
}
function undelta(raw, n, q) {
  const out = new Float32Array(n * n), v = new Int32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { v[k] = raw[k] + (i ? v[k - 1] : j ? v[k - n] : 0); out[k] = v[k] * q; }
  return out;
}
/* column-wise Int16 table -> rows of n fields */
const table = (raw, fields) => ({ n: raw.length / fields, get: (row, f) => raw[f * (raw.length / fields) + row] });

export async function loadWorldData(THREE) {
  const texture = (name) => new THREE.TextureLoader().loadAsync(new URL(name, base).href);
  const [json, bin, near, far] = await Promise.all([get('world.json', 'json'), get('world.bin', 'arrayBuffer'), texture('world-land.webp'), texture('world-far.webp')]);
  for (const t of [near, far]) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  const sizes = new Uint32Array(bin.slice(0, 24)), bytes = inflateRaw(new Uint8Array(bin, 26), sizes.reduce((a, b) => a + b, 0));      // 2 bytes of zlib header after the sizes
  let at = 0; const parts = Array.from(sizes, (s) => { const p = new Int16Array(bytes.buffer.slice(bytes.byteOffset + at, bytes.byteOffset + at + s)); at += s; return p; });
  const { nearN, farN } = json.grid;
  return { ...json, land: near, landFar: far, nearH: undelta(parts[0], nearN, 0.1), nearC: undelta(parts[1], nearN, 0.5), farH: undelta(parts[2], farN, 0.5), farC: undelta(parts[3], farN, 1), houses: table(parts[4], 7), trees: table(parts[5], 5) };
}
