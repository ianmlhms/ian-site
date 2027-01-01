/* One run: the clock, the gates, falls, and the log of what was pressed. A log driven again gives the same run to the last bit. Core. */
import { HZ, createCar, place, step } from './car.js';

const LINE_UP = 14;                    // the sample of the start gate; the car stands a little before it
const BACK = Object.freeze({ speed: 15, wait: 42 });                       // m/s after a fall, steps in which it falls before that
export const LONGEST = 300 * HZ;       // steps: a run is given up after 5 minutes
const GATE_REACH = 5, GATE_HIGH = 14;  // m beside the road and above it that still count

export function createRace(track) {
  const car = createCar(track), { main, gates } = track, finish = gates.length - 1;
  const r = {
    track, car, tick: 0, started: false, done: false, lost: false, ms: 0, gate: 0, splits: [], falls: 0, sinking: 0, at: LINE_UP, log: [], back: 0, gateSpeed: 0,
  };
  r.reset = () => {
    place(car, LINE_UP - 3, 0);
    Object.assign(r, { tick: 0, started: false, done: false, lost: false, ms: 0, gate: 0, splits: [], falls: 0, sinking: 0, at: LINE_UP, log: [], back: 0 });
  };
  /** Back to the last gate; the clock runs on. */
  const fallBack = () => { const i = r.gate ? gates[r.gate] : LINE_UP - 3; place(car, i, r.gate ? BACK.speed : 0); r.at = i; r.sinking = 0; r.falls++; r.back++; };

  /** One step. input = { steer, gas, brake, hop, back }; whole numbers, as they are written to the log. */
  r.step = (input) => {
    if (r.done || r.lost) return;
    if (!r.started) { if (!input.gas && !input.back) return; r.started = true; }
    const code = (input.steer + 16) | (input.gas ? 64 : 0) | (input.brake ? 128 : 0) | (input.hop ? 256 : 0) | (input.back ? 512 : 0), log = r.log;
    if (log.length && log[log.length - 2] === code) log[log.length - 1]++; else log.push(code, 1);
    r.tick++;
    if (input.back && !r.sinking) { fallBack(); return; }
    const x = car.x, z = car.z;
    step(car, input);
    follow();
    // the next gate: a line across the road
    const g = gates[r.gate + 1], tx = main.tx[g], tz = main.tz[g];
    const before = (x - main.x[g]) * tx + (z - main.z[g]) * tz, after = (car.x - main.x[g]) * tx + (car.z - main.z[g]) * tz;
    if (before < 0 && after >= 0 && !r.sinking) {
      const side = Math.abs(-(car.x - main.x[g]) * tz + (car.z - main.z[g]) * tx), up = car.y - main.y[g];
      if (side < main.hw[g] + GATE_REACH && up > -4 && up < GATE_HIGH) {
        r.gate++;
        const ms = Math.floor(((r.tick - 1 + before / (before - after)) * 1000) / HZ);
        r.splits.push(ms);
        if (r.gate === finish) { r.done = true; r.ms = ms; return; }
      }
    }
    // in the water, off the map, on the roof
    const S = track.surface;
    if (r.sinking) { if (++r.sinking > BACK.wait) fallBack(); } else if (car.y < S.waterAt(car.x, car.z) + 0.25) r.sinking = 1;
    else if (car.flat > 0.7 || car.x < S.x0 + 6 || car.z < S.z0 + 6 || car.x > S.x0 + (S.cols - 2) * S.cell - 4 || car.z > S.z0 + (S.rows - 2) * S.cell - 4) fallBack();
    if (r.tick > LONGEST) r.lost = true;
  };
  /** Which sample of the road is nearest: looks a little back and forth from the last one. */
  function follow() {
    let best = 1e18, at = r.at;
    for (let i = Math.max(0, r.at - 12); i < Math.min(main.n, r.at + 30); i++) { const dx = main.x[i] - car.x, dz = main.z[i] - car.z, d = dx * dx + dz * dz; if (d < best) { best = d; at = i; } }
    r.at = at;
  }
  r.reset();
  return r;
}

const keys = (code) => ({ steer: (code & 63) - 16, gas: (code & 64) !== 0, brake: (code & 128) !== 0, hop: (code & 256) !== 0, back: (code & 512) !== 0 });

/** Drives a log again. `watch(race)` is called after every step. */
export function replay(track, log, watch) {
  const r = createRace(track);
  for (let i = 0; i + 1 < log.length && !r.done; i += 2) { const input = keys(log[i]); for (let n = log[i + 1]; n > 0 && !r.done; n--) { r.step(input); if (watch) watch(r); } }
  return r;
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** The log as short text: two digits for the keys, then how long (5 bits a digit, the 6th bit says: one more). */
export function packLog(log) {
  let out = '';
  for (let i = 0; i < log.length; i += 2) {
    out += DIGITS[log[i] >> 6] + DIGITS[log[i] & 63];
    let n = log[i + 1];
    while (n > 31) { out += DIGITS[32 | (n & 31)]; n >>= 5; }
    out += DIGITS[n];
  }
  return out;
}
export function unpackLog(text) {
  const log = [];
  for (let i = 0; i < text.length;) {
    const high = DIGITS.indexOf(text[i]), low = DIGITS.indexOf(text[i + 1]);
    i += 2;
    let n = 0, shift = 0, d;
    do { d = DIGITS.indexOf(text[i++] || ''); if (d < 0 || shift > 20) return null; n |= (d & 31) << shift; shift += 5; } while (d & 32);
    if (high < 0 || low < 0 || high > 15 || low > 32 || n < 1) return null;
    log.push(high * 64 + low, n);
  }
  return log.reduce((t, v, i) => t + (i % 2 ? v : 0), 0) > LONGEST + 1 ? null : log;
}

/** Another race that drives a log beside the player's, one step for each of theirs. */
export function createFollower(track, log) {
  const race = createRace(track), next = reader(log);
  return { race, step() { const input = next(); if (input) race.step(input); } };
}
/** The keys of a log, step by step; null at its end. */
export function reader(log) {
  let i = 0, left = log[1] || 0;
  return () => { if (i >= log.length) return null; const input = keys(log[i]); if (--left <= 0) { i += 2; left = log[i + 1] || 0; } return input; };
}
