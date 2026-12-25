/* Aircraft proportions, all in metres. X = distance behind the nose tip, Y = height above the fuselage centre line, z = to the side (right positive).
 * Generic shapes: each type mixes several real aircraft of its class. The model origin is the ground under the main gear (X = gearX). */

/* Profiles in fuselage heights: [X, top, bottom, half width] from the nose tip, and the same measured forward from the tail tip. */
const NOSE_JET = [[0, -.16, -.16, 0], [.025, -.085, -.225, .085], [.1, .0, -.3, .18], [.24, .085, -.37, .277], [.4, .155, -.42, .352], [.62, .335, -.455, .42], [.82, .428, -.478, .458], [1.1, .48, -.494, .487], [1.5, .5, -.5, .5]];
const NOSE_SHARP = [[0, -.2, -.2, 0], [.03, -.135, -.255, .07], [.12, -.055, -.32, .158], [.32, .04, -.385, .27], [.56, .12, -.43, .36], [.84, .32, -.46, .425], [1.08, .425, -.48, .465], [1.45, .485, -.496, .492], [1.9, .5, -.5, .5]];
const NOSE_BIZ = [[0, -.22, -.22, 0], [.035, -.16, -.27, .065], [.14, -.08, -.33, .15], [.36, .015, -.395, .26], [.64, .105, -.435, .355], [.94, .31, -.465, .425], [1.22, .425, -.485, .468], [1.62, .485, -.496, .494], [2.05, .5, -.5, .5]];
const NOSE_OLDIE = [[0, -.08, -.08, 0], [.03, .02, -.18, .11], [.12, .11, -.28, .225], [.28, .2, -.37, .335], [.5, .27, -.435, .415], [.76, .42, -.47, .462], [1.05, .482, -.49, .488], [1.45, .5, -.5, .5]];
const NOSE_HELI = [[0, -.18, -.18, 0], [.04, -.04, -.3, .16], [.14, .08, -.4, .29], [.32, .22, -.46, .4], [.56, .37, -.49, .468], [.85, .465, -.5, .494], [1.2, .5, -.5, .5]];
const NOSE_JUMBO = [[0, -.13, -.13, 0], [.025, -.04, -.215, .095], [.1, .07, -.3, .2], [.22, .2, -.37, .3], [.36, .35, -.42, .375], [.55, .5, -.462, .44], [.8, .5, -.488, .482], [1.1, .5, -.498, .497], [1.4, .5, -.5, .5]];
const TAIL_JET = [[0, .335, .235, .035], [.08, .37, .19, .075], [.45, .425, .09, .16], [1, .468, -.06, .272], [1.6, .492, -.225, .378], [2.3, .5, -.39, .463], [2.9, .5, -.475, .495], [3.4, .5, -.5, .5]];
const TAIL_HIGH = [[0, .36, .2, .03], [.1, .4, .14, .08], [.6, .455, .0, .19], [1.3, .485, -.16, .32], [2.1, .497, -.33, .43], [2.9, .5, -.46, .488], [3.5, .5, -.5, .5]];
const TAIL_OLDIE = [[0, .28, .12, .04], [.14, .33, .05, .1], [.65, .405, -.1, .22], [1.3, .462, -.26, .34], [2.05, .492, -.4, .44], [2.8, .5, -.482, .49], [3.4, .5, -.5, .5]];
const TAIL_HELI = [[0, .22, .05, .065], [.2, .24, .03, .08], [1.2, .27, -.01, .115], [2.15, .31, -.06, .155], [2.55, .41, -.22, .3], [2.95, .48, -.42, .44], [3.35, .5, -.5, .5]];

const narrowBase = {
  size: 'M', span: 35.8, height: 11.8, body: { h: 4.1, w: 3.95, cy: 3.72, nose: NOSE_JET, tail: TAIL_JET },
  cockpit: { x0: .43, x1: .82 }, belly: { len: 9.5, drop: .42, wide: 1.06 },
  engines: [{ z: 5.75, r: 1.14, len: 4.6, ahead: 3.0, y: -2.0, fan: 20 }],
  winglet: { h: 2.35, sweep: .75, chord: .5 },
  gear: { nose: { X: 5.1, wheels: 2, r: .38, w: .24, retract: 'fwd' }, main: [{ z: 3.8, bogie: 1, r: .58, w: .42, gap: .92, top: -1.15 }] },
};

export const TYPES = {
  prop: {
    size: 'S', length: 29.6, span: 27, height: 8.2, gearX: 14.4, body: { h: 2.75, w: 2.72, cy: 2.5, nose: NOSE_SHARP, tail: TAIL_HIGH },
    cockpit: { x0: .6, x1: 1.0 }, belly: null,
    wing: { y: 1.42, X: 11.95, high: true, dihedral: .035, root: 0, t: [.18, .13], stations: [[0, 0, 3.15], [4.9, .02, 3.1], [13.3, .72, 1.5]], flap: [[1.6, 3.55, .72], [5.2, 9.2, .72]], aileron: [9.4, 13.0, .73] },
    engines: [{ z: 4.25, r: .72, len: 7.6, ahead: 2.55, y: 1.05, prop: 2.02, blades: 6 }],
    fin: { X: 23.1, chord: 5.0, top: 5.45, tip: 2.85, sweep: .62, dorsal: 3.4 }, stab: { tee: true, span: 9.2, X: 25.95, chord: 2.15, tip: 1.3, sweep: .2, dihedral: 0 },
    gear: { nose: { X: 2.85, wheels: 2, r: .3, w: .2, retract: 'fwd' }, main: [{ z: 4.25, bogie: 1, r: .5, w: .3, gap: .5, top: .72, retract: 'aft' }] },
    doors: { front: 3.9, rear: 22.0, hold: 23.2, h: 1.72, w: .76, sill: -.62 }, windows: { from: 5.3, to: 21.2, pitch: .8, y: .28, w: .3, h: .42 },
  },
  regio: {
    size: 'S', length: 32.6, span: 25, height: 7.7, gearX: 18.0, body: { h: 2.75, w: 2.7, cy: 2.28, nose: NOSE_SHARP, tail: TAIL_HIGH },
    cockpit: { x0: .6, x1: 1.02 }, belly: { len: 6.6, drop: .3, wide: 1.1 },
    wing: { y: -1.02, X: 13.3, dihedral: .055, root: 0, t: [.13, .1], stations: [[0, 0, 5.4], [3.7, 1.95, 3.25], [11.55, 5.75, 1.25]], flap: [[1.55, 3.6, .74], [3.8, 8.3, .72]], aileron: [8.5, 11.2, .74] },
    winglet: { h: 1.25, sweep: .8, chord: .45 },
    engines: [{ z: 2.32, r: .76, len: 4.3, X: 22.3, y: .62, rear: true, fan: 18 }],
    fin: { X: 26.0, chord: 5.0, top: 5.15, tip: 2.95, sweep: .62, dorsal: 2.2 }, stab: { tee: true, span: 8.7, X: 29.4, chord: 2.5, tip: 1.15, sweep: .5, dihedral: -.03 },
    gear: { nose: { X: 3.7, wheels: 2, r: .26, w: .18, retract: 'fwd' }, main: [{ z: 2.05, bogie: 1, r: .47, w: .3, gap: .5, top: -.85 }] },
    doors: { front: 4.6, rear: null, hold: 22.0, h: 1.75, w: .8, sill: -.62 }, windows: { from: 6.4, to: 21.4, pitch: .8, y: .32, w: .28, h: .4 },
  },
  narrow: {
    ...narrowBase, length: 37.6, gearX: 17.8,
    wing: { y: -1.22, X: 11.2, dihedral: .088, root: 0, t: [.145, .105], stations: [[0, 0, 7.7], [6.3, 3.25, 4.0], [16.95, 8.75, 1.65]], flap: [[2.15, 5.95, .74], [6.45, 12.6, .72]], aileron: [12.85, 16.3, .74] },
    fin: { X: 29.0, chord: 6.0, top: 8.05, tip: 2.0, sweep: .72, dorsal: 2.4 }, stab: { span: 12.5, X: 32.0, chord: 3.9, tip: 1.4, sweep: .6, dihedral: .105, y: .95 },
    doors: { front: 5.1, rear: 30.2, hold: 9.2, holdRear: 25.6, h: 1.86, w: .84, sill: -.62 }, windows: { from: 7.0, to: 29.2, pitch: .53, y: .42, w: .25, h: .36 },
  },
  narrowL: {
    ...narrowBase, length: 44.5, gearX: 21.9,
    wing: { y: -1.22, X: 15.1, dihedral: .088, root: 0, t: [.145, .105], stations: [[0, 0, 7.9], [6.3, 3.25, 4.15], [16.95, 8.75, 1.65]], flap: [[2.15, 5.95, .74], [6.45, 12.6, .72]], aileron: [12.85, 16.3, .74] },
    fin: { X: 35.9, chord: 6.0, top: 8.05, tip: 2.0, sweep: .72, dorsal: 2.4 }, stab: { span: 12.5, X: 38.9, chord: 3.9, tip: 1.4, sweep: .6, dihedral: .105, y: .95 },
    doors: { front: 5.1, rear: 37.1, hold: 10.6, holdRear: 31.5, h: 1.86, w: .84, sill: -.62 }, windows: { from: 7.0, to: 36.1, pitch: .53, y: .42, w: .25, h: .36 },
  },
  wide: {
    size: 'L', length: 62.6, span: 60, height: 17, gearX: 32.2, body: { h: 5.85, w: 5.7, cy: 5.05, nose: NOSE_JET, tail: TAIL_JET },
    cockpit: { x0: .43, x1: .74 }, belly: { len: 17.5, drop: .55, wide: 1.07 },
    wing: { y: -1.75, X: 18.9, dihedral: .085, root: 0, t: [.14, .1], stations: [[0, 0, 13.0], [9.6, 6.0, 7.3], [28.4, 18.0, 2.55]], flap: [[3.0, 8.9, .75], [9.9, 19.4, .73]], aileron: [20.2, 27.2, .75] },
    winglet: { h: 2.6, sweep: 1.1, chord: .4 },
    engines: [{ z: 9.5, r: 1.78, len: 6.9, ahead: 4.6, y: -2.85, fan: 22 }],
    fin: { X: 49.6, chord: 9.0, top: 11.95, tip: 3.1, sweep: .76, dorsal: 3.2 }, stab: { span: 19.6, X: 53.4, chord: 6.4, tip: 2.2, sweep: .64, dihedral: .09, y: 1.25 },
    gear: { nose: { X: 6.8, wheels: 2, r: .52, w: .36, retract: 'fwd' }, main: [{ z: 5.2, bogie: 2, r: .7, w: .5, gap: 1.4, base: 1.95, top: -1.65 }] },
    doors: { front: 6.0, rear: 51.0, hold: 13.2, holdRear: 43.6, h: 1.95, w: 1.05, sill: -.55 }, windows: { from: 8.6, to: 49.4, pitch: .56, y: .62, w: .27, h: .42 },
  },
  freighter: {
    size: 'L', length: 61, span: 54, height: 17.6, gearX: 33.2, cargo: true, body: { h: 6, w: 6, cy: 5.15, nose: NOSE_JET, tail: TAIL_JET },
    cockpit: { x0: .43, x1: .72 }, belly: { len: 17, drop: .5, wide: 1.05 },
    wing: { y: -1.75, X: 19.6, dihedral: .095, root: 0, t: [.14, .1], stations: [[0, 0, 13.6], [8.8, 6.4, 7.5], [25.6, 18.4, 2.6]], flap: [[3.1, 8.0, .75], [9.2, 17.6, .73]], aileron: [18.3, 24.4, .75] },
    winglet: { h: 2.5, sweep: .9, chord: .55 },
    engines: [{ z: 8.6, r: 1.6, len: 6.4, ahead: 4.3, y: -2.75, fan: 20 }, { z: 0, r: 1.5, len: 12.2, X: 47.8, y: 4.75, tailMount: true, fan: 20 }],
    fin: { X: 49.2, chord: 9.4, top: 12.4, tip: 3.8, sweep: .72, dorsal: 0 }, stab: { span: 18.4, X: 51.8, chord: 7.0, tip: 2.6, sweep: .66, dihedral: .12, y: .9 },
    gear: { nose: { X: 7.0, wheels: 2, r: .5, w: .36, retract: 'fwd' }, main: [{ z: 5.25, bogie: 2, r: .68, w: .5, gap: 1.35, base: 1.65, top: -1.65 }] },
    doors: { front: 6.0, rear: null, hold: 14.0, holdRear: 43.0, h: 1.95, w: 1.05, sill: -.55, cargo: { X0: 8.4, X1: 12.4, y0: -.4, y1: 2.35 } }, windows: null,
  },
  jumbo: {
    size: 'XL', length: 72, span: 68, height: 19.4, gearX: 35.2, body: { h: 6.6, w: 6.5, cy: 5.5, nose: NOSE_JUMBO, tail: TAIL_JET, hump: { top: 4.55, r: 2.62, x0: 1.4, x1: 5.6, x2: 17.5, x3: 25.5 } },
    cockpit: { deck: true }, belly: { len: 21, drop: .5, wide: 1.06 }, upperDeck: true,
    wing: { y: -1.95, X: 18.6, dihedral: .1, root: 0, t: [.135, .09], stations: [[0, 0, 17.0], [12.4, 10.3, 8.9], [32.6, 25.6, 3.1]], flap: [[3.4, 11.2, .77], [12.8, 20.2, .74]], aileron: [22.9, 31.3, .75] },
    winglet: { h: 2.3, sweep: 1.2, chord: .4 },
    engines: [{ z: 11.8, r: 1.62, len: 6.3, ahead: 4.4, y: -2.6, fan: 22 }, { z: 21.2, r: 1.62, len: 6.3, ahead: 4.2, y: -1.75, fan: 22 }],
    fin: { X: 56.3, chord: 11.4, top: 13.9, tip: 3.9, sweep: .84, dorsal: 3 }, stab: { span: 22.4, X: 61.0, chord: 7.8, tip: 2.6, sweep: .74, dihedral: .11, y: 1.3 },
    gear: { nose: { X: 7.9, wheels: 2, r: .6, w: .42, retract: 'fwd' }, main: [{ z: 5.5, dX: -1.6, bogie: 2, r: .64, w: .46, gap: 1.12, base: 1.5, top: -1.7 }, { z: 1.95, dX: 1.7, bogie: 2, r: .64, w: .46, gap: 1.12, base: 1.5, top: -2.3, retract: 'fwd' }] },
    doors: { front: 9.2, rear: 55.0, hold: 14.5, holdRear: 46.5, h: 1.95, w: 1.05, sill: -.55, noseX: 2.1, cargo: { X0: 45.6, X1: 49.2, y0: -.4, y1: 2.6 } }, windows: { from: 11.5, to: 53, pitch: .6, y: .5, w: .27, h: .4, upper: { from: 7.6, to: 17.0, y: 3.35 } },
  },
  heli: {
    size: 'S', heli: true, length: 16.4, bodyLen: 14.5, span: 13.8, height: 4.85, gearX: 6.4,
    body: { h: 2.35, w: 2.3, cy: 1.85, nose: NOSE_HELI, tail: TAIL_HELI },
    cockpit: { x0: .34, x1: .82, style: 'heli' }, belly: null,
    /* stub-wing / sponson footprint used for nav lights, fuel anchor and renderer metadata */
    wing: { y: -.72, X: 5.0, dihedral: 0, root: 0, t: [.22, .16], stations: [[0, 0, 2.3], [1.2, .1, 1.8], [1.75, .2, 1.3]], flap: [], aileron: null },
    engines: [{ z: 0, r: .5, len: 3.6, X: 5.6, y: 1.55, rotor: 6.9, blades: 4 }, { z: 0, r: .2, len: .8, X: 13.85, y: 1.66, tailRotor: 1.32, blades: 4 }],
    fin: { X: 12.9, chord: 1.75, top: 3.0, tip: .95, sweep: .46, dorsal: 1.0 },
    stab: { span: 3.2, X: 11.1, chord: .72, tip: .56, sweep: .08, dihedral: 0, y: .32 },
    gear: { nose: { X: 1.95, wheels: 2, r: .22, w: .14, retract: 'fwd' }, main: [{ z: 1.48, bogie: 1, r: .34, w: .22, gap: .38, top: -.72, retract: 'aft' }] },
    doors: { front: 4.7, rear: null, hold: 7.1, h: 1.32, w: 1.25, sill: -.72, slide: true },
    windows: { from: 3.15, to: 6.0, pitch: .92, y: .12, w: .62, h: .56 },
  },
  bizjet: {
    size: 'S', length: 23.4, span: 22.0, height: 6.6, gearX: 12.6,
    body: { h: 2.52, w: 2.52, cy: 2.24, nose: NOSE_BIZ, tail: TAIL_HIGH },
    cockpit: { x0: .68, x1: 1.08 }, belly: { len: 5.4, drop: .24, wide: 1.08 },
    wing: { y: -.96, X: 9.0, dihedral: .055, root: 0, t: [.125, .095], stations: [[0, 0, 4.4], [3.3, 1.7, 2.7], [10.1, 5.2, 1.05]], flap: [[1.4, 3.2, .74], [3.4, 7.1, .72]], aileron: [7.3, 9.8, .74] },
    winglet: { h: 1.55, sweep: .95, chord: .42 },
    engines: [{ z: 2.08, r: .64, len: 3.7, X: 15.2, y: .52, rear: true, fan: 18 }],
    fin: { X: 17.8, chord: 3.9, top: 4.22, tip: 2.2, sweep: .72, dorsal: 2.4 },
    stab: { tee: true, span: 7.4, X: 20.6, chord: 2.05, tip: .95, sweep: .58, dihedral: -.02 },
    gear: { nose: { X: 3.0, wheels: 2, r: .24, w: .16, retract: 'fwd' }, main: [{ z: 1.85, bogie: 1, r: .42, w: .26, gap: .44, top: -.78 }] },
    doors: { front: 4.15, rear: null, hold: 14.5, h: 1.58, w: .74, sill: -.56 },
    windows: { from: 5.7, to: 13.8, pitch: 1.15, y: .28, w: .44, h: .34 },
  },
  oldie: {
    size: 'M', metal: true, length: 33.4, span: 36.2, height: 7.4, gearX: 16.4,
    body: { h: 3.55, w: 3.35, cy: 3.35, nose: NOSE_OLDIE, tail: TAIL_OLDIE, arch: .48 },
    cockpit: { x0: .46, x1: .82, style: 'oldie' }, belly: { len: 7.2, drop: .28, wide: 1.05 },
    wing: { y: -1.12, X: 11.4, dihedral: .075, root: 0, t: [.16, .11], stations: [[0, 0, 5.4], [5.8, .7, 4.1], [18.1, 2.3, 1.55]], flap: [[2.0, 4.6, .74], [5.4, 12.2, .73]], aileron: [12.5, 17.3, .75] },
    engines: [
      { z: 5.0, r: .76, len: 4.5, ahead: 2.15, y: -.62, prop: 2.25, blades: 3, radial: true },
      { z: 10.1, r: .72, len: 3.9, ahead: 1.75, y: -.22, prop: 2.15, blades: 3, radial: true },
    ],
    fin: { X: 28.2, chord: 3.5, top: 4.05, tip: 1.85, sweep: .18, dorsal: 1.6, triple: { top: 2.9, bot: -1.35, chord: 3.1, tip: 1.55 } },
    stab: { span: 14.8, X: 28.4, chord: 3.4, tip: 2.2, sweep: .12, dihedral: .04, y: .75 },
    gear: { nose: { X: 4.4, wheels: 2, r: .36, w: .22, retract: 'fwd' }, main: [{ z: 4.6, bogie: 1, r: .6, w: .38, gap: .78, top: -.92, retract: 'fwd' }] },
    doors: { front: 6.2, rear: 25.0, hold: 9.2, holdRear: 22.0, h: 1.78, w: .82, sill: -.74 },
    windows: { from: 7.8, to: 23.8, pitch: .96, y: .32, w: .4, h: .4, round: true },
  },
};

/* Height the whole model sits at: y of the fuselage centre line above the ground. */
export const toLocal = (spec, X, Y, z) => [spec.gearX - X, spec.body.cy + Y, z];

/* Contact points in model space (y = the real sill height, not the ground). Left side of the plane is negative z. */
export function anchorPoints(spec) {
  const { doors: d, body: b } = spec, half = b.w / 2;
  const wing = spec.wing, mid = wing.stations[1], fuelZ = spec.heli ? half + .3 : Math.max(half + 1.2, wing.stations[2][0] * (spec.engines[0].prop ? .64 : .55));
  const holdX = d.hold ?? d.front + 4;
  return {
    stairsFront: toLocal(spec, d.front, d.sill, -half * .97), stairsRear: toLocal(spec, d.rear ?? d.front, d.sill, -half * .97),
    bridge: toLocal(spec, d.front, d.sill, -half * .97), catering: toLocal(spec, d.front, spec.heli ? -.12 : d.sill, half * .97),
    bags: spec.size === 'S' ? toLocal(spec, holdX, spec.heli ? -.55 : d.sill, half * .85) : toLocal(spec, d.holdRear ?? holdX, -b.h * .33, half * .88),
    fuel: spec.heli ? toLocal(spec, 6.0, -.6, fuelZ) : toLocal(spec, wing.X + mid[1] + (fuelZ - mid[0]) * .5 + mid[2] * .22, wing.y + wing.dihedral * fuelZ - .3, fuelZ),
    cockpit: toLocal(spec, spec.upperDeck ? 6.4 : spec.heli ? 2.2 : b.h * (spec.cockpit.x1 + .1), spec.upperDeck ? 3.25 : b.h * .24, -.53),
    tug: [spec.gearX - spec.gear.nose.X, 0, 0],
  };
}
