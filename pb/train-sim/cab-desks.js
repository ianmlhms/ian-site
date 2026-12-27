/* Lokféierer: layout and colours of every train cab (TS.cabDesks), compared with photos of the real desks. Built by cab-train.js, which hands its kit to face() / desk() / around().
   foot = the line where the instrument face stands on the desk ([x, z] from the eye, left to right), edge = the front edge of the desk with the same number of corners.
   Facets are the flat pieces of the face between two corners, numbered from the left. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});

  /* an inclined button console on the left (side -1) or right (1) of the driver, its controls spread evenly */
  const sideConsole = (k, side, ids, o) => {
    const q = o || {}, w = q.w || 0.375;
    const top = k.wedge(k.at(k.deskM, side < 0 ? -0.42 : 0.515, side < 0 ? 0.715 : 0.69, 0, side < 0 ? 0.72 : -0.76), { x: 0, d: -0.05, w, len: 0.1, h0: 0.012, h1: 0.05, color: q.color });
    ids.forEach((id, i) => { const x = ((i + 0.5) / ids.length - 0.5) * (w - 0.01); if (id === 'door') k.make.door(side < 0 ? 'left' : 'right', top, x, -0.012); else k.make[id](top, x, -0.012); });
  };
  const toggles = (k, M, n, x0, step, y) => { for (let i = 0; i < n; i++) { k.toggle(M, x0 + i * step, y, i % 3 !== 1); k.label(M, x0 + i * step, y - 0.034, step * 0.86); } };
  const buttons = (k, M, x0, step, y, colors) => colors.forEach((c, i) => { k.button(M, x0 + i * step, y, 0.012, c); k.label(M, x0 + i * step, y - 0.026, step * 0.8); });

  /* CFL Z 2 (class 2000, the Z 6400 family desk): olive-grey painted steel, round gauges, the black speed recorder on the right, a box with a sloping lid in the middle, pale blue walls. */
  const emu = {
    eyeX: -0.5, plate: ['CFL 2018', 'V MAX 160 km/h'], pal: 'amber', seat: '#6d6a86',
    colors: { hood: '#656c69', face: '#575d59', desk: '#4c5250', low: '#cfc8a8', wall: '#c2d0dc', plate: '#3a3f3a', screen: '#141513', bezel: '#a9adac', metal: '#a3a7a6', accent: '#b32d2d', blind: '#d9d4c0', cassette: '#8fa1b0', frame: '#8ea2b4', pillar: '#7f909f' },
    foot: [[-0.82, -0.12], [-0.62, -0.72], [-0.35, -0.96], [0.35, -0.98], [0.68, -0.74], [0.9, -0.12]],
    edge: [[-0.6, -0.1], [-0.46, -0.5], [-0.27, -0.655], [0.27, -0.66], [0.5, -0.5], [0.66, -0.1]],
    lever: { x: 0.245, d: 0.655, tilt: 25, h: 0.03, grip: 'ball', reach: 0.075, labels: 'left' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      // middle: radio, indicator lamps, the ETCS display that was fitted later, slide gauges
      k.print(k.plate(f2.M, -0.262, 0.178, 0.165, 0.1, { screws: true, color: '#1a1c1b' }), 0, 0, 0.15, 0.07, 'radio', 1, null, 'glow');
      k.lampRow(k.plate(f2.M, -0.262, 0.076, 0.165, 0.076, { screws: true }), 0, 0.016, 0.027, 0.0315, 4);
      k.screen(f2.M, 0.0, 0.14, 0.28, 0.175, 'main', { b: 0.018 });
      k.print(k.plate(f2.M, 0.262, 0.178, 0.165, 0.1, { screws: true, color: '#141513' }), 0, 0, 0.152, 0.065, 'recorder', 1, null, 'glow');
      k.print(k.plate(f2.M, 0.262, 0.076, 0.165, 0.076, { screws: true, color: '#1a1c1b' }), 0, 0, 0.15, 0.056, 'breakers', 1);
      // right: the big speed recorder, buttons beside it
      k.speedo(f3.M, 0.0, 0.142, 0.083, { box: [0.215, 0.23], boxDy: -0.006, ring: '#c9ccca' });
      k.button(f3.M, 0.155, 0.19, 0.012, '#e8e8e0'); k.label(f3.M, 0.155, 0.165); k.button(f3.M, 0.155, 0.12, 0.012, '#30343a'); k.label(f3.M, 0.155, 0.095);
      k.button(f3.M, -0.155, 0.19, 0.012, '#e3b020'); k.label(f3.M, -0.155, 0.165); k.button(f3.M, -0.155, 0.12, 0.012, '#c0322a'); k.label(f3.M, -0.155, 0.095);
      // left: brake gauges over their labels, a voltmeter and switches on a cover plate
      k.gauge(f1.M, 0.125, 0.195, 0.044, 0); k.label(f1.M, 0.125, 0.138, 0.05); k.gauge(f1.M, 0.125, 0.085, 0.044, 1); k.label(f1.M, 0.125, 0.028, 0.05);
      const p1 = k.plate(f1.M, -0.055, 0.132, 0.215, 0.215, { screws: true });
      k.gauge(p1, -0.05, 0.045, 0.042, 2); k.gauge(p1, 0.05, 0.045, 0.042, 3);
      for (let i = 0; i < 5; i++) { k.toggle(p1, -0.078 + i * 0.039, -0.045, i % 3 !== 1); k.label(p1, -0.078 + i * 0.039, -0.08, 0.034); }
      // wings: switch panel left, train radio and telephone right
      const p0 = k.plate(f0.M, 0.205, 0.14, 0.15, 0.225, { screws: true, color: '#33373a' });
      k.button(p0, -0.035, 0.075, 0.012, '#e0301f'); k.button(p0, 0.035, 0.075, 0.012, '#e0301f'); k.button(p0, -0.035, -0.07, 0.012, '#c0322a'); k.button(p0, 0.035, -0.07, 0.012, '#30343a');
      k.knob(k.bags.matte, k.plate(p0, 0, 0.005, 0.12, 0.05, { color: '#d9dbd6' }), 0.018);
      k.print(k.plate(f4.M, -0.215, 0.135, 0.15, 0.215, { screws: true, color: '#b9bdbb' }), 0, 0, 0.134, 0.196, 'keypad', 0.95); k.handset(f4.M, -0.07, 0.14);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0, d: 0.645, w: 0.35, len: 0.215, h0: 0.03, h1: 0.066, color: '#4b514b', lid: '#565c56' });
      k.paper(lid, -0.02, 0, 0.128, 0.03);
      k.print(lid, 0.115, 0.05, 0.06, 0.02, 'plate', 0.8);
      const l = k.wedge(k.at(k.deskM, -0.42, 0.715, 0, 0.72), { x: 0, d: -0.05, w: 0.375, len: 0.1, h0: 0.012, h1: 0.05 }), r = k.wedge(k.at(k.deskM, 0.49, 0.7, 0, -0.76), { x: 0, d: -0.05, w: 0.3, len: 0.1, h0: 0.012, h1: 0.05 });
      k.make.door('left', l, -0.14, -0.012); k.make.announce(l, -0.048, -0.012); k.make.lights(l, 0.046, -0.012); k.make.wipers(l, 0.14, -0.012);
      k.make.horn(r, -0.1, -0.012); k.make.parking(r, -0.005, -0.012); k.make.door('right', r, 0.095, -0.012);
      k.make.eb(k.deskM, -0.238, 0.86, { key: [0.06, 0.03] });
    },
    around(k) {   // the blue steel box with its small screen, the extinguisher and the grab rail on the left
      const w = k.cornerPanel(-1, 0.45);
      const box = k.plate(w, -0.005, k.win.y0 + 0.27, 0.24, 0.2, { d: 0.09, r: 0.012, color: k.C.cassette });
      k.print(k.plate(box, 0, 0.005, 0.15, 0.115, { d: 0.003, color: '#0e1012' }), 0, 0, 0.14, 0.105, 'sheen', 1);
      k.print(box, 0.0, -0.08, 0.07, 0.022, 'plate', 0.9);
      k.extinguisher(w, 0.0, k.win.y0 + 0.45);
      k.rail(w, -0.18, k.win.y0 + 0.5, 0.42);
    },
  };

  /* the console line that most of the desks share, seat in the middle of the cab */
  const FOOT = [[-0.86, -0.12], [-0.68, -0.72], [-0.36, -0.96], [0.36, -0.96], [0.68, -0.72], [0.86, -0.12]];
  const EDGE = [[-0.64, -0.1], [-0.48, -0.5], [-0.27, -0.655], [0.27, -0.655], [0.48, -0.5], [0.64, -0.1]];

  /* CFL 2200 (Z 24500 desk): charcoal, two monitors on the raised left wing, gauges, a black box with a handle on both sides, cream cabinets, white walls with speakers, blue seat. */
  const z2200 = {
    plate: ['CFL 2207', 'V MAX 160 km/h'], pal: 'light', seat: '#2b55ad', foot: FOOT, edge: EDGE,
    colors: { hood: '#43474b', face: '#3a3e42', desk: '#303438', low: '#cdb67a', wall: '#dcdcd8', plate: '#2e3134', screen: '#0f1012', bezel: '#26282b', metal: '#aab0b5', accent: '#d8e03a', blind: '#4a4d50', cassette: '#c9c9c4', frame: '#cfcfca' },
    lever: { x: 0.25, twin: -0.215, d: 0.65, tilt: 25, h: 0.035, grip: 'ball', reach: 0.075, labels: 'left', color: '#17181a' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, 0.0, 0.14, 0.28, 0.175, 'main', { b: 0.018 });
      k.print(k.plate(f2.M, -0.262, 0.133, 0.15, 0.13, { screws: true, color: '#1a1b1d' }), 0, 0, 0.12, 0.1, 'speaker', 0.9);
      k.print(k.plate(f2.M, 0.262, 0.178, 0.15, 0.09, { screws: true, color: '#141513' }), 0, 0, 0.138, 0.059, 'recorder', 1, null, 'glow');
      k.gauge(f2.M, 0.262, 0.075, 0.04, 3);
      k.speedo(f3.M, 0.02, 0.142, 0.08, { box: [0.2, 0.21], boxDy: -0.004 });
      k.button(f3.M, -0.13, 0.19, 0.011, '#e8e8e0'); k.label(f3.M, -0.13, 0.166); k.button(f3.M, 0.16, 0.19, 0.011, '#e3b020'); k.label(f3.M, 0.16, 0.166);
      k.gauge(f1.M, -0.09, 0.185, 0.047, 0); k.label(f1.M, -0.09, 0.124, 0.05); k.gauge(f1.M, 0.05, 0.19, 0.05, 1); k.label(f1.M, 0.05, 0.126, 0.05); k.gauge(f1.M, -0.02, 0.07, 0.042, 2);
      buttons(k, f1.M, 0.07, 0.042, 0.06, ['#e8e8e0', '#e39a20', '#e39a20']);
      for (const [f, x] of [[f0, 0.2], [f4, -0.2]]) k.plate(f.M, x, 0.2, 0.3, 0.38, { d: 0.056, r: 0.02, color: k.C.hood });   // the raised wings
      const L = k.at(f0.M, 0.2, 0.2, 0.056), R = k.at(f4.M, -0.2, 0.2, 0.056);
      k.screen(L, 0, 0.082, 0.19, 0.145, 'diag0', { b: 0.022, keys: '' }); k.lampRow(k.plate(L, 0, -0.078, 0.2, 0.05), 0, 0, 0.022, 0.0265, 7); buttons(k, L, -0.08, 0.053, -0.14, ['#c0322a', '#30343a', '#e8e8e0', '#30343a']);
      toggles(k, R, 6, -0.1, 0.04, 0.155); k.print(k.plate(R, -0.06, -0.03, 0.13, 0.19, { color: '#b9bdbb' }), 0, 0, 0.118, 0.173, 'keypad', 0.95); k.handset(R, 0.07, -0.03);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0, d: 0.645, w: 0.36, len: 0.22, h0: 0.04, h1: 0.056, color: '#1c1e20', lid: '#25282b' });
      k.paper(lid, 0, 0, 0.128, -0.02);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'wipers']); sideConsole(k, 1, ['horn', 'parking', 'eb', 'door'], { w: 0.4 });
    },
    around(k) { for (const s of [-1, 1]) { const w = k.cornerPanel(s, 0.5); k.print(k.plate(w, 0, k.win.y0 + 0.55, 0.26, 0.34, { d: 0.05, r: 0.015, color: '#e6e6e2' }), 0, 0, 0.2, 0.2, 'speaker', 0.8); } },
  };

  /* CFL 2300 (Stadler KISS): one smooth black curve with a silver rim under a light grey shelf, screens with soft keys, square-framed speedometer, big T handle on the right. */
  const kiss = {
    plate: ['CFL 2301', 'V MAX 160 km/h'], seat: '#26282c', radius: 0.12, foot: FOOT, edge: [[-0.64, -0.1], [-0.5, -0.46], [-0.27, -0.63], [0.27, -0.63], [0.5, -0.46], [0.64, -0.1]], edgeRadius: 0.2, joints: false,
    colors: { hood: '#8f9498', face: '#1d2023', desk: '#24272b', low: '#2a2d31', wall: '#7d848c', plate: '#15171a', screen: '#0c0d0f', bezel: '#2a2d30', metal: '#d3d8dc', accent: '#c8ced3', blind: '#2a2d31', cassette: '#6d747c', frame: '#5d646c' },
    lever: { x: 0.3, d: 0.63, tilt: 22, h: 0.02, grip: 'tee', reach: 0.075, labels: 'left' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, 0.0, 0.133, 0.29, 0.181, 'main', { keys: 'lr', b: 0.024, keyColor: '#c79a1a' });
      k.lampRow(k.plate(f2.M, -0.235, 0.133, 0.075, 0.17), 0, 0.057, 0.027, 0.036, 2); buttons(k, f2.M, 0.235, 0, 0.18, ['#c0322a']); buttons(k, f2.M, 0.235, 0, 0.11, ['#2f6cc0']);
      k.speedo(f1.M, 0.01, 0.138, 0.078, { box: [0.196, 0.205], boxDy: -0.002, boxColor: '#101214', ring: '#3a3e42' });
      k.screen(f3.M, 0.0, 0.133, 0.2, 0.16, 'aux', { keys: 'b', b: 0.022, pal: 'modern' });
      k.print(k.plate(f0.M, 0.17, 0.15, 0.17, 0.11, { screws: true, color: '#1d3a63' }), 0, 0, 0.155, 0.072, 'radio', 1, null, 'glow'); k.gauge(f0.M, 0.03, 0.18, 0.032, 0); k.gauge(f0.M, 0.03, 0.09, 0.032, 1); k.print(f0.M, 0.17, 0.05, 0.09, 0.028, 'plate', 0.85);
      k.screen(f4.M, -0.17, 0.135, 0.17, 0.14, 'diag1', { keys: 'lb', b: 0.022 }); k.handset(f4.M, 0.02, 0.14);
    },
    desk(k) {
      const p = k.plate(k.deskM, -0.02, 0.77, 0.4, 0.17, { r: 0.03, screws: true });
      k.paper(p, 0.09, 0, 0.112, 0, false);
      buttons(k, p, -0.165, 0.042, 0.045, ['#e8c42a', '#d0362a', '#2f6cc0', '#e8c42a']); buttons(k, p, -0.165, 0.042, -0.025, ['#e8c42a', '#d0362a', '#e8c42a', '#e8e8e0']);
      sideConsole(k, -1, ['eb', 'announce', 'lights', 'door'], { w: 0.4 }); sideConsole(k, 1, ['horn', 'wipers', 'parking', 'door'], { w: 0.39 });
      k.gooseneck(-0.5, k.lipY + 0.012, -0.95, [[0.01, 0.07, 0.01], [0.05, 0.12, 0.04]]);
    },
    around(k) { const w = k.cornerPanel(-1, 0.3); k.extinguisher(w, 0, k.win.y0 + 0.4); k.rail(k.cornerPanel(1, 0.5), 0, k.win.y0 + 0.55, 0.42); },
  };

  /* CFL 2400 (Coradia Stream): all digital. Two big screens side by side, a small round standby speedometer, light grey cab with moulded panels. */
  const coradia = {
    plate: ['CFL 2405', 'V MAX 160 km/h'], seat: '#3a3f47', radius: 0.1, edgeRadius: 0.16, joints: false,
    foot: [[-0.88, -0.12], [-0.72, -0.72], [-0.4, -0.95], [0.4, -0.95], [0.72, -0.72], [0.88, -0.12]], edge: EDGE,
    colors: { hood: '#565b61', face: '#33373c', desk: '#6d737a', low: '#9da3a9', wall: '#d6d9dc', plate: '#24272b', screen: '#0d0f11', bezel: '#c2c7cc', metal: '#c6cbd0', accent: '#d02a35', blind: '#8d9399', cassette: '#c4c8cc', frame: '#b9bec3' },
    lever: { x: 0.335, d: 0.625, tilt: 22, h: 0.02, grip: 'paddle', reach: 0.085, labels: 'left' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, -0.17, 0.133, 0.275, 0.172, 'main', { keys: 'b', b: 0.021 }); k.screen(f2.M, 0.17, 0.133, 0.275, 0.172, 'aux', { keys: 'b', b: 0.021, first: 8 });
      k.speedo(f3.M, 0.04, 0.138, 0.066, { box: [0.17, 0.18], boxDy: 0 }); buttons(k, f3.M, -0.115, 0, 0.18, ['#e8e8e0']); buttons(k, f3.M, -0.115, 0, 0.1, ['#e3b020']);
      k.print(k.plate(f1.M, 0.0, 0.178, 0.2, 0.09, { color: '#1a1c1f' }), 0, 0, 0.17, 0.078, 'radio', 1, null, 'glow'); k.lampRow(k.plate(f1.M, 0, 0.078, 0.2, 0.072), 0, 0.015, 0.026, 0.03, 4);
      k.screen(f0.M, 0.2, 0.135, 0.17, 0.14, 'diag0', { keys: 'r', b: 0.02 }); k.gauge(f0.M, 0.04, 0.18, 0.034, 0); k.gauge(f0.M, 0.04, 0.085, 0.034, 1);
      k.print(k.plate(f4.M, -0.2, 0.135, 0.14, 0.2, { screws: true, color: '#b9bdbb' }), 0, 0, 0.125, 0.183, 'keypad', 0.95); k.handset(f4.M, -0.06, 0.14);
    },
    desk(k) {
      const p = k.plate(k.deskM, -0.03, 0.77, 0.42, 0.16, { r: 0.025, color: '#4b5056' });
      k.paper(p, -0.06, 0, 0.108, 0); k.print(p, 0.12, 0.045, 0.07, 0.022, 'plate', 0.85); buttons(k, p, 0.065, 0.05, -0.02, ['#2f6cc0', '#e8e8e0', '#2f9a55']);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'horn']); sideConsole(k, 1, ['wipers', 'parking', 'eb', 'door'], { w: 0.4 });
      k.gooseneck(0.56, k.lipY + 0.012, -0.92, [[-0.01, 0.08, 0.01], [-0.05, 0.14, 0.04]]);
    },
    around(k) { for (const s of [-1, 1]) { const w = k.cornerPanel(s, 0.5); k.print(k.plate(w, 0, k.win.y0 + 0.5, 0.22, 0.22, { d: 0.02, r: 0.03, color: '#e3e5e7' }), 0, 0, 0.16, 0.16, 'speaker', 0.8); } },
  };

  /* CFL 3000 (BB 36000 desk): grey painted steel, every instrument on its own black panel, black box with orange stripes and two handles. */
  const ic = {
    eyeX: -0.5, plate: ['CFL 3004', 'V MAX 200 km/h'], pal: 'amber', seat: '#3c4a3f', foot: emu.foot, edge: emu.edge,
    colors: { hood: '#a9b0b5', face: '#8a9298', desk: '#7e878e', low: '#c26a24', wall: '#8d9dab', plate: '#17191b', screen: '#101113', bezel: '#33373a', metal: '#c0c5c9', accent: '#d07a1a', blind: '#3a3f44', cassette: '#76858f', frame: '#6f7e8b', pillar: '#7d8b97' },
    lever: { x: 0.25, twin: -0.215, d: 0.65, tilt: 25, h: 0.035, grip: 'stick', reach: 0.08, labels: 'left', color: '#121315' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, 0.0, 0.14, 0.28, 0.175, 'main', { b: 0.018 });
      const a = k.plate(f2.M, -0.262, 0.133, 0.165, 0.215, { screws: true }), b = k.plate(f2.M, 0.262, 0.133, 0.165, 0.215, { screws: true });
      k.print(a, 0, 0.055, 0.148, 0.068, 'radio', 1, null, 'glow'); k.lampRow(a, 0, -0.02, 0.027, 0.033, 4);
      k.gauge(b, -0.04, 0.055, 0.031, 2); k.gauge(b, 0.04, 0.055, 0.031, 3); toggles(k, b, 4, -0.055, 0.037, -0.035);
      k.speedo(f3.M, 0.01, 0.142, 0.084, { box: [0.225, 0.23], boxDy: -0.004 });
      const c = k.plate(f1.M, 0.01, 0.133, 0.28, 0.215, { screws: true }); k.gauge(c, -0.075, 0.03, 0.052, 0); k.label(c, -0.075, -0.04, 0.05); k.gauge(c, 0.06, 0.03, 0.052, 1); k.label(c, 0.06, -0.04, 0.05); buttons(k, c, -0.1, 0.05, -0.068, ['#e8e8e0', '#c0322a', '#2f9a55', '#e3b020', '#30343a']);
      const d = k.plate(f0.M, 0.21, 0.14, 0.16, 0.22, { screws: true }); k.print(d, 0, 0.055, 0.12, 0.05, 'recorder', 1, null, 'glow'); k.knob(k.bags.matte, k.at(d, -0.035, -0.04, 0), 0.02); k.knob(k.bags.matte, k.at(d, 0.035, -0.04, 0), 0.02);
      k.print(k.plate(f4.M, -0.215, 0.135, 0.15, 0.215, { screws: true, color: '#b9bdbb' }), 0, 0, 0.134, 0.196, 'keypad', 0.95); k.handset(f4.M, -0.07, 0.14);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0, d: 0.645, w: 0.36, len: 0.22, h0: 0.04, h1: 0.056, color: '#151617', lid: '#1e2022' });
      for (let i = 0; i < 3; i++) k.print(lid, 0.085, 0.062 - i * 0.024, 0.12, 0.012, 'white', 1, '#e8641e');
      k.paper(lid, -0.075, 0, 0.12, 0.03);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'wipers']); sideConsole(k, 1, ['horn', 'parking', 'eb', 'door'], { w: 0.4 });
    },
    around(k) {
      const w = k.cornerPanel(-1, 0.45);
      k.print(k.plate(w, 0, k.win.y0 + 0.3, 0.17, 0.2, { d: 0.04, r: 0.01, color: '#a7b3bd' }), 0, 0.01, 0.13, 0.07, 'breakers', 1);
      k.print(w, 0, k.win.y0 + 0.5, 0.15, 0.047, 'plate', 0.95); k.rail(w, -0.17, k.win.y0 + 0.5, 0.42);
    },
  };

  /* CFL 4000 (Bombardier TRAXX): pale blue-grey moulded console, black screens with soft keys all round, black lever plate, open timetable, gooseneck microphone, switch strip on the wall. */
  const dosto = {
    eyeX: -0.55, topInset: 0.13, plate: ['CFL 4009', 'V MAX 140 km/h'], pal: 'light', seat: '#45437f', radius: 0.09, edgeRadius: 0.16, joints: false, foot: emu.foot, edge: emu.edge,
    colors: { hood: '#a3b3c0', face: '#7f8f9d', desk: '#a9bac8', low: '#b4c3cf', wall: '#b9c9d6', plate: '#15171a', screen: '#0c0d0f', bezel: '#1d1f22', metal: '#d3d8dc', accent: '#d02a35', blind: '#5c6670', cassette: '#a3b2bf', frame: '#1f2225', pillar: '#a3b2bf' },
    lever: { x: 0.3, d: 0.635, tilt: 22, h: 0.018, grip: 'stick', reach: 0.085, labels: 'left' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, -0.1, 0.133, 0.275, 0.172, 'main', { keys: 'tb', b: 0.022 });
      k.speedo(f2.M, 0.185, 0.138, 0.074, { box: [0.2, 0.2], boxDy: 0 });
      k.screen(f3.M, 0.0, 0.133, 0.24, 0.165, 'aux', { keys: 'tbr', b: 0.022, first: 4 });
      k.screen(f1.M, 0.0, 0.133, 0.22, 0.165, 'diag0', { keys: 'tb', b: 0.022, first: 6 });
      k.screen(f0.M, 0.2, 0.135, 0.17, 0.15, 'diag1', { keys: 'l', b: 0.022 });
      k.gauge(f4.M, -0.25, 0.185, 0.044, 0); k.gauge(f4.M, -0.25, 0.08, 0.044, 1); k.handset(f4.M, -0.11, 0.14);
    },
    desk(k) {
      const p = k.plate(k.deskM, -0.03, 0.89, 0.4, 0.06, { screws: true }); k.lampRow(p, -0.08, 0, 0.027, 0.031, 7); buttons(k, p, 0.09, 0.034, 0.008, ['#e8c42a', '#2f6cc0', '#e8c42a']);
      k.paper(k.deskM, -0.1, 0.75, 0.125, 0.012, false); k.paper(k.deskM, 0.028, 0.75, 0.125, -0.012, false);
      for (const x of [-0.1, 0.028]) k.turned(k.bags.matte, k.at(k.deskM, x, 0.832, 0.001), k.rrect(0.075, 0.02, 0.003, 1), [[0, 0, 0.5], [-0.001, 0.009, 1.5, true]], '#1a1c1e', 1);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'wipers'], { color: '#17191c' }); sideConsole(k, 1, ['horn', 'parking', 'eb', 'door'], { w: 0.4, color: '#17191c' });
      k.gooseneck(0.72, k.lipY + 0.012, -0.86, [[-0.01, 0.1, 0.0], [0.05, 0.2, 0.03], [0.05, 0.28, 0.05]]);
    },
    around(k) {
      const w = k.cornerPanel(-1, 0.5), p = k.plate(w, 0, k.win.y0 + 0.42, 0.075, 0.34, { d: 0.01, r: 0.01, screws: true });
      k.button(p, 0, 0.12, 0.014, '#e0301f'); k.button(p, 0, 0.06, 0.012, '#30343a'); k.button(p, 0, 0.005, 0.012, '#30343a'); k.knob(k.bags.matte, k.at(p, 0, -0.055, 0), 0.018); k.button(p, 0, -0.125, 0.02, '#d6201a');
      k.rail(w, -0.17, k.win.y0 + 0.5, 0.42);
    },
  };

  /* TGV Duplex: black desk in a blue cab, a very big box in the middle with a handle on both sides, gauges on the left, green-lit soft keys, red seat. */
  const hst = {
    plate: ['TGV 4704', 'V MAX 320 km/h'], pal: 'tgv', seat: '#a82436', softKeys: '#5cf07a', foot: FOOT, edge: EDGE, joints: false, radius: 0.09, topInset: 0.12,
    colors: { hood: '#26282c', face: '#17191c', desk: '#1e2023', low: '#16181a', wall: '#5f83c9', plate: '#0f1113', screen: '#0a0b0c', bezel: '#6b6f73', metal: '#a6acb2', accent: '#b8e03a', blind: '#26282c', cassette: '#4a6cb0', frame: '#26282c' },
    lever: { x: 0.265, twin: -0.23, d: 0.64, tilt: 25, h: 0.04, grip: 'ball', reach: 0.08, labels: 'left', color: '#121315' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.screen(f2.M, 0.0, 0.142, 0.27, 0.169, 'main', { keys: 'lr', b: 0.022 });
      k.lampRow(k.plate(f2.M, -0.262, 0.17, 0.15, 0.08, { screws: true }), 0, 0.016, 0.026, 0.032, 4); k.print(f2.M, -0.262, 0.075, 0.13, 0.055, 'recorder', 1, null, 'glow');
      const b = k.plate(f2.M, 0.262, 0.133, 0.15, 0.19, { screws: true }); toggles(k, b, 4, -0.052, 0.035, 0.05); k.knob(k.bags.matte, k.at(b, 0, -0.045, 0), 0.022);
      k.speedo(f3.M, 0.0, 0.14, 0.082, { box: [0.215, 0.22], boxDy: -0.003, boxColor: '#0b0c0d', ring: '#7d8287' });
      const p = k.plate(f1.M, 0.0, 0.133, 0.27, 0.215, { screws: true, color: '#24272a' }); k.gauge(p, -0.07, 0.035, 0.05, 0); k.gauge(p, 0.06, 0.035, 0.05, 1); buttons(k, p, -0.085, 0.057, -0.06, ['#e39a20', '#e39a20', '#e8e8e0', '#2f6cc0']);
      k.gauge(f0.M, 0.25, 0.17, 0.05, 2); k.print(k.plate(f0.M, 0.12, 0.15, 0.13, 0.13, { screws: true }), 0, 0, 0.11, 0.09, 'speaker', 0.9); buttons(k, f0.M, 0.21, 0.05, 0.065, ['#c0322a', '#30343a']);
      k.screen(f4.M, -0.2, 0.14, 0.19, 0.15, 'aux', { keys: 'tb', b: 0.022 }); k.handset(f4.M, -0.03, 0.14);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0, d: 0.635, w: 0.39, len: 0.235, h0: 0.045, h1: 0.058, color: '#121315', lid: '#1b1d20' });
      k.paper(lid, 0, 0, 0.13, 0.02);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'wipers']); sideConsole(k, 1, ['horn', 'parking', 'eb', 'door'], { w: 0.4 });
    },
    around(k) { for (const s of [-1, 1]) { const w = k.cornerPanel(s, 0.5); k.print(k.plate(w, 0, k.win.y0 + 0.4, 0.14, 0.14, { d: 0.02, r: 0.06, color: '#1a1c1f' }), 0, 0, 0.082, 0.082, 'speaker', 0.8); } },
  };

  /* The old railcar: green-grey hammered metal, brass rings, cream dials with black figures, ball handle, bakelite knobs. */
  const railcar = {
    old: true, plate: ['CFL 201', 'V MAX 100 km/h'], pal: 'retro', seat: '#6a4630', foot: FOOT, edge: EDGE,
    colors: { hood: '#5f6b5c', face: '#66735f', desk: '#4f3a26', low: '#59654f', wall: '#cfc8ae', plate: '#4a5446', screen: '#1b1812', bezel: '#c7a24a', metal: '#c2a35a', accent: '#c7a24a', blind: '#8a7a55', cassette: '#a89c78', frame: '#7a6a48', pillar: '#b5ac8e' }, railColor: '#c7a24a', hornColor: '#c79a2a',
    lever: { x: 0.245, d: 0.65, tilt: 25, h: 0.03, grip: 'ball', reach: 0.08, labels: 'left', color: '#3b4338' },
    face(k) {
      const [f0, f1, f2, f3, f4] = k.facets;
      k.speedo(f2.M, 0.0, 0.138, 0.1, {});
      for (const [x, i] of [[-0.235, 0], [0.235, 1]]) { k.gauge(f2.M, x, 0.15, 0.062, i); k.label(f2.M, x, 0.068, 0.06); }
      k.screen(f3.M, 0.0, 0.135, 0.24, 0.15, 'main', { b: 0.018 });
      k.gauge(f1.M, -0.07, 0.155, 0.055, 2); k.label(f1.M, -0.07, 0.082, 0.055); k.gauge(f1.M, 0.08, 0.155, 0.055, 3); k.label(f1.M, 0.08, 0.082, 0.055); buttons(k, f1.M, -0.08, 0.055, 0.05, ['#c0322a', '#e8e8e0', '#2f7a45', '#30281e']);
      const p = k.plate(f0.M, 0.2, 0.14, 0.2, 0.2, { screws: true }); k.lampRow(p, 0, 0.065, 0.03, 0.04, 4); toggles(k, p, 5, -0.07, 0.035, -0.045);
      k.print(k.plate(f4.M, -0.22, 0.14, 0.17, 0.2, { screws: true }), 0, 0.03, 0.15, 0.08, 'breakers', 1); k.handset(f4.M, -0.06, 0.14);
    },
    desk(k) {
      const p = k.wedge(k.deskM, { x: -0.03, d: 0.66, w: 0.33, len: 0.19, h0: 0.015, h1: 0.04, color: '#5a432c', lid: '#64492f' }); k.paper(p, 0, 0, 0.12, 0.02);
      sideConsole(k, -1, ['door', 'announce', 'lights', 'wipers']); sideConsole(k, 1, ['horn', 'parking', 'door'], { w: 0.34 }); k.make.eb(k.deskM, -0.245, 0.86, { key: [0.06, 0.03] });
    },
    around(k) { const w = k.cornerPanel(-1, 0.45); k.extinguisher(w, 0, k.win.y0 + 0.35); k.rail(w, -0.15, k.win.y0 + 0.5, 0.42); },
  };

  TS.cabDesks = { railcar, emu, z2200, kiss, coradia, ic, dosto, hst };
})();
