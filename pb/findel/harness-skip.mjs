// node pb/findel/harness-skip.mjs : the look-ahead must say exactly when the running day will next want the player
import assert from 'node:assert/strict';
import { createSim } from './sim/index.js';
import * as careers from './sim/career.js';
import { lookAhead, somethingToDo } from './skip.js';

let checked = 0, seed = 7, worst = 0;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const day of [1, 2, 3, 4, 5]) {
  const c = { ...careers.newCareer(), day }, make = () => createSim({ save: c, weather: 'sun', specials: day > 1 });
  const sim = make(), log = [], command = sim.command;
  sim.command = (cmd) => { log.push([sim.inner.step, cmd]); return command(cmd); };
  let told = null;
  for (let i = 0; i < 40000 && !sim.state.over; i++) {
    sim.step(rnd() * 0.1); sim.events();
    if (somethingToDo(sim.state)) {
      if (told) { assert.ok(sim.inner.step - told.step >= 0 && sim.inner.step - told.step <= 4, `day ${day}: said step ${told.step}, came at ${sim.inner.step}`); told = null; checked++; }
      if (rnd() < 0.05) for (const p of [...sim.state.planes]) {
        if (p.want) sim.command({ type: 'want', plane: p.id });
        else if (p.hand === 'fly') { sim.command({ type: 'flyStart', plane: p.id }); sim.command({ type: 'flyEnd', plane: p.id, result: { landed: true, stars: 2, dist: 400 } }); }
        else if (p.hand) { sim.command({ type: 'handStart', plane: p.id, job: p.hand }); sim.command({ type: 'handEnd', plane: p.id, job: p.hand, result: { stars: 2, done: true } }); }
      }
    } else if (!told) {
      const t0 = performance.now(), it = lookAhead(make, log, sim.inner.step); let r; while (!(r = it.next()).done);
      worst = Math.max(worst, performance.now() - t0); if (r.value.found) told = r.value;
    }
  }
}
assert.ok(checked > 10, `checked ${checked}`);
console.log(`skip harness ok: ${checked} forecasts right, slowest look-ahead ${Math.round(worst)} ms in all`);
