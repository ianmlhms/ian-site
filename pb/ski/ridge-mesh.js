/* Render detail for the distant skyline. On coarse tiles a single triangle can cut straight across
 * a summit or a col. Split only where the actual height differs enough to see. The original boundary
 * and its skirt stay untouched, so this needs no neighbour data and cannot affect a tile stitch. */
import { QUADTREE } from './config.js';

const N = QUADTREE.cells, S = N + 1, nodes = S * S;
// The far elevation grid is 40 m. Inside that resolution we have the original elevations already.
export const ridgeTile = (step) => step >= 80 && step <= 320;
// Scratch for one synchronous tile build. Each grid point owns the edge to its east and south and
// the centre of its SE cell. Neighbouring cells share every new point on their common edge.
const ids = new Uint16Array(3 * nodes), heights = new Float32Array(3 * nodes);

export function refineRidges(mesh, field) {
  const { step, x0, z0, positions: p, indices: old, vertexCount: base } = mesh;
  if (!ridgeTile(step)) return mesh;
  const error = step * 0.073;
  let count = base;
  ids.fill(0);
  function add(k, h) {
    ids[k] = count++;
    heights[k] = h;
  }
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = j * S + i, y = p[a * 3 + 1], x = x0 + i * step, z = z0 + j * step;
    if (i < N && j && j < N) {
      const h = field.baseHeight(x + step / 2, z);
      if (Math.abs(h - (y + p[(a + 1) * 3 + 1]) / 2) > error) add(a, h);
    }
    if (j < N && i && i < N) {
      const h = field.baseHeight(x, z + step / 2);
      if (Math.abs(h - (y + p[(a + S) * 3 + 1]) / 2) > error) add(a + nodes, h);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * S + i, h = field.baseHeight(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step);
    const k = (j * N + i) * 6;
    const d = old[k + 2], opposite = d === a + 1 ? a + S : a;
    const diagonal = (p[d * 3 + 1] + p[opposite * 3 + 1]) * 0.5;
    if (ids[a] || ids[a + S] || ids[a + nodes] || ids[a + 1 + nodes] || Math.abs(h - diagonal) > error) add(a + 2 * nodes, h);
  }
  if (base === count) return mesh;
  function extend(src, size) {
    const out = new Float32Array(count * size);
    out.set(src.subarray(0, base * size));
    for (let k = 0; k < ids.length; k++) if (ids[k]) {
      const a = (k % nodes) * size, b = a + (k < nodes ? 1 : k < nodes * 2 ? S : S + 1) * size;
      const dst = ids[k] * size;
      for (let c = 0; c < size; c++) out[dst + c] = (src[a + c] + src[b + c]) * 0.5;
      if (src === p) out[dst + 1] = heights[k];
    }
    return out;
  }
  // A centre makes two triangles into four. An edge point splits one triangle on each side.
  const indices = new Uint16Array(old.length + 6 * (count - base));
  let at = 0;
  function side(a, b, mid, centre) {
    indices[at++] = a;
    if (mid) { indices[at++] = mid; indices[at++] = centre; indices[at++] = mid; }
    indices[at++] = b; indices[at++] = centre;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * S + i, centre = ids[a + 2 * nodes];
    if (centre) {
      side(a, a + S, ids[a + nodes], centre);
      side(a + S, a + S + 1, ids[a + S], centre);
      side(a + S + 1, a + 1, ids[a + 1 + nodes], centre);
      side(a + 1, a, ids[a], centre);
    } else {
      const k = (j * N + i) * 6;
      for (let d = 0; d < 6; d++) indices[at++] = old[k + d];
    }
  }
  indices.set(old.subarray(6 * N * N), at);
  return { ...mesh, vertexCount: count, positions: extend(p, 3), normals: extend(mesh.normals, 3),
    info: extend(mesh.info, 4), extra: extend(mesh.extra, 4), indices };
}
