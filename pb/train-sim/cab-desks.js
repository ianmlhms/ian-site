/* Lokféierer: layout and colours of every train cab (TS.cabDesks), compared with photos of the real desks. Built by cab-train.js, which hands its kit to face() / desk() / around().
   foot = the line where the instrument face stands on the desk ([x, z] from the eye, left to right), edge = the front edge of the desk with the same number of corners.
   Facets are the flat pieces of the face between two corners, numbered from the left. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});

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
      k.screen(f2.M, 0.0, 0.133, 0.29, 0.181, 'main', { b: 0.018 });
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

  TS.cabDesks = { emu };
})();
