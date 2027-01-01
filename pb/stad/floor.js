// What the feet stand on: the triangles that are really drawn around the player, in a small grid.
// So kerbs, stairs, platforms, bridges and the inside of a tunnel need no data of their own.
import { MOVING } from '/pb/lux-roam/sun-shadow.js';
import { contact } from '/pb/lux-roam/collisions.js';
const CELL = 2, // m
  N = 32, // cells across
  HALF = (N * CELL) / 2,
  LEASH = 11, // m the player may walk before the grid is made again
  SLICE = 6000, // triangles between two looks at the clock
  BUDGET = 1.6, // ms per frame
  EVERY = 8, // frames between two looks for new meshes
  STEEP = 0.35, // the normal points up less than this: a wall
  THIN = 0.06, // m: wires and lines
  CRACK = 0.07; // m to the next try where two meshes leave a gap
export const WATER = 5; // the kind of a painted triangle (landcover.js)

const first = (a, b, c) => Math.max(0, Math.floor((Math.min(a, b, c) + HALF) / CELL)),
  last = (a, b, c) => Math.min(N - 1, Math.floor((Math.max(a, b, c) + HALF) / CELL));
const empty = () => ({ x: 0, z: 0, tris: new Float32Array(9 * 8192), kinds: new Uint8Array(8192), count: 0, start: new Uint32Array(N * N + 1), list: new Uint32Array(16384), ready: false });

export function createFloor(scene) {
  let now = empty(),
    next = empty(),
    job = null,
    known = '',
    turn = 0,
    seen = [];
  const hit = { y: -Infinity, kind: 0, nx: 0, ny: 1, nz: 0 };

  function meshes(x, z) {
    const list = [];
    const visit = (m) => {
      const g = m.geometry;
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.frustumCulled || m.layers.mask & (1 << MOVING)) return;
      if (!g.attributes.position?.array?.length) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const { center: c, radius: r } = g.boundingSphere;
      if (Math.hypot(c.x + m.matrixWorld.elements[12] - x, c.z + m.matrixWorld.elements[14] - z) < r + HALF * 1.5) list.push(m);
    };
    for (const child of scene.children) if (!child.userData.moves) child.traverseVisible(visit);
    return list;
  }

  function* build(into, list, X, Z) {
    into.x = X;
    into.z = Z;
    into.count = 0;
    into.ready = false;
    const x0 = X - HALF,
      z0 = Z - HALF,
      x1 = X + HALF,
      z1 = Z + HALF;
    let steps = 0;
    for (const m of list) {
      const g = m.geometry,
        p = g.attributes.position.array,
        ix = g.index?.array,
        paint = g.attributes.paint?.array,
        [dx, dy, dz] = m.matrixWorld.elements.slice(12, 15),
        from = g.drawRange.start,
        to = Math.min(ix ? ix.length : p.length / 3, from + g.drawRange.count);
      for (let i = from; i + 2 < to; i += 3) {
        if (++steps % SLICE === 0) {
          yield;
          if (!p.length) return; // the block was taken away meanwhile
        }
        const a = 3 * (ix ? ix[i] : i),
          b = 3 * (ix ? ix[i + 1] : i + 1),
          c = 3 * (ix ? ix[i + 2] : i + 2),
          ax = p[a] + dx,
          bx = p[b] + dx,
          cx = p[c] + dx;
        if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
        const az = p[a + 2] + dz,
          bz = p[b + 2] + dz,
          cz = p[c + 2] + dz;
        if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue;
        if (into.count === into.kinds.length) {
          const t = new Float32Array(18 * into.count),
            k = new Uint8Array(2 * into.count);
          t.set(into.tris);
          k.set(into.kinds);
          into.tris = t;
          into.kinds = k;
        }
        // Number by number: lists would leave hundreds of MB of waste while a new place loads.
        const o = 9 * into.count,
          t = into.tris;
        t[o] = ax - X;
        t[o + 1] = p[a + 1] + dy;
        t[o + 2] = az - Z;
        t[o + 3] = bx - X;
        t[o + 4] = p[b + 1] + dy;
        t[o + 5] = bz - Z;
        t[o + 6] = cx - X;
        t[o + 7] = p[c + 1] + dy;
        t[o + 8] = cz - Z;
        into.kinds[into.count++] = paint ? paint[4 * a / 3 + 3] : 0;
      }
    }
    // Counting sort into the cells.
    const { tris, start } = into;
    start.fill(0);
    for (const fill of [false, true]) {
      for (let t = 0; t < into.count; t++) {
        const o = 9 * t,
          i1 = last(tris[o], tris[o + 3], tris[o + 6]),
          j1 = last(tris[o + 2], tris[o + 5], tris[o + 8]),
          j0 = first(tris[o + 2], tris[o + 5], tris[o + 8]);
        for (let i = first(tris[o], tris[o + 3], tris[o + 6]); i <= i1; i++)
          for (let j = j0; j <= j1; j++) {
            if (fill) into.list[--start[i * N + j]] = t;
            else start[i * N + j]++;
          }
      }
      if (fill) break;
      for (let k = 1; k <= N * N; k++) start[k] += start[k - 1];
      if (into.list.length < start[N * N]) into.list = new Uint32Array(2 * start[N * N]);
      yield;
    }
    into.ready = true;
  }

  /** Call every frame. `all`: finish it now (after a jump to another place). */
  function update(x, z, all = false) {
    if (!job) {
      if (++turn % EVERY && !all && Math.hypot(x - now.x, z - now.z) < LEASH) return;
      const far = Math.hypot(x - now.x, z - now.z) > LEASH;
      seen = meshes(x, z);
      const id = seen.map((m) => m.id).join();
      if (now.ready && !far && id === known) return;
      known = id;
      job = build(next, seen, Math.round(x), Math.round(z));
    }
    const from = performance.now();
    while (all || performance.now() - from < BUDGET)
      if (job.next().done) {
        job = null;
        if (next.ready) [now, next] = [next, now];
        return;
      }
  }

  const cell = (x, z) => {
    const i = Math.floor((x - now.x + HALF) / CELL),
      j = Math.floor((z - now.z + HALF) / CELL);
    return now.ready && i >= 0 && j >= 0 && i < N && j < N ? i * N + j : -1;
  };
  // The height of triangle `o` at a point, NaN beside it. Leaves the normal in `n`.
  const n = [0, 1, 0],
    cut = [0, 0, 0, 0];
  function at(o, px, pz) {
    const t = now.tris,
      ux = t[o + 3] - t[o],
      uz = t[o + 5] - t[o + 2],
      vx = t[o + 6] - t[o],
      vz = t[o + 8] - t[o + 2],
      det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-7) return NaN;
    const qx = px - t[o],
      qz = pz - t[o + 2],
      a = (qx * vz - qz * vx) / det,
      b = (ux * qz - uz * qx) / det;
    if (a < -1e-4 || b < -1e-4 || a + b > 1.0001) return NaN;
    const uy = t[o + 4] - t[o + 1],
      vy = t[o + 7] - t[o + 1],
      nx = uy * vz - uz * vy,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, det, nz) * -Math.sign(det);
    n[0] = nx / l;
    n[1] = -det / l;
    n[2] = nz / l;
    return t[o + 1] + a * uy + b * vy;
  }
  function look(x, z, most) {
    const k = cell(x, z);
    hit.y = -Infinity;
    if (k < 0) return;
    for (let i = now.start[k]; i < now.start[k + 1]; i++) {
      const o = 9 * now.list[i],
        y = at(o, x - now.x, z - now.z);
      if (!(y <= most && y > hit.y) || n[1] < STEEP) continue;
      hit.y = y;
      hit.kind = now.kinds[now.list[i]];
      [hit.nx, hit.ny, hit.nz] = n;
    }
  }
  /** The highest floor not above `most`: { y, kind, nx, ny, nz }, y = -Infinity where nothing is drawn yet. The object is reused. */
  function ground(x, z, most, least = most - 1.5) {
    look(x, z, most);
    if (hit.y > least) return hit;
    const { y, kind, nx, ny, nz } = hit;
    for (let k = 0; k < 4; k++) {
      look(x + (k < 2 ? CRACK * (2 * k - 1) : 0), z + (k > 1 ? CRACK * (2 * k - 5) : 0), most);
      if (hit.y > least) return hit;
    }
    return Object.assign(hit, { y, kind, nx, ny, nz });
  }
  /** The lowest thing above `least`, Infinity under the open sky. */
  function overhead(x, z, least) {
    const k = cell(x, z);
    let best = Infinity;
    if (k >= 0)
      for (let i = now.start[k]; i < now.start[k + 1]; i++) {
        const o = 9 * now.list[i],
          y = at(o, x - now.x, z - now.z);
        if (!(y >= least && y < best)) continue;
        const t = now.tris,
          ux = t[o + 3] - t[o],
          uz = t[o + 5] - t[o + 2],
          vx = t[o + 6] - t[o],
          vz = t[o + 8] - t[o + 2],
          long = Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(ux - vx, uz - vz));
        if (Math.abs(ux * vz - uz * vx) > THIN * long) best = y;
      }
    return best;
  }
  /** The deepest drawn wall within r at the height y, like `solid` of collisions.js. */
  function wall(x, z, r, y) {
    let best = null;
    const px = x - now.x,
      pz = z - now.z;
    for (let i = Math.floor((px - r + HALF) / CELL); i <= (px + r + HALF) / CELL; i++)
      for (let j = Math.floor((pz - r + HALF) / CELL); j <= (pz + r + HALF) / CELL; j++) {
        if (!now.ready || i < 0 || j < 0 || i >= N || j >= N) continue;
        for (let k = now.start[i * N + j]; k < now.start[i * N + j + 1]; k++) {
          const t = now.tris,
            o = 9 * now.list[k],
            ya = t[o + 1] - y,
            yb = t[o + 4] - y,
            yc = t[o + 7] - y;
          if ((ya > 0 && yb > 0 && yc > 0) || (ya <= 0 && yb <= 0 && yc <= 0)) continue;
          const ux = t[o + 3] - t[o],
            uy = yb - ya,
            uz = t[o + 5] - t[o + 2],
            vx = t[o + 6] - t[o],
            vy = yc - ya,
            vz = t[o + 8] - t[o + 2],
            up = Math.abs(uz * vx - ux * vz);
          if (up > STEEP * Math.hypot(uy * vz - uz * vy, up, ux * vy - uy * vx)) continue;
          // Where the plane at this height cuts it: two of the three edges.
          let m = 0;
          for (let e = 0; e < 3; e++) {
            const p = e === 0 ? ya : e === 1 ? yb : yc,
              q = e === 0 ? yb : e === 1 ? yc : ya;
            if (p > 0 === q > 0) continue;
            const s = p / (p - q),
              a = o + 3 * e,
              b = o + 3 * ((e + 1) % 3);
            cut[m++] = t[a] + (t[b] - t[a]) * s;
            cut[m++] = t[a + 2] + (t[b + 2] - t[a + 2]) * s;
          }
          const h = contact(px, pz, r, cut[0], cut[1], cut[2], cut[3], 0);
          if (h && !(best?.pen >= h.pen)) best = h;
        }
      }
    return best;
  }
  return {
    update,
    ground,
    overhead,
    wall,
    get ready() {
      return now.ready;
    },
    get count() {
      return now.count;
    },
  };
}
