// What the faces of a model are made of, and how much of the open sky each corner sees (campus-material.js draws it).
// Five bytes for a triangle: kind, number, then three corners of sky, or for glass the floor and the ceiling behind it.
import { MAT } from '../../pb/lux-drive/landmark-soup.js';

const CELL = 1, // m
  REACH = 3, // m: what stands further away gives no shade
  FAR = 30, // m: what a side of a face sees when it is not inside a wall
  OFF = 0.03, // m in front of the face
  PLAIN_SKY = 225,
  INWARD = 0.12; // from a corner towards the middle of its face, so that the corner is not inside its neighbour
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

// Directions over a hemisphere, evenly and always the same, weighted by the cosine.
const fan = (n) =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n),
      a = i * 2.39996;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
const NEAR_RAYS = fan(20),
  FAR_RAYS = fan(9);

/** The distance along d to the first triangle, or `limit`. */
function tracer(tris) {
  const cells = new Map(),
    key = (x, y, z) => x * 4194304 + y * 4096 + z;
  const low = [0, 1, 2].map((k) => tris.reduce((m, t) => Math.min(m, t[0][k], t[1][k], t[2][k]), Infinity) - 1);
  tris.forEach((t, n) => {
    const [a, b] = [Math.min, Math.max].map((f) => [0, 1, 2].map((k) => Math.floor((f(t[0][k], t[1][k], t[2][k]) - low[k]) / CELL)));
    for (let x = a[0]; x <= b[0]; x++)
      for (let y = a[1]; y <= b[1]; y++)
        for (let z = a[2]; z <= b[2]; z++) {
          const id = key(x, y, z);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id).push(n);
        }
  });
  const edges = tris.map(([a, b, c]) => [sub(b, a), sub(c, a)]);
  return (from, d, limit) => {
    const at = from.map((v, k) => Math.floor((v - low[k]) / CELL)),
      step = d.map(Math.sign),
      next = d.map((v, k) => (v ? ((at[k] + (v > 0)) * CELL + low[k] - from[k]) / v : Infinity)),
      wide = d.map((v) => (v ? CELL / Math.abs(v) : Infinity));
    let best = limit,
      gone = 0;
    while (gone < best) {
      for (const n of cells.get(key(...at)) || []) {
        const [e, f] = edges[n],
          p = cross(d, f),
          det = dot(e, p);
        if (Math.abs(det) < 1e-9) continue;
        const s = sub(from, tris[n][0]),
          u = dot(s, p) / det;
        if (u < 0 || u > 1) continue;
        const q = cross(s, e),
          v = dot(d, q) / det,
          t = dot(f, q) / det;
        if (v >= 0 && u + v <= 1 && t > 1e-4 && t < best) best = t;
      }
      const k = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
      gone = next[k];
      next[k] += wide[k];
      at[k] += step[k];
    }
    return best;
  };
}

export function surfaceBytes(soup) {
  const corner = (i) => soup.pos.slice(3 * i, 3 * i + 3),
    tris = soup.mats.map((_, n) => [0, 1, 2].map((k) => corner(soup.idx[3 * n + k])));
  const trace = tracer(tris);
  const out = Buffer.alloc(tris.length * 5),
    shared = new Map();
  tris.forEach((t, n) => {
    const mat = soup.mats[n],
      o = 5 * n;
    if (mat.k === MAT.GLASS) {
      out.set([MAT.GLASS, mat.seed, byte((t[0][1] - mat.floor) * 20), byte((mat.ceil - t[0][1]) * 20), 0], o);
      return;
    }
    if (mat.k === MAT.WINDOW) {                                       // which corner of the window each corner is
      out.set([MAT.WINDOW, mat.seed, ...t.map(([x, y, z]) => (Math.hypot(x - mat.left[0], z - mat.left[1]) > 0.01) + 2 * (y > mat.base + 0.01))], o);
      return;
    }
    if (mat.plain) return void out.set([mat.k, n % 251, PLAIN_SKY, PLAIN_SKY, PLAIN_SKY], o);      // the plain buildings have their shadows painted on
    const raw = cross(sub(t[1], t[0]), sub(t[2], t[0])),
      size = Math.hypot(...raw) || 1,
      normal = raw.map((v) => v / size),
      side = Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0],
      u = cross(side, normal),
      ul = Math.hypot(...u),
      U = u.map((v) => v / ul),
      V = cross(normal, U),
      middle = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
    const seen = (from, sign, rays, reach, score) =>
      rays.reduce((sum, [a, b, c]) => {
        const d = [0, 1, 2].map((k) => a * U[k] + b * V[k] + sign * c * normal[k]),
          start = from.map((v, k) => v + sign * OFF * normal[k]);
        return sum + score(trace(start, d, reach));
      }, 0) / rays.length;
    const far = (sign) => seen(middle, sign, FAR_RAYS, FAR, (r) => r);
    const sign = far(1) >= far(-1) ? 1 : -1;
    out.set(mat.k ? [mat.k, mat.seed] : [mat, n % 251], o);
    t.forEach((p, k) => {
      const sky = seen(p.map((v, a) => v + (middle[a] - v) * Math.min(INWARD, 0.25 / Math.hypot(...sub(middle, p)))), sign, NEAR_RAYS, REACH, (r) => (r / REACH) ** 0.7),
        id = [...p.map((v) => Math.round(v * 50)), ...normal.map((v) => Math.round(v * sign * 8))].join();
      if (!shared.has(id)) shared.set(id, { sum: 0, n: 0, at: [] });
      const s = shared.get(id);
      s.sum += sky;
      s.n++;
      s.at.push(o + 2 + k);
    });
  });
  // Faces that meet in one plane have the same shade at their common corners, or their triangles would show.
  for (const s of shared.values()) for (const i of s.at) out[i] = byte((255 * s.sum) / s.n);
  return out;
}
