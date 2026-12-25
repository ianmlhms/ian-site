/* Rescue helicopter parts: lofted twin-turbine cowling, wheel sponsons, tailplane with endplates, main & tail rotors, rescue hoist. */
import { curve, range, lerp, clamp, rgb } from './geo.js';
import { buildFoil, stabFrame } from './foil.js';

const DARK = rgb(0x23262b), METAL = rgb(0x88919a), HOT = rgb(0x5d564e), STEEL = rgb(0xb8c0c8);
const BLADE = rgb(0x282b30), TIP_Y = rgb(0xffd21a), TIP_R = rgb(0xd9261c), RED = rgb(0xd9261c), YELLOW = rgb(0xffd21a), WHITE = [.96, .97, .97];

export function buildHeliParts(b, blur, spec, atlas, parts, near) {
  const { gearX: gx, body: { cy } } = spec, uvSide = (s) => (p) => atlas.side(gx - p[0], p[1] - cy, s);
  buildCowling(b, gx, cy, uvSide, near);
  buildSponsons(b, gx, cy, uvSide, near);
  buildTailplane(b, spec, atlas, near);
  buildVentralFin(b, gx, cy, near);
  buildMainRotor(b, blur, spec, parts, near);
  buildTailRotor(b, blur, spec, parts, near);
  if (near) buildRescueGear(b, gx, cy);
}

/* Smooth twin-turbine doghouse atop the cabin with twin intakes and canted exhausts */
function buildCowling(b, gx, cy, uvSide, near) {
  const X0 = 2.75, X1 = 8.45, L = X1 - X0;
  const prof = curve([[0, .06, .18], [.08, .48, .58], [.22, .86, .82], [.44, .98, .92], [.68, .92, .88], [.86, .66, .66], [.96, .34, .34], [1, .06, .08]]);
  const us = near ? range(16) : range(6), vs = range(near ? 14 : 6, -.35, Math.PI + .35);
  b.surf((u, v) => {
    const [h, w] = prof(u), s = Math.sin(v), c = Math.cos(v), sq = (q) => Math.sign(q) * Math.pow(Math.abs(q), .78);
    return [gx - X0 - u * L, cy + .92 + Math.max(-.15, sq(s)) * h * 1.02, sq(c) * w * .92];
  }, us, vs, { out: (p) => [0, p[1] - cy - .8, p[2]], uv: uvSide(-1) });
  /* twin turbine intakes and rear exhaust nozzles */
  for (const side of [1, -1]) {
    const z = side * .46, seg = near ? 18 : 6;
    b.surf((u, v) => { const r = lerp(.24, .31, u); return [gx - 3.35 - u * 1.2, cy + 1.48 + Math.cos(v) * r * .92, z + Math.sin(v) * r]; }, near ? [0, .2, .6, 1] : [0, 1], range(seg, 0, Math.PI * 2), { out: (p) => [0, p[1] - cy - 1.48, p[2] - z], color: RED });
    b.lathe([gx - 3.38, cy + 1.48, z], [-1, 0, 0], [[0, .21], [.01, .01]], seg, { color: DARK, out: [1, 0, 0] });
    b.tube([gx - 7.35, cy + 1.42, z * .95], [gx - 8.1, cy + 1.36, z * 1.25], .2, .16, near ? 10 : 6, { color: HOT });
    b.lathe([gx - 8.08, cy + 1.36, z * 1.24], [-1, 0, side * .25], [[0, .14], [.01, .01]], near ? 8 : 5, { color: DARK, out: [-1, 0, side * .25] });
  }
}

/* Aerodynamic lower side sponsons that house the main landing gear */
function buildSponsons(b, gx, cy, uvSide, near) {
  const X0 = 4.6, X1 = 7.9, L = X1 - X0;
  const prof = curve([[0, .06, .08], [.12, .56, .64], [.32, .94, .98], [.65, .96, .98], [.86, .62, .62], [1, .08, .08]]);
  for (const side of [1, -1]) {
    const us = near ? range(10) : range(5), vs = range(near ? 10 : 6, -Math.PI * .55, Math.PI * .55);
    b.surf((u, v) => {
      const [h, w] = prof(u), c = Math.cos(v), s = Math.sin(v);
      return [gx - X0 - u * L, cy - .68 + s * h * .46, side * (.98 + Math.max(0, c) * w * .84)];
    }, us, vs, { out: (p) => [0, p[1] - cy + .68, p[2] - side * .9], uv: uvSide(side), color: [.95, .95, .95] });
  }
}

/* Horizontal tailplane midway along the tail boom with canted endplate fins */
function buildTailplane(b, spec, atlas, near) {
  const { gearX: gx, body: { cy }, stab: s } = spec;
  for (const side of [1, -1]) {
    const frame = stabFrame(spec, side);
    buildFoil(b, frame, { t0: 0, t1: frame.end, step: frame.end / (near ? 4 : 1), near, chordSteps: near ? 5 : 3, uv: (t, c) => atlas.stab(t / frame.end, c), colorUp: RED, colorLow: RED.map((v) => v * .88) });
    const tipZ = side * (s.span / 2), x0 = gx - s.X - s.sweep * (s.span / 2);
    const fin = (t) => { const u = (t + .36) / .76, ch = lerp(.56, .4, Math.abs(u - .5) * 1.4); return { le: [x0 - (u - .5) * .16, cy + s.y + t, tipZ], chord: ch, tc: .1, camber: 0, n: [0, 0, 1] }; };
    buildFoil(b, fin, { t0: -.36, t1: .4, step: near ? .25 : .76, near, chordSteps: near ? 4 : 2, colorUp: YELLOW, colorLow: YELLOW });
  }
}

/* Protective ventral fin under the tail boom */
function buildVentralFin(b, gx, cy, near) {
  const fin = (t) => { const u = clamp((-t) / .72); return { le: [gx - 12.65 - u * .65, cy + .12 + t, 0], chord: lerp(1.55, .42, u), tc: .11, camber: 0, n: [0, 0, 1] }; };
  buildFoil(b, fin, { t0: -.72, t1: .05, step: near ? .25 : .77, near, chordSteps: near ? 4 : 2, colorUp: RED, colorLow: RED });
}

/* 4-blade main rotor: hub, mast, airfoil blades with safety tips, and horizontal spinning blur disc */
function buildMainRotor(b, blur, spec, parts, near) {
  const e = spec.engines[0], gx = spec.gearX, cy = spec.body.cy, mx = gx - e.X, my = cy + 2.34, R = e.rotor;
  const part = parts.add('fan0', [mx, my, 0], [0, 1, 0]), blurPart = parts.add('blur0', [mx, my, 0], [0, 1, 0]);
  /* stationary mast collar & swashplate */
  b.lathe([mx, cy + 1.78, 0], [0, 1, 0], [[0, .38], [.2, .22], [.48, .15], [.55, .14]], near ? 14 : 7, { color: DARK });
  b.lathe([mx, my - .16, 0], [0, 1, 0], [[0, .34], [.06, .34], [.08, .18]], near ? 12 : 6, { color: STEEL });
  /* rotating rotor head beanie cap & blade grips */
  b.lathe([mx, my - .05, 0], [0, 1, 0], [[0, .28], [.08, .38], [.17, .3], [.24, .14], [.27, .01]], near ? 16 : 8, { part, color: RED });
  const chord = .42, r0 = .55;
  for (let i = 0; i < e.blades; i++) {
    const a = i / e.blades * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    b.tube([mx + ca * .2, my + .04, sa * .2], [mx + ca * r0, my + .04, sa * r0], .075, .065, near ? 10 : 5, { part, color: METAL });
    if (near) {
      b.tube([mx + ca * .28 - sa * .08, my - .16, sa * .28 + ca * .08], [mx + ca * .42 - sa * .08, my + .04, sa * .42 + ca * .08], .02, .02, 5, { part, color: STEEL });
      b.box([.24, .09, .14], { at: [mx + ca * .42, my + .04, sa * .42], bevel: .02, part, color: DARK });
    }
    const rs = near ? [r0, 1.8, 3.6, 5.4, R - .55, R - .53, R - .24, R - .22, R] : [r0, R * .5, R];
    const cs = near ? [-.5, -.2, .15, .5] : [-.5, .5];
    for (const side of near ? [1, -1] : [1]) {
      b.surf((r, c) => {
        const k = (r - r0) / (R - r0), droop = -.14 * k * k, thick = side * .026 * Math.sin(Math.PI * clamp(c + .5));
        const along = r, across = c * chord * lerp(1, .84, Math.max(0, k - .85) * 6);
        return [mx + ca * along - sa * across, my + .05 + droop + thick - c * .045, sa * along + ca * across];
      }, rs, cs, { out: [0, side, 0], part, color: (_, r) => (r > R - .23 ? TIP_R : r > R - .54 ? TIP_Y : BLADE) });
    }
    if (near) b.poly([-.5, .5, .5, -.5].map((c, j) => [mx + ca * R - sa * c * chord * .84, my - .09 + (j < 2 ? .012 : -.012) - c * .045, sa * R + ca * c * chord * .84]), { part, color: TIP_R, both: true });
  }
  /* horizontal translucent rotor blur disc */
  blur?.surf((r, v) => [mx + Math.cos(v) * r, my + .02, Math.sin(v) * r], [.5, R], range(32, 0, Math.PI * 2), { out: [0, 1, 0], part: blurPart, uv: (_, r, v) => [.5 + Math.cos(v) * r / R * .5, .5 + Math.sin(v) * r / R * .5] });
}

/* 4-blade tail rotor on the left side of the vertical fin */
function buildTailRotor(b, blur, spec, parts, near) {
  const e = spec.engines[1], gx = spec.gearX, cy = spec.body.cy, tx = gx - e.X, ty = cy + e.y, tz = -.44, R = e.tailRotor;
  const part = parts.add('fan1', [tx, ty, tz], [0, 0, 1]), blurPart = parts.add('blur1', [tx, ty, tz], [0, 0, 1]);
  b.tube([tx, ty, -.05], [tx, ty, tz + .05], .16, .11, near ? 10 : 6, { color: RED });
  b.lathe([tx, ty, tz + .02], [0, 0, -1], [[0, .14], [.1, .12], [.16, .04], [.18, .005]], near ? 10 : 6, { part, color: STEEL });
  for (let i = 0; i < e.blades; i++) {
    const a = i / e.blades * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), ch = .18;
    const rs = near ? [.14, R * .55, R - .22, R - .2, R] : [.14, R];
    for (const s of near ? [1, -1] : [1]) {
      b.surf((r, c) => [tx + ca * r - sa * c * ch, ty + sa * r + ca * c * ch, tz + s * .014], rs, [-.5, .5], { out: [0, 0, s], part, color: (_, r) => (r > R - .21 ? TIP_Y : BLADE) });
    }
  }
  blur?.surf((r, v) => [tx + Math.cos(v) * r, ty + Math.sin(v) * r, tz], [.15, R], range(22, 0, Math.PI * 2), { out: [0, 0, -1], part: blurPart, uv: (_, r, v) => [.5 + Math.cos(v) * r / R * .5, .5 + Math.sin(v) * r / R * .5] });
}

/* Rescue hoist pod above the right cabin door, nose searchlight, wire-strike cutters and roof antennas */
function buildRescueGear(b, gx, cy) {
  /* side winch / hoist pod on right side */
  b.tube([gx - 4.35, cy + .84, 1.15], [gx - 4.75, cy + .84, 1.48], .055, .055, 6, { color: METAL });
  b.tube([gx - 5.05, cy + .84, 1.15], [gx - 4.75, cy + .84, 1.48], .055, .055, 6, { color: METAL });
  b.lathe([gx - 4.45, cy + .84, 1.52], [-1, 0, 0], [[0, .02], [.08, .17], [.68, .17], [.76, .08], [.78, .01]], 12, { color: RED });
  b.tube([gx - 4.82, cy + .68, 1.52], [gx - 4.82, cy + .52, 1.52], .03, .05, 6, { color: YELLOW });
  /* belly searchlight gimbal under nose */
  b.tube([gx - 1.25, cy - .88, 0], [gx - 1.25, cy - 1.06, 0], .06, .05, 6, { color: DARK });
  b.lathe([gx - 1.42, cy - 1.14, 0], [1, 0, 0], [[0, .02], [.06, .14], [.28, .15], [.32, .12], [.33, .01]], 10, { color: WHITE });
  /* upper and lower wire-strike cutters */
  b.poly([[gx - 1.9, cy + 1.02, 0], [gx - 2.35, cy + 1.06, 0], [gx - 2.45, cy + 1.38, 0]], { color: DARK, both: true });
  b.poly([[gx - 1.1, cy - .78, 0], [gx - 1.45, cy - .9, 0], [gx - 1.5, cy - 1.18, 0]], { color: DARK, both: true });
  /* dorsal strobe mast, boarding steps under sliding doors & tail rotor drive fairing */
  b.tube([gx - 9.6, cy + .58, 0], [gx - 9.85, cy + .92, 0], .025, .015, 5, { color: WHITE });
  for (const s of [1, -1]) {
    b.tube([gx - 4.05, cy - .95, s * 1.05], [gx - 4.05, cy - .98, s * 1.32], .03, .03, 5, { color: DARK });
    b.tube([gx - 5.3, cy - .95, s * 1.05], [gx - 5.3, cy - .98, s * 1.32], .03, .03, 5, { color: DARK });
    b.box([1.32, .05, .14], { at: [gx - 4.68, cy - .98, s * 1.32], bevel: .01, color: METAL });
  }
  b.surf((u, v) => [gx - 8.2 - u * 4.8, cy + .58 - u * .1 + Math.sin(v) * .12, Math.cos(v) * .12], range(6), range(6, 0, Math.PI), { out: [0, 1, 0], color: RED });
}
