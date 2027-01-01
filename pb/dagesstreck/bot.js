/* The driver of the medals. It proves that a track can be driven and sets bronze, silver and gold. Core. */
import { CAR, HZ } from './car.js';
import { clamp, datan2, len, lerp, wrap } from './dmath.js';
import { createRace } from './race.js';
import { GROUND } from './worlds.js';

/* pace: share of the speed the tyres allow; width: how much of the road it uses; top: m/s it dares; cuts: takes the short cuts. */
export const SKILLS = Object.freeze({
  bronze: { pace: 0.74, width: 0.35, top: 36, cuts: false },
  silver: { pace: 0.86, width: 0.65, top: 44, cuts: false },
  gold: { pace: 0.95, width: 0.9, top: 56, cuts: true },
});
const AHEAD = 0.34, AHEAD_MIN = 5;     // s and m the bot looks ahead along its line

/** The line through a track: points with width, ground and the speed it may have there. `cuts`: which short cuts (true: all). */
export function lineOf(track, skill, cuts) {
  const { main, alts } = track, P = [];
  const take = alts.filter((a, i) => cuts === true || (cuts && cuts[i]));
  const push = (r, i, main_i) => P.push({ x: r.x[i], y: r.y[i], z: r.z[i], tx: r.tx[i], tz: r.tz[i], bank: r.bank[i], hw: r.hw[i], mat: r.mat[i], gap: r.gap[i], i: main_i });
  for (let i = 10; i < main.n; i++) {
    const a = take.find((t) => t.from === i);
    if (a) { for (let k = 0; k < a.ribbon.n; k++) push(a.ribbon, k, Math.round(lerp(a.from, a.to, k / (a.ribbon.n - 1)))); i = a.to; continue; }
    push(main, i, i);
  }
  const n = P.length, off = new Float64Array(n), room = P.map((p) => Math.max(0, (p.hw - 1.5)) * skill.width);
  // no weaving where it flies: the road before a jump and after it is taken in the middle
  for (let i = 0; i < n; i++) if (P[i].gap) for (let k = Math.max(0, i - 22); k < Math.min(n, i + 12); k++) room[k] = Math.min(room[k], 0.25);
  for (let pass = 0; pass < 160; pass++) for (let i = 2; i < n - 2; i++) {
    const a = P[i - 2], b = P[i + 2], p = P[i], oa = off[i - 2], ob = off[i + 2];
    const mx = (a.x - a.tz * oa + b.x - b.tz * ob) / 2 - p.x, mz = (a.z + a.tx * oa + b.z + b.tx * ob) / 2 - p.z;
    off[i] = clamp(-mx * p.tz + mz * p.tx, -room[i], room[i]);
  }
  for (let i = 0; i < n; i++) { P[i].x -= P[i].tz * off[i]; P[i].z += P[i].tx * off[i]; }
  // how fast: the bend and the ground set a limit, braking carries it back
  const v = new Float64Array(n).fill(skill.top);
  for (let i = 3; i < n - 3; i++) {
    const a = P[i - 3], p = P[i], b = P[i + 3], h1 = datan2(p.z - a.z, p.x - a.x), h2 = datan2(b.z - p.z, b.x - p.x);
    const k = Math.abs(wrap(h2 - h1)) / (len(b.x - a.x, b.z - a.z) / 2 || 1), hold = GROUND[p.mat].grip * CAR.gravity * (1 + Math.abs(p.bank) * 0.8);
    v[i] = Math.min(skill.top, skill.pace * Math.sqrt(hold / Math.max(k, 1e-4)));
  }
  for (let i = n - 2; i >= 0; i--) { const slow = CAR.brake * 0.8 * Math.min(1, GROUND[P[i].mat].grip) * skill.pace, d = len(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); v[i] = P[i].gap ? v[i] : Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * slow * d)); }
  P.forEach((p, i) => { p.v = v[i]; });
  return P;
}

/** Drives one whole run. Returns { ms, splits, log, falls } (ms = 0: it did not get there). `limit`: seconds after which it gives up. */
export function drive(track, skill, { cuts = skill.cuts, limit = 100, falls = 0, watch = null } = {}) {
  const line = lineOf(track, skill, cuts), race = createRace(track), car = race.car;
  let at = 0, back = race.back, stuck = 0;
  const input = { steer: 0, gas: true, brake: false, hop: false, back: false };
  while (!race.done && race.tick < limit * HZ && race.falls <= falls) {
    if (race.back !== back) { back = race.back; at = Math.max(0, line.findIndex((p) => p.i >= race.at)); }
    let best = 1e18;
    for (let i = at; i < Math.min(line.length, at + 16); i++) { const dx = line[i].x - car.x, dz = line[i].z - car.z, d = dx * dx + dz * dz; if (d < best) { best = d; at = i; } }
    const v = Math.max(0, car.forward), reach = AHEAD_MIN + v * AHEAD;
    let k = at, way = 0;
    while (k < line.length - 1 && way < reach) { way += len(line[k + 1].x - line[k].x, line[k + 1].z - line[k].z); k++; }
    const p = line[k], dx = p.x - car.x, dz = p.z - car.z, d = len(dx, dz) || 1, hl = len(car.fx, car.fz) || 1;
    const side = (-dx * car.fz + dz * car.fx) / (hl * d), bend = (2 * side) / d, full = Math.min(1 / CAR.tight, CAR.hold / Math.max(v * v, 1));
    input.steer = car.air > 0 ? 0 : Math.round(clamp(bend / full, -1, 1) * 16);
    const want = line[Math.min(line.length - 1, at + 2)].v;
    input.brake = v > want + 1.2 && car.air === 0; input.gas = v < want;
    race.step(input);
    if (watch) watch(race);
    stuck = v < 1 ? stuck + 1 : 0;
    if (stuck > 3 * HZ) break;
  }
  return { ms: race.done ? race.ms : 0, splits: race.splits, log: race.log, falls: race.falls, at: race.at, speed: car.forward };
}
