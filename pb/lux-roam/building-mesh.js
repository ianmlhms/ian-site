/* The buildings of Lux Drive as a mesh: the LOD2 footprints of the bake become walls and a roof.
 *
 * A building is not a box: the walls follow the footprint of the house and the roof follows the direction of the
 * ridge that the bake measured.  The bottom of the walls stands on the land under every corner of the footprint, so a
 * building never floats on a slope and never hangs over one; the top of the walls is flat, so the roof is a roof and
 * not a warped blanket.
 *
 * The painted surface info travels with every vertex, exactly like the MTB town: aInfo = (u metres along the surface,
 * v metres up it, kind, seed), aGeo = (the length of the wall, the height of the eave).  The material draws the
 * windows and the roof tiles from those numbers, so no picture files are needed and the windows follow a slope.
 *
 * Pure (no THREE), so the browser and the Node harness build exactly the same shapes. */

import {
  STYLE, STYLE_SHOP, PALETTE, WALLS, BLOCKS, CITY_WALLS, SANDSTONE_WALLS, VILLAGE_WALLS, SLATE, DARK_SLATE, TILE, DARK_TILE,
  OFFICE, MODERN, INDUSTRIAL, CHURCHES, TAR,
} from './building-style.js';
import { TRAIT, bays, before } from './fronts.js';

/** The kinds of surface, the same numbers as the MTB town material. */
export const KIND = Object.freeze({ wall: 0, roof: 1, stone: 2, flat: 3 });


export { STYLE, STYLE_SHOP };

export const CELL = 256;            // m, the cell of the building mesh (one draw call per cell)

/** The bottom of a wall follows the ground along the whole edge of the footprint: a wall that only touches
 *  the ground at its two corners hangs over a slope in the middle and is eaten by the hill on the other side.
 *  The points are taken every EDGE_STEP metres and only kept where the ground leaves the line between the
 *  corners by more than EDGE_TOL, so a house on flat ground keeps its four corners and a house on a slope
 *  gets the points it needs and no more. */
const FOOT_STEP = 1.2;      // m, the same over a tunnel, where the wall must keep out of the tube
const EDGE_STEP = 6.0;      // m, the spacing of the points along one edge of the footprint
const EDGE_TOL = 0.15;      // m, how far the ground may leave the line between two corners before a point is kept
const MIN_WALL = 0.3;       // m, the shortest wall a house may keep where the ground climbs over its eaves
const LEVEL_OVER_LOW = 1.4; // m: the storeys of a house on a slope start at most this far above the lowest point of its foot (look11, the level façade bands)

const TALL = 1.9;          // m of wall above the eaves with its own rows of windows
const ATTIC = 2.3;         // m, a lower gable has no window under its point
const NEAR_CORNER = 0.6;   // m
const LEVEL = 1000;         // cm: the zero of the heights in the front attribute

/** A stable number out of the id of a building: the same building always looks the same. */
function hash01(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The wall colours of a building: the palette of its place for the town and house façades, the fixed colour of the others. */
function wallBase(style, seed, palette) {
  if (style === STYLE.office) return OFFICE;
  if (style === STYLE.modern) return MODERN;
  if (style === STYLE.industrial) return INDUSTRIAL;
  let list;
  if (style === STYLE.stone) list = CHURCHES;
  else if (palette === PALETTE.sandstone) list = SANDSTONE_WALLS;
  else if (palette === PALETTE.city) list = CITY_WALLS;
  else if (palette === PALETTE.village && style !== STYLE.apartment) list = VILLAGE_WALLS;
  else list = style === STYLE.apartment ? BLOCKS : WALLS;
  return list[Math.floor(seed * list.length) % list.length];
}

/** The colour of the walls of a building: the palette of its style and place, varied a little so that a street is not one colour. */
function wallColour(style, seed, palette) {
  const base = wallBase(style, seed, palette);
  const k = 0.92 + 0.16 * hash01(Math.floor(seed * 1000) + 7);
  return [base[0] * k, base[1] * k, base[2] * k];
}

/** The colour of a building, for the parts built beside its mesh. */
export const colourOf = (b) => wallColour(b.style & 7, hash01(b.id), b.palette);

/** The colour of the roof of a building: slate, tile or tar.  The stone city has dark slate (mansards), a village mostly tile. */
function roofColour(style, roof, seed, palette) {
  if (roof !== 1) return TAR;
  if (style === STYLE.industrial) return [0.42, 0.43, 0.44];
  if (palette === PALETTE.sandstone || (palette === PALETTE.city && style === STYLE.town)) return DARK_SLATE;
  if (palette === PALETTE.city) return seed > 0.8 ? TILE : SLATE;
  if (palette === PALETTE.village) return seed > 0.86 ? DARK_TILE : (seed > 0.74 ? TILE : SLATE);
  return seed > 0.62 ? TILE : SLATE;
}

const PLAIN = [0, 0, LEVEL, 0]; // no bays, no door

/** The mesh of the buildings: the arrays the view turns into a buffer geometry. */
export function createBuildingMesh() {
  used = corners = 0;
  return MESH;
}
// One set of arrays, already in the form the graphics card takes, for all houses: lists of numbers for every
// block of houses left tens of megabytes of garbage behind on a tablet.
const FIELDS = [['pos', Float32Array, 3], ['nor', Int8Array, 4], ['col', Uint8Array, 4], ['info', Float32Array, 4], ['geo', Float32Array, 2],
  ['sty', Uint16Array, 2], ['front', Uint16Array, 4]];
const MESH = {
  idx: new Uint32Array(0),
  /** [name, copy of the values, numbers per vertex] of what was built, and the index. */
  fields: () => FIELDS.map(([name, , size]) => [name, MESH[name].slice(0, size * used), size]),
  index: () => (used > 65535 ? MESH.idx.slice(0, corners) : Uint16Array.from(MESH.idx.subarray(0, corners))),
  get empty() { return !corners; },
};
let used = 0, corners = 0, room = 0;
function grow() {
  room = Math.max(8192, room * 2);
  for (const [name, Type, size] of FIELDS) {
    const old = MESH[name];
    MESH[name] = new Type(room * size);
    if (old) MESH[name].set(old);
  }
  const old = MESH.idx;
  MESH.idx = new Uint32Array(room * 2);
  MESH.idx.set(old);
}

/**
 * One face: the points, the normal from the winding, the colour and the painted surface info.
 * The uv of every point is [u along the surface, v up it].
 */
function face(m, points, colour, kind, seed, uvs, wallLen, eave, sty, front = PLAIN) {
  const [a, b, c] = points;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  if (used + points.length > room) grow();
  const base = used;
  for (let i = 0; i < points.length; i++, used++) {
    const p = points[i], p3 = 3 * used, p4 = 4 * used, p2 = 2 * used;
    m.pos[p3] = p[0]; m.pos[p3 + 1] = p[1]; m.pos[p3 + 2] = p[2];
    m.nor[p4] = Math.round(127 * nx); m.nor[p4 + 1] = Math.round(127 * ny); m.nor[p4 + 2] = Math.round(127 * nz);
    for (let k = 0; k < 3; k++) m.col[p4 + k] = Math.min(255, Math.round(255 * colour[k]));
    m.info[p4] = uvs[i][0]; m.info[p4 + 1] = uvs[i][1]; m.info[p4 + 2] = kind; m.info[p4 + 3] = seed;
    m.geo[p2] = wallLen; m.geo[p2 + 1] = eave;
    m.sty[p2] = sty[0]; m.sty[p2 + 1] = sty[1];
    for (let k = 0; k < 4; k++) m.front[p4 + k] = front[k];
  }
  for (let i = 2; i < points.length; i++) {
    m.idx[corners++] = base;
    m.idx[corners++] = base + i - 1;
    m.idx[corners++] = base + i;
  }
}

/** A face whose normal must point up: the winding is flipped when it points down. */
function faceUp(m, points, colour, kind, seed, uvs, wallLen, eave, sty) {
  const [a, b, c] = points;
  const ux = b[0] - a[0], uz = b[2] - a[2];
  const vx = c[0] - a[0], vz = c[2] - a[2];
  const ny = uz * vx - ux * vz;
  if (ny >= 0) face(m, points, colour, kind, seed, uvs, wallLen, eave, sty);
  else {
    const rev = [points[0], points[2], points[1]];
    const uvsRev = [uvs[0], uvs[2], uvs[1]];
    if (points.length === 4) { rev.push(points[3]); uvsRev.push(uvs[3]); }
    face(m, rev, colour, kind, seed, uvsRev, wallLen, eave, sty);
  }
}

/**
 * The bottom of one wall: the points where the ground leaves the line between the two corners of the edge.
 * The height of every point is the ground as the game draws it, but never above the eaves: a wall that the
 * hill climbs over would be drawn upside down.
 */
function wallBottom(ax, az, bx, bz, ay, by, eaveY, heightAt) {
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.round(len / EDGE_STEP));
  const keep = [[ax, ay, az]];
  if (steps > 1) {
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const h = heightAt(x, z);
      const line = ay + (by - ay) * t;
      if (Math.abs(h - line) > EDGE_TOL) keep.push([x, h, z]);
    }
  }
  keep.push([bx, by, bz]);
  const limit = eaveY - MIN_WALL;
  for (const p of keep) if (p[1] > limit) p[1] = limit;
  return keep;
}

/**
 * The foot of one wall: its bottom points dropped by `drop`, never under floorAt (a new list of [x, y, z]).  Over a tunnel the bottom is sampled every
 * FOOT_STEP m, and a point next to the tube is lifted too, so the edge never slants into it from outside.
 */
function footOf(bottom, drop, floorAt) {
  if (!floorAt) return bottom.map((p) => [p[0], p[1] - drop, p[2]]);
  const out = [];
  for (let k = 0; k < bottom.length; k++) {
    const p0 = bottom[k];
    out.push([p0[0], Math.max(p0[1] - drop, floorAt(p0[0], p0[2])), p0[2]]);
    if (k + 1 === bottom.length) break;
    const p1 = bottom[k + 1], steps = Math.ceil(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) / FOOT_STEP);
    const at = (t) => p0.map((v, i) => v + (p1[i] - v) * t);
    const limits = Array.from({ length: steps + 1 }, (_, j) => { const [x, , z] = at(j / steps); return floorAt(x, z); });
    for (let j = 1; j < steps; j++) {
      const [x, y, z] = at(j / steps), lim = Math.max(limits[j - 1], limits[j], limits[j + 1]);
      if (lim > -Infinity) out.push([x, Math.max(y - drop, lim), z]);
    }
  }
  return out;
}

/**
 * The frame of a building's walls, exactly as addBuilding stands them (the façades of facade-data.js lie on the very same
 * walls): the middle of the foot, the eave and ridge levels, the level the storeys count from (`ref`), the height of the
 * façade over it and every edge of the footprint with its bottom along the ground.  null for a footprint of < 3 points.
 */
export function facadeFrame(b, heightAt, landAt) {
  const pts = b.pts;
  const n = pts.length / 2;
  if (n < 3) return null;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += pts[i * 2]; cz += pts[i * 2 + 1]; }
  cx /= n; cz /= n;
  // The eaves stand on the ground the player sees, not on the bare land: a house beside a road that runs on
  // an embankment must not sink into it.  The ground is the land with the roads carved into it, so the higher
  // of the two is the ground here.
  const groundY = Math.max(landAt(cx, cz), heightAt(cx, cz));
  const eaveY = groundY + b.eave;
  const ridgeY = groundY + b.ridge;
  // the walls: every edge of the footprint, from the land under it up to the flat eave
  const edges = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.25) { edges.push({ len, skip: true }); continue; }
    edges.push({ ax, az, bx, bz, len, bottom: wallBottom(ax, az, bx, bz, heightAt(ax, az), heightAt(bx, bz), eaveY, heightAt) });
  }
  // The storeys are LEVEL: v (the height on the façade the material lays the floors, windows and the plinth on) is measured from one level for the whole
  // house, the lowest point of its foot, not from the ground under every vertex.  Measured from the ground, every band of the façade followed the slope and
  // bent at every point of the foot (and at the diagonal of every quad), and every stretch of wall had its own floor height: the bands waved (QA BL02).
  // The level is the highest point of the foot, but at most LEVEL_OVER_LOW over its lowest: on a slope the downhill wall stands on a stone base (a basement) up to
  // that much higher, and only on a steeper slope than that does the uphill wall stand in the hill below its first windows.  (From the lowest point the shop fronts
  // of a long house on a sloping street were buried at its upper end.)
  let low = Infinity, high = -Infinity;
  for (const e of edges) if (!e.skip) for (const p of e.bottom) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); }
  const ref = Math.min(high, low + LEVEL_OVER_LOW);
  return { cx, cz, groundY, eaveY, ridgeY, ref, facadeH: eaveY - ref, edges };
}

/**
 * Adds one building to the mesh.
 * b: the decoded LOD2 building { id, roof, style, levels, eave, ridge, ridgeDir, pts }.
 * heightAt(x, z): the height of the ground as the game draws it (the land with the roads carved into it).
 * landAt(x, z): the height of the land itself (the DTM): the top of the walls is the height of the eaves above it.
 * drop: how far the walls go down below the ground (m).  The cells far from the car stand on COARSE terrain tiles (up to 16 m
 *   spacing) that differ from the exact ground by a metre or two on a slope: a wall that ends at the exact ground would show a gap
 *   under it or a ledge.  The part below the ground is never seen; the window rows keep their origin at the lowest point of the foot (v < 0 below it).
 * paint: { wall, roof } colours that replace the palette (roof-data.js: the roof colour measured from the ACT photos; wall null = the palette's wall), or null.
 * floorAt(x, z) (optional): the lowest a wall may reach there (-Infinity: no limit) - the roof of a tunnel under the house (tunnels16: the walls dropped into the
 *   René Konen tunnel and showed as a beige slab under its ceiling).
 */
export function addBuilding(m, b, heightAt, landAt, drop = 0, paint = null, floorAt = null, look = null) {
  const frame = facadeFrame(b, heightAt, landAt);
  if (!frame) return;
  const { cx, cz, eaveY, ref, facadeH, edges } = frame;
  const seed = hash01(b.id);
  // the style byte carries the kind of façade and the bit "there is a shop on the ground floor"
  const style = (b.style | 0) & 7;
  const sty = [(look?.style ?? b.style) | 0, Math.max(1, b.levels | 0)];
  // houses17: a house of the roof area gets the roof colour measured from its ACT photo (roof-data.js); the wall stays the palette's
  const wall = paint && paint.wall ? paint.wall : wallColour(style, seed, b.palette);
  const roof = paint && paint.roof ? paint.roof : roofColour(style, b.roof, seed, b.palette);

  const front = look?.front,
    old = look?.old ? TRAIT.old : 0;
  const { gables, raised } = gableWalls(b, frame);
  for (const [i, e] of edges.entries()) {
    if (e.skip) continue;
    const { ax, az, bx, bz, len, bottom } = e;
    // the wall is seen from outside: the normal of the edge (ex, ez) is (-ez, ex) when the edge turns to the left
    const ex = (bx - ax) / len, ez = (bz - az) / len;
    const mx = (ax + bx) / 2 - cx, mz = (az + bz) / 2 - cz;
    const outward = (ex * mz - ez * mx) > 0;
    // The bays of a wall start at its own corner, so no window is cut in two.
    let u = 0;
    const code = [bays(len) + 256 * (old | (gables.has(i) ? TRAIT.gable : 0)), 0, LEVEL, LEVEL];
    if (front && i === front.i) {
      const cm = (bay) => {
        const [x, z] = before(front, ((bay + 0.5) * len) / front.cells, 0.4);
        return LEVEL + Math.round(100 * Math.max(-3, Math.min(3, heightAt(x, z) - ref)));
      };
      code[0] += 256 * (TRAIT.front | (front.barn ? TRAIT.barn : 0) | (front.garage ? TRAIT.garage : 0));
      code[1] = front.door + 1 + 256 * (front.gate + 1);
      code[2] = cm(front.door);
      code[3] = cm(Math.max(0, front.gate));
    }
    // The survey has this eave higher: one wall with rows of windows up to there.
    const top = raised.get(i),
      eave = top ? top.eave : facadeH,
      look2 = top ? [sty[0], Math.max(sty[1], Math.round(eave / 3))] : sty;
    if (top) {
      code[0] -= 256 * TRAIT.gable;
      Object.assign(top, { e, code, sty: look2 });
    }
    // The wall above may stand further back: then the windows that reach over the end of this one are left out (town houses have no gate).
    if (style === STYLE.town) code[3] = top && !carriesOn(b, frame, e) ? LEVEL + Math.round(100 * facadeH) : LEVEL;
    const foot = footOf(bottom, drop, floorAt);
    for (let k = 0; k + 1 < foot.length; k++) {
      const a = foot[k], b2 = foot[k + 1];
      const segLen = Math.hypot(b2[0] - a[0], b2[2] - a[2]);
      if (segLen < 0.05) continue;
      const c = [b2[0], eaveY, b2[2]], d = [a[0], eaveY, a[2]];
      const uvs = outward
        ? [[u, a[1] - ref], [u + segLen, b2[1] - ref], [u + segLen, facadeH], [u, facadeH]]
        : [[u, facadeH], [u + segLen, facadeH], [u + segLen, b2[1] - ref], [u, a[1] - ref]];
      const pts4 = outward ? [a, b2, c, d] : [d, c, b2, a];
      face(m, pts4, wall, KIND.wall, seed, uvs, len, eave, look2, code);
      u += segLen;
    }
  }
  if (look?.front !== undefined) trimmings(m, b, frame, look, heightAt, seed, sty, gables, roof);

  if (b.planes) {
    addSurveyRoof(m, b, frame, wall, roof, seed, sty, old, [...raised.values()]);
    return;
  }
  for (const f of roofFaces(b, frame)) faceUp(m, f.points, roof, f.kind, seed, f.uvs, f.len, f.up, sty);
}

/**
 * The faces of a building's roof (building-mesh.js draws them painted, facade-data.js lays the roof photo on the same ones):
 * [{ points: [[x, y, z] x 3 or 4], uvs, kind, len, up }].  `frame` is facadeFrame(b, ...).
 */
export function roofFaces(b, frame) {
  const pts = b.pts;
  const n = pts.length / 2;
  const { cx, cz, eaveY, ridgeY } = frame;
  const out = [];
  if (b.roof === 1 && ridgeY > eaveY + 0.2) {
    // A hip roof along the direction of the bake.  The ridge is a line through the middle of the footprint, as long as
    // the footprint reaches along that direction.  Every corner of the eave is joined to the point of the ridge above
    // it, so the roof is always closed and never spikes: the roof of a rectangle is a hip, the roof of an L is a tent.
    const dirX = Math.cos(b.ridgeDir), dirZ = Math.sin(b.ridgeDir);
    const perX = -dirZ, perZ = dirX;                    // the direction across the ridge
    const c0 = cx * dirX + cz * dirZ;
    const p0 = cx * perX + cz * perZ;
    let lo = Infinity, hi = -Infinity, sLo = Infinity, sHi = -Infinity;
    for (let i = 0; i < n; i++) {
      const t = pts[i * 2] * dirX + pts[i * 2 + 1] * dirZ - c0;
      const s = pts[i * 2] * perX + pts[i * 2 + 1] * perZ - p0;
      if (t < lo) lo = t; if (t > hi) hi = t;
      if (s < sLo) sLo = s; if (s > sHi) sHi = s;
    }
    // The ridge is shorter than the building by the width of the building: that is what makes the hips slope
    // instead of standing up like a wall.  A building that is as wide as it is long gets a point instead of a ridge.
    const half = Math.max(0, (hi - lo) / 2 - (sHi - sLo) / 2);
    const mid = (lo + hi) / 2;
    const rx = cx + dirX * mid, rz = cz + dirZ * mid;         // the middle of the ridge
    const rise = ridgeY - eaveY;
    // the point of the ridge above every corner of the eave
    const above = [];
    for (let i = 0; i < n; i++) {
      const px = pts[i * 2], pz = pts[i * 2 + 1];
      let t = (px - rx) * dirX + (pz - rz) * dirZ;
      t = Math.max(-half, Math.min(half, t));
      const qx = rx + dirX * t, qz = rz + dirZ * t;
      above.push({ x: qx, z: qz, up: Math.hypot(qx - px, qz - pz, rise) });
    }
    let eaveAlong = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.25) continue;
      const ta = above[i], tb = above[j];
      const a = [ax, eaveY, az], b2 = [bx, eaveY, bz];
      const ra = [ta.x, ridgeY, ta.z], rb = [tb.x, ridgeY, tb.z];
      const uvs = [[eaveAlong, 0], [eaveAlong + len, 0], [eaveAlong + len, tb.up], [eaveAlong, ta.up]];
      if (Math.hypot(rb[0] - ra[0], rb[2] - ra[2]) < 0.05) {
        out.push({ points: [a, b2, rb], uvs: [[eaveAlong, 0], [eaveAlong + len, 0], [eaveAlong + len, tb.up]], kind: KIND.roof, len, up: tb.up });
      } else {
        out.push({ points: [a, b2, rb, ra], uvs, kind: KIND.roof, len, up: (ta.up + tb.up) / 2 });
      }
      eaveAlong += len;
    }
  } else {
    // a flat roof: the cap of the walls, fanned from the middle of the footprint
    let eaveAlong = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.25) continue;
      out.push({ points: [[cx, eaveY, cz], [ax, eaveY, az], [bx, eaveY, bz]], uvs: [[0, 0], [eaveAlong, 0], [eaveAlong + len, 0]], kind: KIND.flat, len, up: 0 });
      eaveAlong += len;
    }
  }
  return out;
}


// ACT rings are in national metres relative to the building's base.
// Triangulate concave roof planes, then close exposed gables and step walls.
// Only edges without a neighbour can form an exposed side.
const samePoint=(p,q)=>p[0]===q[0]&&p[1]===q[1]&&p[2]===q[2];
function addSurveyRoof(m,b,frame,wall,roof,seed,sty,old,raised) {
  // Points are compared as numbers: strings of them as keys were waste.
  const edges=[];
  for(const ring of b.planes){
    const points=ring.map(([x,z,h])=>[x,frame.groundY+h,z]);
    const poly=points.map(p=>new THREE.Vector2(p[0],p[2]));
    const triangles=points.length===3?[[0,1,2]]:THREE.ShapeUtils.triangulateShape(poly,[]);
    const a=points[0],uv=points.map(p=>[p[0]-a[0],p[2]-a[2]+(p[1]-a[1])*.45]);
    for(const ids of triangles)faceUp(m,ids.map(i=>points[i]),roof,b.roof?KIND.roof:KIND.flat,seed,ids.map(i=>uv[i]),1,1,sty);
    for(let i=0;i<points.length;i++){
      const p=points[i],q=points[(i+1)%points.length];
      if(Math.max(p[1],q[1])<frame.eaveY+.08)continue;
      let seen=edges.length-1;
      while(seen>=0){const [c,d]=edges[seen];if(samePoint(p,c)&&samePoint(q,d)||samePoint(p,d)&&samePoint(q,c))break;seen--;}
      if(seen>=0)edges.splice(seen,1);
      else edges.push([p,q]);
    }
  }
  // The window under the point of a gable needs both halves of it, in one plane and without rows of their own.
  const halves=[],halvesAt=p=>halves.find(pair=>samePoint(pair[0][0],p)),away=([p,q])=>{const l=Math.hypot(q[0]-p[0],q[2]-p[2])||1;return [(q[0]-p[0])/l,(q[2]-p[2])/l];};
  const falling=([a,b])=>a[1]>b[1]?[a,b]:[b,a];
  const rise=([p,q])=>p[1]-Math.max(q[1],frame.eaveY),rows=q=>q[1]-frame.ref-frame.facadeH>TALL;
  for(const edge of edges){
    const half=falling(edge),pair=halvesAt(half[0]);
    if(pair)pair.push(half);else halves.push([half]);
  }
  const hasAttic=(half)=>{
    const pair=halvesAt(half[0]);
    if(pair.length!==2||pair.some(h=>rows(h[1])||rise(h)<ATTIC))return false;
    const [s,t]=pair.map(away);
    return s[0]*t[0]+s[1]*t[1]<-0.98;
  };
  for(const [a,b] of edges){
    const width=Math.hypot(a[0]-b[0],a[2]-b[2]);
    if(width<.05)continue;
    const low=frame.eaveY-.06, bottom=p=>[p[0],low,p[2]];
    const v=p=>p[1]-frame.ref;
    // A piece of a wall that is raised as a whole goes on with the windows of that wall.
    const along=({e},p)=>((p[0]-e.ax)*(e.bx-e.ax)+(p[2]-e.az)*(e.bz-e.az))/e.len;
    const on=(r,p)=>{const u=along(r,p);return u>-NEAR_CORNER&&u<r.e.len+NEAR_CORNER&&Math.abs((p[0]-r.e.ax)*(r.e.bz-r.e.az)-(p[2]-r.e.az)*(r.e.bx-r.e.ax))/r.e.len<NEAR_CORNER;};
    const whole=raised.find(r=>on(r,a)&&on(r,b)&&Math.min(v(a),v(b))>r.eave-0.5);
    const [p,q]=(whole?along(whole,a)<along(whole,b):a[1]>b[1])?[a,b]:[b,a];
    if(whole){
      face(m,[bottom(p),bottom(q),q,p],wall,KIND.wall,seed,[[along(whole,p),v(bottom(p))],[along(whole,q),v(bottom(q))],[along(whole,q),v(q)],[along(whole,p),v(p)]],whole.e.len,whole.eave,whole.sty,whole.code);
      continue;
    }
    // A gable has a window under its point, a wall over a lower part of the house its own rows.
    const eave=Math.max(frame.facadeH,Math.min(v(p),v(q))),tall=eave-frame.facadeH>TALL,
      high=Math.max(0,p[1]-Math.max(q[1],frame.eaveY));
    face(m,[bottom(p),bottom(q),q,p],wall,KIND.wall,seed,[[0,v(bottom(p))],[width,v(bottom(q))],[width,v(q)],[0,v(p)]],width,eave,
      tall?[sty[0],Math.max(sty[1],Math.round(eave/3))]:sty,
      [256*(old|TRAIT.gable|TRAIT.upper)+(tall?bays(width):0),0,LEVEL+Math.round(100*frame.facadeH),
        LEVEL+Math.round(100*(hasAttic([p,q])?high:Math.min(high,ATTIC-0.1)))]);
  }
}

const ZINC = [0.5, 0.53, 0.55],
  STEP = [0.66, 0.64, 0.59],
  BRICK = [0.5, 0.3, 0.24],
  SOFFIT = [0.62, 0.60, 0.56],
  EAVES = 0.34; // m, the roof beyond the wall
// A box on a frame (corner, along, out) with heights: the bottom is never seen.
function box(m, [x, z], [dx, dz], len, [nx, nz], depth, low, high, colour, seed, sty) {
  const at = (u, v, y) => [x + dx * u + nx * v, y, z + dz * u + nz * v];
  const ring = [at(0, 0, low), at(len, 0, low), at(len, depth, low), at(0, depth, low)],
    top = ring.map((p) => [p[0], high, p[2]]),
    uv = [[0, 0], [len, 0], [len, 1], [0, 1]];
  faceUp(m, top, colour, KIND.flat, seed, uv, len, 0, sty);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face(m, [ring[j], ring[i], top[i], top[j]], colour, KIND.flat, seed, uv, len, 0, sty);
  }
}
// Gutters and a downpipe, chimneys on the ridge and the steps to the door.
function trimmings(m, b, frame, { front }, heightAt, seed, sty, gables, roof) {
  const { edges, eaveY, ref, groundY } = frame;
  if (frame.facadeH < 2) return;
  let area = 0;
  for (const e of edges) if (!e.skip) area += e.ax * e.bz - e.bx * e.az;
  const turn = area > 0 ? 1 : -1;
  if (b.roof)
    for (const [i, e] of edges.entries()) {
      if (e.skip || e.len < 1.2 || gables.has(i)) continue;
      const d = [(e.bx - e.ax) / e.len, (e.bz - e.az) / e.len],
        out = [turn * d[1], -turn * d[0]];
      const strip = (low, high, reach) => [
        [e.ax, low, e.az],
        [e.bx, low, e.bz],
        [e.bx + out[0] * reach, high, e.bz + out[1] * reach],
        [e.ax + out[0] * reach, high, e.az + out[1] * reach],
      ];
      const uv = [[0, 0], [e.len, 0], [e.len, 1], [0, 1]];
      // The roof reaches over the wall, with the gutter along its edge.
      faceUp(m, strip(eaveY + 0.05, eaveY - 0.07, EAVES), roof, KIND.roof, seed, uv, e.len, 0, sty);
      face(m, strip(eaveY - 0.12, eaveY - 0.18, EAVES), SOFFIT, KIND.flat, seed, uv, e.len, 0, sty);
      const lip = strip(eaveY - 0.18, eaveY - 0.06, EAVES);
      for (const k of [0, 1]) lip[k] = [lip[k][0] + out[0] * EAVES, lip[k][1], lip[k][2] + out[1] * EAVES];
      face(m, lip, ZINC, KIND.flat, seed, uv, e.len, 0, sty);
    }
  const ridge = b.roof && ridgeOf(b, groundY);
  if (ridge && (b.style & 7) < 2) {
    const [p, q] = ridge,
      len = Math.hypot(q[0] - p[0], q[2] - p[2]),
      d = [(q[0] - p[0]) / len, (q[2] - p[2]) / len];
    for (const t of seed < 0.3 ? [0.14, 0.86] : [seed < 0.65 ? 0.2 : 0.8]) {
      const u = len * t - 0.32;
      box(m, [p[0] + d[0] * u + d[1] * 0.24, p[2] + d[1] * u - d[0] * 0.24], d, 0.64, [-d[1], d[0]], 0.48, p[1] - 0.7, p[1] + 0.85,
        seed * 7 % 1 < 0.5 ? BRICK : wallBase(0, seed, b.palette), seed, sty);
    }
  }
  if (!front || (b.style & 7) > 1) return;
  const u = ((front.door + 0.5) * front.len) / front.cells,
    [x, z] = before(front, u, 0.9),
    rise = ref - heightAt(x, z),
    steps = Math.min(7, Math.max(1, Math.ceil(rise / 0.17)));
  if (rise > 1.4 || rise < -0.2) return;
  for (let i = 0; i < steps; i++)
    box(m, before(front, u - 0.75, 0), [front.dx, front.dz], 1.5, [front.nx, front.nz], 0.55 + 0.28 * (steps - 1 - i), ref - rise - 0.4,
      ref - rise + ((i + 1) * Math.max(0.12, rise)) / steps, STEP, seed, sty);
}
// The walls with a measured roof that climbs over them: no gutter there.
function gableWalls(b, { edges, eaveY, groundY, ref }) {
  const gables = new Set(),
    raised = new Map(),
    found = { gables, raised };
  if (!b.planes) return found;
  // Plain loops: lists and filters for every house and wall were 77 MB of waste on a jump.
  const high = [];
  for (const ring of b.planes) for (const p of ring) if (groundY + p[2] > eaveY + 0.7) high.push(p);
  if (!high.length) return found;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.skip) continue;
    const dx = (e.bx - e.ax) / e.len,
      dz = (e.bz - e.az) / e.len;
    let over = false,
      at0 = -Infinity,
      at1 = -Infinity;
    for (const p of high) {
      const x = p[0],
        z = p[1],
        u = (x - e.ax) * dx + (z - e.az) * dz,
        rise = groundY + p[2] - ref;
      over ||= u > -0.3 && u < e.len + 0.3 && Math.abs((x - e.ax) * dz - (z - e.az) * dx) < 0.45;
      if (Math.hypot(x - e.ax, z - e.az) < NEAR_CORNER) at0 = Math.max(at0, rise);
      if (Math.hypot(x - e.bx, z - e.bz) < NEAR_CORNER) at1 = Math.max(at1, rise);
    }
    if (!over) continue;
    gables.add(i);
    if (Math.abs(at0 - at1) < 0.5) raised.set(i, { eave: Math.min(at0, at1) });
  }
  return found;
}
// Whether a measured roof goes up in the very plane of a wall.
function carriesOn(b, { eaveY, groundY }, e) {
  const dx = (e.bx - e.ax) / e.len,
    dz = (e.bz - e.az) / e.len,
    on = ([x, z, h]) => {
      const u = (x - e.ax) * dx + (z - e.az) * dz;
      return groundY + h > eaveY + 0.7 && u > -NEAR_CORNER && u < e.len + NEAR_CORNER && Math.abs((x - e.ax) * dz - (z - e.az) * dx) < NEAR_CORNER;
    };
  return b.planes.some((ring) => ring.some((p, i) => on(p) && on(ring[(i + 1) % ring.length])));
}
// The two ends of the longest edge at the top of a measured roof.
function ridgeOf(b, groundY) {
  let best = null,
    longest = 1.6;
  for (const ring of b.planes || [])
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
      if (Math.min(p[2], q[2]) < b.ridge - 0.35) continue;
      const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (len <= longest) continue;
      longest = len;
      best = [p, q].map(([x, z, h]) => [x, groundY + h, z]);
    }
  return best;
}
