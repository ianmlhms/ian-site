/* Findel, fly part: turns the stick into wanted attitudes. Pure.
 * Easy: the stick asks for a direction, a hidden helper keeps speed, balance and a gentle pull towards the ideal path; it always gives way to
 * the player's hand. Real: the stick is the attitude, speed, flaps, gear and trim belong to the player. */
import { APPROACH, DEG, FLAP_STEPS, G, clamp, lerp, pathY, smooth } from "./config.js";
import { trimAlpha } from "./flight.js";

const TAN = APPROACH.slope;

export function createHelper() {
  return { flare: 0, thr: 0.4, ctl: { theta: 0, phi: 0, throttle: 0.3, flaps: 0.35, gear: 0, rudder: 0, spoilers: 0, reverse: 0, brake: 0, steer: 0 } };
}

/** Attitude that gives the wanted climb speed (m/s) with the wings as they are. */
export function thetaFor(b, type, climb) {
  const need = trimAlpha(type, b.V, b.flaps, b.y) + (1 / Math.max(0.8, Math.cos(b.phi)) - 1) / 3.7;
  return Math.asin(clamp(climb / Math.max(30, b.V), -0.2, 0.2)) + need + clamp((climb - b.uy) * 0.012, -0.05, 0.05);
}

/** Bank that brings the sideways speed to `want` (m/s). Heavy planes roll slowly, so it reckons with the push still to come from the bank they have. */
export const bankFor = (b, type, want, max = 24 * DEG) => clamp((want - b.uc - G * Math.tan(b.phi) * LEAD / type.rollW) * 0.085, -max, max);
const LEAD = 1.9;

/** Speed keeper used by easy mode, the go-around and the bots. */
export function throttleFor(h, b, type, want, dt) {
  const err = want - b.V;
  h.thr = clamp(h.thr + err * 0.05 * dt, 0.05, 0.9);
  return clamp(h.thr + err * 0.09, 0, 1);
}

export function helpEasy(h, b, type, input, dt, wantSpeed) {
  const x = input.x, yy = input.y, ctl = h.ctl;
  const free = (v) => (1 - Math.min(1, Math.abs(v) * 1.4)) ** 2;
  const low = 1 - smooth(40, 190, b.y);

  // sideways: the stick asks for a sideways speed, letting go stops the drift, with a light pull to the middle that grows near the ground
  const reach = lerp(5, 15, smooth(10, 170, b.y));
  const pull = clamp(-b.c * 0.055, -5, 5) * lerp(0.1, 0.62, low);
  // close to the ground steering that would leave the runway fades out
  const drift = b.c + b.uc * 3, out = !h.job && b.y < 70 && drift * x > 0 ? clamp((Math.abs(drift) - 8) / 14, 0, 1) : 0;
  const hand = x * (1 - out);
  ctl.phi = bankFor(b, type, hand * reach + pull * free(hand), lerp(25, 13, 1 - smooth(5, 60, b.y)) * DEG);

  // height
  const sink = Math.max(2, b.us) * TAN;
  if (b.y > type.flareH) {
    h.flare = Math.max(0, h.flare - dt * 0.5);
    const err = b.y - pathY(b.s);
    const back = clamp(-err * 0.075, -3.2, 3.2) * free(yy) * lerp(0.35, 0.85, low);
    // pulling a bit too early must not balloon the plane away from the runway: low down it only sinks slower
    const most = lerp(-0.5 * sink, 6, smooth(1.4 * type.flareH, 4 * type.flareH, b.y));
    ctl.theta = thetaFor(b, type, Math.min(most, -sink + back + (h.job && b.y < type.flareH * 2.2 ? Math.min(0, yy) : yy) * lerp(3.4, 5.2, smooth(20, 120, b.y))));
  } else {
    // the flare: pulling builds up "flare", letting go keeps it. Without any pull the helper only avoids the worst.
    h.flare = clamp(h.flare + (yy > 0.12 ? yy * 1.25 : yy < -0.2 ? yy * 0.9 : 0) * dt, 0, 1);
    // inside a day the helper does half the flare by itself, one pull does the rest
    if (h.job) h.flare = h.pulled ? Math.min(0.75, h.flare + dt * 1.6) : Math.min(0.36, h.flare + dt);
    const t = clamp(b.y / type.flareH * 1.2 - 0.2, 0, 1);
    const touch = lerp(3.3, 0.7, h.flare);
    ctl.theta = thetaFor(b, type, -lerp(touch, Math.max(touch, sink), t));
  }
  ctl.theta = clamp(ctl.theta, -8 * DEG, b.y < 25 ? type.tailPitch : 14 * DEG);
  ctl.throttle = b.y < type.flareH * 0.7 ? 0 : throttleFor(h, b, type, wantSpeed, dt);
  ctl.rudder = kickStraight(b, 0.9);
  ctl.steer = clamp(x + clamp(-b.c * 0.05 - b.uc * 0.25, -0.5, 0.5) * (1 - Math.abs(x)), -1, 1);
  return ctl;
}

export function helpReal(h, b, type, input) {
  const ctl = h.ctl;
  const heavy = clamp((type.span - 36) / 24, 0, 1), low = 1 - smooth(2, type.flareH * 1.25, b.y);
  // heavy airliners damp vertical-speed swings in the flare so they neither balloon nor dive into the runway
  const flareHelp = low * heavy * clamp((-1.4 - b.uy) * 0.020, -2.8 * DEG, 2.8 * DEG);
  const minPitch = lerp(-10 * DEG, -1.5 * DEG, low * heavy);
  ctl.phi = input.x * 30 * DEG;
  ctl.theta = clamp(input.trim + input.y * 9 * DEG + flareHelp, minPitch, b.y < 20 ? type.tailPitch : 18 * DEG);
  ctl.throttle = input.throttle;
  ctl.flaps = FLAP_STEPS[input.flaps];
  ctl.gear = input.gear ? 1 : 0;
  ctl.rudder = clamp(input.rudder + kickStraight(b, 0.6), -1, 1);
  ctl.steer = clamp(input.x + input.rudder, -1, 1);
  return ctl;
}

/** Turns the nose from the wind to the runway in the last metres, as pilots do. */
const kickStraight = (b, strength) => (b.y < 9 ? clamp((-b.psi * 7 - b.r * 2) * (1 - b.y / 9) * strength, -1, 1) : 0);
