/* Ground vehicles: one draw call each (plus one for lamps), geometry shared per kind. */
import { Builder, rgb, clamp, lerp, range } from './geo.js';
import { PartList, createRig, riggedMesh } from './rig.js';
import { paintMaterial, patchGloss } from './materials.js';
import { lampGeometry, lampMesh, LAMP } from './lights.js';
import { DOCK } from './dock.js';
import { C, WHITE_UV, decalSheet, decal, sideDecals, pane, sidePanes, axle, cab, dome, railing, bag, person } from './vehicle-kit.js';

const AIRLINE_COLOUR = { gutland: 0x1f8a4c, eislek: 0x17356e, minett: 0xb5482f, musel: 0x7b1e3a, kueb: 0xffc914, nordpol: 0x2f95c6, sonn: 0xf28a1e, grouss: 0x4b2391, 'special-1': 0x1d8a3e, 'special-2': 0xb81d24, 'special-3': 0x14224d };
const CART = { first: -2.1, len: 3.15, n: 3 };

/* Each builder: (b, parts, tint) -> { lamps, dome, pose(rig, by, lift, load, t) } */
const BUILD = {
  bags(b, parts) {
    b.extrude([[-1.45, .38], [1.5, .38], [1.56, .62], [1.5, .98], [.55, 1.08], [-1.45, 1.0]], 1.42, { color: C.yellow, bevel: .1 }); b.box([.9, .1, 1.3], { at: [-.35, 1.06, 0], color: C.dark });
    b.box([.5, .5, 1.15], { at: [-.78, 1.3, 0], bevel: .08, color: C.dark }); person(b, -.55, 1.12, .28, { sit: true }); b.tube([.12, 1.05, .28], [-.06, 1.42, .28], .03, .03, 5, { color: C.dark }); b.lathe([-.08, 1.42, .28], [-.4, .9, 0], [[0, .17], [.03, .19], [.05, .16]], 8, { color: C.black });
    for (const z of [-.64, .64]) { b.tube([-1.2, 1.0, z], [-1.2, 2.05, z], .035, .035, 4, { color: C.dark }); b.tube([.42, 1.05, z], [.3, 2.05, z], .035, .035, 4, { color: C.dark }); } b.box([1.85, .08, 1.5], { at: [-.45, 2.09, 0], bevel: .03, color: C.white }); dome(b, [-.45, 2.13, 0]);
    decal(b, 'hazard', [[1.55, .44, .6], [1.55, .44, -.6], [1.55, .6, -.6], [1.55, .6, .6]]); for (const s of [1, -1]) b.box([.06, .16, .2], { at: [1.53, .8, s * .5], bevel: .03, color: C.lamp, glow: .6 });
    axle(b, parts, .98, .36, 1.5, .26); axle(b, parts, -.95, .42, 1.5, .3); b.tube([-1.4, .42, 0], [CART.first, .42, 0], .04, .04, 5, { color: C.dark });
    for (let i = 0; i < CART.n; i++) {
      const x = CART.first - i * CART.len, mid = x - 1.62, part = parts.add('cart' + i, [x, 0, 0], [0, 1, 0]), at = (dx, y, z) => [mid + dx, y, z], o = { part };
      b.box([2.5, .14, 1.5], { at: at(0, .52, 0), bevel: .04, color: C.steel, ...o }); b.tube([x, .42, 0], at(1.2, .46, 0), .035, .035, 5, { color: C.dark, ...o }); b.box([2.6, .07, 1.62], { at: at(0, 2.02, 0), bevel: .03, color: [C.blue, C.green, C.orange][i], ...o });
      for (const dx of [-1.2, 1.2]) { for (const z of [-.7, .7]) b.tube(at(dx, .55, z), at(dx, 2, z), .03, .03, 4, { color: C.light, ...o }); b.box([.05, 1.3, 1.42], { at: at(dx, 1.25, 0), bevel: 0, color: C.light, ...o }); }
      axle(b, parts, mid + .8, .24, 1.4, .16, { parent: part }); axle(b, parts, mid - .8, .24, 1.4, .16, { parent: part });
      const pile = parts.add('pile' + i, at(0, .6, 0), [0, 1, 0], part); for (let k = 0; k < 9; k++) bag(b, at((k % 3 - 1) * .78, .6 + Math.floor(k / 6) * .46 + (k % 2) * .02, ((Math.floor(k / 3) % 2) - .5) * .72), k + i * 4, pile, .98);
    }
    return { lamps: [[1.58, .8, .5], [1.58, .8, -.5]], dome: [-.45, 2.28, 0], carts: true, pose(rig, by, lift, load) { for (let i = 0; i < CART.n; i++) rig.set(by['pile' + i], 0, load * CART.n > i + .05 ? 1 : 0); } };
  },

  fuel(b, parts) {
    b.box([9.4, .3, 1.1], { at: [0, .82, 0], color: C.dark }); cab(b, { x: 3.0, l: 1.9, w: 2.5, y0: .62, h: 2.15, color: C.white });
    const tank = (l, v) => [lerp(2.7, -3.2, l), 2.02 + Math.sin(v) * 1.02, Math.cos(v) * 1.2], us = [0, .03, .97, 1], k = [.86, 1, 1, .86];
    b.surf((l, v) => { const s = l < .03 ? lerp(k[0], 1, l / .03) : l > .97 ? lerp(1, k[3], (l - .97) / .03) : 1, p = tank(l, v); return [p[0], 2.02 + (p[1] - 2.02) * s, p[2] * s]; }, us, range(20, 0, Math.PI * 2), { out: (p) => [0, p[1] - 2.02, p[2]], color: (p) => (p[1] < 1.5 ? C.blue : C.white) });
    for (const [x, d] of [[2.7, 1], [-3.2, -1]]) b.lathe([x, 2.02, 0], [d, 0, 0], [[0, .885], [.06, .5], [.08, .01]], 20, { color: C.light, out: [d, 0, 0] });
    sideDecals(b, 'jet', -2.0, 1.6, 1.66, 2.42, 1.2); for (const x of [-2.6, 2.1]) b.box([.1, .5, 2.2], { at: [x, 1.1, 0], bevel: .02, color: C.grey }); b.box([4.4, .06, .6], { at: [-.2, 3.05, 0], bevel: .02, color: C.grey }); railing(b, [[-2.3, 3.08, .28], [-.2, 3.08, .28], [1.9, 3.08, .28]], .5, { color: C.steel });
    const part = parts.add('lift', [-4, 1.1, 0]); b.box([1.4, .12, 2.1], { at: [-4.0, .92, 0], bevel: .03, color: C.yellow, part }); railing(b, [[-3.4, .97, -.98], [-4.6, .97, -.98], [-4.6, .97, .98], [-3.4, .97, .98]], 1.0, { part }); person(b, -4.1, .97, -.4, { part });
    const hose = parts.add('hose', [-4, 1.3, .5], [0, 1, 0], part), P = (t) => [-4.0 + Math.sin(t * 3) * .28, 1.1 + t * 1.4, .55 + Math.sin(t * Math.PI) * .5]; for (let i = 0; i < 7; i++) b.tube(P(i / 7), P((i + 1) / 7), .06, .06, 6, { color: C.black, part: hose, open: true });
    b.lathe([-3.75, 1.42, .95], [0, 0, 1], [[-.5, .42], [-.46, .42], [-.44, .3], [-.1, .3], [-.08, .42], [-.04, .42]], 12, { color: C.blue, part }); b.box([1.3, .3, 1.3], { at: [-4.0, .68, 0], color: C.grey });
    const mast = parts.add('mast', [-4, .8, 0]); for (const s of [1, -1]) b.tube([-4 + s * .1, .4, s * .7], [-4 + s * .1, .9, s * .7], .06, .06, 5, { color: C.steel, part: mast });
    axle(b, parts, 3.75, .5, 2.4, .34); axle(b, parts, -1.7, .5, 2.4, .34, { twin: true }); axle(b, parts, -2.9, .5, 2.4, .34, { twin: true }); sideDecals(b, 'hazard', -4.7, -3.3, .64, .84, .66); dome(b, [3.7, 2.8, 0]);
    return { lamps: [[4.95, 1.05, 1], [4.95, 1.05, -1]], dome: [3.7, 2.95, 0], pose(rig, by, lift) { rig.set(by.lift, 0, 1, 0, lift * 2.9, 0); rig.set(by.mast, 0, 1, 0, lift * 1.4, 0); rig.set(by.hose, 0, lift > .02 ? 1 : 0); } };
  },

  stairs(b, parts) {
    const R = 8.3, px = -4.15, py = .85, wide = .95; b.extrude([[-4.4, .4], [3.6, .4], [3.8, .6], [3.8, .82], [-4.4, .86]], 1.9, { color: C.white, bevel: .06 }); b.box([1.75, .5, .85], { at: [1.6, 1.0, -1.3], color: C.white, bevel: .06 });
    b.extrude([[.7, 1.1], [2.55, 1.1], [2.5, 1.45], [2.2, 2.05], [.8, 2.08]], .85, { z: -1.36, color: C.blue, bevel: .07 }); pane(b, [[2.5, 1.45, -1.0], [2.5, 1.45, -1.72], [2.22, 2.0, -1.68], [2.22, 2.0, -1.04]]); pane(b, [[2.3, 1.42, -1.785], [1.0, 1.42, -1.785], [1.0, 1.96, -1.785], [2.08, 1.96, -1.785]]);
    const ramp = parts.add('ramp', [px, py, 0]), deck = parts.add('deck', [px + R, py, 0]), at = (d, y, z) => [px + d, py + y, z];
    for (const s of [1, -1]) {
      b.box([R, .34, .07], { at: at(R / 2, .1, s * wide), bevel: .02, color: C.blue, part: ramp }); b.poly(s > 0 ? [at(.15, .27, wide), at(R, .27, wide), at(R, 1.15, wide), at(.3, 1.15, wide)] : [at(R, .27, -wide), at(.15, .27, -wide), at(.3, 1.15, -wide), at(R, 1.15, -wide)], { color: rgb(0xdfeaf0), glow: .5, part: ramp, both: true }); b.tube(at(.25, 1.2, s * wide), at(R, 1.2, s * wide), .045, .045, 6, { color: C.yellow, part: ramp });
      b.box([1.55, 1.12, .06], { at: [px + R + .75, py + .72, s * wide], bevel: .02, color: rgb(0xdfeaf0), glow: .5, part: deck }); b.tube([px + R, py + 1.32, s * wide], [px + R + 1.5, py + 1.32, s * wide], .045, .045, 6, { color: C.yellow, part: deck });
    }
    for (let i = 0; i < 20; i++) b.box([.34, .04, wide * 1.9], { at: at(.3 + i * .4, .16, 0), bevel: 0, color: i % 2 ? C.grey : C.light, part: ramp });
    b.box([1.6, .1, wide * 2], { at: [px + R + .72, py + .1, 0], bevel: .02, color: C.grey, part: deck }); decal(b, 'hazard', [[px + R + 1.53, py + .04, .9], [px + R + 1.53, py + .04, -.9], [px + R + 1.53, py + .16, -.9], [px + R + 1.53, py + .16, .9]], { part: deck });
    b.tube([.9, .7, .5], [.9, .7, -.5], .12, .12, 6, { color: C.dark }); const ram = parts.add('ram', [.9, .8, 0], [0, 0, 1]); for (const z of [.55, -.55]) b.tube([.9, .8, z], [3.1, .8, z], .08, .06, 6, { color: C.steel, part: ram });
    axle(b, parts, 2.7, .38, 2, .26); axle(b, parts, -2.9, .38, 2, .26, { twin: true }); sideDecals(b, 'hazard', -4.2, -2, .46, .64, .955); dome(b, [1.4, 2.1, -1.36]);
    const top = (lift) => 1.0 + lift * 4.6;
    return { lamps: [[3.85, .7, .75], [3.85, .7, -.75]], dome: [1.4, 2.25, -1.36], pose(rig, by, lift) { const a = Math.asin((top(lift) - py - .15) / R), dx = R * (1 - Math.cos(a)); rig.set(by.ramp, a, 1, dx, 0, 0); rig.set(by.deck, 0, 1, 0, R * Math.sin(a), 0); const h = .05 + (4.6 - dx) * Math.tan(a); rig.set(by.ram, Math.atan2(h * .9, 1.6), h > 1 ? 1 : .55); } };
  },

  bus(b, parts, tint, glass) {
    const z = 1.5, SEAT = rgb(0x2462a6), FLOOR = rgb(0x525a62), CREAM = rgb(0xdfe3df), DASH = rgb(0x282d33);
    /* hollow body: lower skirt, roof cap, corner posts and window mullions so the interior is truly visible */
    b.extrude([[-6.7, .34], [6.55, .34], [6.78, .7], [6.72, 1.32], [-6.75, 1.32], [-6.75, .5]], 3, { color: C.white, bevel: .12 });
    b.extrude([[-6.72, 2.74], [6.4, 2.74], [6.36, 2.9], [6.1, 3.06], [-6.55, 3.06], [-6.75, 2.9]], 2.96, { color: C.white, bevel: .1 });
    b.box([12.4, .16, 2.4], { at: [-.2, 3.12, 0], bevel: .06, color: C.light });
    /* interior floor deck and bright ceiling liner */
    b.box([13.0, .06, 2.76], { at: [-.1, 1.32, 0], bevel: 0, color: FLOOR });
    b.box([12.6, .04, 2.66], { at: [-.2, 2.72, 0], bevel: 0, color: CREAM });
    /* corner posts and side window pillars */
    for (const s of [1, -1]) {
      b.tube([6.62, 1.3, s * 1.38], [6.34, 2.76, s * 1.34], .08, .08, 4, { color: C.dark });
      b.box([.16, 1.46, .14], { at: [-6.66, 2.03, s * 1.38], bevel: 0, color: C.white });
      for (const x of [-3.7, -1.2, 1.5, 4.0, 5.7]) b.box([.11, 1.46, .08], { at: [x, 2.03, s * (z - .05)], bevel: 0, color: C.dark });
    }
    /* driver cab: console, steering wheel, seat and seated driver in blue uniform */
    b.box([.7, .55, 1.25], { at: [6.12, 1.42, -.62], bevel: 0, color: DASH });
    b.tube([5.95, 1.42, -.78], [5.72, 1.78, -.78], .028, .028, 4, { color: C.dark, open: true });
    b.lathe([5.7, 1.78, -.78], [-.45, .88, 0], [[0, .18], [.03, .21], [.05, .17]], 8, { color: C.black });
    b.box([.46, .08, .48], { at: [5.38, 1.38, -.78], bevel: 0, color: C.dark });
    b.box([.08, .62, .46], { at: [5.14, 1.72, -.78], bevel: 0, color: C.dark });
    person(b, 5.42, 1.32, -.78, { vest: rgb(0x1f4b82), hat: C.dark, sit: true });
    b.box([.05, 1.12, 1.05], { at: [4.92, 1.9, -.76], bevel: 0, color: C.light });
    /* perimeter airport-bus seats (blue cushions on light frames) and rear bench */
    const seat = (x, zPos, face) => {
      b.box([.44, .1, .46], { at: [x, 1.44, zPos], bevel: 0, color: SEAT });
      b.box([face ? .08 : .44, .46, face ? .46 : .08], { at: [x - face * .2, 1.7, zPos - (face ? 0 : Math.sign(zPos) * .2)], bevel: 0, color: SEAT });
    };
    for (const s of [1, -1]) for (const x of [-5.85, -3.2, -2.55, -1.9, 1.25, 1.88]) seat(x, s * 1.12, 0);
    for (const zPos of [-.8, -.26, .26, .8]) seat(-6.22, zPos, 1);
    /* yellow vertical stanchion poles and twin overhead grab rails */
    for (const s of [1, -1]) {
      b.tube([-5.8, 2.42, s * .68], [4.5, 2.42, s * .68], .024, .024, 4, { color: C.yellow, open: true });
      for (const x of [-3.6, -1.0, 1.6, 4.1]) b.tube([x, 1.34, s * .68], [x, 2.72, s * .68], .026, .026, 4, { color: C.yellow, open: true });
    }
    /* exterior decals, lights and sliding doors */
    sideDecals(b, 'bus', -6.6, 6.5, .42, 1.12, z);
    decal(b, 'bus', [[6.79, .75, 1.2], [6.79, .75, -1.2], [6.735, 1.2, -1.2], [6.735, 1.2, 1.2]], { lift: .03 });
    /* translucent tinted window panes between door bays so seats, yellow poles and driver show through */
    const g = glass || b, gw = { color: rgb(0x284357), glow: 1 };
    for (const [x0, x1] of [[-6.52, -5.36], [-3.84, -.61], [.91, 2.29]]) sidePanes(g, [[x0, 1.32], [x1, 1.32], [x1, 2.74], [x0, 2.74]], z - .02, gw);
    sidePanes(g, [[3.81, 1.32], [6.56, 1.32], [6.32, 2.74], [3.81, 2.74]], z - .02, gw);
    pane(g, [[6.68, 1.34, 1.34], [6.68, 1.34, -1.34], [6.36, 2.74, -1.28], [6.36, 2.74, 1.28]], gw);
    pane(g, [[-6.72, 1.34, -1.26], [-6.72, 1.34, 1.26], [-6.72, 2.72, 1.26], [-6.72, 2.72, -1.26]], gw);
    for (const s of [1, -1]) {
      b.box([.07, .2, .42], { at: [6.74, .78, s * 1.12], bevel: .02, color: C.lamp, glow: .6 }); b.box([.05, .4, .16], { at: [-6.77, .95, s * 1.3], bevel: .02, color: C.tail });
      for (const x of [-4.6, .15, 3.05]) {
        for (const d of [1, -1]) {
          const part = parts.add('door' + (d > 0 ? 'F' : 'R'), [0, 1.5, 0]), cx = x + d * .38;
          /* door lower panel and slim frame with clear translucent window pane */
          b.box([.74, .92, .05], { at: [cx, .88, s * (z + .045)], bevel: 0, color: C.green, part });
          b.box([.74, .14, .05], { at: [cx, 2.6, s * (z + .045)], bevel: 0, color: C.green, part });
          for (const e of [-.32, .32]) b.box([.1, 1.3, .05], { at: [cx + e, 1.94, s * (z + .045)], bevel: 0, color: C.green, part });
          const q = [[cx - .28, 1.34, s * (z + .045)], [cx + .28, 1.34, s * (z + .045)], [cx + .28, 2.54, s * (z + .045)], [cx - .28, 2.54, s * (z + .045)]];
          pane(g, s > 0 ? q : q.reverse(), { ...gw, part });
        }
      }
    }
    axle(b, parts, 4.75, .46, 2.86, .3); axle(b, parts, -2.65, .46, 2.86, .3, { twin: true });
    return { lamps: [[6.85, .8, 1.1], [6.85, .8, -1.1]], dome: [6, 3.2, 0], pose(rig, by, lift) { rig.set(by.doorF, 0, 1, lift * .72, 0, 0); rig.set(by.doorR, 0, 1, -lift * .72, 0, 0); } };
  },

  catering(b, parts, tint) {
    b.box([8.2, .28, 1.1], { at: [-.1, .78, 0], color: C.dark }); cab(b, { x: 2.45, l: 1.7, w: 2.4, y0: .55, h: 1.75, color: C.white, rake: .22 }); const box = parts.add('box', [0, 1, 0]);
    b.box([6.2, 2.35, 2.45], { at: [-1.05, 2.22, 0], bevel: .1, color: C.white, part: box }); b.box([6.24, .42, 2.49], { at: [-1.05, 1.36, 0], bevel: .08, color: tint, part: box }); sideDecals(b, 'food', -2.9, .9, 1.72, 3.1, 1.225, { part: box });
    b.box([2.1, .1, 2.2], { at: [3.05, 2.42, 0], bevel: .02, color: C.grey, part: box }); for (const s of [1, -1]) railing(b, [[2.1, 2.47, s * 1.05], [3.1, 2.47, s * 1.05], [4.05, 2.47, s * 1.05]], 1, { part: box }); pane(b, [[2.06, 2.5, .6], [2.06, 2.5, -.6], [2.06, 3.3, -.6], [2.06, 3.3, .6]], { color: C.grey, glow: 0, part: box }); decal(b, 'hazard', [[4.11, 2.36, 1.05], [4.11, 2.36, -1.05], [4.11, 2.48, -1.05], [4.11, 2.48, 1.05]], { part: box });
    const arms = [parts.add('armA', [-1, 1.0, 0], [0, 0, 1]), parts.add('armB', [-1, 1.0, 0], [0, 0, 1])]; arms.forEach((part, i) => { for (const s of [1, -1]) b.box([4.6, .14, .08], { at: [-1, 1.0, s * (.62 + i * .1)], bevel: .02, color: C.steel, part }); });
    axle(b, parts, 3.2, .46, 2.3, .3); axle(b, parts, -2.9, .46, 2.3, .3, { twin: true }); for (const s of [1, -1]) b.box([.05, .2, .3], { at: [-4.2, .85, s * .9], bevel: .01, color: C.tail }); dome(b, [3.1, 2.3, .9]);
    return { lamps: [[4.25, .98, .95], [4.25, .98, -.95]], dome: [3.1, 2.45, .9], pose(rig, by, lift) { const up = lift * 2.93, a = Math.asin(clamp(up / 4.4 + .001)); rig.set(by.box, 0, 1, 0, up, 0); rig.set(by.armA, a, lift > .02 ? 1 : 0, 0, up / 2, 0); rig.set(by.armB, -a, lift > .02 ? 1 : 0, 0, up / 2, 0); } };
  },

  belt(b, parts) {
    b.extrude([[-3.1, .36], [3.0, .36], [3.1, .55], [3.05, .92], [-3.1, .92]], 1.15, { z: -.42, color: C.orange, bevel: .08 }); b.box([1.6, .5, .8], { at: [-1.0, .7, .6], color: C.orange, bevel: .08 }); b.box([.5, .5, .7], { at: [-1.35, 1.15, .62], bevel: .08, color: C.dark }); person(b, -1.15, 1.0, .62, { sit: true }); b.tube([-.4, .95, .62], [-.6, 1.35, .62], .03, .03, 5, { color: C.dark });
    const px = -3.4, py = .95, R = 7.6, part = parts.add('belt', [px, py, 0]); b.box([R, .2, 1.0], { at: [px + R / 2, py + .06, -.42], bevel: .05, color: C.light, part }); decal(b, 'tread', [[px + .1, py + .165, .02], [px + R - .1, py + .165, .02], [px + R - .1, py + .165, -.86], [px + .1, py + .165, -.86]], { part });
    for (const z of [.1, -.94]) b.box([R, .16, .05], { at: [px + R / 2, py + .22, z], bevel: .02, color: C.orange, part }); for (let i = 0; i < 5; i++) bag(b, [px + .8, py + .17, -.42], i * 2 + 1, parts.add('bag' + i, [px + .8, py + .17, -.42], [0, 1, 0], part), .9);
    const ram = parts.add('ram', [.3, .85, 0]); for (const z of [-.2, -.65]) b.tube([.3, .85, z], [2.2, .85, z], .07, .05, 6, { color: C.steel, part: ram });
    axle(b, parts, 2.1, .36, 1.9, .24); axle(b, parts, -2.2, .36, 1.9, .24); sideDecals(b, 'hazard', -2.9, -1.7, .45, .62, 1.0); decal(b, 'hazard', [[3.1, .56, .1], [3.1, .56, -.9], [3.07, .86, -.9], [3.07, .86, .1]]); b.tube([-2.7, .9, .5], [-2.7, 1.9, .5], .03, .03, 4, { color: C.dark }); dome(b, [-2.7, 1.9, .5]);
    return { lamps: [[3.15, .7, .1], [3.15, .7, -.95]], dome: [-2.7, 2.05, .5], pose(rig, by, lift, load, t) { const h = 1.35 + lift * 2.85 - py - .17, a = Math.asin(h / R); rig.set(by.belt, a, 1, R * (1 - Math.cos(a)), 0, 0); rig.set(by.ram, a + .22 * lift + .05, lift > .05 ? 1 : .6); for (let i = 0; i < 5; i++) { const s = ((t * .55 + i * 1.22) % 6.1 + 6.1) % 6.1; rig.set(by['bag' + i], .2 * i, load * 5 > i + .05 ? 1 : 0, s, 0, 0); } } };
  },

  tug(b, parts) {
    b.extrude([[-3.3, .3], [3.3, .3], [3.45, .5], [3.35, .98], [1.2, 1.1], [-3.35, 1.1], [-3.45, .6]], 2.8, { color: C.yellow, bevel: .14 }); sideDecals(b, 'hazard', -3.1, 3.1, .4, .62, 1.4); b.box([2.4, .1, 2.3], { at: [2.0, 1.1, 0], bevel: .04, color: C.dark });
    b.extrude([[-2.9, 1.06], [-.4, 1.06], [-.44, 1.35], [-.75, 2.1], [-2.8, 2.12]], 2.0, { color: C.white, bevel: .1 }); pane(b, [[-.43, 1.38, .88], [-.43, 1.38, -.88], [-.72, 2.0, -.84], [-.72, 2.0, .84]]); sidePanes(b, [[-2.6, 1.36], [-.62, 1.36], [-.88, 1.98], [-2.6, 1.98]], .985); pane(b, [[-2.88, 1.36, -.8], [-2.88, 1.36, .8], [-2.83, 1.98, .8], [-2.83, 1.98, -.8]]);
    b.tube([3.35, .55, 0], [6.4, .5, 0], .09, .08, 7, { color: C.yellow }); b.box([.3, .16, .7], { at: [6.5, .5, 0], bevel: .04, color: C.dark }); for (const x of [4.6]) { b.lathe([x, .22, -.12], [0, 0, 1], [[0, .01], [.001, .22], [.24, .22], [.241, .01]], 9, { color: C.rubber }); b.box([.2, .3, .3], { at: [x, .4, 0], bevel: .03, color: C.dark }); }
    for (const s of [1, -1]) { b.box([.08, .18, .4], { at: [3.4, .78, s * 1.0], bevel: .03, color: C.lamp, glow: .6 }); b.box([.06, .16, .3], { at: [-3.44, .82, s * 1.05], bevel: .02, color: C.tail }); } decal(b, 'arrows', [[3.3, 1.17, .8], [3.3, 1.17, -.8], [.9, 1.17, -.8], [.9, 1.17, .8]]);
    axle(b, parts, 2.05, .56, 2.84, .42); axle(b, parts, -2.0, .56, 2.84, .42); dome(b, [-1.9, 2.14, .6]); dome(b, [-1.9, 2.14, -.6]);
    return { lamps: [[3.5, .78, 1], [3.5, .78, -1]], dome: [-1.9, 2.3, 0], pose() {} };
  },

  follow(b, parts) {
    b.extrude([[-2.15, .34], [2.1, .34], [2.24, .55], [2.18, .86], [1.0, 1.05], [-2.1, 1.08], [-2.22, .7]], 1.84, { color: C.yellow, bevel: .13 }); b.extrude([[-2.05, 1.02], [1.02, 1.02], [.3, 1.62], [-1.75, 1.66]], 1.66, { color: C.yellow, bevel: .1, taper: .12 });
    pane(b, [[.97, 1.07, .7], [.97, 1.07, -.7], [.34, 1.58, -.6], [.34, 1.58, .6]]); sidePanes(b, [[-1.8, 1.1], [.72, 1.1], [.2, 1.54], [-1.6, 1.56]], .79); pane(b, [[-2.02, 1.12, -.68], [-2.02, 1.12, .68], [-1.8, 1.58, .6], [-1.8, 1.58, -.6]]); sideDecals(b, 'checker', -2.05, 2.02, .56, .8, .92);
    b.box([.24, .56, 1.56], { at: [-.75, 2.02, 0], bevel: .05, color: C.black }); decal(b, 'follow', [[-.87, 1.78, -.74], [-.87, 1.78, .74], [-.87, 2.26, .74], [-.87, 2.26, -.74]]); decal(b, 'follow', [[-.63, 1.78, .74], [-.63, 1.78, -.74], [-.63, 2.26, -.74], [-.63, 2.26, .74]]); dome(b, [-.75, 2.3, .5]); dome(b, [-.75, 2.3, -.5]);
    for (const s of [1, -1]) { b.box([.08, .16, .36], { at: [2.17, .72, s * .66], bevel: .03, color: C.lamp, glow: .6 }); b.box([.06, .2, .24], { at: [-2.19, .84, s * .74], bevel: .02, color: C.tail }); } b.box([.1, .2, 1.7], { at: [2.2, .44, 0], bevel: .04, color: C.dark });
    axle(b, parts, 1.38, .36, 1.86, .24); axle(b, parts, -1.38, .36, 1.86, .24);
    return { lamps: [[2.28, .72, .66], [2.28, .72, -.66]], dome: [-.75, 2.45, 0], pose() {} };
  },

  snow(b, parts) {
    b.box([8.6, .32, 1.1], { at: [-.6, .92, 0], color: C.dark }); cab(b, { x: 1.7, l: 2, w: 2.5, y0: .75, h: 2.2, color: C.orange }); b.extrude([[-4.6, 1.1], [1.4, 1.1], [1.4, 2.0], [1.0, 2.5], [-4.4, 2.5], [-4.75, 1.9]], 2.5, { color: C.orange, bevel: .1 }); b.box([5, .2, 1.9], { at: [-1.7, 2.5, 0], bevel: .08, color: C.white }); sideDecals(b, 'snow', -4.3, 1.2, 1.3, 1.75, 1.25);
    const blade = parts.add('plough', [4.0, .8, 0]), yaw = .32, turn = ([x, y, z]) => [4.75 + (x * Math.cos(yaw) - z * Math.sin(yaw)), y, x * Math.sin(yaw) + z * Math.cos(yaw)], arc = (v) => [Math.cos(v) * -.75 + .55, .08 + (Math.sin(v) + 1) * .62], vs = range(6, -1.45, 1.1);
    for (const s of [1, -1]) b.surf((z, v) => { const [x, y] = arc(v); return turn([x - (s < 0 ? .05 : 0), y, z]); }, [-2.6, 0, 2.6], vs, { out: [s, 0, 0], color: (p) => (s > 0 ? (p[1] < .3 ? C.yellow : C.orange) : C.dark), part: blade });
    decal(b, 'hazard', [turn([.02, 1.16, 2.55]), turn([.02, 1.16, -2.55]), turn([.2, 1.3, -2.55]), turn([.2, 1.3, 2.55])], { part: blade }); b.surf((z, v) => { const r = .5 + .14 * Math.sin(z * 5); return turn([.45 + Math.cos(v) * r, Math.max(.02, Math.sin(v) * r * .9), z]); }, range(8, -2.5, 2.5), range(5, 0, Math.PI), { out: [0, 1, 0], color: rgb(0xf2f7fb), part: parts.add('pile', [4.7, .1, 0], [0, 1, 0], blade) });
    for (const z of [.5, -.5]) b.tube([3.6, .85, z], [4.7, .6, z], .09, .09, 6, { color: C.dark, part: blade });
    const brush = parts.add('brush', [-5.6, .55, 0], [0, 0, 1]); b.lathe([-5.6, .55, -1.7], [0, 0, 1], [[0, .02], [.001, .52], [3.4, .52], [3.401, .02]], 12, { color: rgb(0x3f6f9f), part: brush }); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.box([.06, .06, 3.4], { at: [-5.6 + Math.cos(a) * .52, .55 + Math.sin(a) * .52, 0], bevel: 0, color: C.white, part: brush }); } b.box([1.5, .12, 3.5], { at: [-5.45, 1.18, 0], bevel: .04, color: C.orange });
    axle(b, parts, 2.6, .55, 2.45, .38); axle(b, parts, -2.2, .55, 2.45, .38, { twin: true }); axle(b, parts, -3.4, .55, 2.45, .38, { twin: true }); dome(b, [2.4, 2.97, .8]); dome(b, [2.4, 2.97, -.8]);
    return { lamps: [[3.75, 1.2, 1], [3.75, 1.2, -1]], dome: [2.4, 3.1, 0], pose(rig, by, lift, load, t) { rig.set(by.plough, lift * .16, 1, 0, lift * .35, 0); rig.set(by.pile, 0, load > .05 && lift < .3 ? .5 + load * .5 : 0); rig.set(by.brush, lift < .3 && load > .05 ? t * 9 % 6.283 : 0); } };
  },

  deice(b, parts) {
    b.box([8.8, .32, 1.1], { at: [-.2, .88, 0], color: C.dark }); cab(b, { x: 2.5, l: 1.8, w: 2.4, y0: .65, h: 2, color: C.white }); b.box([5.4, 1.45, 2.4], { at: [-1.7, 1.8, 0], bevel: .16, color: rgb(0xe9f6fd) }); sideDecals(b, 'ice', -3.6, .1, 1.45, 2.3, 1.2); b.box([5.44, .2, 2.44], { at: [-1.7, 1.12, 0], bevel: .05, color: C.blue });
    b.lathe([-3.2, 2.5, 0], [0, 1, 0], [[0, .62], [.25, .62], [.3, .45], [.55, .42], [.56, .02]], 12, { color: C.blue }); const px = -3.2, py = 2.95, R = 6.4, boom = parts.add('boom', [px, py, 0]), basket = parts.add('basket', [px + R, py, 0]);
    b.box([R, .36, .36], { at: [px + R / 2, py, 0], bevel: .07, color: C.orange, part: boom }); b.box([R * .5, .26, .42], { at: [px + R * .3, py - .05, 0], bevel: .05, color: C.white, part: boom });
    b.box([1.3, 1.9, 1.5], { at: [px + R + .65, py + .35, 0], bevel: .12, color: C.white, part: basket }); pane(b, [[px + R + 1.31, py + .2, .62], [px + R + 1.31, py + .2, -.62], [px + R + 1.31, py + 1.15, -.62], [px + R + 1.31, py + 1.15, .62]], { part: basket }); for (const s of [1, -1]) { const z = s * .751, q = [[px + R + .15, py + .2, z], [px + R + 1.15, py + .2, z], [px + R + 1.15, py + 1.15, z], [px + R + .15, py + 1.15, z]]; pane(b, s > 0 ? q : q.reverse(), { part: basket }); }
    b.tube([px + R + 1.2, py - .3, .4], [px + R + 2.5, py - .15, .4], .07, .05, 6, { color: C.dark, part: basket }); b.lathe([px + R + 2.5, py - .15, .4], [1, .1, 0], [[0, .05], [.25, .13], [.26, .01]], 8, { color: C.orange, part: basket });
    const spray = parts.add('spray', [px + R + 2.75, py - .12, .4], [0, 0, 1], basket); b.surf((l, v) => { const r = .06 + l * .24; return [px + R + 2.78 + l * 2.6, py - .1 + l * .2 - l * l * .5 + Math.sin(v) * r, .4 + Math.cos(v) * r]; }, range(5), range(7, 0, Math.PI * 2), { out: (p) => [0, p[1] - py, p[2] - .4], color: rgb(0xd6f1ff), glow: .4, part: spray });
    axle(b, parts, 3.3, .5, 2.35, .32); axle(b, parts, -2.6, .5, 2.35, .32, { twin: true }); for (const s of [1, -1]) b.box([.05, .2, .3], { at: [-4.42, 1.2, s * .95], bevel: .01, color: C.tail }); dome(b, [3.1, 2.67, .85]);
    return { lamps: [[4.4, 1.08, .95], [4.4, 1.08, -.95]], dome: [3.1, 2.85, .85], pose(rig, by, lift, load) { const a = Math.asin(lift * 5.4 / R), dx = -R * (1 - Math.cos(a)); rig.set(by.boom, a); rig.set(by.basket, 0, 1, dx, R * Math.sin(a), 0); rig.set(by.spray, 0, lift > .3 && load > .05 ? 1 : 0); } };
  },

  fire(b, parts) {
    const z = 1.5; b.extrude([[-5.6, .7], [5.2, .7], [5.75, 1.25], [5.72, 1.7], [4.95, 3.1], [4.6, 3.3], [-5.5, 3.3], [-5.7, 3.1], [-5.7, .9]], 3, { color: C.red, bevel: .16 }); b.box([9, .5, 2.2], { at: [-.4, .8, 0], color: C.dark });
    pane(b, [[5.7, 1.76, 1.3], [5.7, 1.76, -1.3], [5.02, 2.98, -1.22], [5.02, 2.98, 1.22]]); sidePanes(b, [[3.1, 1.76], [5.35, 1.76], [4.72, 2.96], [3.1, 2.96]], z - .002); for (const s of [1, -1]) b.box([.1, 1.24, .04], { at: [4.15, 2.36, s * z], bevel: 0, color: C.red });
    sideDecals(b, 'fire', -.1, 2.7, 1.9, 2.9, z); for (const s of [1, -1]) { b.box([10.9, .16, .03], { at: [-.2, 1.5, s * (z + .01)], bevel: 0, color: C.white }); for (let i = 0; i < 3; i++) { b.box([1.55, 1.35, .04], { at: [-4.6 + i * 1.72, 2.38, s * z], bevel: .02, color: C.steel }); for (let k = 0; k < 4; k++) b.box([1.5, .03, .05], { at: [-4.6 + i * 1.72, 1.95 + k * .28, s * (z + .004)], bevel: 0, color: C.grey }); } b.box([.08, .24, .5], { at: [5.7, 1.35, s * 1.08], bevel: .03, color: C.lamp, glow: .6 }); }
    b.box([.5, .4, 3.0], { at: [5.55, .82, 0], bevel: .12, color: C.white }); decal(b, 'fire', [[-5.71, 1.6, -.9], [-5.71, 1.6, .9], [-5.71, 2.6, .9], [-5.71, 2.6, -.9]]); b.box([5.6, .3, 1.9], { at: [-1.6, 3.42, 0], bevel: .1, color: C.light }); for (const s of [1, -1]) b.tube([-4.6, 3.66, s * .5], [1.2, 3.66, s * .5], .05, .05, 5, { color: C.steel }); for (let i = 0; i < 9; i++) b.tube([-4.4 + i * .68, 3.66, -.5], [-4.4 + i * .68, 3.66, .5], .035, .035, 4, { color: C.steel });
    const gun = parts.add('gun', [3.6, 3.4, 0], [0, 0, 1]); b.lathe([3.6, 3.28, 0], [0, 1, 0], [[0, .4], [.2, .34], [.24, .01]], 10, { color: C.dark }); b.tube([3.4, 3.62, 0], [5.3, 3.72, 0], .13, .1, 8, { color: C.yellow, part: gun }); b.lathe([5.3, 3.72, 0], [1, .05, 0], [[0, .1], [.25, .19], [.26, .01]], 8, { color: C.dark, part: gun });
    for (const x of [4.0, 2.4, -2.4, -4.0]) axle(b, parts, x, .66, 2.96, .46, { hub: C.red }); for (const s of [1, -1]) { b.box([.55, .22, .8], { at: [4.35, 3.4, s * .95], bevel: .06, color: rgb(0x2b6cf0), glow: 1 }); }
    return { lamps: [[5.8, 1.35, 1.08], [5.8, 1.35, -1.08]], dome: [4.35, 3.6, 0], blue: true, pose(rig, by, lift) { rig.set(by.gun, lift * .6); } };
  },
};
export const VEHICLE_KINDS = Object.keys(BUILD);

const kinds = new Map(); let shared = null, busGlassMat = null;
function kindAssets(THREE, kind, airline) {
  const key = kind + (kind === 'catering' ? airline : ''); if (kinds.has(key)) return kinds.get(key);
  const b = new Builder(WHITE_UV), glass = kind === 'bus' ? new Builder() : null, parts = new PartList(), def = BUILD[kind](b, parts, rgb(AIRLINE_COLOUR[airline] ?? 0xe06a2c), glass), dome = def.blue ? [.15, .4, 1] : [1, .55, .08];
  const lamps = [...def.lamps.flatMap((at) => [{ at, tint: [1, .95, .82], size: .75, kind: LAMP.head, aim: [1, 0, 0] }]), ...(def.blue ? [[...def.dome.slice(0, 2), .95], [...def.dome.slice(0, 2), -.95]] : [def.dome]).map((at) => ({ at, tint: dome, size: 1.25, kind: LAMP.amber }))];
  const glassGeo = glass?.tris ? glass.geometry(THREE, { glow: true }) : null;
  const out = { ...def, parts, geometry: b.geometry(THREE, { glow: true }), glassGeo, lampGeo: lampGeometry(THREE, lamps), wheels: parts.list.map((p, i) => (p.name.startsWith('axle') ? { i, r: p.pivot[1] } : null)).filter(Boolean), tris: b.tris + (glass?.tris || 0) }; kinds.set(key, out); return out;
}

export function createVehicle(THREE, { kind, airline }) {
  if (!BUILD[kind]) throw new Error('unknown vehicle kind ' + kind);
  shared ||= paintMaterial(THREE, { map: decalSheet(THREE) }, true);
  const a = kindAssets(THREE, kind, airline), by = a.parts.byName, rig = createRig(THREE, a.parts), mesh = riggedMesh(THREE, a.geometry, shared, rig), root = new THREE.Group(), lamps = lampMesh(THREE, a.lampGeo);
  root.add(mesh, lamps.mesh);
  if (a.glassGeo) {
    busGlassMat ||= patchGloss(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .1, metalness: 0, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }), .1, .95, true);
    const gm = riggedMesh(THREE, a.glassGeo, busGlassMat, rig); gm.castShadow = gm.receiveShadow = false; gm.renderOrder = 2; root.add(gm);
  }
  let lift = 0, load = 1, time = 0, roll = 0; const pose = () => a.pose(rig, by, lift, load, time), carts = a.carts ? trailer(root, rig, by) : null;
  root.userData = {
    kind, stats: { near: a.tris }, liftRange: [DOCK[kind].y0, DOCK[kind].y1], dock: new THREE.Vector3(DOCK[kind].x, DOCK[kind].y0, DOCK[kind].z),
    anim: {
      /* metres driven since the last call (negative = backwards) */
      wheels(d) { if (d) { roll = (roll - d) % 1000; for (const w of a.wheels) rig.set(w.i, roll / w.r); } carts?.(); },
      /* t in seconds, t < 0 = off; night 0..1 switches the headlamps on */
      beacon(t, night = 0) { time = Math.max(0, t); lamps.power[LAMP.amber] = t < 0 ? 0 : Math.max(0, Math.sin(t * (a.blue ? 11 : 6.5) + root.id)) ** 4 * 1.3; lamps.power[LAMP.head] = night; lamps.refresh(); if (kind === 'belt' || kind === 'snow') pose(); },
      lift(v) { v = clamp(v); if (v !== lift) { lift = v; pose(); } }, load(v) { v = clamp(v); if (v !== load) { load = v; pose(); } },
      dispose() { rig.dispose(); lamps.mesh.material.dispose(); },
    },
  };
  pose(); return root;
}

/* Bag carts follow the tractor like real ones: every hitch pulls the next axle along */
function trailer(root, rig, by) {
  const state = Array.from({ length: CART.n }, () => ({ x: 0, z: 0, h: 0 })); let lastX = NaN, lastZ = 0, lastH = 0;
  return () => {
    const { x, z } = root.position, h = -root.rotation.y; if (x === lastX && z === lastZ && h === lastH) return;
    const jump = !(Math.hypot(x - lastX, z - lastZ) < 6); lastX = x; lastZ = z; lastH = h; const c = Math.cos(h), s = Math.sin(h); let hx = x + c * CART.first, hz = z + s * CART.first;
    for (let i = 0; i < CART.n; i++) {
      const q = state[i]; if (jump) q.h = h; else { const dx = hx - q.x, dz = hz - q.z; if (dx * dx + dz * dz > .01) q.h = Math.atan2(dz, dx); }
      q.x = hx - Math.cos(q.h) * CART.len; q.z = hz - Math.sin(q.h) * CART.len;
      const lx = (hx - x) * c + (hz - z) * s, lz = -(hx - x) * s + (hz - z) * c; rig.set(by['cart' + i], h - q.h, 1, lx - (CART.first - i * CART.len), 0, lz); hx = q.x; hz = q.z;
    }
  };
}
