/* Strooss iwwerquéieren: the rules, without any drawing. One cell = 1, time in seconds, rows count upwards from 0.
   Everything that drives or floats is a pure function of the time, so the test can look into the future. */
(function (root, factory) { if (typeof module === "object" && module.exports) module.exports = factory(); else root.CrossySim = factory(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const HALF = 6, HOP = 0.13, REACH = 0.32, LOOP_MIN = 44, BACK = 5, N_LEVELS = 20;      // HALF: columns left and right of the middle; REACH: half the width of the animal
  const TRAIN = { len: 17, speed: 42, warn: 1.25 }, KINDS = { car: 1.7, van: 2.1, truck: 3.4, bus: 4.2, tram: 7.5 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mod = (a, n) => ((a % n) + n) % n;
  function rngFor(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /** The course: rows are made on demand, always in order, so a seed always gives the same course. */
  function createCourse({ rand, length = Infinity, hard = null }) {
    const lanes = []; let plan = [], path = 0, dir = 1;
    const between = (a, b) => a + rand() * (b - a), int = (a, b) => Math.floor(between(a, b + 1)), level = (row) => (hard === null ? Math.min(1, row / 160) : hard);
    function traffic(d, tram) {
      const speed = tram ? between(3.2, 4.4) : (1.3 + rand() * 1.7) * (0.78 + Math.min(0.22, d * 1.5) + d * 1.15), items = []; let at = 0;
      while (at < LOOP_MIN) { const r = rand(), kind = tram ? "tram" : r < 0.56 ? "car" : r < 0.72 ? "van" : r < 0.88 ? "truck" : "bus", len = KINDS[kind], gap = Math.max(2.9, speed * 0.85) + rand() * (tram ? 12 : 6.5 - d * 3); items.push({ x: at + len / 2, len, kind, look: rand() }); at += len + gap; }
      return { items, loop: at, speed: speed * dir };
    }
    function logs(d) { const items = []; let at = 0; while (at < LOOP_MIN) { const len = int(2, d > 0.6 ? 3 : 4); items.push({ x: at + len / 2, len, look: rand() }); at += len + between(1.3, 2.1 + d); } return { items, loop: at, speed: between(0.8, 1.35 + d * 0.8) * dir }; }
    function group(row) {      // what comes next: a few roads, a river, rails; always with grass in between
      const d = level(row), r = rand(), early = row < 9, river = hard === null ? row > 12 : hard > 0.15, rail = hard === null ? row > 20 : hard > 0.1, out = [];
      if (river && r < 0.3) { const pads = rand() < 0.35; for (let i = pads ? 1 : int(1, 2 + Math.round(d * 2)); i > 0; i--) out.push(pads ? "pads" : "river"); }
      else if (rail && r < 0.46) for (let i = int(1, 1 + Math.round(d)); i > 0; i--) out.push("rail");
      else for (let i = early ? int(1, 2) : int(1, 3 + Math.round(d * 2)); i > 0; i--) out.push(d > 0.12 && rand() < 0.1 ? "tram" : "road");
      for (let i = int(1, d > 0.6 ? 1 : 2); i > 0; i--) out.push("grass");
      return out;
    }
    function make(row) {
      const lane = { row, type: "grass", trees: [], coin: null };
      if (row < 3) { for (let c = -HALF; c <= HALF; c++) if (Math.abs(c) > 2 && rand() < (row < 0 ? 0.6 : 0.3)) lane.trees.push({ c, look: rand() }); return lane; }
      if (row >= length) { lane.type = row === length ? "finish" : "grass"; if (row > length + 1) for (let c = -HALF; c <= HALF; c++) if (rand() < 0.22) lane.trees.push({ c, look: rand() }); return lane; }
      if (!plan.length) plan = group(row); lane.type = plan.shift(); dir = -dir; if (rand() < 0.25) dir = -dir;
      const d = level(row);
      if (lane.type === "road" || lane.type === "tram") Object.assign(lane, traffic(d, lane.type === "tram"));
      else if (lane.type === "river") { if (lanes.at(-1).type === "river") dir = -Math.sign(lanes.at(-1).speed); Object.assign(lane, logs(d)); }
      else if (lane.type === "rail") Object.assign(lane, { every: between(5.5, 9) - d * 1.8, phase: rand() * 9, dir });
      else if (lane.type === "pads") { lane.pads = [path]; for (let c = -HALF; c <= HALF; c++) if (c !== path && rand() < 0.3) lane.pads.push(c); }
      else {      // grass: the path wanders sideways and everything it touches stays free of trees
        const next = clamp(path + int(-3, 3), -HALF + 1, HALF - 1), a = Math.min(path, next), b = Math.max(path, next); path = next;
        for (let c = -HALF; c <= HALF; c++) if ((c < a || c > b) && rand() < 0.34) lane.trees.push({ c, look: rand() });
      }
      if (rand() < 0.13 && lane.type !== "river") { const c = lane.type === "pads" ? lane.pads[int(0, lane.pads.length - 1)] : int(-4, 4); if (!lane.trees.some((t) => t.c === c)) lane.coin = c; }
      return lane;
    }
    const FIRST = -8; for (let r = FIRST; r < 3; r++) lanes.push(make(r));
    return { length, lane(row) { while (lanes.length <= row - FIRST) lanes.push(make(lanes.length + FIRST)); return lanes[row - FIRST] || null; } };
  }
  const levelCourse = (n) => createCourse({ rand: rngFor(4711 + n * 977), length: 24 + n * 4, hard: 0.05 + (n - 1) / 19 * 0.95 });
  const endlessCourse = (seed) => createCourse({ rand: rngFor(seed) });

  /** Where a car or a log is at time t (its middle). */
  const place = (lane, item, t) => mod(item.x + lane.speed * t + lane.loop / 2, lane.loop) - lane.loop / 2;
  /** The train on a rail row: null, or {warn, x} with x = its front. */
  function train(lane, t) { const run = (80 + TRAIN.len) / TRAIN.speed, k = mod(t + lane.phase, lane.every + run) - lane.every + 0; if (k < -TRAIN.warn) return null; return { warn: true, x: k < 0 ? null : lane.dir * (-40 + k * TRAIN.speed) }; }
  const hits = (x, middle, len) => Math.abs(x - middle) < len / 2 + REACH - 0.06;
  const deadly = (lane, x, t) => { if (lane.items && lane.type !== "river") return lane.items.some((c) => hits(x, place(lane, c, t), c.len)); if (lane.type === "rail") { const T = train(lane, t); return !!T && T.x !== null && hits(x, T.x - lane.dir * TRAIN.len / 2, TRAIN.len); } return false; };

  const newRun = () => ({ row: 0, x: 0, from: null, hop: 1, best: 0, face: 0, log: null, off: 0, next: null, dead: null, won: false, line: -BACK, coins: 0 });
  /** Is the way free? Trees, the edge of the course and the line behind the player are not. */
  function canGo(run, course, dr, dc) { const lane = course.lane(run.row + dr); if (!lane || run.row + dr < run.line || run.row + dr < -4) return false; const x = lane.type === "river" ? run.x + dc : Math.round(run.x + dc); return Math.abs(x) <= HALF + 0.4 && !lane.trees.some((q) => q.c === x); }
  function hop(run, course, dr, dc) {
    const face = dr > 0 ? 0 : dr < 0 ? 2 : dc > 0 ? 1 : 3;
    if (run.dead || run.won) return [run, []];
    if (run.hop < 1) return [{ ...run, next: [dr, dc] }, []];
    if (!canGo(run, course, dr, dc)) return [{ ...run, face }, [{ type: "bump" }]];
    const lane = course.lane(run.row + dr), x = lane.type === "river" ? run.x + dc : clamp(Math.round(run.x + dc), -HALF, HALF);
    return [{ ...run, face, from: { row: run.row, x: run.x }, row: run.row + dr, x, hop: 0, log: null, best: Math.max(run.best, run.row + dr) }, [{ type: "hop" }]];
  }
  /** One small step of time (dt up to 1/60 s); t = time after the step. creep = rows per second the line behind the player moves up. */
  function step(run, course, t, dt, creep) {
    if (run.dead || run.won) return [run, []];
    let r = { ...run, line: Math.max(run.line + creep * dt, run.best - 9), hop: Math.min(1, run.hop + dt / HOP) }; const ev = [], landed = run.hop < 1 && r.hop >= 1;
    const lane = course.lane(r.row), die = (why) => { r = { ...r, dead: why }; ev.push({ type: "dead", why }); };
    if (r.log) { r = { ...r, x: place(lane, r.log, t) + r.off }; if (Math.abs(r.x) > HALF + 1.6) die("water"); }
    if (landed) {
      if (lane.type === "river") { const log = lane.items.find((g) => Math.abs(r.x - place(lane, g, t)) < g.len / 2 + 0.28); if (log) { const lim = log.len / 2 - 0.4, off = clamp(r.x - place(lane, log, t), -lim, lim); r = { ...r, log, off, x: place(lane, log, t) + off }; } else die("water"); }
      else if (lane.type === "pads" && !lane.pads.includes(r.x)) die("water");
      else if (lane.type === "finish") { r = { ...r, won: true }; ev.push({ type: "won" }); }
      if (!r.dead && lane.coin !== null && lane.coin === Math.round(r.x)) ev.push({ type: "coin", lane });
    }
    if (!r.dead && r.hop > 0.35 && deadly(lane, r.x, t)) die(lane.type === "rail" ? "train" : "car");
    if (!r.dead && r.row < r.line - 0.5) die("bird");
    if (!r.dead && r.hop >= 1 && r.next) { const [dr, dc] = r.next; const [n, e] = hop({ ...r, next: null }, course, dr, dc); r = n; ev.push(...e); }
    return [r, ev];
  }
  const creepFor = (rows) => 0.32 + Math.min(1, rows / 160) * 0.38;
  return { HALF, HOP, N_LEVELS, TRAIN, KINDS, rngFor, createCourse, levelCourse, endlessCourse, place, train, deadly, newRun, canGo, hop, step, creepFor };
});
