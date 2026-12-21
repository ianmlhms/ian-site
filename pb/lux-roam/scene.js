import { frontage } from './verges.js';
import { groundPaint } from './ground.js';
import { fittings } from './fittings.js';
import { street, island, pavedAt } from './streets.js';
import { tunnels } from './tunnels.js';
import { transit } from './transit.js';
import { capital } from './capital.js';
import { city, trees, shrubs } from './city.js';
import { mix } from './world.js';
const T = THREE;
const surfaces = new Map([
  [0x505963, 1],
  [0xbbb4a7, 2],
  [0xb7b5a3, 2],
  [0xb9b5aa, 3],
  [0x6ab6cf, 5],
  [0x877f79, 6],
  ...[0x9db978, 0x528961, 0xcac37d, 0x9dae7c, 0xb0aea4, 0xb0b9a2, 0x829e4b, 0x83a962, 0x86a664, 0x7d9e50].map(
    (c) => [c, 4],
  ),
]);
const pool = [];
// Stable local coordinates keep the treeline in place across tile reloads.
function scatter(x, z) {
  let k = Math.imul(x, 73856093) ^ Math.imul(z, 19349663);
  k = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  k = Math.imul(k ^ (k >>> 15), 0x846ca68b);
  return (k ^ (k >>> 16)) >>> 0;
}
// Unindexed flat triangles, recycled in power-of-two buckets.
class Batch {
  p = [];
  c = [];
  tri(a, b, c, tint) {
    this.p.push(...a, ...b, ...c);
    const r = tint >> 16,
      g = (tint >> 8) & 255,
      blue = tint & 255,
      kind = surfaces.get(tint) || 0;
    for (let i = 0; i < 3; i++) this.c.push(r, g, blue, kind);
  }
  quad(a, b, c, d, tint) {
    this.tri(a, b, c, tint);
    this.tri(a, c, d, tint);
  }
  mesh(material) {
    const n = 2 ** Math.ceil(Math.log2(Math.max(1, this.p.length / 3)));
    const i = pool.findIndex((g) => g.attributes.position.count === n);
    const g = i < 0 ? new T.BufferGeometry() : pool.splice(i, 1)[0];
    for (const [key, data] of [
      ['position', this.p],
      ['paint', this.c],
    ]) {
      if (!g.attributes[key])
        g.setAttribute(
          key,
          key === 'paint'
            ? new T.BufferAttribute(new Uint8Array(n * 4), 4, true)
            : new T.BufferAttribute(new Float32Array(n * 3), 3),
        );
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
export function landscape(scene, world, day) {
  const { material, update: shade } = groundPaint(day, world);
  const makeTube = tunnels(day);
  const transport = transit(scene, world, day);
  const furniture = fittings(scene, world, day, transport);
  const places = capital(scene, world, day);
  const town = city(scene, world, day, (x, z, b) => places.hidden(x, z) || transport.keepClear(x, z, b));
  const blocks = new Map(),
    tiles = new Map(),
    pending = new Set();
  let queue = [],
    last = '',
    wanted = new Set();
  function remove(mesh) {
    scene.remove(mesh);
    if (mesh.isInstancedMesh) mesh.dispose();
    else if (mesh.material === material && pool.length < 24) pool.push(mesh.geometry);
    else mesh.geometry.dispose();
  }
  function ground(x, z, detail, mask) {
    const batch = new Batch(),
      points = [],
      bushes = [],
      walls = [],
      step = detail ? 5 : 25,
      n = 250 / step;
    const rows = [];
    const site = world.streets.get((x / 250) * 4096 + z / 250),
      tube = makeTube();
    const around = world.area(x + 125, z + 125, 200);
    const innerCity =
      Math.hypot(x + 125 - 37300, z + 125 - 75010) < 660 ||
      Math.hypot(x + 125 - 37600, z + 125 - 76100) < 440;
    const urban = innerCity || around.filter((e) => e.flags & 32).length > 80;
    for (let j = 0; j <= n; j++) {
      const row = [];
      rows.push(row);
      for (let i = 0; i <= n; i++) {
        const X = x + i * step,
          Z = z + j * step;
        const Y = detail ? world.bed(X, Z) : world.elevation(X, Z) - 1;
        row.push([X, Y - 0.095, Z]);
        if (!i || !j) continue;
        const c = mask?.[Math.floor(((Z - 1) % 1000) / 10) * 100 + Math.floor(((X - 1) % 1000) / 10)] || 0;
        const square = detail && pavedAt(site, X - step / 2, Z - step / 2);
        const paved = square || (innerCity && c !== 8 && c < 7 && c !== 1 && c !== 2);
        batch.quad(
          rows[j - 1][i - 1],
          row[i - 1],
          row[i],
          rows[j - 1][i],
          paved
            ? 0xbbb4a7
            : urban && c === 4
              ? 0xb7b5a3
              : [
                  0x9db978, 0x528961, 0x6ab6cf, 0xcac37d, 0x9dae7c, 0xb0aea4, 0xb0b9a2, 0x829e4b, 0x83a962,
                  0x86a664,
                ][c],
        );
        // Vineyard rows and trellises follow the slope of individual OSM parcels.
        if (detail && c === 7) {
          for (let offset = 1; offset < 5; offset += 2.5) {
            const h = (dx, dz) => [
              X - dx,
              mix(
                mix(row[i][1], row[i - 1][1], dx / 5),
                mix(rows[j - 1][i][1], rows[j - 1][i - 1][1], dx / 5),
                dz / 5,
              ),
              Z - dz,
            ];
            const at = (u, dh, v) => {
              const a = h(offset + u, v);
              a[1] += dh;
              return a;
            };
            batch.quad(at(-0.34, 1.3, 0), at(0.34, 1.3, 0), at(0.34, 1.3, 5), at(-0.34, 1.3, 5), 0x6a9637);
            for (const sign of [-1, 1]) {
              const w = sign * 0.34;
              batch.quad(at(w, 0.33, 0), at(w, 1.3, 0), at(w, 1.3, 5), at(w, 0.33, 5), 0x4c772e);
            }
            batch.quad(at(-0.08, 0, 0), at(0.08, 0, 0), at(0.08, 1.54, 0), at(-0.08, 1.54, 0), 0x97633f);
          }
        }
        const seed = scatter(X, Z);
        if (
          detail &&
          !paved &&
          ((c === 1 && seed % 8 === 0) ||
            (seed % (c === 4 ? 71 : 145) === 0 && (c === 0 || (c === 4 && !urban) || c === 8)))
        ) {
          const tx = X - 0.25 - ((seed >>> 8) & 255) / 57,
            tz = Z - 0.25 - ((seed >>> 16) & 255) / 57;
          const q = world.near(tx, tz);
          if ((!q || q.dist > q.e.w + 2.6) && !transport.keepClear(tx, tz) && !places.hidden(tx, tz)) {
            points.push([tx, world.bed(tx, tz), tz, (c === 1 ? 8 : 5) + (seed >>> 24) / 35]);
          }
        }
      }
    }
    // Skirts close the edges between different resolutions.
    for (const line of [rows[0], rows[n], rows.map((r) => r[0]), rows.map((r) => r[n])]) {
      const down = ([x, y, z]) => [x, y - 50, z];
      for (let i = 1; i <= n; i++)
        batch.quad(line[i - 1], line[i], down(line[i]), down(line[i - 1]), 0x91ac73);
    }
    batch.walls = walls;
    if (detail) frontage(batch, (x / 250) * 4096 + z / 250, world, transport, walls, bushes);
    if (detail && site) for (const m of site.islands) island(batch, m, world, points);
    for (const e of around) {
      const X = (e.a.x + e.b.x) / 2,
        Z = (e.a.z + e.b.z) / 2;
      if (X >= x && X < x + 250 && Z >= z && Z < z + 250 && (detail || e.kind <= 2))
        street(batch, tube, world, e, detail);
    }
    const mesh = batch.mesh(material);
    scene.add(mesh);
    const result = [mesh];
    result.grove = points;
    result.walls = walls;
    if (bushes.length) {
      const b = shrubs(bushes);
      scene.add(b);
      result.push(b);
    }
    for (const t of tube.meshes()) {
      scene.add(t);
      result.push(t);
    }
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
      const buildings = town.load(buf, Math.floor(k / 100) * 1000, (k % 100) * 1000);
      tiles.set(k, { mask: new Uint8Array(buf, 0, 10000), buildings });
      last = '';
    } catch (e) {
      console.error(e);
      setTimeout(() => {
        last = '';
      }, 2000);
    } finally {
      pending.delete(k);
    }
  }
  function update(car, dt = 0) {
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
          t.buildings.dispose();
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
    transport.update(car, dt);
    furniture.update(car);
    places.update(car);
    town.update(car);
    const start = performance.now();
    while (queue.length && (queue[0].rank < 255 || performance.now() - start < 5)) {
      const b = queue.shift();
      blocks.get(b.k)?.meshes.forEach(remove);
      b.meshes = ground(b.x, b.z, b.detail, b.mask);
      b.grove = b.meshes.grove;
      b.walls = b.meshes.walls;
      blocks.set(b.k, b);
    }
    shade(car, town, furniture, blocks, places.active.get('campus-ground'));
  }
  return {
    update,
    tiles,
    blocks,
    town,
    places,
    transport,
    furniture,
    under: (x, z) => blocks.get(Math.floor(x / 250) * 4096 + Math.floor(z / 250)),
  };
}
