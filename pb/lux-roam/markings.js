// Adapted from Lux Drive markings.js. All distances in metres.
// One offset for the painted bar, the traffic queue and the driver's
// signal. Short connectors have no painted bar and can end in a bend.
export function stopLine(n, e) {
  const cut = n.degree > 2 ? Math.min(e.len * 0.5, n.w + 1) : 0;
  return Math.min(e.len * 0.5, Math.max(cut, 2.4) + 0.5);
}
// OSM often records one post per direction on the two sides of the
// same zebra. The far post does not stop vehicles leaving a crossing.
export const controls = (n, e) => n.light && n.insideCrossing !== e;

export function pairSignals(nodes) {
  for (const n of nodes) {
    if (!n.light || n.insideCrossing || n.degree !== 2) continue;
    for (const first of [n.first, n.second]) {
      let a = n,
        e = first,
        d = 0;
      while ((d += e.len) <= 21) {
        const b = e.a === a ? e.b : e.a;
        if (b.degree !== 2 || b.insideCrossing) break;
        if (b.light) {
          n.insideCrossing = first;
          b.insideCrossing = e;
          n.cycle = b.cycle = Math.min(n.i, b.i) % 9;
          break;
        }
        a = b;
        const next = b.first === e ? b.second : b.first;
        if (Math.abs(Math.cos(next.h - first.h)) < 0.92 || next.one !== first.one) break;
        e = next;
      }
      if (n.insideCrossing) break;
    }
  }
}

export const MARK = Object.freeze({
  lineHalf: 0.075,          // m: half the width of a line (15 cm of paint)
  edgeInset: 0.5,           // m: an edge line lies this far inside the edge of the carriageway (a street without a hard shoulder) ...
  edgeInsetMin: 0.35,       // ... and never closer to it than this
  singleLaneMinHw: 1.6,     // m: ... but a one-way road of a single lane at least this wide (half width) has its edge lines (roads9)
  edgeMinHw: 3.5,           // m: a street narrower than this (half width) has no edge lines (a motorway, a trunk road and their slip roads always have them)
  shoulderLeft: 0.15,       // the share of the shoulder of a motorway / trunk carriageway on its LEFT (the median side): the rest is the hard shoulder on the right
  shoulderLeftMin: 0.25,    // m
  shoulderLeftMax: 0.6,     // m
  dashPeriod: 9,            // m: a dashed line is DASH_LENGTH of paint every DASH_PERIOD
  dashLength: 3,
  taperRatio: 12,           // m of length per m of lateral shift: a line that moves (a lane is added / dropped) moves at 1 : 12 ...
  taperMin: 8,             // ... over at least this length
  cutStep: 0.5,             // m: the resolution of the cut along a line
  cutInside: 0.05,          // m: a line point this deep inside ANOTHER carriageway is cut
  levelApart: 1.2,          // m: two carriageways whose beds differ by more than this are at two levels (a bridge over the road): no cut
  minPiece: 3.0,            // m: a piece of a solid line shorter than this after the cuts is a fragment: not painted (a sliver between two junction mouths)
  minDash: 0.6,             // m: nor a dash cut shorter than this (tile-mesh.js)
  onRoad: 0.15,             // m: a line is painted only where the terrain's carriageway paint lies at least this far around it (tile-mesh.js): never up a wall or a ramp
  cell: 32,                 // m: the grid of the pieces (one LOD 0 tile)
  deckLevel: 1.0,           // m: a line of a carved way lies ON a deck where the deck top is within this of the way's bed (else the deck is a bridge over it)
  deckLift: 0.035,          // m: the paint on a deck lies this far over its asphalt (deck-shape.js PAINT_LIFT)
});

/* The lanes of a class: the lane width (bake_roads.py ROAD_KINDS) and whether its carriageway has a hard shoulder on the right (asymmetric layout). */
const LANE_WIDTH = { motorway: 3.65, trunk: 3.5, primary: 3.4, secondary: 3.3, tertiary: 3.2 };
const SHOULDER_CLASSES = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link']);
const parentClass = (kind) => kind.replace(/_link$/, '');


/**
 * The lines of ONE way, in the frame of the way (offset positive = to the right of the way's direction): [{ role: 'edge' | 'centre' | 'divider', o, dashed }].
 *  - a one-way carriageway: the edge lines and DASHED dividers between its lanes (a single lane has no centre line); a motorway / trunk carriageway has its lanes on the left and the
 *    hard shoulder on the right;
 *  - a two-way road: the centre line (dashed on a primary / secondary of up to three lanes, solid on a trunk road or a road of four lanes and more), dashed dividers between the lanes of
 *    one direction, the edge lines on a wide street.
 */
export function laneLayout(road) {
  const hw = Math.max(0.8, road.width / 2);
  const cls = parentClass(road.kind);
  const laneW = LANE_WIDTH[cls] || 3.2;
  const lanes = Math.max(1, road.lanes || (road.oneway ? 1 : 2));
  const shoulder = SHOULDER_CLASSES.has(road.kind);
  const lines = [];
  if (road.oneway) {
    const usable = 2 * hw - 2 * MARK.edgeInsetMin;
    const w = Math.min(laneW, usable / lanes);
    let left;
    if (shoulder) {
      const margin = 2 * hw - lanes * w;
      left = -hw + Math.min(MARK.shoulderLeftMax, Math.max(MARK.shoulderLeftMin, margin * MARK.shoulderLeft));
    } else left = -(lanes * w) / 2;
    const right = left + lanes * w;
    // (roads9: a one-way main road of a single lane - Route d'Esch, the one-way arms of the boulevards - has its two edge lines: with no centre line and no divider it was bare tarmac)
    if (shoulder || hw >= MARK.edgeMinHw || (lanes === 1 && hw >= MARK.singleLaneMinHw)) {
      lines.push({ role: 'edge', o: shoulder ? left : Math.max(left, -hw + MARK.edgeInset), dashed: false, side: -1 });
      lines.push({ role: 'edge', o: shoulder ? right : Math.min(right, hw - MARK.edgeInset), dashed: false, side: 1 });
    }
    for (let k = 1; k < lanes; k++) lines.push({ role: 'divider', o: left + k * w, dashed: true, side: 0 });
    return lines;
  }
  // two-way: lanes split evenly between the two directions (an odd lane count: equal lanes, all dividers dashed)
  if (lanes % 2 === 1 && lanes >= 3) {
    const w = Math.min(laneW, (2 * hw - 2 * MARK.edgeInsetMin) / lanes);
    const left = -(lanes * w) / 2;
    if (shoulder || hw >= MARK.edgeMinHw) {
      lines.push({ role: 'edge', o: Math.max(left, -hw + MARK.edgeInset), dashed: false, side: -1 });
      lines.push({ role: 'edge', o: Math.min(-left, hw - MARK.edgeInset), dashed: false, side: 1 });
    }
    for (let k = 1; k < lanes; k++) lines.push({ role: k * 2 === lanes ? 'centre' : 'divider', o: left + k * w, dashed: true, side: 0 });
    return lines;
  }
  const perSide = Math.max(1, Math.floor(lanes / 2));
  const w = Math.min(laneW, (hw - MARK.edgeInsetMin) / perSide);
  if (shoulder || hw >= MARK.edgeMinHw) {
    const e = shoulder ? perSide * w : Math.min(perSide * w, hw - MARK.edgeInset);
    lines.push({ role: 'edge', o: -e, dashed: false, side: -1 });
    lines.push({ role: 'edge', o: e, dashed: false, side: 1 });
  }
  const solidCentre = road.info.lines === 2 || perSide >= 2;
  lines.push({ role: 'centre', o: 0, dashed: !solidCentre, side: 0 });
  for (let k = 1; k < perSide; k++) {
    lines.push({ role: 'divider', o: -k * w, dashed: true, side: 0 });
    lines.push({ role: 'divider', o: k * w, dashed: true, side: 0 });
  }
  return lines;
}
