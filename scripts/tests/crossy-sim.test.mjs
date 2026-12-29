// The rules of "Strooss iwwerquéieren": every level and many endless courses have a way through, and an ordinary player gets somewhere.
import { createRequire } from "node:module"; import assert from "node:assert/strict";
const S = createRequire(import.meta.url)("../../pb/crossy-sim.js"), MOVES = [[1, 0], [0, -1], [0, 1], [-1, 0], null], DT = 1 / 60, TICKS = 9;      // one decision every 0.15 s
const advance = (run, course, t0, creep) => { let r = run; for (let i = 1; i <= TICKS && !r.dead && !r.won; i++) [r] = S.step(r, course, t0 + i * DT, DT, creep); return r; };
/** Beam search: does a perfect player get to `goal`? Returns the seconds it takes. */
export function solve(course, goal, start = 0) {
  let states = [S.newRun()], t = start;
  for (let n = 0; n < 1600 && states.length; n++, t += TICKS * DT) {
    const seen = new Map();
    for (const s of states) for (const m of MOVES) { let r = s; if (m) { const [q, e] = S.hop(s, course, ...m); if (e[0]?.type === "bump") continue; r = q; } r = advance(r, course, t, S.creepFor(s.best)); if (r.dead) continue; if (r.won || r.row >= goal) return (n + 1) * TICKS * DT; seen.set(`${r.row},${Math.round(r.x * 4)}`, r); }
    states = [...seen.values()].sort((a, b) => b.row - a.row).slice(0, 90);
  }
  return null;
}
/** An ordinary player: hops when the next row is free for the next moments, otherwise steps aside; sees `look` seconds ahead and sometimes misjudges it. */
export function play(course, rand, look = 0.9, slip = 0.006) {
  let run = S.newRun(), t = rand() * 20, wait = 0;
  while (!run.dead && !run.won && run.best < 1500) {
    t += DT; [run] = S.step(run, course, t, DT, S.creepFor(run.best)); wait -= DT; if (wait > 0 || run.hop < 1 || run.dead) continue; wait = 0.05 + rand() * 0.12;
    const ok = (dr, dc) => { if (!S.canGo(run, course, dr, dc)) return false; if (rand() < slip) return true; let [q] = S.hop(run, course, dr, dc); for (let k = 1; k <= look * 60; k++) { [q] = S.step(q, course, t + k * DT, DT, 0); if (q.dead) return false; } return true; };
    const danger = !ok(0, 0) && run.row > 0, side = rand() < 0.5 ? 1 : -1;
    if (ok(1, 0)) [run] = S.hop(run, course, 1, 0); else if (danger || rand() < 0.35) { for (const m of [[0, side], [0, -side], [-1, 0]]) if (ok(...m)) { [run] = S.hop(run, course, ...m); break; } }
  }
  return run;
}
const only = process.argv[2];
if (!only || only === "levels") for (let n = 1; n <= S.N_LEVELS; n++) { const c = S.levelCourse(n), secs = [0, 7.3].map((t) => solve(c, c.length, t)); assert(secs.every(Boolean), `level ${n} has no way through (${secs})`); console.log("level", n, c.length, "rows, best time", secs.map((s) => s.toFixed(1)).join(" / "), "s"); }
if (!only || only === "endless") for (let seed = 1; seed <= 25; seed++) assert(solve(S.endlessCourse(seed * 31), 220, seed), `endless ${seed} gets stuck`);
if (!only || only === "bot") { const rand = S.rngFor(5), rows = Array.from({ length: 60 }, (_, i) => play(S.endlessCourse(i + 1), rand).best).sort((a, b) => a - b), why = {}; for (let i = 0; i < 60; i++) { const r = play(S.endlessCourse(i + 100), rand); why[r.dead] = (why[r.dead] || 0) + 1; } console.log("ordinary player, endless: rows", rows[6], rows[30], rows[54], JSON.stringify(why)); assert(rows[30] > 15 && rows[30] < 400); }
console.log("crossy-sim: ok", only || "");
