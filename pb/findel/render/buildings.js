/* Axis-aligned building clearance envelopes for the camera: keeps the camera and its near clip plane
 * from ever clipping into the ground, terminal, Skypark, Pier B, towers, hangars, cargo halls or site buildings.
 * Pure, flat Float32Array lookup, zero per-frame allocations. */

const PAD_XZ = 4.5;         // horizontal safety margin around walls (m)
const PAD_Y = 3.5;          // vertical clearance above roofs (m)
const GROUND_MARGIN = 4.0;  // minimum height above ground (m)

/** Landmark building boxes matching world/heroes.js, world/skypark.js and world/extras.js: [x0, x1, z0, z1, top]. */
export const HERO_BOXES = Object.freeze([
  [694, 804, -659, -537, 26.0],     // Terminal A main hall & roof
  [674, 834, -644, -528, 17.0],     // Terminal A gate wing, terrace & extensions
  [676, 850, -684, -642, 13.5],     // Terminal A forecourt deck & shops
  [307, 686, -657, -586, 34.0],     // Skypark zigzag office building
  [452, 478, -567, -409, 8.8],      // Pier B & staircases
  [472, 675, -562, -553, 9.5],      // Pier A-B walkway
  [-228, -206, -356, -334, 43.0],   // Old control tower
  [252, 272, -595, -575, 61.0],     // Second control tower (tower2)
  [-1288, -1090, 498, 638, 41.5],   // Jumbo maintenance hall
  [-1419, -1312, 498, 576, 20.5],   // White maintenance hall
  [-1042, -1020, 598, 620, 56.0],   // Primary radar tower & radome
  [-1066, -1050, 566, 582, 26.0],   // Secondary radome
  [1700, 1798, -615, -300, 15.0],   // Cargo Center east hall (L-shape split to keep Z1-Z4 apron clear)
  [1459, 1798, -701, -594, 15.0],   // Cargo Center north hall
  [-90, 345, -525, -415, 15.0],     // Cargo hangars behind G stands
  [870, 940, -662, -648, 18.0],     // Tram stop canopy & catenary
]);

export function createBuildingClearance(site = null, groundY = () => 0) {
  const list = [];
  for (const b of HERO_BOXES) list.push(b);

  if (site && Array.isArray(site.buildings)) {
    for (const b of site.buildings) {
      const pts = b?.p;
      if (!Array.isArray(pts) || pts.length < 3) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0], pz = pts[i][1];
        if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
      }
      if (!(x1 > x0 && z1 > z0)) continue;
      if (x1 < -3200 || x0 > 3400 || z1 < -1600 || z0 > 1600) continue;     // outside camera reach
      if (b.name === 'LuxCargo Handling' && z1 > -720) continue;            // exact L-shape covered in HERO_BOXES
      const base = groundY((x0 + x1) * 0.5, (z0 + z1) * 0.5) || 0;
      const rawH = Number.isFinite(b.h) ? b.h : Number.isFinite(b.levels) ? b.levels * 3.5 : b.name === 'Luxair Hangar' ? 20 : b.name === 'CIS Findel' ? 17 : 12;
      const h = Math.max(6, Math.min(50, rawH));
      list.push([x0, x1, z0, z1, base + h]);
    }
  }

  const count = list.length;
  const boxes = new Float32Array(count * 5);
  let maxTop = 0;
  for (let i = 0; i < count; i++) {
    const [x0, x1, z0, z1, top] = list[i];
    const o = i * 5;
    boxes[o] = x0 - PAD_XZ;
    boxes[o + 1] = x1 + PAD_XZ;
    boxes[o + 2] = z0 - PAD_XZ;
    boxes[o + 3] = z1 + PAD_XZ;
    boxes[o + 4] = top + PAD_Y;
    if (boxes[o + 4] > maxTop) maxTop = boxes[o + 4];
  }

  function roofAt(x, z) {
    let top = -Infinity;
    for (let i = 0; i < count; i++) {
      const o = i * 5;
      if (x >= boxes[o] && x <= boxes[o + 1] && z >= boxes[o + 2] && z <= boxes[o + 3]) {
        const t = boxes[o + 4];
        if (t > top) top = t;
      }
    }
    return top;
  }

  function minY(x, z, curY = 0) {
    let floor = (groundY(x, z) || 0) + GROUND_MARGIN;
    if (curY > maxTop && floor <= curY) return floor;
    const roof = roofAt(x, z);
    if (roof > floor) floor = roof;
    return floor;
  }

  /** Return a camera Y >= camY that clears ground and buildings at the camera eye and near its forward clip plane. */
  function clampCamera(camX, camY, camZ, targetX, targetY, targetZ) {
    let y = camY;
    const f0 = minY(camX, camZ, y);
    if (f0 > y) y = f0;
    const dx = targetX - camX, dz = targetZ - camZ, dist = Math.hypot(dx, dz);
    if (dist > 6 && y <= maxTop + 10) {
      const inv = 1 / dist;
      // Probe 6 m and 12 m ahead toward target so near plane never cuts into a roof/wall/hill
      for (let d = 6; d <= 12; d += 6) {
        if (d >= dist * 0.7) break;
        const px = camX + dx * inv * d, pz = camZ + dz * inv * d;
        const fp = minY(px, pz, y);
        if (fp > y) y = fp;
      }
    }
    return y;
  }

  return { count, maxTop, roofAt, minY, clampCamera };
}
