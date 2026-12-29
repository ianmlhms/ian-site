/* chill-drive-sim.js — the road, the car and the traffic of the 3D Cruiser, without any drawing (29 Dec 2026).
 * Metres, seconds, radians. Along the road: s. Sideways: lat, + = right. psi = heading against the road, + = to the right.
 * step functions take a state and return the next one. Classic script (window.CruiseSim); `node scripts/tests/cruise-sim.test.mjs` drives all levels. */
(function (root) {
  "use strict";
  const SEG = 4;                                     // m per road point
  const LANES = [-4.18, 0, 4.18], ROAD_EDGE = 8.3;   // beyond the edge: grass
  const CAR = { half: 2.46, wide: 1.1 };             // half length, half width of the player's car
  const GEAR_TOP = [15, 26, 38, 51, 65, 90];         // m/s at the red line
  const POWER = 265, DRAG = POWER / 80 ** 3, TRACTION = 9.2, BRAKE = 13.5, SHIFT_TIME = 0.16;
  const GRIP = 19, GRIP_GRASS = 7, SIDE_SPEED = 9.5, MAX_ANGLE = 0.4;
  const CRASH_FRONT = 7, CRASH_SIDE = 6.6;           // m/s of impact from which it counts as a crash
  const VERGE_END = 11.6, RAIL = 7.55, CITY_WALL = 7.0, AIR_CONTROL = 0.5;   // AIR_CONTROL: in the air the car still follows half as well, or a hilltop in a bend would throw it into the rail
  const BEND_RAIL = 1.5;                             // bends sharper than this have a guard rail outside (also drawn by the look file)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

  /* ---------- the road ---------- */
  const CURVE_K = 0.0075, Y_K = 0.009, MAX_HEADING = 1.2, EXTEND_AT = 700;
  const rngFor = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  /** cfg: rand, curveMul, hillMul, and lenSegs for a level (without it the road is endless). */
  function createRoad(cfg) {
    const segs = [], path = [{ x: 0, z: 0, y: 0, h: 0, turn: 0 }], R = cfg.rand, cm = cfg.curveMul, hm = Math.min(cfg.hillMul, 1.9), endless = !cfg.lenSegs; let height = 0;
    function section(n, curve, rise) { const y0 = height; for (let i = 0; i < n; i++) { const t = (i + 1) / n; segs.push({ curve: curve * Math.sin(Math.PI * Math.min(1, (i / n) * 1.15)), y: y0 + rise * (t * t * (3 - 2 * t)) }); } height = y0 + rise; }
    function pick() {      // the order of the R() calls decides the shape of the 20 levels: do not change it
      const r = R(), dir = R() < 0.5 ? -1 : 1, side = R() < 0.5 ? -1 : 1;
      if (r < 0.24) section(60 + R() * 40 | 0, 0, dir * R() * 900 * hm);
      else if (r < 0.46) section(45 + R() * 25 | 0, side * (1.6 + R() * 1.6) * cm, dir * R() * 700 * hm);
      else if (r < 0.62) section(40 + R() * 18 | 0, side * (3.4 + R() * 1.4) * cm, 0);
      else if (r < 0.78) section(50 + R() * 30 | 0, side * R() * 1.2 * cm, (1800 + R() * 2200) * hm);
      else if (r < 0.92) section(50 + R() * 30 | 0, side * R() * 1.2 * cm, -(1800 + R() * 2200) * hm);
      else { section(30 + R() * 10 | 0, 0, (1400 + R() * 1200) * hm); section(26 + R() * 10 | 0, side * 1.4 * cm, -(1600 + R() * 1400) * hm); }
    }
    function buildPath() {      // the turn fades out again and the heading stays below 70°: z always grows, so the road never crosses itself (the hills rely on it)
      let p = path[path.length - 1];
      for (let i = path.length - 1; i < segs.length; i++) { const turn = p.turn * 0.994 - segs[i].curve * CURVE_K, h = MAX_HEADING * Math.tanh(turn / MAX_HEADING); p = { x: p.x + Math.sin(h) * SEG, z: p.z + Math.cos(h) * SEG, y: segs[i].y * Y_K, h, turn }; path.push(p); }
    }
    section(30, 0, 0); const target = cfg.lenSegs || 1400; while (segs.length < target) pick(); section(50, 0, 0); buildPath();
    const node = (s) => { const f = clamp(s / SEG, 0, path.length - 2.001), i = Math.floor(f); return [i, f - i]; };
    const kap = (i) => (path[clamp(i, 1, path.length - 1)].h - path[clamp(i, 1, path.length - 1) - 1].h) / -SEG;
    const inc = (i) => (path[clamp(i + 1, 0, path.length - 1)].y - path[clamp(i - 1, 0, path.length - 1)].y) / (2 * SEG);
    return {
      segs, path, finish: endless ? Infinity : (target - 8) * SEG,
      grow(s) { if (endless && s / SEG > segs.length - EXTEND_AT) { const end = segs.length + 400; while (segs.length < end) pick(); buildPath(); } },
      kappa(s) { const [i, t] = node(s); return mix(kap(i), kap(i + 1), t); },
      slope(s) { const [i, t] = node(s); return mix(inc(i), inc(i + 1), t); },
      y(s) { const [i, t] = node(s); return mix(path[i].y, path[i + 1].y, t); },
      at(s, lat) { const [i, t] = node(s), a = path[i], b = path[i + 1], h = mix(a.h, b.h, t); return { x: mix(a.x, b.x, t) - Math.cos(h) * lat, y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) + Math.sin(h) * lat, h }; },
      /** How far a car can go to this side (+1 right, -1 left) and what stops it there. */
      wall(s, side) { if (cfg.city) return { lat: CITY_WALL, hard: true }; const c = segs[Math.min(segs.length - 1, node(s)[0])].curve; return Math.abs(c) > BEND_RAIL && Math.sign(c) === -side ? { lat: RAIL, hard: true } : { lat: VERGE_END, hard: false }; },
    };
  }
  /** The fastest speed the tyres hold in a bend of this curvature. */
  const bendSpeed = (kappa) => Math.sqrt(GRIP * 0.94 / Math.max(1e-5, Math.abs(kappa)));
  /** The next bend the car is too fast for: {speed, side} or null. It looks as far ahead as the brakes need, plus a second. */
  function bendAhead(road, car) {
    for (let d = 0; d < car.v * 1.4 + car.v * car.v / (2 * BRAKE); d += 8) { const k = road.kappa(car.s + d), v = bendSpeed(k); if (car.v > v + 1 && (car.v * car.v - v * v) / (2 * BRAKE * 0.8) + car.v * 1.1 > d) return { speed: v, side: Math.sign(k) }; }
    return null;
  }

  /* ---------- the player's car ---------- */
  const newCar = () => ({ s: 0, lat: 0, v: 0, psi: 0, steer: 0, y: 0, vy: 0, air: 0, gear: 0, shift: 0, rpm: 0.12, slide: 0, grass: false, braking: false, pitch: 0, pitchV: 0, roll: 0, rollV: 0, slope: 0 });
  /** input: up, down, left, right. Returns [next car, events]; events: {type: land|wall|shift, hit} */
  function stepCar(car, input, road, dt) {
    const events = [], roadY = road.y(car.s), slope = road.slope(car.s), kappa = road.kappa(car.s), gap = Math.max(0, car.y - roadY), load = clamp(1 - gap / 0.16, 0, 1), grass = Math.abs(car.lat) > ROAD_EDGE && load > 0;
    /* along the road: engine through the gears, brakes, air, hills */
    let { v, gear, shift } = car; shift = Math.max(0, shift - dt);
    if (shift === 0 && v > GEAR_TOP[gear] * 0.97 && gear < 5) { gear++; shift = SHIFT_TIME; events.push({ type: "shift", hit: 0 }); } else if (gear > 0 && v < GEAR_TOP[gear - 1] * 0.72) gear--;
    const revs = clamp(v / GEAR_TOP[gear], 0, 1), pull = input.up && shift === 0 ? Math.min(TRACTION, POWER / Math.max(v, 1)) * (0.84 + 0.16 * Math.sin(revs * Math.PI * 0.85)) : 0, brake = input.down ? BRAKE * (grass ? 0.45 : 1) : 0;
    let along = (pull * (grass ? 0.62 : 1) - Math.min(brake, v / dt)) * load - DRAG * v * v - (v > 0.2 ? 0.25 : 0) - (input.up || v < 0.2 ? 0 : 0.5 + v * 0.018) - (grass ? Math.min(0.12 * v, 0.004 * v * v + 0.4) : 0) - 9.8 * slope * load;
    /* sideways: the car follows the road by itself as long as the tyres hold; faster than that it runs wide */
    const want = (input.right ? 1 : 0) - (input.left ? 1 : 0), steer = car.steer + (want - car.steer) * (1 - Math.exp(-dt * (want ? 7 : 11))), aim = steer * Math.min(MAX_ANGLE, SIDE_SPEED / Math.max(v, 6)) * clamp(v / 4, 0, 1);
    const hold = Math.sqrt(Math.max(9, (grass ? GRIP_GRASS : GRIP) ** 2 - (brake * 0.55) ** 2)) * Math.max(load, AIR_CONTROL), rate = kappa * v + (aim - car.psi) * 6.5, need = Math.abs(rate) * v, turn = need > hold ? rate * hold / need : rate, slide = v > 6 ? clamp((need - hold) / GRIP, 0, 1) * load : 0;
    along -= slide * 5; v = Math.max(0, v + along * dt);
    let psi = clamp(car.psi + (turn - kappa * v) * dt, -0.7, 0.7), lat = car.lat + v * Math.sin(psi) * dt; const s = car.s + v * Math.cos(psi) * dt / clamp(1 - kappa * car.lat, 0.5, 1.5);
    /* walls and the bank at the end of the verge */
    const side = Math.sign(lat) || 1, wall = road.wall(s, side); let limit = wall.lat; if (wall.hard && Math.abs(car.lat) > wall.lat + 0.6) limit = VERGE_END;      // already behind the rail where it starts
    if (Math.abs(lat) > limit) { const hit = Math.abs(v * Math.sin(psi)); lat = side * limit; if (psi * side > 0) psi = wall.hard ? -psi * 0.3 : 0; v *= wall.hard ? 1 - Math.min(0.4, 0.004 + hit * 0.018) : 1 - 0.6 * dt; if (wall.hard) events.push({ type: "wall", hit, side }); }
    /* up and down: free flight over a crest, back on the wheels in the dip. More speed presses the car down (spoiler) */
    const nextY = road.y(s), nextSlope = road.slope(s), climb = nextSlope * v; let vy = car.vy - (15 + 0.0042 * v * v) * dt, y = car.y + vy * dt, air = car.air + dt;
    if (y <= nextY) { const hit = climb - vy; if (car.air > 0.25) events.push({ type: "land", hit, air: car.air }); if (hit > 9) v *= 0.96; y = nextY; vy = climb; air = 0; } else if (y - nextY < 0.16) air = 0;
    /* the body on its springs */
    const pitchTo = clamp(along, -14, 10) * 0.0036, rollTo = clamp((load > 0 ? turn : 0) * v, -22, 22) * 0.0036, land = events.find((e) => e.type === "land"), pitchV = car.pitchV + ((pitchTo - car.pitch) * 130 - car.pitchV * 13) * dt - (land ? Math.min(0.5, land.hit * 0.03) : 0), rollV = car.rollV + ((rollTo - car.roll) * 130 - car.rollV * 12) * dt;
    const attitude = air > 0 ? mix(car.slope, vy / Math.max(v, 8), 1 - Math.exp(-dt * 2.2)) : mix(car.slope, nextSlope, 1 - Math.exp(-dt * 18));
    return [{ s, lat, v, psi, steer, y, vy, air, gear, shift, rpm: mix(car.rpm, shift > 0 ? 0.45 : Math.max(0.12, clamp(v / GEAR_TOP[gear], 0, 1), input.up && v < 6 ? 0.45 : 0), 1 - Math.exp(-dt * 14)), slide, grass, braking: !!input.down, pitch: car.pitch + pitchV * dt, pitchV, roll: car.roll + rollV * dt, rollV, slope: attitude }, events];
  }

  /* ---------- traffic ---------- */
  const SIZES = { hatch: [2.24, 1.02], sedan: [2.62, 1.04], suv: [2.52, 1.09], van: [2.86, 1.12] }, KINDS = ["hatch", "sedan", "suv", "hatch", "sedan", "van"];
  const newTraffic = (count, cfg, rand) => Array.from({ length: count }, (_, i) => { const lane = Math.floor(rand() * 3), kind = KINDS[i % KINDS.length]; return { id: i, kind, half: SIZES[kind][0], wide: SIZES[kind][1], s: 70 + i * 42 + rand() * 18, lat: LANES[lane], lane, v: cfg.vmin, wish: cfg.vmin + rand() * cfg.vspan, signal: 0, wait: 2 + rand() * 4, braking: false, push: 0, shock: 0, passed: false }; });
  /** One step for every car: keep a distance, overtake slower ones, never cut in right in front of the player. view = how far one can see. */
  function stepTraffic(cars, player, cfg, view, rand, dt) {
    const all = [...cars, { s: player.s, lat: player.lat, v: player.v, half: CAR.half, wide: CAR.wide, player: true }], free = (me, lat) => all.every((o) => { if (o === me || Math.abs(o.lat - lat) > 2.6) return true; const d = o.s - me.s; return o.player ? d > 14 || d < -(10 + Math.max(0, o.v - me.v) * 2.2) : d > 16 || d < -(9 + Math.max(0, o.v - me.v) * 1.5); });
    return cars.map((c) => {
      const d0 = c.s - player.s;
      if (d0 < -110 || d0 > view + 330) {      // out of sight: comes back ahead, or from behind when the player is slower than the traffic
        const lane = Math.floor(rand() * 3), behind = player.v < cfg.vmin && rand() < 0.5; let s = behind ? player.s - 95 : player.s + view + rand() * 260;
        for (let n = 0; n < 8 && all.some((o) => o !== c && Math.abs(o.s - s) < 26); n++) s += behind ? -14 : 30; const wish = cfg.vmin + rand() * cfg.vspan;
        return { ...c, s, lane, lat: LANES[lane], v: wish, wish, signal: 0, wait: 1 + rand() * 4, braking: false, push: 0, shock: 0, passed: behind };
      }
      let lead = null; for (const o of all) if (o !== c && o.s > c.s && Math.abs(o.lat - c.lat) < o.wide + c.wide + 0.25 && (!lead || o.s < lead.s)) lead = o;
      const gap = lead ? Math.max(0.5, lead.s - c.s - lead.half - c.half) : 1e3, dv = lead ? c.v - lead.v : 0, wish = c.shock > 0 ? c.wish * 0.35 : c.wish, room = 4 + c.v * 1.05 + Math.max(0, c.v * dv / 5), acc = clamp(1.9 * (1 - (c.v / wish) ** 4 - (room / gap) ** 2), -9, 1.9);
      let { lane, signal, wait } = c; wait = Math.max(0, wait - dt);
      if (signal !== 0) { const left = Math.abs(signal) - dt; signal = left > 0 ? Math.sign(signal) * left : 0; if (signal === 0 && c.shock <= 0) { const to = lane + Math.sign(c.signal); if (free(c, LANES[to])) lane = to; wait = 3 + rand() * 3; } }
      else if (wait === 0 && c.shock <= 0 && lead && gap < 38 && lead.v < c.wish - 1.5) { const ways = [-1, 1].filter((w) => LANES[lane + w] !== undefined && free(c, LANES[lane + w])); if (ways.length) signal = ways[Math.floor(rand() * ways.length)] * 1.1; else wait = 0.8; }
      const to = LANES[lane] - c.lat, lat = clamp(c.lat + (clamp(to * 1.6, -2.4, 2.4) + c.push) * dt, -7.2, 7.2), v = Math.max(0, c.v + acc * dt);
      return { ...c, s: c.s + v * dt, v, lat, lane, signal, wait, braking: acc < -1.6, push: c.push * Math.exp(-dt * 3), shock: Math.max(0, c.shock - dt) };
    });
  }
  /** Player against traffic: [car, cars, events]; events: {type: "hit", hit, crash} and {type: "pass", gap} (gap = metres between the two sides). */
  function collide(car, cars, dt) {
    const events = []; let me = car;
    const next = cars.map((c) => {
      const ds = c.s - me.s, dl = c.lat - me.lat, along = c.half + CAR.half - Math.abs(ds), across = c.wide + CAR.wide - Math.abs(dl);
      if (along > 0 && across > 0 && me.air < 0.35) {
        if (along < across * 1.6 + Math.abs(me.v - c.v) * dt * 1.5) {      // bumper to bumper
          const dv = (me.v - c.v) * Math.sign(ds); if (dv > 0) { events.push({ type: "hit", hit: dv, crash: dv > CRASH_FRONT }); const k = Math.sign(ds) * dv * 0.62; me = { ...me, v: Math.max(0, me.v - k), s: me.s - Math.sign(ds) * along, pitchV: me.pitchV - Math.min(0.9, dv * 0.03), rollV: me.rollV + Math.sign(dl || 1) * Math.min(0.6, dv * 0.02) }; return { ...c, v: Math.max(0, c.v + k), shock: dv > 3 ? 2.4 : c.shock, push: Math.sign(dl || 1) * Math.min(4, dv * 0.12), signal: 0 }; }
          return c;
        }
        const side = Math.sign(dl) || 1, hit = Math.max(0, me.v * Math.sin(me.psi) * side - c.push * side); events.push({ type: "hit", hit, crash: hit > CRASH_SIDE });      // door to door
        me = { ...me, lat: me.lat - side * across * 0.6, psi: me.psi * side > 0 ? -me.psi * 0.45 : me.psi, v: me.v * (1 - Math.min(0.12, 0.01 + hit * 0.01)) }; return { ...c, lat: clamp(c.lat + side * across * 0.4, -7.2, 7.2), push: side * (1 + hit * 0.7), shock: Math.max(c.shock, 0.8), signal: 0 };
      }
      if (!c.passed && ds < 0) { if (me.v - c.v > 4 && me.v > 28) events.push({ type: "pass", gap: Math.abs(dl) - c.wide - CAR.wide }); return { ...c, passed: true }; }
      return c.passed && ds > 6 ? { ...c, passed: false } : c;
    });
    return [me, next, events];
  }
  const api = Object.freeze({ SEG, LANES, CAR, BEND_RAIL, GEAR_TOP, KINDS, rngFor, createRoad, bendSpeed, bendAhead, newCar, stepCar, newTraffic, stepTraffic, collide });
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CruiseSim = api;
})(typeof self !== "undefined" ? self : this);
