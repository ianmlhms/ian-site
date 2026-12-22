// The painted land between the roads: soft borders between fields, smooth
// shores, slope light, closed forest and gardens. Everything derives from the
// 10 m land-use mask, so it costs no extra download.
const PALETTE = [
  0x9db978, 0x4c7845, 0x6ab6cf, 0xcac37d, 0x97b06f, 0xb0aea4, 0xb0b9a2, 0x829e4b, 0x83a962, 0x86a664,
].map((c) => [c >> 16, (c >> 8) & 255, c & 255]);
const FOREST = 1,
  WATER = 2;
const SHORE = 0.37, // share of water around a point that makes it wet
  CANOPY = 12.5, // m between two points of the forest roof
  ROOF = 11,
  RIM = 1.5,
  CLEARING = 24; // m of single trees between a road and the closed roof
const WET = PALETTE[WATER],
  LEAVES = [78, 108, 54],
  TRUNKS = [38, 61, 39];

// Stable local coordinates keep the treeline in place across tile reloads.
export function scatter(x, z) {
  let k = Math.imul(x, 73856093) ^ Math.imul(z, 19349663);
  k = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  k = Math.imul(k ^ (k >>> 15), 0x846ca68b);
  return (k ^ (k >>> 16)) >>> 0;
}
// Spruce is planted in whole stands, mostly in the Éislek north of Ettelbruck.
export function spruceStand(x, z) {
  const share = z < 48000 ? 45 : 14;
  return scatter(Math.floor(x / 90), Math.floor(z / 90)) % 100 < share;
}
const lit = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));

export function landClass(tiles) {
  return (x, z) => {
    const mask = tiles.get(Math.floor(x / 1000) * 100 + Math.floor(z / 1000))?.mask;
    return mask ? mask[Math.floor((z % 1000) / 10) * 100 + Math.floor((x % 1000) / 10)] : 0;
  };
}
// Land colour and share of water at one corner, from the 20 m around it.
// Less than that and the shore follows the 10 m squares of the mask like stairs.
const AROUND = [-7.5, -2.5, 2.5, 7.5];
export function corner(classAt, x, z) {
  const sum = [0, 0, 0];
  let wet = 0;
  for (const dx of AROUND)
    for (const dz of AROUND) {
      const c = classAt(x + dx, z + dz);
      if (c === WATER) wet++;
      else for (let i = 0; i < 3; i++) sum[i] += PALETTE[c][i];
    }
  return { wet: wet / 16, land: wet < 16 ? sum.map((v) => v / (16 - wet)) : PALETTE[0] };
}
// Split a convex ring where one of its values passes a level: the share of water
// at the shore, the distance to the edge of a paved area.
export function clip(ring, key, level, above) {
  const out = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length],
      ina = a[key] >= level === above,
      inb = b[key] >= level === above;
    if (ina) out.push(a);
    if (ina === inb) return;
    const t = (level - a[key]) / (b[key] - a[key]),
      blend = (k) => a[k] + (b[k] - a[k]) * t;
    out.push({
      p: a.p.map((v, k) => v + (b.p[k] - v) * t),
      tint: a.tint.map((v, k) => v + (b.tint[k] - v) * t),
      wet: blend('wet'),
      paved: blend('paved'),
      [key]: level,
    });
  });
  return out;
}
export function paintCell(batch, ring) {
  for (const wantWet of [false, true]) {
    const part = clip(ring, 'wet', SHORE, wantWet);
    for (let i = 2; i < part.length; i++)
      batch.blend(
        [part[0].p, part[i - 1].p, part[i].p],
        wantWet ? [WET, WET, WET] : [part[0].tint, part[i - 1].tint, part[i].tint],
        wantWet ? 5 : 4,
      );
  }
}
// Hills facing the morning sun are lighter. Sampled every 25 m.
export function slopeLight(world, x, z) {
  const n = 11,
    grid = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const X = x + i * 25,
        Z = z + j * 25,
        gx = (world.elevation(X + 20, Z) - world.elevation(X - 20, Z)) / 40,
        gz = (world.elevation(X, Z + 20) - world.elevation(X, Z - 20)) / 40;
      grid[j * n + i] = Math.max(0.78, Math.min(1.16, 1 - 0.95 * gx - 0.45 * gz));
    }
  return (X, Z) => {
    const u = Math.min(9.999, (X - x) / 25),
      v = Math.min(9.999, (Z - z) / 25),
      i = Math.floor(u),
      j = Math.floor(v),
      k = j * n + i,
      a = u - i,
      b = v - j;
    return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + n] * (1 - a) + grid[k + n + 1] * a) * b;
  };
}
// The closed roof of a forest, away from roads. Single trees stand in front.
export function canopy(batch, classAt, world, x, z, roads, light) {
  const cache = new Map();
  // A hill of less than 16 m over a tunnel is too thin for the feet of the roof.
  const segments = roads.filter((e) => !e.tube || world.elevation(e.a.x, e.a.z) < e.a.y + 16);
  const closed = (i, j) => {
    const X = x + (i + 0.5) * CANOPY,
      Z = z + (j + 0.5) * CANOPY,
      k = i * 64 + j;
    if (!cache.has(k))
      cache.set(
        k,
        [-1, 0, 1].every((a) => [-1, 0, 1].every((b) => classAt(X + a * 11, Z + b * 11) === FOREST)) &&
          segments.every((e) => {
            const dx = e.b.x - e.a.x,
              dz = e.b.z - e.a.z,
              t = Math.max(0, Math.min(1, ((X - e.a.x) * dx + (Z - e.a.z) * dz) / (e.len * e.len || 1)));
            return Math.hypot(X - e.a.x - t * dx, Z - e.a.z - t * dz) > e.w + CLEARING;
          }),
      );
    return cache.get(k);
  };
  const inner = (i, j) => [-1, 0].every((a) => [-1, 0].every((b) => closed(i + a, j + b)));
  // The roof slopes down to young growth along its rim.
  const top = (i, j) => {
    const X = x + i * CANOPY,
      Z = z + j * CANOPY,
      seed = scatter(Math.round(X * 2), Math.round(Z * 2)),
      px = X + ((seed & 255) / 255 - 0.5) * 6,
      pz = Z + (((seed >>> 8) & 255) / 255 - 0.5) * 6;
    return [px, world.elevation(X, Z) + (inner(i, j) ? ROOF : RIM) + ((seed >>> 16) & 255) / (inner(i, j) ? 42 : 170), pz];
  };
  // Light on the lumps of the roof, per point, so that it runs on without edges.
  const tints = new Map();
  const tint = (i, j) => {
    const k = i * 64 + j;
    if (!tints.has(k)) {
      const [w, e, m, o] = [top(i - 1, j), top(i + 1, j), top(i, j - 1), top(i, j + 1)],
        nx = (w[1] - e[1]) / (2 * CANOPY),
        nz = (m[1] - o[1]) / (2 * CANOPY),
        steep = (nx * 0.9 + nz * 0.42) / Math.hypot(nx, 1, nz);
      tints.set(k, lit(LEAVES, light(x + i * CANOPY, z + j * CANOPY) * Math.max(0.74, 0.94 + 0.75 * steep)));
    }
    return tints.get(k);
  };
  const n = 250 / CANOPY;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (!closed(i, j)) continue;
      const a = top(i, j),
        b = top(i, j + 1),
        c = top(i + 1, j + 1),
        d = top(i + 1, j);
      batch.blend([a, b, c], [tint(i, j), tint(i, j + 1), tint(i + 1, j + 1)], 7);
      batch.blend([a, c, d], [tint(i, j), tint(i + 1, j + 1), tint(i + 1, j)], 7);
      for (const [open, p, q] of [
        [closed(i - 1, j), a, b],
        [closed(i + 1, j), d, c],
        [closed(i, j - 1), a, d],
        [closed(i, j + 1), b, c],
      ]) {
        if (open) continue;
        const foot = ([X, y, Z]) => [X, y - RIM - 9, Z],
          edge = lit(LEAVES, 0.85);
        batch.blend([p, q, foot(q)], [edge, edge, TRUNKS], 7);
        batch.blend([p, foot(q), foot(p)], [edge, TRUNKS, TRUNKS], 7);
      }
    }
  // Only the rim still has single trees growing through it.
  return (X, Z) => {
    const i = Math.floor((X - x) / CANOPY),
      j = Math.floor((Z - z) / CANOPY);
    return inner(i, j) && inner(i + 1, j) && inner(i, j + 1) && inner(i + 1, j + 1);
  };
}
// Rows and trellises on one 5 m cell. corners: [x0z0, x1z0, x1z1, x0z1].
export function vines(batch, [a, d, c, b]) {
  const h = (u, v) => a.map((_, k) => (a[k] * (1 - u) + d[k] * u) * (1 - v) + (b[k] * (1 - u) + c[k] * u) * v);
  for (const row of [0.3, 0.8]) {
    const at = (u, y, v) => {
      const p = h(row + u, v);
      p[1] += y;
      return p;
    };
    const w = 0.068;
    batch.quad(at(-w, 1.3, 0), at(w, 1.3, 0), at(w, 1.3, 1), at(-w, 1.3, 1), 0x6a9637);
    for (const s of [-w, w]) batch.quad(at(s, 0.33, 0), at(s, 1.3, 0), at(s, 1.3, 1), at(s, 0.33, 1), 0x4c772e);
    batch.quad(at(-0.016, 0, 0), at(0.016, 0, 0), at(0.016, 1.54, 0), at(-0.016, 1.54, 0), 0x97633f);
  }
}
export const HEDGE_TOP = 0x6d9350,
  HEDGE_SIDE = 0x4c7440;
const PLOT = 15;
// Front hedges along village streets, with a gap for the drive of each plot.
export function hedges(batch, e, world, free) {
  if (e.kind < 4 || e.kind > 7 || e.bridge || e.tube || e.round || e.len < 9) return;
  const s = Math.sin(e.h),
    c = Math.cos(e.h);
  for (const side of [-1, 1]) {
    const v = side * (e.w + (e.flags & (side < 0 ? 1 : 2) ? 2.6 : 1.6));
    for (let u = 5; u + PLOT <= e.len - 4; u += PLOT) {
      const seed = scatter(Math.round(e.a.x + c * u) * 2 + side, Math.round(e.a.z + s * u));
      if (seed % 5 > 1) continue;
      const height = 0.85 + ((seed >>> 8) & 7) / 10,
        parts = 3,
        step = (PLOT - 4) / parts;
      let prev = null;
      for (let i = 0; i <= parts; i++) {
        const X = e.a.x + c * (u + i * step) - s * v,
          Z = e.a.z + s * (u + i * step) + c * v,
          ok = free(X, Z);
        const next = ok ? { X, Z, y: world.bed(X, Z) - 0.15 } : null;
        if (prev && next) {
          const at = (q, o, y) => [q.X - s * o, q.y + y, q.Z + c * o],
            w = 0.38;
          batch.quad(at(prev, -w, height), at(prev, w, height), at(next, w, height), at(next, -w, height), HEDGE_TOP);
          for (const o of [-w, w])
            batch.quad(at(prev, o, 0), at(next, o, 0), at(next, o, height), at(prev, o, height), HEDGE_SIDE);
          for (const q of [prev, next])
            batch.quad(at(q, -w, 0), at(q, w, 0), at(q, w, height), at(q, -w, height), HEDGE_SIDE);
        }
        prev = next;
      }
    }
  }
}
