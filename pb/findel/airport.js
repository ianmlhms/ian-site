// Findel airfield for the sim: stands, taxi graph, runway exits and holds, routing and rounded path points.
// All coordinates are real (site.json, OpenStreetMap ODbL), thinned by hand; only push-back spots are ours. Frame: DESIGN.md section 3.

export const RUNWAY = { x0: -1998, x1: 1998, width: 60, thresholdOffset: 60 };

/** Half span, nose and tail distance from the main gear (the origin of every plane), body half width, in metres. */
export const SIZES = {
  S: { half: 13.5, nose: 12, tail: 16, body: 1.6, rank: 0 },
  M: { half: 18, nose: 18, tail: 20, body: 2, rank: 1 },
  L: { half: 30, nose: 31, tail: 33, body: 3, rank: 2 },
  XL: { half: 34, nose: 32, tail: 42, body: 3.3, rank: 3 },
};
export const fits = (planeSize, standSize) => SIZES[planeSize].rank <= SIZES[standSize].rank;

// [name, biggest size, "x,z x,z ..."]. Lines that touch share a vertex with exactly the same numbers.
const WAYS = [
  ["B3", "XL", "-1258.2,-169.6 -1218.3,-169.6 -883.4,-169.8 -650.8,-170.8 -600.4,-174.8 -525.4,-188.1 -483.1,-196.6"],
  ["B2", "XL", "-483.1,-196.6 -452,-203 -373.5,-218.4 -327,-232.8 -296.8,-245.4 -249.1,-267 -219.9,-277.2 -163,-290 -143.4,-291.3 -126.2,-290.2 205.9,-265.3 290.9,-258.6 335.8,-255.5"],
  ["B1", "XL", "335.8,-255.5 354.9,-254.1 388,-251.6 398.5,-250.9 519.3,-241.9 582.4,-237.2 631.5,-233.6 683.4,-229.7 739.7,-225.6 793.5,-221.6 840.7,-218.1"],
  ["A", "XL", "840.7,-218.1 883.1,-215.4 901.9,-213.5 976.4,-208 1201.2,-192.1 1291.8,-191.7 1498.1,-191.3 1588.3,-191.3 1949,-191"],
  ["A1", "XL", "1949,-191 1960.6,-187.2 1971.3,-179.6 1981.3,-166.6 1984.6,-158 1985.8,-151.1 1985.8,-121.4 1985.6,-55.6 1984.6,-41.3 1981.8,-31.9 1973.4,-18.2 1966.6,-11.3 1951,-2.9 1936.7,0"],
  ["C", "XL", "793.5,-221.6 800.2,-220.7 806.9,-218 817.6,-211.1 822.2,-206.5 829.4,-196 832.1,-189.6 834.3,-170.9 834.4,-155 834.5,-122.8 835,-48.7"],
  ["Ce", "XL", "883.1,-215.4 870.7,-213.6 864.4,-211.3 857.7,-208.1 846.9,-199.2 839.2,-187.6 834.3,-170.9"],
  ["Cw", "XL", "835,-48.7 832.6,-37.4 826.9,-24 817.9,-13.6 811.8,-9.3 799.2,-3.5 792.1,-1.8 756.5,-0.1"],
  ["Cx", "XL", "835,-48.7 836.7,-37 842.8,-24 852,-13.3 857.7,-9.1 870.7,-3 877.7,-1.8 912.1,-0.1"],
  ["D1", "XL", "-205,-0.1 -161.9,-2.8 -121.1,-9.4 -78.2,-19.1 -37.6,-32.6 -7.5,-44.2 24.1,-58.7 182.3,-148.7 243.5,-184.2 331.9,-235.3 353.7,-245.4 370.2,-250 388,-251.6"],
  ["D1n", "M", "243.5,-184.2 251.7,-190.7 296.7,-246.5 314.1,-268"],
  ["D1w", "XL", "243.5,-184.2 250.3,-193.4 254,-205.6 254.8,-212.1 250.1,-230.3 245.2,-239 232.7,-250.8 220.5,-259.4 205.9,-265.3"],
  ["D2", "XL", "124.7,-0.1 66.8,-6.4 7.7,-18.6 -37.6,-32.6 -59.7,-39.8 -121.8,-70.2 -193.7,-111.8 -205.8,-119.9 -214.3,-127.6 -221.7,-136.8 -228.5,-149.3 -234.4,-164.1 -235.6,-180 -235.1,-194.2 -236.4,-208.9 -239.5,-216.6 -245.6,-226.8 -252.8,-234.1 -267.6,-243.2 -282.6,-247.4 -296.8,-245.4"],
  ["D2e", "XL", "-235.1,-194.2 -229.4,-214.2 -222.1,-227.5 -215.5,-236.6"],
  ["E", "XL", "-126.2,-290.2 -140.7,-288.6 -151.1,-285.6 -162,-280 -215.5,-236.6 -239.5,-216.6 -339.9,-134 -426.8,-62.3"],
  ["Ew", "XL", "-426.8,-62.3 -432,-54.8 -434.8,-46.8 -434.2,-26.5 -428.5,-16.4 -420.3,-8.4 -410.5,-3.2 -399.6,-0.1"],
  ["F", "XL", "-484.5,-150.1 -484.6,-133.9 -484.7,-92.1 -484.7,-46.2 -482.6,-34.7 -476.4,-22.2 -467.7,-12.5 -456.4,-5.7 -448.5,-2.8 -431.5,-0.1"],
  ["Fw", "XL", "-525.4,-188.1 -512,-186.1 -501.2,-181.2 -494.7,-175.7 -490,-168 -484.5,-150.1"],
  ["Fe", "XL", "-452,-203 -468.5,-193.4 -477.6,-182.2 -482.4,-173.1 -484.5,-150.1"],
  ["G", "XL", "-1218.3,-169.6 -1227.4,-167.3 -1235.8,-163 -1243.3,-157.3 -1249.6,-150.3 -1254.5,-142.3 -1257.9,-133.5 -1259.2,-122.3 -1258.5,-93.6 -1259.5,-48.4 -1258.3,-39.1 -1253.4,-26.8 -1249.4,-20.6 -1241,-11.7 -1229.6,-4.8 -1208.8,0.3"],
  ["L5", "M", "354.9,-254.1 345.6,-257.8 334.8,-267 331.3,-272.7 328.1,-279.1 326.4,-289.6 326.1,-325.8 327.4,-359.5 335.9,-376.4 357.4,-398.1 362.5,-405.2 366.2,-411.1 370,-422.2"],
  ["L5w", "M", "290.9,-258.6 304.6,-262.2 314.1,-268 322.4,-278.7 326.4,-289.6"],
  ["L4", "M", "369.2,-286.6 370,-422.2 369.9,-543.9"],
  ["L4e", "M", "398.5,-250.9 384.7,-256.6 376.9,-264.2 371.6,-274.2 369.2,-286.6"],
  ["L4w", "M", "335.8,-255.5 345.6,-257.8 358.5,-265.9 364.7,-274.7 369.2,-286.6"],
  ["L3", "M", "554.9,-271.8 555.2,-434.8 554.8,-449.4 543.6,-494.7 543.6,-525.6"],
  ["L3e", "M", "582.4,-237.2 572.9,-241.2 565.9,-245.9 556.6,-261 554.9,-271.8"],
  ["L3w", "M", "519.3,-241.9 535.2,-245.8 541.5,-249.7 551.8,-262.7 554.9,-271.8"],
  ["LA", "M", "555.2,-434.8 559.8,-444 564.2,-449 573.2,-451.9 588.9,-453.4 622.1,-452.8 634.2,-446.9 637.3,-443.8 639.2,-439 649.1,-428.9 654.1,-426.8 659.7,-425.4 681.9,-424.3"],
  ["L2", "M", "659.3,-259.8 659.7,-382.1 639.2,-439"],
  ["L2e", "M", "683.4,-229.7 669.7,-236.9 662.1,-246.2 659.3,-259.8"],
  ["L2w", "M", "631.5,-233.6 643.3,-236.8 652.1,-243.1 656.1,-249.1 659.3,-259.8"],
  ["L1", "M", "767.9,-252.5 768.1,-397.3"],
  ["L1e", "M", "793.5,-221.6 785.2,-224.1 774,-232.7 769.1,-243.5 767.9,-252.5"],
  ["L1w", "M", "739.7,-225.6 749.7,-228.4 758.1,-233.6 762.9,-239.1 766.4,-245.6 767.9,-252.5"],
  ["L1n", "M", "768.1,-397.3 766.5,-404.1 761.7,-413.8 751.9,-421.4 743.2,-424.6"],
  ["L1x", "M", "768.1,-397.3 772,-409.5 778.8,-417.3 783.3,-420.4 794.5,-424.4"],
  ["L", "L", "901.9,-213.5 913.7,-215.7 921.4,-218.8 931,-224.9 937.7,-232 945.1,-246.9 946.8,-254.7 946.4,-264.1 916.1,-373.3 910.3,-386.1 903.8,-394.4 888.1,-403.5 825.9,-424.7 794.5,-424.4"],
  ["Lw", "M", "794.5,-424.4 743.2,-424.6 681.9,-424.3"],
  ["Le", "L", "976.4,-208 966.6,-211.7 960.6,-216.8 953.6,-226.6 946.4,-264.1"],
  ["K1", "XL", "1541.8,-236.9 1541.8,-330 1541.7,-550.8"],
  ["K1e", "XL", "1588.3,-191.3 1573.5,-194.3 1560.6,-202 1555.3,-207.1 1547,-219.3 1543.3,-228.5 1541.8,-236.9"],
  ["K1w", "XL", "1498.1,-191.3 1515.4,-196.9 1526.7,-205.2 1530.8,-209.7 1537.9,-221.7 1541.8,-236.9"],
  ["K2", "XL", "1252.6,-236.7 1253.6,-551.1"],
  ["K2w", "XL", "1201.2,-192.1 1218.4,-194.2 1228.2,-197.8 1236.9,-204.2 1243.5,-211.6 1248.2,-219.7 1251.4,-227.6 1252.6,-236.7"],
  ["K2e", "XL", "1291.8,-191.7 1283,-194.3 1267.2,-205.1 1260.3,-215.4 1255.1,-226.5 1252.6,-236.7"],
];

// Where the painted lead-in line of a real stand ends (nose wheel), which way the nose points, its lane, and how far along the
// lane the tug pushes. `out` = drive-through stand: leaves forwards to that lane.
// id, x, z, nose, size, lane, push, tier, price, {bridge, out, kind}
const STAND_ROWS = [
  ["V10", 482.5, -367.7, "W", "M", "L3", 50, 1, 0], ["V12", 482.4, -324.8, "W", "M", "L3", 50, 1, 0],
  ["V29", 619.7, -356.4, "E", "M", "L3", 0, 1, 0, { out: "L2" }], ["V31", 619.1, -313.5, "E", "M", "L3", 0, 1, 0, { out: "L2" }],
  ["V27", 619.3, -400.6, "E", "M", "L3", 0, 1, 9000, { out: "L2" }],
  ["V13", 446.9, -325.8, "E", "M", "L4", 50, 1, 14000], ["V11", 448.2, -368.6, "E", "M", "L4", 50, 2, 22000],
  ["V34", 692.7, -303.8, "W", "M", "L1", 0, 2, 26000, { out: "L2" }], ["V32", 694.9, -343.4, "W", "M", "L1", 0, 2, 30000, { out: "L2" }],
  ["V30", 695.5, -378.4, "W", "S", "L1", 0, 2, 20000, { out: "L2" }],
  ["A8", 722.5, -503, "N", "M", "Lw", 50, 3, 60000, { bridge: true }], ["A6", 763.3, -503.1, "N", "M", "Lw", 50, 3, 70000, { bridge: true }],
  ["A10", 681.8, -503.2, "N", "M", "LA", 45, 3, 80000, { bridge: true }], ["A4", 804.4, -502.9, "N", "M", "L", 50, 3, 90000, { bridge: true }],
  ["A12", 629.4, -529.7, "N", "M", "LA", 50, 4, 120000, { bridge: true }], ["A14", 585.8, -529.5, "N", "M", "LA", 45, 4, 130000, { bridge: true }],
  ["Z4", 1669, -326.6, "E", "XL", "K1", 60, 4, 150000, { kind: "cargo" }], ["Z3", 1669, -401.6, "E", "XL", "K1", 60, 4, 180000, { kind: "cargo" }],
  ["Z5", 1427.8, -317.5, "W", "XL", "K1", 60, 4, 200000, { kind: "cargo" }],
  ["A2", 855.7, -521.3, "N", "L", "L", 60, 5, 320000, { bridge: true }],
  ["B8", 489.1, -409.6, "W", "M", "L3", 50, 5, 200000, { bridge: true }], ["B6", 490.3, -451, "W", "M", "L3", 48, 5, 210000, { bridge: true }],
  ["B9", 438.6, -407.8, "E", "M", "L4", 50, 5, 220000, { bridge: true }], ["B7", 436.4, -441.8, "E", "S", "L4", 45, 5, 160000, { bridge: true }],
  ["B5", 437.1, -476, "E", "M", "L4", 50, 5, 240000, { bridge: true }], ["B4", 491.9, -489.7, "W", "S", "L3", 35, 5, 170000, { bridge: true }],
  ["B3", 437, -509.8, "E", "S", "L4", 33, 5, 170000, { bridge: true }],
  ["G05", 251.1, -388, "N", "L", "B2", 60, 5, 280000], ["G04", 173.3, -388, "N", "L", "B2", 60, 5, 300000],
  ["Z6", 1427.8, -392.5, "W", "XL", "K1", 60, 5, 260000, { kind: "cargo" }],
  ["G03", 98.4, -388, "N", "L", "B2", 60, 6, 380000], ["G02", 23.3, -388, "N", "L", "B2", 60, 6, 400000],
  ["G01", -48.8, -388, "N", "L", "B2", 60, 6, 420000],
  ["Z7", 1427.8, -467.8, "W", "XL", "K1", 60, 6, 420000, { kind: "cargo" }], ["Z2", 1669, -475.9, "E", "XL", "K1", 60, 6, 440000, { kind: "cargo" }],
  ["Z12", 1367.6, -309, "E", "XL", "K2", 60, 6, 460000, { kind: "cargo" }], ["Z11", 1365.8, -385.7, "E", "XL", "K2", 60, 6, 480000, { kind: "cargo" }],
  ["Z10", 1370.9, -465, "E", "XL", "K2", 60, 6, 500000, { kind: "cargo" }],
];
const NOSE = { E: 0, W: Math.PI, N: -Math.PI / 2, S: Math.PI / 2 };
const NOSE_WHEEL = { S: 10, M: 14, L: 25, XL: 26 };   // main gear stops this far behind the painted end

// ---- build the graph ----
const parse = text => text.split(" ").map(pair => pair.split(",").map(Number));
const lines = Object.fromEntries(WAYS.map(([name, maxSize, text]) => [name, { maxSize, points: parse(text) }]));
export const NODES = {};
export const EDGES = [];
const idByPoint = new Map();

function nodeId(name, point) {
  const key = point.join();
  if (!idByPoint.has(key)) {
    let index = 0;
    while (NODES[`${name}_${index}`]) index++;
    idByPoint.set(key, `${name}_${index}`);
    NODES[`${name}_${index}`] = { x: point[0], z: point[1] };
  }
  return idByPoint.get(key);
}

const round1 = value => Math.round(value * 10) / 10;
/** Adds a vertex where the line crosses x = value ("x") or z = value ("z") and returns it. */
function splitLine(name, axis, value) {
  const { points } = lines[name], k = axis === "x" ? 0 : 1;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a[k] - value) * (b[k] - value) > 0 || a[k] === b[k]) continue;
    const f = (value - a[k]) / (b[k] - a[k]);
    if (f < 0.02) return a;
    if (f > 0.98) return b;
    const point = [round1(a[0] + (b[0] - a[0]) * f), round1(a[1] + (b[1] - a[1]) * f)];
    points.splice(i, 0, point);
    return point;
  }
  throw new Error(`airport: ${name} does not cross ${axis}=${value}`);
}

export const STANDS = STAND_ROWS.map(([id, ex, ez, nose, size, lane, push, tier, price, extra = {}]) => {
  const h = NOSE[nose], back = NOSE_WHEEL[size], across = nose === "N" || nose === "S" ? "x" : "z";
  const x = round1(ex - Math.cos(h) * back), z = round1(ez - Math.sin(h) * back), axisValue = across === "x" ? x : z;
  const stand = { id, x, z, h, size, kind: extra.kind ?? "pax", bridge: !!extra.bridge, through: !!extra.out, tier, price, lane };
  const entry = splitLine(lane, across, axisValue);
  if (extra.out) return { ...stand, entry, push: splitLine(extra.out, across, axisValue) };
  // L3, L4, K1, K2: tail to the north (smaller z). A and G stands: tail to the west (smaller x), nose to the east.
  const pushPoint = splitOn(lane, across, entry[across === "x" ? 0 : 1] - push);
  const result = { ...stand, entry, push: pushPoint };
  return lane === "B2" ? { ...result, push06: splitOn("B2", "x", entry[0] + push) } : result;
});
/** Like splitLine, but the push spot may lie on the next line of the same lane. */
function splitOn(lane, axis, value) {
  const next = { L: ["L", "Lw"], Lw: ["Lw", "LA"], LA: ["LA"] }[lane] ?? [lane];
  for (const name of next) {
    try { return splitLine(name, axis, value); } catch { /* not on this piece, try the next one */ }
  }
  return lane === "LA" ? lines.LA.points[0] : splitLine(lane, axis, value);
}

for (const [name, { maxSize, points }] of Object.entries(lines)) {
  for (let i = 1; i < points.length; i++) EDGES.push([nodeId(name, points[i - 1]), nodeId(name, points[i]), { maxSize }]);
}
for (const stand of STANDS) {
  for (const key of ["entry", "push", "push06"]) if (stand[key]) stand[key] = nodeId(stand.lane, stand[key]);
}
export const STAND_BY_ID = Object.fromEntries(STANDS.map(stand => [stand.id, stand]));

const at = (x, z) => idByPoint.get(`${x},${z}`);
/** Landing: node on the centre line where the plane turns off, best first; `hold` = the nose waits here while it has no stand.
 *  `early`: only for size S with a stand already chosen, because planes for take-off come the other way. */
export const EXIT_INFO = {
  [at(912.1, -0.1)]: { hold: at(834.4, -155), early: true },
  [at(124.7, -0.1)]: { hold: at(-221.7, -136.8) }, [at(-399.6, -0.1)]: { hold: at(-339.9, -134) }, [at(-431.5, -0.1)]: { hold: at(-484.6, -133.9) },
  [at(-1208.8, 0.3)]: { hold: at(-1259.2, -122.3) }, [at(-205, -0.1)]: { hold: at(182.3, -148.7) }, [at(756.5, -0.1)]: { hold: at(834.4, -155) },
};
export const EXITS = {
  "24": [at(912.1, -0.1), at(124.7, -0.1), at(-399.6, -0.1), at(-431.5, -0.1), at(-1208.8, 0.3)],
  "06": [at(-205, -0.1), at(756.5, -0.1)],
};
/** Take-off: hold node, node on the centre line where the run starts. The sim takes the nearer one unless a queue stands there. */
export const ENTRIES = {
  "24": [{ id: "C", hold: at(834.5, -122.8), line: at(756.5, -0.1) }, { id: "A1", hold: at(1985.8, -121.4), line: at(1936.7, 0) }],
  "06": [{ id: "F", hold: at(-484.7, -92.1), line: at(-431.5, -0.1) }, { id: "G", hold: at(-1258.5, -93.6), line: at(-1208.8, 0.3) }],
};
for (const list of Object.values(ENTRIES)) for (const entry of list) NODES[entry.hold].hold = true;
for (const info of Object.values(EXIT_INFO)) NODES[info.hold].hold = true;

// ---- routing ----
const links = {};
for (const [a, b, { maxSize }] of EDGES) {
  const length = Math.hypot(NODES[a].x - NODES[b].x, NODES[a].z - NODES[b].z);
  (links[a] ??= []).push({ to: b, length, rank: SIZES[maxSize].rank });
  (links[b] ??= []).push({ to: a, length, rank: SIZES[maxSize].rank });
}
const MIN_TURN_COS = -0.05;   // no turn sharper than about 93 degrees: a plane cannot reverse out of a fork
const cosTurn = (a, b, c) => {
  const p = NODES[a], q = NODES[b], r = NODES[c];
  const ux = q.x - p.x, uz = q.z - p.z, vx = r.x - q.x, vz = r.z - q.z;
  return (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz));
};
const routeCache = new Map();

/**
 * Shortest drivable way. `from` is the node before `fromNode` (fixes the direction the plane already points in), or null.
 * `cost(a, b)` may make edges dearer (traffic); without it results are cached.
 */
export function route(fromNode, toNode, size = "S", from = null, cost = null) {
  const key = `${fromNode}|${toNode}|${size}|${from}`;
  if (!cost && routeCache.has(key)) return routeCache.get(key);
  const rank = SIZES[size].rank, best = new Map(), open = [{ node: fromNode, prev: from, dist: 0, back: null }];
  let found = null;
  while (open.length) {
    let pick = 0;
    for (let i = 1; i < open.length; i++) if (open[i].dist < open[pick].dist) pick = i;
    const step = open[pick];
    open[pick] = open[open.length - 1]; open.pop();
    if (step.node === toNode) { found = step; break; }
    const stateKey = `${step.prev}>${step.node}`;
    if (best.has(stateKey)) continue;
    best.set(stateKey, true);
    for (const link of links[step.node] ?? []) {
      if (link.rank < rank || link.to === step.prev) continue;
      if (step.prev && cosTurn(step.prev, step.node, link.to) < MIN_TURN_COS) continue;
      if (best.has(`${step.node}>${link.to}`)) continue;
      open.push({ node: link.to, prev: step.node, dist: step.dist + link.length * (cost ? cost(step.node, link.to) : 1), back: step });
    }
  }
  const result = [];
  for (let step = found; step; step = step.back) result.unshift(step.node);
  if (!cost) routeCache.set(key, result);
  return result;
}

// ---- rounded path points ----
const TURN_LENGTH = 45;        // a corner starts at most this far before the vertex
const STRAIGHT_COS = 0.9994;   // about 2 degrees: vertices on a straight line do not limit the rounding

const SHARP_COS = 0.78;        // more than about 39 degrees: a real corner, its curve swallows small vertices close by

const gap = (p, q) => Math.hypot(q.x - p.x, q.z - p.z);
const bendCos = (a, b, c) => ((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)) / (gap(a, b) * gap(b, c));

/** Walks `reach` metres along the line from vertex i (dir -1 or 1): the point there and the first vertex behind it. The first and last `straight` metres stay straight. */
function walk(points, i, dir, reach, straight) {
  let left = reach, k = i;
  while (k + dir > 0 && k + dir < points.length - 1 && gap(points[k], points[k + dir]) <= left) { left -= gap(points[k], points[k + dir]); k += dir; }
  const a = points[k], b = points[k + dir], isEnd = k + dir === 0 || k + dir === points.length - 1;
  const f = Math.min(isEnd ? Math.max(0, 1 - straight / gap(a, b)) : 1, left / gap(a, b));
  return { point: { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }, next: k + dir };
}
/** Sharp corners become one wide quadratic curve each, whatever small vertices lie next to them. */
function cutCorners(points, turnLength, straight) {
  let line = points;
  for (let i = 1; i < line.length - 1; i++) {
    if (bendCos(line[i - 1], line[i], line[i + 1]) > SHARP_COS) continue;
    let ahead = 0, k = i;                                     // two sharp corners share the way between them
    while (k + 1 < line.length - 1 && ahead < 2 * turnLength) { ahead += gap(line[k], line[k + 1]); k++; if (bendCos(line[k - 1], line[k], line[k + 1]) <= SHARP_COS) break; }
    const shared = k > i && k < line.length - 1 && bendCos(line[k - 1], line[k], line[k + 1]) <= SHARP_COS;
    const p = walk(line, i, -1, turnLength, straight), q = walk(line, i, 1, shared ? Math.min(turnLength, ahead / 2) : turnLength, straight), corner = line[i], curve = [];
    for (let n = 0; n <= 10; n++) {
      const t = n / 10, m = 1 - t;
      curve.push({ x: m * m * p.point.x + 2 * m * t * corner.x + t * t * q.point.x, z: m * m * p.point.z + 2 * m * t * corner.z + t * t * q.point.z });
    }
    line = [...line.slice(0, p.next + 1), ...curve, ...line.slice(q.next)];
    i = p.next + curve.length;
  }
  return line.filter((p, i) => i === 0 || gap(p, line[i - 1]) > 0.05);
}
/** Two gentle averages over 15 m to each side; the ends stay where they are. */
function soften(points) {
  let line = points;
  for (let pass = 0; pass < 2; pass++) {
    line = line.map((p, i) => {
      const w = Math.min(3, Math.max(0, i - 1), Math.max(0, line.length - 2 - i));
      let x = 0, z = 0;
      for (let k = -w; k <= w; k++) { x += line[i + k].x; z += line[i + k].z; }
      return { x: x / (2 * w + 1), z: z / (2 * w + 1) };
    });
  }
  return line;
}

/** Rounds a rough line of {x,z} and returns points every `step` metres (first and last point exact). */
export function roundPath(rough, step = 5, turnLength = TURN_LENGTH) {
  const points = cutCorners(rough.filter((p, i) => i === 0 || gap(p, rough[i - 1]) > 0.05), turnLength, step * 2.4);
  for (let i = points.length - 2; i > 0; i--) if (bendCos(points[i - 1], points[i], points[i + 1]) > STRAIGHT_COS) points.splice(i, 1);
  const dense = [points[0]], last = points.length - 1;
  for (let i = 1; i < last; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const u = Math.hypot(b.x - a.x, b.z - a.z), v = Math.hypot(c.x - b.x, c.z - b.z);
    const reach = Math.min(turnLength, u * (i === 1 ? 0.95 : 0.5), v * (i === last - 1 ? 0.95 : 0.5));
    const p = { x: b.x + (a.x - b.x) * reach / u, z: b.z + (a.z - b.z) * reach / u };
    const q = { x: b.x + (c.x - b.x) * reach / v, z: b.z + (c.z - b.z) * reach / v };
    const pieces = Math.max(3, Math.ceil(reach / 2));
    for (let k = 0; k <= pieces; k++) {
      const t = k / pieces, m = 1 - t;
      dense.push({ x: m * m * p.x + 2 * m * t * b.x + t * t * q.x, z: m * m * p.z + 2 * m * t * b.z + t * t * q.z });
    }
  }
  dense.push(points[last]);
  const result = [{ x: dense[0].x, z: dense[0].z }];
  let carry = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    let along = step - carry;
    while (along <= length) {
      result.push({ x: a.x + (b.x - a.x) * along / length, z: a.z + (b.z - a.z) * along / length });
      along += step;
    }
    carry = length - (along - step);
  }
  if (carry > 0.01) result.push({ x: points[last].x, z: points[last].z });
  return soften(result);
}
export const pathPoints = (nodeIds, step = 5) => roundPath(nodeIds.map(id => NODES[id]), step);
/** Yellow line on the ground from the lane to a stand, exactly as the planes drive it (for the world to paint). */
export function leadLine(standId, dir = "24") {
  const stand = STAND_BY_ID[standId], exit = EXITS[dir].find(id => route(id, stand.entry, stand.size).length);
  const nodes = route(exit, stand.entry, stand.size);
  return roundPath([...nodes.slice(-4).map(id => NODES[id]), stand], 5).slice(-22);
}
