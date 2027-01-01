/* The vehicle of the Luxembourg tram for Lux Drive: the shell of pb/lux-tram-model.js (shared with the tram simulator), and what only this game adds: a light interior, the bellows, the
 * bogies, the lit board, and the shine of the lamps.  One geometry holds a WHOLE vehicle: every corner knows the module it belongs to, the shader moves it (tram-material.js), so all the
 * trams of the line are one draw call.  Pure arrays (no THREE): the Node harness counts its faces.
 *
 * Attribute `part` = (module, blend, dx, kind).  Modules 0..6 front to back, 7..10 the four bogies.  A corner with blend > 0 lies between two modules (a bellows): it is mixed from its place
 * in this module and its place in the next one, dx metres further along.  blend = -1: a door leaf, it slides dx metres when the doors open. */
import '../lux-tram-model.js';

const { MODULES, HALF, GAP, COLOURS, OPENINGS, rgb, createMesh, createParts, quad, box, bar, facePoint, faceNormal, buildShell, buildLeaf, buildPantograph, bellowsRings, boardRuns } = globalThis.LuxTram;

/** What a face is made of (the shader paints by it). */
export const KIND = Object.freeze({ paint: 0, gloss: 1, dark: 2, inside: 3, lamp: 4, led: 5, board: 6, boardBack: 7, pane: 8, glass: 10, film: 11, shine: 12 });
export const FIRST_BOGIE = MODULES.length;
export const MATRICES = MODULES.length + 4;                    // module and bogie matrices per vehicle

const FLOOR = 0.37, CEILING = 2.62, INNER = 1.26;              // m: the saloon
const CAB_WALL = 2.08, CAB_FLOOR = 0.5;                        // m: the wall behind the driver (module frame), the floor of the cab
const BOARD = Object.freeze({ y: 2.74, height: 0.19, inset: -0.05 });
const IN = { floor: rgb('#565d66'), wall: rgb('#dcd9cf'), ceiling: rgb('#ebe9e2'), portal: rgb('#58a3aa'), seat: rgb('#2a919e'), seatLow: rgb('#3f3a38'), pod: rgb('#8b9297'), pole: rgb('#c9ced2'), desk: rgb('#2a2d31'), cab: rgb('#3c4146'), chair: rgb('#33373c') };
const WHEEL = rgb('#3b3f43'), FRAME = rgb('#26292c');
const SEATS = Object.freeze({ C: [[-3.3, 1], [-2.25, -1], [-1.6, 1], [-0.55, -1]], S: [[-0.95, 1], [0.95, -1]], R: [[-1.5, 1], [-0.3, -1], [0.3, 1], [1.5, -1]] });

const LEAF = 0.6;                                              // m a door leaf slides
/** Adds a door leaf: only the doors on the right of the travel direction open, that is where the platforms are. */
function addLeaf(body, mesh, section, kind, facing, side, slide) {
  const from = body.part.length;
  add(body, mesh, section, kind, facing);
  if (side * facing < 0) return;
  for (let i = from; i < body.part.length; i += 4) { body.part[i + 1] = -1; body.part[i + 2] = slide * facing; }
}

/* The passengers: a few soft shapes each, they are seen through tinted glass. */
const CLOTHES = ['#3a4a63', '#7b3b3f', '#4d6650', '#c2a878', '#2f3136', '#8a6f9c', '#b9bdc1', '#c77b3a'].map(rgb), TROUSERS = ['#2c3442', '#3d3a38', '#54606e'].map(rgb);
const SKIN = ['#e5bd9c', '#c99672', '#8a5a3e', '#f0cdb2'].map(rgb), HAIR = ['#2a211c', '#6b4a2e', '#b58d52', '#4a4a4c'].map(rgb);
/** An egg of a few faces. */
function egg(m, [x, y, z], [rx, ry, rz], colour, AROUND = 6, UP = 3) {
  const at = (i, j) => { const a = (i / AROUND) * Math.PI * 2, b = (j / UP - 0.5) * Math.PI; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]; };
  for (let i = 0; i < AROUND; i++) for (let j = 0; j < UP; j++) {
    const n = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    quad(m, n.map((d) => [x + d[0] * rx, y + d[1] * ry, z + d[2] * rz]), n, colour);
  }
}
/** Somebody at x, z: sitting on a seat or standing, looking along +x (facing 1) or -x. */
export function addPerson(m, x, z, facing, sitting, look) {
  const coat = CLOTHES[look % CLOTHES.length], legs = TROUSERS[look % 3], skin = SKIN[look % 4], hair = HAIR[(look >> 1) % 4], f = facing, hip = sitting ? 0.94 : FLOOR + 0.88;
  egg(m, [x - f * 0.05, hip + 0.28, z], [0.15, 0.36, 0.21], coat);
  egg(m, [x - f * 0.02, hip + 0.77, z], [0.095, 0.125, 0.085], skin, 10, 5);
  for (const s of [-0.034, 0.034]) { const e = x + f * 0.071; quad(m, [[e, hip + 0.775, z + s - 0.012], [e, hip + 0.775, z + s + 0.012], [e, hip + 0.8, z + s + 0.012], [e, hip + 0.8, z + s - 0.012]], [f, 0, 0], FRAME); }
  egg(m, [x - f * 0.05, hip + 0.81, z], [0.1, 0.115, 0.098], hair, 10, 5);
  for (const s of [-1, 1]) {
    const knee = sitting ? [x + f * 0.4, hip - 0.02, z + s * 0.1] : [x + f * 0.02, FLOOR + 0.46, z + s * 0.09], foot = [knee[0] - f * 0.02, FLOOR + 0.04, knee[2]];
    bar(m, [x, hip, z + s * 0.09], knee, 0.075, legs, 4); bar(m, knee, foot, 0.06, legs, 4); box(m, [foot[0] + f * 0.06 - 0.12, foot[0] + f * 0.06 + 0.12], [FLOOR, FLOOR + 0.08], [foot[2] - 0.045, foot[2] + 0.045], FRAME, '-y');
    const shoulder = [x - f * 0.05, hip + 0.5, z + s * 0.2], elbow = [x + f * 0.05, hip + 0.22, z + s * 0.25];
    bar(m, shoulder, elbow, 0.05, coat, 4); bar(m, elbow, sitting ? [x + f * 0.3, hip + 0.13, z + s * 0.1] : [x + f * 0.2, hip + 0.3, z + s * 0.16], 0.042, coat, 4);
  }
}
/** Who sits where in module k: about every third place is taken. */
const dice = (k, i, j, n) => (k * 37 + i * 17 + j * 29 + n * 53) % 31, isTaken = (...seat) => dice(...seat) % 3 === 0, standsAt = (k) => 0.5 - (k % 3) * 0.4;
function buildPeople(kind, k) {
  const m = createMesh();
  SEATS[kind].forEach(([x, facing], i) => [-1, 1].forEach((s, j) => [0.58, 1.0].forEach((z, n) => {
    if (isTaken(k, i, j, n)) addPerson(m, x - facing * 0.02, s * z, facing, true, dice(k, i, j, n));
  })));
  if (kind === 'S') addPerson(m, 1.9, standsAt(k), k % 2 ? 1 : -1, false, k * 5 + 3);
  return m;
}

const createBody = () => ({ pos: [], nor: [], col: [], part: [], idx: [] });
/** Adds a mesh of the shared model to a body: module `section`, turned round when it faces backwards. */
function add(body, mesh, section, kind, facing = 1) {
  const base = body.pos.length / 3, n = mesh.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [0, 1, 2].map((k) => mesh.pos[i * 3 + k]), [nx, ny, nz] = [0, 1, 2].map((k) => mesh.nor[i * 3 + k]);
    body.pos.push(x * facing, y, z * facing); body.nor.push(nx * facing, ny, nz * facing);
    body.col.push(mesh.col[i * 3], mesh.col[i * 3 + 1], mesh.col[i * 3 + 2]); body.part.push(section, 0, 0, kind);
  }
  for (const i of mesh.idx) body.idx.push(base + i);
}

/** The saloon of a module: floor, ceiling with its two strips of light, the inner walls round the openings, the portals to the next modules, seats and poles. */
function buildSaloon(kind) {
  const m = createMesh(), lamps = createMesh(), { doors, windows } = OPENINGS[kind];
  const x0 = -HALF[kind] + GAP / 2, x1 = kind === 'C' ? CAB_WALL : HALF[kind] - GAP / 2;
  quad(m, [[x0, FLOOR, -INNER], [x1, FLOOR, -INNER], [x1, FLOOR, INNER], [x0, FLOOR, INNER]], [0, 1, 0], IN.floor);
  quad(m, [[x0, CEILING, -INNER], [x1, CEILING, -INNER], [x1, CEILING, INNER], [x0, CEILING, INNER]], [0, -1, 0], IN.ceiling);
  for (const s of [-1, 1]) quad(lamps, [[x0 + 0.1, CEILING - 0.02, s * 0.42], [x1 - 0.1, CEILING - 0.02, s * 0.42], [x1 - 0.1, CEILING - 0.02, s * 0.58], [x0 + 0.1, CEILING - 0.02, s * 0.58]], [0, -1, 0], [1, 1, 1]);
  const xs = [...new Set([x0, x1, ...doors.flat(), ...windows.flat()])].sort((a, b) => a - b);
  const wall = (a, b, y0, y1, s) => quad(m, [[a, y0, s * INNER], [b, y0, s * INNER], [b, y1, s * INNER], [a, y1, s * INNER]], [0, 0, -s], IN.wall);
  const has = (list, a, b) => list.some(([p, q]) => a >= p - 1e-6 && b <= q + 1e-6);
  for (let k = 0; k + 1 < xs.length; k++) for (const s of [-1, 1]) {
    const a = xs[k], b = xs[k + 1];
    if (has(doors, a, b)) wall(a, b, 2.38, CEILING, s);
    else if (has(windows, a, b)) { wall(a, b, FLOOR, 1.0, s); wall(a, b, 2.38, CEILING, s); } else wall(a, b, FLOOR, CEILING, s);
  }
  for (const x of kind === 'C' ? [x0 + 0.05] : [x0 + 0.05, x1 - 0.05]) for (const s of [-1, 1]) quad(m, [[x, FLOOR, s * 0.66], [x, FLOOR, s * INNER], [x, CEILING, s * INNER], [x, CEILING, s * 0.66]], [x < 0 ? 1 : -1, 0, 0], IN.portal);
  for (const [x, facing] of SEATS[kind]) for (const s of [-1, 1]) {
    const z = [Math.min(s * 0.36, s * 1.22), Math.max(s * 0.36, s * 1.22)], back = x - facing * 0.24;
    box(m, [x - 0.16, x + 0.16], [FLOOR, 0.78], z, IN.pod, '-y+y');
    box(m, [x - 0.23, x + 0.23], [0.78, 0.86], z, IN.seatLow, '-y');
    box(m, [back - 0.035, back + 0.035], [0.86, 1.16], z, IN.seatLow, '-y+y');
    box(m, [back - 0.035, back + 0.035], [1.16, 1.5], z, IN.seat, '-y');
  }
  for (const [a, b] of doors) for (const x of [a - 0.05, b + 0.05]) for (const s of [-1, 1]) bar(m, [x, FLOOR, s * 0.92], [x, CEILING, s * 0.92], 0.018, IN.pole, 4);
  return { m, lamps };
}
/** The driver's cab: the glazed wall behind the seat, the desk, the chair. */
function buildCab() {
  const m = createMesh(), W = CAB_WALL;
  for (const s of [-1, 1]) for (const n of [-1, 1]) quad(m, [[W + n * 0.015, FLOOR, s * 0.5], [W + n * 0.015, FLOOR, s * INNER], [W + n * 0.015, CEILING, s * INNER], [W + n * 0.015, CEILING, s * 0.5]], [n, 0, 0], IN.cab);
  for (const n of [-1, 1]) quad(m, [[W + n * 0.015, FLOOR, -0.5], [W + n * 0.015, FLOOR, 0.5], [W + n * 0.015, 1.15, 0.5], [W + n * 0.015, 1.15, -0.5]], [n, 0, 0], IN.cab);
  quad(m, [[W, CAB_FLOOR, -1.2], [3.7, CAB_FLOOR, -0.8], [3.7, CAB_FLOOR, 0.8], [W, CAB_FLOOR, 1.2]], [0, 1, 0], IN.desk);
  quad(m, [[W, CEILING, -INNER], [3.2, CEILING, -0.95], [3.2, CEILING, 0.95], [W, CEILING, INNER]], [0, -1, 0], IN.cab);
  box(m, [3.05, 3.5], [0.95, 1.24], [-0.78, 0.78], IN.desk, '-y');
  box(m, [2.45, 2.9], [0.86, 0.97], [-0.25, 0.25], IN.chair, '-y'); box(m, [2.4, 2.5], [0.97, 1.62], [-0.24, 0.24], IN.chair, '-y'); box(m, [2.41, 2.49], [1.66, 1.86], [-0.13, 0.13], IN.chair, '-y');
  return m;
}
/** The text of the board behind the windscreen, a quad per run of dots, on a black panel. */
function buildBoard(text, inset = BOARD.inset) {
  const m = createMesh(), { runs, width } = boardRuns(text), dot = Math.min(BOARD.height / 7, 1.36 / width), n = faceNormal(BOARD.y, 0);
  const P = (dx, dy) => facePoint(BOARD.y + (3.5 - dy) * dot, (width / 2 - dx) * dot, inset);          // (read from in front: the text runs towards -z)
  for (const r of runs) quad(m, [P(r.x0 + 0.1, r.y + 0.88), P(r.x1 - 0.1, r.y + 0.88), P(r.x1 - 0.1, r.y + 0.12), P(r.x0 + 0.1, r.y + 0.12)], n, [1, 1, 1]);
  return m;
}
function buildBoardPanel() {
  const m = createMesh(), n = faceNormal(BOARD.y, 0), h = BOARD.height / 2 + 0.035;
  for (const [a, b] of [[-0.78, 0], [0, 0.78]]) quad(m, [[a, -h], [b, -h], [b, h], [a, h]].map(([z, dy]) => facePoint(BOARD.y + dy, z, BOARD.inset - 0.02)), n, [0.03, 0.03, 0.035]);
  return m;
}
/** A soft shine: a quad whose colour attribute is (u, v, strength), -1..1 across it. */
function shine(m, corners, normal, strength) {
  const base = m.pos.length / 3;
  corners.forEach((p, i) => { m.pos.push(...p); m.nor.push(...normal); m.col.push(...[[-1, -1], [1, -1], [1, 1], [-1, 1]][i], strength); });
  m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function buildShine() {
  const m = createMesh(), y = 0.05;
  shine(m, [[4.0, y, -2.6], [4.0, y, 2.6], [17, y, 3.4], [17, y, -3.4]], [0, 1, 0], 1);                           // the light on the road (the shader keeps a small red one at the rear)
  for (const s of [-1, 1]) shine(m, [[0.55, 0.32], [1.45, 0.32], [1.45, 1.05], [0.55, 1.05]].map(([py, pz]) => facePoint(py, pz * s, 0.05)), faceNormal(1, 0.68 * s), 2);   // round the strips
  return m;
}
/** The bellows between two modules, and the floor in it. */
function addBellows(body, k, folds) {
  const a = MODULES[k], b = MODULES[k + 1], x0 = -a.half + GAP / 2, dx = a.half + b.half, rings = bellowsRings(folds), base = body.pos.length / 3, n = rings[0].pts.length;
  const put = (t, y, z, ny, nz, colour, kind) => { body.pos.push(x0 - t * GAP, y, z); body.nor.push(0, ny, nz); body.col.push(...colour); body.part.push(k, Math.max(t, 1e-4), dx, kind); };
  for (const ring of rings) for (const [y, z] of ring.pts) { const l = Math.hypot(y - 1.9, z) || 1; put(ring.t, y, z, (y - 1.9) / l * 0.6, z / l, ring.deep ? COLOURS.bellowsDeep : COLOURS.bellows, KIND.dark); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { const p = base + r * n + i, q = base + r * n + (i + 1) % n; body.idx.push(p, q, q + n, p, q + n, p + n); }
  const floor = body.pos.length / 3;
  for (const [t, z] of [[0, -0.7], [1, -0.7], [1, 0.7], [0, 0.7]]) put(t, FLOOR, z, 1, 0, IN.floor, KIND.inside);
  body.idx.push(floor, floor + 1, floor + 2, floor, floor + 2, floor + 3);
}
function buildBogie() {
  const m = createMesh(), R = 0.3, SIDES = 12;
  for (const x of [-0.9, 0.9]) for (const s of [-1, 1]) {
    const ring = Array.from({ length: SIDES }, (_, k) => [x + Math.cos((k / SIDES) * Math.PI * 2) * R, R + Math.sin((k / SIDES) * Math.PI * 2) * R]);
    for (let k = 0; k < SIDES; k++) { const [ax, ay] = ring[k], [bx, by] = ring[(k + 1) % SIDES]; quad(m, [[ax, ay, s * 0.69], [bx, by, s * 0.69], [bx, by, s * 0.8], [ax, ay, s * 0.8]], [((ax + bx) / 2 - x) / R, ((ay + by) / 2 - R) / R, 0], WHEEL); if (k % 2 === 0) { const [cx, cy] = ring[(k + 2) % SIDES]; quad(m, [[x, R, s * 0.8], [ax, ay, s * 0.8], [bx, by, s * 0.8], [cx, cy, s * 0.8]], [0, 0, s], WHEEL); } }
  }
  for (const s of [-1, 1]) box(m, [-1.2, 1.2], [0.2, 0.36], s > 0 ? [0.84, 0.98] : [-0.98, -0.84], FRAME);
  return m;
}

/** Where the player can be in the saloon, every place in its module: x from the middle towards the front of the vehicle, z to the right. */
export const INSIDE = Object.freeze({
  floor: FLOOR, cabWall: CAB_WALL,
  seats: MODULES.flatMap(({ kind, facing: f }, k) => SEATS[kind].flatMap(([x, facing], i) => [-1, 1].flatMap((s, j) => [0.58, 1.0].map((z, n) => ({ k, x: x * f, z: s * z * f, facing: facing * f, taken: isTaken(k, i, j, n) }))))),
  standing: MODULES.flatMap(({ kind, facing: f }, k) => (kind === 'S' ? [{ k, x: 1.9 * f, z: standsAt(k) * f }] : [])),
  doors: MODULES.flatMap(({ kind, facing: f }, k) => OPENINGS[kind].doors.map(([a, b]) => ({ k, x: (a + b) / 2 * f }))),
});

/** The arrays of a whole vehicle: { opaque, glass } near, { opaque } far (everything in one, the panes dark).  `texts`: the board of each direction. */
export function buildTramBody({ far = false, texts = ['T1', 'T1'], wire = 5.6, people = false } = {}) {
  const opaque = createBody(), glass = createBody();
  MODULES.forEach((mod, k) => {
    const shell = buildShell(mod.kind, { far, leaves: false, doorColour: mod.doorColour }), f = mod.facing;
    if (!far) for (const [a, b] of OPENINGS[mod.kind].doors) for (const side of [-1, 1]) for (const [from, to, slide] of [[a, (a + b) / 2, -LEAF], [(a + b) / 2, b, LEAF]]) {
      const leaf = createParts();
      buildLeaf(leaf, from, to, side, rgb(mod.doorColour || '#1c5fa8'));
      for (const name of ['gloss', 'paint']) addLeaf(opaque, leaf[name], k, KIND[name], f, side, slide);
      addLeaf(glass, leaf.film, k, KIND.film, f, side, slide);
    }
    for (const name of ['paint', 'gloss', 'dark', 'led']) add(opaque, shell[name], k, KIND[name], f);
    for (const name of ['glass', 'screen', 'film']) add(far ? opaque : glass, shell[name], k, far ? KIND.pane : name === 'film' ? KIND.film : KIND.glass, f);
    if (mod.pantograph) { const p = createMesh(); buildPantograph(p, wire); add(opaque, p, k, KIND.dark); }
    if (k + 1 < MODULES.length) addBellows(opaque, k, far ? 1 : 3);
    if (mod.kind === 'C') add(glass, buildShine(), k, KIND.shine, f);
    if (mod.kind === 'C') [KIND.board, KIND.boardBack].forEach((kind, i) => add(opaque, buildBoard(texts[i], far ? 0.012 : BOARD.inset), k, kind, f));
    if (far) return;
    const saloon = buildSaloon(mod.kind);
    add(opaque, saloon.m, k, KIND.inside, f); add(opaque, saloon.lamps, k, KIND.lamp, f);
    if (people) add(opaque, buildPeople(mod.kind, k), k, KIND.inside, f);
    if (mod.kind !== 'C') return;
    add(opaque, buildCab(), k, KIND.inside, f); add(opaque, buildBoardPanel(), k, KIND.dark, f);
  });
  if (!far) for (let i = 0; i < 4; i++) add(opaque, buildBogie(), FIRST_BOGIE + i, KIND.dark);
  return far ? { opaque } : { opaque, glass };
}
export const trianglesOf = (body) => body.idx.length / 3;
