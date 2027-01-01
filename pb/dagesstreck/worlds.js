/* The six worlds. Here: the numbers the track needs (landscape, which pieces, which short cuts, what stands around) and the light of the day.
 * The colours and the shapes are in view/. */
import { createRng, fbm } from '../lux-roam/noise.js';
import { clamp, seedOf, smooth } from './dmath.js';

/** Ground under the wheels: grip, drag (1/s, slows more the faster you are), roughness (m). */
export const GROUND = Object.freeze([
  { id: 'asphalt', grip: 1.25, drag: 0, rough: 0 },
  { id: 'cobble', grip: 1.14, drag: 0, rough: 0.012 },
  { id: 'gravel', grip: 0.8, drag: 0.05, rough: 0.016 },
  { id: 'ice', grip: 0.36, drag: 0, rough: 0 },
  { id: 'wood', grip: 1.12, drag: 0, rough: 0.008 },
  { id: 'metal', grip: 1.1, drag: 0, rough: 0 },
  { id: 'roof', grip: 1.12, drag: 0, rough: 0 },
  { id: 'land', grip: 0.78, drag: 0.42, rough: 0.03 },
]);
export const MAT = Object.freeze(Object.fromEntries(GROUND.map((g, i) => [g.id, i])));

const waves = (amp, scale, octaves) => (x, z, seed) => amp * fbm(x, z, scale, octaves, seed);

/* land(x, z, seed): the height of the country before the road.  river: a wide river beside the track; the land falls to it by `fall`.
 * pieces: how often each part comes; cuts: the kinds of short cut; row: what stands along a street;
 * mark: length, width and height of the landmark (a church, a mine tower, a castle rock, a blast furnace, a mountain hut, a city tower). */
export const WORLDS = Object.freeze({
  musel: {
    land: waves(7, 150, 2), river: { fall: 0.115, rise: 60 }, road: 'asphalt', slick: 'gravel', deck: 'asphalt',
    pieces: { bend: 5, fast: 4, chicane: 2, hairpin: 3, jump: 5, bridge: 1, narrow: 2, waves: 1, slick: 1, cross: 3 },
    cuts: ['jump', 'alley', 'plank'], row: 'house', trees: 260, things: 30, mark: [11, 11, 15],
    light: [{ time: 'evening', weather: 'clear', season: 'autumn' }, { time: 'morning', weather: 'clear', season: 'summer' }],
  },
  minett: {
    land: (x, z, seed) => { const v = 19 * fbm(x, z, 165, 2, seed) + 40, n = Math.floor(v / 6.5); return (n + smooth(0.62, 1, v / 6.5 - n)) * 6.5 - 40; },
    road: 'asphalt', slick: 'gravel', deck: 'metal',
    pieces: { bend: 4, fast: 4, chicane: 2, hairpin: 2, jump: 9, bridge: 1, narrow: 2, waves: 2, slick: 3, cross: 3 },
    cuts: ['jump', 'plank', 'jump', 'alley'], row: 'rock', trees: 170, things: 60, mark: [13, 13, 24],
    light: [{ time: 'noon', weather: 'clear', season: 'summer' }, { time: 'evening', weather: 'clear', season: 'summer' }],
  },
  mellerdall: {
    land: waves(13, 125, 3), road: 'asphalt', slick: 'gravel', deck: 'wood',
    pieces: { bend: 5, fast: 2, chicane: 4, hairpin: 2, jump: 5, bridge: 3, narrow: 3, waves: 2, slick: 1, cross: 3 },
    cuts: ['alley', 'plank', 'jump'], row: 'rock', trees: 1050, things: 90, mark: [17, 14, 25],
    light: [{ time: 'morning', weather: 'fog', season: 'summer' }, { time: 'noon', weather: 'clear', season: 'spring' }],
  },
  schmelz: {
    land: waves(4.5, 190, 2), road: 'asphalt', slick: 'gravel', deck: 'metal',
    pieces: { bend: 4, fast: 4, chicane: 3, hairpin: 1, jump: 7, bridge: 2, narrow: 2, waves: 1, slick: 1, cross: 7 },
    cuts: ['roof', 'alley', 'jump'], row: 'hall', trees: 40, things: 70, mark: [19, 15, 27], lamps: true,
    light: [{ time: 'night', weather: 'clear', season: 'summer' }, { time: 'dusk', weather: 'clear', season: 'autumn' }],
  },
  wanter: {
    land: waves(16, 195, 2), road: 'asphalt', slick: 'ice', deck: 'wood',
    pieces: { bend: 4, fast: 4, chicane: 2, hairpin: 2, jump: 7, bridge: 1, narrow: 1, waves: 2, slick: 5, cross: 3 },
    cuts: ['jump', 'plank', 'alley'], row: 'cabin', trees: 620, things: 30, mark: [12, 12, 12],
    light: [{ time: 'dawn', weather: 'snow', season: 'winter' }, { time: 'morning', weather: 'snow', season: 'winter' }, { time: 'dusk', weather: 'snow', season: 'winter' }],
  },
  stad: {
    land: waves(6, 210, 2), road: 'asphalt', slick: 'cobble', deck: 'cobble',
    pieces: { bend: 5, fast: 2, chicane: 3, hairpin: 2, jump: 5, bridge: 3, narrow: 4, waves: 1, slick: 2, cross: 5 },
    cuts: ['roof', 'alley', 'roof', 'jump'], row: 'townhouse', trees: 130, things: 260, mark: [13, 13, 26], lamps: true,
    light: [{ time: 'dusk', weather: 'clear', season: 'summer' }, { time: 'noon', weather: 'cloudy', season: 'spring' }, { time: 'morning', weather: 'rain', season: 'autumn' }],
  },
});
export const WORLD_IDS = Object.freeze(Object.keys(WORLDS));

/** Six days, six worlds in a new order each time; the first of a round is never the last of the round before. */
export function worldOf(dayNumber) {
  const n = WORLD_IDS.length, round = Math.floor(dayNumber / n);
  const order = (r) => {
    const rng = createRng(seedOf(`round ${r}`)), list = [...WORLD_IDS];
    for (let i = n - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [list[i], list[k]] = [list[k], list[i]]; }
    return list;
  };
  const list = order(round), before = order(round - 1);
  // (the round before may itself have been turned, but turning moves its first place only, so its last place stands)
  if (list[0] === before[n - 1]) [list[0], list[1]] = [list[1], list[0]];
  return list[dayNumber - round * n];
}

export function lightOf(worldId, dayNumber) {
  const all = WORLDS[worldId].light;
  return all[seedOf(`light ${dayNumber}`) % all.length];
}

/** The land of a planned track: the country, and the fall to the river where the world has one. */
export function landscape(world, seed, river) {
  return (x, z) => {
    let h = world.land(x, z, seed);
    if (river) {
      const away = x * river.nx + z * river.nz - river.d;              // metres from the bank, up the slope
      h = h * smooth(-10, 60, away) + clamp(away, -40, 420) * river.fall - 1;
    }
    return h;
  };
}
