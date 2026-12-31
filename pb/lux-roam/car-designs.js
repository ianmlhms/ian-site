/* The three cars of the player (hatch, coupe, taxi) and the shapes of the traffic, as numbers for car-body.js.
 *
 * Pure data and paint, no THREE. +x is the front, +y is up, +z the right hand side, the ground is y = 0. An everyday car comes out of family(): a few
 * lengths and heights. The coupé is drawn by hand. All of them are inventions: no maker's name, badge or face. */
import { LOOK } from './car-body.js';

const wide = (half, front, rear, tail) => [[rear, half * tail], [rear + 0.45, half * 0.965], [rear + 1.2, half], [front - 1.3, half * 0.995], [front - 0.5, half * 0.97], [front, half * 0.92]];

/* ---- what is painted on the bodies ---- */

/** Side windows between the pillars, given as [x of the lower edge, x of the upper edge] pairs from the front to the back. */
function windows(g, edges, low = 0.1, high = 0.88) {
  for (let i = 0; i + 1 < edges.length; i += 2) {
    const [[a, b], [c, d]] = [edges[i], edges[i + 1]];
    g.glass([['cs', a, low], ['cs', b, high], ['cs', d, high], ['cs', c, low]], 12);
  }
}
/** Head rests and the edge of the seats, seen through a window. */
function seats(g, where, at, width) {
  g.fill([[where, at - width, 0.1], [where, at - width * 0.9, 0.44], [where, at + width * 0.9, 0.44], [where, at + width, 0.1]], ['#2b3239', '#12161b'], 14);
  g.fill([[where, at - width * 0.5, 0.42], [where, at - width * 0.45, 0.64], [where, at + width * 0.45, 0.64], [where, at + width * 0.5, 0.42]], ['#333b43', '#1a1f25'], 12);
}
function rearWindow(g, edge, { low = 0.14, high = 0.86, wiper = false } = {}) {
  const pane = [['cr', 0, low], ['cr', edge * 1.03, low], ['cr', edge, high], ['cr', 0, high]];
  g.glass(pane, 16).inside(pane, 16, () => {
    seats(g, 'cr', edge * 0.52, 0.12);
    for (let k = 1; k < 8; k++) g.line([['cr', 0, low + (high - low) * (k / 8)], ['cr', edge * 0.94, low + (high - low) * (k / 8)]], 'rgba(150,120,90,.20)', 1.4);
    g.fill([['cr', 0, high - 0.1], ['cr', edge, high - 0.1], ['cr', edge, high + 0.1], ['cr', 0, high + 0.1]], 'rgba(6,7,9,.75)', 2);
  });
  if (wiper) g.line([['cr', 0, low + 0.03], ['cr', edge * 0.5, low + 0.1]], '#050506', 5);
}
function windscreen(g, edge) {
  const pane = [['cf', 0, 0.03], ['cf', edge * 1.04, 0.03], ['cf', edge, 0.92], ['cf', 0, 0.92]];
  g.glass(pane, 16).inside(pane, 16, () => {
    g.fill([['cf', 0, 0.02], ['cf', edge * 1.05, 0.02], ['cf', edge * 1.05, 0.2], ['cf', 0, 0.26]], ['#2b3138', '#0c0e11'], 6);
    seats(g, 'cf', edge * 0.5, 0.11);
    g.fill([['cf', 0, 0.8], ['cf', 0.07, 0.8], ['cf', 0.07, 0.95], ['cf', 0, 0.95]], '#07080a', 4);
  });
  g.line([['cf', 0.02, 0.045], ['cf', edge * 0.86, 0.07]], '#060607', 5);
}
/** The strip of cladding from the front to the tail along the sill. */
function sill(g, d, height, colour = '#191a1d') {
  const { front, rear, corner } = d.lower, at = (y) => [['r', 0, y], ['r', 0.6, y], ['s', rear + corner[0] + 0.02, y], ['s', 0, y], ['s', front - corner[1] - 0.02, y], ['f', 0.6, y], ['f', 0, y]];
  g.fill([...at(0.1), ...at(height).reverse()], colour, 1);
  g.line(at(height + 0.004), 'rgba(0,0,0,.35)', 3);
}
function doors(g, xs, low, high) { for (const [a, b] of xs) g.gap([['s', a, low], ['s', a + 0.015, (low + high) / 2], ['s', b, high]]); }
function handle(g, x, y) {
  g.line([['s', x + 0.1, y - 0.012], ['s', x - 0.1, y - 0.012]], 'rgba(0,0,0,.45)', 11).line([['s', x + 0.095, y], ['s', x - 0.095, y]], 'rgba(255,255,255,.34)', 6);
}

/* ---- an everyday car ---- */

const SILL = 0.31;
/** `d`: length, half, height of nose / hood / belt / deck / roof, and the x of the windscreen and the rear window. */
function family(d) {
  const { half, front, rear } = d, H = d.roof, hood = d.hood, belt = d.belt, low = d.low ?? 0.2;
  const [axleF, axleR] = d.axles, y = (v) => v * (d.tall ?? 1);
  const design = {
    lower: {
      front, rear, corner: [Math.min(0.42, axleR - d.wheel.r - d.gap - rear - 0.01), Math.min(0.46, front - axleF - d.wheel.r - d.gap - 0.01)], round: [3.6, 2.7],
      width: wide(half, front, rear, d.tail ?? 0.93),
      bottom: [[rear, low + 0.1], [rear + 0.4, low + 0.02], [0, low], [front - 0.5, low], [front, low + 0.03]],
      top: [[rear, d.deck], [rear + 0.25, d.deck + 0.015], [d.glassEnd + 0.3, belt + 0.02], [0, belt - 0.015], [d.cowl, hood], [front - 0.55, hood - 0.11], [front - 0.2, d.nose], [front, d.nose - 0.05]],
      crown: [[rear, 0.03], [0, 0.05], [d.cowl, 0.05], [front - 0.4, 0.055], [front, 0.05]],
      side: [[0, 0.07], [0.05, 0.035], [0.14, 0.014], [0.3, 0.012], [0.46, 0.016], [0.6, 0.007], [0.68, 0], [0.71, 0.002], [0.76, 0.014], [0.86, 0.034], [0.95, 0.058], [1, 0.1]],
      tail: d.back ?? [[0, 0.11], [0.09, 0.05], [0.16, 0.005], [0.36, 0], [0.4, 0.012], [0.44, 0.04], [0.6, 0.045], [0.82, 0.045], [0.93, 0.05], [1, 0.1]],
      nose: [[0, 0.05], [0.1, 0], [0.42, 0], [0.5, 0.01], [0.66, 0.02], [0.8, 0.05], [0.92, 0.12], [1, 0.26]],
      ridge: 0.014, flare: d.flare ?? 0.024,
    },
    cabin: {
      base: { front: d.cowl + 0.12, rear: d.glassEnd, half: half - 0.075, corner: [d.rearCorner ?? 0.3, 0.5], round: [3.4, 2.5] },
      roof: { front: d.roofFront, rear: d.roofRear, half: half * (d.tumble ?? 0.735), corner: [0.24, 0.3], round: [3.6, 2.8] },
      height: [[d.roofRear, H - 0.055], [d.roofRear + 0.7, H - 0.028], [d.roofFront - 0.45, H - 0.03], [d.roofFront, H - 0.07]], crown: 0.03, bulge: 0.028,
    },
    wheel: { r: d.wheel.r, halfWidth: d.wheel.w, x: d.axles, z: half - d.wheel.w - 0.012, spokes: d.wheel.spokes, rim: d.wheel.rim, archGap: d.gap },
    mirror: { x: d.cowl - 0.22, y: belt + 0.075 },
    plates: [d.plateY, low + 0.2],
    plate: d.plate, sign: d.sign,
    skin(g) {
      const p = design.wheel.x, foot = y(SILL);
      sill(g, design, foot);
      // the bumper of the tail: a dark insert, reflectors, the joint to the tailgate
      g.fill([['r', 0, 0.1], ['r', 0.66, 0.1], ['r', 0.6, y(0.42)], ['r', 0, y(0.42)]], ['#26282c', '#101113'], 14);
      g.line([['r', 0.52, y(0.47)], ['r', 0.7, y(0.475)]], '#7d1015', 9);
      g.gap([['r', 0, y(0.535)], ['r', 0.6, y(0.535)], ['r', 0.72, y(0.56)], ['s', rear + design.lower.corner[0] + 0.05, y(0.6)]]);
      if (d.liftgate !== false) g.gap([['r', 0.5, y(0.55)], ['r', 0.6, y(0.66)], ['r', 0.62, d.deck - 0.02]]);
      const L = d.lamps;
      g.tail(L.tail, L.strips, L.round ?? 9);
      g.line([['r', L.white[0], L.white[2]], ['r', L.white[1], L.white[2]]], '#e9ebec', 9);
      if (d.bar) g.line([['r', 0, d.bar], ['r', L.tail[0][1], d.bar]], '#1a1c20', 13).line([['r', 0, d.bar], ['r', L.tail[0][1], d.bar]], '#8a1519', 4);
      g.line([['r', 0, d.deck - 0.075], ['r', 0.16, d.deck - 0.075]], 'rgba(10,10,14,.8)', 9);
      // the face: grille, intake, headlamps
      const n = d.nose;
      g.fill([['f', 0, low], ['f', 0.52, low], ['f', 0.62, y(0.33)], ['f', 0.48, y(0.42)], ['f', 0, y(0.42)]], ['#191b1f', '#0b0c0e'], 12);
      for (let k = 0; k < 3; k++) g.line([['f', 0, low + 0.07 + k * 0.05], ['f', 0.5, low + 0.07 + k * 0.05]], '#2b2e33', 3);
      g.fill([['f', 0, n - 0.18], ['f', 0.42, n - 0.17], ['f', 0.46, n - 0.09], ['f', 0, n - 0.085]], '#0d0e11', 8).line([['f', 0, n - 0.085], ['f', 0.46, n - 0.09]], '#b9bfc6', 4).line([['f', 0, n - 0.135], ['f', 0.42, n - 0.13]], '#33373d', 4);
      g.head([['f', 0.46, n - 0.185], ['f', 0.48, n - 0.075], ['f', 0.7, n - 0.045], ['s', front - design.lower.corner[1] - 0.03, n - 0.02], ['s', front - design.lower.corner[1] - 0.02, n - 0.09], ['f', 0.74, n - 0.18]],
        [['f', 0.56, n - 0.125], ['f', 0.67, n - 0.115]], [['f', 0.48, n - 0.178], ['f', 0.73, n - 0.17], ['f', 0.79, n - 0.1]], 10);
      g.fill([['f', 0.62, y(0.36)], ['f', 0.74, y(0.37)], ['f', 0.72, y(0.46)], ['f', 0.6, y(0.44)]], '#121316', 8);
      // the flanks
      doors(g, d.doors, foot + 0.02, belt - 0.03);
      g.gap([['s', p[1] + 0.52, foot + 0.02], ['s', d.doors[0][0], foot + 0.02]]);
      g.line([['s', front - 0.62, hood - 0.13], ['s', d.cowl - 0.05, hood - 0.025]], 'rgba(8,8,12,.7)', 3);
      for (const x of d.handles) handle(g, x, belt - 0.105);
      if (d.flag) {
        const from = p[0] - design.wheel.r - 0.12, to = p[1] + design.wheel.r + 0.12;
        for (const [at, colour] of [[0.735, '#c81f2f'], [0.705, '#f4f4f1'], [0.675, '#3fa3d8']]) g.fill([['s', from, at - 0.015], ['s', from - 0.05, at + 0.015], ['s', to - 0.05, at + 0.015], ['s', to, at - 0.015]], colour, 1);
      }
      // the bonnet and the tailgate on the lid
      g.gap([['t', d.cowl + 0.16, half - 0.16], ['t', front - 0.42, half - 0.2]]).gap([['t', front - 0.3, 0], ['t', front - 0.34, half * 0.5], ['t', front - 0.42, half - 0.2]]);
      // the glass. The pillars are gloss black, so that the windows read as one band
      const c = design.cabin, back = c.base.rear + c.base.corner[0], ahead = c.base.front - c.base.corner[1];
      const dlo = d.windows;
      g.fill([['cs', dlo[0][0] + 0.02, 0.07], ['cs', dlo[0][1] + 0.02, 0.92], ['cs', dlo.at(-1)[1] - 0.02, 0.92], ['cs', dlo.at(-1)[0] - 0.02, 0.07]], '#0c0d10', 14);
      windows(g, dlo);
      const [w0, w1] = [dlo[0], dlo[1]];
      seats(g, 'cs', (w0[0] + w1[0]) / 2 - 0.12, 0.13);
      if (dlo[2]) seats(g, 'cs', (dlo[2][0] + dlo[3][0]) / 2 - 0.1, 0.13);
      g.line([['cs', Math.min(ahead, dlo[0][0]), 0.075], ['cs', Math.max(back, dlo.at(-1)[0]), 0.075]], d.chrome ? '#aeb5bd' : '#050506', 4);
      rearWindow(g, d.rearGlass ?? 0.62, { wiper: d.liftgate !== false, low: d.rearLow ?? 0.16, high: 0.84 });
      windscreen(g, 0.66);
      g.line([['t', d.roofFront - 0.25, half * 0.6], ['t', d.roofRear + 0.12, half * 0.6]], 'rgba(8,8,10,.55)', 6);
      d.paint?.(g, design);
    },
    extras(b, shape, fine) {
      const x = rear, at = low + 0.09;
      for (const s of [1, -1]) for (const z of d.pipes ?? []) b.turned([x, at, s * z], 'x', [[0.12, 0.034], [-0.005, 0.034, LOOK.metal], [-0.005, 0.026, LOOK.metal], [0.05, 0.024, LOOK.under], [0.05, 0, LOOK.under]], fine ? 14 : 6);
      if (d.spoiler) {
        const s = d.spoiler, y0 = shape.roofY(d.roofRear + 0.1, 0) - 0.012, z = half * 0.6;
        b.blob([d.roofRear - s / 2 + 0.06, y0, 0], [s / 2 + 0.07, 0.02, z], LOOK.paint, 5, fine ? 8 : 4);
        b.box([d.roofRear - s, y0 - 0.005, 0], [0.006, 0.008, 0.16], { colour: [0.5, 0.05, 0.05], mat: [0.8, 0, 1, 0] });
      }
      if (d.rails) for (const s of [1, -1]) {
        const z = half * 0.625, y0 = shape.roofY(-0.6, z) + 0.035, middle = (d.roofFront + d.roofRear) / 2 - 0.05, l = (d.roofFront - d.roofRear) / 2 - 0.22;
        b.blob([middle, y0, s * z], [l, 0.013, 0.016], LOOK.steel, 6, fine ? 6 : 3);
        for (const e of [-1, 1]) b.box([middle + e * (l - 0.06), y0 - 0.02, s * z], [0.05, 0.02, 0.014], LOOK.black);
      }
      b.blob([d.roofRear + 0.3, shape.roofY(d.roofRear + 0.3, 0) + 0.02, 0], [0.07, 0.035, 0.018], LOOK.black, 2.2, fine ? 6 : 3);      // the aerial
    },
  };
  return design;
}

/* 1. The hatchback: a modern compact, 4.30 x 1.80 x 1.45 m. */
const HATCH = {
  id: 'hatch', name: 'Hatchback', defaultColour: 'blue',
  ...family({
    half: 0.9, front: 2.17, rear: -2.13, nose: 0.75, hood: 0.94, belt: 0.965, deck: 0.98, roof: 1.45, cowl: 0.86, roofFront: -0.02, roofRear: -1.72, glassEnd: -2.06, axles: [1.3, -1.32], gap: 0.05,
    wheel: { r: 0.345, w: 0.105, spokes: 5, rim: 'silver' }, plateY: 0.665, plate: 'LR 2026', spoiler: 0.2, pipes: [0.5],
    lamps: { tail: [['r', 0.46, 0.79], ['r', 0.44, 0.93], ['r', 0.72, 0.945], ['s', -1.6, 0.955], ['s', -1.66, 0.87], ['r', 0.74, 0.78]], strips: [[['r', 0.5, 0.895], ['r', 0.72, 0.905], ['s', -1.66, 0.925]], [['r', 0.5, 0.895], ['r', 0.52, 0.82], ['r', 0.72, 0.82]]], white: [0.5, 0.62, 0.765] },
    doors: [[0.82, 0.8], [-0.36, -0.3], [-1.3, -1.36]], handles: [-0.14, -1.02],
    windows: [[0.52, -0.42], [-0.3, -0.34], [-0.38, -0.42], [-1.22, -1.16], [-1.29, -1.23], [-1.66, -1.42]],
  }),
};

/* 3. The Lëtzebuerger taxi: a long estate in white with the colours of the flag along its flanks, roof rails and the lit sign. */
const TAXI = {
  id: 'taxi', name: 'Taxi', defaultColour: 'white',
  ...family({
    half: 0.91, front: 2.28, rear: -2.37, nose: 0.755, hood: 0.94, belt: 0.965, deck: 0.99, roof: 1.47, cowl: 0.98, roofFront: 0.12, roofRear: -2.02, glassEnd: -2.31, axles: [1.42, -1.42], gap: 0.05,
    wheel: { r: 0.345, w: 0.105, spokes: 10, rim: 'silver' }, plateY: 0.665, plate: 'TX 4210', pipes: [0.5], rails: true, flag: true, chrome: true, spoiler: 0.12,
    lamps: { tail: [['r', 0.4, 0.82], ['r', 0.38, 0.92], ['r', 0.7, 0.94], ['s', -1.86, 0.95], ['s', -1.9, 0.84], ['r', 0.72, 0.8]], strips: [[['r', 0.44, 0.885], ['r', 0.7, 0.9], ['s', -1.9, 0.915]], [['r', 0.44, 0.845], ['r', 0.7, 0.835], ['s', -1.94, 0.855]]], white: [0.46, 0.6, 0.79] },
    bar: 0.87,
    doors: [[0.92, 0.9], [-0.3, -0.24], [-1.28, -1.36]], handles: [-0.06, -1.02],
    windows: [[0.64, -0.28], [-0.22, -0.28], [-0.3, -0.36], [-1.2, -1.18], [-1.28, -1.26], [-1.94, -1.76]],
    sign: { x: -0.1, w: 0.56, d: 0.16, h: 0.13 },
  }),
};

/* 2. The coupé: a low sports car, 4.4 x 1.94 x 1.27 m: a long bonnet between two wings, a falling roof line, wide hips, a duck tail with a light bar. */
const COUPE = {
  id: 'coupe', name: 'Coupé', defaultColour: 'red',
  lower: {
    front: 2.22, rear: -2.18, corner: [0.55, 0.42], round: [3.1, 2.5],
    width: [[-2.18, 0.915], [-1.7, 0.95], [-1.2, 0.97], [-0.6, 0.925], [0.2, 0.9], [0.9, 0.915], [1.42, 0.945], [1.85, 0.93], [2.22, 0.87]],
    bottom: [[-2.18, 0.26], [-1.65, 0.17], [0, 0.15], [1.8, 0.14], [2.22, 0.16]],
    top: [[-2.18, 0.915], [-2, 0.915], [-1.75, 0.905], [-1.2, 0.925], [-0.5, 0.86], [0.4, 0.82], [0.9, 0.8], [1.42, 0.755], [1.85, 0.64], [2.1, 0.55], [2.22, 0.51]],
    crown: [[-2.18, 0.03], [-1.7, 0.02], [0, 0.03], [0.8, 0.03], [1.4, 0.005], [1.9, 0.03], [2.22, 0.03]],
    side: [[0, 0.075], [0.06, 0.04], [0.15, 0.016], [0.3, 0.014], [0.46, 0.016], [0.58, 0.004], [0.64, 0], [0.68, 0.003], [0.76, 0.022], [0.87, 0.05], [0.95, 0.08], [1, 0.13]],
    tail: [[0, 0.2], [0.13, 0.15], [0.2, 0.05], [0.26, 0.005], [0.4, 0], [0.45, 0.012], [0.49, 0.055], [0.7, 0.06], [0.8, 0.055], [0.84, 0.04], [0.9, -0.005], [0.95, -0.012], [1, 0.015]],
    nose: [[0, 0.04], [0.08, 0], [0.3, 0], [0.5, 0.012], [0.7, 0.045], [0.86, 0.11], [1, 0.26]],
    ridge: 0.035, flare: 0.026,
  },
  cabin: {
    base: { front: 0.9, rear: -1.93, half: [[-1.93, 0.71], [-1.2, 0.76], [-0.4, 0.8], [0.9, 0.8]], corner: [0.42, 0.55], round: [2.9, 2.4] },
    roof: { front: -0.2, rear: -0.98, half: [[-0.98, 0.555], [-0.2, 0.59]], corner: [0.2, 0.28], round: [3.2, 2.7] },
    height: [[-0.98, 1.185], [-0.6, 1.225], [-0.35, 1.225], [-0.2, 1.2]], crown: 0.03, bulge: 0.035,
  },
  wheel: { r: 0.355, halfWidth: 0.125, x: [1.42, -1.2], z: 0.822, spokes: 5, rim: 'dark', archGap: 0.042 },
  mirror: { x: 0.4, y: 0.91 },
  plates: [0.625, 0.335],
  plate: 'LR 2026',
  skin(g, d) {
    // the tail: diffuser, bumper joint, the dark panel with the light bar
    g.fill([['r', 0, 0.1], ['r', 0.7, 0.1], ['r', 0.66, 0.36], ['r', 0.56, 0.415], ['r', 0, 0.415]], ['#24262a', '#0b0c0e'], 14);
    g.fill([['r', 0.72, 0.4], ['r', 0.82, 0.42], ['r', 0.8, 0.53], ['r', 0.74, 0.5]], '#0e0f12', 8);
    g.gap([['r', 0, 0.545], ['r', 0.62, 0.55], ['r', 0.76, 0.6], ['s', -1.62, 0.66]]);
    const panel = [['r', 0, 0.725], ['r', 0.62, 0.725], ['r', 0.78, 0.705], ['s', -1.6, 0.735], ['s', -1.54, 0.81], ['r', 0.76, 0.83], ['r', 0, 0.83]];
    g.tail(panel, [[['r', 0, 0.785], ['r', 0.6, 0.785], ['r', 0.78, 0.79], ['s', -1.6, 0.785]], [['r', 0.42, 0.748], ['r', 0.62, 0.748], ['r', 0.77, 0.738]]], 10);
    g.line([['r', 0.4, 0.69], ['r', 0.56, 0.69]], '#eceeef', 8);
    g.line([['r', 0, 0.868], ['r', 0.7, 0.866]], 'rgba(0,0,0,.28)', 7).line([['r', 0, 0.936], ['r', 0.66, 0.922]], '#0d0e11', 9);
    g.line([['r', 0, 0.915], ['r', 0.13, 0.915]], '#7c1216', 5);
    // the nose
    g.fill([['f', 0, 0.12], ['f', 0.5, 0.12], ['f', 0.58, 0.3], ['f', 0.44, 0.41], ['f', 0, 0.42]], ['#1b1d21', '#08090b'], 14);
    for (let k = 0; k < 4; k++) g.line([['f', 0, 0.2 + k * 0.05], ['f', 0.48, 0.2 + k * 0.05]], '#292c31', 3);
    g.fill([['f', 0.64, 0.19], ['f', 0.78, 0.2], ['f', 0.8, 0.36], ['f', 0.68, 0.38]], '#0d0e11', 10);
    sill(g, d, 0.215, '#101114');
    g.head([['f', 0.5, 0.455], ['f', 0.5, 0.5], ['f', 0.68, 0.555], ['s', 1.74, 0.635], ['s', 1.79, 0.55], ['f', 0.74, 0.46]], [['f', 0.6, 0.498], ['f', 0.72, 0.52]], [['f', 0.52, 0.463], ['f', 0.74, 0.47], ['s', 1.82, 0.55]], 10);
    // the flanks: one long door, a vent behind the front wheel
    doors(g, [[0.66, 0.62], [-0.68, -0.66]], 0.235, 0.83);
    g.gap([['s', 0.66, 0.235], ['s', -0.68, 0.235]]);
    handle(g, -0.46, 0.735);
    g.fill([['s', 0.93, 0.4], ['s', 0.84, 0.64], ['s', 0.78, 0.64], ['s', 0.86, 0.4]], '#0b0c0e', 6);
    g.gap([['t', 1.06, 0.7], ['t', 1.9, 0.62]]).gap([['t', 2.0, 0], ['t', 1.98, 0.4], ['t', 1.9, 0.62]]);
    for (const z of [0.3, 0.36]) g.line([['t', 1.25, z], ['t', 1.05, z + 0.03]], 'rgba(8,8,10,.8)', 7);
    g.gap([['t', -1.6, 0.74], ['t', -2.02, 0.7]]);
    // the glass
    windows(g, [[0.4, -0.42], [-1.2, -0.84]], 0.1, 0.86);
    g.line([['cs', -0.66, 0.1], ['cs', -0.72, 0.86]], '#08090b', 10);
    seats(g, 'cs', -0.36, 0.13);
    rearWindow(g, 0.6, { low: 0.17, high: 0.93 });
    windscreen(g, 0.68);
    g.fill([['t', -0.2, 0], ['t', -0.24, 0.53], ['t', -0.94, 0.5], ['t', -0.96, 0]], '#0b0c0f', 10);
  },
  extras(b, shape) {
    for (const s of [1, -1]) {
      for (const z of [0.4, 0.51]) b.turned([-2.1, 0.315, s * z], 'x', [[0.1, 0.045], [-0.03, 0.045, LOOK.metal], [-0.03, 0.036, LOOK.metal], [0.05, 0.033, LOOK.under], [0.05, 0, LOOK.under]], 18);
      for (const z of [0.1, 0.24]) b.box([-2.06, 0.27, s * z], [0.09, 0.055, 0.008], LOOK.black);        // the fins of the diffuser
      b.box([0.1, 0.165, s * 0.875], [0.92, 0.014, 0.03], LOOK.black);
    }
    b.blob([1.98, 0.135, 0], [0.24, 0.012, 0.76], LOOK.black, 4, 8);                                     // the splitter
    b.blob([-0.86, shape.roofY(-0.86, 0) + 0.015, 0], [0.06, 0.03, 0.016], LOOK.black, 2.2, 6);
  },
};

export const CAR_DESIGNS = Object.freeze({ hatch: HATCH, coupe: COUPE, taxi: TAXI });
export const CAR_DESIGN_IDS = Object.freeze(Object.keys(CAR_DESIGNS));
/** The car of the game: Ian picked the coupé (9 Nov 2026); the others stay selectable with ?car=<id>. */
export const DEFAULT_CAR_DESIGN = 'coupe';

/* ---- the traffic ---- */

const lampsAt = (y, rear, edge = 0.46) => ({
  tail: [['r', edge, y - 0.1], ['r', edge - 0.02, y + 0.04], ['r', 0.72, y + 0.05], ['s', rear + 0.5, y + 0.05], ['s', rear + 0.46, y - 0.06], ['r', 0.74, y - 0.11]],
  strips: [[['r', edge + 0.04, y], ['r', 0.72, y + 0.01], ['s', rear + 0.46, y + 0.02]]], white: [edge + 0.04, edge + 0.16, y - 0.125],
});
/** The shapes of the traffic for the sizes in motor-pool.js. */
export function trafficDesigns(SPEC) {
  const common = (s, front) => ({ half: s.W / 2, front: s.L / 2, rear: -s.L / 2, axles: [front, front - s.wb], gap: 0.055, roof: s.roof, wheel: { r: s.wr, w: 0.105, spokes: 5, rim: 'silver' } });
  const saloon = (s, plate) => family({
    ...common(s, 1.44), nose: 0.76, hood: 0.94, belt: 0.955, deck: 0.99, cowl: 0.92, roofFront: 0.06, roofRear: -1.12, glassEnd: -1.86, rearCorner: 0.34, plateY: 0.68, plate, liftgate: false, chrome: true, pipes: [0.5], rearGlass: 0.6,
    lamps: lampsAt(0.875, s.L / -2, 0.42), doors: [[0.86, 0.84], [-0.3, -0.24], [-1.18, -1.2]], handles: [-0.08, -1], windows: [[0.58, -0.34], [-0.24, -0.3], [-0.32, -0.38], [-1.36, -1.02]],
    paint: (g) => g.gap([['t', -1.9, 0.72], ['t', s.L / -2 + 0.02, 0.68]]), sign: s.sign && { x: -0.4, w: 0.5, d: 0.16, h: 0.12 },
  });
  return {
    hatch: family({
      ...common(SPEC.hatch, 1.33), nose: 0.76, hood: 0.96, belt: 0.98, deck: 1, cowl: 0.84, roofFront: -0.04, roofRear: -1.7, glassEnd: -2.03, plateY: 0.68, plate: 'BK 3174', spoiler: 0.14,
      lamps: lampsAt(0.9, SPEC.hatch.L / -2), doors: [[0.8, 0.78], [-0.36, -0.3], [-1.24, -1.3]], handles: [-0.14, -1], windows: [[0.5, -0.42], [-0.3, -0.34], [-0.38, -0.42], [-1.62, -1.38]],
    }),
    sedan: saloon(SPEC.sedan, 'DV 6082'),
    taxi: saloon(SPEC.taxi, 'TX 1507'),
    estate: family({
      ...common(SPEC.estate, 1.46), nose: 0.76, hood: 0.94, belt: 0.965, deck: 0.99, cowl: 0.98, roofFront: 0.1, roofRear: -1.98, glassEnd: -2.27, plateY: 0.68, plate: 'HW 9241', rails: true, spoiler: 0.12, chrome: true,
      lamps: lampsAt(0.885, SPEC.estate.L / -2, 0.42), doors: [[0.92, 0.9], [-0.3, -0.24], [-1.26, -1.34]], handles: [-0.06, -1.02], windows: [[0.64, -0.28], [-0.22, -0.28], [-0.3, -0.36], [-1.2, -1.18], [-1.28, -1.26], [-1.88, -1.7]],
    }),
    suv: family({
      ...common(SPEC.suv, 1.42), low: 0.26, tall: 1.18, nose: 0.94, hood: 1.12, belt: 1.13, deck: 1.15, cowl: 0.94, roofFront: 0.1, roofRear: -1.84, glassEnd: -2.18, plateY: 0.83, plate: 'MS 5530', rails: true, spoiler: 0.16, flare: 0.034, tumble: 0.76,
      lamps: lampsAt(1.05, SPEC.suv.L / -2, 0.44), doors: [[0.88, 0.86], [-0.3, -0.24], [-1.22, -1.3]], handles: [-0.06, -0.98], windows: [[0.6, -0.26], [-0.22, -0.26], [-0.3, -0.34], [-1.18, -1.14], [-1.26, -1.22], [-1.76, -1.56]],
    }),
    van: van(SPEC.van),
  };
}

/** A delivery van: one tall box behind a short bonnet. */
function van(s) {
  const half = s.W / 2, front = s.L / 2, rear = -s.L / 2, H = s.H;
  const d = {
    lower: {
      front, rear, corner: [0.22, 0.42], round: [5, 2.8], width: [[rear, half * 0.97], [rear + 0.5, half], [front - 1, half], [front, half * 0.93]], bottom: [[rear, 0.36], [0, 0.3], [front, 0.28]],
      top: [[rear, 1.2], [0.9, 1.2], [front - 0.9, 1.18], [front - 0.4, 1.06], [front, 0.98]], crown: 0.05,
      side: [[0, 0.05], [0.06, 0.02], [0.2, 0.008], [0.42, 0.012], [0.5, 0.012], [0.6, 0], [0.8, 0.004], [1, 0.02]], tail: [[0, 0.03], [0.12, 0], [0.2, 0.03], [1, 0.03]], nose: [[0, 0.04], [0.1, 0], [0.4, 0], [0.6, 0.03], [0.85, 0.12], [1, 0.3]], ridge: 0, flare: 0.02,
    },
    cabin: {
      base: { front: front - 0.6, rear: rear + 0.03, half: half - 0.02, corner: [0.16, 0.5], round: [6, 2.6] }, roof: { front: front - 1.62, rear: rear + 0.1, half: half * 0.87, corner: [0.16, 0.36], round: [6, 3] },
      height: [[rear, H - 0.05], [front - 2.2, H - 0.03], [front - 1.62, H - 0.12]], crown: 0.03, bulge: 0.03,
    },
    wheel: { r: s.wr, halfWidth: 0.115, x: [front - 0.95, front - 0.95 - s.wb], z: half - 0.13, spokes: 5, rim: 'silver', archGap: 0.06 },
    mirror: { x: front - 1.25, y: 1.38 }, plates: [0.78, 0.5], plate: 'VD 7718',
    skin(g) {
      sill(g, d, 0.42);
      g.fill([['r', 0, 0.3], ['r', 0.9, 0.3], ['r', 0.9, 0.55], ['r', 0, 0.55]], '#1b1c1f', 6).gap([['r', 0, 0.56], ['r', 0, 1.3]]);
      g.tail([['r', 0.78, 0.72], ['r', 0.78, 1.18], ['r', 0.9, 1.18], ['r', 0.9, 0.72]], [[['r', 0.84, 0.78], ['r', 0.84, 1.12]]], 6).line([['r', 0.8, 0.68], ['r', 0.88, 0.68]], '#eceeef', 9);
      g.fill([['f', 0, 0.3], ['f', 0.7, 0.3], ['f', 0.76, 0.52], ['f', 0, 0.56]], '#131417', 12).fill([['f', 0, 0.68], ['f', 0.4, 0.69], ['f', 0.44, 0.84], ['f', 0, 0.84]], '#15171a', 10);
      g.head([['f', 0.5, 0.7], ['f', 0.52, 0.86], ['f', 0.74, 0.92], ['f', 0.84, 0.94], ['f', 0.82, 0.72]], [['f', 0.6, 0.79], ['f', 0.72, 0.81]], [['f', 0.52, 0.71], ['f', 0.8, 0.73]], 9);
      const x = front - 1.05;
      doors(g, [[x, x], [x - 1.05, x - 1.05], [x - 2.25, x - 2.25]], 0.44, 1.18);
      g.line([['s', x - 1.1, 0.98], ['s', rear + 0.5, 0.98]], 'rgba(8,8,10,.6)', 8);
      handle(g, x - 0.9, 0.98);
      windscreen(g, 0.72);
      windows(g, [[front - 1.14, front - 1.72], [x - 1, x - 1]], 0.06, 0.6);
      g.gap([['cs', x - 1.06, 0.02], ['cs', x - 1.06, 0.88]]).gap([['cs', x - 2.25, 0.02], ['cs', x - 2.25, 0.88]]);
      g.glass([['cr', 0.06, 0.12], ['cr', 0.06, 0.6], ['cr', 0.6, 0.6], ['cr', 0.6, 0.12]], 10).gap([['cr', 0, 0], ['cr', 0, 0.95]]);
    },
  };
  return d;
}
