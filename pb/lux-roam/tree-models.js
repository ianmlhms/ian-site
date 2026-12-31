/* The trees and bushes as small models, built from code (no picture files).
 *
 * A tree is one unit tall at scale 1: the instance carries the real height, so one model serves every tree of the
 * country. The crown is a lumpy shell with sprays of leaves around it. Its normals point away from the middle of the
 * crown, so the light runs round it; foliage.js paints the leaves and frays the outline.
 * aLeaf = (u, v, kind of surface). */

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_VERTICES = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

const BARK = [0.40, 0.37, 0.32];         // the grey brown of a beech
const BARK_DARK = [0.30, 0.27, 0.23];
const LEAF = [0.27, 0.42, 0.16];         // the green of a crown
const NEEDLE = [0.15, 0.29, 0.17];
const LEAVES = 1.9;                      // sheets of leaves over the height of a tree
const BARE = 0, CROWN = 1, SPRAY = 2, SKIRT = 3, TWIG = 4;      // kinds of surface

function createTreeMesh() {
  return { pos: [], nor: [], col: [], leaf: [], idx: [] };
}

/**
 * The trunk: a tapered prism that leans a little and flares at the foot.
 * The rings are the three heights of the trunk, the sides the number of faces.
 */
function addTrunk(m, height, r0, r1, r2, leanX, leanZ, rng, sides = 6) {
  const rings = [[0, r0], [height * 0.45, r1], [height, r2]];
  const at = (ring, k) => {
    const a = (k / sides) * Math.PI * 2 + rng() * 0.0;
    const [y, r] = rings[ring];
    const t = y / height;
    return [Math.cos(a) * r + leanX * t * t, y, Math.sin(a) * r + leanZ * t * t];
  };
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let k = 0; k < sides; k++) {
      const a = at(ring, k), b = at(ring, k + 1), c = at(ring + 1, k + 1), d = at(ring + 1, k);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const shade = 1.1;
      const base = m.pos.length / 3;
      for (const [i, p] of [a, b, c, d].entries()) {
        m.pos.push(p[0], p[1], p[2]);
        m.nor.push(nx, ny, nz);
        const col = ring === 0 && i < 2 ? BARK_DARK : BARK;
        m.col.push(col[0] * shade, col[1] * shade, col[2] * shade);
      }
      for (let i = 0; i < 4; i++) m.leaf.push(0, 0, BARE);
      m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
}

/** A stable number out of a seed: the same tree always looks the same. */
function rngOf(seed) {
  let s = (seed | 0) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((w) => w / l);
};
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

/** One face. at(p) gives the normal, k(p) the light and leaf(i) the texture place of a corner. */
function addFace(m, points, { colour, at, k, leaf }) {
  const base = m.pos.length / 3;
  points.forEach((p, i) => {
    m.pos.push(...p);
    m.nor.push(...at(p));
    m.col.push(...colour.map((w) => w * k(p)));
    m.leaf.push(...leaf(i));
  });
  for (let i = 2; i < points.length; i++) m.idx.push(base, base + i - 1, base + i);
}

/** A lumpy shell around (0, cy, 0) and sprays of leaves on it. reach(direction) = distance to the middle. */
function addCrown(m, { cy, reach, sprays, size, rng, far }) {
  const points = new Map();
  const place = (p) => {
    const d = unit(p), key = d.map((v) => v.toFixed(3)).join();
    if (!points.has(key)) points.set(key, reach(d).map((v, i) => v + (i === 1 ? cy : 0)));
    return points.get(key);
  };
  const at = ([x, y, z]) => unit([x, (y - cy) * 0.9 + 0.03, z]);
  const top = Math.max(...ICO_VERTICES.map((v) => place(v)[1])), low = Math.min(...ICO_VERTICES.map((v) => place(v)[1]));
  // Dark below and inside, light at the top.
  const k = ([, y]) => 0.76 + 0.4 * Math.max(0, Math.min(1, (y - low) / (top - low)));
  const half = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  for (const face of ICO_FACES) {
    const [a, b, c] = face.map((i) => ICO_VERTICES[i]);
    const ab = half(a, b), bc = half(b, c), ca = half(c, a);
    for (const t of far ? [face.map((i) => ICO_VERTICES[i])] : [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) {
      const p = t.map(place);
      // Each face takes the leaves from the side it looks to. The dabs hide the seams.
      const n = cross(p[1].map((v, i) => v - p[0][i]), p[2].map((v, i) => v - p[0][i])).map(Math.abs);
      const [u, v] = n[1] >= n[0] && n[1] >= n[2] ? [0, 2] : n[0] >= n[2] ? [2, 1] : [0, 1];
      addFace(m, p, { colour: LEAF, at, k, leaf: (i) => [p[i][u] * LEAVES, p[i][v] * LEAVES, CROWN] });
    }
  }
  for (let i = 0; i < sprays; i++) {
    // Evenly around the crown, fewer below.
    const y = 1 - (1.72 * (i + 0.5)) / sprays, a = i * 2.39996 + rng() * 0.5, r = Math.sqrt(Math.max(0, 1 - y * y));
    const d = [Math.cos(a) * r, y, Math.sin(a) * r];
    const middle = reach(d).map((v, j) => v * 0.93 + (j === 1 ? cy : 0));
    const facing = unit(d.map((v) => v + (rng() - 0.5) * 1.3)), s = size * (0.8 + 0.5 * rng());
    const side = unit(cross([0, 1, 0.01], facing)), up = cross(facing, side);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    addFace(m, corners.map(([u, v]) => middle.map((w, j) => w + s * (u * side[j] + v * up[j]))), {
      colour: LEAF, at: () => at(middle), k: () => k(middle) * 1.04, leaf: (j) => [corners[j][0] * 0.5 + 0.5, corners[j][1] * 0.5 + 0.5, SPRAY],
    });
  }
}

/** A limb: a three-sided stick from a over b to c. */
function addLimb(m, points, radii) {
  const rings = points.map((p, i) => {
    const along = unit(points[Math.min(i + 1, 2)].map((v, k) => v - points[Math.max(i - 1, 0)][k]));
    const u = unit(cross(along, [0.31, 0.2, 0.93])), v = cross(along, u);
    return [0, 1, 2].map((k) => {
      const a = (k * Math.PI * 2) / 3, [c, s] = [Math.cos(a), Math.sin(a)], out = u.map((w, j) => w * c + v[j] * s);
      return { p: p.map((w, j) => w + out[j] * radii[i]), out };
    });
  });
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [rings[i][k], rings[i][(k + 1) % 3]], [c, d] = [rings[i + 1][(k + 1) % 3], rings[i + 1][k]];
      const n = unit(a.out.map((v, j) => v + b.out[j]));
      addFace(m, [a.p, b.p, c.p, d.p], { colour: BARK, at: () => n, k: () => 0.95, leaf: () => [0, 0, BARE] });
    }
}
/** A card with a painted branch that grows from p towards d. half 0: the branch, 1: the whole tree. */
function addTwig(m, p, d, length, wide, turn, half = 0) {
  const side0 = unit(cross(d, [0.12, 0.05, 1])), up0 = cross(d, side0), [c, s] = [Math.cos(turn), Math.sin(turn)];
  const side = side0.map((v, i) => v * c + up0[i] * s), n = unit([d[0], d[1] + 0.4, d[2]]);
  addFace(m, [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => p.map((w, i) => w + side[i] * u * wide + d[i] * v * length)), {
    colour: BARK, at: () => n, k: () => 1, leaf: (i) => [half * 0.5 + (i === 1 || i === 2 ? 0.497 : 0.003), i > 1 ? 1 : 0, TWIG],
  });
}
/** The round tree in winter: trunk, limbs and twigs. Far away two pictures of it cross. */
export function buildBare(seed = 1, far = false) {
  const rng = rngOf(seed * 5113 + 21);
  const m = createTreeMesh();
  if (far) {
    for (const turn of [0.3, 0.3 + Math.PI / 2]) addTwig(m, [0, 0, 0], [0, 1, 0], 1, 0.5, turn, 1);
    return m;
  }
  const lean = 0.012;
  addTrunk(m, 0.8, 0.03, 0.019, 0.005, lean, lean, rng, 5);
  const LIMBS = 10;
  for (let i = 0; i < LIMBS; i++) {
    const h = 0.26 + i * 0.046, a = i * 2.39996 + rng() * 0.6, steep = 0.3 + (i / LIMBS) * 0.75;
    const length = (0.38 - 0.16 * (i / LIMBS)) * (0.88 + 0.24 * rng());
    const out = [Math.cos(a) * Math.cos(steep), Math.sin(steep), Math.sin(a) * Math.cos(steep)];
    const start = [lean * h * h, h, lean * h * h];
    const mid = start.map((v, k) => v + out[k] * length * 0.5), tip = mid.map((v, k) => v + (out[k] + (k === 1 ? 0.35 : 0)) * length * 0.5);
    addLimb(m, [start, mid, tip], [0.013 - 0.0006 * i, 0.008, 0.003]);
    const towards = (spread, rise) => unit([out[0] + spread * out[2], out[1] + rise, out[2] - spread * out[0]]);
    const at = (t) => (t < 0.5 ? start.map((v, k) => v + (mid[k] - v) * 2 * t) : mid.map((v, k) => v + (tip[k] - v) * (2 * t - 1)));
    addTwig(m, at(0.42), towards(0.75, 0.25), 0.2 + 0.06 * rng(), 0.12, rng() * 3);
    addTwig(m, at(0.66), towards(-0.75, 0.3), 0.2 + 0.05 * rng(), 0.12, rng() * 3);
    addTwig(m, at(0.92), towards(0.05, 0.3), 0.2 + 0.05 * rng(), 0.13, rng() * 3);
  }
  addTwig(m, [lean * 0.4, 0.68, lean * 0.4], unit([0.06, 1, 0.03]), 0.32, 0.15, 0.4);
  addTwig(m, [lean * 0.4, 0.66, lean * 0.4], unit([-0.08, 1, -0.05]), 0.31, 0.15, 1.9);
  return m;
}
/** A bush in winter: twigs from the ground up, and the crown for the evergreen ones (foliage.js shows one of the two). */
export function buildBareBush(seed = 1) {
  const m = buildBush(seed), rng = rngOf(seed * 97 + 3);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, lean = 0.25 + 0.6 * (i / 9), d = unit([Math.cos(a) * lean, 1, Math.sin(a) * lean]);
    addTwig(m, [Math.cos(a) * 0.12, 0.02, Math.sin(a) * 0.12], d, 0.62 + 0.16 * rng(), 0.27, rng() * 3);
  }
  return m;
}

/** A bush: one low crown on the ground (the hedges and the shrubs of the parks). */
export function buildBush(seed = 1) {
  const rng = rngOf(seed * 3571 + 5);
  const m = createTreeMesh();
  addCrown(m, { cy: 0.36, sprays: 9, size: 0.2, rng, reach: (d) => d.map((v, i) => v * (i === 1 ? 0.38 : 0.48) * (0.85 + 0.2 * rng())) });
  return m;
}

/** A full round crown that starts low on the trunk, as an oak or a lime beside a road. Far away 32 faces do.
 *  tall: the trees at the edge of a wood carry leaves nearly down to the ground, not a ball on a pole. */
export function buildRound(seed = 1, far = false, middle = false, tall = false) {
  const rng = rngOf(seed * 6151 + 3);
  const m = createTreeMesh();
  addTrunk(m, 0.55, 0.03, 0.02, 0.013, 0.01, 0.01, rng, far ? 3 : 5);
  // Limbs push the crown out here and there, so that no two sides look the same.
  const limbs = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4 + rng(), y = -0.5 + i * 0.165, r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  const reach = (d) => {
    const near = Math.max(...limbs.map((q) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2]));
    const k = (0.56 + 0.44 * near ** 4) * (0.93 + 0.14 * rng()), r = (0.35 - 0.05 * d[1]) * k;      // egg shaped: narrow at the top, a flat underside
    return [d[0] * r, d[1] * (d[1] < 0 ? (tall ? 0.5 : 0.36) : tall ? 0.42 : 0.35) * k, d[2] * r];
  };
  addCrown(m, { cy: tall ? 0.57 : 0.63, sprays: far ? 0 : middle ? 10 : 34, size: 0.135, rng, reach, far });
  return m;
}

/** A spruce: five skirts of branches around a straight stem. */
export function buildSpruce(seed = 1) {
  const rng = rngOf(seed * 4421 + 9);
  const m = createTreeMesh();
  addTrunk(m, 0.3, 0.022, 0.018, 0.014, 0, 0, rng, 4);
  const SIDES = 7, TWIGS = 3;      // twigs per side
  for (const [low, high, r] of [[0.1, 0.42, 0.215], [0.26, 0.58, 0.185], [0.42, 0.73, 0.15], [0.58, 0.87, 0.112], [0.73, 1, 0.075]]) {
    const ring = Array.from({ length: SIDES }, (_, i) => {
      const a = (i / SIDES) * Math.PI * 2 + low * 5, k = r * (0.88 + 0.26 * rng());
      return [Math.cos(a) * k, low + 0.04 * (rng() - 0.5), Math.sin(a) * k];
    });
    const at = ([x, , z]) => (x || z ? unit([x, r * 0.75, z]) : [0, 1, 0]);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % SIDES], tone = 0.92 + 0.16 * rng();
      addFace(m, [p, [0, high, 0], q], {
        colour: NEEDLE, at, k: ([, y]) => tone * (0.8 + 0.42 * ((y - low) / (high - low))),
        leaf: (j) => [[i * TWIGS, 0, SKIRT], [(i + 0.5) * TWIGS, 1, SKIRT], [(i + 1) * TWIGS, 0, SKIRT]][j],
      });
    });
  }
  return m;
}
