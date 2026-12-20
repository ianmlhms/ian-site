import { mix } from './world.js';
const T = THREE,
  V = T.Vector3,
  colors = new Map();
function color(c) {
  if (!colors.has(c)) colors.set(c, new T.Color(c));
  return colors.get(c);
}
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true });
const pool = [];
// Unindexed flat triangles, recycled in power-of-two buckets.
class Batch {
  p = [];
  c = [];
  tri(a, b, c, tint) {
    this.p.push(...a, ...b, ...c);
    const { r, g, b: blue } = color(tint);
    for (let i = 0; i < 3; i++) this.c.push(r, g, blue);
  }
  quad(a, b, c, d, tint) {
    this.tri(a, b, c, tint);
    this.tri(a, c, d, tint);
  }
  mesh() {
    const n = 2 ** Math.ceil(Math.log2(Math.max(1, this.p.length / 3)));
    const i = pool.findIndex((g) => g.attributes.position.count === n);
    const g = i < 0 ? new T.BufferGeometry() : pool.splice(i, 1)[0];
    for (const [key, data] of [
      ['position', this.p],
      ['color', this.c],
    ]) {
      if (!g.attributes[key]) g.setAttribute(key, new T.BufferAttribute(new Float32Array(n * 3), 3));
      const attr = g.attributes[key];
      attr.array.set(data);
      attr.needsUpdate = true;
    }
    g.setDrawRange(0, this.p.length / 3);
    const bounds = new T.Box3();
    bounds.setFromArray(this.p);
    g.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    const mesh = new T.Mesh(g, material);
    mesh.frustumCulled = true;
    return mesh;
  }
}
function ribbon(batch, e, detail) {
  const { a, b, w, len, h } = e,
    s = Math.sin(h),
    c = Math.cos(h);
  function at(u, v, y = 0) {
    return [a.x + c * u - s * v, mix(a.y, b.y, u / len) + 0.07 + y, a.z + s * u + c * v];
  }
  function strip(l, r, tint, y = 0, start = 0, end = len) {
    batch.quad(at(start, l, y), at(start, r, y), at(end, r, y), at(end, l, y), tint);
  }
  const asphalt = 0x545e68;
  strip(-w, w, asphalt);
  if (!detail) return;
  for (const u of [0, len]) {
    for (let j = 0; j < 10; j++) {
      const point = (i) => {
        const v = at(u + w * Math.cos(i * 0.628319), w * Math.sin(i * 0.628319));
        // Interior bends follow the grade. Flatten only true junctions.
        if ((u ? b : a).degree > 2) v[1] = (u ? b : a).y + 0.045;
        else v[1] -= 0.025;
        return v;
      };
      batch.tri(at(u, 0, -0.012), point(j), point(j + 1), asphalt);
    }
    if (e.tube && (u ? b : a).out.some((r) => !r.tube)) {
      batch.quad(at(u, -w - 1, 5), at(u, w + 1, 5), at(u, w + 1, 6), at(u, -w - 1, 6), 0x959392);
      for (const v of [-w, w])
        batch.quad(at(u, v), at(u, v + Math.sign(v)), at(u, v + Math.sign(v), 6), at(u, v, 6), 0x85868a);
    }
  }
  for (const v of [-w + 0.32, w - 0.32]) {
    if (e.kind <= 5) strip(v - 0.065, v + 0.065, 0xeae6cd, 0.035);
    if (e.bridge) batch.quad(at(0, v, -0.5), at(len, v, -0.5), at(len, v, 0.8), at(0, v, 0.8), 0xb6b8b2);
  }
  for (let j = 1; j < e.lanes; j++) {
    const v = w * ((2 * j) / e.lanes - 1);
    for (let i = 0.65; i < len; i += 7) strip(v - 0.085, v + 0.085, 0xfff5dc, 0.04, i, Math.min(len, i + 3));
  }
}
function buildings(batches, world, buf, x, z) {
  const d = new DataView(buf);
  let p = 10000;
  while (p < buf.byteLength) {
    const k = d.getUint8(p),
      h = d.getUint8(p + 1) / 2,
      n = d.getUint16(p + 2, true),
      pts = [];
    p += 4;
    for (let j = 0; j < n; j++, p += 4)
      pts.push(new T.Vector2(x + d.getInt16(p, true) / 10, z + d.getInt16(p + 2, true) / 10));
    const key = Math.floor(pts[0].x / 125) * 4096 + Math.floor(pts[0].y / 125);
    if (!batches.has(key)) batches.set(key, new Batch());
    const batch = batches.get(key);
    const side = T.ShapeUtils.isClockWise(pts) ? -1 : 1;
    const y = world.height(pts[0].x, pts[0].y) + h;
    const wall = k
      ? [0, 0xb7c4c7, 0xf1dfbb, 0xb89c82][k]
      : [0xffedcd, 0xe4c3a9, 0xf6e9d8, 0xe8cda3][(p >> 2) & 3];
    const at = (i, t = 0) => [pts[i].x, y + t, pts[i].y];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      batch.quad(at(i), at(j), at(j, -h - 9), at(i, -h - 9), wall);
      if (h >= 5 && pts[i].distanceTo(pts[j]) > 3) {
        const a = pts[i],
          b = pts[j],
          len = a.distanceTo(b);
        for (let u = 1; u < len - 0.8; u += 3) {
          const windowAt = (v, t) => [
            mix(a.x, b.x, v / len) + ((b.y - a.y) * 0.055 * side) / len,
            y - t,
            mix(a.y, b.y, v / len) - ((b.x - a.x) * 0.055 * side) / len,
          ];
          for (let t = 1; t < h - 1; t += 3.4)
            batch.quad(
              windowAt(u, t),
              windowAt(u + 1.15, t),
              windowAt(u + 1.15, t + 1.45),
              windowAt(u, t + 1.45),
              0x627785,
            );
        }
      }
    }
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(pts, []))
      batch.tri(at(a), at(b), at(c), k ? 0x889196 : p & 4 ? 0x95584c : 0x62697a);
  }
}
const treeGeo = new T.ConeGeometry(2.6, 8, 7),
  treeMat = new T.MeshLambertMaterial({ color: 0x407657, flatShading: true });
function trees(points) {
  const mesh = new T.InstancedMesh(treeGeo, treeMat, points.length);
  points.forEach(([x, y, z], i) => mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y + 3.4, z)));
  return mesh;
}
export function landscape(scene, world) {
  const blocks = new Map(),
    tiles = new Map(),
    pending = new Set();
  let queue = [],
    last = '',
    wanted = new Set();
  function remove(mesh) {
    scene.remove(mesh);
    if (mesh.isInstancedMesh) mesh.dispose();
    else if (pool.length < 24) pool.push(mesh.geometry);
    else mesh.geometry.dispose();
  }
  function ground(x, z, detail, mask) {
    const batch = new Batch(),
      points = [],
      step = detail ? 5 : 25,
      n = 250 / step;
    const rows = [];
    for (let j = 0; j <= n; j++) {
      const row = [];
      rows.push(row);
      for (let i = 0; i <= n; i++) {
        const X = x + i * step,
          Z = z + j * step;
        const Y = detail ? world.bed(X, Z) : world.elevation(X, Z) - 1;
        row.push([X, Y - 0.26, Z]);
        if (!i || !j) continue;
        const c = mask?.[Math.floor(((Z - 1) % 1000) / 10) * 100 + Math.floor(((X - 1) % 1000) / 10)] || 0;
        batch.quad(
          rows[j - 1][i - 1],
          row[i - 1],
          row[i],
          rows[j - 1][i],
          [0x9db978, 0x528961, 0x6ab6cf, 0xcac37d, 0xc4bfaa][c],
        );
        if (
          detail &&
          ((c === 1 && (i * 37 + j * 17) % 13 === 0) || ((i * 71 + j * 97) % 257 === 0 && c !== 2))
        ) {
          const q = world.near(X, Z);
          if (!q || q.dist > q.e.w + 2) points.push([X, Y, Z]);
        }
      }
    }
    // Skirts close the edges between different resolutions.
    for (const line of [rows[0], rows[n], rows.map((r) => r[0]), rows.map((r) => r[n])]) {
      const down = ([x, y, z]) => [x, y - 50, z];
      for (let i = 1; i <= n; i++)
        batch.quad(line[i - 1], line[i], down(line[i]), down(line[i - 1]), 0x91ac73);
    }
    for (const e of world.area(x + 125, z + 125, 200)) {
      const X = (e.a.x + e.b.x) / 2,
        Z = (e.a.z + e.b.z) / 2;
      if (X >= x && X < x + 250 && Z >= z && Z < z + 250 && (detail || e.kind <= 2)) ribbon(batch, e, detail);
    }
    const mesh = batch.mesh();
    scene.add(mesh);
    const result = [mesh];
    if (points.length) {
      const t = trees(points);
      scene.add(t);
      result.push(t);
    }
    return result;
  }
  async function request(k) {
    pending.add(k);
    try {
      const buf = await world.tile(k);
      if (!wanted.has(k)) return;
      const batches = new Map();
      buildings(batches, world, buf, Math.floor(k / 100) * 1000, (k % 100) * 1000);
      const meshes = Array.from(batches.values(), (b) => b.mesh());
      for (const mesh of meshes) scene.add(mesh);
      tiles.set(k, { mask: new Uint8Array(buf, 0, 10000), meshes });
      last = '';
    } catch (e) {
      console.error(e);
      setTimeout(() => { last = ''; }, 2000);
    } finally {
      pending.delete(k);
    }
  }
  function update(car) {
    const { x, z, heading: h } = car,
      key = Math.floor(x / 100) + ',' + Math.floor(z / 100);
    if (last !== key) {
      last = key;
      const rank = (X, Z) =>
        Math.hypot(X - x, Z - z) - 0.28 * ((X - x) * Math.cos(h) + (Z - z) * Math.sin(h));
      const list = [];
      wanted = new Set();
      for (let i = Math.floor(x / 1000) - 1; i <= Math.floor(x / 1000) + 1; i++)
        for (let j = Math.floor(z / 1000) - 1; j <= Math.floor(z / 1000) + 1; j++) {
          const k = i * 100 + j;
          if (!world.tiles.has(k)) continue;
          wanted.add(k);
          if (!tiles.has(k) && !pending.has(k)) list.push([rank(i * 1000 + 500, j * 1000 + 500), k]);
        }
      for (const [k, t] of tiles)
        if (!wanted.has(k)) {
          t.meshes.forEach(remove);
          tiles.delete(k);
        }
      for (const [, k] of list.sort((a, b) => a[0] - b[0])) request(k);
      queue = [];
      for (const [k, b] of blocks)
        if (Math.hypot(b.x + 125 - x, b.z + 125 - z) > 1450) {
          b.meshes.forEach(remove);
          blocks.delete(k);
        }
      for (let i = Math.floor(x / 250) - 5; i <= Math.floor(x / 250) + 5; i++)
        for (let j = Math.floor(z / 250) - 5; j <= Math.floor(z / 250) + 5; j++) {
          const X = i * 250,
            Z = j * 250,
            k = i * 4096 + j,
            r = Math.hypot(X + 125 - x, Z + 125 - z);
          if (r > 1350) continue;
          const detail = r < 505,
            mask = detail ? tiles.get(Math.floor(i / 4) * 100 + Math.floor(j / 4))?.mask : null;
          const b = blocks.get(k);
          if (!b || detail !== b.detail || mask !== b.mask)
            queue.push({ k, x: X, z: Z, detail, mask, rank: rank(X + 125, Z + 125) });
        }
      queue.sort((a, b) => a.rank - b.rank);
    }
    for (const t of tiles.values())
      for (const mesh of t.meshes) {
        const b = mesh.geometry.boundingSphere;
        mesh.visible = Math.hypot(b.center.x - x, b.center.z - z) < 530 + b.radius;
      }
    const start = performance.now();
    while (queue.length && (queue[0].rank < 255 || performance.now() - start < 5)) {
      const b = queue.shift();
      blocks.get(b.k)?.meshes.forEach(remove);
      b.meshes = ground(b.x, b.z, b.detail, b.mask);
      blocks.set(b.k, b);
    }
  }
  return {
    update,
    tiles,
    blocks,
    under: (x, z) => blocks.get(Math.floor(x / 250) * 4096 + Math.floor(z / 250)),
  };
}
