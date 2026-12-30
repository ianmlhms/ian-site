// What stands between a village house and its street: hedge, wall or fence with
// gaps for the door and the drive, paving, a parked car, shrubs and flowers.
// Everything is worked out from the real house and the real road.
import { before, frontOf } from './fronts.js';
import { STYLE } from './building-style.js';
import { insidePoly } from './landmark-util.js';
import { SPEC, mulberry } from './motor-pool.js';
import { SIZE } from './things.js';
const STEP = 1.6, // m between two points of a hedge
  REACH = 24, // m: a house further back has no front garden
  FORECOURT = 2.5, // m: a shallower yard is paved
  DOOR_GAP = 0.75,
  DRIVE_GAP = 1.55,
  BAY = 2.55, // m of a car park for one car
  SUN = [0.884, 0.468];
const CARS = ['hatch', 'hatch', 'sedan', 'estate', 'suv', 'suv', 'van'];
const HEDGES = [0x4f7a41, 0x5b8447, 0x456f43, 0x6b8a48],
  STONES = [0xc3ae84, 0xb5a78e, 0xa79a85, 0xcbb995],
  RENDERS = [0xd9d5ca, 0xcbc7bd, 0xb4b2ab],
  PICKETS = [0x8a6242, 0x7a5a43, 0xe9e6dc, 0x9d7a55],
  RAILS = [0x3d4346, 0x5b6468, 0x2f4a3b],
  BLOSSOMS = [0xc93a4b, 0xdd86a6, 0xe5b93b, 0xe9e4da],
  LIDS = [0x2c5f9e, 0x3f7a42, 0x7a4f32, 0x2d2f31];
export const KIND = Object.freeze({ plain: 0, leaves: 10, flowers: 8, masonry: 9 });
const channels = (tint) => [tint >> 16, (tint >> 8) & 255, tint & 255];
const footway = (e) => (e.flags & 3 ? (e.kind <= 4 ? 1.85 : 1.43) + 0.75 : 0.7);

// Four corners in one colour, darker at the first two. A garden has hundreds of
// these, so nothing here may leave an object behind.
function panel(batch, a, b, c, d, rgb, low, high, kind) {
  const corner = (p, k) => batch.corner(p, Math.min(255, rgb[0] * k), Math.min(255, rgb[1] * k), Math.min(255, rgb[2] * k), kind);
  corner(a, low);
  corner(b, low);
  corner(c, high);
  corner(a, low);
  corner(c, high);
  corner(d, high);
}
// The corners of one piece of a band: four at its start, four at its end.
const BOX = Array.from({ length: 8 }, () => [0, 0, 0]);
function setEnd(first, p, ox, oz, low, high) {
  for (let k = 0; k < 4; k++) {
    const side = k === 1 || k === 2 ? 1 : -1,
      c = BOX[first + k];
    c[0] = p.x + ox * side;
    c[1] = p.y + (k < 2 ? low : high);
    c[2] = p.z + oz * side;
  }
}
// A band with a flat top along points {x, y, z}: a hedge, a wall or a rail.
function band(batch, path, half, low, high, tint, kind, topKind = kind) {
  const rgb = channels(tint),
    foot = kind === KIND.leaves ? 0.74 : 0.92;
  const wall = (a, b, c, d, nx, nz) => {
    const k = 0.72 + 0.26 * Math.max(0, nx * SUN[0] + nz * SUN[1]);
    panel(batch, BOX[a], BOX[b], BOX[c], BOX[d], rgb, k * foot, k, kind);
  };
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1],
      q = path[i],
      l = Math.hypot(q.x - p.x, q.z - p.z);
    if (l < 0.02) continue;
    const dx = (q.x - p.x) / l,
      dz = (q.z - p.z) / l;
    setEnd(0, p, -dz * half, dx * half, low, high);
    setEnd(4, q, -dz * half, dx * half, low, high);
    wall(0, 4, 7, 3, dz, -dx);
    wall(1, 5, 6, 2, -dz, dx);
    panel(batch, BOX[3], BOX[7], BOX[6], BOX[2], rgb, 1.08, 1.08, topKind);
    if (i === 1) wall(0, 1, 2, 3, -dx, -dz);
    if (i === path.length - 1) wall(4, 5, 6, 7, dx, dz);
  }
}
function post(batch, { x, y, z }, half, low, high, tint, kind = KIND.plain) {
  band(batch, [{ x: x - half, y, z }, { x: x + half, y, z }], half, low, high, tint, kind);
}
function picket(batch, path, tint) {
  const rgb = channels(tint);
  for (const y of [0.24, 0.7]) band(batch, path, 0.025, y, y + 0.08, tint, KIND.plain);
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1],
      q = path[i],
      n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.z - p.z) / 0.21));
    for (let j = 0; j < n; j++) {
      const at = (t, y) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t + y, p.z + (q.z - p.z) * t],
        t = j / n,
        w = 0.55 / n;
      panel(batch, at(t, 0.05), at(t + w, 0.05), at(t + w, 0.96), at(t, 0.96), rgb, 0.82, 1, KIND.plain);
    }
  }
}
function railing(batch, path, low, tint) {
  for (const y of [0.12, 0.34, 0.56]) band(batch, path, 0.022, low + y, low + y + 0.045, tint, KIND.plain);
  for (const p of path) post(batch, p, 0.035, low - 0.05, low + 0.68, tint);
}

const sideOf = (px, pz, qx, qz, x, z) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
function crosses(ax, az, bx, bz, [cx, cz, dx, dz]) {
  return (
    sideOf(ax, az, bx, bz, cx, cz) * sideOf(ax, az, bx, bz, dx, dz) < 0 &&
    sideOf(cx, cz, dx, dz, ax, az) * sideOf(cx, cz, dx, dz, bx, bz) < 0
  );
}
// From the front of the house to the line behind the footway.
function depthAt(world, f, u) {
  let v = 0;
  for (let k = 0; k < 14; k++) {
    const q = world.near(...before(f, u, v)),
      room = q ? q.dist - q.e.w - footway(q.e) : 10;
    if (room < 0.1) return v + room;
    v += Math.min(10, room);
    if (v > REACH) return Infinity;
  }
  return v;
}

export function yards(batch, world, x, z, houses, trunks, keepClear, { walls, bushes, points, spruces, surveyed }) {
  const older = walls.length,
    cars = [],
    things = [],
    paving = [],
    paths = [],
    fences = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      world.verges.each((x / 250 + i) * 4096 + z / 250 + j, (kind, ax, az, bx, bz) => {
        if (Math.max(x - ax, ax - x - 250, z - az, az - z - 250) < 40) (kind < 6 ? paths : fences).push([ax, az, bx, bz]);
      });
  const site = world.streets.get((x / 250) * 4096 + z / 250);
  const blocked = (px, pz) => things.some((t) => Math.hypot(t.x - px, t.z - pz) < SIZE[t.kind]) || keepClear(px, pz);
  for (const t of site?.things || []) if (t.kind !== 'hall') stand(t);
  const halls = new Set();
  for (const { x: px, z: pz } of site?.things.filter((t) => t.kind === 'hall') || []) {
    const home = houses.find((h) => !h.clear(px, pz));
    if (home) halls.add(home.b);
  }
  halls.forEach(hall);
  for (const house of houses) {
    const { b } = house;
    if ((b.style & 7) > STYLE.apartment || b.style & 8 || b.eave < 2.3) continue;
    const { front: f, old } = frontOf(b, world);
    if (!f?.road || f.len < 4.5) continue;
    const [mx, mz] = before(f, f.len / 2, 0);
    if (mx < x || mx >= x + 250 || mz < z || mz >= z + 250) continue;
    const depth = depthAt(world, f, f.len / 2);
    if (depth > REACH) continue;
    if (depth < 0.9) {
      paving.push([before(f, 0, -0.4), before(f, f.len, -0.4), before(f, f.len, 1.8), before(f, 0, 1.8)]);
      continue;
    }
    plot(house, f, old, depth, houses.filter((h) => h !== house && h.clear(mx, mz, 26) < 26));
  }
  for (const lot of site?.paved || []) if (lot.park) fill(lot);

  // Put a thing beside the road it belongs to. The map often has it on the line.
  function stand({ kind, x: px, z: pz }) {
    const q = world.near(px, pz),
      seat = kind === 'shelter' ? 0.95 : 0.35;
    let yaw = 0;
    if (q) {
      const { a, b: end } = q.e,
        cx = a.x + (end.x - a.x) * q.t,
        cz = a.z + (end.z - a.z) * q.t,
        least = q.e.w + (kind === 'shelter' ? footway(q.e) + seat : q.e.flags & 3 ? 1.35 : 0.9),
        side = q.dist > 0.2 ? Math.atan2(pz - cz, px - cx) : q.e.h + Math.PI / 2;
      yaw = Math.PI * 1.5 - side;
      if (q.dist < least || (kind === 'shelter' && q.dist < least + 3)) {
        px = cx + Math.cos(side) * least;
        pz = cz + Math.sin(side) * least;
      }
    }
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      half = kind === 'shelter' ? 1.9 : 0;
    for (const u of [-half, half]) {
      const [X, Z] = [px + c * u, pz - s * u],
        road = world.near(X, Z);
      if ((road && road.dist < road.e.w + 0.5 + half / 2) || houses.some((h) => h.clear(X, Z) < seat) || blocked(X, Z)) return;
    }
    const curb = q && world.near(px, pz),
      onWalk = curb && curb.e.flags & 3 && curb.dist < curb.e.w + 1.8,
      y = onWalk ? curb.h + 0.14 : world.bed(px, pz) - (kind === 'shelter' ? -0.06 : 0.095);
    things.push({ kind, x: px, y, z: pz, yaw });
    const r = { shelter: 0.1, cross: 0.4, fountain: 1 }[kind];
    if (r) walls.push([px - c * half - s * 0.6 * (half > 0), pz + s * half - c * 0.6 * (half > 0), px + c * half - s * 0.6 * (half > 0), pz - s * half - c * 0.6 * (half > 0), r, y - 0.5, y + 2.3]);
  }
  // A town hall: its name over the door and two flags.
  function hall(b) {
    const { front: f } = frontOf(b, world);
    if (!f) return;
    const door = ((f.door + 0.5) * f.len) / f.cells,
      [px, pz] = before(f, door, 0.06),
      y = world.height(b.cx, b.cz) + Math.min(3.1, b.eave - 0.5);
    things.push({ kind: 'hall', x: px, y, z: pz, yaw: Math.atan2(f.nx, f.nz) });
    const flags = [[0xd8232f, 0xf2f0ea, 0x3aa0dd], [0x1f4694, 0x1f4694, 0x1f4694]];
    flags.forEach((stripes, i) => {
      const [qx, qz] = before(f, door + (i ? 2.6 : -2.6), 1.3),
        q = world.near(qx, qz);
      if ((q && q.dist < q.e.w + 0.4) || blocked(qx, qz)) return;
      const p = { x: qx, y: world.bed(qx, qz) - 0.095, z: qz };
      post(batch, p, 0.045, -0.2, 7, 0xd5d8d8);
      stripes.forEach((tint, k) => {
        const rgb = channels(tint),
          at = (t, h) => [qx + f.dx * t, p.y + h, qz + f.dz * t];
        for (const [t0, t1, l] of [[0.05, 0.6, 0.96], [0.6, 1.2, 0.8], [1.2, 1.8, 1]])
          panel(batch, at(t0, 6.45 - k * 0.42 - t0 * 0.08), at(t1, 6.45 - k * 0.42 - t1 * 0.08), at(t1, 6.87 - k * 0.42 - t1 * 0.08), at(t0, 6.87 - k * 0.42 - t0 * 0.08), rgb, l, l, KIND.plain);
      });
    });
  }
  // Cars stand nose in along the edges of a car park, in half of its bays.
  function fill({ poly, x0, z0 }) {
    const rng = mulberry(Math.round(x0 * 7 + z0));
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 6) continue;
      const dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l;
      for (let u = 1.6; u < l - 1.4; u += BAY) {
        const here = rng() < 0.55,
          kind = CARS[Math.floor(rng() * CARS.length)],
          nose = rng() < 0.7;
        for (const side of here ? [-1, 1] : []) {
          const [nx, nz] = [-dz * side, dx * side],
            cx = a[0] + dx * u + nx * 2.7,
            cz = a[1] + dz * u + nz * 2.7;
          if (cx < x || cx >= x + 250 || cz < z || cz >= z + 250 || !insidePoly(poly, cx, cz) || !insidePoly(poly, cx + nx * 2.2, cz + nz * 2.2)) continue;
          put(kind, cx, cz, Math.atan2(nz, nx) + (nose ? Math.PI : 0), Math.round(cx * 31 + cz), houses);
        }
      }
    }
  }
  // A parked car, if there is room for it off the road.
  function put(type, cx, cz, h, seed, others) {
    const { L, W } = SPEC[type],
      [c, s] = [Math.cos(h), Math.sin(h)];
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]].map(([i, j]) => [cx + (c * i * L - s * j * W) / 2, cz + (s * i * L + c * j * W) / 2]);
    const inWay = ([px, pz]) => {
      const q = world.near(px, pz);
      return (q && q.dist < q.e.w + 0.9) || blocked(px, pz) || others.some((o) => o.clear(px, pz) < 0.3);
    };
    if (trunks.some(([X, Z]) => Math.hypot(X - cx, Z - cz) < 2.6) || cars.some((o) => Math.hypot(o.x - cx, o.z - cz) < 2.4) || corners.some(inWay)) return false;
    const nose = world.bed(cx + c * L * 0.3, cz + s * L * 0.3),
      tail = world.bed(cx - c * L * 0.3, cz - s * L * 0.3),
      y = (nose + tail) / 2 - 0.095,
      k = (L - W) / 2;
    if (Math.abs(nose - tail) > 0.75) return false;
    cars.push({ e: true, type, seed, x: cx, y: y - 0.06, z: cz, h, pitch: Math.atan2(nose - tail, L * 0.6), width: W, length: L });
    walls.push([cx - c * k, cz - s * k, cx + c * k, cz + s * k, W / 2, y - 0.3, y + 1.5]);
    return true;
  }
  function plot(house, f, old, depth, others) {
    const { b } = house;
    const rng = mulberry(b.id),
      free = (px, pz, gap) => !others.some((h) => h.clear(px, pz) < gap) && !blocked(px, pz),
      choose = (list) => list[Math.floor(rng() * list.length)];
    // Halfway to the neighbour, six metres at most.
    const margin = (side) => {
      for (let m = 0.8; m < 6; m += 0.8) {
        const [px, pz] = before(f, side < 0 ? -m : f.len + m, -1);
        if (others.some((h) => h.clear(px, pz) < m + 0.4) || blocked(px, pz)) return m - 0.8;
      }
      return 6;
    };
    const left = margin(-1),
      right = margin(1),
      door = ((f.door + 0.5) * f.len) / f.cells,
      paved = depth < FORECOURT;
    const beside = f.gate < 0 && depth > 3 && Math.max(left, right) > 3.4;
    const drive =
      f.gate >= 0 ? ((f.gate + 0.5) * f.len) / f.cells : beside ? (left > right ? -left / 2 - 0.4 : f.len + right / 2 + 0.4) : null;
    const pave = (from, to, back, out) => paving.push([before(f, from, back), before(f, to, back), before(f, to, out), before(f, from, out)]);
    if (paved) pave(-Math.min(left, 0.8), f.len + Math.min(right, 0.8), -0.4, depth + 0.9);
    else {
      pave(door - 0.6, door + 0.6, -0.4, depth + 0.9);
      if (drive !== null) pave(drive - 1.4, drive + 1.4, beside ? -5 : -0.4, depth + 0.9);
    }
    // A mapped hedge, wall or fence is better than an invented one.
    const mapped = fences.some(([ax, az, bx, bz]) =>
      [0.2, 0.5, 0.8].some((t) => {
        const [px, pz] = before(f, f.len * t, depth / 2),
          k = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
        return Math.hypot(px - ax - (bx - ax) * k, pz - az - (bz - az) * k) < depth / 2 + 1.5;
      }),
    );
    const roll = rng(),
      type = mapped || depth < 1.4 || halls.has(b) ? 'open'
        : old ? (roll < 0.38 ? 'wall' : roll < 0.67 ? 'hedge' : roll < 0.86 ? 'picket' : 'open')
        : roll < 0.42 ? 'hedge' : roll < 0.74 ? 'railing' : roll < 0.86 ? 'wall' : 'open';
    if (type !== 'open' && !(paved && type === 'hedge')) {
      const tone = { hedge: HEDGES, wall: old ? STONES : RENDERS, picket: PICKETS, railing: RAILS }[type],
        look = { type, tint: choose(tone), base: choose(RENDERS), old, high: type === 'hedge' ? 0.8 + rng() * 0.7 : 0.55 + rng() * 0.4 };
      const gaps = [[door - DOOR_GAP, door + DOOR_GAP]];
      if (drive !== null) gaps.push([drive - DRIVE_GAP, drive + DRIVE_GAP]);
      let from = -left;
      for (const [lo, hi] of [...gaps.sort((p, q) => p[0] - q[0]), [f.len + right, Infinity]]) {
        if (lo - from > 0.7) line(from, Math.min(lo, f.len + right), look);
        from = Math.max(from, hi);
      }
      if (left > 0.7 && depth > 3 && !(beside && drive < 0))
        fence(Array.from({ length: Math.ceil(depth / STEP) + 1 }, (_, i) => before(f, -left, Math.min(depth, i * STEP))), look);
    }
    park();
    plant();

    function line(from, to, look) {
      const n = Math.max(1, Math.ceil((to - from) / STEP)),
        row = [];
      for (let i = 0; i <= n; i++) {
        const u = from + ((to - from) * i) / n,
          v = depthAt(world, f, u);
        row.push(v > 0.8 && Math.abs(v - depth) < 6 ? before(f, u, v) : null);
      }
      fence(row, look);
    }
    function offRoad(px, pz, gap = -0.25) {
      const q = world.near(px, pz);
      return !q || q.dist > q.e.w + footway(q.e) + gap;
    }
    // Draw the pieces that cross nothing.
    function fence(row, look) {
      let run = [];
      const flush = () => {
        if (run.length > 1) build(run, look);
        run = [];
      };
      row.forEach((p, i) => {
        const last = row[i - 1],
          ok = p && free(...p, 0.45) && offRoad(...p),
          joined = run.length && ok && offRoad((p[0] + last[0]) / 2, (p[1] + last[1]) / 2);
        if (run.length && ok && !joined) flush();
        else if (joined && paths.some((s) => crosses(last[0], last[1], p[0], p[1], s))) flush();
        if (!ok) flush();
        else run.push({ x: p[0], y: world.bed(...p) - 0.095, z: p[1] });
      });
      flush();
    }
    function build(path, { type, tint, base, old, high }) {
      const solid = (r, top) => {
        for (let i = 1; i < path.length; i++) {
          const [p, q] = [path[i - 1], path[i]];
          walls.push([p.x, p.z, q.x, q.z, r, Math.min(p.y, q.y) - 0.3, Math.max(p.y, q.y) + top]);
        }
      };
      if (type === 'hedge') {
        band(batch, path, 0.34, -0.3, high, tint, KIND.leaves);
        return solid(0.3, high);
      }
      if (type === 'picket') {
        picket(batch, path, tint);
        return solid(0.06, 0.95);
      }
      const low = type === 'wall' ? high : 0.42;
      band(batch, path, 0.14, -0.4, low, type === 'wall' ? tint : base, type === 'wall' && old ? KIND.masonry : KIND.plain);
      band(batch, path, 0.19, low, low + 0.07, type === 'wall' && old ? tint : 0xc9c5ba, KIND.plain);
      if (type === 'railing') railing(batch, path, low + 0.07, tint);
      else for (const p of [path[0], path.at(-1)]) post(batch, p, 0.21, -0.4, low + 0.3, tint, old ? KIND.masonry : KIND.plain);
      solid(0.16, low + 0.1);
    }
    function park() {
      if (rng() > 0.72) return;
      const car = CARS[Math.floor(rng() * CARS.length)],
        { L, W } = SPEC[car],
        out = Math.atan2(f.nz, f.nx);
      let u, v, h;
      if (drive !== null && depth > L + 1) {
        [u, v, h] = [drive, beside && rng() < 0.4 ? L / 2 - 2.5 : 0.7 + L / 2, rng() < 0.6 ? out : out + Math.PI];
      } else if (depth > W + 0.7 && depth < 5) {
        u = door > f.len / 2 ? door - DOOR_GAP - L / 2 - 0.2 : door + DOOR_GAP + L / 2 + 0.2;
        if (u - L / 2 < -left || u + L / 2 > f.len + right) return;
        [v, h] = [depth - W / 2 - 0.35, out + (rng() < 0.5 ? 1 : -1) * (Math.PI / 2)];
      } else return;
      const [cx, cz] = before(f, u, v);
      if (put(car, cx, cz, h, b.id, [...others, house]) && !paved && h !== out && h !== out + Math.PI)
        pave(u - L / 2 - 0.4, u + L / 2 + 0.4, 0, depth + 0.9);
    }
    function plant() {
      const open = (u, gap) => Math.abs(u - door) > DOOR_GAP + gap && (drive === null || Math.abs(u - drive) > DRIVE_GAP + gap) && u > 0.2 && u < f.len - 0.2;
      const place = (u, v) => {
        const [px, pz] = before(f, u, v);
        return { x: px, y: world.bed(px, pz) - 0.095, z: pz };
      };
      const clear = (p, room = 0) => free(p.x, p.z, 1) && offRoad(p.x, p.z, room) && !cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 3.3);
      if (depth > 1.3 && depth < 5 && rng() < 0.45)
        for (const side of [-1, 1]) {
          const p = place(door + side * 1.15, 0.42);
          if (!clear(p)) continue;
          post(batch, p, 0.2, -0.1, 0.42, 0xa9643f);
          bushes.push([p.x, p.y + 0.38, p.z, rng() * 6, 0.62, 0.75, 0.62]);
        }
      if (rng() < 0.3 && depth > 1.2 && open(f.len - 0.7, 0.5))
        for (let i = 0; i < 2; i++) {
          const p = place(f.len - 0.6 - i * 0.68, 0.42);
          if (!clear(p)) continue;
          post(batch, p, 0.27, -0.1, 0.92, 0x474b4d);
          post(batch, p, 0.3, 0.92, 1.01, choose(LIDS));
        }
      if (paved) return;
      if (rng() < 0.5) {
        // a bed of flowers along the wall
        const row = [];
        const flush = () => row.length > 1 && band(batch, row, 0.3, -0.2, 0.34, tint, KIND.flowers),
          tint = choose(BLOSSOMS);
        for (let u = 0.6; u < f.len - 0.6; u += 0.9) {
          const p = place(u, 0.45);
          if (open(u, 0.3) && clear(p)) row.push(p);
          else flush(), (row.length = 0);
        }
        flush();
      }
      for (let i = Math.floor((depth * f.len) / 24 + rng() * 2); i > 0; i--) {
        const u = rng() * f.len,
          p = place(u, 1.4 + rng() * (depth - 2.6)),
          size = rng();
        if (!open(u, 0.9) || !clear(p, 0.7)) continue;
        if (!surveyed && depth > 6 && size > 0.86) points.push([p.x, p.y, p.z, 4 + rng() * 2.5]);
        else if (depth > 5 && size > 0.68) spruces.push([p.x, p.y, p.z, 2.6 + rng() * 3]);
        else bushes.push([p.x, p.y, p.z, rng() * 6, 1.3 + size, 1.2 + rng() * 0.9, 1.2 + rng() * 0.7]);
      }
    }
  }
  return { cars, things, paving, walls: walls.slice(older) };
}
