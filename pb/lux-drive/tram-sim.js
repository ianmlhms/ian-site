/* The Luxtram vehicles of Lux Drive: the simulation.  Pure (no THREE).
 *
 * A vehicle never leaves its track: it is a distance `s` along the centre line of a track (the front of the vehicle).  Its seven
 * modules hang together like the real ones: the cab ends and the short modules stand on bogies, so points of the track carry them, and
 * a door module spans from the joint of the one in front to the joint of the one behind.  So a tram is on its rails by construction
 * and its joints stay closed, in every curve (cars are not on rails: the car physics is a different thing).
 *
 * A vehicle runs the line like the real one: it accelerates to the line speed, slows for the curves, brakes to stop with its
 * middle at the stop, waits (the doors), and goes on.  At a terminus it leaves the track for a few seconds (the real tram
 * changes tracks on a crossover and goes back; the game does not draw that) and appears at the first stop of the other track.
 * A vehicle never runs into the one in front of it. */

const CURVE_WINDOW = 14;            // m on each side of a point that measure the turn of the track
const CURVE_STEP = 4;               // m between the samples of the speed limit of the curves
const LATERAL_ACCEL = 1.1;          // m/s2 the passengers stand in a curve
const MIN_CURVE_SPEED = 4.5;        // m/s: the slowest curve speed (a hairpin of the turnback)
const LOOK_AHEAD = 90;              // m: how far ahead the braking for a curve looks
const HEADWAY = 14;                 // m: the free distance two vehicles keep when the front one stands
const STOP_MARGIN = 0.4;            // m: the vehicle is "at the stop" this close to its mark
const OBSTACLE_LOOK = 20;           // m: how far beyond its braking distance the driver sees a car or a bus on the track
const OBSTACLE_STEP = 3;            // m between the points of the track that are tested
const OBSTACLE_CLEAR = 2.9;         // m: a car this close to the centre line of the track is in the way (half the body + the car + a margin)
const DOOR_TIME = 1.3;              // s the doors take to open or close
const DOORS_SHUT = 2;               // s before it leaves the doors begin to close
const HERE = 9;                     // m: a vehicle this close to its mark stands at the stop
const BUS_NEAR = 30;                // m: a bus farther than this beyond the look ahead is not looked at
const OBSTACLE_STOP_GAP = 9;        // m: the vehicle stops this far from the car in its way

/** The speed limit of the curves along a track: [limit per CURVE_STEP metres]. */
function curveLimits(track, maxSpeed) {
  const n = Math.ceil(track.length / CURVE_STEP) + 1;
  const out = new Float32Array(n);
  const a = { x: 0, z: 0, dx: 0, dz: 0 }, b = { x: 0, z: 0, dx: 0, dz: 0 };
  for (let i = 0; i < n; i++) {
    const s = i * CURVE_STEP;
    track.at(Math.max(0, s - CURVE_WINDOW), a); track.at(Math.min(track.length, s + CURVE_WINDOW), b);
    const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));       // rad over the window
    const span = Math.min(track.length, s + CURVE_WINDOW) - Math.max(0, s - CURVE_WINDOW);
    const curvature = span > 1 ? turn / span : 0;
    out[i] = curvature < 1e-4 ? maxSpeed : Math.min(maxSpeed, Math.max(MIN_CURVE_SPEED, Math.sqrt(LATERAL_ACCEL / curvature)));
  }
  return out;
}

export function createTramSim(network, cfg, { vehicles = cfg.vehicles, seed = 11 } = {}) {
  const tracks = network.tracks;
  const stops = network.stops;
  const limits = tracks.map((t) => curveLimits(t, cfg.maxSpeed));
  const modules = cfg.modules, last = modules.length - 1;
  const length = modules.reduce((sum, m) => sum + 2 * m.half, 0);
  const middles = modules.map((m, k) => modules.slice(0, k).reduce((sum, o) => sum + 2 * o.half, m.half));       // m from the tip to the middle of each module
  const bogieAt = modules.flatMap((m, k) => (m.kind === 'C' ? [k === 0 ? cfg.endBogie : length - cfg.endBogie] : m.kind === 'R' ? [middles[k]] : []));
  const trams = [];
  const tmp = { x: 0, z: 0, dx: 0, dz: 0 };
  const obstacle = { active: false, x: 0, z: 0 };       // the player's car: a vehicle brakes for it when it stands on the track ahead

  let busSim = null;                                    // the city buses: a vehicle also waits for one that stands on its track

  const frontMark = (track, stopIdx) => stops[track][stopIdx].s + length / 2;     // the vehicle stands with its middle at the stop
  const limitAt = (track, s) => { const f = Math.max(0, s) / CURVE_STEP, i = Math.min(limits[track].length - 2, Math.floor(f)); return limits[track][i] * (1 - (f - i)) + limits[track][i + 1] * (f - i); };

  /** Places the vehicle on a stop of a track (standing, the doors open for `wait` seconds). */
  function place(tram, track, stopIdx, wait) {
    tram.track = track; tram.stop = stopIdx; tram.s = frontMark(track, stopIdx); tram.v = 0;
    tram.mode = 'dwell'; tram.timer = wait; tram.hidden = false;
  }

  // the vehicles start spread over the line, standing at stops: the first one at the stop next to the start of the game (Philharmonie),
  // on the track that runs EAST like the player does, so that it pulls out in front of the car; the others at Hamilius and Gare
  const starts = [['Philharmonie - MUDAM', 1], ['Hamilius', 0], ['Gare Centrale', 1], ['Rout Bréck - Pafendall', 0], ['Place de Metz', 1]];
  for (let i = 0; i < vehicles; i++) {
    const [want, preferred] = starts[i % starts.length];
    let track = preferred, idx = stops[track].findIndex((s) => s.name === want);
    if (idx < 0) { track = 1 - track; idx = stops[track].findIndex((s) => s.name === want); }
    if (idx < 0) { track = 0; idx = Math.min(stops[0].length - 1, 1 + i * 3); }
    const tram = { id: i, track, s: 0, v: 0, stop: 0, mode: 'dwell', timer: 0, hidden: false, doors: 1, sections: [] };
    for (let k = 0; k <= last; k++) tram.sections.push({ fx: 0, fz: 0, rx: 0, rz: 0 });
    tram.bogies = bogieAt.map(() => ({ x: 0, z: 0, dx: 0, dz: 0 }));
    place(tram, track, idx, 6 + i * 5);
    trams.push(tram);
  }

  /** A point of the track; past its ends the rails go straight on (a vehicle at the first stop reaches behind the start of the line). */
  function railPoint(track, s, out) {
    track.at(s, out);
    const over = s < 0 ? s : s > track.length ? s - track.length : 0;
    out.x += out.dx * over; out.z += out.dz * over;
    return out;
  }
  const p0 = { x: 0, z: 0, dx: 0, dz: 0 }, p1 = { x: 0, z: 0, dx: 0, dz: 0 };
  /** Lays the straight line of a module through two points of the track, `ahead` m and `behind` m from its middle, and sets its front and rear joints. */
  function layModule(track, sec, middle, half, ahead, behind) {
    railPoint(track, middle + ahead, p0); railPoint(track, middle - behind, p1);
    const l = Math.hypot(p0.x - p1.x, p0.z - p1.z) || 1, dx = (p0.x - p1.x) / l, dz = (p0.z - p1.z) / l;
    const cx = p1.x + dx * behind * l / (ahead + behind), cz = p1.z + dz * behind * l / (ahead + behind);
    sec.fx = cx + dx * half; sec.fz = cz + dz * half; sec.rx = cx - dx * half; sec.rz = cz - dz * half;
  }
  function updateSections(tram) {
    const track = tracks[tram.track], secs = tram.sections, guide = cfg.bogieGuide;
    modules.forEach((m, k) => {
      const toTip = cfg.endGuide - m.half;
      if (m.kind === 'R') layModule(track, secs[k], tram.s - middles[k], m.half, guide, guide);
      else if (m.kind === 'C') layModule(track, secs[k], tram.s - middles[k], m.half, k === 0 ? toTip : m.half, k === 0 ? m.half : toTip);
    });
    modules.forEach((m, k) => {
      if (m.kind !== 'S') return;
      const sec = secs[k], front = secs[k - 1], rear = secs[k + 1];
      sec.fx = front.rx; sec.fz = front.rz; sec.rx = rear.fx; sec.rz = rear.fz;
    });
    bogieAt.forEach((d, i) => railPoint(track, tram.s - d, tram.bogies[i]));
  }

  /** The free distance in front of a vehicle on the same track (Infinity: nothing there). */
  function gapAhead(tram) {
    let gap = Infinity;
    for (const o of trams) {
      if (o === tram || o.hidden || o.track !== tram.track || o.s <= tram.s) continue;
      gap = Math.min(gap, (o.s - length) - tram.s);
    }
    return gap;
  }

  function step(tram, dt) {
    if (tram.driven) return;                            // the player has the lever: they set s, v and the doors
    if (tram.mode === 'turn') {
      tram.timer -= dt;
      if (tram.timer <= 0) place(tram, 1 - tram.track, 0, cfg.dwell * 0.6);
      return;
    }
    if (tram.mode === 'dwell') {
      if (!tram.held) tram.timer -= dt;
      if (tram.timer > 0) return;
      if (tram.stop >= stops[tram.track].length - 1) { tram.mode = 'turn'; tram.timer = cfg.turnback; tram.hidden = true; return; }
      tram.mode = 'run'; tram.stop += 1;
    }
    // running: the speed that the stop, the curves ahead and the vehicle in front allow
    const track = tracks[tram.track];
    const toStop = frontMark(tram.track, tram.stop) - tram.s;
    let vMax = Math.min(cfg.maxSpeed, limitAt(tram.track, tram.s));
    vMax = Math.min(vMax, Math.sqrt(2 * cfg.decel * Math.max(0, toStop - STOP_MARGIN * 0.5)) + 0.3);
    for (let d = CURVE_STEP; d <= LOOK_AHEAD; d += CURVE_STEP) {
      const lim = limitAt(tram.track, tram.s + d);
      vMax = Math.min(vMax, Math.sqrt(lim * lim + 2 * cfg.decel * d));
    }
    const look = tram.v * tram.v / (2 * cfg.decel * 1.4) + OBSTACLE_STOP_GAP + OBSTACLE_LOOK;
    if (obstacle.active) {
      for (let d = 0; d <= look; d += OBSTACLE_STEP) {
        track.at(tram.s + d, tmp);
        if (Math.hypot(tmp.x - obstacle.x, tmp.z - obstacle.z) < obstacle.clear) {
          vMax = Math.min(vMax, Math.sqrt(2 * cfg.decel * 1.4 * Math.max(0, d - OBSTACLE_STOP_GAP)));
          break;
        }
      }
    }
    if (busSim) {
      track.at(tram.s, tmp);
      const fx = tmp.x, fz = tmp.z;
      for (const bus of busSim.buses) {
        if (Math.hypot(bus.sections[0].cx - fx, bus.sections[0].cz - fz) > look + BUS_NEAR) continue;
        for (let d = 0; d <= look; d += OBSTACLE_STEP / 2) {
          track.at(tram.s + d, tmp);
          if (busSim.reach(bus, tmp.x, tmp.z, cfg.bodyHalfWidth + 0.05) <= 0) continue;
          vMax = Math.min(vMax, Math.sqrt(2 * cfg.decel * 1.4 * Math.max(0, d - OBSTACLE_STOP_GAP)));
          break;
        }
      }
    }
    const gap = gapAhead(tram);
    if (gap < Infinity) vMax = Math.min(vMax, Math.sqrt(2 * cfg.decel * Math.max(0, gap - HEADWAY)));
    tram.v = tram.v < vMax ? Math.min(vMax, tram.v + cfg.accel * dt) : Math.max(vMax, tram.v - cfg.decel * 1.5 * dt);
    tram.s = Math.min(track.length, tram.s + tram.v * dt);
    if (toStop - tram.v * dt <= STOP_MARGIN && tram.v < 1.2) {
      tram.s = frontMark(tram.track, tram.stop); tram.v = 0; tram.mode = 'dwell'; tram.timer = cfg.dwell;
    }
  }

  function update(dt) {
    for (const tram of trams) {
      step(tram, dt);
      const open = tram.mode === 'dwell' && tram.timer > DOORS_SHUT;
      if (!tram.driven) tram.doors = Math.max(0, Math.min(1, tram.doors + (open ? dt : -dt) / DOOR_TIME));
      if (!tram.hidden) updateSections(tram);
    }
  }
  for (const tram of trams) updateSections(tram);

  /** The push out of a vehicle: { nx, nz, pen, tram, speed, qx, qz, tx, tz } when the circle touches a section, otherwise null ((qx, qz) the nearest point of the
   *  section and (tx, tz) its direction: the car's collider reads the level of the rails there, car-collide.js). */
  function collide(x, z, radius) {
    let best = null;
    const reach = cfg.bodyHalfWidth + radius;
    for (const tram of trams) {
      if (tram.hidden) continue;
      for (const sec of tram.sections) {
        const ex = sec.fx - sec.rx, ez = sec.fz - sec.rz;
        const ll = ex * ex + ez * ez || 1;
        let t = ((x - sec.rx) * ex + (z - sec.rz) * ez) / ll;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = sec.rx + ex * t, qz = sec.rz + ez * t;
        const d = Math.sqrt((x - qx) * (x - qx) + (z - qz) * (z - qz));
        if (d >= reach) continue;
        const pen = reach - d;
        if (best && pen <= best.pen) continue;
        let nx = 1, nz = 0;
        if (d > 1e-4) { nx = (x - qx) / d; nz = (z - qz) / d; }
        const l = Math.sqrt(ll);
        best = { nx, nz, pen, tram: tram.id, speed: tram.v, qx, qz, tx: ex / l, tz: ez / l };
      }
    }
    return best;
  }

  /** The vehicle runs on by itself after the player has driven it: it waits at the stop it stands at, otherwise it goes to the next one. */
  function release(tram) {
    const list = stops[tram.track], here = list.findIndex((_, i) => Math.abs(frontMark(tram.track, i) - tram.s) < HERE);
    tram.driven = false;
    if (here >= 0 && tram.v < 0.1) { tram.stop = here; tram.mode = 'dwell'; tram.timer = cfg.dwell; return; }
    const stopping = tram.v * tram.v / (2 * cfg.decel), next = list.findIndex((_, i) => frontMark(tram.track, i) > tram.s + stopping);
    tram.stop = next < 0 ? list.length - 1 : next; tram.mode = 'run';
  }
  /** Sends a vehicle that `free(tram)` allows to `away` m before a stop, when none is on its way there. Somebody waits: the line has only a few vehicles. */
  function summon(track, stopIdx, away, free) {
    const mark = frontMark(track, stopIdx), s = mark - away;
    if (s < length || trams.some((t) => !t.hidden && t.track === track && t.s > s - length && t.s < mark + length)) return null;
    const tram = trams.find((t) => !t.driven && !t.held && free(t));
    if (!tram) return null;
    const next = stops[track].findIndex((_, i) => frontMark(track, i) > s + 60);
    Object.assign(tram, { track, stop: next, s, v: 8, mode: 'run', hidden: false, doors: 0 });
    updateSections(tram);
    return tram;
  }

  /** The player's car (null: nothing in the way): the vehicles brake for it when it stands on their track. `clear`: m from the middle of the track, less for a walker on a platform. */
  function setObstacle(x, z, clear = OBSTACLE_CLEAR) { obstacle.active = x !== null; obstacle.x = x; obstacle.z = z; obstacle.clear = clear; }

  /** The city buses (bus-sim.js): the vehicles wait for one on their track. */
  function setBuses(sim) { busSim = sim; }

  return { trams, update, release, summon, frontMark, limitAt, collide, setObstacle, setBuses, length, middles, bogieAt, tracks, stops };
}
