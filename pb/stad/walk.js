// The player on foot: where they can go, how fast, and what they see.
import { WATER } from './floor.js';
export const WALK = 1.75, // m/s
  RUN = 5.6;
const RADIUS = 0.27, // m, of the body
  STEP = 0.42, // m, the highest step up
  DROP = 0.62, // m, the deepest step down
  AHEAD = 0.45, // m to the look at the slope
  CLIMB = 0.5, // m up or down over that distance, more is a cliff
  TALL = 1.72,
  KNEE = 0.55, // m: lower things are stepped over or stood on
  HEIGHTS = [0.62, 1.05, 1.5], // where the body meets a drawn wall
  PACE = 0.09, // m, one piece of a move
  ASIDE = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3]; // rad: ways along an obstacle
const signed = (h) => Math.atan2(Math.sin(h), Math.cos(h));
const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

/** `solid(x, z, r, y)` are the walls and things of the world, `moving(x, z, r, y)` cars and trams. */
export function createWalk({ floor, solid, moving, inHouse }) {
  const push = { x: 0, z: 0 },
    good = { x: 0, y: 0, z: 0 };
  let p = null,
    stuck = 0,
    bumps = 0;

  // The floor at a point for somebody at the height y, NaN where nobody can stand.
  function stand(x, z, y) {
    const g = floor.ground(x, z, y + STEP, y - 3);
    if (g.y < y - DROP || g.kind === WATER) return NaN;
    const h = g.y;
    return floor.overhead(x, z, h + STEP + 0.05) < h + TALL ? NaN : h;
  }
  // No cliff in that direction.
  function gentle(x, z, y, dx, dz) {
    const g = floor.ground(x + dx * AHEAD, z + dz * AHEAD, y + 1.4, y - 9);
    return g.y > y - CLIMB - 0.12 && g.y < y + CLIMB && g.kind !== WATER;
  }
  function blocked(x, z, y, r = RADIUS) {
    let hit = solid(x, z, r, y + KNEE);
    for (const h of HEIGHTS) {
      const w = floor.wall(x, z, r, y + h);
      if (w && !(hit?.pen >= w.pen)) hit = w;
    }
    return hit;
  }
  // One small piece of a move. Walls push back along their normal, so a slanted way slides.
  function piece(dx, dz) {
    let x = p.x + dx,
      z = p.z + dz;
    for (let pass = 0; pass < 4; pass++) {
      const hit = blocked(x, z, p.y);
      if (!hit) break;
      x += hit.nx * (hit.pen + 0.001);
      z += hit.nz * (hit.pen + 0.001);
      if (pass === 3) return false;
    }
    const y = stand(x, z, p.y);
    if (!(y === y)) return false;
    const l = Math.hypot(x - p.x, z - p.z);
    if (l > 1e-4 && Math.abs(y - p.y) < STEP && !gentle(x, z, y, (x - p.x) / l, (z - p.z) / l)) {
      // At the top or the foot of stairs the look ahead may be too strict: a real step is fine.
      if (!(y === stand(x, z, y))) return false;
      const g = floor.ground(x + ((x - p.x) / l) * 0.16, z + ((z - p.z) / l) * 0.16, y + STEP, y - 3);
      if (g.y < y - 0.3 || g.y > y + 0.3 || g.kind === WATER || Math.abs(g.y - y) < 0.02 || !gentle(x, z, y, ((x - p.x) / l) * 1.6, ((z - p.z) / l) * 1.6)) return false;
    }
    p.x = x;
    p.y = y;
    p.z = z;
    return true;
  }
  function move(dx, dz) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-5) return 0;
    const from = { x: p.x, z: p.z },
      n = Math.ceil(l / PACE);
    for (let i = 0; i < n; i++)
      for (const turn of ASIDE) {
        const c = Math.cos(turn),
          s = Math.sin(turn);
        if (piece(((dx * c - dz * s) / n) * c, ((dx * s + dz * c) / n) * c)) break;
      }
    return Math.hypot(p.x - from.x, p.z - from.z);
  }

  let waiting = null; // the place where the player shall stand as soon as its ground is there
  /** Out of whatever stands at a place, in growing circles. False while nothing is drawn there. */
  function settle({ x, y, z }) {
    const taken = () => blocked(p.x, p.z, p.y) || moving(p.x, p.z, RADIUS, p.y) || !(stand(p.x, p.z, p.y) > -1e9) || inHouse(p.x, p.z, p.y + KNEE);
    p.y = y;
    push.x = push.z = stuck = 0;
    for (let ring = 0; ring < 90; ring++) {
      const a = ring * 2.4,
        r = ring && 0.3 + 1.2 * Math.sqrt(ring),
        h = floor.ground(x + Math.cos(a) * r, z + Math.sin(a) * r, y + 1.2, y - 4).y;
      if (h === -Infinity) continue;
      Object.assign(p, { x: x + Math.cos(a) * r, y: h, z: z + Math.sin(a) * r });
      if (taken()) continue;
      Object.assign(good, { x: p.x, y: p.y, z: p.z });
      return true;
    }
    Object.assign(p, { x, y, z });
    return false;
  }

  return {
    /** Put the player down at a place, on the floor at about that height. */
    enter(player, { x, y, z, heading }) {
      p = player;
      Object.assign(p, { mode: 'foot', x, y, z, heading, speed: 0, wish: 0, vx: 0, vz: 0, turn: 0, bumped: 0 });
      Object.assign(good, { x, y, z });
      waiting = settle(p) ? null : { x, y, z };
    },
    /** `input`: x (right) and y (ahead) from -1 to 1 as the camera sees it, run. `yaw`: where the camera looks. */
    update(dt, input, yaw) {
      if (waiting) {
        if (!settle(waiting)) return;
        waiting = null;
      }
      const force = Math.min(1, Math.hypot(input.x, input.y)),
        wanted = force < 0.08 ? 0 : (input.run ? RUN : WALK) * force;
      let speed = p.speed,
        rate = 0;
      if (wanted) {
        const off = signed(yaw + Math.atan2(input.x, input.y) - p.heading),
          quick = speed < 2.4 ? 11 : 6.5;
        rate = Math.max(-quick, Math.min(quick, off * 9));
        p.heading = signed(p.heading + rate * dt);
        // Slow down for a sharp turn instead of running a wide circle.
        speed = approach(speed, wanted * Math.max(0.12, Math.cos(Math.min(1.5, Math.abs(off)))), dt * (wanted > speed ? 7.5 : 12));
      } else speed = approach(speed, 0, dt * (speed > 3 ? 11 : 8));
      p.turn += (rate - p.turn) * Math.min(1, dt * 8);
      p.wish = wanted;

      // A car that touches the player pushes them aside and that is all.
      const hit = moving(p.x, p.z, RADIUS, p.y + 0.4);
      if (hit) {
        const into = (hit.vx || 0) * hit.nx + (hit.vz || 0) * hit.nz;
        if (into > 0.8 && Math.hypot(push.x, push.z) < 1) {
          bumps++;
          p.bumped = 1;
          if (hit.vehicle) hit.vehicle.hold = Math.max(hit.vehicle.hold || 0, 2);
        }
        const out = Math.min(4.5, Math.max(0, into) + 1);
        if (into > 0.8 && Math.hypot(push.x, push.z) < 2.5) {
          // Out of the way of the car and not along in front of it.
          const v = Math.hypot(hit.vx, hit.vz),
            c = hit.vehicle || p,
            side = (p.z - (c.z ?? p.z)) * hit.vx - (p.x - (c.x ?? p.x)) * hit.vz < 0 ? -1 : 1;
          push.x = hit.nx * out * 0.5 - (hit.vz / v) * side * 4.2;
          push.z = hit.nz * out * 0.5 + (hit.vx / v) * side * 4.2;
        }
        move(hit.nx * hit.pen, hit.nz * hit.pen);
      }
      p.bumped = Math.max(0, p.bumped - dt * 1.4);
      const fade = Math.exp(-dt * 3.2);
      push.x *= fade;
      push.z *= fade;
      if (Math.hypot(push.x, push.z) < 0.15) push.x = push.z = 0;

      const vx = Math.cos(p.heading) * speed + push.x,
        vz = Math.sin(p.heading) * speed + push.z,
        x = p.x,
        z = p.z,
        way = move(vx * dt, vz * dt),
        most = Math.hypot(vx, vz) * dt;
      // Against a wall the legs slow down as well.
      if (most > 1e-4 && way < most * 0.7) speed = Math.max(speed * (1 - Math.min(1, dt * 12)), Math.min(speed, way / dt));
      p.speed = speed;
      p.vx = (p.x - x) / dt;
      p.vz = (p.z - z) / dt;

      // Whoever is wedged in gets back to the last free place.
      stuck = wanted && way < 0.004 ? stuck + dt : 0;
      if (!wanted || way > most * 0.9) {
        if (!blocked(p.x, p.z, p.y) && !hit) Object.assign(good, { x: p.x, y: p.y, z: p.z });
      }
      if (stuck > 1.2 && blocked(p.x, p.z, p.y)) {
        Object.assign(p, good);
        stuck = 0;
      }
    },
    shift: move,
    leave: () => ({ x: p.x, y: p.y, z: p.z, heading: p.heading }),
    blocked,
    stand,
    get bumps() {
      return bumps;
    },
  };
}

const EYES = 1.62, // m over the ground
  SEATED = 0.62, // m less in the seat of a car
  LOWEST = 1.25, // rad down and up
  LEVEL = 0.03;
/** The view through the eyes of the player. It turns with the hand only, never by itself. */
export function createEyes() {
  const o = { yaw: 0, pitch: LEVEL, height: null, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 66 };
  return {
    o,
    /** Radians from the finger, the mouse or the keys. */
    look(dx, dy) {
      o.yaw = signed(o.yaw + dx);
      o.pitch = Math.max(-LOWEST, Math.min(LOWEST, o.pitch + dy));
    },
    turn(yaw) {
      o.yaw = signed(yaw);
    },
    snap(heading, up = 0) {
      o.yaw = heading;
      o.pitch = LEVEL - up;
      o.height = null;
    },
    update(p, dt) {
      // Steps are smoothed, a fall or a jump to another place is not.
      if (o.height === null || Math.abs(p.y - o.height) > 1.2) o.height = p.y;
      o.height += (p.y - o.height) * Math.min(1, dt * 11);
      const flat = Math.cos(o.pitch);
      o.x = p.x;
      o.y = o.height + EYES - SEATED * (p.seat || 0);
      o.z = p.z;
      o.tx = o.x + Math.cos(o.yaw) * flat * 2;
      o.ty = o.y - Math.sin(o.pitch) * 2;
      o.tz = o.z + Math.sin(o.yaw) * flat * 2;
      o.fov = 66 + Math.max(0, p.speed - 2);
      return o;
    },
  };
}
