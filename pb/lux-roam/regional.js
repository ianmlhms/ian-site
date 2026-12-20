// Country sites share Kart's batching, frame, masonry, tower and roof builders
// with Lux Drive's window, moulding and portal profiles. EPSG:2169, metres.
import { KL, furnace } from './kart.js';
import { PALETTE as C } from './landmark-palette.js';
import { edgeFrame, roundArch, windowGrid, course, panel, slab } from './landmark-facade.js';
import { paint } from './landmark-soup.js';
const L = KL.lm,
  glass = [0.14, 0.18, 0.22],
  iron = [0.25, 0.25, 0.26],
  slate = C.slateGrey;
const ochre = [0.7, 0.57, 0.39],
  white = [0.96, 0.94, 0.87],
  cream = C.sandstoneLight;
const flagColors = [
  [0.85, 0.13, 0.18],
  [1, 1, 1],
  [0.12, 0.66, 0.92],
];

function corners(f, x, z, w, d) {
  const F = L.frame(f);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => {
    const [u, , v] = F(x + (w * i) / 2, 0, z + (d * j) / 2);
    return [u, v];
  });
}
function flag(B, f, x, y, z, colors = flagColors, k = 1, vertical = false) {
  L.cyl(B, f, x, y, z, 0.063, 0.042, 6 * k, 6, C.concrete);
  L.sphere(B, f, x, y + 6 * k, z, 0.09, 6, C.clockFace);
  const F = L.frame(f);
  const point = (u, v) =>
    F(x + u * 2.35 * k, y + (4.5 + v * 1.35 - u * 0.18) * k, z + (0.27 * Math.sin(u * 6.4) + u * 0.47) * k);
  const n = colors.length;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < 6; i++) {
      const a = vertical ? (j + i / 6) / n : i / 6,
        b = vertical ? a + 1 / (6 * n) : a + 1 / 6;
      const top = vertical ? 1 : 1 - j / n,
        low = vertical ? 0 : top - 1 / n;
      B.quad(point(a, low), point(a, top), point(b, top), point(b, low), paint(colors[j], i, 0.12));
    }
}
function hall(B, f, x, z, w, d, h, rise, tint, style = 'manor') {
  const y = f.y,
    ring = corners(f, x, z, w, d);
  L.box(B, f, x, -8, z, w, h + 8, d, 0, tint);
  const roof = style === 'spa' ? [0.36, 0.4, 0.39] : slate;
  L.gableX(B, f, x, h, z, w, d, rise, roof, 0.6);
  const bays = Math.max(2, Math.floor(w / 4.2));
  for (let j = 0; j < 4; j++) {
    const side = edgeFrame(ring, j),
      n = j % 2 ? Math.max(1, Math.floor(d / 4.4)) : bays;
    course(B, side, y + h - 0.45, y + h, 0.32, cream);
    if (style === 'basilica') {
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) * side.len) / n;
        roundArch(B, side, u, y + h - 6.5, 1.55, 4.2, cream, glass);
        if (i) slab(B, side, u - 2.4, u - 1.6, y - 1, y + h - 1, 0.64, ochre);
      }
      continue;
    }
    if (style === 'vianden') {
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) * side.len) / n;
        for (const v of [-0.68, 0.68]) roundArch(B, side, u + v, y + h - 4.3, 1.04, 2, cream, glass, 6);
      }
      course(B, side, y + h - 5, y + h - 4.6, 0.33, C.sandstoneDark);
    }
    const floorH = 4.1,
      pad = style === 'vianden' ? 5 : 0;
    const rows = Math.max(1, Math.floor((h - pad) / floorH));
    windowGrid(B, side, {
      s0: 0,
      s1: side.len,
      y0: y + h - pad - floorH * rows + 1,
      rows,
      floorH,
      w: 1.28,
      h: 2.1,
      pitch: side.len / n,
      frame: C.bridgeStoneLight,
      glass: style === 'spa' ? C.glassTeal : glass,
      key: j,
    });
  }
  if (rise > 3)
    for (const s of [-1, 1]) {
      const dormers = Math.ceil(bays / 2);
      for (let i = 0; i < dormers; i++) {
        const u = x + w * ((i + 0.5) / dormers - 0.5),
          v = z + s * d * 0.38;
        L.box(B, f, u, h + 0.15, v, 1.75, 2.1, 2.1, 0, tint);
        L.gable(B, f, u, h + 2.25, v, 1.8, 2.2, 1.1, C.slateBlack, 0.15);
        L.box(B, f, u, h + 0.47, v + 1.08 * s, 0.96, 1.46, 0.1, 0, glass);
      }
    }
  return ring;
}
function turret(B, f, x, z, r, h, spire, stone) {
  const F = L.frame(f);
  const cylinder = (bottom, top, r0, r1, col) =>
    L.cyl(B, f, x, bottom, z, r0, r1, top - bottom, 16, col, { capTop: true });
  cylinder(-10, h, r * 1.07, r, stone);
  cylinder(h - 2, h - 0.3, r * 1.06, r * 1.08, KL.shade(stone, 1.06));
  cylinder(h - 0.45, h + 0.03, r * 1.1, r * 1.1, cream);
  for (let i = 0; i < 12; i++) {
    const a = (2 * Math.PI * i) / 12;
    const panel = (y, r, width, height, c) =>
      L.box(B, f, x + Math.sin(a) * r, y, z + Math.cos(a) * r, width, height, 0.16, a, c);
    if (i % 2 === 0) panel(h - 5.3, r * 1.012, 0.45, 1.72, glass);
    panel(h - 1.77, r * 1.065, 0.36, 1.01, iron);
    if (!spire) panel(h, r * 0.96, r * 0.34, 0.58, stone);
  }
  if (spire) {
    cylinder(h, h + spire * 0.2, r * 1.26, r * 0.82, slate);
    cylinder(h + spire * 0.2, h + spire, r * 0.83, 0.09, C.slateBlack);
    L.bar(B, F(x, h + spire, z), F(x, h + spire + 1.45, z), 0.09, iron);
    L.sphere(B, f, x, h + spire + 0.2, z, 0.24, 7, C.clockFace);
  }
}
function curtain(B, m, world, f, h, stone, ruin) {
  const y = f.y;
  for (let i = 0; i < m.ring.length; i++) {
    const e = edgeFrame(m.ring, i);
    const height = h + (ruin ? Math.round(Math.sin(i * 2.9) * 4) : 0),
      Y = y + height;
    const n = Math.max(1, Math.floor(e.len / 2.5));
    const [x, , z] = e.at(e.len / 2, 0),
      low = Math.min(world.bed(...e.a), world.bed(...e.b), y) - 6;
    B.box(x, low, z, e.len + 0.45, Y - low, 1.5, e.yaw, paint(stone, i, 0.09));
    for (let j = 0; j < n; j++) {
      const u = ((j + 0.5) * e.len) / n,
        [X, , Z] = e.at(u, 0);
      B.box(
        X,
        Y - 0.07,
        Z,
        (e.len / n) * (ruin ? 0.88 : 0.5),
        ruin ? 0.35 + 2.3 * Math.abs(Math.cos(i * j)) : 0.74,
        1.45,
        e.yaw,
        paint(stone, j + i, 0.08),
      );
      if (j % 2 === 1) {
        panel(B, e, u - 0.23, u + 0.23, Y - 3.1, Y - 1.75, 0.78, glass);
        if (ruin) {
          panel(B, e, u - 0.75, u + 0.75, Y - 7.1, Y - 4.75, 0.78, glass);
          slab(B, e, u - 0.89, u + 0.89, Y - 7.2, Y - 6.92, 1.03, cream);
        }
      }
    }
    if (ruin || e.len > 7) {
      for (let j = 1; j < height / 2; j++) {
        const u = e.len * Math.abs(Math.cos(j * 135 + i));
        panel(
          B,
          e,
          Math.max(0, u - 1.3),
          Math.min(e.len, u + 1.3),
          Y - 2 * j,
          Y - 2 * j + 0.38,
          0.78,
          paint(stone, j, 0.2),
        );
      }
    }
  }
}
function castles(B, m, f, world) {
  const ruin = m.id === 'beaufort';
  const color = ruin ? ochre : m.id === 'clervaux' ? [0.81, 0.78, 0.71] : C.bridgeStoneLight;
  curtain(B, m, world, f, ruin ? 13 : m.id === 'clervaux' ? 3 : 7, color, ruin);
  if (m.id === 'vianden') {
    f.yaw = -0.9;
    hall(B, f, 3, 1, 71, 22, 25, 11, C.sandstone, 'vianden');
    hall(B, f, -33, -5, 20, 19, 21, 9, cream, 'vianden');
    hall(B, f, -7, 19, 64, 11, 11, 5, C.bridgeStoneLight);
    hall(B, f, 41, -2, 16, 19, 23, 9, C.sandstone, 'vianden');
    for (const [x, z, r, h, s] of [
      [-53, 13, 4, 14, 9],
      [26, -10, 2.1, 28, 8],
      [42, 10, 2.5, 24, 7],
      [-34, -15, 2.9, 22, 8],
    ])
      turret(B, f, x, z, r, h, s, cream);
    flag(B, f, -2, 36, 0);
  } else if (m.id === 'clervaux') {
    f.yaw = -0.25;
    hall(B, f, -6, -10, 40, 11, 19, 6, white);
    hall(B, f, 19, -1, 22, 17, 14, 7, white);
    hall(B, f, -19, 6, 15, 20, 14, 6, white);
    hall(B, f, 1, 12, 30, 9, 10, 5, white);
    turret(B, f, -24, -10, 5, 19, 12, white);
    turret(B, f, 27, 6, 4.6, 15, 10, white);
    turret(B, f, 7, -9, 2.4, 22, 10, white);
    L.box(B, f, -7, 6, 11, 8, 15, 9, 0, white);
    L.pyramid(B, f, -7, 21, 11, 9, 5, slate);
    const edge = edgeFrame(corners(f, -7, 11, 8, 9), 2);
    roundArch(B, edge, 4, f.y + 0.1, 4, 3.8, C.sandstone, iron);
    for (const u of [2, 6]) roundArch(B, edge, u, f.y + 16, 1.4, 2.3, cream, glass);
    flag(B, f, -7, 26, 11);
  } else if (m.id === 'bourscheid') {
    f.yaw = 0.05;
    for (const [x, z, h] of [
      [-47, 5, 12],
      [-13, 33, 13],
      [25, 32, 14],
      [55, 12, 12],
      [51, -29, 12],
      [-80, -24, 8],
    ])
      turret(B, f, x, z, 4.8, h, h === 13 ? 7 : 0, color);
    hall(B, f, 6, 9, 31, 17, 17, 10, C.sandstone);
    hall(B, f, -26, -5, 18, 12, 11, 6, cream);
    hall(B, f, 29, -16, 16, 11, 15, 5, ochre);
    const keep = corners(f, 8, -14, 12, 12);
    L.box(B, f, 8, -4, -14, 12, 32, 12, 0, C.sandstone);
    for (let j = 0; j < 4; j++) {
      const face = edgeFrame(keep, j);
      course(B, face, f.y + 26, f.y + 27, 0.38, cream);
      for (const u of [2, 6, 10]) {
        panel(B, face, u - 0.32, u + 0.32, f.y + 21, f.y + 23, 0.08, glass);
        slab(B, face, u - 1, u + 1, f.y + 27, f.y + 29, 0.8, C.sandstone);
      }
    }
    flag(B, f, 8, 28, -14);
  } else {
    turret(B, f, -17, -3, 5.3, 19, 0, ochre);
    turret(B, f, 12, 18, 5, 11, 0, ochre);
    turret(B, f, 17, -14, 4.2, 17, 0, C.sandstone);
    L.box(B, f, 6, -5, 4, 2, 19, 17, 0, ochre);
    L.box(B, f, -5, -5, -10, 7, 23, 7, 0, ochre);
    flag(B, f, -5, 18, -10);
    for (let i = 0; i < 75; i++) {
      const u = Math.sin(i * 27),
        v = Math.cos(7 * i);
      L.sphere(B, f, -16 + u * 3, 11 + v * 4, -8 + u, 0.33 + 0.5 * Math.abs(v), 5, [0.24, 0.39, 0.2]);
    }
  }
}
function basilica(B, f) {
  f.yaw = -0.621;
  const body = hall(B, f, 3, 0, 58, 16, 24, 7, cream, 'basilica');
  for (const s of [-1, 1]) {
    hall(B, f, 2, s * 10, 49, 6.2, 12, 4, C.sandstone, 'basilica');
    const z = s * 9.4;
    L.box(B, f, -28, -5, z, 8.5, 39, 8.5, 0, C.sandstone);
    for (let i = 0; i < 4; i++) {
      const face = edgeFrame(corners(f, -28, z, 8.5, 8.5), i);
      for (const h of [21.4, 27.5, 33.5]) course(B, face, f.y + h, f.y + h + 0.55, 0.42, C.bridgeStone);
      for (const u of [3.15, 5.35]) {
        for (const y of [23, 29]) roundArch(B, face, u, f.y + y, 1.42, 2.4, cream, glass);
      }
      for (const u of [0.32, 7.36]) slab(B, face, u, u + 0.82, f.y - 1, f.y + 21, 0.42, cream);
    }
    L.pyramid(B, f, -28, 34, z, 9.3, 12, slate);
    L.cyl(B, f, -28, 46, z, 0.12, 0.08, 1.8, 6, iron);
    L.box(B, f, -28, 47, z, 0.14, 0.13, 1.18, 0, iron);
  }
  const F = L.frame(f);
  const face = edgeFrame(body, 3);
  roundArch(B, face, 8, f.y + 0.1, 4.6, 4.6, C.bridgeStone, [0.29, 0.21, 0.17]);
  for (let j = 0; j < 9; j++) roundArch(B, face, 2 + j * 1.5, f.y + 9, 0.91, 1.52, C.sandstoneDark, glass);
  L.box(B, f, -26.18, 11.38, 0, 0.68, 0.39, 15.92, 0, C.bridgeStone);
  // Stone tracery and the west rose.
  for (let i = 0; i < 24; i++) {
    const p = (j, r, x = -26.17) =>
      F(x, 17 + r * Math.sin((j * Math.PI) / 12), r * Math.cos((j * Math.PI) / 12));
    B.tri(p(0, 0), p(i, 3.38), p(i + 1, 3.38), i % 2 ? glass : C.glassTeal);
    L.bar(B, p(i, 3.38, -26.4), p(i + 1, 3.38, -26.4), 0.46, C.sandstoneDark);
    if (i % 2 === 0) L.bar(B, p(i, 0.15, -26.31), p(i, 3.3, -26.31), 0.16, cream);
  }
}
function thermal(B, f) {
  f.yaw = -0.46;
  hall(B, f, 0, -8, 50, 12, 9, 5, white, 'spa');
  for (const s of [-1, 1]) {
    hall(B, f, s * 21, 1, 13, 22, 10, 5, cream, 'spa');
    L.box(B, f, s * 21, 9.6, 12.3, 13.4, 0.48, 0.8, 0, C.patina);
  }
  L.columns(B, f, -10, 10, 2, 7, -1, 6, 0.37, white);
  L.box(B, f, 0, 5, 1, 24, 0.6, 6, 0, C.patina);
  L.cyl(B, f, 0, -2, 13, 4.3, 4.3, 2.6, 36, cream, { capTop: true });
  L.cyl(B, f, 0, 0.61, 13, 3.92, 3.92, 0.1, 36, [0.24, 0.57, 0.67], { capTop: true });
  L.statue(B, f, 0, 13, 1.5, false);
  const P = L.frame(f);
  for (const s of [-1, 1]) {
    L.bar(B, P(0, 3.3, 13), P(0.81 * s, 4.1, 13.1), 0.23, C.patina);
    for (let i = 0; i < 10; i++) {
      const jet = (t) => P(s * (0.55 + 3 * t), 3.7 + 0.9 * t - 3.85 * t * t, 13);
      L.bar(B, jet(i / 10), jet((i + 1) / 10), 0.063, [0.71, 0.86, 0.92]);
    }
  }
}
function memorial(B, f) {
  f.yaw = 1.48;
  L.box(B, f, 0, -2, 0, 33, 2, 10, 0, C.paving);
  for (const x of [-5, 5]) {
    L.box(B, f, x, 0.48, 2, 5, 0.24, 0.8, 0, cream);
    for (const s of [-1, 1]) L.box(B, f, x + 2.25 * s, 0, 2, 0.25, 0.5, 0.8, 0, cream);
  }
  const [red, w, blue] = flagColors,
    navy = [0.12, 0.21, 0.46],
    yellow = [1, 0.78, 0.08],
    green = [0.1, 0.56, 0.27];
  const flags = [
    [red, w, red],
    [navy, w, red],
    [iron, yellow, red],
    [iron, red, yellow],
    [red, w, blue],
    [green, w, red],
    [red, yellow, red],
    [navy],
    [w, red],
  ];
  flags.forEach((cols, i) => flag(B, f, (i - 4.5) * 3.1, 0, -3.2, cols, 0.97, [1, 2, 5].includes(i)));
  for (const x of [-2.4, 0, 2.4]) {
    L.box(B, f, x, 0.01, -0.45, 1.68, 3.5, 0.45, 0, iron);
    const F = L.frame(f);
    for (let i = 0; i < 10; i++) {
      const point = (j) =>
        F(
          x + (j % 2 ? 0.32 : 0.77) * Math.sin(j * 0.6283),
          2.52 + (j % 2 ? 0.32 : 0.77) * Math.cos(j * 0.6283),
          -0.18,
        );
      B.tri(F(x, 2.52, -0.18), point(i), point(i + 1), C.clockFace);
    }
  }
}
function border(B, f, world, m) {
  const [x, z, u, v] = m.span,
    len = Math.hypot(u - x, v - z);
  f.yaw = -Math.atan2(v - z, u - x);
  f.y = world.near(f.x, f.z).h;
  const P = L.frame(f),
    red = [0.62, 0.21, 0.19],
    blue = [0.07, 0.23, 0.68];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 32; i++) {
      const l = len / 32,
        t = -len / 2 + (i + 0.5) * l;
      for (const y of [0.27, 1.14]) L.box(B, f, t, y, s * 4.68, l + 0.008, 0.09, 0.13, 0, red);
      L.box(B, f, t, -0.8, s * 4.11, l + 0.008, 0.98, 1.27, 0, C.concrete);
      if (s > 0) L.box(B, f, t, -1.05, 0, l + 0.01, 1, 9.4, 0, C.concreteDark);
    }
    for (let i = -Math.floor(len); i <= len; i++)
      L.box(B, f, i / 2, 0.12, s * 4.67, 0.054, 1.09, 0.06, 0, red);
    L.box(B, f, s * 14, -12, 0, 1.2, 11.5, 9.3, 0, C.bridgeStone);
    const X = s * 28,
      Z = s * 4.5;
    L.cyl(B, f, X, 0.15, Z, 0.069, 0.069, 4.1, 6, C.concreteDark);
    L.box(B, f, X, 2.21, Z, 0.12, 2.4, 2, 0, blue);
    for (let j = 0; j < 12; j++) {
      const [a, b, c] = P(X - s * 0.09, 3.41 + 0.76 * Math.cos(j * 0.524), Z + 0.76 * Math.sin(j * 0.524));
      B.sphere(a, b, c, 0.082, 5, [1, 0.85, 0.13]);
    }
    flag(B, f, X - 2 * s, 0.12, Z, s === 1 ? [iron, [0.8, 0.14, 0.1], [1, 0.74, 0.1]] : flagColors);
  }

  // Warp the fittings to the *actual* road profile, including the end ramps.
  const tx = (u - x) / len,
    tz = (v - z) / len;
  for (let i = 0; i < B.p.length; i += 3) {
    const t = Math.max(0, Math.min(len, (B.p[i] - x) * tx + (B.p[i + 2] - z) * tz));
    B.p[i + 1] += world.near(x + t * tx, z + t * tz, f.y).h - f.y;
  }
}
export async function buildSite(m, world, day) {
  if (m.id === 'schiessentuempel') return (await import('./forest-falls.js')).falls(m, world, day);
  const B = new KL.Batch(),
    f = { x: m.x, z: m.z, y: world.height(m.x, m.z), yaw: 0 };
  switch (m.id) {
    case 'belval': {
      f.yaw = -0.35;
      furnace(B, B, f, { k: 1.41, chimney: [-31, 18] });
      const [x, z] = m.other;
      furnace(B, B, { x, z, y: world.height(x, z), yaw: f.yaw }, { k: 1.32 });
      for (let i = 0; i < B.c.length; i++)
        B.c[i] = THREE.ColorManagement.enabled ? Math.pow(B.c[i], 1 / 2.2) : B.c[i];
      break;
    }
    case 'vianden':
    case 'clervaux':
    case 'beaufort':
    case 'bourscheid':
      castles(B, m, f, world);
      break;
    case 'echternach':
      basilica(B, f);
      break;
    case 'mondorf':
      thermal(B, f);
      break;
    case 'schengen':
      memorial(B, f);
      break;
    case 'wasserbillig':
      border(B, f, world, m);
      break;
    case 'moselle': // Vine rows grow from the land mask in scene.js, including outside this district.
      return new THREE.Group();
    default:
      throw Error('Missing landmark ' + m.id);
  }
  const mesh = B.toMesh(day.solid);
  mesh.name = m.id;
  return mesh;
}
