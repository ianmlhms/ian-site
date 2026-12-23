// Adapted from Lux Drive's retaining-walls.js for short OSM wall runs.
const WALL={skirt:.5,coping:.06};
/** The look of the walls (look11, wall-view.js / wall-material.js): the geometry of the face, the coping and the block. */
export const WALL_LOOK = Object.freeze({
  batter: 0.04,            // m/m: the face leans back this much toward the high ground (a laid wall has a batter; the foot line stays where the bake put it)
  copingDepth: 0.2,        // m: the coping slab is this thick (it covers the top of the face) ...
  copingLip: 0.05,         // ... overhangs the face by this much, and stands WALL.coping over the top
  backDrop: 1.2,           // m: the back of the block is closed this far down (seen only where the ground behind it falls away: no see-through block)
  footOut: 0.32,           // m: the footing stands out of the face this far at the foot ...
  footMin: 0.22,           // ... and is this high, or half as high as a low wall
  copingBack: 0.5,         // m: the pale coping is this deep; behind it the block is a bank of earth (city12, QA3 N3-W04 / W05: the full block top was a pale slab and its back
                           // and ends stood above a falling ground as a beige box or a dark tombstone; JFK's first wall read as a concrete kerb slab lying on the tarmac)
  oldTown: [36492, 74232, 37892, 75932],   // x0, z0, x1, z1: the old town, the Grund, Pfaffenthal and Clausen are walled in Luxembourg sandstone
});

// the colours of the kinds (wall-material.js draws the joints and the grain on top): Luxembourg sandstone, grey limestone, poured concrete, a pale concrete coping
const STONE_OF = Object.freeze({ 0: [0.66, 0.58, 0.45], 1: [0.57, 0.56, 0.52], 2: [0.62, 0.61, 0.58] });
const COPING_COLOR = [0.55, 0.54, 0.52];
const BANK_COLOR = [0.40, 0.45, 0.27];  // the earth and grass of the bank behind the coping
const FOOTING_SHADE = 0.86;             // the footing's front is the stone of the wall, this much darker (a stepped base, not a pale bench)
const scaleColor = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** The stone of a wall: sandstone in the old town, elsewhere concrete or limestone or sandstone by a stable hash of its place. */
export function wallStone(wall) {
  const m = wall.pts[wall.pts.length >> 1];
  const [x0, z0, x1, z1] = WALL_LOOK.oldTown;
  if (m.x > x0 && m.x < x1 && m.z > z0 && m.z < z1) return 0;
  const h = Math.sin(Math.floor(m.x) * 12.9898 + Math.floor(m.z) * 78.233) * 43758.5453, f = h - Math.floor(h);
  return f < 0.45 ? 2 : f < 0.75 ? 1 : 0;
}

/**
 * The quads of one wall: { part, q: [a, b, c, d], color } (part: footing, footTop, face, lipUnder, lipFront, top, bank, back, end, endBank) with a.. = [x, y, z].
 * A block with a face in one piece from the buried foot to the coping, a coping slab that overhangs the face a little, a flat top and a closed back; the two ends are closed.
 */
export function wallQuads({ pts }) {
  const quads = [];
  const stone = STONE_OF[wallStone({ pts })], step = scaleColor(stone, FOOTING_SHADE), seat = scaleColor(stone, FOOTING_SHADE * 0.92);
  const add = (part, a, b, c, d, color) => quads.push({ part, q: [a, b, c, d], color });
  // the geometry of a point: the face leans back by the batter from the foot; the coping is at most half the height of a tapered tip thick
  const geo = pts.map((p) => {
    const cap = Math.min(WALL_LOOK.copingDepth, Math.max(0.02, (p.top - p.bottom) * 0.5));
    const at = (y, over) => {                                          // the face at height y, `over` m in front of it
      const back = WALL_LOOK.batter * Math.max(0, y - p.bottom) - over;
      return [p.x + p.nx * back, y, p.z + p.nz * back];
    };
    const yUnder = p.top - cap, yTop = p.top + WALL.coping, low = p.bottom - WALL.skirt;
    const cb = Math.min(p.depth, WALL_LOOK.copingBack);
    const backY = Math.max(p.bottom, Math.min(yTop - 0.02, yTop - WALL_LOOK.backDrop));
    return {
      foot: at(low, 0), under: at(yUnder, 0), lipLow: at(yUnder, WALL_LOOK.copingLip), lipTop: at(yTop, WALL_LOOK.copingLip),
      cope: [p.x + p.nx * cb, yTop, p.z + p.nz * cb], copeFoot: [p.x + p.nx * cb, low, p.z + p.nz * cb],
      backTop: [p.x + p.nx * p.depth, backY, p.z + p.nz * p.depth], backLow: [p.x + p.nx * p.depth, backY - WALL_LOOK.backDrop, p.z + p.nz * p.depth],
      backFoot: [p.x + p.nx * p.depth, low, p.z + p.nz * p.depth],
    };
  });
  // the footing: a concrete step at the foot
  const footing = pts.map((p) => {
    const high = Math.min(WALL_LOOK.footMin, Math.max(0.02, (p.top - p.bottom) * 0.5));
    const y0 = p.bottom - WALL.skirt, y1 = p.bottom + high, X = p.x - p.nx * WALL_LOOK.footOut, Z = p.z - p.nz * WALL_LOOK.footOut;
    return { low: [X, y0, Z], high: [X, y1, Z], seat: [p.x + p.nx * WALL_LOOK.batter * high, y1 + 0.03, p.z + p.nz * WALL_LOOK.batter * high] };
  });
  for (let i = 0; i + 1 < pts.length; i++) {
    const g = geo[i], h = geo[i + 1], f = footing[i], e = footing[i + 1];
    add('footing', f.low, e.low, e.high, f.high, step);                       // the footing's front: the wall's stone, a shade darker
    add('footTop', f.high, e.high, e.seat, f.seat, seat);                     // its top
    add('face', g.foot, h.foot, h.under, g.under, stone);
    add('lipUnder', g.under, h.under, h.lipLow, g.lipLow, COPING_COLOR);      // the underside of the lip
    add('lipFront', g.lipLow, h.lipLow, h.lipTop, g.lipTop, COPING_COLOR);
    add('top', g.lipTop, h.lipTop, h.cope, g.cope, COPING_COLOR);
    add('bank', g.cope, h.cope, h.backTop, g.backTop, BANK_COLOR);            // the bank behind it, down to the ground at the back
    add('back', g.backTop, h.backTop, h.backLow, g.backLow, BANK_COLOR);      // buried; earth where the ground falls away
  }
  // the ends: the side of the block from the buried foot to the top of the coping
  for (const g of [geo[0], geo.at(-1)]) {
    add('end', g.foot, g.lipTop, g.cope, g.copeFoot, stone);                  // the stone: as deep as the coping
    add('endBank', g.copeFoot, g.cope, g.backTop, g.backFoot, BANK_COLOR);    // the earth behind it, sloping to the back
  }
  return quads;
}
