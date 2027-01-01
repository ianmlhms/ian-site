// The tram line under the rules of the tram simulator, and the tram the player takes over: node scripts/stad/tram.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
globalThis.window = { THREE: {} };
globalThis.fetch = async (url) => new Response(readFileSync(new URL(String(url).split('?')[0])));
const root = new URL('../../pb/', import.meta.url),
  text = (path) => readFileSync(new URL(path, root), 'utf8');
const { TRAM } = await import(new URL('lux-roam/config.js', root)),
  { createTramNetwork } = await import(new URL('lux-roam/tram-network.js', root)),
  { createTramSim } = await import(new URL('lux-drive/tram-sim.js', root)),
  { limitsOf, lineFor, signalsOf } = await import(new URL('stad/tram-line.js', root));
const world = await (await import(new URL('lux-roam/world.js', root))).load(),
  [tracks, stops] = world.transit,
  network = createTramNetwork(
    tracks.filter(([f]) => f & 1).map(([, p]) => ({ kind: 2, pts: Float32Array.from(p, (v) => v / 10) })),
    stops.filter(([k]) => k === 'tram_stop').map(([, name, x, z]) => ({ kind: 0, name, x, z })),
    TRAM,
    { north: 'Findel - Luxembourg Airport' },
  ),
  sim = createTramSim(network, TRAM, { vehicles: 5 }),
  survey = JSON.parse(text('train-sim/data/luxtram-track.json'));
const page = vm.createContext({ console });
vm.runInContext('var window = globalThis', page);
for (const file of ['config', 'sim']) vm.runInContext(text(`train-sim/${file}.js`), page);
const { TS } = page,
  train = TS.config.trains.find((v) => v.id === 'tram');

for (const [k, track] of network.tracks.entries()) {
  track.level ??= () => 300;
  const list = network.stops[k];
  assert.equal(list.length, survey.stops.length, 'the same stops as the surveyed line');
  const limits = limitsOf(track.length, list.map((v) => v.s), survey, k === 1, (s) => sim.limitAt(k, s));
  assert(limits.every((v, i) => v.kmh >= 15 && v.kmh <= 70 && (!i || v.s > limits[i - 1].s)), 'limits in order');
  assert(limits.length > 15 && limits.length < 110, `${limits.length} limits`);
  const signals = signalsOf(track, list.map((v) => v.s), (x, z) => {
    const q = world.near(x, z);
    return q && !q.e.bridge && !q.e.tube && Math.abs(q.h - world.elevation(x, z)) < 2 ? { h: q.e.h, w: q.e.w, dist: q.dist } : null;
  }, TRAM.platform.length / 2);
  assert(signals.length > 8 && signals.length < 90, `${signals.length} signals`);
  const line = lineFor({ track, stops: list, first: 0, marks: list.map((_, i) => sim.frontMark(k, i)), limits, signals, half: TRAM.platform.length / 2 });
  // A driver who does what the braking guide says gets along the whole line, stops well and is on time.
  const run = TS.sim.create({ train, track: line, options: { seed: 5, clockStart: 36000 } });
  let input = { doorPress: true },
    state,
    lever = 0,
    worst = 0;
  for (let n = 0; n < 60 * 60 * 30; n++) {
    state = run.step(1 / 30, input);
    if (state.finished) break;
    input = {};
    const go = state.distanceToHeading,
      limit = Math.min(state.limitKmh, state.nextLimit && state.v ** 2 - (state.nextLimit.kmh / 3.6) ** 2 > 2 * 0.6 * (state.nextLimit.distance - 8) ? state.nextLimit.kmh : 99) / 3.6;
    const red = state.signalAspect === 'red' ? Math.sqrt(2 * 0.6 * Math.max(0, state.nextSignalDistance - 6)) : 99;
    const want = Math.min(red, limit - 0.4, Math.sqrt(2 * 0.6 * Math.max(0, go - 0.5)));
    if (state.doorPhase === 'open' && state.departFreeSec <= 0) input.doorPress = true;
    else if (state.doorPhase === 'closed' && state.v === 0 && state.atStationIndex === state.nextStationIndex && !state.readyToDepart) input.doorPress = true;
    lever = state.doorPhase !== 'closed' ? 0 : state.v < want - 0.5 ? 4 : state.v > want + 0.15 ? Math.max(-6, -Math.ceil((state.v - want) * 4)) : 0;
    input.lever = lever;
    worst = Math.max(worst, state.v * 3.6 - state.limitKmh);
  }
  const end = run.summary();
  assert(state.finished, `track ${k}: stuck at ${state.s.toFixed(0)} m, next ${state.nextStation?.name}`);
  assert.equal(end.missedStops, 0);
  console.log(track.name, limits.length, 'limits,', signals.length, 'signals,', end.spads, 'passed at red,', (end.durationSec / 60).toFixed(0), 'min,', end.perfectStops, 'perfect stops of', end.stopCount, ', late at the end', end.finalDelaySec, 's, most over the limit', worst.toFixed(1), 'km/h');
}

// The player waits, takes the tram over, leaves it again: it goes on, and the others stay behind it.
const tram = sim.trams[1];
Object.assign(tram, { held: true });
const { s } = tram;
for (let n = 0; n < 600; n++) sim.update(0.1);
assert.equal(tram.s, s, 'it waits while somebody gets in');
Object.assign(tram, { held: false, driven: true, v: 9 });
for (let n = 0; n < 300; n++) {
  tram.s += 0.9;
  sim.update(0.1);
}
const before = tram.s;
sim.release(tram);
for (let n = 0; n < 200; n++) sim.update(0.1);
assert(tram.s > before && tram.stop < network.stops[tram.track].length, 'it goes on by itself');
for (const a of sim.trams) for (const b of sim.trams) assert(a === b || a.hidden || b.hidden || a.track !== b.track || Math.abs(a.s - b.s) >= sim.length, 'two trams in one place');
// Somebody waits at a stop far from every tram.
for (let track = 0; track < 2; track++) {
  const called = sim.summon(track, 2, 420, () => true);
  assert(called, 'a tram comes');
  let left = 120;
  while (called.mode !== 'dwell' && left > 0) {
    sim.update(0.1);
    left -= 0.1;
  }
  assert(called.stop === 2 && called.mode === 'dwell', 'and stops there');
  for (let n = 0; n < 2000; n++) sim.update(0.1);
}
console.log('all good');
