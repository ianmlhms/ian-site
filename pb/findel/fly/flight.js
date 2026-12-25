/* Findel, fly part: the flight model. Pure, no DOM, no three. Everything is scaled to "approach speed with full flaps = 1 g of lift",
 * so a type needs only a handful of numbers. The body state is mutated in place (called up to 150 times a second).
 * Approach frame: s along the runway, y up, c to the right; psi heading (right +), theta nose up +, phi right wing down +. */
import { G, DEG, clamp, seeded } from "./config.js";

const LIFT_SLOPE = 3.7;         // per radian, in units of the lift at vref
const FLAP_LIFT = 0.42;
const CL_KNEE = 1.42, CL_SOFT = 0.27;
const STALL_OVER = 11 * DEG;    // angle above type.alpha where the wing gives up
const SIDE_FORCE = 1.1;

export function createBody(type, { s, y, c, speed, psi = 0 }) {
  return {
    s, y, c, us: speed * Math.cos(psi), uy: -speed * 0.052, uc: speed * Math.sin(psi),
    theta: type.alpha - 3 * DEG, phi: 0, psi, q: 0, p: 0, r: 0,
    thrust: 0.25, flaps: 0.35, gear: 0, spoilers: 0, reverse: 0,
    V: speed, alpha: type.alpha, gamma: -3 * DEG, g: 1, stall: 0, ground: false,
  };
}

/** Lift factor for an angle of attack: linear, then a soft knee, then a gentle loss (no sudden drop). */
export function liftFactor(type, alpha, flaps) {
  const linear = 1 + LIFT_SLOPE * (alpha - type.alpha);
  const kneed = linear < CL_KNEE ? linear : CL_KNEE + CL_SOFT * Math.tanh((linear - CL_KNEE) / CL_SOFT);
  return Math.max(-0.3, kneed) - (1 - flaps) * FLAP_LIFT - 0.9 * Math.max(0, alpha - type.alpha - STALL_OVER);
}

/** Angle of attack that carries the plane at 1 g right now (used by the helper and the bots). */
export function trimAlpha(type, V, flaps, y) {
  const need = (type.vref / Math.max(20, V)) ** 2 / groundLift(type, y) + (1 - flaps) * FLAP_LIFT;
  return type.alpha + (need - 1) / LIFT_SLOPE;
}
const groundSpan = (type) => 0.22 * type.span;
const groundLift = (type, y) => 1 + (0.13 - 0.02 * clamp((type.span - 36) / 32, 0, 1)) * Math.exp(-Math.max(0, y) / groundSpan(type));

/**
 * One step. ctl = { theta, phi (wanted attitude), throttle 0..1, flaps, gear, rudder -1..1, spoilers, reverse, brake 0..1, steer -1..1 }
 * wind = { s, y, c } air movement in m/s, { roll, pitch } push of the gusts in rad/s2.
 */
export function stepBody(b, type, ctl, wind, dt) {
  const toward = (v, target, rate) => v + clamp(target - v, -rate * dt, rate * dt);
  b.flaps = toward(b.flaps, ctl.flaps, 0.18);
  b.gear = toward(b.gear, ctl.gear, 1 / type.gearTime);
  b.spoilers = toward(b.spoilers, ctl.spoilers, 2.2);
  b.reverse = toward(b.reverse, ctl.reverse, 0.9);
  b.thrust += (clamp(ctl.throttle, 0, 1) - b.thrust) * (1 - Math.exp(-dt / type.spool));

  const as = b.us - wind.s, ay = b.uy - wind.y, ac = b.uc - wind.c;
  const flat = Math.hypot(as, ac), V = Math.max(1, Math.hypot(flat, ay));
  const chi = Math.atan2(ac, as), gamma = Math.atan2(ay, flat);
  const alpha = b.theta - gamma, slip = Math.atan2(Math.sin(chi - b.psi), Math.cos(chi - b.psi));
  const k = (V / type.vref) ** 2;
  const cl = liftFactor(type, alpha, b.flaps);
  const nearGround = Math.exp(-Math.max(0, b.y) / groundSpan(type));
  const lift = G * k * cl * groundLift(type, b.y) * (1 - 0.8 * b.spoilers);
  const parasite = 0.42 + 0.16 * b.flaps + 0.14 * b.gear + 0.5 * b.spoilers;
  const drag = G * k * type.drag * (parasite + 0.28 * cl * cl * (1 - 0.45 * nearGround));
  const push = G * (0.012 + type.thrust * b.thrust * (1 - 0.25 * V / type.vref)) * (1 - 1.6 * b.reverse);
  const along = push - drag, side = -SIDE_FORCE * G * k * slip;

  const cg = Math.cos(gamma), sg = Math.sin(gamma), cc = Math.cos(chi), sc = Math.sin(chi);
  const up = lift * Math.cos(b.phi), across = lift * Math.sin(b.phi) + side;
  let dus = along * cg * cc - up * sg * cc - across * sc;
  let duy = along * sg + up * cg - G;
  let duc = along * cg * sc - up * sg * sc + across * cc;

  const bite = clamp(k, 0.25, 1.4);   // slow plane = soft controls
  const stalled = clamp((alpha - type.alpha - STALL_OVER) / (4 * DEG), 0, 1);
  b.stall = stalled;
  if (b.ground) groundForces(b, type, ctl, lift, dt);
  else {
    const wantTheta = ctl.theta - stalled * 6 * DEG;
    b.q += (type.pitchW ** 2 * bite * clamp(wantTheta - b.theta, -0.14, 0.14) - 2 * type.pitchW * b.q + wind.pitch) * dt;
    const pWant = clamp((ctl.phi - b.phi) * 1.9, -type.rollMax, type.rollMax);
    b.p += (pWant - b.p) * Math.min(1, type.rollW * bite * dt) + wind.roll * dt;
    const turn = (G * Math.tan(b.phi)) / Math.max(30, V);
    b.r += (1.5 * bite * slip + ctl.rudder * 0.34 * bite - 2.1 * (b.r - turn)) * dt;
    b.theta += b.q * dt; b.phi += b.p * dt; b.psi += b.r * dt;
    b.us += dus * dt; b.uy += duy * dt; b.uc += duc * dt;
  }
  if (b.ground) { b.us += along * Math.cos(b.psi) * dt; }
  b.s += b.us * dt; b.c += b.uc * dt; b.y = b.ground ? 0 : b.y + b.uy * dt;
  b.V = V; b.alpha = alpha; b.gamma = gamma; b.g = lift / G;
}

function groundForces(b, type, ctl, lift, dt) {
  const load = clamp(1 - lift / G, 0.1, 1);
  const v = Math.max(0, b.us);
  b.us = Math.max(0, b.us - (0.18 + type.brake * ctl.brake * load) * dt);
  // tyres pull the plane along its nose, more grip with more weight on the wheels
  b.uc += (v * Math.sin(b.psi) - b.uc) * Math.min(1, 3.2 * load * dt);
  const steer = clamp(ctl.steer, -1, 1) * 0.1 * clamp(v / 12, 0, 1) * clamp(40 / Math.max(20, v), 0.5, 1);
  b.r += (steer - b.r) * Math.min(1, 3 * dt);
  b.psi += b.r * dt;
  // the nose wheel comes down gently, wings level on the wheels
  b.q = -clamp(b.theta * 0.9, 0.012, 0.045);
  b.theta = Math.max(0, b.theta + b.q * dt);
  b.phi *= Math.exp(-4 * dt); b.p = 0; b.uy = 0;
}

/** Wind with soft gusts: a handful of slow sines with seeded phases, stronger with `gust`, weaker right above the ground. */
export function createWind({ along = 0, cross = 0, gust = 0, seed = 1 } = {}) {
  const a0 = Number.isFinite(along) ? along : 0, c0 = Number.isFinite(cross) ? cross : 0, g0 = Number.isFinite(gust) ? gust : 0;
  const rnd = seeded(seed), waves = [];
  for (let i = 0; i < 9; i++) waves.push({ w: 0.25 + rnd() * 1.5, p: rnd() * 6.283, a: 0.6 + rnd() * 0.6 });
  const mix = (t, from) => { let v = 0; for (let i = from; i < from + 3; i++) v += Math.sin(t * waves[i].w + waves[i].p) * waves[i].a; return v / 1.8; };
  const out = { s: 0, y: 0, c: 0, roll: 0, pitch: 0 };
  return (t, y, response) => {
    const shear = 0.55 + 0.45 * clamp(y / 60, 0, 1), rough = g0 * response;
    out.s = (a0 * shear + mix(t, 0) * 2.4 * rough) || 0;
    out.c = (c0 * shear + mix(t, 3) * 2.8 * rough) || 0;
    out.y = (mix(t, 6) * 1.5 * rough * clamp(y / 45, 0.05, 1)) || 0;
    // what the gusts do to the attitude: a wing lifts, the nose nods
    out.roll = (mix(t * 1.7, 2) * 0.34 * rough) || 0;
    out.pitch = (mix(t * 1.5, 5) * 0.075 * rough) || 0;
    return out;
  };
}
