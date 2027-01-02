import { discard, release } from './discard.js';
import { frontage } from './verges.js';
import { groundPaint } from './ground.js';
import { trafficModels } from './motor-pool.js';
import { streetLife } from './things.js';
import { yards } from './yards.js';
import { fittings } from './fittings.js';
import { grass } from './grass.js';
import { street, island, pavedAt, pavedDepth } from './streets.js';
import { CONCRETE } from './decks.js';
import { insidePoly } from './landmark-util.js';
import { tunnels } from './tunnels.js';
import { transit } from './transit.js';
import { capital } from './capital.js';
import { city, trees, shrubs } from './city.js';
import { HEDGE_SIDE, HEDGE_TOP, canopy, clip, corner, landClass, paintCell, scatter, slopeLight, vines } from './landcover.js';
const T = THREE;
const surfaces = new Map([
  [0x505963, 1],
  [0xbbb4a7, 2],
  [0xb9b5aa, 3],
  [0x877f79, 6],
  [0x7d9e50, 4],
  [0x97b06f, 4],
  [HEDGE_TOP, 10],
  [HEDGE_SIDE, 10],
  [0x6a9637, 11], // vines
  [0x4c772e, 11],
  [0xf5f2e3, 14], // lines on the road
  [0x91ac73, 4],
  [0x9a948b, 18],
  ...Object.values(CONCRETE).map((tint) => [tint, 17]),
]);
const pool = [],
  SPARE = 10; // blocks kept for reuse, up to 2 MB each
const PAVING = 0xbbb4a7,
  CAR_PARK = 0x505963, // asphalt
  GRAVEL = 0x9a948b, // along the tracks
  GRAVEL_WIDE = 9; // m from a track
// Unindexed flat triangles, recycled in buckets of 2^k and 1.5 * 2^k corners. One block is
// built at a time, so all of them are collected in the same two arrays.
let points3 = new Float32Array(3 * 2 ** 16),
  paints = new Uint8Array(4 * 2 ** 16);
class Batch {
  count = 0; // corners
  corner(p, r, g, b, kind) {
    const n = this.count++;
    if (4 * n === paints.length) {
      const [oldPoints, oldPaints] = [points3, paints];
      points3 = new Float32Array(2 * oldPoints.length);
      points3.set(oldPoints);
      paints = new Uint8Array(2 * oldPaints.length);
      paints.set(oldPaints);
    }
    points3[3 * n] = p[0];
    points3[3 * n + 1] = p[1];
    points3[3 * n + 2] = p[2];
    paints[4 * n] = r;
    paints[4 * n + 1] = g;
    paints[4 * n + 2] = b;
    paints[4 * n + 3] = kind;
  }
  tri(a, b, c, tint) {
    const r = tint >> 16,
      g = (tint >> 8) & 255,
      blue = tint & 255,
      kind = surfaces.get(tint) || 0;
    this.corner(a, r, g, blue, kind);
    this.corner(b, r, g, blue, kind);
    this.corner(c, r, g, blue, kind);
  }
  // One surface kind, with a colour per corner.
  blend(corners, tints, kind) {
    for (let i = 0; i < corners.length; i++) this.corner(corners[i], tints[i][0], tints[i][1], tints[i][2], kind);
  }
  quad(a, b, c, d, tint) {
    this.tri(a, b, c, tint);
    this.tri(a, c, d, tint);
  }
  mesh(material) {
    const whole = 2 ** Math.ceil(Math.log2(Math.max(4, this.count))),
      n = this.count <= 0.75 * whole ? 0.75 * whole : whole,
      points = points3.subarray(0, 3 * this.count);
    const i = pool.findIndex((g) => g.attributes.position.count === n);
    const g = i < 0 ? new T.BufferGeometry() : pool.splice(i, 1)[0];
    for (const [key, data] of [
      ['position', points],
      ['paint', paints.subarray(0, 4 * this.count)],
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
    g.setDrawRange(0, this.count);
    const bounds = new T.Box3();
    bounds.setFromArray(points);
    g.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    const mesh = new T.Mesh(g, material);
    mesh.frustumCulled = true;
    return mesh;
  }
}
const APRON = 2.5, // m in front of a tunnel without any hill over the road
  FAR_OFF = 12, // m from a tunnel: more than a cell and the apron
  PIECES = 8,
  PROBES = [0, 0.25, 0.5, 0.75, 1];
const between = (ring, u, v) => {
  const k = [(1 - u) * (1 - v), (1 - u) * v, u * v, u * (1 - v)];
  const sum = (pick) => ring.reduce((total, corner, i) => total + k[i] * pick(corner), 0);
  return {
    p: [0, 1, 2].map((i) => sum((c) => c.p[i])),
    wet: sum((c) => c.wet),
    paved: sum((c) => c.paved),
    gravel: sum((c) => c.gravel),
    tint: [0, 1, 2].map((i) => sum((c) => c.tint[i])),
  };
};
function pierces(world, ring) {
  const [a, b, c, d] = ring;
  for (const u of PROBES)
    for (const v of PROBES) {
      const p = (1 - u) * (1 - v),
        q = (1 - u) * v,
        r = u * v,
        s = u * (1 - v);
      const X = p * a.p[0] + q * b.p[0] + r * c.p[0] + s * d.p[0],
        Y = p * a.p[1] + q * b.p[1] + r * c.p[1] + s * d.p[1],
        Z = p * a.p[2] + q * b.p[2] + r * c.p[2] + s * d.p[2];
      if (world.inBore(X, Y, Z, null, 0, -0.1, APRON)) return true;
    }
  return false;
}
// Trees and bushes: one on so many of the cells of a kind of land.
const EVERY = { 0: 145, 1: 4, 4: 24, 8: 40, 9: 7 };
function quarter(ring, n) {
  const parts = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      parts.push(
        [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i + 1, j],
        ].map(([u, v]) => between(ring, u / n, v / n)),
      );
  return parts;
}
const PLAIN_AFTER = 4000; // ms
export function landscape(scene, world, day) {
  const { material, update: shade } = groundPaint(day, world);
  const makeTube = tunnels(day);
  const transport = transit(scene, world, day);
  const furniture = fittings(scene, world, day, transport);
  const places = capital(scene, world, day);
  const town = city(scene, world, day, (x, z, b) => places.hidden(x, z) || transport.keepClear(x, z, b));
  const blocks = new Map(),
    tiles = new Map(),
    classAt = landClass(tiles),
    tufts = grass(scene, world, day, classAt, tiles, bare, material.uniforms),
    life = streetLife(scene, day, blocks, trafficModels(scene, 72, day.env.uniforms, 1)),
    pending = new Map(); // tile -> when it was asked for
  let queue = [],
    last = '',
    wanted = new Set();
  function remove(mesh) {
    scene.remove(mesh);
    if (mesh.material === material && pool.length < SPARE) pool.push(mesh.geometry);
    else discard(mesh);
  }
  // The 250 m squares of the old town and the station quarter are paved, the railway land behind the station is not.
  const isInnerCity = (x, z) =>
    Math.hypot(x + 125 - 37300, z + 125 - 75010) < 660 || Math.hypot(x + 125 - 37400, z + 125 - 76000) < 330;
  // Rails, landmarks with their own ground and paving: no grass there.
  function bare(X, Z) {
    const i = Math.floor(X / 250),
      j = Math.floor(Z / 250);
    return (
      isInnerCity(i * 250, j * 250) ||
      world.rails.near(X, Z)?.dist < GRAVEL_WIDE ||
      pavedAt(world.streets.get(i * 4096 + j), X, Z) ||
      transport.keepClear(X, Z) ||
      places.hidden(X, Z)
    );
  }
  function forestAt(X, Z) {
    const ix = Math.floor(X / 1000), iz = Math.floor(Z / 1000);
    const grid = tiles.get(ix * 100 + iz)?.buildings.forest;
    if (!grid) return 0;
    const i = 2 * (Math.floor((X - ix * 1000) / 100) * 10 + Math.floor((Z - iz * 1000) / 100));
    return grid[i] | (grid[i + 1] << 8);
  }
  function ground(x, z, detail, mask) {
    const surveyed = Boolean(tiles.get(Math.floor(x / 1000) * 100 + Math.floor(z / 1000))?.buildings.forest);
    const batch = new Batch(),
      points = [],
      spruces = [],
      bushes = [],
      walls = [],
      step = detail ? 5 : 25,
      n = 250 / step;
    const site = world.streets.get((x / 250) * 4096 + z / 250),
      tube = makeTube();
    const around = world.area(x + 125, z + 125, 200);
    const innerCity = isInnerCity(x, z);
    const light = slopeLight(world, x, z),
      houses = detail ? town.around(x, z) : [];
    // Open ground for a tree, a hedge or a vine: off the roads and houses.
    const free = (X, Z, road, house) => {
      const q = world.near(X, Z);
      return (
        (!q || q.dist > q.e.w + road) &&
        !houses.some((b) => b.clear(X, Z) < house) &&
        !transport.keepClear(X, Z) &&
        !places.hidden(X, Z) &&
        !world.inTube(X, Z)
      );
    };
    const rows = [];
    for (let j = 0; j <= n; j++) {
      rows.push([]);
      for (let i = 0; i <= n; i++) {
        const X = x + i * step,
          Z = z + j * step,
          Y = detail ? world.bed(X, Z) : world.elevation(X, Z) - 1,
          { wet, tint } = corner(classAt, X, Z, light(X, Z)),
          rail = world.rails.near(X, Z);
        // Railway land is only paved level with the track, not down a bank.
        const paved = !detail || (rail && rail.y - Y > 1) ? -1 : pavedDepth(site, X, Z);
        const gravel = rail ? GRAVEL_WIDE - rail.dist : -4;
        rows[j].push({ p: [X, Y - 0.095, Z], wet, paved, gravel, tint });
      }
    }
    // The slope at a tunnel mouth passes the driving space. Leave a hole there.
    const tubes = detail ? around.filter((e) => e.tube) : [],
      bored = tubes.length > 0;
    // Most of a tile is nowhere near its tunnel.
    const nearTube = ([{ p }]) => {
      for (const { a, b, len, w } of tubes) {
        const dx = (b.x - a.x) / len,
          dz = (b.z - a.z) / len,
          u = (p[0] - a.x) * dx + (p[2] - a.z) * dz;
        if (u > -FAR_OFF && u < len + FAR_OFF && Math.abs((p[2] - a.z) * dx - (p[0] - a.x) * dz) < w + FAR_OFF) return true;
      }
      return false;
    };
    // Around a sunken court the ground is cut off at its edge.
    const pits = detail ? places.pits.filter(([a, b, c, d]) => a < x + 250 && c > x && b < z + 250 && d > z) : [];
    function dig(ring, put) {
      const pit = pits.find(([a, b, c, d]) => ring[2].p[0] > a && ring[0].p[0] < c && ring[2].p[2] > b && ring[0].p[2] < d);
      if (!pit) return put(ring);
      let rest = ring.map((v) => ({ ...v, x: v.p[0], z: v.p[2] }));
      for (const [key, level, above] of [['x', pit[0], true], ['z', pit[1], true], ['x', pit[2], false], ['z', pit[3], false]]) {
        const off = clip(rest, key, level, !above);
        if (off.length > 2) put(off);
        rest = clip(rest, key, level, above).map((v) => ({ ...v, x: v.p[0], z: v.p[2] }));
        if (rest.length < 3) return;
      }
    }
    function lay(ring, put) {
      if (!bored || !nearTube(ring) || !pierces(world, ring)) put(ring);
      else quarter(ring, PIECES).forEach((part) => pierces(world, part) || put(part));
    }
    // The skirts of the tiles are 50 m deep, or down to the roof of a tunnel.
    const foot = ([x, y, z], [X, , Z]) => {
      const roofs = bored ? PROBES.map((t) => world.tunnelRoof(x + (X - x) * t, z + (Z - z) * t)) : [];
      return [x, Math.min(y, Math.max(y - 50, ...roofs)), z];
    };
    const roofed = mask ? canopy(batch, classAt, world, x, z, around, light, forestAt) : () => false;
    // One function for all cells of the tile: a new one for each of 2,500 was waste.
    let oldTown, lot, railside;
    const paint = (whole) => {
      const stones = railside ? clip(whole, 'gravel', 0, true) : null,
        r = stones?.length ? clip(whole, 'gravel', 0, false) : whole;
      if (stones) for (let k = 2; k < stones.length; k++) batch.tri(stones[0].p, stones[k - 1].p, stones[k].p, GRAVEL);
      if (!r.length) return;
      if (oldTown) {
        for (let k = 2; k < r.length; k++) batch.tri(r[0].p, r[k - 1].p, r[k].p, lot ? CAR_PARK : PAVING);
        return;
      }
      const part = clip(r, 'paved', 0, true);
      for (let k = 2; k < part.length; k++) batch.tri(part[0].p, part[k - 1].p, part[k].p, lot ? CAR_PARK : PAVING);
      paintCell(batch, part.length ? clip(r, 'paved', 0, false) : r);
    };
    for (let j = 1; j <= n; j++)
      for (let i = 1; i <= n; i++) {
        const X = x + i * step,
          Z = z + j * step,
          c = classAt(X - step / 2, Z - step / 2);
        const p = rows[j - 1][i - 1],
          q = rows[j][i - 1],
          r = rows[j][i],
          s = rows[j - 1][i],
          square = p.paved + q.paved + r.paved + s.paved > 0;
        const ring = [p, q, r, s];
        // At a river the ground follows the bank, not the squares of the paving.
        oldTown = innerCity && c !== 8 && c < 7 && c !== 1 && c !== 2 && !(p.wet > 0.2 || q.wet > 0.2 || r.wet > 0.2 || s.wet > 0.2);
        lot = false;
        if (square) for (const m of site.paved) lot ||= m.park && insidePoly(m.poly, X - step / 2, Z - step / 2);
        railside = p.gravel > 0 || q.gravel > 0 || r.gravel > 0 || s.gravel > 0;
        if (pits.length) dig(ring, paint);
        else lay(ring, paint);
        if (!detail || square || oldTown) continue;
        // Vineyard rows follow the slope of individual OSM parcels.
        if (c === 7) {
          if (free(X - 2.5, Z - 2.5, 5.6, 3.6)) vines(batch, [ring[0].p, ring[3].p, ring[2].p, ring[1].p]);
          continue;
        }
        const seed = scatter(X, Z);
        const every = EVERY[c];
        if (!every || seed % every) continue;
        const tx = X - 0.25 - ((seed >>> 8) & 255) / 57,
          tz = Z - 0.25 - ((seed >>> 16) & 255) / 57;
        if (roofed(tx, tz) || !free(tx, tz, 2.6, 3)) continue;
        const grow = (seed >>> 24) / 255;
        if (c === 4 && grow < 0.45)
          bushes.push([tx, world.bed(tx, tz) - 0.1, tz, grow * 14, 2 + grow * 2, 1.7 + grow, 2]);
        else if (!surveyed)
          points.push([
            tx,
            world.bed(tx, tz),
            tz,
            c === 1 ? 10 + grow * 8 : c === 9 ? 4 + grow * 2 : 5 + grow * 5,
          ]);
      }
    // Skirts close the edges between different resolutions.
    const edge = rows.map((r) => r.map((v) => v.p));
    for (const line of [edge[0], edge[n], edge.map((r) => r[0]), edge.map((r) => r[n])]) {
      for (let i = 1; i <= n; i++) {
        let [a, b] = [line[i - 1], line[i]];
        for (const [x0, z0, x1, z1] of pits) {
          if (b[0] < x0 || a[0] > x1 || b[2] < z0 || a[2] > z1) continue;
          // Across a court there is no skirt, only up to its edge.
          const k = a[0] === b[0] ? 2 : 0,
            [low, high] = k ? [z0, z1] : [x0, x1],
            at = (v) => a.map((c, j) => c + ((b[j] - c) * (v - a[k])) / (b[k] - a[k]));
          if (a[k] < low) b = at(low);
          else if (b[k] > high) a = at(high);
          else b = a;
        }
        if (a === b) continue;
        const skirt = [a, b, foot(b, a), foot(a, b)];
        if (!bored || !pierces(world, skirt.map((p) => ({ p })))) batch.quad(...skirt, 0x91ac73);
      }
    }
    const blocked = (X, Z) => transport.keepClear(X, Z) || places.hidden(X, Z) || world.inTube(X, Z);
    batch.walls = walls;
    if (innerCity) batch.verge = PAVING;
    if (detail) frontage(batch, (x / 250) * 4096 + z / 250, world, blocked, walls, bushes);
    if (detail && site) for (const m of site.islands) island(batch, m, world, points);
    for (const e of around) {
      const X = (e.a.x + e.b.x) / 2,
        Z = (e.a.z + e.b.z) / 2;
      if (X >= x && X < x + 250 && Z >= z && Z < z + 250 && (detail || e.kind <= 2))
      {
        street(batch, tube, world, e, detail);
      }
    }
    if (detail) transport.deck(batch, x, z);
    const trunks = [...town.all].filter((c) => Math.abs(c.x - x - 125) < 190 && Math.abs(c.z - z - 125) < 190).flatMap((c) => c.trees);
    const life = detail && !innerCity ? yards(batch, world, x, z, houses, trunks, blocked, { walls, bushes, points, spruces, surveyed }) : null;
    const mesh = batch.mesh(material);
    scene.add(mesh);
    const result = [mesh];
    result.life = life;
    result.bushes = bushes;
    result.grove = [...points, ...spruces];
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
    for (const list of [points, spruces]) {
      if (!list.length) continue;
      const t = trees(list, list === spruces);
      scene.add(t);
      result.push(t);
    }
    return result;
  }
  async function request(k) {
    pending.set(k, performance.now());
    // Slow line: draw plain ground meanwhile.
    setTimeout(() => {
      if (pending.has(k)) last = '';
    }, PLAIN_AFTER + 50);
    try {
      const buf = await world.tile(k);
      if (!wanted.has(k)) return release(buf);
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
          release(t.mask);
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
            tile = Math.floor(i / 4) * 100 + Math.floor(j / 4),
            mask = tiles.get(tile)?.mask;
          // Wait for the map of this square. Drawing it twice costs 100 MB at the start.
          if (!blocks.has(k) && performance.now() - pending.get(tile) < PLAIN_AFTER) continue;
          const b = blocks.get(k);
          if (!b || detail !== b.detail || (mask && mask !== b.mask))
            queue.push({ k, x: X, z: Z, detail, mask, rank: rank(X + 125, Z + 125) });
        }
      queue.sort((a, b) => a.rank - b.rank);
    }
    transport.update(car, dt);
    furniture.update(car);
    tufts.update(car);
    places.update(car);
    town.update(car);
    const start = performance.now();
    while (queue.length && (queue[0].rank < 255 || performance.now() - start < 5)) {
      const b = queue.shift();
      blocks.get(b.k)?.meshes.forEach(remove);
      b.meshes = ground(b.x, b.z, b.detail, b.mask);
      b.grove = b.meshes.grove;
      b.walls = b.meshes.walls;
      b.life = b.meshes.life;
      blocks.set(b.k, b);
    }
    life.update(car);
    shade(car, town, blocks, places.active.get('campus-ground'));
  }
  return {
    update,
    tiles,
    blocks,
    town,
    places,
    transport,
    furniture,
    life,
    bare,
    under: (x, z) => blocks.get(Math.floor(x / 250) * 4096 + Math.floor(z / 250)),
  };
}
