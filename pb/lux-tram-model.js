/* The outside of the seven-module low-floor city tram, shared by Lux Drive (pb/lux-drive/tram-body.js, as an ES import) and the tram simulator (pb/train-sim/trains.js, as a classic
 * script): one shape, two ways of painting it.  Pure arrays, no THREE: it sets globalThis.LuxTram, so it works in both and in Node (node pb/lux-tram-model.js runs the self-check).
 *
 * The shape is measured from photographs (Wikimedia Commons).  Modules C S R S R S C: C the cab ends (a door, two windows, a bogie), S the door modules (hung between their neighbours, no
 * bogie), R the short window modules on a bogie.  45.4 m long, 2.65 m wide, 3.5 m high.
 *
 * Frame of a module: +x forward, +y up (0 = the head of the rail), +z to the right, x = 0 in the middle of its pitch (joint to joint; for C: joint to the tip of the nose).
 * A mesh is { pos, nor, col, idx } (flat arrays, colours as seen on screen, 0..1).  The parts of a shell are named after what they are made of:
 *   paint  silver and grey paint | gloss  black glossy panels | dark  rubber, underframe | glass  the windows | screen  the glass of the nose | film  the coloured glass of the doors | led  the light strips of the face
 */
(() => {
  'use strict';
  const GAP = 0.4;                       // m between the bodies of two modules (the bellows fills it)
  const NOSE = 2.2;                      // m from the tip to where the body has its full section
  const RING = 0.075;                    // m: the silver frame round the face
  const RING_RAISE = 0.022;              // m it stands in front of the black
  const NOSE_POWER = 1.75;               // superellipse of the plan of the nose (2 = an ellipse, 1 = a wedge)
  const BULGE = 0.23;                    // the face is curved in plan: x falls by BULGE * z^2
  const DOOR_W = 1.3;
  const HALF = Object.freeze({ C: 4.1, S: 3.3, R: 2.3 });

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const COLOURS = Object.freeze({
    silver: rgb('#b3b9be'), ring: rgb('#dde0e2'), cove: rgb('#b4bac0'), roof: rgb('#8f969c'), sill: rgb('#aab0b5'), black: rgb('#0e1114'), dome: rgb('#1b1e23'), panel: rgb('#121519'), rubber: rgb('#17191c'),
    bellows: rgb('#24272b'), bellowsDeep: rgb('#101214'), glass: rgb('#1b2a31'), led: rgb('#f4f8ff'), step: rgb('#e2b71d'), box: rgb('#a3a9ae'), boxDark: rgb('#5d6368'),
  });
  /* the coloured glass of the doors, module by module (blue at the ends; purple, orange and green between them, as on the photographs) */
  const DOOR_COLOURS = Object.freeze(['#1c5fa8', '#7d2a8c', null, '#d9741a', null, '#4f9a34', '#1c5fa8']);
  const MODULES = Object.freeze(['C', 'S', 'R', 'S', 'R', 'S', 'C'].map((kind, i) => Object.freeze({ kind, half: HALF[kind], doorColour: DOOR_COLOURS[i], facing: i === 6 ? -1 : 1, pantograph: i === 2 })));
  const LENGTH = MODULES.reduce((sum, m) => sum + 2 * m.half, 0);
  /* doors [x0, x1] and windows [x0, x1] of each kind (both sides are the same) */
  const OPENINGS = Object.freeze({
    C: { doors: [[-0.1, -0.1 + DOOR_W]], windows: [[-3.62, -1.95], [-1.75, -0.3]] },
    S: { doors: [[-2.75, -2.75 + DOOR_W], [2.75 - DOOR_W, 2.75]], windows: [[-1.25, 1.25]] },
    R: { doors: [], windows: [[-1.78, -0.1], [0.1, 1.78]] },
  });

  /* The half profile, bottom centre to roof centre.  Each row pairs a point of the full section (y, z) with a point of the outline of the face (fy, fz): the nose runs between the two. */
  const ROWS = Object.freeze([
    { y: 0.28, z: 0, fy: 0.27, fz: 0 }, { y: 0.28, z: 1.18, fy: 0.27, fz: 0.52 }, { y: 0.34, z: 1.28, fy: 0.33, fz: 0.65 }, { y: 0.43, z: 1.315, fy: 0.45, fz: 0.72 },
    { y: 0.62, z: 1.325, fy: 0.62, fz: 0.775 }, { y: 1.0, z: 1.325, fy: 1.0, fz: 0.86 }, { y: 1.38, z: 1.325, fy: 1.38, fz: 0.92 }, { y: 1.85, z: 1.325, fy: 1.85, fz: 0.965 },
    { y: 2.36, z: 1.32, fy: 2.36, fz: 0.995 }, { y: 2.6, z: 1.303, fy: 2.7, fz: 0.99 }, { y: 2.76, z: 1.275, fy: 2.92, fz: 0.955 }, { y: 2.98, z: 1.21, fy: 3.12, fz: 0.875 },
    { y: 3.17, z: 1.1, fy: 3.29, fz: 0.755 }, { y: 3.32, z: 0.94, fy: 3.43, fz: 0.575 }, { y: 3.43, z: 0.68, fy: 3.52, fz: 0.34 }, { y: 3.49, z: 0, fy: 3.555, fz: 0 },
  ]);
  const ROW = Object.freeze({ doorSill: 2, sillTop: 3, doorPane: 4, windowSill: 5, belt: 6, head: 8, screenTop: 10, cove: 10 });
  const FAR_ROWS = Object.freeze([0, 1, 3, 5, 6, 8, 10, 12, 14, 15]);
  /* how far the face leans back from the tip, by height */
  const RAKE = Object.freeze([[0.2, 0.12], [0.33, 0.05], [0.45, 0], [0.62, 0], [1.0, 0.07], [1.38, 0.17], [1.85, 0.34], [2.36, 0.55], [2.7, 0.72], [2.92, 0.84], [3.12, 0.97], [3.29, 1.11], [3.43, 1.27], [3.52, 1.42], [3.6, 1.62]]);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const createMesh = () => ({ pos: [], nor: [], col: [], idx: [] });
  /** A quad with a normal per corner (or one for all); the winding is made to match the normals, a side that has shrunk to a point drops its triangle. */
  function quad(m, pts, normals, colour) {
    const ns = Array.isArray(normals[0]) ? normals : [normals, normals, normals, normals];
    const base = m.pos.length / 3;
    pts.forEach((p, i) => { m.pos.push(p[0], p[1], p[2]); m.nor.push(ns[i][0], ns[i][1], ns[i][2]); m.col.push(colour[0], colour[1], colour[2]); });
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      const n = cross(sub(pts[b], pts[a]), sub(pts[c], pts[a]));
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) continue;
      const outward = dot(n, ns[a]) + dot(n, ns[b]) + dot(n, ns[c]);
      m.idx.push(base + a, ...(outward >= 0 ? [base + b, base + c] : [base + c, base + b]));
    }
  }
  const BOX_FACES = [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]];
  /** An axis-aligned box; `skip` names faces that nobody can see ('-y', '+x' ...). */
  function box(m, [x0, x1], [y0, y1], [z0, z1], colour, skip = '') {
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    for (const [axis, side] of BOX_FACES) {
      if (skip.includes((side < 0 ? '-' : '+') + 'xyz'[axis])) continue;
      const u = (axis + 1) % 3, v = (axis + 2) % 3, n = [0, 0, 0];
      n[axis] = side;
      quad(m, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[axis] = side < 0 ? lo[axis] : hi[axis]; p[u] = a ? hi[u] : lo[u]; p[v] = b ? hi[v] : lo[v]; return p; }), n, colour);
    }
  }
  /** A round bar between two points. */
  function bar(m, a, b, r, colour, sides = 5) {
    const d = norm(sub(b, a)), u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u);
    const at = (p, k) => { const t = (k / sides) * Math.PI * 2, n = [0, 1, 2].map((i) => u[i] * Math.cos(t) + v[i] * Math.sin(t)); return [[p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n]; };
    for (let k = 0; k < sides; k++) { const [p0, n0] = at(a, k), [p1, n1] = at(a, k + 1), [q0] = at(b, k), [q1] = at(b, k + 1); quad(m, [p0, p1, q1, q0], [n0, n1, n1, n0], colour); }
  }

  /* ---------------------------------------------------------------- the section of the body */
  const sectionNormal = (i) => { const a = ROWS[Math.max(0, i - 1)], b = ROWS[Math.min(ROWS.length - 1, i + 1)]; return i === 0 ? [0, -1, 0] : i === ROWS.length - 1 ? [0, 1, 0] : norm([0, -(b.z - a.z), b.y - a.y]); };
  const zAt = (y) => { for (let i = 2; i < ROWS.length; i++) if (y <= ROWS[i].y) return lerp(ROWS[i - 1].z, ROWS[i].z, clamp((y - ROWS[i - 1].y) / (ROWS[i].y - ROWS[i - 1].y), 0, 1)); return 0; };
  const mirrored = (p, side) => [p[0], p[1], p[2] * side];
  const bodyColour = (i) => (i < 1 ? ['dark', COLOURS.rubber] : i < ROW.sillTop ? ['paint', COLOURS.sill] : i < ROW.cove ? ['gloss', COLOURS.black] : i < 13 ? ['paint', COLOURS.cove] : ['paint', COLOURS.roof]);

  /** The walls and the roof between x0 and x1, with holes for the doors and the windows. */
  function buildBody(parts, x0, x1, { doors, windows }, rows) {
    const xs = [...new Set([x0, x1, ...doors.flat(), ...windows.flat()])].sort((a, b) => a - b);
    const covers = (list, a, b) => list.some(([p, q]) => a >= p - 1e-6 && b <= q + 1e-6);
    for (let r = 0; r + 1 < rows.length; r++) {
      const i = rows[r], j = rows[r + 1], [part, colour] = bodyColour(i);
      const inWindow = i >= ROW.windowSill && j <= ROW.head, inDoor = i >= ROW.doorSill && j <= ROW.head;
      const split = inWindow || inDoor ? xs : [x0, x1];
      for (let k = 0; k + 1 < split.length; k++) {
        const a = split[k], b = split[k + 1];
        if ((inWindow && covers(windows, a, b)) || (inDoor && covers(doors, a, b))) continue;
        for (const side of [-1, 1]) {
          const P = (x, q) => [x, ROWS[q].y, ROWS[q].z * side], n0 = mirrored(sectionNormal(i), side), n1 = mirrored(sectionNormal(j), side);
          quad(parts[part], [P(a, i), P(b, i), P(b, j), P(a, j)], [n0, n0, n1, n1], colour);
        }
      }
    }
  }
  /** A pane that follows the curve of the side between two heights of the profile. */
  function sidePane(m, a, b, i0, i1, side, out, colour) {
    for (let i = i0; i < i1; i++) {
      const P = (x, q) => [x, ROWS[q].y, (ROWS[q].z + out) * side], n0 = mirrored(sectionNormal(i), side), n1 = mirrored(sectionNormal(i + 1), side);
      quad(m, [P(a, i), P(b, i), P(b, i + 1), P(a, i + 1)], [n0, n0, n1, n1], colour);
    }
  }
  const STILE = 0.055;                   // m: the black edge of a door leaf
  /** One leaf of a door between xa and xb: black edges, a coloured line inside them, coloured glass. */
  function buildLeaf(parts, xa, xb, side, colour) {
    sidePane(parts.gloss, xa, xb, ROW.doorSill, ROW.doorPane, side, 0.004, COLOURS.black);
    for (const [a, b] of [[xa, xa + STILE], [xb - STILE, xb]]) sidePane(parts.gloss, a, b, ROW.doorPane, ROW.head, side, 0.004, COLOURS.black);
    for (const [a, b] of [[xa + STILE, xa + STILE + 0.028], [xb - STILE - 0.028, xb - STILE]]) sidePane(parts.paint, a, b, ROW.doorPane, ROW.head, side, 0.006, colour);
    sidePane(parts.film, xa + STILE, xb - STILE, ROW.doorPane, ROW.head, side, 0, colour);
  }

  /* ---------------------------------------------------------------- the nose */
  const rakeAt = (y) => { for (let i = 1; i < RAKE.length; i++) if (y <= RAKE[i][0]) return lerp(RAKE[i - 1][1], RAKE[i][1], clamp((y - RAKE[i - 1][0]) / (RAKE[i][0] - RAKE[i - 1][0]), 0, 1)); return RAKE[RAKE.length - 1][1]; };
  /** The surface of the face: how far in front of the module's middle it is at a height and a distance from the centre line, and its normal. */
  const faceX = (y, z) => HALF.C - rakeAt(y) - BULGE * z * z;
  const faceNormal = (y, z) => norm([1, (rakeAt(y + 0.14) - rakeAt(y - 0.14)) / 0.28, 2 * BULGE * z]);
  const facePoint = (y, z, out = 0) => { const n = faceNormal(y, z); return [faceX(y, z) + n[0] * out, y + n[1] * out, z + n[2] * out]; };
  /** A point of the nose: row i of the profile, u = 0 at the outline of the face .. 1 at the full section. */
  function nosePoint(i, u) {
    const r = ROWS[clamp(i, 0, ROWS.length - 1)], e = Math.pow(Math.max(0, 1 - Math.pow(1 - u, NOSE_POWER)), 1 / NOSE_POWER);
    return [lerp(faceX(r.fy, r.fz), HALF.C - NOSE, u), lerp(r.fy, r.y, e), lerp(r.fz, r.z, e)];
  }
  function noseNormal(i, u) {
    if (i === 0) return [0, -1, 0];
    if (i === ROWS.length - 1) return norm([lerp(0.35, 0, u), 1, 0]);
    const du = sub(nosePoint(i, Math.min(1, u + 0.03)), nosePoint(i, Math.max(0, u - 0.03))), di = sub(nosePoint(i + 1, u), nosePoint(i - 1, u));
    const n = norm(cross(du, di));
    return n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
  }
  /** The outline of the face moved inwards by the width of the ring: [y, z]. */
  function innerOutline(i) {
    const r = ROWS[i], a = ROWS[Math.max(0, i - 1)], b = ROWS[Math.min(ROWS.length - 1, i + 1)];
    if (i === 0) return [r.fy + RING, 0];
    if (i === ROWS.length - 1) return [r.fy - RING, 0];
    const ty = b.fy - a.fy, tz = b.fz - a.fz, l = Math.hypot(ty, tz) || 1;
    return [r.fy + (tz / l) * RING, r.fz - (ty / l) * RING];
  }
  const U_NEAR = Object.freeze([0.03, 0.07, 0.19, 0.33, 0.47, 0.72, 1]), U_FAR = Object.freeze([0.03, 0.33, 0.47, 1]);
  const U_WINDOW = [0.07, 0.33], U_BAND = 0.47;
  const isCabWindow = (i, u0, u1) => i >= ROW.belt && i < ROW.screenTop && u0 >= U_WINDOW[0] - 1e-6 && u1 <= U_WINDOW[1] + 1e-6;

  /* the two strands of a light: [z, y] on the face, right side */
  const LED_STRANDS = Object.freeze([{ w: 0.048, pts: [[0.735, 1.27], [0.72, 1.09], [0.6, 0.96], [0.615, 0.69]] }, { w: 0.032, pts: [[0.665, 1.25], [0.652, 1.09], [0.585, 1.015]] }]);

  function buildNose(parts, { far = false } = {}) {
    const rows = far ? FAR_ROWS : ROWS.map((_, i) => i), us = far ? U_FAR : U_NEAR;
    for (let r = 0; r + 1 < rows.length; r++) {
      const i = rows[r], j = rows[r + 1];
      for (let k = 0; k + 1 < us.length; k++) {
        const u0 = us[k], u1 = us[k + 1];
        const cabWindow = far ? i >= ROW.belt && j <= ROW.screenTop && u1 <= U_WINDOW[1] : isCabWindow(i, u0, u1);
        const [part, colour] = cabWindow ? ['screen', COLOURS.glass] : i >= ROW.sillTop && i < ROW.cove && u0 >= U_BAND - 1e-6 ? ['gloss', COLOURS.black]
          : i < 1 ? ['dark', COLOURS.rubber] : ['paint', i < ROW.sillTop && u0 >= U_BAND - 1e-6 ? COLOURS.sill : i >= 13 && u0 >= U_BAND - 1e-6 ? COLOURS.roof : i >= ROW.cove && u0 >= U_BAND - 1e-6 ? COLOURS.cove : COLOURS.silver];
        for (const side of [-1, 1]) quad(parts[part], [[i, u0], [i, u1], [j, u1], [j, u0]].map(([q, u]) => mirrored(nosePoint(q, u), side)), [[i, u0], [i, u1], [j, u1], [j, u0]].map(([q, u]) => mirrored(noseNormal(q, u), side)), colour);
      }
      // the ring: a raised silver bead between the face and the cheek
      const inner = (q) => { const [y, z] = innerOutline(q); return [y, z]; };
      const section = (q) => {
        const [y, z] = inner(q), rw = ROWS[q], n = faceNormal(rw.fy, rw.fz), m = noseNormal(q, 0.03);
        const mid = lerp(y, rw.fy, 0.12), midZ = lerp(z, rw.fz, 0.12), edge = lerp(y, rw.fy, 0.86), edgeZ = lerp(z, rw.fz, 0.86);
        return [[facePoint(y, z), n], [facePoint(mid, midZ, RING_RAISE), n], [facePoint(edge, edgeZ, RING_RAISE), norm([n[0] + m[0], n[1] + m[1], n[2] + m[2]])], [nosePoint(q, 0.03), m]];
      };
      const s0 = section(i), s1 = section(j);
      for (let k = far ? 1 : 0; k < 3; k++) for (const side of [-1, 1]) {
        const c = [s0[k], s0[k + 1], s1[k + 1], s1[k]];
        quad(parts.paint, c.map(([p]) => mirrored(p, side)), c.map(([, n]) => mirrored(n, side)), COLOURS.ring);
      }
    }
    buildFace(parts, rows, far ? 2 : 8);
    for (const strand of far ? LED_STRANDS.slice(0, 1) : LED_STRANDS) for (let k = 0; k + 1 < strand.pts.length; k++) for (const side of [-1, 1]) {
      const P = ([z, y], o) => facePoint(y, (z + o) * side, 0.014), a = strand.pts[k], b = strand.pts[k + 1], h = strand.w / 2;
      quad(parts.led, [P(a, -h), P(a, h), P(b, h), P(b, -h)], faceNormal(a[1], a[0] * side), COLOURS.led);
    }
    // the dark skirt under the nose, and the wiper
    box(parts.dark, [HALF.C - NOSE - 0.2, HALF.C - 0.55], [0.1, 0.3], [-0.62, 0.62], COLOURS.rubber, '+y');
    if (far) return;
    const W = [[1.33, 0.12], [1.52, 0.3], [2.32, 0.62]].map(([y, z]) => facePoint(y, z, 0.035));
    bar(parts.dark, W[0], W[1], 0.016, COLOURS.rubber, 4); bar(parts.dark, W[1], W[2], 0.012, COLOURS.rubber, 4);
    bar(parts.dark, facePoint(1.62, 0.18, 0.02), facePoint(2.42, 0.5, 0.02), 0.011, COLOURS.rubber, 4);
  }
  const isScreenRow = (i) => i >= ROW.belt && i < ROW.screenTop;
  /** The face inside the ring: the black bumper and the glossy panel, the windscreen (its upper edge an arc), the black dome over it. */
  function buildFace(parts, rows, columns) {
    const at = (q, f) => { const [y, z] = innerOutline(q); return [y + (q === ROW.screenTop ? 0.1 * (1 - f * f) : 0), z * f]; };
    for (let r = 0; r + 1 < rows.length; r++) {
      const i = rows[r], j = rows[r + 1];
      const [part, colour] = isScreenRow(i) ? ['screen', COLOURS.glass] : i < 4 ? ['dark', COLOURS.panel] : i < ROW.belt ? ['gloss', COLOURS.panel] : ['gloss', COLOURS.dome];
      for (let c = 0; c < columns; c++) {
        const f0 = -1 + (2 * c) / columns, f1 = -1 + (2 * (c + 1)) / columns, corners = [at(i, f0), at(i, f1), at(j, f1), at(j, f0)];
        quad(parts[part], corners.map(([y, z]) => facePoint(y, z)), corners.map(([y, z]) => faceNormal(y, z)), colour);
      }
    }
  }

  /* ---------------------------------------------------------------- the roof and the small things */
  function buildRoofBoxes(parts, kind, far) {
    const boxes = { C: [[-3.4, -1.2, 0.24], [-0.9, 0.7, 0.18]], S: [[-2.6, -0.2, 0.26], [0.3, 2.6, 0.2]], R: [[-1.7, 1.7, 0.2]] }[kind];
    for (const [a, b, h] of boxes) {
      box(parts.paint, [a, b], [3.4, 3.46 + h], [-0.72, 0.72], COLOURS.box, '-y');
      if (!far) for (let k = 0; k < 3; k++) { const x = lerp(a, b, (k + 0.5) / 3); box(parts.dark, [x - 0.22, x + 0.22], [3.46 + h, 3.475 + h], [-0.45, 0.45], COLOURS.boxDark, '-y'); }
    }
  }
  /** The pantograph, folded up to a contact wire `wire` metres over the rail. */
  function buildPantograph(m, wire) {
    const base = 3.7, top = wire - 0.05, knee = [0.95, lerp(base, top, 0.46)];
    for (const z of [-0.4, 0.4]) box(m, [-0.75, 0.75], [base - 0.05, base], [z - 0.03, z + 0.03], COLOURS.boxDark);
    bar(m, [-0.6, base, 0], [knee[0], knee[1], 0], 0.045, COLOURS.boxDark, 5);
    for (const z of [-1, 1]) bar(m, [knee[0], knee[1], z * 0.1], [-0.1, top - 0.08, z * 0.42], 0.022, COLOURS.boxDark, 4);
    for (const x of [-0.24, 0.04]) { box(m, [x - 0.03, x + 0.03], [top - 0.05, top], [-0.62, 0.62], COLOURS.rubber); for (const s of [-1, 1]) bar(m, [x, top - 0.025, s * 0.62], [x, top - 0.2, s * 0.86], 0.02, COLOURS.boxDark, 4); }
  }
  /** The camera on its short arm (these trams have no mirrors) with the amber indicator under it. */
  function buildCamera(parts, side) {
    const [x, y, z] = [1.86, 2.62, zAt(2.62) * side];
    box(parts.dark, [x - 0.1, x + 0.1], [y - 0.05, y + 0.05], [Math.min(z, z + side * 0.14), Math.max(z, z + side * 0.14)], COLOURS.rubber);
    bar(parts.dark, [x - 0.13, y, z + side * 0.16], [x + 0.13, y, z + side * 0.16], 0.075, COLOURS.rubber, 7);
    box(parts.dark, [x - 0.125, x + 0.125], [y - 0.055, y + 0.055], [z + side * 0.16 - 0.04, z + side * 0.16 + 0.04], COLOURS.rubber);
    box(parts.dark, [x - 0.03, x + 0.03], [y - 0.13, y - 0.07], [z + side * 0.03 - 0.03, z + side * 0.03 + 0.03], rgb('#e8890c'));
  }

  /** The rubber frame at the open end of a body, from the shell inwards: the bellows starts behind it and nobody looks into the wall. */
  function buildEndFrame(m, x, dir, rows) {
    const inner = (i) => { const n = sectionNormal(i); return [x, ROWS[i].y - n[1] * 0.14, Math.max(0, ROWS[i].z - n[2] * 0.14)]; };
    for (let k = 0; k + 1 < rows.length; k++) for (const side of [-1, 1]) {
      const i = rows[k], j = rows[k + 1];
      if (i === 0) continue;
      quad(m, [[x, ROWS[i].y, ROWS[i].z], inner(i), inner(j), [x, ROWS[j].y, ROWS[j].z]].map((p) => mirrored(p, side)), [dir, 0, 0], COLOURS.rubber);
    }
  }

  const createParts = () => ({ paint: createMesh(), gloss: createMesh(), dark: createMesh(), glass: createMesh(), screen: createMesh(), film: createMesh(), led: createMesh() });
  /** The outside of one module.  `leaves: false` leaves the doorways open (a game that moves the doors builds its own leaves with buildLeaf). */
  function buildShell(kind, { far = false, leaves = true, doorColour = DOOR_COLOURS[0], openings = OPENINGS[kind] } = {}) {
    const parts = createParts(), rows = far ? FAR_ROWS : ROWS.map((_, i) => i), colour = rgb(doorColour || DOOR_COLOURS[0]);
    const x0 = -HALF[kind] + GAP / 2, x1 = kind === 'C' ? HALF.C - NOSE : HALF[kind] - GAP / 2;
    buildBody(parts, x0, x1, far ? { doors: [], windows: openings.windows.concat(openings.doors) } : openings, rows);
    for (const side of [-1, 1]) {
      for (const [a, b] of openings.windows) sidePane(parts.glass, a, b, ROW.windowSill, ROW.head, side, 0, COLOURS.glass);
      for (const [a, b] of openings.doors) {
        if (far) { sidePane(parts.film, a, b, ROW.windowSill, ROW.head, side, 0, colour); continue; }
        if (leaves) for (const [p, q] of [[a, (a + b) / 2], [(a + b) / 2, b]]) buildLeaf(parts, p, q, side, colour);
        box(parts.dark, [a - 0.04, b + 0.04], [0.295, 0.335], side > 0 ? [1.2, 1.3] : [-1.3, -1.2], COLOURS.step);
      }
      if (kind === 'C' && !far) buildCamera(parts, side);
    }
    for (const dir of kind === 'C' ? [-1] : [-1, 1]) buildEndFrame(parts.dark, dir * (HALF[kind] - GAP / 2), dir, rows);
    if (kind === 'C') buildNose(parts, { far });
    buildRoofBoxes(parts, kind, far);
    return parts;
  }

  /** The folds of a bellows as rings of the section: { t (0..1 across the gap), pts: [[y, z]], normals: [[x, y, z]], deep }. */
  function bellowsRings(folds = 4) {
    const rings = [], outline = ROWS.slice(1, -1).map((r) => [clamp(r.y, 0.36, 3.42), r.z]);
    const loop = [...outline, ...outline.slice().reverse().map(([y, z]) => [y, -z])];
    for (let k = 0; k <= folds * 2; k++) {
      const deep = k % 2 === 0, inset = deep ? 0.1 : 0.035;
      rings.push({ t: k / (folds * 2), deep, pts: loop.map(([y, z]) => [clamp(y, 0.42, 3.45 - inset), z - Math.sign(z) * Math.min(Math.abs(z), inset)]) });
    }
    return rings;
  }

  /* ---------------------------------------------------------------- the text of the destination board: 5 x 7 dots, each letter its rows as bits */
  const FONT = Object.freeze({
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
    G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
    S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
    Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], ' ': [0, 0, 0, 0, 0, 0, 0], '-': [0, 0, 0, 31, 0, 0, 0],
  });
  /** The lit runs of dots of a text: [{ x0, x1, y }] in dots, x from 0 to `width`, y from 0 (top) to 6. */
  function boardRuns(text) {
    const letters = [...text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()].map((c) => FONT[c] || FONT[' ']);
    const runs = [];
    for (let y = 0; y < 7; y++) letters.forEach((bits, n) => {
      let start = -1;
      for (let x = 0; x <= 5; x++) {
        const on = x < 5 && (bits[y] >> (4 - x)) & 1;
        if (on && start < 0) start = x;
        if (!on && start >= 0) { runs.push({ x0: n * 6 + start, x1: n * 6 + x, y }); start = -1; }
      }
    });
    return { runs, width: letters.length * 6 - 1 };
  }

  const api = Object.freeze({
    GAP, NOSE, LENGTH, HALF, DOOR_W, COLOURS, MODULES, OPENINGS, ROWS, ROW, U_WINDOW, U_BAND,
    rgb, createMesh, createParts, quad, box, bar, zAt, faceX, faceNormal, facePoint, nosePoint, noseNormal, innerOutline, sidePane, buildLeaf, buildShell, buildPantograph, bellowsRings, boardRuns,
  });
  globalThis.LuxTram = api;

  /* self-check: node pb/lux-tram-model.js */
  if (typeof process !== 'undefined' && process.argv && /lux-tram-model\.js$/.test(process.argv[1] || '')) {
    const fail = (why) => { console.error('FAIL ' + why); process.exitCode = 1; };
    if (Math.abs(LENGTH - 45.4) > 1e-6) fail('length ' + LENGTH);
    for (const far of [false, true]) for (const kind of ['C', 'S', 'R']) {
      const parts = buildShell(kind, { far });
      let triangles = 0;
      for (const [name, m] of Object.entries(parts)) {
        triangles += m.idx.length / 3;
        if (m.pos.length !== m.nor.length || m.pos.length !== m.col.length || m.idx.some((i) => i * 3 >= m.pos.length)) fail(`${kind} ${name}: broken arrays`);
        if (m.pos.concat(m.nor).some((v) => !Number.isFinite(v))) fail(`${kind} ${name}: not a number`);
        for (let i = 0; i < m.pos.length; i += 3) if (Math.abs(m.pos[i]) > HALF[kind] + 0.05 || Math.abs(m.pos[i + 2]) > 1.62 || m.pos[i + 1] > 3.8) { fail(`${kind} ${name}: a corner outside the tram ${m.pos.slice(i, i + 3)}`); break; }
        for (let t = 0; t < m.idx.length; t += 3) {        // no triangle may face against its own normals
          const [a, b, c] = [0, 1, 2].map((k) => m.pos.slice(m.idx[t + k] * 3, m.idx[t + k] * 3 + 3)), n = norm(cross(sub(b, a), sub(c, a)));
          const facing = [0, 1, 2].reduce((sum, k) => sum + dot(n, m.nor.slice(m.idx[t + k] * 3, m.idx[t + k] * 3 + 3)), 0) / 3;
          if (facing < 0.3) { fail(`${kind} ${name}: a face against its normal (${facing.toFixed(2)}) at ${a.map((v) => v.toFixed(2))}`); break; }
        }
      }
      console.log(`${kind}${far ? ' far' : ''}: ${triangles} triangles`);
    }
    if (boardRuns('T1').width !== 11 || !boardRuns('Bréck').runs.length) fail('board text');
    if (!process.exitCode) console.log('OK');
  }
})();
