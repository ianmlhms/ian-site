/* Zuchsimulator: shape, colours and instruments of every train cab (TS.cabDesks), after photos of the real desks. Built by cab-train.js, which hands its kit to face() / desk() / around().
   The driver finds the same things in the same place in all of them: speed display and train display in the middle, lever and emergency brake for the left hand, horn and doors for the right.
   Around them each type keeps its own gauges, switches, radio, telephone and paper: only for the look, they show nothing the displays show.
   foot = the line where the instrument face stands on the desk ([x, z] from the eye, left to right), edge = the front edge of the desk with the same number of corners.
   Facets are the flat pieces of the face between two corners, numbered from the left. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const toggles = (k, M, n, x0, step, y) => { for (let i = 0; i < n; i++) { k.toggle(M, x0 + i * step, y, i % 3 !== 1); k.label(M, x0 + i * step, y - 0.034, step * 0.86); } };
  const buttons = (k, M, x0, step, y, colors) => colors.forEach((c, i) => { k.button(M, x0 + i * step, y, 0.012, c); k.label(M, x0 + i * step, y - 0.026, step * 0.8); });
  const phone = (k, x) => { k.print(k.plate(k.facets[3].M, x - 0.085, 0.135, 0.15, 0.215, { screws: true, color: '#b9bdbb' }), 0, 0, 0.134, 0.196, 'keypad', 0.95); k.handset(k.facets[3].M, x + 0.055, 0.14); };
  const radio = (k, M, x, y) => k.print(k.plate(M, x, y, 0.165, 0.1, { screws: true, color: '#1a1c1b' }), 0, 0, 0.15, 0.07, 'radio', 1, null, 'glow');

  /* CFL Z 2 (Lokalzuch): olive-grey painted steel, pale blue walls. */
  const emu = {
    eyeX: -0.5, pal: 'amber', seat: '#6d6a86',
    colors: { hood: '#656c69', face: '#575d59', desk: '#4c5250', low: '#cfc8a8', wall: '#c2d0dc', plate: '#3a3f3a', screen: '#141513', bezel: '#a9adac', metal: '#a3a7a6', accent: '#b32d2d', blind: '#d9d4c0', cassette: '#8fa1b0', frame: '#8ea2b4', pillar: '#7f909f' },
    foot: [[-0.82, -0.12], [-0.66, -0.72], [-0.41, -0.96], [0.41, -0.97], [0.7, -0.74], [0.9, -0.12]],
    edge: [[-0.6, -0.1], [-0.46, -0.5], [-0.27, -0.655], [0.27, -0.66], [0.5, -0.5], [0.66, -0.1]],
    plate: ['CFL 2018', 'V MAX 160 km/h'], lever: { grip: 'ball', reach: 0.075 },
    face(k) {
      const [f0, f1, , , f4] = k.facets, p = k.plate(f1.M, -0.055, 0.132, 0.215, 0.215, { screws: true });
      k.gauge(p, -0.05, 0.045, 0.042, 2); k.gauge(p, 0.05, 0.045, 0.042, 3); toggles(k, p, 5, -0.078, 0.039, -0.045);
      k.gauge(f1.M, 0.112, 0.195, 0.044, 0); k.label(f1.M, 0.112, 0.138, 0.05); k.gauge(f1.M, 0.112, 0.085, 0.044, 1);
      phone(k, 0); k.print(k.plate(f0.M, 0.205, 0.14, 0.17, 0.1, { screws: true }), 0, 0, 0.15, 0.056, 'breakers', 1); radio(k, f4.M, -0.2, 0.14);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0.02, d: 0.645, w: 0.27, len: 0.2, h0: 0.02, h1: 0.045, color: '#4b514b', lid: '#565c56' });
      k.paper(lid, -0.03, 0, 0.118, 0.03); k.print(lid, 0.082, 0.05, 0.06, 0.02, 'plate', 0.8);
    },
    around(k) {   // the steel box, the extinguisher and the grab rail on the left
      const w = k.cornerPanel(-1, 0.45), box = k.plate(w, -0.005, k.win.y0 + 0.27, 0.24, 0.2, { d: 0.09, r: 0.012, color: k.C.cassette });
      k.print(k.plate(box, 0, 0.005, 0.15, 0.115, { d: 0.003, color: '#0e1012' }), 0, 0, 0.14, 0.105, 'sheen', 1); k.print(box, 0, -0.08, 0.07, 0.022, 'plate', 0.9);
      k.extinguisher(w, 0, k.win.y0 + 0.45); k.rail(w, -0.18, k.win.y0 + 0.5, 0.42);
    },
  };

  /* the console line that most of the desks share, seat in the middle of the cab */
  const FOOT = [[-0.86, -0.12], [-0.68, -0.72], [-0.41, -0.96], [0.41, -0.96], [0.68, -0.72], [0.86, -0.12]];
  const EDGE = [[-0.64, -0.1], [-0.48, -0.5], [-0.27, -0.655], [0.27, -0.655], [0.48, -0.5], [0.64, -0.1]];

  /* CFL 2400 (Regionalzuch): light grey moulded cab. */
  const coradia = {
    seat: '#3a3f47', radius: 0.1, edgeRadius: 0.16, joints: false,
    foot: [[-0.88, -0.12], [-0.72, -0.72], [-0.41, -0.95], [0.41, -0.95], [0.72, -0.72], [0.88, -0.12]], edge: EDGE,
    colors: { hood: '#565b61', face: '#33373c', desk: '#6d737a', low: '#9da3a9', wall: '#d6d9dc', plate: '#24272b', screen: '#0d0f11', bezel: '#c2c7cc', metal: '#c6cbd0', accent: '#d02a35', blind: '#8d9399', cassette: '#c4c8cc', frame: '#b9bec3' },
    plate: ['CFL 2405', 'V MAX 160 km/h'], lever: { grip: 'paddle', reach: 0.085 },
    face(k) {
      const [f0, f1, , , f4] = k.facets;
      radio(k, f1.M, -0.06, 0.18); buttons(k, f1.M, -0.12, 0.04, 0.085, ['#e8e8e0', '#30343a', '#e8e8e0', '#2f6cc0']); k.gauge(f1.M, 0.1, 0.18, 0.04, 0); k.gauge(f1.M, 0.1, 0.08, 0.04, 1);
      phone(k, 0); toggles(k, k.plate(f0.M, 0.2, 0.14, 0.18, 0.14, { screws: true }), 4, -0.06, 0.04, 0.02); k.print(k.plate(f4.M, -0.2, 0.135, 0.17, 0.1), 0, 0, 0.15, 0.056, 'breakers', 1);
    },
    desk(k) {
      const p = k.plate(k.deskM, 0.02, 0.75, 0.27, 0.16, { r: 0.025, color: '#4b5056' });
      k.paper(p, -0.055, 0, 0.108, 0); k.print(p, 0.065, 0.045, 0.07, 0.022, 'plate', 0.85); k.knob(k.bags.matte, k.at(p, 0.04, -0.02, 0), 0.016); k.knob(k.bags.matte, k.at(p, 0.09, -0.02, 0), 0.016);
      k.gooseneck(0.56, k.lipY + 0.012, -0.92, [[-0.01, 0.08, 0.01], [-0.05, 0.14, 0.04]]);
    },
    around(k) { for (const s of [-1, 1]) k.print(k.plate(k.cornerPanel(s, 0.5), 0, k.win.y0 + 0.5, 0.22, 0.22, { d: 0.02, r: 0.03, color: '#e3e5e7' }), 0, 0, 0.16, 0.16, 'speaker', 0.8); },
  };

  /* CFL 3000 (Intercity): grey painted steel. */
  const ic = {
    eyeX: -0.5, pal: 'amber', seat: '#3c4a3f', foot: emu.foot, edge: emu.edge,
    colors: { hood: '#a9b0b5', face: '#8a9298', desk: '#7e878e', low: '#c26a24', wall: '#8d9dab', plate: '#17191b', screen: '#101113', bezel: '#33373a', metal: '#c0c5c9', accent: '#d07a1a', blind: '#3a3f44', cassette: '#76858f', frame: '#6f7e8b', pillar: '#7d8b97' },
    plate: ['CFL 3004', 'V MAX 200 km/h'], lever: { grip: 'stick', reach: 0.08, color: '#121315' },
    face(k) {
      const [f0, f1, , f3, f4] = k.facets, a = k.plate(f1.M, 0, 0.133, 0.29, 0.215, { screws: true }), b = k.plate(f3.M, -0.09, 0.133, 0.165, 0.215, { screws: true });
      k.gauge(a, -0.075, 0.03, 0.052, 0); k.label(a, -0.075, -0.04, 0.05); k.gauge(a, 0.06, 0.03, 0.052, 1); k.label(a, 0.06, -0.04, 0.05); buttons(k, a, -0.1, 0.05, -0.068, ['#e8e8e0', '#30343a', '#e8e8e0', '#e3b020', '#30343a']);
      k.gauge(b, -0.04, 0.055, 0.031, 2); k.gauge(b, 0.04, 0.055, 0.031, 3); toggles(k, b, 4, -0.055, 0.037, -0.035); k.handset(f3.M, 0.055, 0.14);
      radio(k, f0.M, 0.21, 0.14); k.print(k.plate(f4.M, -0.215, 0.135, 0.15, 0.215, { screws: true, color: '#b9bdbb' }), 0, 0, 0.134, 0.196, 'keypad', 0.95);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0.02, d: 0.645, w: 0.28, len: 0.2, h0: 0.025, h1: 0.045, color: '#151617', lid: '#1e2022' });
      for (let i = 0; i < 3; i++) k.print(lid, 0.07, 0.055 - i * 0.024, 0.09, 0.012, 'white', 1, '#e8641e');
      k.paper(lid, -0.055, 0, 0.115, 0.03);
    },
    around(k) {
      const w = k.cornerPanel(-1, 0.45);
      k.print(k.plate(w, 0, k.win.y0 + 0.3, 0.17, 0.2, { d: 0.04, r: 0.01, color: '#a7b3bd' }), 0, 0.01, 0.13, 0.07, 'breakers', 1);
      k.print(w, 0, k.win.y0 + 0.5, 0.15, 0.047, 'plate', 0.95); k.rail(w, -0.17, k.win.y0 + 0.5, 0.42);
    },
  };

  /* CFL 4000 (Grousse Zuch): pale blue-grey moulded console. */
  const dosto = {
    eyeX: -0.55, topInset: 0.13, pal: 'light', seat: '#45437f', radius: 0.09, edgeRadius: 0.16, joints: false, foot: emu.foot, edge: emu.edge,
    colors: { hood: '#a3b3c0', face: '#7f8f9d', desk: '#a9bac8', low: '#b4c3cf', wall: '#b9c9d6', plate: '#15171a', screen: '#0c0d0f', bezel: '#1d1f22', metal: '#d3d8dc', accent: '#d02a35', blind: '#5c6670', cassette: '#a3b2bf', frame: '#1f2225', pillar: '#a3b2bf' },
    plate: ['CFL 4009', 'V MAX 140 km/h'], lever: { grip: 'stick', reach: 0.085 },
    face(k) {
      const [f0, f1, , , f4] = k.facets, p = k.plate(f1.M, 0, 0.133, 0.28, 0.215, { r: 0.012 });
      k.gauge(p, -0.075, 0.03, 0.05, 0); k.gauge(p, 0.055, 0.03, 0.05, 1); toggles(k, p, 6, -0.105, 0.042, -0.05);
      phone(k, 0); radio(k, f0.M, 0.2, 0.14); k.print(k.plate(f4.M, -0.2, 0.135, 0.17, 0.1), 0, 0, 0.15, 0.056, 'breakers', 1);
    },
    desk(k) {
      k.paper(k.deskM, -0.045, 0.75, 0.115, 0.012); k.paper(k.deskM, 0.078, 0.75, 0.115, -0.012);
      k.gooseneck(0.72, k.lipY + 0.012, -0.86, [[-0.01, 0.1, 0.0], [0.05, 0.2, 0.03], [0.05, 0.28, 0.05]]);
    },
    around(k) {
      const w = k.cornerPanel(-1, 0.5), p = k.plate(w, 0, k.win.y0 + 0.42, 0.075, 0.34, { d: 0.01, r: 0.01, screws: true });
      for (const y of [0.12, 0.06, 0.005]) k.button(p, 0, y, 0.012, '#30343a'); k.knob(k.bags.matte, k.at(p, 0, -0.055, 0), 0.018); k.button(p, 0, -0.125, 0.016, '#e8e8e0');
      k.rail(w, -0.17, k.win.y0 + 0.5, 0.42);
    },
  };

  /* TGV Duplex: black desk in a blue cab, red seat. */
  const hst = {
    pal: 'tgv', seat: '#a82436', foot: FOOT, edge: EDGE, joints: false, radius: 0.09, topInset: 0.12, sideWindow: { gap: 0.07, len: 1.05 },
    colors: { hood: '#26282c', face: '#17191c', desk: '#1e2023', low: '#16181a', wall: '#5f83c9', plate: '#0f1113', screen: '#0a0b0c', bezel: '#6b6f73', metal: '#a6acb2', accent: '#b8e03a', blind: '#26282c', cassette: '#4a6cb0', frame: '#26282c' },
    plate: ['TGV 4704', 'V MAX 320 km/h'], lever: { grip: 'ball', reach: 0.08, color: '#121315' },
    face(k) {
      const [f0, f1, , f3, f4] = k.facets, p = k.plate(f1.M, 0, 0.133, 0.27, 0.215, { screws: true, color: '#24272a' }), b = k.plate(f3.M, -0.09, 0.133, 0.16, 0.2, { screws: true, color: '#24272a' });
      k.gauge(p, -0.07, 0.035, 0.05, 0); k.gauge(p, 0.06, 0.035, 0.05, 1); buttons(k, p, -0.085, 0.057, -0.06, ['#e39a20', '#e8e8e0', '#e8e8e0', '#2f6cc0']);
      k.gauge(b, 0, 0.045, 0.042, 2); toggles(k, b, 4, -0.052, 0.035, -0.045); k.handset(f3.M, 0.055, 0.14);
      radio(k, f0.M, 0.2, 0.14); k.print(k.plate(f4.M, -0.2, 0.14, 0.15, 0.215, { color: '#b9bdbb' }), 0, 0, 0.134, 0.196, 'keypad', 0.95);
    },
    desk(k) {
      const lid = k.wedge(k.deskM, { x: 0.02, d: 0.635, w: 0.29, len: 0.215, h0: 0.025, h1: 0.045, color: '#121315', lid: '#1b1d20' });
      k.paper(lid, -0.03, 0, 0.12, 0.02); k.print(lid, 0.09, 0.055, 0.07, 0.022, 'plate', 0.8);
    },
    around(k) { for (const s of [-1, 1]) k.print(k.plate(k.cornerPanel(s, 0.5), 0, k.win.y0 + 0.4, 0.14, 0.14, { d: 0.02, r: 0.06, color: '#1a1c1f' }), 0, 0, 0.082, 0.082, 'speaker', 0.8); },
  };

  /* measures relative to the driver's eye (x) and to the edge of the desk (d) */
  const layout = {
    screens: { h: 0.196, y: 0.136, drive: -0.226, train: 0.16 },
    lever: { x: -0.42, d: 0.64 }, eb: { x: -0.22, d: 0.745 }, horn: { x: 0.26, d: 0.745 }, doors: { x: 0.43, d: 0.745 },
  };

  TS.cabDesks = { emu, coradia, ic, dosto, hst };
  TS.cabLayout = layout;
})();
