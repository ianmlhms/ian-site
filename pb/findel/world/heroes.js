/* The buildings people know: terminal, pier, walkway, tower, hangars, cargo centre, fire station. Sizes from LiDAR and OpenStreetMap, looks from photos. */
import { PAT } from './solid.js';

const WHITE = 0xe9ebe9, CONCRETE = 0xb4ada0, TEAL = 0x6f9a98, WOOD = 0xb98a5a;
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/** Terminal A: a glass hall under one big roof that ends in a sharp edge far outside the glass; towards the apron a lower wing with the gates */
function terminalA(s) {
  s.seed = 3; const X0 = 694, X1 = 804, land = 10;
  s.prism(rect(698.5, -642, 800, -545), 0, 20.6, TEAL, PAT.hall, { roof: null });
  s.prism(rect(698, -642.6, 700.5, -600), 0, 13.4, CONCRETE, PAT.stone, { roof: CONCRETE, roofPat: 0 }); s.prism(rect(798, -642.6, 800.6, -600), 0, 13.4, CONCRETE, PAT.stone, { roof: CONCRETE, roofPat: 0 });
  /* roof: [z, top, underside]; gently curved, thin at the land side edge */
  const cut = [[-658.5, 25.4, 24.9], [-650, 25.35, 22.4], [-641.5, 25.0, 20.2], [-622, 24.3, 20.2], [-600, 23.9, 20.2], [-578, 24.0, 20.2], [-558, 24.4, 20.2], [-545.5, 24.9, 20.2], [-537.5, 25.3, 24.6]];
  for (let i = 1; i < cut.length; i++) {
    const [za, ta, ba] = cut[i - 1], [zb, tb, bb] = cut[i];
    s.quad([X0, tb, zb], [X1, tb, zb], [X1, ta, za], [X0, ta, za], 0x74797a, i > 3 && i < 7 ? PAT.panels : PAT.panels, { v0: -zb });
    s.quad([X0, ba, za], [X1, ba, za], [X1, bb, zb], [X0, bb, zb], 0xd9ddc8, PAT.soffit, { v0: za });
    s.quad([X0, ba, za], [X0, bb, zb], [X0, tb, zb], [X0, ta, za], 0x667071, PAT.panels, { u0: za, uv: [[za, ba], [zb, bb], [zb, tb], [za, ta]] });
    s.quad([X1, bb, zb], [X1, ba, za], [X1, ta, za], [X1, tb, zb], 0x667071, PAT.panels, { uv: [[zb, bb], [za, ba], [za, ta], [zb, tb]] });
  }
  s.quad([X1, 24.9, -658.5], [X0, 24.9, -658.5], [X0, 25.4, -658.5], [X1, 25.4, -658.5], 0x5a6162); s.quad([X0, 24.6, -537.5], [X1, 24.6, -537.5], [X1, 25.3, -537.5], [X0, 25.3, -537.5], 0x5a6162);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) { const x = 714 + k * 8.8, z = [-631, -600, -567][r]; s.box(x, z, 4.6, 4.6, 23.6, 25.1, 0xcfd3d0, PAT.plain, { roof: 0x7f98a0, roofPat: PAT.glass }); s.box(x, z + 9, 5.4, 3, 23.6, 24.9, 0x8c9192, PAT.ribs, { roof: 0x6b7072 }); }
  for (const z of [-650, -640]) for (let k = 0; k < 5; k++) if (z > -645 || k % 4 === 0) s.tube(700.5 + k * 24.6, z + 0.2, 0.75, 0.75, land - 1, z > -645 ? 20.4 : 22.6, 0xb9bdb9, { seg: 8 });
  for (let k = 0; k <= 12; k++) { const x = 699.5 + k * 8.2; for (const d of [-2.6, 2.6]) s.beam([x, 10.4, -542], [x + d, 24.7, -538.6], 0.42, 0xd6d9d6); }
  s.word('FINDEL', 749, 16.6, -642.3, Math.PI, 3.6, 0xf4f7ee, { depth: 0.35 }); s.word('LUXEMBOURG', 749, 22.8, -537.9, 0, 2.6, 0xf4f7ee, { depth: 0.5 });
  /* gate wing */
  s.seed = 5; s.prism(rect(675, -553.5, 823, -529.4), 0, 4.2, 0x8d918d, PAT.bays, { roof: null }); s.prism(rect(674.6, -553.9, 823.4, -529), 4.2, 9.8, TEAL, PAT.glass, { roof: 0x8b8e8b, roofPat: PAT.louvre }); s.prism(rect(674, -554.4, 824, -528.2), 9.8, 10.7, 0xdfe2de, PAT.panels, { roof: 0x7e827f, roofPat: PAT.louvre });
  s.prism(rect(674.2, -554, 823.8, -528.6), 3.9, 4.6, 0xdfe2de, 0, { roof: 0xc9ccc8, roofPat: 0 });
  /* the forecourt is a deck at the level of the avenue, 10 m above the apron: kerb, two lanes, bollards, bus shelters */
  s.seed = 1; s.prism(rect(676, -684, 850, -642), 0, land, 0xa7a196, PAT.stone, { roof: 0xb7b0a3, roofPat: PAT.stone }); const strip = (x0, z0, x1, z1, c, up = 0.06) => s.quad([x0, land + up, z1], [x1, land + up, z1], [x1, land + up, z0], [x0, land + up, z0], c);
  strip(676, -671.5, 850, -663, 0x64625c); for (let x = 680; x < 846; x += 9) strip(x, -667.4, x + 4, -667.1, 0xf2f1ea, 0.1); strip(676, -663.2, 850, -662.9, 0xf2f1ea, 0.1);
  for (let k = 0; k < 24; k++) s.box(696 + k * 4.6, -661.6, 0.3, 0.3, land, land + 1, 0x3a3f42); for (const x of [700, 730, 770]) { s.box(x, -677, 14, 2.6, land + 2.7, land + 2.95, 0x4a5052, 0, { bottom: true }); s.box(x, -678.1, 13.4, 0.1, land, land + 2.7, 0x9cc0c4, PAT.glass); }
  for (const x of [690, 838]) s.box(x, -652, 14, 5, land, land + 0.9, 0x8d4f34, 0, { roof: 0x6f8f45, roofPat: PAT.gravel });
}

function pier(s) {
  s.within('zone:pier', () => {
    s.seed = 8; s.prism(rect(458, -566, 472, -409.6), 0, 3.9, 0xb9bcb6, PAT.bays, { roof: null }); s.prism(rect(457.6, -566.4, 472.4, -409.2), 3.9, 7.6, TEAL, PAT.glass, { roof: null }); s.prism(rect(457, -567, 473, -408.6), 7.6, 8.5, WHITE, PAT.panels, { roof: 0x9b9d98, roofPat: PAT.gravel });
    for (let z = -556; z < -415; z += 14) s.box(465, z, 5, 7, 8.5, 9.6, 0xd4d8d4, 0, { roof: 0x86a0a8, roofPat: PAT.glass });
    s.word('B', 465, 6, -409.1, 0, 2.6, 0xf2c11c);
    /* walkway to the main hall: a glass tube on slim legs, slightly uphill */
    s.seed = 9; const N = 12, X = (k) => 472.4 + (674.6 - 472.4) * k / N, Y = (k) => 4.3 + 0.8 * k / N;
    for (let k = 0; k < N; k++) {
      const a = X(k), b = X(k + 1), ya = Y(k), yb = Y(k + 1), z0 = -561.6, z1 = -553.6;
      s.quad([a, ya, z1], [b, yb, z1], [b, yb + 3.5, z1], [a, ya + 3.5, z1], TEAL, PAT.glass, { u0: a }); s.quad([b, yb, z0], [a, ya, z0], [a, ya + 3.5, z0], [b, yb + 3.5, z0], TEAL, PAT.glass, { u0: -b });
      s.quad([a, ya + 3.5, z1 + 0.4], [b, yb + 3.5, z1 + 0.4], [b, yb + 4.1, z1 + 0.4], [a, ya + 4.1, z1 + 0.4], WHITE); s.quad([b, yb + 3.5, z0 - 0.4], [a, ya + 3.5, z0 - 0.4], [a, ya + 4.1, z0 - 0.4], [b, yb + 4.1, z0 - 0.4], WHITE);
      s.quad([a, ya + 4.1, z1 + 0.4], [b, yb + 4.1, z1 + 0.4], [b, yb + 4.1, z0 - 0.4], [a, ya + 4.1, z0 - 0.4], 0xa9aca8, PAT.gravel); s.quad([a, ya, z0], [b, yb, z0], [b, yb, z1], [a, ya, z1], 0x9a9c98); s.quad([a, ya - 0.5, z1 + 0.3], [b, yb - 0.5, z1 + 0.3], [b, yb, z1 + 0.3], [a, ya, z1 + 0.3], WHITE);
      if (k) for (const z of [-560.6, -554.6]) s.tube(a, z, 0.35, 0.35, 0, ya, 0xc8cbc7, { seg: 6 });
    }
  });
}

/** the long timber office house beside the terminal: floors shifted against each other, gardens on the steps */
function skypark(s) {
  const X0 = 312, X1 = 628, N = 14, wave = (k, f) => Math.sin(k / N * Math.PI * 2.0 + f * 0.55) * (2.5 + f * 0.5) + (f - 2.5) * 0.9;
  for (let f = 0; f < 6; f++) {
    const y0 = f * 4.1, y1 = y0 + 4.1, d0 = f < 4 ? 0 : 5 + (f - 4) * 7;
    for (let k = 0; k < N; k++) {
      if (f > 3 && (k < f - 3 || k > N - 2 - (f - 3) || (f === 5 && k > 6 && k < 9))) continue;
      s.seed = 20 + f; const a = X0 + (X1 - X0) * k / N, b = X0 + (X1 - X0) * (k + 1) / N, wa = wave(k, f), wb = wave(k + 1, f), sa = -597 + wa - d0 * 0.5, sb = -597 + wb - d0 * 0.5, na = -649 + wa * 0.7 + d0 * 0.5, nb = -649 + wb * 0.7 + d0 * 0.5, t = y1 - 0.75;
      s.quad([a, y0, sa], [b, y0, sb], [b, t, sb], [a, t, sa], 0x8f8f86, PAT.glass, { u0: a }); s.quad([b, y0, nb], [a, y0, na], [a, t, na], [b, t, nb], 0x8f8f86, PAT.glass, { u0: -b });
      s.quad([a, t, sa + 1.9], [b, t, sb + 1.9], [b, y1 + 0.35, sb + 1.9], [a, y1 + 0.35, sa + 1.9], WOOD, PAT.wood); s.quad([b, t, nb - 1.9], [a, t, na - 1.9], [a, y1 + 0.35, na - 1.9], [b, y1 + 0.35, nb - 1.9], WOOD, PAT.wood);
      s.quad([a, t, sa], [b, t, sb], [b, t, sb + 1.9], [a, t, sa + 1.9], 0xcaa77a); s.quad([a, y1 + 0.3, sa + 1.9], [b, y1 + 0.3, sb + 1.9], [b, y1 + 0.3, nb - 1.9], [a, y1 + 0.3, na - 1.9], f > 2 ? 0x7e9a55 : 0xb5ad9b, f > 2 ? PAT.gravel : PAT.stone);
      const edge = (x, z0, z1, right) => { const q = [[x, y0, right ? z1 : z0], [x, y0, right ? z0 : z1], [x, t, right ? z0 : z1], [x, t, right ? z1 : z0]]; s.quad(...q, 0x8f8f86, PAT.glass); const e = [[x, t, right ? z1 + 1.9 : z0 - 1.9], [x, t, right ? z0 - 1.9 : z1 + 1.9], [x, y1 + 0.35, right ? z0 - 1.9 : z1 + 1.9], [x, y1 + 0.35, right ? z1 + 1.9 : z0 - 1.9]]; s.quad(...e, WOOD, PAT.wood); };
      if (k === Math.max(0, f - 3) || (f === 5 && k === 9)) edge(a, na, sa, false); if (k === N - 1 - Math.max(0, f - 3) || (f === 5 && k === 6)) edge(b, nb, sb, true);
    }
  }
}

function tower(s) {
  const x = -217.5, z = -345; s.seed = 31;
  s.box(x + 6, z + 1, 26, 17, 0, 4.2, 0xc6c4bc, PAT.office, { roof: 0x9a978f, roofPat: PAT.gravel });
  s.box(x, z, 7.4, 7.4, 0, 8.6, 0x4f7fa8, PAT.panels, { h: 0.785 }); s.box(x, z, 6.4, 6.4, 8.6, 24.5, 0xdedfda, PAT.panels, { h: 0.785 }); s.box(x, z + 4.2, 2.6, 2, 4, 24, 0xb9c6c9, PAT.glass);
  s.tube(x, z, 4.2, 8.4, 24.5, 27.4, 0xc9cbc6, { seg: 12, cap: null, pat: PAT.plain }); s.tube(x, z, 8.8, 8.8, 27.4, 28.5, WHITE, { seg: 16, cap: 0x9ea19c });
  s.tube(x, z, 8.7, 8.7, 29.2, 29.35, 0xd9dbd6, { seg: 16, cap: null });
  s.tube(x, z, 4.9, 6.3, 28.5, 32.6, 0x5fb0ac, { seg: 10, pat: PAT.hall }); s.tube(x, z, 6.9, 6.9, 32.6, 33.5, WHITE, { seg: 16, cap: 0xd0d2cd }); s.tube(x, z, 6.2, 6.9, 32.3, 32.6, WHITE, { seg: 16, cap: null });
  s.tube(x, z, 2.2, 1.8, 33.5, 35.2, 0xd7dad6, { seg: 8, cap: 0xb9bcb8 }); s.tube(x, z, 0.14, 0.08, 35.2, 42, 0xd23b33, { seg: 5 }); for (const [a, b] of [[3, 2], [-3, 2.5], [1, -4]]) s.tube(x + a, z + b, 0.08, 0.05, 33.5, 37, 0xdddddd, { seg: 4 });
}

/** the maintenance hall of the jumbos on the south side: four curved roofs one behind the other, a red door wall to the airfield */
function jumboHall(s) {
  const X0 = -1287, X1 = -1091, bays = [[499, 521, 31, 34.2], [521, 544, 34, 37.8], [544, 568, 35, 39], [568, 598, 33, 40.5]]; s.seed = 41;
  s.quad([X1, 0, 499], [X0, 0, 499], [X0, 29.5, 499], [X1, 29.5, 499], 0xe5312c, PAT.door);
  bays.forEach(([z0, z1, low, high], b) => {
    const n = 5, line = []; for (let k = 0; k <= n; k++) { const f = k / n; line.push([z0 + (z1 - z0) * (b === 3 ? f : f), b === 0 ? 29.5 + (high - 29.5) * Math.sin(Math.min(1, f * 1.9) * Math.PI / 2) - 1.8 * Math.max(0, f - 0.5) * 2 : high - (high - low) * f ** (b === 3 ? 1.9 : 1.25)]); }
    if (b === 3) line.push([601.5, 20], [602, 0]);
    for (let k = 1; k < line.length; k++) {
      const [za, ya] = line[k - 1], [zb, yb] = line[k]; s.quad([X0, yb, zb], [X1, yb, zb], [X1, ya, za], [X0, ya, za], 0xdfe3e4, PAT.ribs);
      s.quad([X0, 0, za], [X0, 0, zb], [X0, yb, zb], [X0, ya, za], 0xe4e7e7, PAT.ribs, { uv: [[za, 0], [zb, 0], [zb, yb], [za, ya]] }); s.quad([X1, 0, zb], [X1, 0, za], [X1, ya, za], [X1, yb, zb], 0xe4e7e7, PAT.ribs, { uv: [[zb, 0], [za, 0], [za, ya], [zb, yb]] });
    }
    if (b) { const y = bays[b - 1][2] - (b === 1 ? 2 : 1); s.quad([X1, y - 2, z0], [X0, y - 2, z0], [X0, high, z0], [X1, high, z0], 0x9fb4ba, PAT.glass); }
  });
  s.quad([X1 + 0.6, 29.2, 498.6], [X0 - 0.6, 29.2, 498.6], [X0 - 0.6, 30.6, 498.6], [X1 + 0.6, 30.6, 498.6], WHITE);
  s.seed = 42; s.prism(rect(-1284, 602, -1096, 637), 0, 8.8, 0xd9dcda, PAT.office, { roof: 0x9b9d9b });
  /* the smaller white hall beside it */
  s.seed = 43; s.prism(rect(-1418, 499, -1331, 557), 0, 19.5, 0xe2e5e5, PAT.ribs, { roof: 0xc4c8c8, roofPat: PAT.gravel, parapet: 0.8 }); s.quad([-1334, 0, 498.7], [-1415, 0, 498.7], [-1415, 16.5, 498.7], [-1334, 16.5, 498.7], 0x86b7c6, PAT.door); s.prism(rect(-1331, 499, -1313, 575), 0, 8, 0xcfd3d2, PAT.office); s.prism(rect(-1418, 557, -1331, 575), 0, 8, 0xcfd3d2, PAT.office);
  /* radar: concrete tower with a white ball */
  const x = -1031, z = 609; s.seed = 44; s.box(x, z, 9, 9, -2, 40, 0xb3aea3, PAT.stone, { h: 0.5 }); s.box(x, z, 13, 13, 40, 43.4, 0xc3beb3, PAT.stone, { h: 0.5 }); s.box(x, z, 13.4, 13.4, 41, 42.4, 0x5d656a, PAT.glass, { h: 0.5 }); s.box(x + 7.5, z + 1, 1.2, 1.2, -2, 40, 0xb3aea3, PAT.stone); s.dome(x, 48.6, z, 6.6, 0xf1f1ec, { rows: 6, seg: 14, from: -0.8, pat: PAT.plain });
  s.tube(-1058, 574, 1.5, 1.2, -1, 15, 0xe4e3dc, { seg: 8 }); s.tube(-1058, 574, 6.8, 6.8, 15, 15.6, 0xd7d5cc, { seg: 14, cap: 0xd7d5cc }); s.dome(-1058, 18.6, 574, 6.4, 0xefeee8, { rows: 5, seg: 14, from: -0.45 });
}

/** turboprop hangar at the old apron: low white pyramid roof, wide doors */
function propHangar(s, site) {
  const b = site.buildings.find((q) => q.name === 'Luxair Hangar' && q.p[0][1] < 0); if (!b) return; const ring = s.ccw(b.p.slice(0, 4)), cx = ring.reduce((t, p) => t + p[0], 0) / 4, cz = ring.reduce((t, p) => t + p[1], 0) / 4; s.seed = 51;
  s.prism(ring, 0, 13, 0xe5e7e4, PAT.ribs, { roof: null });
  ring.forEach((p, i) => { const q = ring[(i + 1) % 4], out = (v, c) => v + (v - c) * 0.03; s.tri([out(p[0], cx), 12.6, out(p[1], cz)], [out(q[0], cx), 12.6, out(q[1], cz)], [cx, 20, cz], 0xeceeeb, PAT.panels); });
  ring.forEach((p, i) => { const q = ring[(i + 1) % 4], mx = (p[0] + q[0]) / 2 - cx, mz = (p[1] + q[1]) / 2 - cz, l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = mx / Math.hypot(mx, mz), nz = mz / Math.hypot(mx, mz); if (nx < 0.1 || nz < 0.3) return; const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l; s.quad([p[0] + ux * 4 + nx * 0.4, 0, p[1] + uz * 4 + nz * 0.4], [q[0] - ux * 4 + nx * 0.4, 0, q[1] - uz * 4 + nz * 0.4], [q[0] - ux * 4 + nx * 0.4, 10, q[1] - uz * 4 + nz * 0.4], [p[0] + ux * 4 + nx * 0.4, 10, p[1] + uz * 4 + nz * 0.4], 0x4f8fb0, PAT.door); });
}

function cargo(s, site) {
  site.buildings.filter((b) => b.name === 'LuxCargo Handling').forEach((b, i) => {
    s.within('zone:cargo', () => {
      s.seed = 60 + i; s.prism(b.p.slice(0, -1), 0, 10.6, 0xc4cacb, PAT.bays, { roof: 0xa9aeae, roofPat: PAT.gravel, base: -2, parapet: 0.5 });
      if (b.p[0][1] < -780) return;
      /* taller hall along the doors, light bands on the roofs, office heads */
      s.prism(rect(1701, -615, 1726, -322), 10.6, 14.6, 0xdde1e1, PAT.ribs, { roof: 0x9fa5a6, roofPat: PAT.gravel }); s.prism(rect(1700, -322, 1796, -300), 0, 13.6, 0x7fa9ad, PAT.office, { roof: 0x9a9d9c }); s.prism(rect(1461, -618, 1570, -594), 10.6, 14.4, 0xdde1e1, PAT.ribs, { roof: 0x9fa5a6, roofPat: PAT.gravel });
      for (const x of [1744, 1768]) s.box(x, -470, 3, 270, 10.6, 12, 0xd7dcdc, 0, { roof: 0x9fc0c8, roofPat: PAT.glass }); for (const z of [-672, -648]) s.box(1620, z, 270, 3, 10.6, 12, 0xd7dcdc, 0, { roof: 0x9fc0c8, roofPat: PAT.glass });
      s.word('CARGO CENTER', 1700.6, 8.6, -455, -Math.PI / 2, 3.2, 0xf4f7ee);
    });
  });
  /* the two big halls behind the stands G: OSM plans, the lower front has doors to the apron */
  s.seed = 70; s.word('FRACHT', 200, 7, -416.6, 0, 2.6, 0xf4f7ee);
}

function fireStation(s, site) {
  const b = site.buildings.find((q) => q.name === 'CIS Findel'); if (!b) return; s.seed = 81; const ring = s.ccw(b.p.slice(0, -1));
  s.prism(ring, 0, 9.4, 0xd9d3c6, PAT.stone, { roof: 0x8f8c85, base: -5, parapet: 0.6 });
  let best = null; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nz = (q[0] - p[0]) / l; if (nz > 0.8 && (!best || l > best.l)) best = { p, q, l }; });
  const { p, q, l } = best, ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, n = Math.floor((l - 6) / 6.2);
  for (let k = 0; k < n; k++) { const a = 4 + k * 6.2, at = (u, y) => [p[0] + ux * u - uz * 0.35, y, p[1] + uz * u + ux * 0.35]; s.quad(at(a, 0), at(a + 4.8, 0), at(a + 4.8, 5), at(a, 5), 0xc62f28, PAT.door); }
  s.box(p[0] + ux * (l - 3) + uz * 6, p[1] + uz * (l - 3) - ux * 6, 5, 5, 0, 17, 0xc9c3b6, PAT.stone, { h: Math.atan2(uz, ux) });
}

export function buildHeroes(chunk, site) {
  const home = chunk(640, -600); terminalA(home); pier(home); skypark(home);
  tower(chunk(-217, -345)); jumboHall(chunk(-1190, 560)); propHangar(chunk(-640, -320), site); cargo(chunk(1640, -500), site); fireStation(chunk(-690, -380), site);
}
