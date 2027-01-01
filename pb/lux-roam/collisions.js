// Adapted from Lux Drive's car-collide and wall-collider. Streamed footprints
// and props share one local grid. Contacts are resolved at wheel level so
// that a tunnel below a building and a bridge above traffic remain drivable.
import { clamp } from './world.js';
const key = (x, z) => Math.floor(x / 12) * 65536 + Math.floor(z / 12);

export function contact(x, z, radius, ax, az, bx, bz, r) {
  const dx = bx - ax,
    dz = bz - az,
    len = dx * dx + dz * dz;
  const t = len ? clamp(((x - ax) * dx + (z - az) * dz) / len) : 0;
  const rx = x - ax - t * dx,
    rz = z - az - t * dz;
  const d2 = rx * rx + rz * rz,
    reach = radius + r;
  if (d2 >= reach * reach) return null;
  const d = Math.sqrt(d2);
  if (d < 1e-6) return { nx: len ? -dz / Math.sqrt(len) : 1, nz: len ? dx / Math.sqrt(len) : 0, pen: reach };
  return { nx: rx / d, nz: rz / d, pen: reach - d };
}

export function solids(world, land, ai) {
  const grid = new Map();
  let origin = { x: -1e4, z: -1e4 },
    tiles = 0,
    local = 0,
    fair = null,
    tramNear = false;
  const M = new THREE.Matrix4();
  function add(ax, az, bx, bz, r = 0.06, base, top, type = 'wall') {
    const margin = r + 1.5;
    const lo = Math.min(ax, bx) - margin,
      hi = Math.max(ax, bx) + margin;
    const left = Math.min(az, bz) - margin,
      right = Math.max(az, bz) + margin;
    if (lo > origin.x + 95 || hi < origin.x - 95 || left > origin.z + 95 || right < origin.z - 95) return;
    if (base == null) {
      const h = world.height((ax + bx) / 2, (az + bz) / 2);
      base = h - 2;
      top = h + 30;
    }
    const item = { ax, az, bx, bz, r, base, top, type };
    for (let i = Math.floor(lo / 12); i <= hi / 12; i++)
      for (let j = Math.floor(left / 12); j <= right / 12; j++) {
        const k = i * 65536 + j;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(item);
      }
  }
  function update(s) {
    const b = land.under(s.x, s.z),
      m = land.places.active.get('fouer');
    tramNear = land.transport.sim.trams.some(
      (t) => !t.hidden && t.sections.some((q) => Math.abs(q.fx - s.x) + Math.abs(q.fz - s.z) < 45),
    );
    if (
      tiles === land.town.all.size &&
      local === b &&
      m === fair &&
      Math.hypot(origin.x - s.x, origin.z - s.z) < 36
    )
      return;
    origin = { x: s.x, z: s.z };
    tiles = land.town.all.size;
    fair = m;
    local = b;
    grid.clear();
    for (const c of land.town.all) {
      if (Math.abs(c.x - s.x) > 215 || Math.abs(c.z - s.z) > 215) continue;
      for (const b of c.items) {
        if (Math.abs(b.cx - s.x) > 175 || Math.abs(b.cz - s.z) > 175) continue;
        const p = b.pts,
          base = world.height(b.cx, b.cz),
          top = base + b.ridge;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const x = p[j],
            z = p[j + 1],
            X = p[i],
            Z = p[i + 1];
          const midX = (x + X) / 2,
            midZ = (z + Z) / 2;
          const y = Math.max(world.tunnelRoof(midX, midZ), Math.min(base, world.height(midX, midZ)) - 1.6);
          add(x, z, X, Z, 0.035, y, top, 'building');
        }
      }
      for (const [x, z, h, , , roadside] of c.trees) {
        if (!roadside) continue;
        const y = world.bed(x, z);
        add(x, z, x, z, 0.14, y - 0.25, y + h, 'tree');
      }
    }
    for (const row of world.capital.walls) add(...row);
    for (const site of world.sites) {
      if (Math.hypot(s.x - site.x, s.z - site.z) > site.radius + 135) continue;
      for (const ring of site.hide) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) add(...ring[j], ...ring[i], 0.1);
      }
    }
    if (m) for (const row of m.userData.walls) add(...row);
    for (const block of land.blocks.values()) {
      if (!block.detail || Math.hypot(block.x + 125 - s.x, block.z + 125 - s.z) > 300) continue;
      for (const row of block.walls) add(...row);
      for (const [x, y, z] of block.grove) add(x, z, x, z, 0.16, y - 0.3, y + 5, 'tree');
    }
    const lamps = land.furniture.lamps;
    for (let i = 0; i < lamps.count; i++) {
      lamps.getMatrixAt(i, M);
      const [x, y, z] = M.elements.slice(12, 15);
      add(x, z, x, z, 0.16, y - 0.5, y + 5.9, 'pole');
    }
  }
  function solid(x, z, radius, y) {
    let best = null;
    const list = grid.get(key(x, z));
    if (!list) return null;
    for (const a of list) {
      if (y > a.top + 0.1 || y < a.base - 1.05) continue;
      const h = contact(x, z, radius, a.ax, a.az, a.bx, a.bz, a.r);
      if (!h || (best && best.pen >= h.pen)) continue;
      if (a.type === 'building' && world.tunnelRoof(x, z) > y + 2) continue;
      best = { ...h, type: a.type };
    }
    return best;
  }
  function collide(x, z, r, y) {
    const wall = solid(x, z, r, y);
    if (wall) return wall;
    if (tramNear) {
      const hit = land.transport.sim.collide(x, z, r);
      if (hit) {
        const rail = land.transport.railGround(hit.qx, hit.qz, hit.tx, hit.tz);
        if (y > rail - 1.25 && y < rail + 3.95)
          return { ...hit, type: 'tram', vx: hit.tx * hit.speed, vz: hit.tz * hit.speed };
      }
    }
    return ai.collide(x, z, r, y);
  }
  // Collect everything again with the next update.
  const refresh = () => (tiles = -1);
  return { update, solid, collide, grid, refresh };
}
