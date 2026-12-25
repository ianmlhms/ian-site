/* Findel, fly part: one landing from the start of the approach to the stop. Pure: runs in the browser and in node (harness-fly.mjs).
 * step(dt, input) moves it, drain() gives what happened (callouts, touchdown, gear ...), result() the card. */
import { APPROACH, DEG, FT, G, SCORE, clamp, flyType, pathY, seeded, smooth } from "./config.js";
import { createBody, createWind, stepBody } from "./flight.js";
import { createHelper, helpEasy, helpReal, thetaFor, throttleFor } from "./helper.js";
import { score } from "./scoring.js";

const CALLS = [500, 100, 50, 30, 20, 10];
const INNER = 1 / 100;
const SPEED_UP = 1.25;        // far out the world runs faster (up to 1 + this), real time returns below 200 m
export const GATE_STEP = 420;
/* seconds of flight from the start to the runway: short, because the last part is the fun; real mode needs time for wheels and flaps, the glide challenge for its height */
export const LEAD = { easy: 38, real: 68, idle: 82 };

export const neutralInput = () => ({ x: 0, y: 0, brake: 0, throttle: 0.45, flaps: 1, gear: false, trim: 2 * DEG, rudder: 0, goAround: false });

/** wind: { along (m/s, minus = from ahead), cross (m/s, plus = pushes right), gust 0..1 } */
export function createSession({ type: typeId, wind = {}, difficulty = "easy", seed = 1, ground = null, offset = null, idle = false, zone = null, lead: leadS = null, stopAt = 1.2, job = false }) {
  const type = flyType(typeId), easy = difficulty !== "real", rnd = seeded(seed * 7 + 3), w0 = wind || {};
  const cap = easy ? 7 : 13;
  const along = Number.isFinite(w0.along) ? w0.along : 0, cross = Number.isFinite(w0.cross) ? w0.cross : 0, gust = Number.isFinite(w0.gust) ? w0.gust : 0;
  const windAt = createWind({ along: clamp(along, -14, 5), cross: clamp(cross, -cap, cap), gust: clamp(gust, 0, 1) * (easy ? 0.75 : 1), seed });
  const lead = leadS ?? (idle ? LEAD.idle : easy ? LEAD.easy : LEAD.real), s0 = APPROACH.aim - type.vref * lead;
  const near = lead / LEAD.idle, side = offset ? offset.c : (rnd() < 0.5 ? -1 : 1) * (90 + rnd() * 70) * near;      // closer in = less to correct
  const high = offset ? offset.y : (rnd() - 0.5) * 50 * near;
  const fast = idle ? 1.12 : 1.08;
  const b = createBody(type, { s: s0, y: pathY(s0) + high, c: side, speed: type.vref * fast + Math.max(0, -along), psi: 0 });
  b.flaps = idle ? 0 : 0.35;
  if (idle) b.thrust = 0;
  if (leadS !== null && leadS < LEAD.easy) b.gear = 1;      // joined late: the wheels are down already
  const h = createHelper(), events = [];
  h.job = job;
  const ss = { body: b, type, easy, idle: Boolean(idle), zone: zone || APPROACH.zone, phase: "fly", t: 0, time: 0, input: neutralInput(), hint: "", touch: null, bounces: 0, warp: 1, wantSpeed: type.vref * fast,
    gates: job ? jobGates(type, s0) : gatesFor(type, s0), job, touched: false, pulled: false, gatesHit: 0, autoGear: leadS !== null && leadS < LEAD.easy, reason: null, ctl: h.ctl };
  let nextCall = 0, slow = 0, goT = 0, stopped = 0, hintHold = 0, rebound = false;

  const emit = (name, data) => events.push(Object.assign({ type: name }, data));
  const heightAt = () => { const g = ground ? ground(b.s, b.c) : 0; return Number.isFinite(g) && g > 0 ? g : 0; };

  function startGoAround(reason) {
    if (ss.phase !== "fly" && ss.phase !== "ground") return;
    ss.phase = "around"; ss.reason = reason; goT = 0; b.ground = false; ss.hint = "";
    if (b.y < 0.1) b.uy = Math.max(b.uy, 0.5);
    emit("goAround", { reason });
  }

  function watchHopeless(dt) {
    // inside a day: the player has to fly it, and clearly beside the runway is another round
    if (job && !ss.touched && b.y < type.flareH * 2.5) return startGoAround("hands");
    const landingSoon = b.y < 14 && b.uy < 0;
    const atTouch = b.c + b.uc * clamp(b.y / Math.max(1, -b.uy), 0, 4);
    if (landingSoon && Math.abs(atTouch) > (job ? JOB_WIDE : APPROACH.halfWidth - 4)) return startGoAround("side");
    if (b.s < -40 && b.y < 7) return startGoAround("low");
    if (b.s < -300 && b.y - heightAt() < 14) return startGoAround("low");
    if (b.s > 1700) return startGoAround("long");
    if (Math.abs(b.c) > 700 || b.y - pathY(b.s) > (idle ? 320 : 220)) return startGoAround("away");
    if (b.y < 45 && b.gear < 0.95) return startGoAround("gear");
    slow = b.stall > 0.35 || b.V < type.vref * 0.8 ? slow + dt : 0;
    if (slow > 1.4 && b.y > 4) startGoAround("slow");
  }

  function touchdown() {
    const vs = -b.uy;
    b.y = 0;
    if (!ss.touch) ss.touch = { vs, offset: b.c, dist: b.s, speed: b.us, pitch: b.theta, t: ss.t };
    else ss.touch.vs = Math.max(ss.touch.vs, vs);
    emit(rebound ? "retouch" : "touch", { vs });
    if (vs > 2.7 && ss.bounces < 2) { ss.bounces++; rebound = true; b.uy = Math.min(1.7, vs * 0.32); b.y = 0.02; emit("bounce", { vs }); return; }
    b.ground = true; b.uy = 0; ss.phase = "ground";
    emit("spoilers", {});
  }

  function inner(dt) {
    ss.t += dt;
    const input = ss.input, w = windAt(ss.t, b.y, type.gust);
    if (job) {
      if (Math.abs(input.x) > 0.2 || Math.abs(input.y) > 0.2) ss.touched = true;
      if (input.y > 0.12 && b.y < type.flareH * 3.5) ss.pulled = h.pulled = true;   // pulled once near the ground: the flare is on
    }
    let ctl;
    if (ss.phase === "around") {
      goT += dt; ctl = h.ctl;
      ctl.theta = clamp(thetaFor(b, type, clamp(goT * 3, 0, 8)), 0, 12 * DEG); ctl.phi = clamp(-b.uc * 0.02, -0.12, 0.12);
      ctl.throttle = 1; ctl.flaps = 0.7; ctl.gear = goT > 2.5 ? 0 : b.gear; ctl.spoilers = 0; ctl.reverse = 0; ctl.brake = 0; ctl.rudder = 0;
    } else {
      if (easy) autoSetup(dt);
      ctl = easy ? helpEasy(h, b, type, input, dt, ss.wantSpeed) : helpReal(h, b, type, input);
      if (easy) { ctl.gear = ss.autoGear ? 1 : 0; ctl.flaps = b.s > s0 * 0.62 ? 1 : 0.6; }
      const rolling = ss.phase === "ground";
      ctl.spoilers = rolling ? 1 : 0;
      ctl.reverse = rolling && input.brake > 0.1 && b.us > 18 ? 1 : 0;
      ctl.brake = rolling ? Math.max(easy ? 0.45 : 0.12, input.brake) : 0;
      if (rolling) ctl.throttle = ctl.reverse;
      if (idle) { ctl.throttle = 0; ctl.reverse = 0; }
    }
    stepBody(b, type, ctl, w, dt);
    if (ss.phase === "fly") {
      if (b.y <= 0 && b.uy < 0) touchdown(); else watchHopeless(dt);
    } else if (ss.phase === "ground") {
      if (Math.abs(b.c) > APPROACH.halfWidth - 5) { b.c = Math.sign(b.c) * (APPROACH.halfWidth - 5); b.uc = 0; b.psi *= 0.9; }
      if (b.s > APPROACH.length - 250) b.us = Math.max(0, b.us - 5 * dt);
      if (b.us < stopAt) { b.us = 0; stopped += dt; if (stopped > 0.5) { ss.phase = "stopped"; emit("stopped", {}); } }
    } else if (b.y < 0) { b.y = 0; b.uy = Math.max(0, b.uy); }
    if (ss.phase === "around" && goT > 6.5) { ss.phase = "gone"; emit("gone", {}); }
  }

  /* Easy: speed target, gear and flaps come by themselves, early enough to be seen and heard. */
  function autoSetup() {
    ss.wantSpeed = type.vref * (b.s < s0 * 0.7 ? fast : 1.03);
    if (!ss.autoGear && b.s > s0 * 0.86) { ss.autoGear = true; emit("gear", { down: true }); }
  }

  function afterStep(dt) {
    if (ss.phase === "fly") {
      while (nextCall < CALLS.length && b.y / FT <= CALLS[nextCall]) { emit("call", { n: CALLS[nextCall] }); nextCall++; }
      for (const g of ss.gates) {
        if (g.state !== 0 || b.s < g.s) continue;
        g.state = Math.abs(b.c) < g.size / 2 && Math.abs(b.y - g.y) < g.size / 2 ? 1 : 2;
        if (g.state === 1) ss.gatesHit++;
        emit("gate", { hit: g.state === 1, index: g.index });
      }
    }
    hintHold -= dt;
    const next = pickHint(ss, b);
    if (next !== ss.hint && (hintHold <= 0 || (job && !next) || next === "flare" || next === "brake" || ss.phase === "around")) {
      if (next === "flare") emit("flare", {});
      ss.hint = next; hintHold = 1.6;
    }
  }

  function step(dt, input) {
    if (ss.phase === "stopped" || ss.phase === "gone") return;
    if (input) ss.input = input;
    if (ss.input.goAround) startGoAround("player");
    if (!Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    ss.time += stepDt;
    ss.warp = ss.phase === "fly" ? 1 + SPEED_UP * smooth(55, 200, b.y) : 1;
    const span = stepDt * ss.warp, n = Math.max(1, Math.ceil(span / INNER - 1e-6));
    for (let i = 0; i < n && ss.phase !== "stopped" && ss.phase !== "gone"; i++) inner(span / n);
    afterStep(stepDt);
  }

  return Object.assign(ss, { step, drain: () => events.splice(0), result: () => score(ss), goAround: startGoAround });
}

const JOB_WIDE = 19;          // metres beside the centre line that still count as "on the runway" inside a day
/** Four frames on the short approach of a job, all in sight from the first second. */
function jobGates(type, s0) {
  const span = APPROACH.aim - 100 - s0, size = type.span + 8;
  return [0.3, 0.5, 0.7, 0.9].map((k, index) => { const s = s0 + span * k; return { s, y: Math.max(pathY(s), size * 0.45), size, state: 0, index, bright: true }; });
}

function gatesFor(type, s0) {
  const list = [];
  for (let s = APPROACH.aim - 900, i = 0; s > s0 + 500; s -= GATE_STEP, i++) {
    list.unshift({ s, y: pathY(s), size: Math.max(type.span + 22, 46 + i * 5), state: 0, index: 0 });
  }
  list.forEach((g, i) => { g.index = i; });
  return list;
}

/** At most one short hint: the most useful thing right now, or nothing. */
function pickHint(ss, b) {
  const { type, easy, input } = ss;
  if (ss.phase === "ground") return b.us > 14 && input.brake < 0.1 ? "brake" : "";
  if (ss.phase !== "fly" || ss.bounces) return "";
  const err = b.y - pathY(b.s);
  if (b.y < type.flareH * (ss.job ? 2.2 : 1.05)) return "flare";
  if (!easy) {
    if (b.s > (ss.idle ? -1900 : -3600) && !input.gear) return "gear";
    if (b.s > (ss.idle ? -1500 : -2700) && input.flaps < 3) return "flaps";
    if (!ss.idle && b.V < type.vref * 0.93) return "slow";
    if (!ss.idle && b.s > -2200 && b.V > type.vref * 1.14) return "fast";
  }
  const far = clamp(-b.s / 3000, 0, 1), drift = b.c + b.uc * 3;
  if (Math.abs(drift) > (ss.job ? SCORE.centre : 9 + far * 32)) return drift > 0 ? "left" : "right";
  if (b.y > 25 && Math.abs(err) > 7 + far * 24) return err > 0 ? "down" : "up";
  return "";
}

/** Load factor and shaking for the camera, 0..1 (gusts, near-stall, rolling). */
export const roughness = (ss) => clamp(Math.abs(ss.body.g - 1) * 1.6 + ss.body.stall * 0.8, 0, 1);
export { G };
