// Adapted from Lux Drive's retaining-walls.js for short OSM wall runs.
const WALL={skirt:.5,coping:.06};
/** The look of the walls (look11, wall-view.js / wall-material.js): the geometry of the face, the coping and the block. */
export const WALL_LOOK = Object.freeze({
  batter: 0.04,            // m/m: the face leans back this much toward the high ground (a laid wall has a batter; the foot line stays where the bake put it)
  copingDepth: 0.2,        // m: the coping slab is this thick (it covers the top of the face) ...
  copingLip: 0.05,         // ... overhangs the face by this much, and stands WALL.coping over the top
  backDrop: 1.2,           // m: the back of the block is closed this far down (seen only where the ground behind it falls away: no see-through block)
  footOut: 0.32,           // m: the footing stands out of the face this far at the foot ...
  footMin: 0.22,           // ... and is at least this high, or as high as the drawn ground in front of the face (+ footOver): the 1 m lattice cannot follow a
  footMax: 0.75,           // vertical face, its triangles climb up to 0.8 m in front of it, and that was the sawtooth grass fringe along the foot of every wall
  footOver: 0.08,
  footReach: 0.9,          // m: how far in front of the face the ground is looked at
  copingBack: 0.5,         // m: the pale coping is this deep; behind it the block is a bank of earth (city12, QA3 N3-W04 / W05: the full block top was a pale slab and its back
                           // and ends stood above a falling ground as a beige box or a dark tombstone; JFK's first wall read as a concrete kerb slab lying on the tarmac)
  endTaper: 0.1,           // m: the end of a wall runs down into the ground beyond it over at most this
  bankBelow: 0.25,         // m: the bank behind the coping goes down to this far under the drawn ground behind the block (buried where the ground is as high as the top)
  oldTown: [36492, 74232, 37892, 75932],   // x0, z0, x1, z1: the old town, the Grund, Pfaffenthal and Clausen are walled in Luxembourg sandstone
});

// the colours of the kinds (wall-material.js draws the joints and the grain on top): Luxembourg sandstone, grey limestone, poured concrete, a pale concrete coping
const STONE_OF = Object.freeze({ 0: [0.66, 0.58, 0.45], 1: [0.57, 0.56, 0.52], 2: [0.62, 0.61, 0.58] });
const COPING_COLOR = [0.55, 0.54, 0.52];
const FOOT_WINDOW = 2;                  // points: the footing's top is the highest need this many points either side ...
const FOOT_SLOPE = 0.12;                // ... and changes by at most this many m per m along the wall
const BANK_COLOR = [0.40, 0.45, 0.27];  // the earth and grass of the bank behind the coping (wall-material.js KIND back: a mottled ground colour, never a box of stone)
const FOOTING_SHADE = 0.86;             // the footing's front is the stone of the wall, this much darker (a stepped base, not a pale bench)
const scaleColor = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const KIND = Object.freeze({ coping: 3, back: 4 });      // (= WALL_KIND of wall-material.js; 0..2 are the stone of the face)
export const WALL_PART_KIND = KIND;                       // (harness U5: wall-material.js needs THREE)

/** The stone of a wall: sandstone in the old town, elsewhere concrete or limestone or sandstone by a stable hash of its place. */
export function wallStone(wall) {
  const m = wall.pts[wall.pts.length >> 1];
  const [x0, z0, x1, z1] = WALL_LOOK.oldTown;
  if (m.x > x0 && m.x < x1 && m.z > z0 && m.z < z1) return 0;
  const h = Math.sin(Math.floor(m.x) * 12.9898 + Math.floor(m.z) * 78.233) * 43758.5453, f = h - Math.floor(h);
  return f < 0.45 ? 2 : f < 0.75 ? 1 : 0;
}

/**
 * The quads of one wall: [{ part, q: [a, b, c, d], n: [na, nb, nc, nd], color, a: [ua, ub, uc, ud] }] (part: face, footing, footTop, lipUnder, lipFront, top, bank, back, end, endBank) with a.. = [x, y, z], n.. = the vertex normals and
 * u.. = [metres along the wall, kind, the height of the foot] (wall-material.js).  A block with a face in one piece from the buried foot to the coping (the
 * courses are the shader's, level in world height), a coping slab that overhangs the face a little, a flat top and a closed back; the two ends are closed.
 * The normals of the face are SMOOTH along the wall (the mean of the two segments at a point), so a curved wall has no facets.
 * groundAt(x, z): the drawn ground (optional): the footing at the foot is as high as the ground in front of the face (it hides the lattice's teeth).
 */
export function wallQuads(wall, groundAt = null) {
  const quads = [];
  const pts = wall.pts;
  const stone = wallStone(wall), stoneColor = STONE_OF[stone];
  const add = (part, q, n, color, kind, us, foot) => quads.push({ part, q, n, color, a: us.map((u, k) => [u, kind, foot[k]]) });
  // the distance along the wall and the outward normal of the face at every point (away from the high ground), smoothed over the two segments
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const out = pts.map((p, i) => {
    let sx = 0, sz = 0;
    for (const [a, b] of [[pts[i - 1], p], [p, pts[i + 1]]]) {
      if (!a || !b) continue;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      if (l < 1e-3) continue;
      let ox = dz / l, oz = -dx / l;
      if (ox * p.nx + oz * p.nz > 0) { ox = -ox; oz = -oz; }      // away from the high ground
      sx += ox; sz += oz;
    }
    const l = Math.hypot(sx, sz);
    return l > 1e-6 ? [sx / l, sz / l] : [-p.nx, -p.nz];
  });
  const lean = Math.hypot(1, WALL_LOOK.batter);
  const faceN = (i) => [out[i][0] / lean, WALL_LOOK.batter / lean, out[i][1] / lean];
  const backN = (i) => [-out[i][0], 0, -out[i][1]];
  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  // the geometry of a point: the face leans back by the batter from the foot; the coping is at most half the height of a tapered tip thick
  const geo = pts.map((p, i) => {
    const rise = p.top - p.bottom;
    const cap = Math.min(WALL_LOOK.copingDepth, Math.max(0.02, rise * 0.5));
    const at = (y, over) => {                                          // the face at height y, `over` m in front of it
      const back = WALL_LOOK.batter * Math.max(0, y - p.bottom) - over;
      return [p.x + p.nx * back, y, p.z + p.nz * back];
    };
    const yUnder = p.top - cap, yTop = p.top + WALL.coping;
    const cb = Math.min(p.depth, WALL_LOOK.copingBack);
    // the back edge of the bank: under the drawn ground behind the block (buried where the ground there is as high as the top: a retaining wall), down the slope where it falls away
    const behind = groundAt ? groundAt(p.x + p.nx * p.depth, p.z + p.nz * p.depth) - WALL_LOOK.bankBelow : yTop - WALL_LOOK.backDrop;
    const backY = Math.max(p.bottom, Math.min(yTop - 0.02, behind));
    return {
      foot: at(p.bottom - WALL.skirt, 0), under: at(yUnder, 0), lipLow: at(yUnder, WALL_LOOK.copingLip), lipTop: at(yTop, WALL_LOOK.copingLip),
      cope: [p.x + p.nx * cb, yTop, p.z + p.nz * cb], copeFoot: [p.x + p.nx * cb, p.bottom - WALL.skirt, p.z + p.nz * cb],
      backTop: [p.x + p.nx * p.depth, backY, p.z + p.nz * p.depth], backLow: [p.x + p.nx * p.depth, backY - WALL_LOOK.backDrop, p.z + p.nz * p.depth],
      footY: p.bottom, i,
    };
  });
  // the footing: a concrete step at the foot, as high as the drawn ground in front of the face (the highest of the point and its neighbours: a calm top)
  const rawFoot = pts.map((p) => {
    let up = WALL_LOOK.footMin - WALL_LOOK.footOver;
    if (groundAt) for (let d = 0.1; d <= WALL_LOOK.footReach + 1e-6; d += 0.2) up = Math.max(up, groundAt(p.x - p.nx * d, p.z - p.nz * d) - p.bottom);
    return Math.min(WALL_LOOK.footMax, up + WALL_LOOK.footOver, Math.max(0.02, (p.top - p.bottom) * 0.5));
  });
  // (city13, QA3 N3-W07: the max of a point and its two neighbours still stepped up and down every few metres, and the lit top of the footing read as a white zigzag
  // line along the wall.  The top is the envelope of FOOT_WINDOW points either side, and it climbs and falls at most FOOT_SLOPE m/m: a calm line, never lower than needed)
  const env = rawFoot.map((_, i) => Math.max(...rawFoot.slice(Math.max(0, i - FOOT_WINDOW), i + FOOT_WINDOW + 1)));
  for (let i = 1; i < env.length; i++) env[i] = Math.max(env[i], env[i - 1] - FOOT_SLOPE * (along[i] - along[i - 1]));
  for (let i = env.length - 2; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] - FOOT_SLOPE * (along[i + 1] - along[i]));
  const footH = env.map((f, i) => Math.min(f, Math.max(0.02, (pts[i].top - pts[i].bottom) * 0.5)));
  const footing = pts.map((p, i) => {
    const y0 = p.bottom - WALL.skirt, y1 = p.bottom + footH[i];
    return { low: [p.x - p.nx * WALL_LOOK.footOut, y0, p.z - p.nz * WALL_LOOK.footOut], high: [p.x - p.nx * WALL_LOOK.footOut, y1, p.z - p.nz * WALL_LOOK.footOut],
      seat: [p.x + p.nx * WALL_LOOK.batter * footH[i], y1 + 0.03, p.z + p.nz * WALL_LOOK.batter * footH[i]] };
  });
  for (let i = 0; i + 1 < pts.length; i++) {
    const g = geo[i], h = geo[i + 1], us = [along[i], along[i + 1], along[i + 1], along[i]], foot = [g.footY, h.footY, h.footY, g.footY];
    const f = footing[i], e = footing[i + 1];
    add('footing', [f.low, e.low, e.high, f.high], [faceN(i), faceN(i + 1), faceN(i + 1), faceN(i)], scaleColor(stoneColor, FOOTING_SHADE), stone, us, foot);   // the footing's front: the wall's stone, a shade darker
    add('footTop', [f.high, e.high, e.seat, f.seat], [UP, UP, UP, UP], scaleColor(stoneColor, FOOTING_SHADE * 0.92), stone, us, foot);                                           // its top
    add('face', [g.foot, h.foot, h.under, g.under], [faceN(i), faceN(i + 1), faceN(i + 1), faceN(i)], stoneColor, stone, us, foot);            // the face
    add('lipUnder', [g.under, h.under, h.lipLow, g.lipLow], [DOWN, DOWN, DOWN, DOWN], COPING_COLOR, KIND.coping, us, foot);                         // the underside of the lip
    add('lipFront', [g.lipLow, h.lipLow, h.lipTop, g.lipTop], [faceN(i), faceN(i + 1), faceN(i + 1), faceN(i)], COPING_COLOR, KIND.coping, us, foot); // the front of the coping
    add('top', [g.lipTop, h.lipTop, h.cope, g.cope], [UP, UP, UP, UP], COPING_COLOR, KIND.coping, us, foot);                                     // the coping
    add('bank', [g.cope, h.cope, h.backTop, g.backTop], [UP, UP, UP, UP], BANK_COLOR, KIND.back, us, foot);                                     // the bank behind it, down to the ground at the back
    add('back', [g.backTop, h.backTop, h.backLow, g.backLow], [backN(i), backN(i + 1), backN(i + 1), backN(i)], BANK_COLOR, KIND.back, us, foot); // the back (buried; earth where the ground falls away)
  }
  // the ends: the side of the block from the buried foot to the top of the coping
  for (const [k, sign] of [[0, -1], [pts.length - 1, 1]]) {
    const g = geo[k], p = pts[k];
    const tx = p.nz * sign, tz = -p.nx * sign;                         // along the wall, outward (the sign of the end)
    const n = Math.sign(out[k][0] * -tz + out[k][1] * tx) || 1;        // (any orientation: the material is two-sided and flips N)
    const endN = [tx * n, 0, tz * n];
    const backFoot = [p.x + p.nx * p.depth, p.bottom - WALL.skirt, p.z + p.nz * p.depth];
    const at = [along[k], along[k], along[k], along[k]], ft = [p.bottom, p.bottom, p.bottom, p.bottom];
    add('end', [g.foot, g.lipTop, g.cope, g.copeFoot], [endN, endN, endN, endN], stoneColor, stone, at, ft);                         // the stone: as deep as the coping
    add('endBank', [g.copeFoot, g.cope, g.backTop, backFoot], [endN, endN, endN, endN], BANK_COLOR, KIND.back, at, ft);              // the earth behind it, sloping to the back
    // the end tapers into the ground beyond it: a wedge of earth from the top of the end down to the drawn ground ENDTAPER m on (the end stood up out of a falling slope as
    // a dark slab, QA3 N3-W04); its face side is the wall's stone
    if (groundAt) {
      const run = Math.min(WALL_LOOK.endTaper, Math.max(0.5, p.top - p.bottom));
      const on = (q) => { const x = q[0] + tx * run, z = q[2] + tz * run; return [x, Math.min(q[1], groundAt(x, z) - 0.1), z]; };
      const c1 = on(g.cope), b1 = on(g.backTop), l1 = on(g.lipTop);
      const slopeN = [tx * n * 0.7, 0.7, tz * n * 0.7];
      add('endTaper', [g.cope, c1, b1, g.backTop], [slopeN, slopeN, slopeN, slopeN], BANK_COLOR, KIND.back, at, ft);
      add('endTaperTop', [g.lipTop, l1, c1, g.cope], [slopeN, slopeN, slopeN, slopeN], COPING_COLOR, KIND.coping, at, ft);
      quads.push({ part: 'endTaperFace', q: [g.foot, [l1[0], g.foot[1], l1[2]], l1, g.lipTop], n: [faceN(k), faceN(k), faceN(k), faceN(k)], color: stoneColor, a: at.map((u) => [u, stone, p.bottom]) });
    }
  }
  return quads;
}
