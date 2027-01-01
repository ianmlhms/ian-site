/* What the wheels and the body can touch: the land (a grid), the roads (triangles), the solids (walls, boxes) and the water. Core. */
import { clamp, dcos, dsin, len } from './dmath.js';
import { MAT } from './worlds.js';

const CELL = 8;
const BODY = 1.1;                      // m a solid reaches beyond itself in the cells: the radius of the car's circles and a little

/** Numbers sorted into square cells of the whole map. */
function createCells(x0, z0, w, d) {
  const nx = Math.ceil(w / CELL) + 1, nz = Math.ceil(d / CELL) + 1, lists = new Array(nx * nz);
  return {
    add(ax, az, bx, bz, id) {
      const i0 = clamp(Math.floor((ax - x0) / CELL), 0, nx - 1), i1 = clamp(Math.floor((bx - x0) / CELL), 0, nx - 1);
      const k0 = clamp(Math.floor((az - z0) / CELL), 0, nz - 1), k1 = clamp(Math.floor((bz - z0) / CELL), 0, nz - 1);
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const c = k * nx + i; if (lists[c]) lists[c].push(id); else lists[c] = [id]; }
    },
    at(x, z) {
      const i = Math.floor((x - x0) / CELL), k = Math.floor((z - z0) / CELL);
      return i < 0 || k < 0 || i >= nx || k >= nz ? undefined : lists[k * nx + i];
    },
  };
}

export function createSurface({ x0, z0, cols, rows, cell, heights, ponds, sea }) {
  const w = (cols - 1) * cell, d = (rows - 1) * cell;
  const triCells = createCells(x0, z0, w, d), solidCells = createCells(x0, z0, w, d);
  const tris = [], solids = [];
  const s = {
    x0, z0, cols, rows, cell, heights, ponds, sea, solids,
    h: 0, nx: 0, ny: 1, nz: 0, mat: 0,

    /** A triangle of road; only its upper side can be driven. */
    tri(a, b, c, mat) {
      let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx;
      const l = Math.sqrt(px * px + py * py + pz * pz);
      if (l < 1e-9 || Math.abs(py) < 1e-9) return;
      const up = py < 0 ? -1 : 1; px *= up / l; py *= up / l; pz *= up / l;
      // three edges as half planes, positive inside, in metres
      const edge = (p, q, r) => { let ex = -(q[2] - p[2]), ez = q[0] - p[0]; const m = len(ex, ez) || 1; ex /= m; ez /= m; let e = -(ex * p[0] + ez * p[2]); if (ex * r[0] + ez * r[2] + e < 0) { ex = -ex; ez = -ez; e = -e; } return [ex, ez, e]; };
      triCells.add(Math.min(a[0], b[0], c[0]) - 0.01, Math.min(a[2], b[2], c[2]) - 0.01, Math.max(a[0], b[0], c[0]) + 0.01, Math.max(a[2], b[2], c[2]) + 0.01, tris.length);
      const [e1, e2, e3] = [edge(a, b, c), edge(b, c, a), edge(c, a, b)];
      tris.push({ nx: px, ny: py, nz: pz, a: -px / py, b: -pz / py, c: a[1] + (px * a[0] + pz * a[2]) / py, e1x: e1[0], e1z: e1[1], e1: e1[2], e2x: e2[0], e2z: e2[1], e2: e2[2], e3x: e3[0], e3z: e3[1], e3: e3[2], mat });
    },
    /** A wall, rail or trunk: a line with a radius. */
    bar(ax, az, bx, bz, r, low, high, soft = 0) {
      const e = r + BODY;
      solidCells.add(Math.min(ax, bx) - e, Math.min(az, bz) - e, Math.max(ax, bx) + e, Math.max(az, bz) + e, solids.length);
      solids.push({ bar: true, ax, az, dx: bx - ax, dz: bz - az, l2: (bx - ax) * (bx - ax) + (bz - az) * (bz - az), r, low, high, soft });
    },
    /** A turned box: half length along its yaw, half width across. */
    box(x, z, yaw, hl, hw, low, high) {
      const c = dcos(yaw), q = dsin(yaw), ex = Math.abs(c) * hl + Math.abs(q) * hw + BODY, ez = Math.abs(q) * hl + Math.abs(c) * hw + BODY;
      solidCells.add(x - ex, z - ez, x + ex, z + ez, solids.length);
      solids.push({ bar: false, x, z, c, s: q, hl, hw, low, high, soft: 0 });
    },
    solidsAt: (x, z) => solidCells.at(x, z),

    /** The land alone, on the two triangles of each cell (the same ones that are drawn). */
    land(x, z) {
      const u = clamp((x - x0) / cell, 0, cols - 1.001), v = clamp((z - z0) / cell, 0, rows - 1.001);
      const i = Math.floor(u), k = Math.floor(v), fu = u - i, fv = v - k, o = k * cols + i;
      const a = heights[o], b = heights[o + 1], c = heights[o + cols], e = heights[o + cols + 1];
      let gx, gz, h;
      if (fu + fv <= 1) { gx = b - a; gz = c - a; h = a + gx * fu + gz * fv; } else { gx = e - c; gz = e - b; h = e - gx * (1 - fu) - gz * (1 - fv); }
      gx /= cell; gz /= cell;
      const l = Math.sqrt(gx * gx + gz * gz + 1);
      s.h = h; s.nx = -gx / l; s.ny = 1 / l; s.nz = -gz / l; s.mat = MAT.land;
      return h;
    },
    /** The highest ground at (x, z) that is not above `top`. */
    query(x, z, top) {
      s.land(x, z);
      if (s.h > top) s.h -= 1e-9;                        // (land is never above a road: under it, it stays the floor)
      const list = triCells.at(x, z);
      if (list) for (let n = 0; n < list.length; n++) {
        const t = tris[list[n]], E = -0.004;
        if (t.e1x * x + t.e1z * z + t.e1 < E || t.e2x * x + t.e2z * z + t.e2 < E || t.e3x * x + t.e3z * z + t.e3 < E) continue;
        const h = t.a * x + t.b * z + t.c;
        if (h > top || h < s.h) continue;
        s.h = h; s.nx = t.nx; s.ny = t.ny; s.nz = t.nz; s.mat = t.mat;
      }
      return s.h;
    },
    /** The level of the water here, or -1e9. */
    waterAt(x, z) {
      let best = sea === null ? -1e9 : sea;
      for (const p of ponds) {
        const dx = x - p.x, dz = z - p.z, a = (dx * p.c + dz * p.s) / (p.along * 1.3), b = (-dx * p.s + dz * p.c) / (p.across * 1.3);
        if (a * a + b * b < 1 && p.level > best) best = p.level;
      }
      return best;
    },
  };
  return s;
}
