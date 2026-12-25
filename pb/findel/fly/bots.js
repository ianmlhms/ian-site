/* Findel, fly part: test pilots for harness-fly.mjs. They only see and touch what a player sees and touches (the input object). */
import { APPROACH, DEG, clamp, pathY, seeded } from "./config.js";
import { neutralInput } from "./session.js";
import { thetaFor, bankFor, throttleFor, createHelper } from "./helper.js";

const wanted = (b) => clamp(-b.c * 0.09, -7, 7);

/** Knows what to do and does it without delay. */
export function perfectBot() {
  const input = neutralInput(), h = createHelper();
  return (ss, dt) => {
    const b = ss.body, type = ss.type;
    if (ss.phase === "ground") { input.brake = 1; input.x = clamp(-b.c * 0.05 - b.uc * 0.3, -1, 1); input.y = 0; return input; }
    const phi = bankFor(b, type, wanted(b));
    const sinkWant = -b.us * APPROACH.slope + clamp((pathY(b.s) - b.y) * 0.12, -3, 3);
    if (ss.easy) {
      input.x = clamp(-b.c * 0.05 - b.uc * 0.08, -1, 1);
      input.y = b.y < type.flareH ? (b.y < type.flareH * 0.9 && ss.flareSeen < 0.85 ? 1 : 0) : clamp((pathY(b.s) - b.y) * 0.05, -1, 1);
      ss.flareSeen = b.y < type.flareH ? (ss.flareSeen || 0) + input.y * 1.25 * dt : 0;
      return input;
    }
    if (ss.idle) {
      input.throttle = 0;
      input.gear = b.s > -1800;
      input.flaps = b.s > -1650 ? 3 : b.s > -2600 ? 1 : 0;
      const aimS = Math.max(40, APPROACH.aim - b.s), glide = clamp(-b.us * (b.y / aimS), -5.8, -1.8);
      const fh = type.flareH * 1.8, t = clamp(b.y / fh, 0, 1);
      const climb = b.y < fh ? -(0.65 + (Math.max(1.5, -glide) - 0.65) * t * t) : glide;
      input.y = clamp((thetaFor(b, type, climb) - input.trim) / (9 * DEG), -1, 1);
      input.x = clamp(phi / (30 * DEG), -1, 1);
      return input;
    }
    input.gear = b.s > -4200; input.flaps = b.s > -3200 ? 3 : 2;
    const t = clamp(b.y / type.flareH, 0, 1);
    const climb = b.y < type.flareH ? -(0.8 + (b.us * APPROACH.slope - 0.8) * t) : sinkWant;
    input.y = clamp((thetaFor(b, type, climb) - input.trim) / (9 * DEG), -1, 1);
    input.x = clamp(phi / (30 * DEG), -1, 1);
    input.throttle = b.y < type.flareH * 0.6 ? 0 : throttleFor(h, b, type, type.vref * 1.04, dt);
    return input;
  };
}

/** A clumsy child on the second try: late, all-or-nothing thumbs, sees only big mistakes, now and then pushes the wrong way or
 *  dreams for some seconds, and flares by feel (one in six forgets it).
 *  firstTry = the same child before anybody explained anything: slower and wrong twice as often. */
export function kidBot(seed, firstTry = false) {
  const rnd = seeded(seed * 31 + 11), input = neutralInput();
  const fuzzy = firstTry ? 2 : 1;
  const delay = (0.35 + rnd() * 0.45) * (firstTry ? 1.5 : 1), blind = 14 + rnd() * 22, thumb = 0.6 + rnd() * 0.4;
  const flareAt = 0.35 + rnd() * 1.15, pullFor = rnd() < 0.17 * fuzzy ? 0 : 0.25 + rnd() * 1.1;
  let wait = 0, x = 0, y = 0, pulled = 0, want = null, brakeIn = 0.6 + rnd() * 1.5;
  return (ss, dt) => {
    const b = ss.body, type = ss.type;
    if (ss.phase === "ground") { brakeIn -= dt; input.brake = brakeIn < 0 ? 1 : 0; input.y = 0; input.x = Math.abs(b.c) > 8 ? -Math.sign(b.c) * 0.4 : 0; return input; }
    wait -= dt;
    if (wait <= 0) {
      if (want) { x = want.x; y = want.y; }
      const see = blind * (0.3 + clamp(-b.s / 3500, 0, 1) * 1.6), err = b.y - pathY(b.s);
      const wrong = rnd() < 0.1 * fuzzy ? -1 : 1, dream = rnd() < 0.05 * fuzzy ? 2.5 : 0;
      want = { x: Math.abs(b.c) > see ? -Math.sign(b.c) * thumb * wrong : (rnd() - 0.5) * 0.5, y: Math.abs(err) > see * 0.8 ? -Math.sign(err) * thumb * wrong : (rnd() - 0.5) * 0.4 };
      wait = delay * (0.7 + rnd() * 0.8) + dream;
    }
    input.x = x; input.y = y;
    if (b.y < type.flareH * 1.2) {
      const pulling = b.y < type.flareH * 1.2 * flareAt && pulled < pullFor;
      input.y = pulling ? 1 : 0; if (pulling) pulled += dt;
    }
    return input;
  };
}

/** Steers well, pulls from `at` x flare height and simply holds the stick up until the wheels touch. */
export function holdBot(at) { const pilot = perfectBot(); return (ss, dt) => { const input = pilot(ss, dt); if (ss.phase === "fly" && ss.body.y < ss.type.flareH * at) input.y = 1; else if (ss.body.y < ss.type.flareH * 1.5) input.y = 0; return input; }; }

/** A teenager in Real mode who knows the rules: follows the hints, corrects late and in steps, sets the power in notches. */
export function learnerBot(seed) {
  const rnd = seeded(seed * 17 + 5), input = neutralInput(), delay = 0.25 + rnd() * 0.25, flareAt = 0.7 + rnd() * 0.5;
  let wait = 0, next = null, x = 0, y = 0, hold = 0, gas = 1 + rnd();
  return (ss, dt) => {
    const b = ss.body, type = ss.type;
    if (ss.phase === "ground") { input.brake = 1; input.y = 0; input.x = clamp(-b.c * 0.04, -0.5, 0.5); return input; }
    if (ss.hint === "gear") input.gear = true;
    if (ss.hint === "flaps") input.flaps = 3;
    gas -= dt; if (gas <= 0) { gas = 1.4; const err = type.vref * 1.05 - b.V; if (Math.abs(err) > 1.5) input.throttle = clamp(input.throttle + clamp(err * 0.035, -0.12, 0.12), 0, 1); }
    wait -= dt; if (wait <= 0) {
      if (next) { x = next.x; y = next.y; } wait = delay;
      const flare = b.y < type.flareH * flareAt, steps = (v) => Math.round(clamp(v, -1, 1) * 5) / 5 + (rnd() - 0.5) * 0.12, sink = flare ? -1.3 - b.y * 0.12 : -b.us * APPROACH.slope + clamp((pathY(b.s) - b.y) * 0.1, -2.5, 2.5);
      next = { x: steps(-(b.c * 0.018 + b.uc * 0.12)), y: steps((sink - b.uy) * (flare ? 0.2 : 0.09) + (hold = clamp(hold + (sink - b.uy) * 0.025, -0.7, 0.7))) };
    }
    input.x = x; input.y = y;
    if (b.y < type.flareH * flareAt * 0.7) input.throttle = 0;
    return input;
  };
}

/** Never touches anything: must not be a way to win. */
export function sleepyBot() { const input = neutralInput(); return () => input; }
