/* Lokféierer: exterior train models (agent B).
 * TS.trains.create(trainConfig, { quality, livery, upgrades }) -> TrainModel (see CONTRACT.md).
 * Car frame: forward = -Z, right = +X, origin = body centre at rail-top height.
 * Extras: TS.trains.specs, TS.trains.frontCarLength(cfg), TS.trains.PANTO_WIRE_Y,
 *         model.setWheelDistance(m), model.wheelRadius, car.bogies, car.nose,
 *         model.setExhaust(level01) (diesel smoke; no-op on electric trains). */
(function () {
  'use strict';
  window.TS = window.TS || {};
  const T = THREE;
  const PANTO_WIRE_Y = 5.3; // contact wire height above rail top (A1 CONTACT_H)
  const REF_WHEEL_R = 0.45;
  const GAUGE_HALF = 0.7175;
  const warn = (m) => console.warn('[Lokféierer] trains: ' + m);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const TMP = new T.Color();
  const toRGB = (c) => { TMP.set(c); return [TMP.r, TMP.g, TMP.b]; };
  const lum = (c) => { TMP.set(c); return 0.2126 * TMP.r + 0.7152 * TMP.g + 0.0722 * TMP.b; };

  /* ------------------------------------------------------------------ specs */
  const INSIDE_EMIT = 0x45443f, INSIDE_EMIT_ON = 0x80796a, SEAT_EMIT = 0x4a4a50, SEAT_EMIT_ON = 0x62626a, SHELL_EMIT = 0x44464a, SHELL_EMIT_ON = 0x5a5c60;
  const WIN_DARK = '#161d23';
  const CAB_CEIL_EMIT = 0xa4a8ae;   // emissive of the nose lining seen from the driver's seat (modern cabs with a sloped windscreen)
  const CAB_WALL_D = 2.75;                    // m from the tip of the nose to the wall behind the driver
  const GLASS_D_DAY = 0.9, GLASS_D_CAB = 0.84, PANE_DAY = 0.62, PANE_LIT = 0.4; // tram side glass opacity (day / cab lights on)
  const SEAT_COL = { railcar: '#8c3a30', emu: '#3b5a8c', tram: '#d4582f', kiss: '#9c2a3a', z2200: '#2f4f86', coradia: '#9c2a3a', ic: '#a02b3b', dosto: '#9c2a3a', hst: '#5a2a4e' };   // CFL seats: red / blue moquette; the TGV inOui seats are plum
  const TGV_MASK_LINE = [[0, 1.5], [0.4, 1.5], [1.4, 1.62], [2.6, 2.0], [4.0, 2.7], [5.5, 3.3], [7.3, 3.95]];   // height of the lower edge of the dark mask along the TGV nose (m from the tip, m)
  const SPECS = {
    railcar: {
      W: 2.85, yb: 0.6, floor: 1.05, sill: 1.82, head: 2.95, ytop: 3.95, wheelR: 0.46, wb: 2.4, gap: 0.9,
      pillar: '#e9dcc0', bay: 1.3, doorW: 1.05, doorY0: 0.7, doorMargin: 3.4, bellows: false, buffers: true, diesel: true,
      recipe: { lower: 'body', mid: 'body', upper: 'accent', nose: 'body', doorLower: 'body', doorUpper: 'accent', stripeCol: 'accent', roof: '#bfc3c4' },
      nose: { len: 1.1, N: 5, capSx: 0.88, a: 2.4, b: 2, drop: 0.2, lift: 0, rake: 0.05, pd: 2, pl: 2, pr: 1, sideWin: [1, 3] },
      scr: { kind: 'twin', hw: 1.05, y0: 1.95, y1: 3.15 }, cabFloor: 1.05, mirror: 0.18,
      kinds: { rc: { body: 22.0, bogie: 7.2, front: true, rear: true, doors: 2 } },
    },
    /* CFL Z 2 (class 2000): bordeaux nose with the yellow upper face and two separate windscreens, cream sides with yellow doors, 25.1 m cars. */
    emu: {
      decal: 'cfl',
      cabLining: 0xa7b3bd,
      W: 2.85, yb: 0.6, floor: 1.05, sill: 1.72, head: 2.78, ytop: 4.0, wheelR: 0.43, wb: 2.6, gap: 0.6,
      pillar: '#252a2e', bay: 1.2, doorW: 1.0, doorY0: 0.66, doorMargin: 2.2, bellows: true, buffers: false,
      recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'accent', doorLower: 'stripe', doorUpper: 'stripe', stripeCol: 'accent', roof: '#9a9ea0' },
      nose: { len: 1.3, N: 5, capSx: 0.94, a: 2.2, b: 2, drop: 0.6, lift: 0, rake: 0.2, pd: 1.8, pl: 2, pr: 1, sideWin: null },
      facePanels: [{ y0: 1.95, y1: 3.2, color: 'stripe', r: 0.22, inset: 0.0 }],
      scr: { kind: 'twin', hw: 1.0, y0: 2.12, y1: 3.0, topInset: 0, divX: 0, pillarCol: '#e0a22a' }, cabFloor: 1.05, mirror: 0.2,
      kinds: { cabF: { body: 25.1, bogie: 8.6, front: true, doors: 2 }, mid: { body: 25.1, bogie: 8.6, doors: 2 }, cabR: { body: 25.1, bogie: 8.6, rear: true, doors: 2, panto: [5.8] } },
    },
    /* CFL 2200 (Coradia Duplex): stainless grey double-deck cars, red nose and lower band, one big windscreen in a rounded face. */
    z2200: {
      darkGlass: true, cabWallCol: '#59606a', cabWallFull: true,
      facePanels: [{ y0: 0.95, y1: 1.2, color: '#b7bbbf', r: 0.04, w: 0.5, cx: 0, hole: false, z: 0.004 }, { y0: 0.8, y1: 0.92, color: '#4a4f54', r: 0.03, inset: 0.15, hole: false, z: 0.003 }],
      decal: 'cfl',
      cabLining: 0xdedbd0,
      W: 2.806, yb: 0.6, floor: 1.0, sill: 1.2, head: 1.95, sill2: 2.85, head2: 3.55, ytop: 4.32, wheelR: 0.43, wb: 2.6, gap: 0.75,
      pillar: '#1e2428', bay: 1.5, doorW: 1.3, doorY0: 0.62, doorMargin: 3.0, bellows: true, buffers: false, double: true,
      recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'accent', noseRoof: 'accent', doorLower: 'body', doorUpper: 'body', stripeCol: 'stripe', roof: '#aeb3b6' },
      nose: { len: 2.4, N: 11, zPow: 1.3, capSx: 0.8, a: 2.2, b: 2.0, drop: 1.4, lift: 0.1, rake: 0.38, pd: 2.2, pl: 2, pr: 1, sideWin: [3, 7], roundTip: 0.9, rp: 1.0, lowIn: 0.1, lp: 1.5 }, cabWin: { y0: 1.85, y1: 3.0 },
      scr: { kind: 'single', cabWipers: true, hw: 0.9, y0: 1.95, y1: 3.05, topInset: 0.2 }, cabFrame: { dz: 2.0, capSx: 0.8, rake: 0.3 }, cabFloor: 1.0, mirror: 0.2,
      kinds: { cabF: { body: 27.0, bogie: 9.0, front: true, doors: 2 }, mid: { body: 27.0, bogie: 9.0, doors: 2 }, midP: { body: 27.0, bogie: 9.0, doors: 2, panto: [6.0] }, cabR: { body: 27.0, bogie: 9.0, rear: true, doors: 2 } },
    },
    /* CFL 2300 (Stadler KISS): silver sides, red doors and big red face under a wide windscreen with the LED destination board. */
    kiss: {
      darkGlass: true, cabWallCol: '#59606a', cabWallFull: true,
      facePanels: [{ y0: 1.78, y1: 2.0, color: '#5d636b', r: 0.08, inset: 0.12, hole: false, z: 0.003 }, { y0: 0.7, y1: 1.05, color: '#14171a', r: 0.07, w: 0.17, cx: -0.8, hole: false, z: 0.003 }, { y0: 0.7, y1: 1.05, color: '#14171a', r: 0.07, w: 0.17, cx: 0.8, hole: false, z: 0.003 }],
      decal: 'cfl',
      cabLining: 0xc8ccd0,
      W: 2.8, yb: 0.6, floor: 1.0, sill: 1.3, head: 2.0, sill2: 3.0, head2: 3.75, ytop: 4.6, wheelR: 0.43, wb: 2.5, gap: 0.8,
      pillar: '#20262b', bay: 1.6, doorW: 1.3, doorY0: 0.62, doorMargin: 3.7, bellows: true, buffers: false, double: true,
      recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'accent', noseHi: 'body', noseRoof: 'accent', doorLower: 'accent', doorUpper: 'accent', stripeCol: 'stripe', roof: '#c9ced1' }, noseHiY: 4.4,
      nose: { len: 3.0, N: 14, zPow: 1.4, capSx: 0.72, a: 2.4, b: 2.0, drop: 1.5, lift: 0.15, rake: 0.5, pd: 2.0, pl: 2, pr: 1, sideWin: [4, 9], roundTip: 1.0, rp: 1.0, lowIn: 0.15, lp: 1.3 }, cabWin: { y0: 1.85, y1: 2.95 },
      scr: { kind: 'single', cabWipers: true, hw: 0.98, y0: 2.0, y1: 3.2, topInset: 0.3 }, cabFrame: { dz: 2.3, capSx: 0.8, rake: 0.3 }, cabFloor: 1.0, mirror: 0.2,
      kinds: { cabF: { body: 26.6, bogie: 8.6, front: true, doors: 2 }, mid: { body: 26.6, bogie: 8.6, doors: 2 }, midP: { body: 26.6, bogie: 8.6, doors: 2, panto: [6.0] }, cabR: { body: 26.6, bogie: 8.6, rear: true, doors: 2 } },
    },
    /* CFL 2400 / 2450 (Alstom Coradia Stream HC): white double-deck cars with a red roof stripe and a red lower band, red doors. The end car has the long, low, raked red nose of the real train
       (measured on the Wikimedia photos of 2405 / 2409 / 2410): chin at the rail, a nearly upright face with the headlight pods at the corners, a cowl at 2.3 m, the huge windscreen rising at ~48 degrees
       to the red roof dome, and a black visor around the windscreen that sweeps back along the side over the cab door as a wedge fading out into the white wall.
       nose.prof = keyframes [d from the tip (m), sx (width), roof height, lift, rake, ro (roof arc), lowIn (chamfer)], blended with a monotone cubic. */
    coradia: {
      darkGlass: true, cabWallCol: '#59606a', cabWallFull: true,
      facePanels: [{ y0: 0.64, y1: 0.98, color: '#15181b', r: 0.12, w: 0.3, cx: 0, hole: false, z: 0.004 }],
      decal: 'cfl', noseSkirt: true, arcSteps: 9, winFromTip: 8.3, doorFromTip: 7.2, capBlack: { y0: 2.1 }, pods: { d: 0.2, y: 1.65, w: 0.66, h: 0.29 }, cabDoorAt: { d: 3.95 }, roofGear: { d0: 3.7, d1: 7.0 }, numberX: 0.4,
      cabLining: 0xd5d8da,
      W: 2.9, yb: 0.6, floor: 0.95, sill: 1.2, head: 1.95, sill2: 2.8, head2: 3.55, ytop: 4.3, wheelR: 0.43, wb: 2.6, gap: 0.7,
      pillar: '#14181c', bay: 1.7, doorW: 1.3, doorY0: 0.62, doorMargin: 3.0, bellows: true, buffers: false, double: true,
      recipe: { lower: 'accent', mid: 'accent', upper: 'body', nose: 'accent', noseHi: 'accent', noseRoof: 'accent', doorLower: 'accent', doorUpper: 'accent', stripeCol: 'body', roof: '#b9bec1' }, noseHiY: 1.9,
      nose: {
        len: 3.4, N: 20, zPow: 1.5, ytop: 4.3, capSx: 0.8, a: 2.4, b: 2.0, drop: 2.0, lift: -0.15, rake: 0.12, pd: 2.0, pl: 2, pr: 1, sideWin: null, roundTip: 1.0, rp: 1.0, lowIn: 0.3, lp: 1.3,
        prof: [[0, 0.64, 2.3, -0.15, 0.12, 1.0, 0.3, 0.62], [0.1, 0.76, 2.4, -0.14, 0.11, 1.0, 0.28, 0.62], [0.3, 0.84, 2.62, -0.12, 0.1, 1.0, 0.24, 0.62], [0.6, 0.89, 3.05, -0.08, 0.08, 1.0, 0.18, 0.6], [1.0, 0.94, 3.6, -0.03, 0.05, 0.98, 0.12, 0.56], [1.5, 0.97, 4.0, 0, 0.03, 0.92, 0.06, 0.54], [2.0, 0.99, 4.18, 0, 0.015, 0.8, 0.02, 0.52], [2.7, 1.0, 4.27, 0, 0.005, 0.68, 0, 0.51], [3.4, 1.0, 4.3, 0, 0, 0.62, 0, 0.51]],
      },
      patches: [
        { d: [0, 2.0], M: 16, off: 0.05, col: '#07090b', a: { k: 'x', v: [[0, 0], [1.38, 0], [1.57, 0.7], [1.8, 1.1], [2.0, 1.6]] }, b: { k: 'y', v: [[0, 2.0], [0.43, 2.2], [1.2, 2.35], [2.0, 2.38]] } },
        { d: [1.99, 3.4], M: 10, off: 0.05, col: '#07090b', a: { k: 'y', v: [[1.99, 3.7], [3.4, 3.5]] }, b: { k: 'y', v: [[1.99, 2.38], [3.4, 2.4]] } },
        { d: [3.4, 3.4], extra: [3.5, 4.4], M: 8, col: '#07090b', a: { k: 'y', v: [[3.4, 3.5], [4.4, 3.3]] }, b: { k: 'y', v: [[3.4, 2.4], [3.5, 2.97], [4.4, 2.97]] } },
        { d: [0.2, 1.38], M: 12, off: 0.065, col: [[0.2, '#4a5b6a'], [1.38, '#b3c5d4']], a: { k: 'y', v: [[0, 9]] }, b: { k: 'x', v: [[0.2, 0.86], [0.3, 1.0], [0.43, 1.05], [0.71, 1.0], [1.03, 0.88], [1.2, 0.74], [1.38, 0.58]] } },
        { extra: [4.4, 5.4, 6.4, 7.4, 8.3], M: 8, off: 0.012, col: 'body', a: { k: 'y', v: [[4.4, 1.96]] }, b: { k: 'y', v: [[4.4, 1.62], [5.4, 1.4], [6.4, 1.1], [7.4, 0.9], [8.3, 0.85]] } },
        { extra: [4.4, 4.9, 5.4, 6.0, 6.7, 7.4], M: 14, col: '#07090b', a: { k: 'y', v: [[4.4, 3.0]] }, b: { k: 'y', v: [[4.4, 1.65]] }, fade: { d0: 5.0, d1: 7.4, yRef: 1.95, lo: 'lower', hi: 'upper' } },
      ],
      scr: { kind: 'roof', cabWipers: true, hw: 0.95, y0: 1.9, y1: 3.1, topInset: 0.3 }, cabFrame: { dz: 2.2, capSx: 0.8, rake: 0.3 }, cabFloor: 0.95, mirror: 0.2,
      kinds: { cabF: { body: 27.33, bogie: 9.2, front: true, doors: 2 }, mid: { body: 27.33, bogie: 9.2, doors: 2 }, midP: { body: 27.33, bogie: 9.2, doors: 2, panto: [6.0] }, cabR: { body: 27.33, bogie: 9.2, rear: true, doors: 2 } },
    },
    tram: {
      /* The outside is the shell of pb/lux-tram-model.js (shared with Lux Drive), 2.65 m wide; W and ytop here are the lining INSIDE it: the saloon and the cab, which the cameras, the people
         and cab.js are built on.  `module` names the module of the shell, bogies the places of the bogies (m from the middle, rear positive). */
      W: 2.4, yb: 0.3, floor: 0.4, sill: 0.95, head: 2.45, ytop: 3.35, wheelR: 0.3, wb: 1.8, gap: 0.4, endWall: 0.3, pantoY: 3.66,
      pillar: '#10141a', bay: 1.5, doorW: 1.3, doorY0: 0.36, doorTop: 2.36, doorMargin: 2.4, bellows: true, bellowsFull: true, buffers: false, tram: true,
      recipe: { lower: '#14181d', mid: '#14181d', upper: '#1d2329', nose: 'body', doorLower: 'accent', doorUpper: 'body', stripeCol: 'stripe', roof: 'body' },
      nose: { len: 2.1, N: 9, capSx: 0.8, a: 2, b: 2, drop: 0.62, lift: 0.0, rake: 0.2, pd: 2, pl: 2, pr: 1, sideWin: [1, 6] },
      scr: { kind: 'single', hw: 0.92, y0: 1.24, y1: 2.6, topInset: 0.28 }, cabFloor: 0.62, mirror: 0.22,
      kinds: {
        cabF: { module: 'C', body: 8.0, bogies: [1.6], track: [1.7, 4.2], front: true }, cabR: { module: 'C', body: 8.0, bogies: [-1.6], track: [4.2, 1.7], rear: true },
        door: { module: 'S', body: 6.2, bogies: [], track: [3.3, 3.3] }, short: { module: 'R', body: 4.2, bogies: [0], track: [1.8, 1.8] }, shortP: { module: 'R', body: 4.2, bogies: [0], track: [1.8, 1.8], panto: [0] },
      },
    },
    /* CFL 3000 (Alstom, 200 km/h) with grey single-deck coaches; the driving trailer at the other end. */
    ic: {
      decal: 'cfl',
      cabLining: 0xa9b6c1,
      W: 2.82, yb: 0.62, floor: 1.12, sill: 1.85, head: 3.0, ytop: 4.2, wheelR: 0.46, wb: 2.6, gap: 1.0,
      pillar: '#20262b', bay: 1.5, doorW: 1.2, doorY0: 0.66, doorMargin: 3.3, bellows: true, buffers: true, tables: true,
      recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'body', doorLower: 'stripe', doorUpper: 'stripe', stripeCol: 'stripe', roof: '#c4c8cb' },
      nose: { len: 2.4, N: 8, capSx: 0.8, a: 2.2, b: 2, drop: 0.5, lift: 0, rake: 0.1, pd: 2, pl: 2, pr: 1, sideWin: [2, 5] },
      scr: { kind: 'single', hw: 0.95, y0: 1.95, y1: 3.15 }, cabFloor: 1.12, mirror: 0.2,
      loco: {
        W: 2.9, yb: 0.75, floor: 1.35, sill: 2.0, head: 3.3, ytop: 4.2, wheelR: 0.6, wb: 2.8, cabFloor: 1.35,
        nose: { len: 1.9, N: 7, capSx: 0.86, a: 2, b: 2, drop: 0.35, lift: 0, rake: 0.42, pd: 2, pl: 2, pr: 1, sideWin: null },
        scr: { kind: 'twin', hw: 1.0, y0: 2.3, y1: 3.25, topInset: 0.08, divX: 0, pillarCol: '#14171a' }, apron: { depth: 0.3 }, cabDoor: true,
        facePanels: [{ y0: 2.1, y1: 3.5, color: 'stripe', r: 0.2, inset: 0.0 }],
        recipe: { lower: 'body', mid: 'body', upper: 'body', nose: 'body', noseHi: 'stripe', doorLower: 'body', doorUpper: 'body', stripeCol: 'accent', roof: '#b4babd' },
      },
      kinds: { loco: { body: 19.1, bogie: 5.2, front: true, loco: true, doors: 0, panto: [-3.6, 3.6] }, coach: { body: 26.4, bogie: 9.0, doors: 2 }, dt: { body: 26.4, bogie: 9.0, rear: true, doors: 2 } },
    },
    /* CFL 4000 (Bombardier TRAXX) + Dosto double-deck coaches + a driving trailer. */
    dosto: {
      darkGlass: true,
      decal: 'cfl',
      cabLining: 0xbcc8d3,
      W: 2.8, yb: 0.6, floor: 0.95, sill: 1.05, head: 1.9, sill2: 2.75, head2: 3.6, ytop: 4.32, wheelR: 0.43, wb: 2.6, gap: 0.75,
      pillar: '#1e2428', bay: 1.5, doorW: 1.3, doorY0: 0.62, doorMargin: 3.0, bellows: true, buffers: false, double: true,
      recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'accent', doorLower: 'body', doorUpper: 'body', stripeCol: 'stripe', roof: '#aeb3b6' },
      nose: { len: 2.4, N: 8, capSx: 0.85, a: 1.8, b: 2, drop: 0.8, lift: 0.05, rake: 0.45, pd: 1.7, pl: 2, pr: 1, sideWin: [3, 6] }, cabWin: { y0: 1.85, y1: 3.0 },
      scr: { kind: 'single', hw: 0.92, y0: 1.95, y1: 3.2, topInset: 0.18 }, cabFloor: 0.95, mirror: 0.2,
      loco: {
        W: 2.97, yb: 0.75, floor: 1.35, sill: 2.0, head: 3.3, ytop: 4.25, wheelR: 0.6, wb: 2.8, cabFloor: 1.35,
        nose: { len: 0.8, N: 3, capSx: 0.97, a: 3, b: 2, drop: 0.05, lift: 0, rake: 0.03, pd: 2, pl: 2, pr: 1, sideWin: null },
        scr: { kind: 'twin', hw: 1.15, y0: 2.3, y1: 3.45, divX: 0, pillarCol: '#14171a' }, apron: { depth: 0.3 }, cabDoor: true,
        facePanels: [{ y0: 1.95, y1: 3.75, color: 'body', r: 0.15, inset: 0.0 }],
        recipe: { lower: 'accent', mid: 'body', upper: 'body', nose: 'accent', doorLower: 'body', doorUpper: 'body', stripeCol: 'accent', roof: '#b4babd' },
      },
      kinds: { loco: { body: 18.9, bogie: 5.2, front: true, loco: true, doors: 0, panto: [-3.6, 3.6] }, coach: { body: 26.4, bogie: 9.0, doors: 2 }, dt: { body: 26.4, bogie: 9.0, rear: true, doors: 2 } },
    },
    /* SNCF TGV inOui Euroduplex (TGV 2N2): 2 power cars + 8 articulated double-deck trailers. Silver-white, dark glazed band along the power car, the red line along the whole train,
       dark nose top and windscreen. */
    hst: {
      paintRough: 0.9, paintMetal: 0,
      darkGlass: true,
      decal: 'tgv',
      cabLining: 0xa9bde6,
      W: 2.9, yb: 0.62, floor: 0.8, sill: 1.15, head: 1.95, sill2: 2.72, head2: 3.5, ytop: 4.3, wheelR: 0.46, wb: 3.0, gap: 0.5,
      pillar: '#262c34', blank: '#5a616a', bay: 1.4, doorW: 1.25, doorY0: 0.66, doorMargin: 2.6, bellows: true, buffers: false, tables: true, double: true,
      recipe: { lower: 'body', mid: 'body', upper: 'body', nose: 'body', noseRoof: 'body', doorLower: 'body', doorUpper: 'body', stripeCol: 'accent', roof: '#9ea4a9' }, noseKeepStripe: true, noseHiY: 2.72,
      nose: { len: 7.2, N: 26, zPow: 1.7, capSx: 0.68, a: 3.0, b: 2.0, drop: 3.0, lift: 0.1, rake: 0.35, pd: 2.0, pl: 1.5, pr: 1, sideWin: null, roundTip: 1.0, rp: 1.0, lowIn: 0.5, lp: 1.0, roofScr: { k0: 11, k1: 21, xlim: 0.93 } },
      lamp: { y: 1.52, d: 0.3, x: 0.62, s: 1.25 },
      /* the dark glossy mask of the TGV Duplex nose (windscreen + headlight band) is everything above the red inOui line; the chin bulb below it stays body colour, the pilot skirt is black */
      sweeps: [{ pts: [[0.4, 1.5], [1.4, 1.62], [2.6, 2.0], [4.0, 2.7], [5.5, 3.3]], w: 0.2, color: 'accent' }],
      carbon: { low: [[2.2, 1.9], [3.2, 2.35], [4.0, 2.7], [5.5, 3.3], [7.3, 3.7]], h: 0.75, d0: 2.3, color: '#1c2128' },
      nosePaint: (d, ax, y, c) => {   // only the narrow headlight mask low on the nose (a sharp strip) and the small dark skirt under the chin bulb
        if (y > 1.3 && y < 1.66 && d < 1.5) return [0.04, 0.045, 0.055];
        if (y < 0.86 && d < 2.0) return [0.12, 0.13, 0.15];
        return null;
      },
      scr: { kind: 'roof', hw: 0.72, y0: 2.35, y1: 3.3 }, cabFloor: 1.45, mirror: 0.2, tilt: true, cabFrame: { dz: 4.0, capSx: 0.66, rake: 0.1 },
      pc: { floor: 1.45, cabFloor: 1.45, wb: 3.0, wheelR: 0.46, double: false, sill: 1.75, head: 2.85 },
      kinds: { pcF: { body: 22.15, bogie: 7.4, front: true, pcar: true, doors: 0, panto: [5.5] }, trailer: { body: 18.2, bogie: 9.35, doors: 2, shared: true }, pcR: { body: 22.15, bogie: 7.4, rear: true, pcar: true, doors: 0, panto: [-5.5] } },
    },
  };

  function composition(model, count) {
    const n = Math.max(1, count | 0);
    const mk = (kind, i) => ({ kind, index: i });
    if (model === 'railcar') return [mk('rc', 0)];
    if (model === 'emu') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'cabF' : i === n - 1 ? 'cabR' : 'mid', i));
    if (model === 'tram') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'cabF' : i === n - 1 ? 'cabR' : i % 2 ? 'door' : i === 2 ? 'shortP' : 'short', i));   // the seven modules: C S R S R S C
    if (model === 'kiss' || model === 'z2200') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'cabF' : i === n - 1 ? 'cabR' : i === 1 ? 'midP' : 'mid', i));
    if (model === 'coradia') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'cabF' : i === n - 1 ? 'cabR' : i === 1 || (n > 4 && i === n - 2) ? 'midP' : 'mid', i));   // the long 2450 carries two pantographs
    if (model === 'ic' || model === 'dosto') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'loco' : i === n - 1 ? 'dt' : 'coach', i));
    if (model === 'hst') return Array.from({ length: Math.max(2, n) }, (_, i) => mk(i === 0 ? 'pcF' : i === n - 1 ? 'pcR' : 'trailer', i));
    return [mk('rc', 0)];
  }

  /* ---------------------------------------------------------------- materials */
  const shared = {};
  function sharedMats() {
    if (shared.paint) return shared;
    const vc = { vertexColors: true };
    shared.paint = new T.MeshStandardMaterial({ ...vc, roughness: 0.36, metalness: 0.18 });
    shared.trim = new T.MeshStandardMaterial({ ...vc, roughness: 0.62, metalness: 0.15 });
    shared.metal = new T.MeshStandardMaterial({ ...vc, roughness: 0.42, metalness: 0.8, side: T.DoubleSide });
    shared.rubber = new T.MeshStandardMaterial({ ...vc, roughness: 0.95, metalness: 0, side: T.DoubleSide });   // double-sided: the gangway bellows are seen from inside the saloon
    shared.steel = new T.MeshStandardMaterial({ ...vc, roughness: 0.34, metalness: 0.3 });   // stainless poles and rails (no env map: a low metalness keeps them light)
    shared.glass = new T.MeshStandardMaterial({ color: 0x4f6779, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 0.5 });
    shared.inside = new T.MeshStandardMaterial({ color: 0xbcbab2, roughness: 0.95, metalness: 0, side: T.BackSide });
    shared.floor = new T.MeshStandardMaterial({ ...vc, roughness: 0.9, metalness: 0, side: T.DoubleSide });
    shared.lit = new T.MeshBasicMaterial({ ...vc, side: T.DoubleSide });
    shared.litF = new T.MeshBasicMaterial({ ...vc });   // single-sided unlit colour (door film: only seen from outside)
    shared.lensOff = new T.MeshStandardMaterial({ ...vc, roughness: 0.2, metalness: 0.3 });
    shared.vest = new T.MeshBasicMaterial({ map: vestTexture() });
    shared.m = shared.metal; shared.r = shared.rubber;
    for (const k of Object.keys(shared)) if (shared[k]) shared[k].userData.shared = true;
    return shared;
  }
  let vestTex = null;
  function vestTexture() { // painted vestibule: side walls in perspective, floor, ceiling lamp, partition, grab poles
    if (vestTex) return vestTex;
    const w = 256, h = 512, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const x = cv.getContext('2d');
    x.fillStyle = '#d6d2bb'; x.fillRect(0, 0, w, h);
    const bx0 = 58, bx1 = 198, by0 = 120, by1 = 380; // back wall rectangle
    const poly = (pts, c) => { x.fillStyle = c; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill(); };
    poly([[0, 0], [w, 0], [bx1, by0], [bx0, by0]], '#f2efe2'); // ceiling
    poly([[0, h], [w, h], [bx1, by1], [bx0, by1]], '#6f6c60'); // floor
    poly([[0, 0], [bx0, by0], [bx0, by1], [0, h]], '#b9b49c'); // left wall
    poly([[w, 0], [bx1, by0], [bx1, by1], [w, h]], '#a9a48d'); // right wall
    x.fillStyle = '#8f8c7c'; x.fillRect(bx0, by0, bx1 - bx0, by1 - by0); // back partition
    x.fillStyle = '#3d5667'; x.fillRect(bx0 + 22, by0 + 24, bx1 - bx0 - 44, 120); // glass towards the saloon
    x.fillStyle = '#c8d3d8'; x.fillRect(bx0 + 22, by0 + 24, bx1 - bx0 - 44, 14);
    x.fillStyle = '#fffbe6'; x.fillRect(70, 12, 116, 14); x.fillStyle = '#fff'; x.fillRect(96, 40, 64, 8); // lamps
    x.fillStyle = '#e3b92c'; x.fillRect(20, 40, 10, h - 90); x.fillRect(w - 30, 40, 10, h - 90); // grab poles
    x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(0, h - 70, w, 70); // dark step well
    x.fillStyle = '#e3d04a'; x.fillRect(0, h - 74, w, 6); // yellow step edge
    vestTex = new T.CanvasTexture(cv); vestTex.colorSpace = T.SRGBColorSpace; vestTex.anisotropy = 4;
    return vestTex;
  }
  /* Destination display (amber LED text on black), one canvas texture per train so setDestination only touches that train. */
  function drawDest(tex, text) {
    const cv = tex.image, x = cv.getContext('2d'), w = cv.width, h = cv.height;
    x.fillStyle = '#07090b'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffa23a'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let px = Math.round(h * 0.62); x.font = '600 ' + px + 'px Helvetica, Arial, sans-serif';
    while (x.measureText(text).width > w * 0.92 && px > 12) { px -= 2; x.font = '600 ' + px + 'px Helvetica, Arial, sans-serif'; }
    x.shadowColor = '#ff8a1e'; x.shadowBlur = h * 0.18; x.fillText(text, w / 2, h * 0.54);
    tex.needsUpdate = true;
  }
  function destTexture(text) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64;
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    drawDest(tex, text);
    return tex;
  }
  /* Passenger information screens in the Luxtram saloon (ceiling, above the aisle): line badge, destination, the next stops with minutes. One canvas per train. */
  function drawPax(tex, info) {
    const cv = tex.image, x = cv.getContext('2d'), w = cv.width, h = cv.height;
    info = info || {};
    x.fillStyle = '#0a1226'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#16264a'; x.fillRect(0, 0, w, 64);
    x.fillStyle = '#7b3f98'; x.beginPath(); if (x.roundRect) x.roundRect(14, 10, 70, 44, 9); else x.rect(14, 10, 70, 44); x.fill();
    x.fillStyle = '#fff'; x.font = '800 36px Helvetica, Arial, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText('T1', 49, 34);
    x.textAlign = 'left'; x.font = '700 34px Helvetica, Arial, sans-serif'; x.fillText((info.dest || '').slice(0, 20), 100, 34);
    x.textAlign = 'right'; x.fillStyle = '#9fb3d9'; x.font = '600 30px Helvetica, Arial, sans-serif'; x.fillText(info.clock || '', w - 16, 34);
    const rows = info.next || [];
    rows.slice(0, 4).forEach((r, i) => {
      const y = 98 + i * 52;
      if (i === 0) { x.fillStyle = 'rgba(255,194,74,0.16)'; x.fillRect(8, y - 24, w - 16, 48); }
      x.fillStyle = i === 0 ? '#ffd27a' : '#e8eefb'; x.textAlign = 'left'; x.font = (i === 0 ? '700 ' : '500 ') + '32px Helvetica, Arial, sans-serif';
      x.fillText(String(r.name || '').slice(0, 22), 22, y);
      x.textAlign = 'right'; x.fillStyle = i === 0 ? '#ffd27a' : '#9fb3d9'; x.fillText(r.min <= 0 ? 'now' : r.min + "'", w - 18, y);
    });
    if (info.atStop) { x.fillStyle = '#3ddc84'; x.textAlign = 'center'; x.font = '700 24px Helvetica, Arial, sans-serif'; x.fillText(info.atStop, w / 2, h - 16); }
    tex.needsUpdate = true;
  }
  function paxTexture() {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288;
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    drawPax(tex, { dest: '', next: [] });
    return tex;
  }
  const glowCache = new Map();
  function glowTexture(col) {
    if (glowCache.has(col)) return glowCache.get(col);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, col); g.addColorStop(0.25, col + 'aa'); g.addColorStop(1, col + '00');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; glowCache.set(col, t); return t;
  }
  /* ---------------------------------------------------------------- wipers + windscreen rain
   * Tandem (parallel) wipers: both arms park along the lower edge pointing to the driver's left, sweep together up to ~90 degrees and back,
   * with a short pause at both ends. One cycle = phase 0..1: up stroke, pause, down stroke, pause (parked at phase 0). */
  const WIPER_SWEEP = 1.55, WIPER_DWELL = 0.09;
  const WIPER_STROKE = (1 - 2 * WIPER_DWELL) / 2;
  function wiperAngle(phase) {
    const p = phase - Math.floor(phase), s = WIPER_STROKE;
    if (p < s) return WIPER_SWEEP * (0.5 - 0.5 * Math.cos(Math.PI * (p / s)));
    if (p < s + WIPER_DWELL) return WIPER_SWEEP;
    if (p < 2 * s + WIPER_DWELL) return WIPER_SWEEP * (0.5 + 0.5 * Math.cos(Math.PI * ((p - s - WIPER_DWELL) / s)));
    return 0;
  }
  const RAIN_VERT = 'varying vec2 vG; void main(){ vG = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const RAIN_FRAG = `
    uniform float uCycles, uC0, uWet, uSnow, uLight, uSweep, uDwell, uPeriod, uL, uH, uHW, uTop;
    uniform vec2 uPx;
    varying vec2 vG;
    float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float swept(vec2 piv){
      vec2 d = vG - piv; float r = length(d);
      if (r > uL + 0.02 || r < 0.02) return 1e3;
      float phi = atan(d.y, -d.x);
      if (phi < -0.03 || phi > uSweep + 0.03) return 1e3;
      float s = (1.0 - 2.0 * uDwell) * 0.5, f = clamp(phi / uSweep, 0.0, 1.0);
      float u = acos(clamp(1.0 - 2.0 * f, -1.0, 1.0)) / 3.14159265;
      float P = fract(uCycles);
      float a1 = mod(P - s * u, 1.0), a2 = mod(P - (s + uDwell + s * (1.0 - u)), 1.0);
      return min(a1, a2);
    }
    vec4 layer(float cell, float seed, float dens, float rmin, float rmax, float ageS, float born){
      vec2 g = vG / cell; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
      float h1 = hsh(id + seed), h2 = hsh(id * 1.7 + seed + 3.1), h3 = hsh(id * 2.3 + seed + 7.7);
      if (h1 > dens * uWet) return vec4(0.0);
      vec2 c = (vec2(h2, h3) - 0.5) * 0.45;
      float r = mix(rmin, rmax, h3 * h3);
      float grow = smoothstep(h2 * born, h2 * born + 0.7, ageS);
      vec2 q = (f - c) / (r * grow + 1e-4);
      float d = length(q);
      if (d > 1.0 || grow < 0.02) return vec4(0.0);
      float body = 1.0 - smoothstep(0.78, 1.0, d);
      float hl = smoothstep(0.62, 0.0, length(q - vec2(-0.36, 0.4)));
      float rim = smoothstep(0.45, 0.95, d);
      vec3 rain = mix(vec3(0.07, 0.09, 0.11), vec3(0.8, 0.86, 0.93) * (0.35 + 0.65 * uLight), hl);
      vec3 snow = vec3(0.9, 0.93, 0.98) * (0.45 + 0.55 * uLight);
      vec3 col = mix(rain, snow, uSnow);
      float a = mix(0.26 + 0.42 * hl + 0.2 * rim, 0.85, uSnow) * body;
      return vec4(col, a);
    }
    void main(){
      float hw = mix(uHW, uHW - uTop, clamp(vG.y / uH, 0.0, 1.0));
      float edge = smoothstep(hw, hw - 0.025, abs(vG.x)) * smoothstep(-0.02, 0.03, vG.y) * smoothstep(uH + 0.02, uH - 0.03, vG.y);
      if (edge < 0.01 || uWet < 0.01) discard;
      float cap = max(uCycles - uC0, 0.0);
      float age = min(min(swept(vec2(uPx.x, 0.0)), swept(vec2(uPx.y, 0.0))), cap) * uPeriod;
      float born = mix(9.0, 4.0, uWet);
      vec4 a = layer(mix(0.05, 0.07, uSnow), 0.0, mix(0.7, 0.3, uSnow), 0.07, 0.2, age, born);
      vec4 b = layer(mix(0.021, 0.04, uSnow), 11.0, mix(0.85, 0.0, uSnow), 0.16, 0.34, age, born * 0.8);
      vec4 c = mix(b, a, step(0.001, a.a));
      gl_FragColor = vec4(c.rgb, c.a * edge);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  /* the drops: one transparent quad just inside the windscreen (child of the wiper frame: x right, y up along the glass, origin on the pivot line) */
  function makeRainGlass(hwG, H, topInset, L, px0, px1) {
    const g = new T.BufferGeometry(), x = hwG + 0.03, y0 = -0.03, y1 = H + 0.03;
    g.setAttribute('position', new T.Float32BufferAttribute([-x, y0, 0, x, y0, 0, -x, y1, 0, x, y1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const m = new T.ShaderMaterial({
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
      uniforms: {
        uCycles: { value: 0 }, uC0: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uLight: { value: 1 }, uSweep: { value: WIPER_SWEEP }, uDwell: { value: WIPER_DWELL },
        uPeriod: { value: 1.25 }, uL: { value: L }, uH: { value: H }, uHW: { value: hwG }, uTop: { value: topInset }, uPx: { value: new T.Vector2(px0, px1) },
      },
    });
    const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; mesh.name = 'windscreen-rain';
    mesh.userData.disposeGeo = true; mesh.userData.ownMat = m;
    return mesh;
  }

  /* ---------------------------------------------------------------- head / tail light beams (additive cones, visible in haze, fog, rain, snow and at night) */
  const BEAM_VERT = `
    uniform vec3 uDir; uniform float uLen, uTan, uR0;
    attribute vec3 aApex; attribute vec2 aSeg; attribute vec3 aCol;
    varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vZ;
    void main(){
      vec3 d = normalize(uDir); vec3 u = normalize(cross(d, vec3(0.0, 1.0, 0.0))); vec3 v = cross(u, d);
      vec3 rad = u * cos(aSeg.x) + v * sin(aSeg.x);
      float t = aSeg.y;
      vec3 p = aApex + d * (t * uLen) + rad * (uR0 * (1.0 - t) + t * uLen * uTan);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vN = normalize(mat3(modelViewMatrix) * normalize(rad - d * uTan)); vV = normalize(-mv.xyz);
      vT = t; vC = aCol; vZ = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const BEAM_FRAG = `
    uniform float uAmt, uNear;
    varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vZ;
    void main(){
      float f = abs(dot(normalize(vN), normalize(vV)));
      float a = uAmt * pow(f, 1.7) * pow(1.0 - vT, 1.5) * smoothstep(0.0, 0.06, vT) * smoothstep(uNear, uNear * 4.0, vZ);
      gl_FragColor = vec4(vC, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  function makeBeamMaterial(dir, len, tan) {
    return new T.ShaderMaterial({
      vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
      uniforms: { uDir: { value: new T.Vector3(dir[0], dir[1], dir[2]) }, uLen: { value: len }, uTan: { value: tan }, uR0: { value: 0.12 }, uAmt: { value: 0 }, uNear: { value: 2.0 } },
    });
  }
  const BEAM_SEGS = 14;
  /* cones for the given lamp apexes ([x, y, z] in car space); tint = [r, g, b] */
  function beamGeometry(apexes, tint) {
    const pos = [], ap = [], sg = [], cl = [], idx = [];
    apexes.forEach((a) => {
      const base = pos.length / 3;
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < BEAM_SEGS; i++) {
        pos.push(a[0], a[1], a[2]); ap.push(a[0], a[1], a[2]); sg.push((i / BEAM_SEGS) * Math.PI * 2, ring); cl.push(tint[0], tint[1], tint[2]);
      }
      for (let i = 0; i < BEAM_SEGS; i++) { const j = (i + 1) % BEAM_SEGS; idx.push(base + i, base + j, base + BEAM_SEGS + i, base + j, base + BEAM_SEGS + j, base + BEAM_SEGS + i); }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aApex', new T.Float32BufferAttribute(ap, 3));
    g.setAttribute('aSeg', new T.Float32BufferAttribute(sg, 2)); g.setAttribute('aCol', new T.Float32BufferAttribute(cl, 3));
    g.setIndex(idx);
    return g;
  }

  /* Draw-call diet for the rail cars: the plain vertex-coloured detail materials (trim, metal, steel, rubber, floor, off lenses) share ONE double-sided material, the unlit ones another.
     A car had 10 material groups in its detail mesh; now 5 - 6. (The tram keeps its separate materials: its baked models and looks depend on them.) */
  const RAIL_ALIAS = Object.freeze({ trim: 'detail', metal: 'detail', m: 'detail', steel: 'detail', rubber: 'detail', r: 'detail', floor: 'detail', lensOff: 'detail', litF: 'lit' });
  function trainMats() {
    const s = sharedMats();
    const m = Object.assign({}, s);
    m.headF = new T.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 0, roughness: 0.2, metalness: 0.2 });
    m.tailR = new T.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xff2a1a, emissiveIntensity: 0, roughness: 0.3, metalness: 0.1 });
    m.lamp = new T.MeshBasicMaterial({ vertexColors: true, color: 0xdad6c6 });
    m.detail = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.2, side: T.DoubleSide }); m.detail.userData.shared = false;
    m.glass = shared.glass.clone();
    m.glass.userData.shared = false;
    m.glassD = shared.glass.clone(); // tinted side glazing (Luxtram: near-black, continuous band)
    m.glassD.userData.shared = false; m.glassD.color.set(0x0c1319); m.glassD.opacity = GLASS_D_DAY; m.glassD.roughness = 0.04; m.glassD.metalness = 0.65;
    m.dest = new T.MeshBasicMaterial({ map: destTexture('T1 Luxexpo'), toneMapped: false });
    m.pax = new T.MeshBasicMaterial({ map: paxTexture(), toneMapped: false });
    m.inside = shared.inside.clone(); m.inside.userData.shared = false; m.inside.emissive = new T.Color(INSIDE_EMIT);
    m.seat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new T.Color(SEAT_EMIT) });
    m.sh = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, emissive: new T.Color(SHELL_EMIT) });   // the tram's saloon shell (passenger view)
    m.glowHead = new T.SpriteMaterial({ map: glowTexture('#fff2cf'), blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 });
    m.glowTail = new T.SpriteMaterial({ map: glowTexture('#ff3a24'), blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 });
    m.insideFwd = m.inside.clone(); m.insideFwd.userData.shared = false;
    m.beamHead = makeBeamMaterial([0, -0.03, -1], 100, 0.1); m.beamTail = makeBeamMaterial([0, -0.05, 1], 16, 0.3);
    m.ghost = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // invisible but still casts shadows
    m.own = [m.detail, m.sh, m.pax, m.insideFwd, m.ghost, m.headF, m.tailR, m.lamp, m.glass, m.glassD, m.dest, m.inside, m.seat, m.glowHead, m.glowTail, m.beamHead, m.beamTail];
    return m;
  }

  /* ---------------------------------------------------------------- geometry helpers */
  function prep(g, color) {
    const n = g.index ? g.toNonIndexed() : g.clone();
    const cnt = n.attributes.position.count;
    if (!n.attributes.normal) n.computeVertexNormals();
    if (!n.attributes.uv) n.setAttribute('uv', new T.BufferAttribute(new Float32Array(cnt * 2), 2));
    if (color !== undefined && color !== null) {
      const c = toRGB(color), arr = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; }
      n.setAttribute('color', new T.BufferAttribute(arr, 3));
    } else if (!n.attributes.color) {
      n.setAttribute('color', new T.BufferAttribute(new Float32Array(cnt * 3).fill(1), 3));
    }
    return n;
  }
  function mergeInto(entries) {
    let n = 0;
    for (const e of entries) n += e.g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    const geo = new T.BufferGeometry();
    let o = 0, matIndex = 0;
    const groupsByKey = new Map();
    for (const e of entries) {
      const c = e.g.attributes.position.count;
      pos.set(e.g.attributes.position.array, o * 3); nor.set(e.g.attributes.normal.array, o * 3);
      uv.set(e.g.attributes.uv.array, o * 2); col.set(e.g.attributes.color.array, o * 3);
      o += c;
    }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    return geo;
  }
  /* Builder: collects geometry per material key (applying the current transform) and bakes one multi-material mesh. */
  function makeBuilder() {
    const buckets = new Map();
    const raw = [];
    const b = { xf: new T.Matrix4(), raw, alias: null };
    b.push = (key, g, color) => {
      if (b.alias && b.alias[key]) key = b.alias[key];
      const p = prep(g, color);
      p.applyMatrix4(b.xf);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p); raw.push({ g: p });
    };
    b.box = (key, w, h, d, x, y, z, color) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); b.push(key, g, color); };
    b.cyl = (key, r1, r2, h, x, y, z, color, axis, seg) => {
      const g = new T.CylinderGeometry(r1, r2, h, seg || 12);
      if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
      g.translate(x, y, z); b.push(key, g, color);
    };
    b.geo = (key, g, color) => b.push(key, g, color);
    /* copy everything collected so far into another builder, moved by `matrix` (keys and vertex colours kept) */
    b.copyTo = (other, matrix) => { buckets.forEach((list, key) => { for (const g of list) { const c = g.clone(); c.applyMatrix4(matrix); other.geo(key, c, null); } }); };
    b.bake = (mats, opts) => {
      const keys = [...buckets.keys()];
      if (!keys.length) return null;
      const entries = [], groups = [], materials = [];
      let start = 0;
      for (const k of keys) {
        let cnt = 0;
        for (const g of buckets.get(k)) { entries.push({ g }); cnt += g.attributes.position.count; }
        groups.push({ start, count: cnt, mi: materials.length }); materials.push(mats[k] || mats.paint); start += cnt;
      }
      const geo = mergeInto(entries);
      for (const g of groups) geo.addGroup(g.start, g.count, g.mi);
      const mesh = new T.Mesh(geo, materials.length === 1 ? materials[0] : materials);
      mesh.castShadow = !(opts && opts.noShadow); mesh.receiveShadow = !!(opts && opts.receive);
      return mesh;
    };
    return b;
  }
  const rboxCache = new Map();
  function rbox(w, h, d, r) {
    const key = [w, h, d, r].map((v) => v.toFixed(3)).join('|');
    if (rboxCache.has(key)) return rboxCache.get(key).clone();
    const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
    const s = new T.Shape();
    s.moveTo(-w / 2 + rr, -h / 2); s.lineTo(w / 2 - rr, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rr);
    s.lineTo(w / 2, h / 2 - rr); s.quadraticCurveTo(w / 2, h / 2, w / 2 - rr, h / 2); s.lineTo(-w / 2 + rr, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rr); s.lineTo(-w / 2, -h / 2 + rr); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rr, -h / 2);
    const bev = Math.min(0.02, d / 4);
    const g = new T.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: 1, curveSegments: 3 });
    g.translate(0, 0, -(d - 2 * bev) / 2);
    g.userData.shared = true;
    rboxCache.set(key, g);
    return g.clone();
  }
  function roundedPoly(hw, y0, y1, r, topInset) {
    const pts = [], seg = 5;
    const corner = (cx, cy, a0) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; pts.push(new T.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r)); } };
    const ti = topInset || 0;
    corner(hw - r, y0 + r, -Math.PI / 2);
    corner(hw - ti - r, y1 - r, 0);
    corner(-hw + ti + r, y1 - r, Math.PI / 2);
    corner(-hw + r, y0 + r, Math.PI);
    return pts;
  }

  /* generic loft: rings = array of arrays of {x,y,z,c:[r,g,b]} (same length M), skip(k,i) hides a quad */
  function loft(rings, skip) {
    const K = rings.length, M = rings[0].length;
    const pos = new Float32Array(K * M * 3), col = new Float32Array(K * M * 3);
    for (let k = 0; k < K; k++) for (let i = 0; i < M; i++) {
      const p = rings[k][i], o = (k * M + i) * 3;
      pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z; col[o] = p.c[0]; col[o + 1] = p.c[1]; col[o + 2] = p.c[2];
    }
    const idx = [], starts = [];
    for (let k = 0; k < K - 1; k++) for (let i = 0; i < M; i++) {
      if (i === 0) starts[k] = idx.length;
      if (skip && skip(k, i)) continue;
      const a = k * M + i, b = k * M + (i + 1) % M, c = (k + 1) * M + i, d = (k + 1) * M + (i + 1) % M;
      idx.push(a, b, c, b, d, c);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    starts[K - 1] = idx.length;
    g.setIndex(idx); g.computeVertexNormals(); g.userData.starts = starts;
    return g;
  }
  /* planar shape in the XY plane placed on a (possibly raked) front plane at z0 + rake*(y - yRef) + off, facing -Z */
  function planeShape(shape, z0, rake, yRef, off, color, flip) {
    const g = new T.ShapeGeometry(shape, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, z0 + rake * (y - yRef) + off); }
    const idx = g.index.array, out = [];
    for (let i = 0; i < idx.length; i += 3) { if (flip) out.push(idx[i], idx[i + 2], idx[i + 1]); else out.push(idx[i], idx[i + 1], idx[i + 2]); }
    g.setIndex(out);
    g.computeVertexNormals();
    const n = new Float32Array(p.count * 3);
    const nz = flip ? -1 : 1, ny = flip ? rake : -rake, len = Math.hypot(nz, ny);
    for (let i = 0; i < p.count; i++) { n[i * 3 + 1] = ny / len; n[i * 3 + 2] = nz / len; }
    g.setAttribute('normal', new T.BufferAttribute(n, 3));
    return prep(g, color);
  }

  /* ---------------------------------------------------------------- cached parts */
  const cache = new Map();
  const memo = (key, fn) => { if (!cache.has(key)) { const v = fn(); if (v && v.isBufferGeometry) v.userData.shared = true; cache.set(key, v); } return cache.get(key); };

  function wheelGeo(R) {
    const pts = [[0.06, -0.07], [0.1, -0.07], [0.12, -0.035], [R - 0.1, -0.035], [R - 0.07, -0.07], [R, -0.07], [R, 0.05], [R + 0.03, 0.075], [R - 0.02, 0.095], [R - 0.1, 0.06], [0.13, 0.06], [0.06, 0.06], [0.06, -0.07]]
      .map((p) => new T.Vector2(p[0], p[1]));
    // one lathe per profile segment: hard edges between segments, smooth shading around the axle
    const parts = [];
    for (let i = 0; i < pts.length - 1; i++) parts.push({ g: prep(new T.LatheGeometry([pts[i], pts[i + 1]], 48)) });
    return mergeInto(parts);
  }
  function wheelsetGeo(R, motor) {
    return memo('ws:' + R + ':' + motor, () => {
      const b = makeBuilder();
      for (const s of [-1, 1]) {
        const w = wheelGeo(R); w.rotateZ(s > 0 ? Math.PI / 2 : -Math.PI / 2); w.translate(s * GAUGE_HALF, 0, 0);
        b.push('m', w, '#6b6e72');
        b.cyl('m', 0.1, 0.1, 0.1, s * 0.9, 0, 0, '#3a3d40', 'x', 10); // axlebox
        b.cyl('m', 0.055, 0.055, 0.04, s * 0.96, 0, 0, '#a9acb0', 'x', 8);
        for (const dx of [0.3, 0.42]) b.cyl('m', R * 0.66, R * 0.66, 0.022, s * dx, 0, 0, dx > 0.35 ? '#555a5e' : '#85898d', 'x', 24); // brake discs
      }
      b.cyl('m', 0.06, 0.06, 2.0, 0, 0, 0, '#454a4e', 'x', 8);
      b.box('m', 0.4, 0.34, 0.4, 0, 0, 0.18, '#50555a');
      if (motor) b.cyl('m', 0.2, 0.2, 0.5, 0.28, 0, -0.32, '#3e4246', 'x', 12);
      return mergeInto(b.raw);
    });
  }
  function springGeo() {
    return memo('spring', () => {
      class Helix extends T.Curve { getPoint(t, tg) { const a = t * Math.PI * 2 * 3.5; return (tg || new T.Vector3()).set(Math.cos(a) * 0.055, t * 0.3, Math.sin(a) * 0.055); } }
      return new T.TubeGeometry(new Helix(), 36, 0.011, 5, false);
    });
  }
  function bogieFrameGeo(S, R, wb, motor) {
    return memo('bf:' + [R, wb, motor, S.tram].join(':'), () => {
      const b = makeBuilder();
      const by = R + 0.46, sx = 1.02;
      for (const s of [-1, 1]) {
        b.box('m', 0.16, 0.22, wb + 0.9, s * sx, by, 0, '#34383c');
        b.box('m', 0.14, 0.12, wb + 0.4, s * sx, by + 0.14, 0, '#2a2d30');
        for (const z of [-wb / 2, wb / 2]) {
          const sp = springGeo().clone(); sp.translate(s * 0.9, R + 0.1, z); b.push('m', sp, '#9aa0a5'); // coil spring above axlebox
          b.cyl('m', 0.045, 0.045, 0.28, s * 0.98, R + 0.2, z + 0.12, '#222', null, 6); // damper
        }
        b.cyl('r', 0.17, 0.17, 0.22, s * 1.0, by + 0.24, 0, '#1c1c1d', null, 14); // air spring
        b.box('m', 0.08, 0.1, 0.5, s * 0.5, R + 0.06, wb / 2 - 0.12, '#85898e'); // brake caliper
        b.box('m', 0.08, 0.1, 0.5, s * 0.5, R + 0.06, -wb / 2 + 0.12, '#85898e');
      }
      b.box('m', 2.0, 0.24, 0.3, 0, by, 0, '#3a3e42');
      b.box('m', 1.1, 0.12, 0.16, 0, by - 0.18, wb * 0.32, '#4a4f54');
      b.cyl('m', 0.05, 0.05, 0.5, 0, by + 0.05, 0.4, '#8a8e92', 'z', 6); // traction rod
      return mergeInto(b.raw);
    });
  }
  /* bogie frame + the two wheelsets in one geometry (rail cars) */
  function bogieSolidGeo(S, R, wb, motor) {
    return memo('bs:' + [R, wb, motor].join(':'), () => {
      const parts = [{ g: bogieFrameGeo(S, R, wb, motor).clone() }];
      [-wb / 2, wb / 2].forEach((z) => { const w = wheelsetGeo(R, motor && z < 0).clone(); w.translate(0, R, z); parts.push({ g: w }); });
      return mergeInto(parts);
    });
  }
  function seatGeo() { // one seat unit (0.46 m wide), faces -Z; vertex colour = fabric shade (tinted per instance)
    return memo('seat', () => {
      const b = makeBuilder();
      b.box('t', 0.4, 0.3, 0.36, 0, 0.17, -0.02, '#34383d');          // pedestal
      b.box('t', 0.46, 0.1, 0.46, 0, 0.42, 0, '#ebebeb');             // cushion
      b.box('t', 0.46, 0.6, 0.1, 0, 0.78, 0.2, '#d6d6d6');            // backrest
      b.box('t', 0.34, 0.2, 0.08, 0, 1.2, 0.2, '#ffffff');            // headrest
      b.box('t', 0.4, 0.5, 0.03, 0, 0.78, 0.26, '#41464c');           // plastic shell
      b.box('t', 0.04, 0.2, 0.34, 0.25, 0.58, 0.03, '#3a3e44');       // armrest
      return mergeInto(b.raw);
    });
  }
  /* Luxtram seat (photos: Wikimedia Commons, Luxembourg Luxtram CAF Urbos 3 interior + the Luxtram open-day set): a moulded shell, turquoise upper back over a dark brown lower back in
     silver side frames, a perforated dark seat pan, all carried by a grey pedestal box fixed to the floor (the real ones sit on boxes along the wall / wheel arch, no legs).
     One unit 0.46 m wide, faces -Z, y = 0 is the floor. Instance colour stays white (the colours are in the vertices). */
  function seatGeoTram() {
    return memo('seatTram', () => {
      const b = makeBuilder();
      b.box('t', 0.40, 0.012, 0.30, 0, 0.006, 0.07, '#33373d');              // floor plate
      b.box('t', 0.34, 0.36, 0.26, 0, 0.19, 0.08, '#7b838a');                // pedestal box (grey painted steel)
      b.box('t', 0.36, 0.02, 0.28, 0, 0.375, 0.08, '#5c636a');               // pedestal cap
      b.box('t', 0.44, 0.04, 0.42, 0, 0.415, -0.02, '#26292d');              // seat pan: dark perforated shell
      b.box('t', 0.40, 0.006, 0.34, 0, 0.437, -0.02, '#3b3f45');             // pan inlay (perforation reads as a lighter pattern)
      b.box('t', 0.44, 0.03, 0.03, 0, 0.405, -0.225, '#9aa2a8');             // front lip, silver
      b.box('t', 0.44, 0.30, 0.07, 0, 0.62, 0.205, '#473830');               // lower back (dark brown)
      b.box('t', 0.44, 0.36, 0.07, 0, 0.95, 0.205, '#2eb6c8');               // upper back (turquoise)
      b.box('t', 0.34, 0.34, 0.012, 0, 0.83, 0.164, '#25282c');              // perforated panel on the sitting side of the back
      for (const sx of [-1, 1]) {
        b.box('t', 0.024, 0.74, 0.08, sx * 0.226, 0.77, 0.205, '#aeb5ba');   // silver side frames
        b.box('t', 0.024, 0.05, 0.40, sx * 0.226, 0.45, 0.0, '#aeb5ba');     // frame arm under the pan
      }
      return mergeInto(b.raw);
    });
  }
  function bellowsGeo(w, h, y0, len, sx) {
    return memo('bel:' + [w, h, y0, len].map((v) => v.toFixed(2)).join(':'), () => {
      const rings = [], ridges = 6;
      const base = roundedPoly(w / 2, 0, h, Math.min(0.5, w * 0.2), 0.0).concat([]);
      const c = [0.09, 0.09, 0.1];
      for (let k = 0; k <= ridges * 2; k++) {
        const sc = k % 2 ? 0.93 : 1.0, z = (k / (ridges * 2)) * len;
        rings.push(base.map((p) => ({ x: p.x * sc, y: y0 + h / 2 + (p.y - h / 2) * sc, z, c })));
      }
      return loft(rings, null);
    });
  }

  /* ---------------------------------------------------------------- body */
  function recipeColors(S, livery) {
    const map = { body: livery.body, accent: livery.accent, stripe: livery.stripe };
    const r = S.recipe, g = (k) => map[k] || k;
    const doors = livery.doors && livery.doors.length ? livery.doors : null;
    return { doors, lower: g(r.lower), mid: g(r.mid), upper: g(r.upper), nose: g(r.nose), noseHi: r.noseHi ? g(r.noseHi) : null, noseRoof: r.noseRoof ? g(r.noseRoof) : null, doorLower: g(r.doorLower), doorUpper: g(r.doorUpper), stripe: g(r.stripeCol), roof: g(r.roof), skirt: S.tram ? '#0d1013' : '#2a2e32', body: livery.body, accent: livery.accent };
  }
  function buildBands(S, C, win) {
    const bands = [];
    const y0 = S.yb + 0.12, t = S.sill - y0;
    const add = (a, b, c, w) => bands.push({ y0: a, y1: b, c: toRGB(c), win: !!w });
    add(y0, y0 + t * 0.26, C.skirt);
    add(y0 + t * 0.26, y0 + t * 0.62, C.lower);
    add(y0 + t * 0.62, y0 + t * 0.7, C.stripe);
    add(y0 + t * 0.7, S.sill, C.mid);
    if (S.double) {
      add(S.sill, S.head, win ? S.pillar : (S.blank || C.mid), win);
      add(S.head, S.sill2, C.upper);
      add(S.sill2, S.head2, win ? S.pillar : (S.blank2 || S.blank || C.mid), win);
      add(S.head2, S.head2 + 0.24, C.mid);
    } else {
      add(S.sill, S.head, win ? S.pillar : (S.blank || C.mid), win);
      add(S.head, S.head + 0.26, C.upper);
    }
    return bands;
  }
  /* monotone cubic (Fritsch-Carlson) blend of keyframe rows [d, v1, v2, ...] at d: the smooth per-row shape of a modelled nose (no overshoot between keys) */
  function profAt(keys, d) {
    const n = keys.length;
    if (d <= keys[0][0]) return keys[0].slice(1);
    if (d >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0; while (d > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (d - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return keys[i].slice(1).map((_, c) => {
      const v = (j) => keys[j][c + 1], xd = (j) => keys[j][0];
      const tangent = (j) => {
        if (j <= 0) return (v(1) - v(0)) / (xd(1) - xd(0));
        if (j >= n - 1) return (v(j) - v(j - 1)) / (xd(j) - xd(j - 1));
        const dl = (v(j) - v(j - 1)) / (xd(j) - xd(j - 1)), dr = (v(j + 1) - v(j)) / (xd(j + 1) - xd(j));
        return dl * dr <= 0 ? 0 : 2 * dl * dr / (dl + dr);
      };
      return (2 * t3 - 3 * t2 + 1) * v(i) + (t3 - 2 * t2 + t) * h * tangent(i) + (-2 * t3 + 3 * t2) * v(i + 1) + (t3 - t2) * h * tangent(i + 1);
    });
  }
  function noseShapeAt(nose, u) {
    if (nose.prof) {   // modelled nose: u = 1 at the tip, 0 where the nose joins the body
      const [sx, top, lift, rake, ro, lowIn, rise] = profAt(nose.prof, (1 - u) * nose.len);
      return { sx, lift, drop: nose.ytop - top, rake, ro, lowIn, rise };
    }
    return {
      sx: nose.capSx + (1 - nose.capSx) * Math.pow(Math.max(0, 1 - Math.pow(u, nose.a)), 1 / nose.b),
      lift: nose.lift * Math.pow(u, nose.pl), drop: nose.drop * Math.pow(u, nose.pd), rake: nose.rake * Math.pow(u, nose.pr),
      /* smooth noses: ro = radius of the roof arc as a fraction of the half width (0.62 on a normal car, up to 1 = a half round cross-section at the tip), lowIn = how much the
         lower side is drawn in at the skirt (a chamfered / duck-bill hull instead of a box), both growing towards the tip */
      ro: nose.roundTip === undefined ? 0.62 : 0.62 + (nose.roundTip - 0.62) * Math.pow(u, nose.rp || 1.2),
      lowIn: (nose.lowIn || 0) * Math.pow(u, nose.lp || 1.5),
    };
  }
  /* Build body ring (right half bottom->top, mirrored) for a row shape. Returns { pts, nR } */
  function ringFor(S, bands, roofC, row, noseC, noseHiC) {
    const hw = (S.W / 2) * row.sx, yb = S.yb + row.lift;
    const lowIn = row.lowIn || 0, lowF = (y) => 1 - lowIn * Math.pow(clamp(1 - (y - S.yb) / (S.head - S.yb), 0, 1), 2);   // hull drawn in towards the skirt
    const mapY = (y) => {
      if (y < S.sill) return yb + (y - S.yb) * (S.sill - yb) / (S.sill - S.yb);
      const ytop2 = S.ytop - row.drop, baseTop = bands[bands.length - 1].y1;
      const k = row.rise === undefined ? (ytop2 - S.sill) / (S.ytop - S.sill) : (ytop2 - row.rise - S.sill) / (baseTop - S.sill);   // rise: height of the roof arc above the top of the wall (a modelled nose: rounder shoulders)
      return S.sill + (y - S.sill) * k;
    };
    const R = [];
    R.push({ x: 0, y: yb, c: bands[0].c });
    R.push({ x: hw * 0.84 * lowF(S.yb), y: yb, c: bands[0].c });
    bands.forEach((b, bi) => { const c = noseC && (bi > 0 || S.noseSkirt) && !(S.noseKeepStripe && bi === 2) ? (noseHiC && b.y0 >= (S.noseHiY !== undefined ? S.noseHiY : S.sill) - 1e-6 ? noseHiC : noseC) : b.c; R.push({ x: hw * lowF(b.y0), y: mapY(b.y0), c }); R.push({ x: hw * lowF(b.y1), y: mapY(b.y1), c }); });
    const lastY = R[R.length - 1].y, top = S.ytop - row.drop, hwTop = R[R.length - 1].x, rx = hwTop * (row.ro === undefined ? 0.62 : row.ro), steps = S.arcSteps || 6;
    for (let k = 1; k <= steps; k++) {
      const a = (k / steps) * Math.PI / 2;
      R.push({ x: hwTop - rx + rx * Math.cos(a), y: lastY + Math.max(0.05, top - lastY) * Math.sin(a), c: roofC });
    }
    R[R.length - 1].x = 0;
    return R;
  }
  function fullRing(R, z, rake, ybRef) {
    const n = R.length - 1, ring = [];
    const mk = (p, s) => ({ x: s * p.x, y: p.y, z: z + rake * (p.y - ybRef), c: p.c });
    for (let j = 0; j <= n; j++) ring.push(mk(R[j], 1));
    for (let j = n - 1; j >= 1; j--) ring.push(mk(R[j], -1));
    return ring;
  }

  function carSpec(S, kindName) {
    const k = S.kinds[kindName];
    if (S.loco && kindName === 'loco') return { ...S, ...S.loco, loco: true, kind: k };
    if (k.pcar && S.pc) return { ...S, ...S.pc, kind: k };
    return { ...S, kind: k };
  }

  /* ---------------------------------------------------------------- the skin of the tram */
  let streetTex = null;
  /* what the glossy black sides mirror: a painted sky over a dark row of houses and a street (one small picture for all trams) */
  function streetTexture() {
    if (streetTex) return streetTex;
    const w = 256, h = 128, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const x = cv.getContext('2d'), sky = x.createLinearGradient(0, 0, 0, h / 2), street = x.createLinearGradient(0, h / 2, 0, h);
    sky.addColorStop(0, '#6d93bd'); sky.addColorStop(0.6, '#b9cbdb'); sky.addColorStop(1, '#e4e8e8');
    street.addColorStop(0, '#6d6f6c'); street.addColorStop(0.4, '#4c4e4d'); street.addColorStop(1, '#2e3031');
    x.fillStyle = sky; x.fillRect(0, 0, w, h / 2); x.fillStyle = street; x.fillRect(0, h / 2, w, h / 2);
    for (let i = 0; i < 26; i++) { const roof = 4 + ((i * 37) % 11); x.fillStyle = ['#4b4f55', '#5d564f', '#3c4a40', '#67635c'][i % 4]; x.fillRect(i * 10, h / 2 - roof, 11, roof); }
    streetTex = new T.CanvasTexture(cv); streetTex.colorSpace = T.SRGBColorSpace; streetTex.mapping = T.EquirectangularReflectionMapping;
    return streetTex;
  }
  const FILM_DAY = 0.8, FILM_NIGHT = 0.5;                 // brightness of the film of the doors (at night the saloon behind it lights it)
  const SALOON_GLOW = new T.Color(0xc9bda2), SEAT_GLOW = new T.Color(0x6b665a);   // lining and seats of the lit saloon, seen from outside in the dark
  const GLOSS_ENV = 1.5;                                  // how strongly the sides mirror the street by day
  function tramSkinMats() {
    const gloss = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0, side: T.DoubleSide, envMap: streetTexture(), envMapIntensity: GLOSS_ENV });
    const film = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false });   // the coloured film of the doors, one-sided: from the saloon they are clear glass
    film.color.setScalar(FILM_DAY); film.userData.bake = 'film';
    const nose = new T.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.95, metalness: 0, side: T.BackSide });                                    // the inside of the shell, seen through the windows of the cab
    gloss.userData.bake = 'gloss';
    return { gloss, film, nose };
  }
  const LT = window.LuxTram;
  const TAIL_OFF = [0.42, 0.05, 0.05];                     // the strips of the rear face while they are not lit: dark red
  const SILVER_REF = [186, 190, 194].map((v) => v / 255);  // the livery body colour the silver of the shell is painted for
  /* a mesh of the shared model as a geometry of this car: x forward -> -z, turned round for the rear end; `tint` recolours the silver with the livery */
  function skinGeo(mesh, place, tint) {
    const n = mesh.pos.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new T.Color(), f = place.turn ? -1 : 1;
    for (let i = 0; i < n * 3; i += 3) {
      pos[i] = mesh.pos[i + 2] * f; pos[i + 1] = mesh.pos[i + 1]; pos[i + 2] = -(mesh.pos[i] - place.shift) * f;
      nor[i] = mesh.nor[i + 2] * f; nor[i + 1] = mesh.nor[i + 1]; nor[i + 2] = -mesh.nor[i] * f;
      const rgb = [0, 1, 2].map((k) => Math.min(1, mesh.col[i + k] * (tint ? tint[k] : 1)));
      c.setRGB(rgb[0], rgb[1], rgb[2], T.SRGBColorSpace); col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(mesh.idx.slice());
    return g;
  }
  /* half of a bellows, from the end of a car to the joint: the folds, and a plain sleeve inside them that reaches past the joint, so a tight curve opens no gap */
  function halfBellows(gap) {
    return memo('tramBellows:' + gap, () => {
      const pos = [], col = [], idx = [], rings = LT.bellowsRings(4).slice(0, 5).map((r) => ({ pts: r.pts, z: r.t * gap, c: r.deep ? 0.012 : 0.035 }));
      const sleeve = LT.bellowsRings(1)[0].pts.map(([y, z]) => [Math.min(3.3, Math.max(0.5, y)), z * 0.955]);
      const add = (list) => {
        const n = list[0].pts.length, base = pos.length / 3;
        for (const r of list) for (const [y, x] of r.pts) { pos.push(x, y, r.z); col.push(r.c, r.c, r.c * 1.1); }
        for (let k = 0; k + 1 < list.length; k++) for (let i = 0; i < n; i++) { const a = base + k * n + i, b = base + k * n + ((i + 1) % n); idx.push(a, b, b + n, a, b + n, a + n); }
      };
      add(rings); add([{ pts: sleeve, z: -0.05, c: 0.012 }, { pts: sleeve, z: gap / 2 + 0.22, c: 0.012 }]);
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    });
  }

  /* build a car; returns { group, api, doorsAnim, wheelsets, pantos, wipers, ... } */
  function buildCar(model, S0, def, idx, total, livery, mats, quality, isFront, isRear, numberText) {
    const hi = quality === 'high', mid = quality !== 'low';
    const S = carSpec(S0, def.kind);
    const K = S.kind, L = K.body, hw = S.W / 2;
    const C = recipeColors(S, livery);
    const hasWin = !(K.loco || K.pcar);
    const bands = buildBands(S, C, hasWin);
    const roofC = toRGB(C.roof);
    const group = new T.Group();
    group.name = 'car' + idx;
    const nose = S.nose;
    const noseF = !!K.front, noseR = !!K.rear;
    const zF = -L / 2, zR = L / 2;
    const bogieZs = K.bogies || [-K.bogie, K.bogie];
    const place = S.tram ? { shift: K.module === 'C' ? LT.HALF.C - L / 2 : 0, turn: noseR } : null;      // where the module of the shell sits in this car
    const skinZ = (x) => -(x - place.shift) * (place.turn ? -1 : 1);
    const ow = S.tram ? LT.zAt(1.5) : hw;                                                                   // half the width outside
    const winBandIdx = bands.findIndex((b) => b.win);
    const winSegR = winBandIdx >= 0 ? 2 + 2 * winBandIdx : -1;
    const winBand2 = S.double ? bands.findIndex((b, i) => b.win && i > winBandIdx) : -1;
    const winSegR2 = winBand2 >= 0 ? 2 + 2 * winBand2 : -1;
    const nR = 2 + 2 * bands.length + (S.arcSteps || 6) - 1;
    let cabBands = null;
    if (S.cabWin && winBandIdx > 0) {
      cabBands = bands.map((b) => ({ ...b })); const wi = winBandIdx, cw = S.cabWin;
      cabBands[wi - 1].y1 = cw.y0; cabBands[wi].y0 = cw.y0; cabBands[wi].y1 = cw.y1; cabBands[wi + 1].y0 = cw.y1;
    }
    // ---- row z list
    const zsSet = new Set();
    const noseZs = (sign) => { for (let i = 0; i <= nose.N; i++) zsSet.add(+(sign * (L / 2 - nose.len * (1 - i / nose.N))).toFixed(4)); };
    // sign: -1 front (z from -L/2 upward), +1 rear
    const frontZs = [], rearZs = [];
    const zPow = nose.zPow || 1;   // > 1: the rows crowd towards the tip, so a rounded plan (the TGV chin) is not a faceted fan
    if (noseF) for (let i = 0; i <= nose.N; i++) frontZs.push(zF + nose.len * Math.pow(i / nose.N, zPow)); else frontZs.push(zF, zF + 0.6);
    if (noseR) for (let i = 0; i <= nose.N; i++) rearZs.push(zR - nose.len * Math.pow(i / nose.N, zPow)); else rearZs.push(zR, zR - 0.6);
    const wzA = hasWin ? (noseF ? zF + (S.winFromTip || nose.len + 0.7) : zF + (S.endWall || 0.9)) : 0;   // winFromTip: the end car of the Coradia has a long blank wall (cab door, black wedge) before its first passenger door and window
    const wzB = hasWin ? (noseR ? zR - (S.winFromTip || nose.len + 0.7) : zR - (S.endWall || 0.9)) : 0;
    // door positions (car-local z): needed before the hull rows, the saloon lining is cut open exactly at the doorways
    const carDoors = [];
    const doorN = K.doors || 0;
    if (doorN > 0) {
      const za = noseF && S.doorFromTip ? zF + S.doorFromTip : (noseF ? zF + Math.max(nose.len, 2.7) + S.doorMargin * 0.55 : zF + S.doorMargin) + S.doorW / 2;
      const zb = noseR && S.doorFromTip ? zR - S.doorFromTip : (noseR ? zR - Math.max(nose.len, 2.7) - S.doorMargin * 0.55 : zR - S.doorMargin) - S.doorW / 2;
      for (let d = 0; d < doorN; d++) carDoors.push(doorN === 1 ? (za + zb) / 2 : za + (zb - za) * d / (doorN - 1));
    }
    if (S.tram) carDoors.push(...LT.OPENINGS[K.module].doors.map(([a, b]) => skinZ((a + b) / 2)).sort((a, b) => a - b));
    const DOOR_EDGE = S.doorW / 2 + 0.01;
    const inDoorZone = (m) => carDoors.some((dz) => Math.abs(m - dz) < DOOR_EDGE);
    const bogieCut = bogieZs.map((z) => [z - 1.75, z + 1.75]);
    const zs = new Set([...frontZs, ...rearZs, zF + (noseF ? nose.len : 0.6) + 0.0, zR - (noseR ? nose.len : 0.6)]);
    if (hasWin) { zs.add(wzA); zs.add(wzB); }
    const inNoseZone = (z) => (noseF && z < zF + nose.len + 1e-6) || (noseR && z > zR - nose.len - 1e-6);
    for (const [a, b] of bogieCut) { if (!inNoseZone(a)) zs.add(a); if (!inNoseZone(b)) zs.add(b); }
    let zList = [...zs].filter((z) => z >= zF - 1e-6 && z <= zR + 1e-6).sort((a, b) => a - b).filter((z, i, arr) => i === 0 || z - arr[i - 1] > 0.01);
    const shapeAt = (z) => {
      if (noseF && z < zF + nose.len - 1e-6) return { ...noseShapeAt(nose, 1 - (z - zF) / nose.len), nz: true };
      if (noseR && z > zR - nose.len + 1e-6) { const s = { ...noseShapeAt(nose, 1 - (zR - z) / nose.len), nz: true }; s.rake = -s.rake; return s; }
      return { sx: 1, lift: 0, drop: 0, rake: 0 };
    };
    // a nose-coloured duplicate of each junction row gives a crisp paint break between nose and body
    const JD = 0.002;
    if (noseF) { const i = zList.findIndex((z) => Math.abs(z - (zF + nose.len)) < 0.011); if (i >= 0) zList.splice(i + 1, 0, zList[i] + JD); }
    if (noseR) { const i = zList.findIndex((z) => Math.abs(z - (zR - nose.len)) < 0.011); if (i >= 0) zList.splice(i, 0, zList[i] - JD); }
    /* the blank wall between the nose and the first window (S.winFromTip): no window bands, the upper deck band is white under a red roof stripe, the lower one red. Same band count as the
       normal rows (the loft needs it), with a duplicate row at the window start so the change of band edges is 2 mm wide. */
    let bandsBlank = null;
    if (S.winFromTip && S.double && hasWin) {
      bandsBlank = bands.map((b) => ({ ...b, win: false }));
      const iW1 = bands.findIndex((b) => b.win), iW2 = bands.findIndex((b, i) => b.win && i > iW1);
      bandsBlank[iW1].c = toRGB(C.lower);
      bandsBlank[iW2].c = toRGB(C.upper); bandsBlank[iW2].y1 = S.head2 - 0.35;
      bandsBlank[iW2 + 1].y0 = S.head2 - 0.35; bandsBlank[iW2 + 1].c = toRGB(C.mid);
      if (noseF) { const i = zList.findIndex((z) => Math.abs(z - wzA) < 0.011); if (i >= 0) zList.splice(i + 1, 0, zList[i] + JD); }
      if (noseR) { const i = zList.findIndex((z) => Math.abs(z - wzB) < 0.011); if (i >= 0) zList.splice(i, 0, zList[i] - JD); }
    }
    const isBlankZ = (z) => !!bandsBlank && ((noseF && z > zF + nose.len + 1e-6 && z <= wzA + 1e-6) || (noseR && z < zR - nose.len - 1e-6 && z >= wzB - 1e-6));
    const noseCArr = toRGB(C.nose), noseHiArr = C.noseHi ? toRGB(C.noseHi) : null, noseRoofArr = C.noseRoof ? toRGB(C.noseRoof) : null;
    const buildRows = (zl) => {
      const rR = [], rr = [];
      zl.forEach((z) => {
        const sh = shapeAt(z);
        const nc = (noseF && z <= zF + nose.len + 1e-6) || (noseR && z >= zR - nose.len - 1e-6) ? noseCArr : null;
        const Rr = ringFor(S, sh.nz && cabBands ? cabBands : isBlankZ(z) ? bandsBlank : bands, nc && noseRoofArr ? noseRoofArr : roofC, sh, nc, nc ? noseHiArr : null);
        rR.push(Rr); rr.push(fullRing(Rr, z, sh.rake, S.yb));
      });
      return { rR, rr };
    };
    let { rR: rowsR, rr: rows } = buildRows(zList);
    const strips = zList.length - 1;
    const stripMid = (k) => (zList[k] + zList[k + 1]) / 2;
    const inNose = (k, front) => front ? stripMid(k) < zF + nose.len : stripMid(k) > zR - nose.len;
    const noseStripFromTip = (k, front) => Math.floor(nose.N * Math.pow(Math.max(0, (front ? stripMid(k) - zF : zR - stripMid(k)) / nose.len), 1 / zPow));
    const winOpen = (k) => {
      if (!hasWin && !(nose && nose.sideWin)) return false;
      const m = stripMid(k);
      if (hasWin && m > wzA && m < wzB) return true;
      if (nose.sideWin && S.recipe) {
        if (noseF && inNose(k, true)) { const q = noseStripFromTip(k, true); if (q >= nose.sideWin[0] && q <= nose.sideWin[1]) return true; }
        if (noseR && inNose(k, false)) { const q = noseStripFromTip(k, false); if (q >= nose.sideWin[0] && q <= nose.sideWin[1]) return true; }
      }
      return false;
    };
    const cutOpen = (k) => { const m = stripMid(k); return bogieCut.some(([a, b]) => m > a && m < b); };
    // segment index mapping: ring has 2*nR points: indices 0..nR (right) then nR+1..2nR-1 (left, mirror of nR-1..1)
    const segSkip = (k, i) => {
      const j = i < nR ? i : 2 * nR - i - 1;
      if (cutOpen(k) && !(noseF && inNose(k, true)) && !(noseR && inNose(k, false)) && (j === 1 || j === 2)) return true;
      const inN = (noseF && inNose(k, true)) || (noseR && inNose(k, false));
      if (winOpen(k) && (j === winSegR || (!inN && winSegR2 >= 0 && j === winSegR2))) return true;
      const rsFront = nose.roofScr && noseF && inNose(k, true), rsRear = nose.roofScr && noseR && inNose(k, false);
      if (rsFront || rsRear) {
        const q = noseStripFromTip(k, rsFront);
        if (q >= nose.roofScr.k0 && q <= nose.roofScr.k1 && j >= 1 + 2 * bands.length && j < nR) {
          const x0 = Math.abs(rowsR[k][j].x), x1 = Math.abs(rowsR[k][Math.min(j + 1, nR)].x);
          if (Math.max(x0, x1) <= hw * rowSx(k) * nose.roofScr.xlim) return true;
        }
      }
      return false;
    };
    function rowSx(k) { return shapeAt(zList[k]).sx; }
    const bodyGeo = loft(rows, segSkip);
    /* painted noses (TGV mask / chin): S.nosePaint(d, |x|, y, rgb) -> rgb | null for every hull vertex of a nose, d = distance from the tip (m) */
    if (S.nosePaint && (noseF || noseR)) {
      const pa = bodyGeo.attributes.position, ca = bodyGeo.attributes.color, base = [0, 0, 0]; let nPainted = 0;
      for (let i = 0; i < pa.count; i++) {
        const z = pa.getZ(i);
        const d = noseF && z <= zF + nose.len + 1e-3 ? z - zF : noseR && z >= zR - nose.len - 1e-3 ? zR - z : -1;
        if (d < 0) continue;
        base[0] = ca.getX(i); base[1] = ca.getY(i); base[2] = ca.getZ(i);
        const c = S.nosePaint(d, Math.abs(pa.getX(i)), pa.getY(i), base);
        if (c) { ca.setXYZ(i, c[0], c[1], c[2]); nPainted++; }
      }
      if (window.__paintDebug) warn('nosePaint painted ' + nPainted + ' of ' + pa.count + ' vertices');
    }
    const bodyMesh = new T.Mesh(bodyGeo, mats.paint);
    bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
    if (!S.tram) group.add(bodyMesh);
    const paintMeshes = S.tram ? [] : [bodyMesh];
    const cabOnly = [];          // the tram: what only the driver's camera sees (the lining of the nose, the windscreen with its wipers and drops); from outside the nose is the shell
    const cabPart = (o) => { o.visible = false; o.traverse((q) => { q.userData.noBake = true; }); cabOnly.push(o); group.add(o); return o; };
    if (S.tram) {
      const parts = LT.buildShell(K.module, { leaves: false }), SK = makeBuilder(), base = new T.Color(livery.body), tint = ['r', 'g', 'b'].map((k, i) => base.getRGB({}, T.SRGBColorSpace)[k] / SILVER_REF[i]);
      const keys = { paint: 'paint', gloss: 'gloss', dark: 'trim', glass: 'glassD', screen: 'glass', led: noseR ? 'tailR' : 'lit' };
      for (const [name, key] of Object.entries(keys)) if (parts[name].idx.length) SK.geo(key, skinGeo(parts[name], place, name === 'paint' ? tint : name === 'led' && noseR ? TAIL_OFF : null), null);
      if (K.module === 'C') {
        SK.geo('nose', skinGeo(parts.paint, place, null), null);
        // what stands behind the windscreen, seen from outside: the desk, the chair, the panel of the destination board
        const inCab = LT.createMesh(), n = LT.faceNormal(2.74, 0), board = (z, y) => LT.facePoint(y, z, -0.075);
        LT.box(inCab, [2.75, 3.5], [0.4, 0.5], [-0.75, 0.75], LT.rgb('#24272b')); LT.box(inCab, [3.1, 3.5], [0.9, 1.22], [-0.76, 0.76], LT.rgb('#25282d'));
        LT.box(inCab, [2.5, 2.95], [0.84, 0.95], [-0.25, 0.25], LT.rgb('#31353a')); LT.box(inCab, [2.45, 2.55], [0.95, 1.6], [-0.24, 0.24], LT.rgb('#31353a')); LT.box(inCab, [2.46, 2.54], [1.64, 1.84], [-0.13, 0.13], LT.rgb('#31353a'));
        LT.quad(inCab, [board(-0.8, 2.6), board(0.8, 2.6), board(0.8, 2.87), board(-0.8, 2.87)], n, [0.02, 0.02, 0.025]);
        SK.geo('trim', skinGeo(inCab, place, null), null);
      }
      const skin = SK.bake(mats);
      skin.receiveShadow = true; skin.name = 'tram-skin'; skin.userData.disposeGeo = true; skin.userData.mat0 = skin.material;
      group.add(skin); paintMeshes.push(skin);
    }
    // interior lining (back faces). Tram: the doorways are cut open in it (below the window band too), so with the doors open the platform shows through the opening only
    let lineGeo = bodyGeo;
    /* tram: the lining and the window glass get their own rows with a row at each door edge (the hull outside keeps exactly its old rows, and so its shading): the lining is cut open
       at the doorways, the glass stops at them */
    const onDoorRows = (fn) => {
      if (!(S.tram && hasWin && carDoors.length)) return fn();
      const z0 = zList, r0 = rowsR, rr0 = rows;
      zList = [...z0, ...carDoors.flatMap((dz) => [+(dz - DOOR_EDGE).toFixed(4), +(dz + DOOR_EDGE).toFixed(4)])].sort((a, b) => a - b);
      ({ rR: rowsR, rr: rows } = buildRows(zList));
      try { return fn(); } finally { zList = z0; rowsR = r0; rows = rr0; }
    };
    if (S.tram && hasWin && carDoors.length) {
      lineGeo = onDoorRows(() => { const g = loft(rows, (k, i) => {
        if (segSkip(k, i)) return true;
        if (!inDoorZone(stripMid(k)) || (noseF && inNose(k, true)) || (noseR && inNose(k, false))) return false;
        const j = i < nR ? i : 2 * nR - i - 1;
        return j >= 2 && j <= winSegR;
      }); g.userData.rowZs = zList; return g; });
    }
    if (lineGeo !== bodyGeo) lineGeo.userData.shared = false;
    const splitLining = S.tram && (noseF || noseR);
    if (splitLining) {   // the lining of the nose belongs to the driver's view (material 0); behind it the saloon keeps its own
      const { starts, rowZs } = lineGeo.userData, total = lineGeo.index.count, startAt = (z) => starts[rowZs.findIndex((v) => v >= z - 1e-6)];
      lineGeo.clearGroups();
      if (noseF) { const c = startAt(zF + CAB_WALL_D); lineGeo.addGroup(0, c, 0); lineGeo.addGroup(c, total - c, 1); } else lineGeo.addGroup(0, startAt(zR - CAB_WALL_D), 1);
    }
    const innerMesh = new T.Mesh(lineGeo, splitLining ? [mats.insideFwd, mats.inside] : mats.inside);
    if (S.tram) innerMesh.userData.disposeGeo = true;
    if (lineGeo !== bodyGeo) innerMesh.userData.disposeGeo = true;
    group.add(innerMesh);
    const fwdLinings = []; // lining ahead of the cab (hst): hidden in cab view so the track stays visible
    if (noseF && (S.cabFrame && S.cabFrame.dz)) {
      const kcut = zList.findIndex((z) => z >= zF + S.cabFrame.dz - 1e-6), st = lineGeo.userData.starts, total = lineGeo.index.count;
      if (kcut > 0 && st) {
        lineGeo.clearGroups(); lineGeo.addGroup(0, st[kcut], 0); lineGeo.addGroup(st[kcut], total - st[kcut], 1);
        innerMesh.material = [mats.insideFwd, mats.inside]; fwdLinings.push(innerMesh);
      }
    }

    // ---- detail builder (everything else merged)
    const B = makeBuilder(), cabB = makeBuilder(), cabGlassB = makeBuilder();   // cabB: parts of the nose only the tram's driver sees
    if (!S.tram) B.alias = RAIL_ALIAS;
    const doorsClosedB = makeBuilder();   // the closed doors of the whole car as static geometry (rail cars): shown instead of the animated leaves while every door is shut
    if (!S.tram) doorsClosedB.alias = RAIL_ALIAS;
    const doorsOut = [];
    const wiperPivots = [];
    const headApex = [], tailApex = [], glowHeads = [], glowTails = [], lampPos = {};
    let rainMesh = null;
    const lensRoles = [];
    const surfX = (z, y) => hw; // sides vertical at hw for straight part

    // window glass + frames on hollow strips
    const glassB = makeBuilder();
    const addBandQuad = (rowA, rowB, segIdx, ta, tb, off, kB, color, bld) => {
      // quad between ring points segIdx and segIdx+1 on rows A/B, from fraction ta..tb of the segment
      const P = (row, t) => { const p0 = row[segIdx], p1 = row[(segIdx + 1) % row.length]; return new T.Vector3(lerp(p0.x, p1.x, t), lerp(p0.y, p1.y, t), lerp(p0.z, p1.z, t)); };
      const a0 = P(rowA, ta), a1 = P(rowA, tb), b0 = P(rowB, ta), b1 = P(rowB, tb);
      const side = a0.x >= 0 ? 1 : -1;
      [a0, a1, b0, b1].forEach((v) => { v.x += side * off; });
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute([a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z], 3));
      g.setIndex([0, 1, 2, 1, 3, 2]);
      g.computeVertexNormals();
      bld.push(kB, g, color);
    };
    const hollowSegs = [];
    for (let i = 0; i < 2 * nR; i++) hollowSegs.push(i);
    onDoorRows(() => { const strips = zList.length - 1;
    for (let k = 0; k < strips; k++) {
      for (const i of hollowSegs) {
        if (!segSkip(k, i)) continue;
        const j = i < nR ? i : 2 * nR - i - 1;
        if (j === 1 || j === 2) continue; // bogie cut-out: no glass
        const isRoof = j >= 1 + 2 * bands.length;
        if (S.tram && (noseR && inNose(k, false))) continue;
        if (S.tram && !isRoof && inDoorZone(stripMid(k))) continue;   // the doorway stays open when the leaves slide aside (the leaves carry their own glazing)
        if (isRoof) {
          addBandQuad(rows[k], rows[k + 1], i, 0, 1, 0, 'glass', null, glassB);
          continue;
        }
        const edgeB = S.tram && noseF && inNose(k, true) ? cabB : B;
        if (!S.tram) addBandQuad(rows[k], rows[k + 1], i, 0, 1, -0.03, S.darkGlass ? 'glassD' : 'glass', null, glassB);   // (the tram's panes are in its skin)
        addBandQuad(rows[k], rows[k + 1], i, 0, 0.07, 0.006, 'trim', S.pillar, edgeB);
        addBandQuad(rows[k], rows[k + 1], i, 0.93, 1, 0.006, 'trim', S.pillar, edgeB);
      }
    } });
    // pillars, door surrounds, doors (carDoors: see above, the hull rows need the door edges)
    if (hasWin && !S.tram) {
      const nb = Math.max(1, Math.round((wzB - wzA) / S.bay));
      for (let p = 0; p <= nb; p++) {
        const z = wzA + (wzB - wzA) * p / nb;
        if (carDoors.some((dz) => Math.abs(z - dz) < S.doorW / 2 + 0.2)) continue;
        for (const s of [-1, 1]) {
          B.box('trim', 0.05, S.head - S.sill, 0.1, s * (hw + 0.012), (S.sill + S.head) / 2, z, S.pillar);
          if (S.double) B.box('trim', 0.05, S.head2 - S.sill2, 0.1, s * (hw + 0.012), (S.sill2 + S.head2) / 2, z, S.pillar);
        }
      }
    }
    const doorTop = S.doorTop || S.head + 0.1;
    const leafCache = [];
    const doorAnim = [];
    const cabFloorY = S.cabFloor || S.floor;
    // ----- doors
    for (const dz of carDoors) {
      for (const s of [-1, 1]) {
        const side = s > 0 ? 'right' : 'left';
        const h0 = S.doorY0, h1 = doorTop, dh = h1 - h0, dw = S.doorW;
        // surround (tram: the lining of the doorway, from the saloon wall out to the skin)
        const sw = S.tram ? ow - hw : 0.04, sx = S.tram ? (ow + hw) / 2 - 0.006 : hw + 0.012, st = S.tram ? 0.03 : 0.08, so = S.tram ? 0.015 : 0.02;
        B.box('trim', sw, dh + 0.1, st, s * sx, (h0 + h1) / 2, dz - dw / 2 - so, '#1a1d20');
        B.box('trim', sw, dh + 0.1, st, s * sx, (h0 + h1) / 2, dz + dw / 2 + so, '#1a1d20');
        B.box('trim', sw, S.tram ? 0.03 : 0.08, dw + st * 2, s * sx, h1 + (S.tram ? 0.015 : 0.04), dz, '#1a1d20');
        B.box('trim', sw, S.tram ? 0.03 : 0.06, dw + st * 2, s * sx, h0 - (S.tram ? 0.015 : 0.03), dz, '#1a1d20');
        // doorway interior (lit), with handrails + step
        if (!(S.tram && mid)) { const pg = new T.PlaneGeometry(dw, dh); pg.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2); pg.translate(s * (hw + 0.009), (h0 + h1) / 2, dz); B.geo('vest', pg, null); }
        if (!S.tram) {
          B.box('trim', 0.14, 0.05, dw * 0.9, s * (hw + 0.07), h0 + 0.02, dz, '#5a5f64'); // sill / step nosing
          B.box('trim', 0.1, 0.06, dw * 0.9, s * (hw + 0.05), h0 + 0.2, dz, '#3a3e42'); // second step
        } else B.box('trim', 0.06, 0.014, dw * 0.9, s * (hw + 0.03), h0 + 0.052, dz, '#e8c52e'); // yellow sill edge
        for (const e of [-1, 1]) B.cyl('m', 0.02, 0.02, dh - 0.12, s * (hw + 0.03), (h0 + h1) / 2, dz + e * (dw / 2 - 0.12), '#e3b92c', null, 6);
        B.box('trim', 0.2, 0.05, dw * 0.96, s * (hw - 0.08), h0 + 0.01, dz, '#4b4f53'); // step
        // open button + frame
        B.cyl('trim', 0.05, 0.05, 0.03, s * (ow + (S.tram ? -0.008 : 0.025)), 1.35, dz + dw / 2 + 0.2, '#15181a', 'x', 14);
        B.cyl('lit', 0.034, 0.034, 0.012, s * (ow + (S.tram ? 0.005 : 0.04)), 1.35, dz + dw / 2 + 0.2, '#47d36b', 'x', 12);
        // leaves
        const leafW = dw / 2 - 0.012;
        const lowerCol = C.doorLower, upCol = C.doorUpper;
        for (const e of [-1, 1]) {
          const lh = dh - 0.02, ly = 0;
          const split = clamp(S.sill - h0, 0.3, lh - 0.3);
          const g0 = rbox(leafW, split, 0.07, 0.02).rotateY(Math.PI / 2); g0.translate(0, -lh / 2 + split / 2, 0);
          const g1 = rbox(leafW, lh - split, 0.07, 0.02).rotateY(Math.PI / 2); g1.translate(0, -lh / 2 + split + (lh - split) / 2, 0);
          const pb = makeBuilder();
          if (!S.tram) pb.alias = RAIL_ALIAS;
          if (S.tram) { // glazed leaf: black frame, big coloured panes (the door colour of this car), silver grab handle
            const doorCols = C.doors || [upCol], dcol = doorCols[((idx + (noseR ? 2 : 1)) >> 1) % doorCols.length];   // one colour per module with doors, both ends the same
            // frame as four borders + the split bar (a solid slab would be a black wall seen from inside the saloon)
            pb.box('trim', 0.02, lh, 0.05, -0.02, 0, leafW / 2, '#0c0f12'); pb.box('trim', 0.02, lh, 0.05, -0.02, 0, -leafW / 2, '#0c0f12');   // the rubber edges: no light between the leaves
            const foot = 0.26, py0 = -lh / 2 + foot, py1 = lh / 2 - 0.06;                 // one tall pane over a black foot
            for (const q of [-1, 1]) { pb.box('trim', 0.06, lh, 0.055, 0, 0, q * (leafW / 2 - 0.0275), '#0c0f12'); pb.box('trim', 0.012, py1 - py0, 0.024, 0.026, (py0 + py1) / 2, q * (leafW / 2 - 0.067), dcol); }
            pb.box('trim', 0.06, 0.06, leafW, 0, lh / 2 - 0.03, 0, '#0c0f12'); pb.box('trim', 0.06, foot, leafW, 0, -lh / 2 + foot / 2, 0, '#0c0f12');
            // the coloured film is a single-sided plane facing outwards (seen from the saloon the glass is clear, not a solid coloured slab); inside: clear glass, a light grey inner frame
            const film = (y0, y1) => { const pg = new T.PlaneGeometry(leafW - 0.1, y1 - y0); pg.rotateY(Math.PI / 2); pg.translate(0.012, (y0 + y1) / 2, 0); pb.geo('film', pg, dcol); };
            film(py0, py1);
            for (const q of [-1, 1]) { pb.box('trim', 0.012, lh - 0.02, 0.05, -0.041, 0, q * (leafW / 2 - 0.03), '#c4c8ca'); pb.box('trim', 0.012, 0.05, leafW - 0.02, -0.041, q * (lh / 2 - 0.03), 0, '#c4c8ca'); }
            pb.box('trim', 0.012, foot, leafW - 0.02, -0.041, -lh / 2 + foot / 2, 0, '#c4c8ca');
          } else {
          pb.push('paint', g0, lowerCol); pb.push('paint', g1, upCol);
          // window
          const wy0 = -lh / 2 + split + 0.1, wy1 = lh / 2 - 0.14;
          pb.box('glass', 0.012, wy1 - wy0, leafW - 0.2, 0.036, (wy0 + wy1) / 2, 0, '#10171c');
          pb.box('trim', 0.014, 0.04, leafW - 0.16, 0.035, wy0 - 0.02, 0, '#15191c');
          pb.box('trim', 0.014, 0.04, leafW - 0.16, 0.035, wy1 + 0.02, 0, '#15191c');
          for (const q of [-1, 1]) pb.box('trim', 0.014, wy1 - wy0, 0.04, 0.035, (wy0 + wy1) / 2, q * (leafW / 2 - 0.1), '#15191c');
          pb.box('rubber', 0.05, lh, 0.025, 0.02, 0, -e * (leafW / 2) + e * 0.012, '#111');
          pb.box('rubber', 0.05, lh, 0.025, 0.02, 0, e * (leafW / 2) - e * 0.012, '#111');
          pb.cyl('m', 0.014, 0.014, 0.5, 0.05, split * 0.1 + 0.0, e * (leafW / 2 - 0.1), '#d7d9db', null, 6); // handle
          pb.box('trim', 0.01, 0.06, leafW - 0.1, 0.038, -lh / 2 + split * 0.75, 0, C.stripe);
          }
          // glass sits inside dedicated mats key
          const mesh = pb.bake(mats);
          mesh.castShadow = false;
          mesh.userData.disposeGeo = true;
          const leaf = new T.Group(); leaf.add(mesh);
          mesh.rotation.y = s > 0 ? 0 : Math.PI;
          const yC = (h0 + h1) / 2;
          const leafX = S.tram ? ow - 0.026 : hw + 0.03;
          leaf.position.set(s * leafX, yC, dz + e * (leafW / 2 + 0.006));
          if (!S.tram) {   // rail: the same leaf as static geometry in the closed-doors mesh; the animated leaf is hidden until a door opens
            pb.copyTo(doorsClosedB, new T.Matrix4().compose(leaf.position.clone(), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), mesh.rotation.y), new T.Vector3(1, 1, 1)));
            leaf.visible = false;
          }
          group.add(leaf);
          doorAnim.push({ leaf, side, s, dz, e, travel: dw / 2 - 0.03, baseX: s * leafX, baseZ: leaf.position.z });
        }
        doorsOut.push({ side, zLocal: dz, width: dw });
      }
    }

    // closed doors of a rail car: one small static mesh (3 material groups) instead of 8 animated leaves of 5 groups each (40 draw calls): the leaves show only while a door is open
    let doorsClosedMesh = null;
    if (!S.tram && doorAnim.length) {
      doorsClosedMesh = doorsClosedB.bake(mats, { noShadow: true });
      if (doorsClosedMesh) { doorsClosedMesh.userData.disposeGeo = true; doorsClosedMesh.userData.noBake = true; doorsClosedMesh.name = 'doors-closed'; group.add(doorsClosedMesh); }
    }

    // ----- logo decal + car number (canvas); the tram carries none
    if (mid && !S.tram) {
      const tex = decalTexture(numberText, C, S);
      const dm = new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
      dm.userData.perTrain = true;
      const decalW = S.tram ? 2.6 : Math.min(5.6, L * 0.3), decalH = decalW / 5.6 * 0.9;
      const yLow = S.tram ? S.yb + 0.3 : S.yb + 0.12 + (S.sill - S.yb - 0.12) * 0.5;
      const decalGeos = [];
      for (const s of [-1, 1]) {
        const free = hasWin ? carDoors : [];
        let zc = 0;
        const clash = (z) => carDoors.some((dz) => Math.abs(z - dz) < S.doorW / 2 + decalW / 2 + 0.2);
        const cand = [0, L * 0.18, -L * 0.18, L * 0.3, -L * 0.3, L * 0.08, -L * 0.08];
        zc = cand.find((z) => !clash(z) && Math.abs(z) < L / 2 - decalW / 2 - 0.3);
        if (zc === undefined) zc = 0;
        if (S.tram && !hasWin) continue;
        const pg = new T.PlaneGeometry(decalW, decalH); pg.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2); pg.translate(s * (hw + 0.012), yLow, zc);
        decalGeos.push({ g: prep(pg) });
        group.userData.decalMat = dm;
      }
      if (decalGeos.length) {   // both sides in one mesh: one draw call
        const m = new T.Mesh(mergeInto(decalGeos), dm);
        m.userData.disposeGeo = true;
        group.add(m);
      }
    }

    // ----- cap / nose faces, windscreens, lights, wipers, mirrors
    const bogieGroups = [];
    const noseApi = [];
    const ownMats = [];
    /* the black glossy sweep behind the cab of the Coradia (CFL 2400 / 2450): a gradient decal on both sides of the end cars, darkest at the nose, fading out along the first car */
    if (S.sweep && mid && (noseF || noseR)) {
      const sw = S.sweep, sm = new T.MeshBasicMaterial({ map: sweepTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      sm.userData.perTrain = true; ownMats.push(sm);
      for (const front of [true, false]) {
        if (front ? !noseF : !noseR) continue;
        for (const s of [-1, 1]) {
          const g = new T.PlaneGeometry(sw.len, sw.y1 - sw.y0);
          if (front === (s > 0)) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
          const m = new T.Mesh(g, sm);
          const zc = front ? zF + nose.len + sw.len / 2 - 0.4 : zR - nose.len - sw.len / 2 + 0.4;
          m.position.set(s * (hw + 0.016), (sw.y0 + sw.y1) / 2, zc);
          m.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
          m.userData.disposeGeo = true; m.renderOrder = 1; group.add(m);
        }
      }
    }

    /* ---- hull ring tools of a modelled nose (the black patches, the lamp pods and the cab door sit on the real hull rows) */
    const zPowN = nose.zPow || 1;
    const keyAt = (keys, d) => { if (d <= keys[0][0]) return keys[0][1]; for (let i = 0; i < keys.length - 1; i++) if (d <= keys[i + 1][0]) return lerp(keys[i][1], keys[i + 1][1], (d - keys[i][0]) / (keys[i + 1][0] - keys[i][0])); return keys[keys.length - 1][1]; };
    const named = (n) => (n === 'lower' ? C.lower : n === 'upper' ? C.upper : n === 'body' ? livery.body : n === 'accent' ? livery.accent : n);
    const colAt = (c, d) => { if (typeof c === 'string') return toRGB(named(c)); const A = c.map(([dd, h]) => [dd, toRGB(h)]); return [0, 1, 2].map((ch) => keyAt(A.map(([dd, v]) => [dd, v[ch]]), d)); };
    const ringAtD = (d) => {   // the right half of the hull ring at distance d from the nose tip, from the roof centre (s = 0) down to the skirt, with the arc length s
      const row = noseShapeAt(nose, clamp(1 - d / nose.len, 0, 1)), R = ringFor(S, bands, roofC, row, null, null), pts = [];
      let acc = 0;
      for (let j = R.length - 1; j >= 0; j--) { if (pts.length) acc += Math.hypot(R[j].x - pts[pts.length - 1].x, R[j].y - pts[pts.length - 1].y); pts.push({ x: R[j].x, y: R[j].y, s: acc }); }
      return { pts, row };
    };
    const sOf = (pts, k, v) => {
      if (k === 'y' && v >= pts[0].y) return 0;
      if (k === 'x') { const xm = pts.reduce((m, q) => Math.max(m, q.x), 0), jn = pts.find((q) => q.x >= xm - 1e-6); if (v >= xm - 1e-6) return jn.s; }   // wider than the roof arc: the arc / wall junction
      for (let i = 0; i < pts.length - 1; i++) { const A = pts[i], Bq = pts[i + 1]; if ((A[k] - v) * (Bq[k] - v) <= 0 && A[k] !== Bq[k]) return lerp(A.s, Bq.s, (v - A[k]) / (Bq[k] - A[k])); }
      return pts[pts.length - 1].s;
    };
    const onRing = (pts, s) => {
      let i = 0; while (i < pts.length - 2 && pts[i + 1].s < s) i++;
      const A = pts[i], Bq = pts[i + 1], t = Bq.s > A.s ? clamp((s - A.s) / (Bq.s - A.s), 0, 1) : 0, tx = Bq.x - A.x, ty = Bq.y - A.y, tl = Math.hypot(tx, ty) || 1;
      return { x: lerp(A.x, Bq.x, t), y: lerp(A.y, Bq.y, t), nx: -ty / tl, ny: tx / tl };   // outward normal of the ring (downwards along the right half = +x on the wall, +y on the roof)
    };

    const hullPoint = (front, d, y) => {   // a point of the right half of the hull at distance d from the nose tip and height y (car coordinates)
      const ring = ringAtD(d), q = onRing(ring.pts, sOf(ring.pts, 'y', y));
      return { x: q.x, y: q.y, z: (front ? zF : zR) + (front ? 1 : -1) * (d + ring.row.rake * (q.y - S.yb)) };
    };
    const hullFacing = (front, d, y) => {   // outward unit normal of the hull in plan (x, z) there, and the plan tangent towards the body side
      const A = hullPoint(front, Math.max(0, d - 0.08), y), Bq = hullPoint(front, d + 0.08, y), dx = Bq.x - A.x, dz = Bq.z - A.z, l = Math.hypot(dx, dz) || 1;
      return front ? { nx: dz / l, nz: -dx / l, tx: dx / l, tz: dz / l } : { nx: -dz / l, nz: dx / l, tx: dx / l, tz: dz / l };
    };

    const nz = (S.cabFrame && S.cabFrame.dz) || 0;
    const apD = S.apron ? S.apron.depth : 0;
    const faceFrameB = makeBuilder();   // the rubber surround of a front-face windscreen: hidden in the cab view when the driver's own screen is at cabFrame (scr.cabWipers), or it would float 3 m ahead
    let faceFrameMesh = null;
    /* the outside of a tram's nose is in its skin; here: the lamp effects, and the text of the destination board behind the windscreen */
    const buildTramFace = (front) => {
      const at = (y, z, out) => { const p = LT.facePoint(y, z, out); return [p[2] * (front ? 1 : -1), p[1], skinZ(p[0])]; };
      for (const s of [-1, 1]) {
        const p = at(1.0, s * 0.64, 0.05), q = at(1.0, s * 0.64, 0.15);
        (front ? headApex : tailApex).push(p);
        lampPos[front ? 'front' : 'rear'] = { y: p[1], z: p[2] };
        if (!mid) continue;
        const sp = new T.Sprite(front ? mats.glowHead : mats.glowTail);
        sp.scale.set(front ? 0.7 : 0.45, front ? 0.7 : 0.45, 1); sp.position.set(...q); group.add(sp); (front ? glowHeads : glowTails).push(sp);
      }
      if (!mid) return;
      const n = LT.faceNormal(2.735, 0), board = new T.Mesh(new T.PlaneGeometry(1.5, 1.5 / 8), mats.dest);
      board.position.set(...at(2.735, 0, 0.012)); board.lookAt(board.position.x, board.position.y + n[1], board.position.z - n[0] * (front ? 1 : -1));
      board.userData.disposeGeo = true; group.add(board);
    };
    const outerB = B, outerGlassB = glassB;
    const buildNose = (front) => {
      if (S.tram && (front ? noseF : noseR)) buildTramFace(front);
      if (S.tram && !(front && noseF)) return;                     // the driver's nose is only built where the driver sits, and into parts of its own
      const B = S.tram ? cabB : outerB, glassB = S.tram ? cabGlassB : outerGlassB;
      const sign = front ? -1 : 1;
      const zEnd = front ? zF : zR;
      const R = rowsR[front ? 0 : zList.length - 1];
      const sh = shapeAt(zEnd);
      const outline = [];
      const nPts = R.length - 1;
      const o = [];
      for (let j = 0; j <= nPts; j++) o.push(new T.Vector2(R[j].x, R[j].y));
      for (let j = nPts - 1; j >= 1; j--) o.push(new T.Vector2(-R[j].x, R[j].y));
      const shape = new T.Shape(o);
      const hasCap = true;
      const rake = (front ? 1 : -1) * (nose && (front ? noseF : noseR) ? nose.rake : 0);
      const isNose = front ? noseF : noseR;
      const capRake = isNose ? sh.rake : 0;
      const sc = S.scr;
      const hole = isNose && sc && sc.kind !== 'roof';
      const tIn = sc && sc.topInset !== undefined ? sc.topInset : 0.1; // windscreen narrows towards the top by this much per side
      const flipRear = !front;
      const place = (sapes, off, color, flip) => planeShape(sapes, zEnd, capRake, S.yb, off, color, flip);
      let capShape = shape;
      let glassPoly = null;
      if (hole) {
        const hp = roundedPoly(sc.hw + 0.02, sc.y0 - 0.02, sc.y1 + 0.02, 0.14, tIn);
        const hole2 = new T.Path(hp.slice().reverse());
        capShape = new T.Shape(o); capShape.holes.push(hole2);
        glassPoly = roundedPoly(sc.hw - 0.03, sc.y0 + 0.03, sc.y1 - 0.03, 0.12, tIn);
      }
      // cap mesh (outer + inner lining)
      const cg = planeShape(capShape, zEnd, capRake, S.yb, 0, null, front);
      // colour cap by nose colour
      const nc = toRGB(isNose ? C.nose : '#2a2d31'), carr = cg.attributes.color.array;
      for (let i = 0; i < cg.attributes.position.count; i++) { carr[i * 3] = nc[0]; carr[i * 3 + 1] = nc[1]; carr[i * 3 + 2] = nc[2]; }
      const capGeo = mergeInto([{ g: cg }]);
      const capMesh = new T.Mesh(capGeo, mats.paint); capMesh.castShadow = true;
      // a tram's gangway ends stay open (the walk-through saloon seen from inside); the bellows close the joint from outside
      if (!S.tram) { group.add(capMesh); paintMeshes.push(capMesh); }
      if (isNose) { const ci = new T.Mesh(capGeo, front && (nz || S.tram) ? mats.insideFwd : mats.inside); if (S.tram) cabPart(ci); else group.add(ci); if (front && nz) fwdLinings.push(ci); }
      if (!isNose) { // flat gangway end: darker door-ish frame
        return;
      }
      noseApi.push({ front, hole });
      // windscreen
      const side = front ? 1 : -1;
      const frontFrame = new T.Group();
      if (hole && glassPoly) {
        const outerP = roundedPoly(sc.hw + 0.02, sc.y0 - 0.02, sc.y1 + 0.02, 0.14, tIn);
        const frame = new T.Shape(outerP); frame.holes.push(new T.Path(glassPoly.slice().reverse()));
        (sc.cabWipers ? faceFrameB : B).geo('rubber', planeShape(frame, zEnd - (front ? 0.008 : -0.008), capRake, S.yb, 0, '#101214', front), null);
        const glassShape = new T.Shape(glassPoly);
        glassB.geo('glass', planeShape(glassShape, zEnd + (front ? 0.03 : -0.03), capRake, S.yb, 0, null, front), null);
        if (sc.kind === 'twin') B.box('rubber', sc.divX !== undefined ? 0.06 : 0.1, sc.y1 - sc.y0 + 0.04, 0.05, sc.divX !== undefined ? sc.divX : sc.hw * 0.52, (sc.y0 + sc.y1) / 2, zEnd + sign * 0.0 + capRake * ((sc.y0 + sc.y1) / 2 - S.yb), sc.pillarCol || '#d9ccb0');
      }
      if (sc && sc.kind === 'roof') { // sloped glass shows its own frame via glass quads already; add thin rubber frame
      }
      /* livery panels on the front face (the CFL black windscreen surround, the yellow upper face of the old Z 2, grey visors): flat coloured shapes 6 mm in front of the cap, the windscreen
         opening cut out of them. S.facePanels = [{ y0, y1, color: 'body' | 'accent' | 'stripe' | '#hex', inset, r, topInset, hole }] */
      if (S.facePanels) {
        const keyed = { body: livery.body, accent: livery.accent, stripe: livery.stripe };
        for (const fp of S.facePanels) {
          const wpan = fp.w !== undefined ? fp.w : hw * sh.sx - (fp.inset === undefined ? 0.03 : fp.inset);
          const shp = new T.Shape(roundedPoly(wpan, fp.y0, fp.y1, fp.r === undefined ? 0.1 : fp.r, fp.topInset || 0).map((q) => new T.Vector2(q.x + (fp.cx || 0), q.y)));
          if (hole && fp.hole !== false && sc) shp.holes.push(new T.Path(roundedPoly(sc.hw + 0.02, sc.y0 - 0.02, sc.y1 + 0.02, 0.14, tIn).slice().reverse()));
          B.geo('paint', planeShape(shp, zEnd, capRake, S.yb, sign * (0.006 + (fp.z || 0)), keyed[fp.color] || fp.color, front), null);
        }
      }
      /* S.capBlack = { y0 }: the black cowl bar across the nose face, cut exactly along the tip ring (the visor ribbons continue it up the windscreen) */
      if (S.capBlack && isNose) {
        const yc = S.capBlack.y0, pts = ringAtD(0).pts, right = [];
        for (let i = 0; i < pts.length; i++) {
          const q = onRing(pts, pts[i].s), o = 0.016;   // 1.6 cm out along the ring normal: it meets the visor ribbons, which sit that far off the hull
          if (pts[i].y >= yc) { right.push(new T.Vector2(i === 0 ? 0 : pts[i].x + q.nx * o, pts[i].y + q.ny * o)); continue; }
          const A = pts[i - 1]; right.push(new T.Vector2(A.x + (pts[i].x - A.x) * (A.y - yc) / (A.y - pts[i].y) + o, yc)); break;
        }
        const outline = [...right, ...right.slice(1).reverse().map((q) => new T.Vector2(-q.x, q.y))].filter((q, i, a) => i === 0 || Math.hypot(q.x - a[i - 1].x, q.y - a[i - 1].y) > 1e-4);
        B.geo('paint', planeShape(new T.Shape(outline), zEnd, capRake, S.yb, sign * 0.007, S.capBlack.color || '#07090b', front), null);
      }
      // lights at the cap
      const lampOnNose = S.lamp && isNose ? S.lamp : null;   // lamps sit on the sloping nose surface at a given height / distance from the tip (the TGV mask), not on the cap plane
      const lensY = lampOnNose ? lampOnNose.y : S.yb + sh.lift + (apD ? 0.62 : 0.42), lensX = lampOnNose ? lampOnNose.x : Math.max(0.18, hw * sh.sx * 0.6);
      const zAt = (y) => (lampOnNose ? zEnd - sign * lampOnNose.d : apD ? zEnd + sign * apD : zEnd + capRake * (y - S.yb));
      const LW = lampOnNose && lampOnNose.s ? lampOnNose.s : 1;
      const rb = (w, h, x, y, key, col, role) => {
        const g = rbox(w * LW, h * LW, 0.05 * Math.max(1, LW), 0.03);
        if (!front) g.rotateY(Math.PI);
        g.translate(x, y, zAt(y) + sign * 0.012);
        (role ? B : B).geo(key, g, col);
      };
      /* S.pods = { d, y, w, h }: black oval lamp housings low on the corners of the nose, turned to follow the hull there, with the round head lamp (white; the tail lamp at the other end) at the outer end */
      if (S.pods && isNose) for (const s of [-1, 1]) {
        const hp = hullPoint(front, S.pods.d, S.pods.y), hf = hullFacing(front, S.pods.d, S.pods.y), nxs = s * hf.nx, txs = s * hf.tx, yaw = Math.atan2(nxs, hf.nz);
        const at = (o, tt) => [s * hp.x + nxs * o + txs * tt, hp.z + hf.nz * o + hf.tz * tt];
        const put = (g, o, tt, y) => { g.rotateY(yaw); const [x, z] = at(o, tt); g.translate(x, y, z); return g; };
        // in the face-detail mesh (ghosted in the cab view, or the black housings would stand in the driver's view)
        faceFrameB.geo('trim', put(rbox(S.pods.w, S.pods.h, 0.1, 0.1), 0.02, 0, hp.y), '#0a0b0d');
        faceFrameB.geo(front ? 'headF' : 'tailR', put(rbox(S.pods.h * 0.72, S.pods.h * 0.72, 0.05, 0.08), 0.06, S.pods.w * 0.2, hp.y), front ? '#fff6dc' : '#ff3c28');
        faceFrameB.geo('trim', put(rbox(S.pods.w * 0.34, S.pods.h * 0.36, 0.04, 0.05), 0.06, -S.pods.w * 0.22, hp.y), '#1c1f23');
        const [lx, lz] = at(0.16, S.pods.w * 0.2);
        (front ? headApex : tailApex).push([lx, hp.y, lz]);
        lampPos[front ? 'front' : 'rear'] = { y: hp.y, z: lz };
        if (mid) {
          const sp = new T.Sprite(front ? mats.glowHead : mats.glowTail); const [gx, gz] = at(0.24, S.pods.w * 0.2);
          sp.scale.set(front ? 0.8 : 0.5, front ? 0.8 : 0.5, 1); sp.position.set(gx, hp.y, gz); group.add(sp); (front ? glowHeads : glowTails).push(sp);
        }
      }
      else if (!S.tram) for (const s of [-1, 1]) {
        const headKey = front ? 'headF' : 'lensOff', tailKey = front ? 'lensOff' : 'tailR';
        (front ? headApex : tailApex).push([s * lensX, lensY + (front ? 0.12 : -0.07), zAt(lensY + (front ? 0.12 : -0.07)) + sign * 0.06]);
        lampPos[front ? 'front' : 'rear'] = { y: lensY + (front ? 0.12 : -0.07), z: zAt(lensY + 0.1) + sign * 0.06 };
        rb(0.34, 0.12, s * lensX, lensY + 0.12, 'trim', '#17191b');
        rb(0.28, 0.09, s * lensX, lensY + 0.12, headKey, '#fff6dc');
        rb(0.34, 0.11, s * lensX, lensY - 0.07, 'trim', '#17191b');
        rb(0.26, 0.07, s * lensX, lensY - 0.07, tailKey, front ? '#7a1c18' : '#ff3c28');
        if (hi) rb(0.12, 0.07, s * (lensX - 0.3), lensY + 0.04, headKey, '#fff6dc');
        if (mid) {
          const sp = new T.Sprite(front ? mats.glowHead : mats.glowTail); const gy = lensY + (front ? 0.12 : -0.07);
          sp.scale.set(front ? 0.8 : 0.5, front ? 0.8 : 0.5, 1); sp.position.set(s * lensX, gy, zAt(gy) + sign * 0.15); group.add(sp); (front ? glowHeads : glowTails).push(sp);
        }
      }
      if (mid && S.pods && isNose) {   // the white unit number low on the right of the nose face and the small CFL mark on the black cowl bar (one plane)
        const nt = noseNumberTexture(numberText), nm = new T.MeshStandardMaterial({ map: nt, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
        nm.userData.perTrain = true; ownMats.push(nm);
        const ny = 1.75, g = new T.PlaneGeometry(0.9, 1.0);
        const pm = new T.Mesh(g, nm); pm.position.set(S.numberX || 0.42, ny, zEnd + capRake * (ny - S.yb) + sign * 0.016);
        pm.rotation.set(Math.atan(capRake), front ? Math.PI : 0, 0); pm.userData.disposeGeo = true; group.add(pm);
      }
      if (mid && !S.tram && !S.pods) { // made-up badge + number plate on the nose
        const bt = badgeTexture(numberText, S.decal);
        const bm = new T.MeshStandardMaterial({ map: bt, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        bm.userData.perTrain = true; ownMats.push(bm);
        const by = lensY + 0.02, bw = 0.5;
        const bmesh = new T.Mesh(new T.PlaneGeometry(bw, bw * 0.5), bm);
        bmesh.position.set(0, by, zAt(by) + sign * 0.016);
        bmesh.rotation.set(Math.atan(capRake), front ? Math.PI : 0, 0);
        bmesh.userData.disposeGeo = true; group.add(bmesh);
      }
      if (S.diesel) { // diesel look: radiator grille above the lights, DIESEL plate below it, builder plates on the flanks
        const gy = 1.64, gw = Math.min(1.2, hw * sh.sx * 1.1), gh = 0.34, gz = zAt(gy) + sign * 0.02;
        B.box('trim', gw + 0.1, gh + 0.1, 0.05, 0, gy, gz, '#17191b');
        B.box('trim', gw, gh, 0.02, 0, gy, gz + sign * 0.03, '#0d0e10');
        for (let q = 0; q < 6; q++) B.box('m', gw - 0.06, 0.028, 0.03, 0, gy - gh / 2 + 0.04 + (q * (gh - 0.08)) / 5, gz + sign * 0.045, '#c3c7ca');
        B.box('m', 0.03, gh, 0.03, 0, gy, gz + sign * 0.05, '#9ea3a7');
        if (mid) {
          const pm = new T.MeshStandardMaterial({ map: dieselPlateTexture(), roughness: 0.45, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
          pm.userData.perTrain = true; ownMats.push(pm);
          const noseTag = new T.Mesh(new T.PlaneGeometry(0.46, 0.46 / PLATE_ASPECT), pm);
          noseTag.position.set(0, 1.33, zAt(1.33) + sign * 0.018);
          noseTag.rotation.set(Math.atan(capRake), sign < 0 ? Math.PI : 0, 0);
          noseTag.userData.disposeGeo = true; group.add(noseTag);
          for (const sd of [-1, 1]) {
            const side = new T.Mesh(new T.PlaneGeometry(0.5, 0.5 / PLATE_ASPECT), pm);
            side.position.set(sd * (hw + 0.016), 1.12, zEnd - sign * 1.75);
            side.rotation.y = sd > 0 ? Math.PI / 2 : -Math.PI / 2;
            side.userData.disposeGeo = true; group.add(side);
          }
        }
      }
      if (S.cabDoorAt && isNose) for (const s of [-1, 1]) {   // the narrow red cab door behind the nose, with its two handrails and a small window
        const zc = zEnd - sign * S.cabDoorAt.d, xo = s * (hw + 0.012);
        B.box('trim', 0.03, 2.1, 1.0, xo, 1.98, zc, '#0a0b0d');
        B.geo('paint', rbox(0.88, 1.98, 0.03, 0.03).rotateY(Math.PI / 2).translate(s * (hw + 0.03), 1.98, zc), C.doorLower);
        B.box('trim', 0.02, 0.5, 0.36, s * (hw + 0.047), 2.5, zc, '#10171c');
        B.box('trim', 0.03, 0.12, 0.05, s * (hw + 0.05), 1.3, zc + sign * -0.3, '#c9ccd0');
        for (const e of [-1, 1]) B.cyl('m', 0.017, 0.017, 1.95, s * (hw + 0.06), 1.98, zc + e * 0.5, '#c9ccd0', null, 8);
      }
      if (S.roofGear && isNose) {   // the grey roof equipment cases right behind the red roof dome
        const g0 = S.roofGear.d0, g1 = S.roofGear.d1, zc = zEnd - sign * (g0 + g1) / 2;
        B.geo('trim', rbox(1.7, 0.36, g1 - g0, 0.12).translate(0, S.ytop + 0.0, zc), '#b6bcc0');
        for (let q = 0; q < 4; q++) B.box('trim', 1.0, 0.03, 0.12, 0, S.ytop + 0.19, zc - (g1 - g0) / 2 + 0.35 + q * ((g1 - g0 - 0.7) / 3), '#4a5056');
      }
      // buffers + screw-coupling hook (buffer-fitted units only). Units without buffers (EMU, double-decker, tram,
      // high-speed) carry no separate coupler box: a floating pilot block under the nose looked detached.
      if (S.buffers) {
        for (const s of [-1, 1]) { B.cyl('m', 0.1, 0.12, 0.42, s * 0.86, S.yb + 0.3, zEnd + sign * (0.18 + apD), '#383b3e', 'z', 10); B.cyl('m', 0.16, 0.16, 0.05, s * 0.86, S.yb + 0.3, zEnd + sign * (0.41 + apD), '#bfc3c6', 'z', 14); }
        if (!apD) { // railcar: hook bolted flush to the nose face (mount plate buried in the cap), shank + hook head
          B.box('trim', 0.24, 0.14, 0.16, 0, S.yb + 0.14, zEnd + sign * 0.02, '#2c2f31');
          B.cyl('m', 0.04, 0.04, 0.3, 0, S.yb + 0.14, zEnd + sign * 0.2, '#2c2f31', 'z', 8);
          B.box('m', 0.09, 0.09, 0.06, 0, S.yb + 0.12, zEnd + sign * 0.36, '#2c2f31');
        }
        if (apD) { // loco: apron (front break), buffer beam, coupler hook, steps + handrails
          const ag = rbox(hw * 2 * sh.sx * 0.97, 1.0, apD * 2, 0.08); if (!front) ag.rotateY(Math.PI); ag.translate(0, S.yb + 0.45, zEnd);
          B.geo('paint', ag, C.nose);
          B.box('trim', hw * 2 * sh.sx * 0.99, 0.2, 0.06, 0, S.yb - 0.02, zEnd + sign * (apD + 0.03), '#202326');
          B.cyl('m', 0.06, 0.06, 0.45, 0, S.yb - 0.02, zEnd + sign * (apD + 0.3), '#2a2d30', 'z', 8);
          B.box('m', 0.08, 0.2, 0.1, 0, S.yb - 0.08, zEnd + sign * (apD + 0.52), '#2a2d30');
          for (const s of [-1, 1]) {
            B.cyl('m', 0.018, 0.018, 1.25, s * (hw * sh.sx * 0.99 - 0.02), S.yb + 0.85, zEnd + sign * (apD + 0.02), '#e3b92c', null, 6);
            B.box('trim', 0.3, 0.04, 0.22, s * (hw * sh.sx * 0.9), S.yb + 0.3, zEnd + sign * (apD + 0.12), '#43484c');
          }
        }
      }
      // mirrors
      if (mid) {
        for (const s of [-1, 1]) {
          const mdist = nz + 0.9, mx = hw * (mdist < nose.len ? noseShapeAt(nose, 1 - mdist / nose.len).sx : 1) + 0.03, my = (sc ? sc.y0 : 2) + 0.55, mz = zEnd - sign * mdist;
          B.box('trim', 0.34, 0.03, 0.03, s * (mx + 0.14), my, mz, '#1b1d20');
          B.geo('trim', (() => { const g = rbox(0.1, 0.26, 0.06, 0.02); g.translate(s * (mx + 0.31), my, mz); return g; })(), '#17191b');
          B.box('metal', 0.012, 0.22, 0.05, s * (mx + 0.31), my, mz + sign * -0.0 + 0.0, '#9fb3bf');
        }
      }
      // wipers (animated): tandem pair, pivots on the lower edge of the glass; the front cab of the first car also gets the rain-drop glass
      const addWipers = (wg, hwW, H, inset, hwGlass) => {
        const Lw = clamp(H * 0.56, 0.45, 0.82), L = Math.min(Lw, hwW * 0.95);
        const xl = -hwW + L + 0.03, xr = Math.min(xl + hwW * 0.95, hwW - inset * 0.6 - 0.07);
        const arm = memo('wiperArm3:' + L.toFixed(2), () => {
          // slim arm (silver-grey spring arm with a kink) carrying a long black blade with a rubber lip, on a round pivot cap with a spindle nut
          const b = makeBuilder();
          b.box('m', L * 0.97, 0.009, 0.008, -L * 0.485, 0, 0.014, '#5d646b');
          b.box('m', L * 0.34, 0.012, 0.01, -L * 0.2, 0, 0.012, '#454b51');
          b.box('m', L * 0.84, 0.02, 0.012, -(0.12 + L * 0.42), 0, 0.024, '#0d0e0f');
          b.box('m', L * 0.84, 0.006, 0.008, -(0.12 + L * 0.42), -0.012, 0.028, '#050506');
          b.cyl('m', 0.024, 0.024, 0.02, 0, 0, 0.01, '#2a2d30', 'z', 14);
          b.cyl('m', 0.01, 0.01, 0.012, 0, 0, 0.022, '#9aa2aa', 'z', 8);
          return mergeInto(b.raw);
        });
        for (const x of [xl, xr]) {
          const p = new T.Group(); p.position.set(x, 0, 0);
          const m = new T.Mesh(arm, mats.metal); m.castShadow = false; p.add(m);
          wg.add(p); wiperPivots.push({ p });
        }
        if (front && isFront && !rainMesh) {
          rainMesh = makeRainGlass(hwGlass, H, inset, L, xl, xr);
          rainMesh.position.z = 0.075; wg.add(rainMesh);
        }
      };
      if (sc && (sc.kind === 'roof' || sc.cabWipers)) { // long sloped roof screen (high-speed nose): the wipers and drops sit on the plane of the cab window (cabFrame), where the driver looks through
        const cf = S.cabFrame || { dz: 0, rake: 0 }, rk = (front ? 1 : -1) * cf.rake, yw = sc.y0 + 0.05;
        const wg = new T.Group();
        wg.position.set(0, yw, zEnd + (front ? cf.dz : -cf.dz) + rk * (yw - S.yb) + sign * 0.02);
        wg.rotation.x = Math.atan(rk);
        if (!front) wg.rotation.y = Math.PI;
        addWipers(wg, sc.hw + 0.05, sc.y1 - sc.y0 - 0.1, 0, sc.hw + 0.07);
        group.add(wg);
      }
      if (sc && sc.kind !== 'roof' && !sc.cabWipers) {
        const wg = new T.Group();
        const yw = sc.y0 + 0.05;
        wg.position.set(0, yw, zEnd + capRake * (yw - S.yb) + sign * 0.03);
        wg.rotation.x = Math.atan(capRake);
        if (!front) wg.rotation.y = Math.PI;
        addWipers(wg, sc.hw - 0.1, sc.y1 - sc.y0 - 0.08, tIn, sc.hw - 0.03);
        if (S.tram) cabPart(wg); else group.add(wg);
      }
    };
    buildNose(true); buildNose(false);
    faceFrameMesh = faceFrameB.bake(mats, { noShadow: true });
    if (faceFrameMesh) { faceFrameMesh.userData.disposeGeo = true; if (Array.isArray(faceFrameMesh.material)) faceFrameMesh.userData.mat0 = faceFrameMesh.material; group.add(faceFrameMesh); paintMeshes.push(faceFrameMesh); }   // a paint mesh: ghosted in the cab view
    /* body-colour sweeps on the nose sides (the TGV inOui line rising up the power car): S.sweeps = [{ pts: [[d, y], ...] (distance from the tip, height), w, color: 'accent' | hex }] as flat ribbons 12 mm off the hull */
    if ((S.sweeps || S.carbon) && (noseF || noseR)) {
      const sweepB = makeBuilder();
      const zPow = nose.zPow || 1;
      for (const sw of S.sweeps || []) {
        const col = sw.color === 'accent' ? livery.accent : sw.color === 'stripe' ? livery.stripe : sw.color || livery.accent;
        for (const front of [true, false]) {
          if (front ? !noseF : !noseR) continue;
          const zT = front ? zF : zR, sgn = front ? 1 : -1;
          const P = sw.pts.map(([d, y0]) => {   // d = distance of the ring from the tip, y0 = final height; x follows the real hull ring (wall + roof arc) at that height, z includes the ring's rake
            const u = clamp(1 - d / nose.len, 0, 1), row = noseShapeAt(nose, u), R = ringFor(S, bands, roofC, row, null, null);
            const y = Math.min(y0, R[R.length - 1].y - 0.02);
            let x = R[R.length - 2].x;
            for (let j = 0; j < R.length - 1; j++) { const A = R[j], Bq = R[j + 1]; if (Bq.y > A.y + 1e-6 && y >= A.y - 1e-6 && y <= Bq.y + 1e-6 && A.x > 0) { x = A.x + (Bq.x - A.x) * (y - A.y) / (Bq.y - A.y); break; } }
            return { z: zT + sgn * (d + row.rake * (y - S.yb)), y, x: x + 0.014 };
          });
          for (const side of [-1, 1]) {
            const pos = [];
            for (let i = 0; i < P.length - 1; i++) {
              const a = P[i], b = P[i + 1], hwA = (sw.w || 0.2) * (1 - 0.7 * i / P.length) / 2, hwB = (sw.w || 0.2) * (1 - 0.7 * (i + 1) / P.length) / 2;
              const q = [[a.x * side, a.y - hwA, a.z], [a.x * side, a.y + hwA, a.z], [b.x * side, b.y - hwB, b.z], [b.x * side, b.y + hwB, b.z]];
              for (const t of [[0, 1, 2], [1, 3, 2], [0, 2, 1], [1, 2, 3]]) for (const k of t) pos.push(...q[k]);
            }
            const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
            sweepB.geo('paint', g, col);
          }
        }
      }
      /* S.carbon = { low: [[d, y], ...], h, d0, color }: a sharp-edged band ABOVE the line `low` (a ribbon on the hull rows themselves, so its edges are exact curves, not vertex blends): it grows from nothing at d0 to height h over 1.3 m
         and runs back to the end of the nose (the TGV carbon-grey band from the windscreen corner back along the side) */
      if (S.carbon) {
        const C0 = S.carbon, colC = C0.color || '#1c2128';
        const lowAt = (d) => { const L = C0.low; if (d <= L[0][0]) return L[0][1]; for (let k = 0; k < L.length - 1; k++) if (d <= L[k + 1][0]) return L[k][1] + (L[k + 1][1] - L[k][1]) * (d - L[k][0]) / (L[k + 1][0] - L[k][0]); return L[L.length - 1][1]; };
        const hullPt = (d, y0, off) => {
          const u = clamp(1 - d / nose.len, 0, 1), row = noseShapeAt(nose, u), R = ringFor(S, bands, roofC, row, null, null);
          const y = Math.min(y0, R[R.length - 1].y - 0.03);
          let x = R[R.length - 2].x;
          for (let j = 0; j < R.length - 1; j++) { const A = R[j], Bq = R[j + 1]; if (Bq.y > A.y + 1e-6 && y >= A.y - 1e-6 && y <= Bq.y + 1e-6 && A.x > 0) { x = A.x + (Bq.x - A.x) * (y - A.y) / (Bq.y - A.y); break; } }
          return { y, x: x + off, rake: row.rake };
        };
        for (const front of [true, false]) {
          if (front ? !noseF : !noseR) continue;
          const zT = front ? zF : zR, sgn = front ? 1 : -1, rows = [];
          for (let i = 0; i <= nose.N; i++) { const d = nose.len * Math.pow(i / nose.N, zPow); if (d >= C0.d0 - 1e-6) rows.push(d); }
          if (rows.length < 2) continue;
          const M = 8;   // vertical subdivisions: the strip follows every corner of the hull ring (band edges, roof arc) instead of cutting across it
          const grid = rows.map((d) => {
            const hgt = C0.h * smooth((d - C0.d0) / 1.3), yl = lowAt(d), col = [];
            for (let m = 0; m <= M; m++) { const a = hullPt(d, yl + hgt * m / M, 0.016); col.push({ x: a.x, y: a.y, z: zT + sgn * (d + a.rake * (a.y - S.yb)) }); }
            return col;
          });
          for (const side of [-1, 1]) {
            const pos = [];
            for (let i = 0; i < grid.length - 1; i++) for (let m = 0; m < M; m++) {
              const q = [grid[i][m], grid[i][m + 1], grid[i + 1][m], grid[i + 1][m + 1]].map((v) => [v.x * side, v.y, v.z]);
              for (const t of [[0, 1, 2], [1, 3, 2], [0, 2, 1], [1, 2, 3]]) for (const k of t) pos.push(...q[k]);
            }
            const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
            sweepB.geo('paint', g, colC);
          }
        }
      }
      const sweepMesh = sweepB.bake(mats, { noShadow: true });
      if (sweepMesh) { sweepMesh.userData.disposeGeo = true; group.add(sweepMesh); paintMeshes.push(sweepMesh); }   // a paint mesh: ghosted in the cab view like the hull
    }
    /* S.patches: black / glass areas painted ON the hull of a modelled nose, as ribbons that follow the hull rows (their edges are exact curves, unlike vertex colours, which blur). A patch is
       { d: [d0, d1] (the nose rows in that range) + extra: [d, ...] (rows behind the nose end), a / b: { k: 'y' | 'x', v: [[d, value], ...] } the two edges on the ring of each row as a height (y) or a
       half width on the roof arc (x): a towards the roof centre, b towards the skirt; col: '#hex' or [[d, '#hex'], ...]; fade: { d0, d1, yRef, lo, hi } melts the colour into the wall colours behind the nose }.
       Mirrored to both sides, one merged paint mesh per end car. */
    if (S.patches && (noseF || noseR)) {
      const patchB = makeBuilder();
      const fadeTo = (name) => toRGB(named(name));
      for (const P of S.patches) {
        const dRows = [];
        for (let i = 0; i <= nose.N; i++) { const d = nose.len * Math.pow(i / nose.N, zPowN); if (P.d && d >= P.d[0] - 1e-6 && d <= P.d[1] + 1e-6) dRows.push(d); }
        for (const d of P.extra || []) dRows.push(d);
        dRows.sort((x, y) => x - y);
        if (dRows.length < 2) continue;
        const M = P.M || 14, off = P.off || 0.016;
        for (const front of [true, false]) {
          if (front ? !noseF : !noseR) continue;
          const zT = front ? zF : zR, sgn = front ? 1 : -1;
          const grid = dRows.map((d) => {
            const ring = ringAtD(d), sa = sOf(ring.pts, P.a.k, keyAt(P.a.v, d)), sb0 = sOf(ring.pts, P.b.k, keyAt(P.b.v, d)), sb = Math.max(sb0, sa + 1e-3), base = colAt(P.col, d), col = [];
            const tf = P.fade ? smooth((d - P.fade.d0) / (P.fade.d1 - P.fade.d0)) : 0;
            for (let m = 0; m <= M; m++) {
              const q = onRing(ring.pts, lerp(sa, sb, m / M)), c = base.slice();
              if (tf > 0) { const tgt = fadeTo(q.y < P.fade.yRef ? P.fade.lo : P.fade.hi); for (let ch = 0; ch < 3; ch++) c[ch] = lerp(c[ch], tgt[ch], tf); }
              col.push({ c0: Math.abs(q.x) < 1e-6, x: q.x + q.nx * off, y: q.y + q.ny * off, z: zT + sgn * (d + ring.row.rake * (q.y - S.yb)), nx: q.nx, ny: q.ny, c });
            }
            return col;
          });
          for (const side of [-1, 1]) {
            const K = grid.length, pos = new Float32Array(K * (M + 1) * 3), colr = new Float32Array(K * (M + 1) * 3), idx = [];
            grid.forEach((col, r) => col.forEach((v, m) => { const o = (r * (M + 1) + m) * 3; pos[o] = v.c0 ? -side * 0.004 : v.x * side; pos[o + 1] = v.y; pos[o + 2] = v.z; colr[o] = v.c[0]; colr[o + 1] = v.c[1]; colr[o + 2] = v.c[2]; }));
            for (let r = 0; r < K - 1; r++) for (let m = 0; m < M; m++) { const a = r * (M + 1) + m, b = a + 1, c = a + M + 1, e = c + 1; idx.push(a, b, c, b, e, c); }
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
            const nrm = g.attributes.normal;
            for (let r = 0; r < K; r++) { const o = r * (M + 1); if (grid[r][0].c0) { const l = Math.hypot(0, nrm.getY(o), nrm.getZ(o)) || 1; nrm.setXYZ(o, 0, nrm.getY(o) / l, nrm.getZ(o) / l); } }   // the two mirrored halves meet at the roof centre: the same normal on both, or a dark line shows
            const n0 = g.attributes.normal, v0 = grid[0][0];
            if (n0.getX(0) * side * v0.nx + n0.getY(0) * v0.ny < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
            patchB.geo('paint', g, null);
          }
        }
      }
      const patchMesh = patchB.bake(mats, { noShadow: true });
      if (patchMesh) { patchMesh.userData.disposeGeo = true; group.add(patchMesh); paintMeshes.push(patchMesh); }
    }
    const mkBeam = (apexes, mat, tint, name) => {
      if (!apexes.length) return null;
      const m = new T.Mesh(beamGeometry(apexes, tint), mat); m.frustumCulled = false; m.visible = false; m.renderOrder = 3; m.name = name; m.userData.disposeGeo = true;
      group.add(m); return m;
    };
    const beamHeadMesh = mkBeam(headApex, mats.beamHead, [1, 0.93, 0.78], 'beam-head'), beamTailMesh = mkBeam(tailApex, mats.beamTail, [1, 0.12, 0.06], 'beam-tail');

    // sliding/pillar details at the saloon: end bulkhead cab wall
    const cabWall = (front) => {
      const sign = front ? -1 : 1, zEnd = front ? zF : zR, d = 2.75;
      const dd = d + nz, sxw = dd < nose.len ? noseShapeAt(nose, 1 - dd / nose.len).sx : 1;
      const wallTop = S.cabWallFull ? S.ytop - 0.5 : S.head + 0.3;   // modern double-deck cabs: the dark bulkhead reaches the roof (the upper deck must not show through the windscreen)
      const g = new T.PlaneGeometry(S.W * (S.cabWallFull ? 0.8 : 0.95) * sxw, wallTop - cabFloorY); g.translate(0, (wallTop + cabFloorY) / 2, zEnd - sign * (d + nz));
      return g;
    };
    const cabWallCol = S.tram ? '#2b3138' : S.cabWallCol || '#b9b6ac';
    if (noseF) B.geo('floor', cabWall(true), cabWallCol);
    if (noseR) B.geo('floor', cabWall(false), cabWallCol);

    // ----- floors (cab + saloon), seats, lamps
    const wallA = noseF ? zF + 2.75 : zF + 0.3, wallB = noseR ? zR - 2.75 : zR - 0.3;
    const fl = (y, za, zb, w, col) => B.box('floor', w, 0.06, zb - za, 0, y, (za + zb) / 2, col);
    const cabFloorW = hw * 2 * noseShapeAt(nose, Math.max(0, 1 - (1.8 + nz) / nose.len)).sx * 0.9;
    const floorStart = nose.rake * (cabFloorY - S.yb) + 0.14, capW = hw * 2 * nose.capSx * 0.9;
    if (S.tram && noseF) cabB.box('floor', capW, 0.06, 1.2 - floorStart, 0, cabFloorY, zF + (floorStart + 1.2) / 2, '#3a3d40');
    if (noseF) { if (!nz && !S.tram) fl(cabFloorY, zF + floorStart, zF + 1.2, capW, '#3a3d40'); fl(cabFloorY, zF + (nz || 1.2), zF + nz + 2.75, cabFloorW, '#3a3d40'); }
    if (noseR) { if (!nz && !S.tram) fl(cabFloorY, zR - 1.2, zR - floorStart, capW, '#3a3d40'); fl(cabFloorY, zR - nz - 2.75, zR - (nz || 1.2), cabFloorW, '#3a3d40'); }
    if (hasWin) {
      const fa = noseF ? zF + 2.75 : zF + 0.05, fb = noseR ? zR - 2.75 : zR - 0.05;
      if (fb > fa) fl(S.double ? S.floor - 0.05 : S.floor, fa, fb, hw * 2 - 0.1, '#a2a7ad');
    }
    // ----- saloon interior (seats, tables, luggage racks, poles, glass screens, lit ceiling)
    let seatInst = null, tramInterior = null;
    if (hasWin && mid) {
      const places = [], tables = [], tramPoles = [];
      const zStart = wzA + 0.45, zEnd = wzB - 0.45;
      const decks = S.double ? [S.floor - 0.05, 2.45] : [S.floor];
      const nearDoor = (z, m) => carDoors.some((dz) => Math.abs(z - dz) < S.doorW / 2 + m);
      const pitch = hi ? 0.9 : 1.8;
      const bayLayout = !!(S.tables && hi);
      for (const fy of decks) {
        if (S.tram) {
          // Luxtram saloon: mostly 2+2 transverse seats (pairs back to back), a few longitudinal ones beside the cab bulkhead, wide standing areas at the doors
          const xsT = [-0.93, -0.47, 0.47, 0.93], pitchT = 0.95;
          const z0 = zStart + (noseF ? 1.0 : 0.3), z1 = zEnd - (noseR ? 1.0 : 0.3);
          let bay = 0;
          for (let z = z0; z < z1; z += pitchT) {
            if (nearDoor(z, 0.52)) continue;
            const yaw = bay % 2 === 0 ? 0 : Math.PI;
            for (const x of xsT) places.push([x, fy + 0.03, z, yaw]);
            if (bay % 2 === 0) tramPoles.push([0.27, z + pitchT / 2], [-0.27, z + pitchT / 2]);
            bay++;
          }
          if (noseF) for (const sd of [-1, 1]) places.push([sd * (hw - 0.3), fy + 0.03, zStart + 0.3, sd > 0 ? Math.PI / 2 : -Math.PI / 2]);
          if (noseR) for (const sd of [-1, 1]) places.push([sd * (hw - 0.3), fy + 0.03, zEnd - 0.3, sd > 0 ? Math.PI / 2 : -Math.PI / 2]);
        } else if (bayLayout) {
          for (let z = zStart; z < zEnd - 1.6; z += 2.5) {
            if (nearDoor(z, 0.5) || nearDoor(z + 1.5, 0.5)) continue;
            for (const x of [-1.0, -0.52, 0.52, 1.0]) if (Math.abs(x) < hw - 0.28) { places.push([x, fy + 0.03, z, Math.PI]); places.push([x, fy + 0.03, z + 1.5, 0]); }
            for (const sd of [-1, 1]) tables.push([sd * 0.76, fy + 0.73, z + 0.75]);
          }
        } else {
          for (let z = zStart; z < zEnd; z += pitch) {
            if (nearDoor(z, 0.35)) continue;
            const dirn = z < (wzA + wzB) / 2 ? 0 : Math.PI;
            for (const x of [-1.0, -0.52, 0.52, 1.0]) if (Math.abs(x) < hw - 0.28) places.push([x, fy + 0.03, z, dirn]);
          }
        }
      }
      /* the upper deck floor starts behind the sloped nose: with a long nose its slab would hang right above the driver's head (the dark slab in the cab view) */
      if (S.double) fl(2.47, noseF ? Math.max(wallA, zF + nz + 2.85) : wallA, noseR ? Math.min(wallB, zR - nz - 2.85) : wallB, hw * 2 - 0.12, '#a9aeb2');
      seatInst = new T.InstancedMesh(S.tram ? seatGeoTram() : seatGeo(), mats.seat, Math.max(1, places.length));
      const m4 = new T.Matrix4(), q = new T.Quaternion(), sc3 = new T.Vector3(1, 1, 1), colr = new T.Color(), up = new T.Vector3(0, 1, 0);
      const baseFab = (lum(livery.accent) < 0.6 && lum(livery.accent) > 0.04) ? livery.accent : SEAT_COL[model] || '#2d6aa6';
      const fabrics = [baseFab, new T.Color(baseFab).offsetHSL(0, -0.05, 0.08).getStyle(), new T.Color(baseFab).offsetHSL(0, 0, -0.07).getStyle()];
      places.forEach((p, i) => {
        q.setFromAxisAngle(up, p[3]);
        m4.compose(new T.Vector3(p[0], p[1], p[2]), q, sc3); seatInst.setMatrixAt(i, m4);
        if (S.tram) colr.set('#ffffff'); else colr.set(fabrics[(i + idx) % 7 === 0 ? 2 : (i % 3 === 0 ? 1 : 0)]);
        seatInst.setColorAt(i, colr);
      });
      seatInst.count = places.length; seatInst.castShadow = false; seatInst.frustumCulled = false;
      group.add(seatInst);
      for (const t of tables) { B.box('trim', 0.8, 0.035, 0.52, t[0], t[1], t[2], '#c9bda4'); B.box('metal', 0.05, 0.7, 0.05, t[0] + (t[0] > 0 ? 0.2 : -0.2), t[1] - 0.36, t[2], '#9aa0a5'); }
      // aisle runner + lighter floor
      for (const fy of decks) {   // aisle runner; on the upper deck it starts behind the cab bulkhead (it would hang above the driver's head)
        const upper = S.double && fy > 2;
        const a0 = upper && noseF ? Math.max(wzA, zF + nz + 2.85) : wzA, b0 = upper && noseR ? Math.min(wzB, zR - nz - 2.85) : wzB;
        if (b0 - a0 > 1) B.box('floor', 0.6, 0.062, b0 - a0, 0, fy + 0.002, (a0 + b0) / 2, '#7d8da2');
      }
      // luggage racks (single-level cars)
      if (!S.double && !S.tram) {
        const ry = S.floor + (S.tram ? 1.55 : 1.62), segs = [];
        let a0 = wzA + 0.1;
        for (const dz of [...carDoors].sort((p, q2) => p - q2)) { if (dz - S.doorW / 2 - 0.3 > a0) segs.push([a0, dz - S.doorW / 2 - 0.3]); a0 = dz + S.doorW / 2 + 0.3; }
        if (wzB - 0.1 > a0) segs.push([a0, wzB - 0.1]);
        for (const [za, zb] of segs) for (const sd of [-1, 1]) {
          B.box('metal', 0.03, 0.03, zb - za, sd * (hw - 0.1), ry, (za + zb) / 2, '#c9ccd0');
          B.box('trim', 0.34, 0.02, zb - za, sd * (hw - 0.3), ry - 0.12, (za + zb) / 2, '#59606a');
          B.box('trim', 0.34, 0.015, zb - za, sd * (hw - 0.3), ry - 0.045, (za + zb) / 2, '#b9c3cc');
          for (let z = za + 0.2; z < zb; z += 1.4) B.box('metal', 0.03, 0.1, 0.03, sd * (hw - 0.15), ry - 0.07, z, '#aab0b6');
        }
      }
      // vestibule: chrome poles + glass screens at each door
      for (const dz of carDoors) for (const e of [-1, 1]) {
        const zz = dz + e * (S.doorW / 2 + 0.18);
        if (S.tram && (zz < wzA + 0.1 || zz > wzB - 0.1)) continue;                      // (a door right beside the gangway: its portal is there)
        for (const sd of [-1, 1]) {
          B.cyl(S.tram ? 'steel' : 'metal', 0.022, 0.022, S.head - S.floor + 0.05, sd * 0.62, (S.floor + S.head) / 2, zz, '#dfe2e5', null, 8);
          glassB.box('glass', hw - 0.55, 1.75, 0.02, sd * ((hw - 0.05 + 0.6) / 2), S.floor + 1.0, zz + e * 0.1);
          B.box(S.tram ? 'steel' : 'metal', hw - 0.55, 0.03, 0.03, sd * ((hw - 0.05 + 0.6) / 2), S.floor + 1.9, zz + e * 0.1, '#d9dee2');
        }
      }
      if (S.tram) {
        // stainless poles and rails (the photos of the Luxtram saloon show stainless steel, not painted ones), overhead rails with hanging grips, passenger info screens, the gangway arch
        const fl0 = S.floor, hd = S.head, steelC = '#d9dee2', ry = hd - 0.17, holds = [], screens = [];
        const ceilY = hd + 0.05;   // the flat saloon ceiling of the passenger view
        for (const [px, pz] of tramPoles) B.cyl('steel', 0.017, 0.017, ceilY - fl0, px, (fl0 + ceilY) / 2, pz, steelC, null, 8);
        for (const sd of [-1, 1]) {
          B.cyl('steel', 0.015, 0.015, zEnd - zStart, sd * 0.5, ry, (zStart + zEnd) / 2, steelC, 'z', 8);
          for (let z = zStart + 0.35; z < zEnd - 0.2; z += 0.95) {
            if (nearDoor(z, 0.0) || Math.abs(z - (wzA + 0.4)) < 0.9 || Math.abs(z - (wzB - 0.5)) < 0.9 || carDoors.some((dz) => Math.abs(z - (dz + 1.0)) < 0.9)) continue;   // none right in front of the lens of a saloon camera viewpoint
            B.cyl('steel', 0.009, 0.009, 0.14, sd * 0.5, ry - 0.07, z, steelC, null, 6);
            B.cyl('steel', 0.011, 0.011, 0.15, sd * 0.5, ry - 0.145, z, steelC, 'z', 6);
          }
        }
        for (const dz of carDoors) for (const e of [-1, 1]) {
          if (dz + e * (S.doorW / 2 + 0.6) < wzA || dz + e * (S.doorW / 2 + 0.6) > wzB) continue;
          for (const sd of [-1, 1]) holds.push([sd * 0.40, dz + e * (S.doorW / 2 + 0.48), sd * 0.62, dz + e * (S.doorW / 2 + 0.18)]);   // the person stands 0.37 m from the pole: the bent right arm reaches it at chest height
        }
        for (const dz of carDoors) {
          const zc = dz + (dz < (wzA + wzB) / 2 ? 1 : -1) * (S.doorW / 2 + 0.95);
          B.box('trim', 0.52, 0.31, 0.07, 0, hd - 0.38, zc, '#d8dcdf');                       // ceiling screen housing
          B.cyl('steel', 0.012, 0.012, ceilY - (hd - 0.225), 0, (ceilY + hd - 0.225) / 2, zc, steelC, null, 6);
          screens.push([zc, hd - 0.38]);
        }
        // the gangway arch (teal, like the articulation modules of the real tram) at every end that opens into another car
        const arch = (zz, dirn) => {
          if (Math.abs(zz) < 0.01) return;
          for (const sd of [-1, 1]) B.box('trim', 0.12, hd - fl0, 0.1, sd * 0.66, (fl0 + hd) / 2, zz, '#3fb0b4');
          B.box('trim', 1.44, 0.12, 0.1, 0, hd - 0.06, zz, '#3fb0b4');
          B.cyl('floor', 0.66, 0.66, 0.012, 0, fl0 + 0.032, zz + dirn * 0.25, '#4a4d52', null, 28);   // the turntable plate over the articulation
        };
        if (!noseF) arch(wzA - 0.1, 1);
        if (!noseR) arch(wzB + 0.1, -1);
        tramInterior = { floorY: fl0, head: hd, hw, zA: wzA, zB: wzB, doors: carDoors.slice(), doorW: S.doorW, seats: places.map((q) => ({ x: q[0], z: q[2], yaw: q[3] })), holds, screens, length: L };
      }
    }
    // ceiling light strips (lit)
    let lampMesh = null;   // tram: the strips under the window header, replaced by the ones of the flat ceiling in the passenger view
    if (hasWin && mid) {
      const ly = S.double ? S.head - 0.04 : S.head - 0.02, len = Math.max(1, wzB - wzA), zc = (wzA + wzB) / 2;
      if (S.tram) {
        const lampB = makeBuilder();
        for (const x of [-0.75, 0.75]) lampB.box('lamp', 0.2, 0.03, len, x, ly, zc, '#ffffff');
        lampMesh = lampB.bake(mats, { noShadow: true }); lampMesh.userData.disposeGeo = true; group.add(lampMesh);
      } else
      for (const x of [-0.75, 0.75]) B.box('lamp', 0.2, 0.03, len, x, ly, zc, '#ffffff');
      if (S.double) for (const x of [-0.75, 0.75]) B.box('lamp', 0.2, 0.03, len, x, 3.72, zc, '#ffffff');
    }

    /* ----- Luxtram saloon shell (the passenger view, key 5): a complete lining for EVERY car section, end cars included. Walls with window sills, headers and cream mullions around the
       tinted glass, a flat ceiling with light and vent strips, door jambs with the release buttons, teal gangway portals, the bulkhead of the cab, and the raised wheel-arch housings over the
       bogies (the bogies themselves are hidden in this view). It sits inside the hull (|x| < hw) and is only shown from inside (setInteriorView), so the outside is exactly as before. */
    let shellMesh = null;
    if (S.tram && hasWin && mid) {
      const SB = makeBuilder();
      const fl0 = S.floor, ceil = S.head + 0.05, xin = hw - 0.012;
      const za = noseF ? zF + 2.75 : zF + 0.02, zb = noseR ? zR - 2.75 : zR - 0.02, zc = (za + zb) / 2, len = zb - za;
      const CREAM = '#e9e6dc', CREAM2 = '#dedbcf', GREY = '#4a5057', DGREY = '#3a3e45', TEAL = '#5db5ae', DW = S.doorW;
      const sh = (w, h, d, x, y, z, col) => SB.box('sh', w, h, d, x, y, z, col);
      const dk = (w, h, d, x, y, z, col) => SB.box('floor', w, h, d, x, y, z, col);   // dark parts: no glow, so they stay dark like the floor
      // ceiling: flat panel, vent grilles at the sides, cyan edge lights, the two light strips
      SB.box('lit', xin * 2, 0.02, len, 0, ceil + 0.01, zc, '#d2cfc4');   // unlit: the underside of the ceiling would stay dark in the sun
      for (const sd of [-1, 1]) {
        sh(0.26, 0.012, len, sd * 1.03, ceil - 0.004, zc, '#8f979d');
        SB.box('lit', 0.014, 0.01, len, sd * 0.595, ceil - 0.003, zc, '#5fdcff');
        SB.box('lamp', 0.2, 0.024, len, sd * 0.75, ceil - 0.011, zc, '#ffffff');
      }
      // floor: a dark rubber skin over the light slab (the outside view still sees the slab's edge), a lighter strip in the aisle
      dk(hw * 2 - 0.1, 0.004, len, 0, fl0 + 0.0356, zc, '#3f444c'); dk(0.6, 0.002, len, 0, fl0 + 0.0376, zc, '#4a505a');
      // window zone minus the doorways
      const spans = []; let a0 = wzA;
      for (const dz of [...carDoors].sort((p, q) => p - q)) { const e0 = dz - DW / 2 - 0.12; if (e0 > a0) spans.push([a0, e0]); a0 = dz + DW / 2 + 0.12; }
      if (wzB > a0) spans.push([a0, wzB]);
      for (const sd of [-1, 1]) {
        dk(0.04, 0.12, len, sd * (xin - 0.02), fl0 + 0.09, zc, GREY);                                   // skirting
        for (const [z0, z1] of spans) {
          sh(0.09, 0.035, z1 - z0, sd * (xin - 0.045), S.sill - 0.0025, (z0 + z1) / 2, CREAM);          // window sill
          sh(0.09, 0.06, z1 - z0, sd * (xin - 0.045), S.head - 0.03, (z0 + z1) / 2, CREAM);             // header
        }
      }
      // the wall between the windows of the skin
      const panes = LT.OPENINGS[K.module].windows.map(([a, b]) => [skinZ(a), skinZ(b)].sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
      for (const [s0, s1] of spans) {
        let a = s0;
        for (const [p0, p1] of [...panes.filter(([p, q]) => q > s0 && p < s1), [s1, s1]]) {
          if (p0 - a > 0.02) for (const sd of [-1, 1]) sh(0.06, S.head - S.sill, p0 - a, sd * (xin - 0.04), (S.sill + S.head) / 2, (a + p0) / 2, CREAM);
          a = p1;
        }
      }
      // doorways: jambs, header cassette, release buttons, grab rails, the yellow threshold edge
      for (const dz of carDoors) for (const sd of [-1, 1]) {
        const xj = sd * (xin - 0.055);
        sh(0.11, ceil - 2.28, DW + 0.3, xj, (2.28 + ceil) / 2, dz, CREAM2);                              // header cassette over the leaves
        for (const e of [-1, 1]) {
          const zj = dz + e * (DW / 2 + 0.075);
          sh(0.11, ceil - fl0, 0.11, xj, (fl0 + ceil) / 2, zj, CREAM2);                                  // jamb column
          sh(0.016, 0.2, 0.09, sd * (xin - 0.118), 1.3, zj, '#2b2f34');                                  // release panel
          SB.cyl('lit', 0.022, 0.022, 0.012, sd * (xin - 0.128), 1.34, zj, '#47d36b', 'x', 12);
          SB.cyl('lit', 0.012, 0.012, 0.012, sd * (xin - 0.128), 1.25, zj, '#ff8a2a', 'x', 8);
          const zr = dz + e * (DW / 2 + 0.24);                                                              // stainless grab rail beside the jamb, held off it by two stubs
          SB.cyl('steel', 0.016, 0.016, 1.0, sd * (xin - 0.08), 1.35, zr, '#d9dee2', null, 8);
          for (const yy of [0.88, 1.82]) SB.cyl('steel', 0.011, 0.011, 0.11, sd * (xin - 0.08), yy, dz + e * (DW / 2 + 0.185), '#d9dee2', 'z', 6);
        }
        SB.box('lit', 0.05, 0.006, DW - 0.02, sd * (hw - 0.14), 0.458, dz, '#e8c52e');                  // yellow threshold edge
      }
      // wheel arches: low raised areas over the bogies (the real cars have them there, the transverse seats sit on them)
      const arch = [];
      for (const bz of bogieZs) {
        const z0 = Math.max(za, bz - (S.wb / 2 + 0.55)), z1 = Math.min(zb, bz + (S.wb / 2 + 0.55));
        if (z1 - z0 < 0.2) continue;
        arch.push([z0, z1]);
        for (const sd of [-1, 1]) {
          dk(xin - 0.5 - 0.02, 0.09, z1 - z0, sd * (0.5 + (xin - 0.5 - 0.02) / 2), fl0 + 0.03 + 0.045, (z0 + z1) / 2, DGREY);
          SB.box('lit', 0.03, 0.006, z1 - z0, sd * 0.515, fl0 + 0.123, (z0 + z1) / 2, '#d9b92a');   // yellow nosing on the aisle edge
        }
      }
      // gangway portals (teal) at the ends that open into the next car; bulkhead details at the cab ends
      const portal = (zz) => {
        for (const sd of [-1, 1]) sh(xin - 0.62, ceil - fl0, 0.112, sd * (0.62 + (xin - 0.62) / 2), (fl0 + ceil) / 2, zz, TEAL);
        sh(1.24, ceil - 2.4, 0.112, 0, (2.4 + ceil) / 2, zz, TEAL);
        for (const sd of [-1, 1]) SB.box('rubber', 0.05, 1.9, 0.12, sd * 0.605, fl0 + 0.95 + 0.03, zz, '#141517');   // black bellows edge
      };
      if (!noseF) portal(wzA - 0.1);
      if (!noseR) portal(wzB + 0.1);
      const bulk = (front) => {
        const zw = front ? za : zb, sgn = front ? 1 : -1;
        for (const sd of [-1, 1]) dk(0.07, ceil - fl0, 0.08, sd * (xin - 0.035), (fl0 + ceil) / 2, zw + sgn * 0.0, '#2b3138');
        dk(xin * 2, cabFloorY + 0.04 - fl0, 0.06, 0, (fl0 + cabFloorY + 0.04) / 2, zw + sgn * 0.03, '#2b3138');   // closes the step up to the cab floor (the partition itself starts at the cab floor)
        const zf = zw + sgn * 0.012;
        sh(0.9, 0.03, 0.012, 0, fl0 + 0.03 + 1.0, zf, '#9aa0a6'); sh(0.9, 0.03, 0.012, 0, fl0 + 0.03 + 1.95, zf, '#9aa0a6');
        for (const sd of [-1, 1]) sh(0.03, 0.95, 0.012, sd * 0.45, fl0 + 0.03 + 1.45 - 0.02, zf, '#9aa0a6');
        sh(0.62, 0.55, 0.01, 0, fl0 + 1.6, zf, '#10161b');                                                  // dark glass of the cab door
        SB.cyl('steel', 0.013, 0.013, 0.2, 0.32, fl0 + 1.15, zf + sgn * 0.02, '#d4d8db', 'y', 8);
      };
      if (noseF) bulk(true);
      if (noseR) bulk(false);
      shellMesh = SB.bake(mats, { noShadow: true });
      if (shellMesh) { shellMesh.userData.disposeGeo = true; shellMesh.visible = false; shellMesh.name = 'saloon-shell'; group.add(shellMesh); }
    }

    // ----- roof equipment
    const yt = S.ytop;
    const roofBox = (w, h, d, x, y, z, col) => { const g = rbox(w, h, d, 0.06); g.rotateX(0); g.translate(x, y, z); B.geo('trim', g, col); };
    const panto = [];
    const smokeSpots = [];
    if (K.diesel || S.diesel) {
      for (const z of [-L * 0.28, L * 0.1]) { // exhaust stacks: flange, pipe, collar, angled rain cap, soot ring
        B.cyl('trim', 0.14, 0.14, 0.1, 0.0, yt + 0.05, z, '#3a3e42', null, 14);
        B.cyl('trim', 0.095, 0.095, 0.72, 0.0, yt + 0.42, z, '#25292c', null, 14);
        B.cyl('trim', 0.12, 0.12, 0.06, 0.0, yt + 0.55, z, '#5b6064', null, 14);
        B.cyl('trim', 0.12, 0.12, 0.05, 0.0, yt + 0.8, z, '#5b6064', null, 14);
        const cap = new T.CylinderGeometry(0.17, 0.17, 0.025, 14); cap.rotateX(-0.35); cap.translate(0, yt + 0.94, z - 0.03); B.geo('trim', cap, '#2f3336');
        const ring = new T.TorusGeometry(0.1, 0.012, 5, 14); ring.rotateX(Math.PI / 2); ring.translate(0, yt + 0.79, z); B.geo('trim', ring, '#0e0f10');
        smokeSpots.push({ x: 0, y: yt + 0.85, z });
      }
      roofBox(1.5, 0.4, 2.4, 0, yt + 0.08, L * 0.3, '#8d9396'); // radiator / cooling pack
      for (const sd of [-1, 1]) for (let q = 0; q < 6; q++) B.box('trim', 0.03, 0.024, 2.1, sd * 0.76, yt + 0.0 + q * 0.055, L * 0.3, '#2d3134');
      B.cyl('trim', 0.55, 0.55, 0.05, 0, yt + 0.3, L * 0.3, '#1b1e20', null, 20);
      B.box('trim', 1.0, 0.03, 0.06, 0, yt + 0.34, L * 0.3, '#6f757a'); B.box('trim', 0.06, 0.03, 1.0, 0, yt + 0.34, L * 0.3, '#6f757a');
    } else if (!K.pcar && !K.loco && !S.tram) {
      const nAC = S.tram ? 2 : 2;
      for (let a = 0; a < nAC; a++) {
        const z = (a - (nAC - 1) / 2) * (L * 0.34) + (K.panto ? -1.2 : 0) + (K.front ? 1.0 : 0) - (K.rear ? 1.0 : 0);
        if (K.panto && a === 0) continue;
        roofBox(S.tram ? 1.5 : 1.7, S.tram ? 0.16 : 0.34, S.tram ? 2.6 : 2.6, 0, S.tram ? yt + 0.02 : yt + 0.04, z, S.tram ? C.roof : '#c3c8cb');
        B.box('trim', S.tram ? 0.9 : 1.3, 0.02, 0.5, 0, S.tram ? yt + 0.1 : yt + 0.23, z + 0.5, '#2e3337');
        B.box('trim', S.tram ? 0.9 : 1.3, 0.02, 0.5, 0, S.tram ? yt + 0.1 : yt + 0.23, z - 0.5, '#2e3337');
      }
    }
    if (K.loco) {
      for (const z of [-7.0, -1.6, 1.6, 7.0]) { roofBox(1.5, 0.42, 1.9, 0, yt - 0.02, z, '#aab0b4'); B.box('trim', 1.1, 0.02, 0.5, 0, yt + 0.2, z, '#2c3135'); }
      for (const z of [-5.2, 5.2]) roofBox(0.5, 0.25, 0.9, 0.0, yt + 0.0, z, '#8f959a');
    } else if (K.pcar) {
      roofBox(1.4, 0.4, 3.2, 0, yt - 0.02, -0.5, '#bfc4c7');
    }
    if (K.panto) {
      for (const pz of K.panto) {
        if (!S.tram) B.cyl('trim', 0.12, 0.12, 0.32, 0.0, yt + 0.1, pz + (K.loco ? 0 : 1.5), '#cfc7b4', null, 10);
        if (!K.loco && !S.tram) roofBox(0.6, 0.45, 1.1, 0, yt + 0.03, pz + 2.5 * Math.sign(pz) * (K.pcar ? 1 : 1), '#9aa0a4');
        const pg = buildPanto(S.tram ? { ...S, ytop: S.pantoY } : S, mats, quality);
        pg.group.position.set(0, S.pantoY || yt, pz);
        group.add(pg.group); panto.push(pg);
      }
    }
    // roof antennas & vents
    if (mid && !S.tram) { B.box('trim', 0.04, 0.1, 0.45, 0.5, yt + 0.02, -L * 0.12 - 0.5, '#1b1e20'); B.box('trim', 0.04, 0.1, 0.45, -0.5, yt + 0.02, L * 0.36, '#1b1e20'); }
    // cab side doors (loco / power car): outline + small window
    if ((K.loco || K.pcar) && (noseF || noseR)) {
      const zc = noseF ? zF + nz + (K.loco ? nose.len + 1.0 : 1.3) : zR - nz - (K.loco ? nose.len + 1.0 : 1.3);
      const dY0 = cabFloorY - 0.55, dY1 = cabFloorY + 1.85, dW = 0.9;
      for (const sd of [-1, 1]) {
        const x = sd * (hw + 0.012);
        B.box('trim', 0.03, dY1 - dY0, 0.04, x, (dY0 + dY1) / 2, zc - dW / 2, '#14171a'); B.box('trim', 0.03, dY1 - dY0, 0.04, x, (dY0 + dY1) / 2, zc + dW / 2, '#14171a');
        B.box('trim', 0.03, 0.04, dW, x, dY1, zc, '#14171a'); B.box('trim', 0.03, 0.04, dW, x, dY0, zc, '#14171a');
        glassB.box('glass', 0.02, 0.62, dW - 0.2, x + sd * 0.004, cabFloorY + 1.3, zc, '#0c1318');
        B.box('trim', 0.035, 0.03, 0.2, x + sd * 0.01, cabFloorY + 0.7, zc + dW * 0.3, '#c9ccd0');
      }
    }
    // loco sides: grilles + stripes
    if (K.loco || K.pcar) {
      const gx = K.loco ? 6.0 : 6.2;
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        const z = (k - 1) * 3.4 + (K.pcar ? 0 : 0);
        B.box('trim', 0.03, 0.9, 2.2, s * (hw + 0.012), (S.sill + S.head) / 2 - 0.05, z, '#20252a');
        for (let q = 0; q < 7; q++) B.box('trim', 0.035, 0.03, 2.0, s * (hw + 0.018), S.sill + 0.12 + q * 0.12, z, '#3d444b');
      }
    }

    // ----- underframe
    const uf = (w, h, d, x, y, z, col) => { const g = rbox(w, h, d, 0.04); g.translate(x, y, z); B.geo('trim', g, col); };
    if (mid && !S.tram) {
      const bz = K.bogie;
      for (const [x, z, w, d, h] of [[-0.55, 0, 0.9, 3.2, 0.34], [0.6, -1.0, 0.8, 2.4, 0.3], [-0.5, 2.5, 0.6, 1.6, 0.26], [0.5, 3.0, 0.8, 1.2, 0.3]]) {
        const zz = z * (L / 25) * (Math.abs(bz) > 0 ? 1 : 1);
        if (Math.abs(zz) > bz - 1.9 && !K.loco && !K.pcar) continue;
        uf(w, h, d, x, S.yb - h / 2 + 0.03, zz, '#43484c');
      }
      if (!S.tram) B.box('trim', 0.3, 0.1, L * 0.8, 0, S.yb - 0.02, 0, '#1f2224');
    }

    // ----- gangway bellows
    const bellowsHeight = S.tram ? S.ytop - 0.55 - S.yb : S.head + 0.2 - S.floor;
    const bell = (zend, dir) => {
      if (S.tram) {
        const g = halfBellows(S.gap).clone(); if (dir < 0) g.rotateY(Math.PI); g.translate(0, 0, zend); B.geo('rubber', g, null);
        B.box('trim', S.W, 0.24, 0.04, 0, 0.36, zend - dir * 0.02, '#0a0c0e');                 // closes the end of the car below the bellows
        B.box('floor', S.W * 0.62, 0.06, S.gap / 2 + 0.05, 0, S.floor, zend + dir * S.gap / 4, '#33363a');   // walkway across the articulation
        return;
      }
      const w = S.bellowsFull ? S.W * 0.9 : hw * 1.35, h = bellowsHeight, y0 = S.bellowsFull ? S.yb + 0.15 : S.floor - 0.12;
      const len = S.gap / 2 + 0.03;
      const g = bellowsGeo(w, h, y0, len).clone();
      if (dir < 0) { g.scale(1, 1, -1); const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.computeVertexNormals(); }
      g.translate(0, 0, zend);
      B.geo('rubber', g, null);
    };
    if (S.bellows) {
      if (!noseF && (idx > 0 || true)) bell(zF - 0.01, -1);
      if (!noseR) bell(zR + 0.01, 1);
    }
    // buffers at flat ends
    if (S.buffers) {
      for (const z of [zF, zR]) {
        if ((z === zF && noseF) || (z === zR && noseR)) continue;
        const sg = z === zF ? -1 : 1;
        for (const s of [-1, 1]) { B.cyl('m', 0.1, 0.12, 0.38, s * 0.86, S.yb + 0.3, z + sg * 0.19, '#383b3e', 'z', 10); B.cyl('m', 0.16, 0.16, 0.05, s * 0.86, S.yb + 0.3, z + sg * 0.4, '#bfc3c6', 'z', 14); }
      }
    }

    // ----- bogies
    const wsList = [];
    const R = S.wheelR, wb = S.wb;
    const motor = !!(K.loco || K.pcar || def.kind.startsWith('cab') || def.kind === 'rc');
    for (const bz of bogieZs) {
      const bg = new T.Group(); bg.position.set(0, 0, bz); bg.name = 'bogie';
      if (K.shared && bz > 0 && idx < total - 2) { group.add(bg); bogieGroups.push(bg); continue; } // articulated: one bogie between two trailers
      if (!S.tram) {   // rail: frame and both wheelsets are ONE static mesh (the wheels are lathe solids: their spin cannot be seen, so they need no mesh of their own: 3 draws -> 1 per bogie)
        const solid = new T.Mesh(bogieSolidGeo(S, R, wb, motor), mats.metal); solid.castShadow = true; bg.add(solid);
        group.add(bg); bogieGroups.push(bg); continue;
      }
      const frame = new T.Mesh(bogieFrameGeo(S, R, wb, motor), mats.metal); frame.castShadow = true; bg.add(frame);
      for (const z of [-wb / 2, wb / 2]) {
        const w = new T.Mesh(wheelsetGeo(R, motor && z < 0), mats.metal); w.position.set(0, R, z); w.castShadow = true;
        bg.add(w); wsList.push({ mesh: w, R });
      }
      group.add(bg); bogieGroups.push(bg);
    }

    const detail = B.bake(mats);
    if (detail) { detail.userData.disposeGeo = true; group.add(detail); }
    const glassMesh = glassB.bake(mats, { noShadow: true });
    if (glassMesh) { glassMesh.userData.disposeGeo = true; glassMesh.renderOrder = 2; group.add(glassMesh); }

    for (const part of [cabB, cabGlassB]) { const m = part.bake(mats, { noShadow: true }); if (m) { m.userData.disposeGeo = true; m.renderOrder = part === cabGlassB ? 2 : 0; cabPart(m); } }

    // ----- diesel exhaust smoke (medium/high only; hidden until setExhaust > 0)
    let exhaust = null;
    if (smokeSpots.length && mid) { exhaust = buildExhaust(smokeSpots, hi ? 14 : 8); group.add(exhaust); }

    // ----- lights
    return {
      exhaust, ownMats, paintMeshes, cabOnly, fwdLinings, group, length: L + S.gap, body: L, bogieOffset: K.bogie, trackPoints: K.track, doors: doorsOut, bogies: bogieGroups, doorAnim, doorsClosedMesh, wheelsets: wsList, pantos: panto, wipers: wiperPivots,
      interior: tramInterior, saloon: hasWin && mid && !S.tram ? { zA: S.winFromTip && noseF ? wzA - 1.6 : wallA, zB: S.winFromTip && noseR ? wzB + 1.6 : wallB, eyeY: S.double ? 3.72 : S.floor + 1.6 } : null, shell: shellMesh, lampMesh, noseFront: noseF, noseRear: noseR, S, beamHead: beamHeadMesh, beamTail: beamTailMesh, glowHeads, glowTails, lampPos, rain: rainMesh,
    };
  }

  /* ---------------------------------------------------------------- decals */
  let sweepTex = null;
  function sweepTexture() {   // black -> transparent gradient along u (dark at u = 0), soft top and bottom edges
    if (sweepTex) return sweepTex;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(12,14,18,0.92)'); g.addColorStop(0.4, 'rgba(12,14,18,0.6)'); g.addColorStop(1, 'rgba(12,14,18,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 64);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, 64); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.18, 'rgba(0,0,0,1)'); v.addColorStop(0.82, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = v; x.fillRect(0, 0, 256, 64);
    sweepTex = new T.CanvasTexture(cv); sweepTex.colorSpace = T.SRGBColorSpace; sweepTex.userData = { shared: true };
    return sweepTex;
  }
  const decalCache = new Map();
  function decalTexture(numberText, C, S) {
    const key = numberText + C.lower + C.mid + (S && S.tram ? 'T' : '') + (S && S.decal || '') + C.accent;
    if (decalCache.has(key)) return decalCache.get(key);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 164;
    const x = cv.getContext('2d');
    const bg = lum(C.lower) > 0.45 ? '#16202b' : '#f4f1ea';
    x.clearRect(0, 0, 1024, 164);
    if (S && S.tram) { // Luxtram: four-colour dot mark + plain wordmark + unit number, light on the black lower side
      x.textBaseline = 'middle';
      [['#19a9c4', 0, 0], ['#7cc242', 1, 0], ['#d6338a', 0, 1], ['#f28c1e', 1, 1]].forEach(([c, i, j]) => { x.fillStyle = c; x.beginPath(); x.arc(46 + i * 44, 52 + j * 44, 19, 0, Math.PI * 2); x.fill(); });
      x.fillStyle = bg; x.font = '700 84px Helvetica, Arial, sans-serif'; x.fillText('LUXTRAM', 128, 62);
      x.font = '600 36px Helvetica, Arial, sans-serif'; x.fillText(numberText, 700, 62);
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      tex.userData = { shared: true };
      decalCache.set(key, tex);
      return tex;
    }
    if (S && S.decal === 'cfl') { // the CFL wordmark (red italic letters + the three swoosh bars) and the unit number beside it
      const ink = lum(C.lower) > 0.3 && lum(C.lower) < 0.75 ? C.accent : lum(C.lower) >= 0.75 ? C.accent : '#ffffff';
      x.textBaseline = 'middle'; x.fillStyle = ink;
      x.font = 'italic 900 108px Helvetica, Arial, sans-serif'; x.fillText('CFL', 40, 66);
      for (let k = 0; k < 3; k++) { x.save(); x.transform(1, 0, -0.3, 1, 0, 0); x.fillRect(250 + k * 12 + 0, 36 + k * 18, 130 - k * 14, 11); x.restore(); }
      x.fillStyle = lum(C.lower) > 0.45 ? '#16202b' : '#f4f1ea';
      x.font = '700 44px Helvetica, Arial, sans-serif'; x.fillText(numberText, 560, 60);
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      tex.userData = { shared: true };
      decalCache.set(key, tex);
      return tex;
    }
    if (S && S.decal === 'tgv') { // "TGV inOui" in the SNCF TGV inOui style
      x.textBaseline = 'middle';
      x.fillStyle = '#16202b'; x.font = '700 40px Helvetica, Arial, sans-serif'; x.fillText('TGV', 40, 40);
      x.fillStyle = C.accent; x.font = '800 96px Helvetica, Arial, sans-serif'; x.fillText('inOui', 40, 100);
      x.fillStyle = '#16202b'; x.font = '700 40px Helvetica, Arial, sans-serif'; x.fillText(numberText, 560, 60);
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      tex.userData = { shared: true };
      decalCache.set(key, tex);
      return tex;
    }
    x.fillStyle = bg; x.textBaseline = 'middle';
    x.font = 'italic 800 78px Helvetica, Arial, sans-serif'; x.fillText('LUX RAIL', 40, 62);
    x.fillRect(40, 108, 260, 6); x.fillRect(318, 108, 70, 6);
    x.font = '700 40px Helvetica, Arial, sans-serif'; x.fillText(numberText, 560, 52);
    x.font = '600 26px Helvetica, Arial, sans-serif'; x.fillText('www.luxrail.example', 560, 108);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    tex.userData = { shared: true };
    decalCache.set(key, tex);
    return tex;
  }

  const noseNumCache = new Map();
  function noseNumberTexture(num) {   // one tall transparent plane on the nose face: the small CFL wordmark at the top (on the black cowl bar), the big white unit number at the bottom (y 1.25 - 2.25 m, 0.9 m wide)
    const key = String(num);
    if (noseNumCache.has(key)) return noseNumCache.get(key);
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 356;
    const x = cv.getContext('2d');
    x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = 'italic 900 50px Helvetica, Arial, sans-serif'; x.fillText('CFL', 26, 30);
    x.font = '800 84px Helvetica, Arial, sans-serif'; x.fillText(String(num).replace('No ', ''), 6, 318);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.userData = { shared: true };
    noseNumCache.set(key, t); return t;
  }
  const badgeCache = new Map();
  function badgeTexture(num, kind) {
    const bkey = num + (kind || '');
    if (badgeCache.has(bkey)) return badgeCache.get(bkey);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = '#f4f2ea'; x.beginPath(); x.roundRect ? x.roundRect(4, 4, 248, 120, 14) : x.rect(4, 4, 248, 120); x.fill();
    x.fillStyle = '#16202b'; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.font = 'italic 800 52px Helvetica, Arial, sans-serif'; x.fillStyle = kind === 'cfl' ? '#c4202c' : kind === 'tgv' ? '#c2143c' : '#16202b'; x.fillText(kind === 'cfl' ? 'CFL' : kind === 'tgv' ? 'SNCF' : 'LUX RAIL', 128, 42); x.fillStyle = '#16202b';
    x.font = '700 38px Helvetica, Arial, sans-serif'; x.fillText(num.replace('No ', ''), 128, 92);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; badgeCache.set(bkey, t); return t;
  }

  const PLATE_ASPECT = 4;
  let dieselPlateTex = null;
  function dieselPlateTexture() { // enamel "DIESEL" plate (shared canvas texture)
    if (dieselPlateTex) return dieselPlateTex;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const x = cv.getContext('2d');
    x.fillStyle = '#16191b'; x.fillRect(0, 0, 256, 64);
    x.strokeStyle = '#d8d3c0'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 56);
    x.fillStyle = '#f1ecd8'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '800 40px Helvetica, Arial, sans-serif'; x.fillText('DIESEL', 128, 34);
    dieselPlateTex = new T.CanvasTexture(cv); dieselPlateTex.colorSpace = T.SRGBColorSpace; dieselPlateTex.anisotropy = 4;
    return dieselPlateTex;
  }

  /* Exhaust smoke: one Points object per car, animated entirely in the vertex shader (no per-frame JS but a uniform). */
  function buildExhaust(stacks, perStack) {
    const n = stacks.length * perStack, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    stacks.forEach((st, k) => { for (let i = 0; i < perStack; i++) { const o = (k * perStack + i); pos.set([st.x, st.y, st.z], o * 3); seed[o] = (i + (k * 0.37)) / perStack; } });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uPx: { value: 360 } },
      vertexShader: 'uniform float uTime,uLevel,uPx;attribute float aSeed;varying float vA;void main(){float ph=fract(uTime*0.6+aSeed);vec3 p=position;p.y+=ph*(0.9+0.7*uLevel);p.z+=ph*ph*(0.6+2.4*uLevel);p.x+=sin(aSeed*40.0+ph*3.0)*0.1*ph;vA=(1.0-ph)*smoothstep(0.0,0.1,ph)*uLevel*0.6;vec4 mv=modelViewMatrix*vec4(p,1.0);gl_PointSize=(0.22+ph*0.95)*uPx*projectionMatrix[1][1]/max(0.1,-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying float vA;void main(){float d=length(gl_PointCoord-0.5);float a=smoothstep(0.5,0.08,d)*vA;if(a<0.004)discard;gl_FragColor=vec4(vec3(0.34,0.35,0.37),a);}',
    });
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 3; pts.name = 'exhaust';
    const sz = new T.Vector2();
    pts.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(sz); mat.uniforms.uTime.value = performance.now() / 1000; mat.uniforms.uPx.value = sz.y * 0.5; };
    pts.userData.disposeGeo = true;
    return pts;
  }

  /* ---------------------------------------------------------------- pantograph */
  function buildPanto(S, mats, quality) {
    const tram = !!S.tram;
    const a = tram ? 1.35 : 1.15, baseH = 0.32;
    const g = new T.Group();
    const base = memo('pantoBase' + tram, () => {
      const b = makeBuilder();
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('m', 0.07, 0.09, 0.28, sx * 0.55, 0.14, sz * 0.8, '#cfc9b6', null, 8);
      b.box('m', 1.3, 0.06, 0.12, 0, 0.3, -0.8, '#303336'); b.box('m', 1.3, 0.06, 0.12, 0, 0.3, 0.8, '#303336');
      b.box('m', 0.12, 0.06, 1.7, -0.55, 0.3, 0, '#303336'); b.box('m', 0.12, 0.06, 1.7, 0.55, 0.3, 0, '#303336');
      b.cyl('m', 0.05, 0.05, 1.2, 0, 0.36, 0, '#202225', 'x', 8);
      return mergeInto(b.raw);
    });
    const baseMesh = new T.Mesh(base, mats.metal); baseMesh.castShadow = true; g.add(baseMesh);
    const arm = memo('pantoArm' + a, () => {
      const b = makeBuilder();
      b.box('m', 0.07, a, 0.07, 0, a / 2, 0, '#c9ccd0');
      b.box('m', 0.05, a * 0.9, 0.05, 0.12, a * 0.45, 0.02, '#8f9398');
      b.cyl('m', 0.04, 0.04, 0.3, 0, 0, 0, '#202225', 'x', 8);
      return mergeInto(b.raw);
    });
    const head = memo('pantoHead' + tram, () => {
      const b = makeBuilder();
      const hwid = tram ? 1.6 : 1.95;
      b.box('m', hwid, 0.04, 0.1, 0, 0.0, 0, '#404448');
      b.box('m', hwid - 0.1, 0.035, 0.06, 0, 0.035, 0, '#17181a');
      for (const s of [-1, 1]) { b.box('m', 0.28, 0.03, 0.08, s * (hwid / 2 + 0.1), 0.07, 0, '#9ea3a8'); }
      b.box('m', 0.04, 0.12, 0.5, 0, 0.0, -0.1, '#a6aab0');
      return mergeInto(b.raw);
    });
    const lower = new T.Group(); lower.position.set(0, baseH, 0);
    lower.add(new T.Mesh(arm, mats.metal));
    const upper = new T.Group(); upper.position.set(0, a, 0);
    upper.add(new T.Mesh(arm, mats.metal));
    const headMesh = new T.Mesh(head, mats.metal); headMesh.position.set(0, a, 0);
    upper.add(headMesh); lower.add(upper); g.add(lower);
    const hWork = PANTO_WIRE_Y - (S.ytop + baseH) - 0.055; // 0.055 = carbon strip top above the head bar
    const hFold = 0.18;
    const api = {
      group: g,
      set(up01) {
        const h = lerp(hFold, hWork, clamp(up01, 0, 1)), c = clamp(h / (2 * a), 0, 0.999), th = Math.acos(c);
        lower.rotation.x = th; upper.rotation.x = -2 * th;
        headMesh.rotation.x = th; // keep the head level (upper arm is rotated by -th relative to world)
        g.visible = true;
      },
    };
    api.set(1);
    return api;
  }

  /* ---------------------------------------------------------------- public create */
  function numberFor(model, i) {
    const base = { railcar: 2201, emu: 2010, tram: 108, kiss: 2305, z2200: 2214, coradia: 2410, ic: 3012, dosto: 4007, hst: 4704 }[model] || 1000;
    if (model === 'tram') return 'TW ' + (base + i);
    return String(base);   // the unit number printed on the nose (one per train: the numbers of the CFL sets are 2010, 2305, 2214, 2410, 3012, 4007 ...)
  }

  function create(cfg, opts) {
    opts = opts || {};
    const quality = opts.quality || 'high';
    const model = (cfg && (cfg.model || cfg.id)) || 'emu';
    const S0 = SPECS[model];
    if (!S0) { warn('unknown model ' + model); return create({ ...cfg, model: 'emu' }, opts); }
    const livery = { body: '#e7e8ea', accent: '#c8312b', stripe: '#1b3a6b', ...(cfg && cfg.livery), ...(opts.livery || {}) };
    const mats = trainMats();
    if (model === 'tram') { const skin = tramSkinMats(); Object.assign(mats, skin); mats.own.push(...Object.values(skin)); mats.insideFwd.visible = false; mats.sh.userData.bake = 'saloon'; Object.assign(mats.glassD, { metalness: 0, roughness: 0.08, envMap: streetTexture() }); }
    const tramLook = model === 'tram'; // tram: darker windscreen tint and a dark cab lining (seen through the glass), like the real thing
    if (tramLook) { mats.glass.color.setHex(0x33434f); mats.glass.envMapIntensity = 0.2; mats.glass.metalness = 0.15; mats.glassD.envMapIntensity = GLOSS_ENV; mats.inside.color.setHex(0x4a4f56); mats.insideFwd.color.setHex(0x4a4f56); }
    const emitOff = tramLook ? 0x1d2024 : INSIDE_EMIT, emitOn = tramLook ? 0x6a6a68 : INSIDE_EMIT_ON;   // tram cab lights: a neutral lamp glow on the white lining (a warm one turned the cheeks pink at night)
    if (S0.paintRough) { mats.paint = mats.paint.clone(); mats.paint.roughness = S0.paintRough; mats.paint.metalness = S0.paintMetal === undefined ? mats.paint.metalness : S0.paintMetal; mats.paint.userData.shared = false; mats.own.push(mats.paint); }   // a duller paint for this train (the dark glossy TGV mask caught the sun as a white sheen)
    const darkFwd = !tramLook && !!S0.cabFrame;   // the lining ahead of the driver's frame is seen through the windscreen from outside: dark, like the real glossy black glass (it is ghosted in the cab view)
    if (!tramLook && S0.cabLining) { mats.inside.color.setHex(S0.cabLining); mats.insideFwd.color.setHex(darkFwd ? 0x2c3036 : S0.cabLining); }   // the cab lining takes the colour of the real cab (the TGV one is blue)
    let cabViewOn = false, cabinOn = false, interiorViewOn = false;
    // tram windscreen: tinted and fairly opaque seen from outside, clear (like the other models) from the cab camera
    const darkScreen = !tramLook && !!S0.darkGlass;   // modern fronts: the big windscreen is dark reflective glass seen from outside, clear from the driver's seat
    if (darkScreen) { mats.glass.color.setHex(0x2d3b47); mats.glass.metalness = 0.4; }
    const applyGlass = () => { mats.glass.opacity = tramLook ? (interiorViewOn ? 0.18 : cabViewOn ? 0.2 : 0.58) : darkScreen ? (cabViewOn || interiorViewOn ? 0.2 : 0.78) : (cabinOn ? 0.26 : 0.34); };
    const count = (cfg && cfg.cars) || { railcar: 1, emu: 2, tram: 7, kiss: 4, ic: 7, hst: 8 }[model];
    const comp = composition(model, count);
    const group = new T.Group(); group.name = 'train:' + model;
    const cars = [], built = [];
    comp.forEach((def, i) => {
      const c = buildCar(model, S0, def, i, comp.length, livery, mats, quality, i === 0, i === comp.length - 1, numberFor(model, i));
      group.add(c.group);
      built.push(c);
      cars.push({ group: c.group, length: c.length, bogieOffset: c.bogieOffset, trackPoints: c.trackPoints, doors: c.doors, bogies: c.bogies, nose: { front: c.noseFront, rear: c.noseRear }, interior: c.interior, saloon: c.saloon });
    });
    // passenger information screens (tram): two quads back to back at every screen housing
    for (const c of cars) {
      if (!c.interior) continue;
      for (const [zz, yy] of c.interior.screens) for (const side of [1, -1]) {
        const q = new T.Mesh(new T.PlaneGeometry(0.46, 0.259), mats.pax);
        q.position.set(0, yy, zz + side * 0.037); if (side < 0) q.rotation.y = Math.PI;
        q.userData.disposeGeo = true; q.castShadow = false; c.group.add(q);
      }
    }
    // lights: shared per-train materials
    const state = { open: { left: 0, right: 0 } };
    const pantoAll = built.flatMap((b) => b.pantos);
    const wipers = built.flatMap((b) => b.wipers);
    const wheelsets = built.flatMap((b) => b.wheelsets);
    const rainMesh = built[0].rain;
    let wipersAng = -1;
    const light = { level: 0, tail: false, dark: 0, haze: 0 };
    const headBeams = built[0].beamHead, tailBeams = built[built.length - 1].beamTail;
    const glowHeadAll = built.flatMap((b) => b.glowHeads), glowTailAll = built.flatMap((b) => b.glowTails);
    /* the one real light of the player's train (opts.headlight): a spot on the nose, so the track, ballast, platforms, signs and the world around really get lit */
    const BEAM_LEVELS = [
      { I: 0, ang: 0.4, pen: 0.5, dist: 60, pitch: 0.03, len: 60, tan: 0.2, amt: 0 },
      { I: 70, ang: 0.62, pen: 0.8, dist: 75, pitch: 0.075, len: 55, tan: 0.2, amt: 0.55 },
      { I: 240, ang: 0.34, pen: 0.55, dist: 190, pitch: 0.02, len: 120, tan: 0.1, amt: 1 },
    ];
    let spot = null;
    const lampF = built[0].lampPos && built[0].lampPos.front;
    if (opts.headlight && lampF && quality !== 'low') {
      spot = new T.SpotLight(0xfff0d8, 0, 100, 0.4, 0.5, 1.15); spot.name = 'train-headlight'; spot.castShadow = false;
      spot.position.set(0, lampF.y, lampF.z - 0.25); spot.target.position.set(0, lampF.y - 2, lampF.z - 100);
      built[0].group.add(spot); built[0].group.add(spot.target);
    }
    /* low quality: no real light, a flat additive light pool on the track ahead instead (assumes level track; one extra draw) */
    let pool = null;
    if (opts.headlight && !spot && lampF) {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
      const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,240,205,0.95)'); gr.addColorStop(1, 'rgba(255,240,205,0)');
      cx.fillStyle = gr; cx.fillRect(0, 0, 64, 128);
      const mk = cx.createLinearGradient(0, 0, 64, 0); mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(0.5, 'rgba(0,0,0,0)'); mk.addColorStop(1, 'rgba(0,0,0,1)');
      cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = mk; cx.fillRect(0, 0, 64, 128);
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
      pool = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.04, lampF.z - 2); pool.renderOrder = 3; pool.visible = false; pool.name = 'headlight-pool';
      pool.userData.disposeGeo = true; pool.userData.noRainOcc = true;
      built[0].group.add(pool);
    }
    const ownGlow = new Set(built[0].glowHeads);   // the player's own nose glow sprites: hidden in the cab view (see applyLightFx)
    function applyLightFx() {
      if (tramLook) {
        const out = cabinOn && !cabViewOn && !interiorViewOn ? light.dark : 0;
        mats.inside.emissive.setHex(cabinOn ? emitOn : emitOff).lerp(SALOON_GLOW, out);
        mats.seat.emissive.setHex(cabinOn ? 0x3a3c40 : 0x2c2e32).lerp(SEAT_GLOW, out);   // a gentle glow keeps the turquoise saturated
        for (const m of [mats.gloss, mats.glassD]) m.envMapIntensity = GLOSS_ENV * (1 - 0.94 * light.dark);   // the painted street is a day picture
        mats.sh.emissive.setHex(cabinOn ? SHELL_EMIT_ON : SHELL_EMIT).lerp(SALOON_GLOW, out * 0.7);
        for (const b of built) if (b.shell) b.shell.visible = !cabViewOn;                    // the saloon behind the windows, also from outside; the driver does not see it
        mats.film.color.setScalar(FILM_DAY + (FILM_NIGHT - FILM_DAY) * light.dark);
      }
      if (pool) { const lv = BEAM_LEVELS[light.level]; pool.visible = light.level > 0 && light.dark > 0.05; pool.material.opacity = 0.5 * light.dark * (light.level === 2 ? 1 : 0.7); const len = light.level === 2 ? 70 : 38; pool.scale.set(light.level === 2 ? 7 : 11, len, 1); pool.position.z = lampF.z - len * 0.5 - 1.5; void lv; }
      const lv = BEAM_LEVELS[light.level], on = light.level > 0;
      if (spot) {
        spot.intensity = lv.I * (S0.tram ? 0.3 : 1) * (0.1 + 0.9 * light.dark); spot.angle = lv.ang; spot.penumbra = lv.pen; spot.distance = lv.dist;
        spot.target.position.y = lampF.y - lv.pitch * 100;
        spot.visible = true;
      }
      const amt = on ? lv.amt * light.haze : 0;
      if (headBeams) {
        const u = headBeams.material.uniforms; u.uAmt.value = amt * 0.5; u.uLen.value = lv.len; u.uTan.value = lv.tan; u.uDir.value.y = -lv.pitch;
        headBeams.visible = amt > 0.01; headBeams.userData.noRainOcc = true;
      }
      if (tailBeams) { tailBeams.material.uniforms.uAmt.value = light.tail ? light.haze * 0.5 : 0; tailBeams.visible = light.tail && light.haze > 0.02; }
      const hv = on ? (0.3 + 0.7 * light.dark) * (light.level === 2 ? 1 : 0.65) : 0;
      mats.glowHead.opacity = hv * 0.8;
      for (const sp of glowHeadAll) { sp.visible = on && !(cabViewOn && ownGlow.has(sp)); sp.scale.setScalar(0.8 + 1.6 * light.dark * (light.level === 2 ? 1 : 0.6)); }
      mats.glowTail.opacity = light.tail ? 0.35 + 0.35 * light.dark : 0;
      for (const sp of glowTailAll) { sp.visible = light.tail; sp.scale.setScalar(0.5 + 0.7 * light.dark); }
    }
    const totalLength = cars.reduce((a, c) => a + c.length, 0);

    const api = {
      group, cars, totalLength, wheelRadius: S0.wheelR,
      setDoors(open01, side) {
        const o = clamp(open01 || 0, 0, 1);
        const sides = side === 'left' || side === 'right' ? [side] : ['left', 'right'];
        for (const sd of sides) state.open[sd] = o;
        const anyOpen = state.open.left > 0 || state.open.right > 0;
        for (const b of built) {   // rail cars: the static closed doors while everything is shut, the animated leaves as soon as one side opens
          if (b.doorsClosedMesh) b.doorsClosedMesh.visible = !anyOpen;
          if (b.doorsClosedMesh) for (const d of b.doorAnim) d.leaf.visible = anyOpen;
        }
        for (const b of built) for (const d of b.doorAnim) {
          if (!sides.includes(d.side)) continue;
          const plug = smooth(o * 4), slide = smooth((o - 0.2) / 0.8);
          d.leaf.position.x = d.baseX + d.s * 0.07 * plug;
          d.leaf.position.z = d.baseZ + d.e * d.travel * slide;
        }
      },
      /* l.head: 0/false off, 1 dipped (wide, short), 2/true full beam; l.tail, l.cabin: booleans */
      setLights(l) {
        l = l || {};
        light.level = l.head === true ? 2 : clamp(Math.round(Number(l.head) || 0), 0, 2);
        mats.headF.emissiveIntensity = light.level === 2 ? 3.2 : light.level === 1 ? 1.5 : 0;
        mats.tailR.emissiveIntensity = l.tail ? 2.6 : 0;
        light.tail = !!l.tail;
        const cab = !!l.cabin;
        mats.lamp.color.setHex(cab ? 0xffffff : 0xdad6c6);
        cabinOn = cab; applyGlass();
        mats.glassD.opacity = interiorViewOn ? 0.3 : tramLook ? (cab ? PANE_LIT : PANE_DAY) : cab ? GLASS_D_CAB : GLASS_D_DAY;
        mats.inside.emissive.setHex(cabViewOn && darkFwd ? CAB_CEIL_EMIT : cab ? emitOn : emitOff); mats.insideFwd.emissive.setHex(darkFwd ? 0x0b0c0e : cab ? emitOn : emitOff);
        mats.seat.emissive.setHex(cab ? SEAT_EMIT_ON : SEAT_EMIT);
        mats.sh.emissive.setHex(cab ? SHELL_EMIT_ON : SHELL_EMIT);
        applyLightFx();
      },
      /* dark 0..1 (how dark the surroundings are: night 1, dusk / dull weather in between, bright day 0, tunnel 1), haze 0..1 (how much the beams scatter: fog, rain, snow, night air) */
      setLightEnv(dark, haze) {
        const d = clamp(Number(dark) || 0, 0, 1), h = clamp(Number(haze) || 0, 0, 1);
        if (Math.abs(d - light.dark) < 0.004 && Math.abs(h - light.haze) < 0.004) return;
        light.dark = d; light.haze = h; applyLightFx();
      },
      /* windscreen: cycles = running wiper cycle count (fraction = phase, parked at an integer); wet 0..1 how wet the glass is (0 = no drops); snow: flakes instead of drops */
      setWipers(cycles, wet, snow) {
        const c = Number(cycles) || 0, w = clamp(Number(wet) || 0, 0, 1), a = wiperAngle(c);
        if (wipersAng !== a) { wipersAng = a; for (const wp of wipers) wp.p.rotation.z = -a; }
        if (rainMesh) {
          const u = rainMesh.material.uniforms;
          if (w > 0.01 && u.uWet.value <= 0.01) u.uC0.value = c;           // the glass starts to get wet now
          u.uCycles.value = c; u.uWet.value = w; u.uSnow.value = snow ? 1 : 0; u.uLight.value = 1 - 0.72 * light.dark;
          rainMesh.visible = cabViewOn && w > 0.01;
        }
      },
      /* Hook for models that are baked or moved by someone else (oncoming trams): takes the lamp effects (beams + glow sprites) out of the front / rear car and returns
         { head, tail } groups with matrixAutoUpdate off. The caller adds them to the scene and sets their .matrix to the matrix of the first / last car every frame
         (the baked car matrices work as they are). setLights / setLightEnv keep driving them. */
      detachFx() {
        const mk = (name, meshes) => { const g = new T.Group(); g.name = name; g.matrixAutoUpdate = false; for (const m of meshes) if (m) { if (m.parent) m.parent.remove(m); g.add(m); } return g; };
        return { head: mk('lampfx-head', [headBeams, ...glowHeadAll]), tail: mk('lampfx-tail', [tailBeams, ...glowTailAll]) };
      },
      setCabView(on) { // cab camera: hide the outside skin of the front car's nose (keeps lining + shadows) so the track stays visible
        cabViewOn = !!on; applyGlass(); applyLightFx();
        if (darkFwd) mats.inside.emissive.setHex(cabViewOn ? CAB_CEIL_EMIT : cabinOn ? emitOn : emitOff);   // the hood over the driver is the lining of the nose: lit like a cab ceiling, not the dim saloon grey
        // tram: the cab lining is dark seen from outside (through the tinted screen) but warm-white painted from the driver's seat, like the real Urbos cab
        if (tramLook && !interiorViewOn) { const c = on ? 0xcfcdc5 : 0x4a4f56; mats.inside.color.setHex(c); mats.insideFwd.color.setHex(c); }
        if (rainMesh) rainMesh.visible = cabViewOn && rainMesh.material.uniforms.uWet.value > 0.01;
        if (tramLook) { mats.insideFwd.visible = cabViewOn; for (const m of built[0].cabOnly) m.visible = cabViewOn; }
        for (const m of built[0].paintMeshes) m.material = on ? mats.ghost : (m.userData.mat0 || mats.paint);   // mat0: a face-detail mesh with several materials (lamp pods)
        for (const m of built[0].fwdLinings) { if (Array.isArray(m.material)) m.material[0] = on ? mats.ghost : mats.insideFwd; else m.material = on ? mats.ghost : mats.insideFwd; }
      },
      /* Passenger-saloon camera (trams): the lining becomes the light saloon wall, the side glazing clear enough to look out of, the screens are drawn by setPaxDisplay. */
      setInteriorView(on) {
        interiorViewOn = !!on;
        if (!tramLook) return;
        applyLightFx();
        for (const b of built) {   // the saloon shell + its ceiling lights replace the outside view's; the bogies (and with them wheels, springs, frames) are not in the saloon
          if (b.lampMesh) b.lampMesh.visible = !interiorViewOn;
          for (const bg of b.bogies) bg.visible = !interiorViewOn;
        }
        const c = interiorViewOn ? 0xe4e9e5 : cabViewOn ? 0xcfcdc5 : 0x4a4f56;
        mats.inside.color.setHex(c); mats.insideFwd.color.setHex(c);
        mats.glassD.opacity = interiorViewOn ? 0.3 : cabinOn ? PANE_LIT : PANE_DAY;
        mats.glass.opacity = interiorViewOn ? 0.18 : tramLook ? (cabViewOn ? 0.2 : 0.58) : 0.34;
      },
      isInteriorView() { return interiorViewOn; },
      setPaxDisplay(info) { if (mats.pax && mats.pax.map) drawPax(mats.pax.map, info); },
      /* Destination text on the cab displays (trams only; no-op elsewhere). */
      setDestination(text) { if (mats.dest && mats.dest.map) drawDest(mats.dest.map, 'T1 ' + String(text || '')); },
      setPantograph(up01) { for (const p of pantoAll) p.set(up01); },
      /* Diesel exhaust smoke strength 0..1 (0 = off/hidden). No-op on electric models. */
      setExhaust(level01) {
        const v = clamp(Number(level01) || 0, 0, 1);
        for (const b of built) if (b.exhaust) { b.exhaust.material.uniforms.uLevel.value = v; b.exhaust.visible = v > 0.01; }
      },
      hasExhaust: built.some((b) => !!b.exhaust),
      setWheelSpin(radians) { for (const w of wheelsets) w.mesh.rotation.x = -radians * REF_WHEEL_R / w.R; },
      setWheelDistance(m) { for (const w of wheelsets) w.mesh.rotation.x = -m / w.R; },
      dispose() {
        group.traverse((o) => {
          if ((o.isMesh || o.isPoints) && o.userData.disposeGeo && o.geometry) o.geometry.dispose();
          if (o.isPoints && o.material) o.material.dispose();
          if (o.isInstancedMesh) o.dispose();
        });
        if (mats.dest && mats.dest.map) mats.dest.map.dispose();
        for (const m of mats.own) m.dispose();
        if (rainMesh && rainMesh.material) rainMesh.material.dispose();
        if (spot) { spot.dispose && spot.dispose(); }
        if (pool) { pool.material.map.dispose(); pool.material.dispose(); }
        for (const b of built) { const dm = b.group.userData.decalMat; if (dm) dm.dispose(); for (const m of b.ownMats) m.dispose(); }
        if (group.parent) group.parent.remove(group);
      },
    };
    api.setLights({ head: false, tail: false, cabin: false });
    api.setPantograph(1); api.setDoors(0); api.setWipers(0);
    return api;
  }

  function frontCarLength(cfg) {
    const model = (cfg && (cfg.model || cfg.id)) || 'emu';
    const S = SPECS[model]; if (!S) return 25;
    const kinds = S.kinds; const first = Object.values(kinds).find((k) => k.front);
    const dz = (S.cabFrame && S.cabFrame.dz) || 0;
    return (first ? first.body : 25) - 2 * dz;
  }

  window.TS.trains = { create, specs: SPECS, frontCarLength, PANTO_WIRE_Y };
})();
