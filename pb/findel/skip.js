// Nothing to do: how far ahead is the next thing for the player? A second copy of the day gets the same commands at the same steps and runs ahead.
const DT = 1 / 30, CHUNK = 150, LOOK_S = 120;

/** something on the screen waits for the player */
export const somethingToDo = (state) => Boolean(state.lesson) || state.events.some((e) => !e.solving) || state.planes.some((p) => p.want || p.hand);

/**
 * make() builds the day again exactly as it was started; log is [[step, command]] of the running one; from = its step now.
 * A generator, so a frame only pays for CHUNK steps. Returns { step, found } of the first moment with something to do.
 */
export function* lookAhead(make, log, from) {
  const sim = make(), end = from + LOOK_S / DT;
  let i = 0, n = 0;
  const run = () => { while (i < log.length && log[i][0] <= sim.inner.step) sim.command(log[i++][1]); sim.step(DT); sim.events(); };
  while (sim.inner.step < from && !sim.state.over) { run(); if (++n % CHUNK === 0) yield; }
  while (i < log.length) sim.command(log[i++][1]);
  if (!sim.state.over) do { run(); if (++n % CHUNK === 0) yield; }      // a step first: the picture still shows what was just answered
  while (!somethingToDo(sim.state) && !sim.state.over && sim.inner.step < end);
  return { step: sim.inner.step, found: somethingToDo(sim.state) || sim.state.over };
}
