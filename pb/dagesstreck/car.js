/* The car: a rigid body on four springs with arcade tyres, 120 fixed steps a second. Core: the same bits in every browser.
 * Body frame: +x forward, +y up, +z right. Masses are 1, so every force is an acceleration in m/s2. */
import { clamp, datan2, dcos, dsin, len, lerp } from './dmath.js';
import { GROUND, MAT } from './worlds.js';

export const HZ = 120;
const DT = 1 / HZ;
export const CAR = Object.freeze({
  gravity: 17, power: 270, launch: 12.5, top: 55, brake: 21, reverse: 8, roll: 0.35,
  wheelX: 1.34, wheelZ: 0.8, hang: 0.16, rest: 0.66, spring: 44, damp: 3.5, stop: 420,       // hang: how far over the middle the springs start; rest: their length with the wheel
  hold: 21, tight: 5.6, turn: 8.5, steerIn: 6.5, steerOut: 10,                             // hold: m/s2 the steering expects of the tyres; tight: m, the smallest radius
  slideGrip: 1.3, slideTurn: 1.75, slideDrag: 4, slideSoft: 3, slideFrom: 11,
  hop: 4.3, airTurn: 1.5, airShift: 4.5, airPitch: 1.6,
  hit: 0.18, scrape: 0.55, circle: 0.98, circleX: 1.18,
});
const START_LIFT = 0.48;               // m from the ground to the middle of the car when it stands

export function createCar(track) {
  const c = {
    track, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
    steer: 0, hopHeld: false, hopReady: 0, slide: 0, wheels: 4, mat: 0, air: 0, flat: 0, slip: 0, forward: 0,
    hits: 0, hitSpeed: 0, landed: 0, hopped: 0, press: new Float64Array(4),
    fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, rx: 0, ry: 0, rz: 1,
  };
  return c;
}

function axes(c) {
  const { qx: x, qy: y, qz: z, qw: w } = c;
  c.fx = 1 - 2 * (y * y + z * z); c.fy = 2 * (x * y + w * z); c.fz = 2 * (x * z - w * y);
  c.ux = 2 * (x * y - w * z); c.uy = 1 - 2 * (x * x + z * z); c.uz = 2 * (y * z + w * x);
  c.rx = 2 * (x * z + w * y); c.ry = 2 * (y * z - w * x); c.rz = 1 - 2 * (x * x + y * y);
}

/** Puts the car on the road at a sample of the main ribbon, rolling at `speed`. */
export function place(c, i, speed) {
  const r = c.track.main, yaw = datan2(r.tz[i], r.tx[i]), next = Math.min(r.n - 1, i + 1), slope = (r.y[next] - r.y[i]) / 2;
  const half = -yaw / 2;                                     // three's yaw turns the other way round
  c.x = r.x[i]; c.z = r.z[i]; c.y = r.y[i] + START_LIFT;
  c.qx = 0; c.qy = dsin(half); c.qz = 0; c.qw = dcos(half);
  c.vx = r.tx[i] * speed; c.vz = r.tz[i] * speed; c.vy = slope * speed;
  c.wx = c.wy = c.wz = 0; c.steer = 0; c.hopHeld = true; c.hopReady = 0; c.slide = 0; c.air = 0; c.flat = 0; c.wheels = 4; c.slip = 0; c.forward = speed; c.press.fill(0.1);
  axes(c);
}

/** One step. input = { steer: -16..16 (right is +), gas, brake, hop: true / false }. */
export function step(c, input) {
  const S = c.track.surface, C = CAR;
  const want = input.steer / 16, rate = (want === 0 || want * c.steer < 0 ? C.steerOut : C.steerIn) * DT;
  c.steer = c.steer < want ? Math.min(want, c.steer + rate) : Math.max(want, c.steer - rate);
  let ax = 0, ay = -C.gravity, az = 0, tx = 0, ty = 0, tz = 0;           // acceleration, and torque in the world
  let wheels = 0, nx = 0, ny = 0, nz = 0, load = 0, grip = 0, drag = 0, mat = 0;

  // ---- the four springs
  for (let k = 0; k < 4; k++) {
    const lx = k < 2 ? C.wheelX : -C.wheelX, lz = k % 2 ? C.wheelZ : -C.wheelZ;
    const px = c.fx * lx + c.ux * C.hang + c.rx * lz, py = c.fy * lx + c.uy * C.hang + c.ry * lz, pz = c.fz * lx + c.uz * C.hang + c.rz * lz;
    const wx = c.x + px, wy = c.y + py, wz = c.z + pz;
    S.query(wx, wz, wy + 0.5);
    const g = GROUND[S.mat], facing = c.ux * S.nx + c.uy * S.ny + c.uz * S.nz;
    let rough = 0;
    if (g.rough) rough = g.rough * (dsin(wx * 2.1 + wz * 0.7) + dsin(wz * 2.7 - wx * 0.9));
    const gone = facing > 0.25 ? ((wy - S.h - rough) * S.ny) / facing : 9, squeeze = C.rest - gone;
    if (squeeze <= 0) { c.press[k] = Math.max(0, c.press[k] - 2.4 * DT); continue; }
    // the speed of this corner into the ground
    const vx = c.vx + c.wy * pz - c.wz * py, vy = c.vy + c.wz * px - c.wx * pz, vz = c.vz + c.wx * py - c.wy * px;
    const into = -(vx * S.nx + vy * S.ny + vz * S.nz);
    let f = C.spring * squeeze + C.damp * into;
    if (squeeze > 0.3) f += C.stop * (squeeze - 0.3) + 5 * Math.max(0, into);
    if (f < 0) f = 0;
    c.press[k] = Math.min(0.42, squeeze);
    const fx = S.nx * f, fy = S.ny * f, fz = S.nz * f;
    ax += fx; ay += fy; az += fz;
    tx += py * fz - pz * fy; ty += pz * fx - px * fz; tz += px * fy - py * fx;
    nx += S.nx; ny += S.ny; nz += S.nz; load += f; grip += g.grip; drag += g.drag; mat = Math.max(mat, S.mat); wheels++;
  }

  const gas = input.gas ? 1 : 0, brake = input.brake ? 1 : 0;
  let turnRate = 0, turnHold = 0;
  c.slip = 0;
  if (wheels > 1) {
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= l; ny /= l; nz /= l; grip /= wheels; drag /= wheels;
    // forward and right along the ground
    let fn = c.fx * nx + c.fy * ny + c.fz * nz, gx = c.fx - nx * fn, gy = c.fy - ny * fn, gz = c.fz - nz * fn;
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    const sx = gy * nz - gz * ny, sy = gz * nx - gx * nz, sz = gx * ny - gy * nx;
    const vf = c.vx * gx + c.vy * gy + c.vz * gz, vs = c.vx * sx + c.vy * sy + c.vz * sz, speed = Math.sqrt(vf * vf + vs * vs);
    const hold = grip * Math.min(load, C.gravity * 2.2) * (wheels / 4);                  // what the tyres can give now
    c.forward = vf; c.slip = Math.abs(vs);
    // gas, brake, rolling
    let push = 0;
    if (gas) push = vf < 0 ? C.brake : Math.min(C.launch, C.power / Math.max(vf, 1)) - (C.power / (C.top * C.top * C.top)) * vf * vf;
    if (brake) push = vf > 0.5 ? -C.brake : gas ? 0 : vf > -C.reverse ? -7 : 0;
    if (!gas && !brake) push = -clamp(vf * 4, -1, 1) * C.roll * 4 - vf * 0.03;
    push = clamp(push, -hold, hold) - drag * vf;
    // the slide: held with the wheel turned
    const sliding = input.hop && c.air < 0.2 && vf > C.slideFrom && (c.slide !== 0 || Math.abs(c.steer) > 0.3);
    if (sliding) { if (c.slide === 0) c.slide = c.steer > 0 ? 1 : -1; } else c.slide = 0;
    if (sliding) {
      // the nose turns in, the tyres pull at a right angle to the way the car moves: it turns tighter and loses a little speed
      const side = vs * c.slide < 0 ? c.slide : vs * c.slide > 0.2 ? -c.slide : 0, pull = C.slideGrip * hold * side * Math.min(1, Math.abs(vs) / C.slideSoft);
      const mx = (c.vx * sx + c.vy * sy + c.vz * sz) / (speed || 1), mf = vf / (speed || 1);      // direction of travel in (right, forward)
      const ox = mf, of = -mx;                                                                  // and its right hand
      const across = pull * ox, along = pull * of - C.slideDrag * (gas ? 1 : 2.4);
      ax += sx * across + gx * (along + push * 0.55); ay += sy * across + gy * (along + push * 0.55); az += sz * across + gz * (along + push * 0.55);
    } else {
      const need = clamp(-vs * 22, -hold, hold), left = Math.sqrt(Math.max(0, hold * hold - push * push * 0.35));
      const side = clamp(need, -left, left);
      ax += gx * push + sx * side; ay += gy * push + sy * side; az += gz * push + sz * side;
      // the body leans out of the bend and nods under the brake
      const lean = side * -0.35, nod = push * 0.5;
      tx += gx * lean + sx * nod; tz += gz * lean + sz * nod;
    }
    const v = Math.max(Math.abs(vf), 0.1), bend = Math.min(1 / C.tight, C.hold / (v * v)) * (sliding ? C.slideTurn : 1);
    turnRate = -vf * bend * c.steer; turnHold = C.turn;                                          // (a right turn is a negative turn about the up axis)
    if (sliding) {
      const angle = datan2(Math.abs(vs), Math.max(vf, 0.1)), steerIn = c.steer * c.slide;
      turnRate *= clamp(1.25 - angle * 1.5, 0, 1); if (steerIn < 0) turnRate = -vf * bend * c.steer * 0.8;
    }
    // hop
    if (input.hop && !c.hopHeld && c.hopReady <= 0) { c.vx += nx * C.hop; c.vy += ny * C.hop; c.vz += nz * C.hop; c.hopReady = 0.25; c.hopped++; }
    if (c.air > 0.25) c.landed++;
    c.air = 0; c.mat = mat;
    // the wheels keep the body from rolling about
    const spin = c.wx * nx + c.wy * ny + c.wz * nz, d = 5.5;
    tx -= (c.wx - nx * spin) * d; ty -= (c.wy - ny * spin) * d; tz -= (c.wz - nz * spin) * d;
    const k = (turnRate - spin) * turnHold * 1.0;
    c.wx += nx * k * DT; c.wy += ny * k * DT; c.wz += nz * k * DT;
  } else {
    c.air += DT; c.slide = 0;
    c.forward = c.vx * c.fx + c.vy * c.fy + c.vz * c.fz;
    // the wheel turns the car in the air and shifts it a little; gas lifts the nose, the brake drops it
    const v = len(c.vx, c.vz);
    if (v > 4) { const q = (c.steer * C.airShift) / v; ax += -c.vz * q; az += c.vx * q; }
    c.wy += (-C.airTurn * c.steer - c.wy) * 3.5 * DT;
    // it levels out by itself, towards the way it flies
    const dive = clamp(-c.vy / Math.max(v, 8), -0.5, 0.5) * 0.55, hx = c.fx, hz = c.fz, hl = len(hx, hz) || 1;
    const ux = (hx / hl) * dive, uz = (hz / hl) * dive, pitch = (gas ? 0.25 : 0) - (brake ? 0.9 : 0);
    tx += (c.uy * uz - c.uz) * 9 - c.wx * 4.5 + c.rx * pitch * C.airPitch; tz += (c.ux - c.uy * ux) * 9 - c.wz * 4.5 + c.rz * pitch * C.airPitch;
  }
  if (c.hopReady > 0) c.hopReady -= DT;
  c.hopHeld = !!input.hop;

  // ---- move: torque over inertia (roll is light, pitch is heavier; the turn is set directly above)
  const roll = (tx * c.fx + ty * c.fy + tz * c.fz) / 0.75, pitch = (tx * c.rx + ty * c.ry + tz * c.rz) / 1.7;
  c.wx += (c.fx * roll + c.rx * pitch) * DT; c.wy += (c.fy * roll + c.ry * pitch) * DT; c.wz += (c.fz * roll + c.rz * pitch) * DT;
  c.vx += ax * DT; c.vy += ay * DT; c.vz += az * DT;
  c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT;
  const h = DT / 2, { qx, qy, qz, qw, wx, wy, wz } = c;
  c.qx += h * (wx * qw + wy * qz - wz * qy); c.qy += h * (wy * qw + wz * qx - wx * qz); c.qz += h * (wz * qw + wx * qy - wy * qx); c.qw -= h * (wx * qx + wy * qy + wz * qz);
  const q = 1 / Math.sqrt(c.qx * c.qx + c.qy * c.qy + c.qz * c.qz + c.qw * c.qw);
  c.qx *= q; c.qy *= q; c.qz *= q; c.qw *= q;
  c.wheels = wheels;
  axes(c);

  // ---- the belly never goes under the ground
  S.query(c.x, c.z, c.y + 0.9);
  const deep = S.h + 0.16 - c.y;
  if (deep > 0 && deep < 1.2) { c.y += deep; const into = c.vx * S.nx + c.vy * S.ny + c.vz * S.nz; if (into < 0) { c.vx -= S.nx * into; c.vy -= S.ny * into; c.vz -= S.nz * into; } }
  c.flat = c.uy < 0.35 ? c.flat + DT : 0;
  for (let k = -1; k <= 1; k += 2) bump(c, S, k * C.circleX);
}

/** One circle of the car against walls, boxes and trunks. */
function bump(c, S, at) {
  const px = c.x + c.fx * at, pz = c.z + c.fz * at, py = c.y + c.fy * at, list = S.solidsAt(px, pz);
  if (!list) return;
  for (let n = 0; n < list.length; n++) {
    const s = S.solids[list[n]];
    if (py - 0.2 > s.high || py + 0.9 < s.low) continue;
    const qx = c.x + c.fx * at, qz = c.z + c.fz * at;
    let ox, oz, deep;
    if (s.bar) {
      const u = s.l2 ? clamp(((qx - s.ax) * s.dx + (qz - s.az) * s.dz) / s.l2, 0, 1) : 0;
      ox = qx - s.ax - s.dx * u; oz = qz - s.az - s.dz * u;
      const d = len(ox, oz); deep = CAR.circle + s.r - d;
      if (deep <= 0) continue;
      if (d < 1e-6) { ox = 1; oz = 0; } else { ox /= d; oz /= d; }
    } else {
      const dx = qx - s.x, dz = qz - s.z, u = dx * s.c + dz * s.s, v = -dx * s.s + dz * s.c;
      const cu = clamp(u, -s.hl, s.hl), cv = clamp(v, -s.hw, s.hw);
      let ou = u - cu, ov = v - cv, d = len(ou, ov);
      if (d > CAR.circle) continue;
      if (d < 1e-6) {                                          // the middle is inside: out through the nearest side
        const a = s.hl - Math.abs(u), b = s.hw - Math.abs(v);
        if (a < b) { ou = u < 0 ? -1 : 1; ov = 0; deep = a + CAR.circle; } else { ou = 0; ov = v < 0 ? -1 : 1; deep = b + CAR.circle; }
      } else { ou /= d; ov /= d; deep = CAR.circle - d; }
      ox = ou * s.c - ov * s.s; oz = ou * s.s + ov * s.c;
    }
    c.x += ox * deep; c.z += oz * deep;
    const into = c.vx * ox + c.vz * oz;
    if (into >= 0) continue;
    c.vx -= ox * into * (1 + CAR.hit); c.vz -= oz * into * (1 + CAR.hit);
    // it scrapes along, and the blow turns the car towards the way along the wall
    const rub = Math.min(1, CAR.scrape * -into * 0.02 + 0.0015); c.vx -= c.vx * rub; c.vz -= c.vz * rub;
    c.wy += clamp((c.fz * ox - c.fx * oz) * into * 0.11 * at, -1.6, 1.6);
    if (-into > 1.5) { c.hits++; c.hitSpeed = -into; }
  }
}
export const headingOf = (c) => datan2(c.fz, c.fx);
export { DT };
