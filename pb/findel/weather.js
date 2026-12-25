/* Weather and light of a day: the player's fixed choice, or a seeded mix that changes now and then. It is only for the eyes and ears: the sim never sees it. */
import { mulberry32 } from '../surf/noise.js';

export const FIXED_TIME = { morning: 7.3, noon: 13, evening: 19.7, night: 22.4 };
const MIX = [['sun', 38], ['clouds', 33], ['rain', 13], ['fog', 6], ['snow', 4], ['storm', 6]], BLOCK = 170;      // minutes one kind of weather lasts at least
const cache = new Map(), CLEAR = ['sun', 'sun', 'clouds', 'sun', 'sun', 'clouds'];

/** The first day is always a clear morning, so the airport shows itself from its best side. */
export const FIRST_DAY = 0;
/** The weather of each block of the day: calm changes only (no snow after sun). */
export function forecast(seed) {
  if (seed === FIRST_DAY) return CLEAR;
  if (cache.has(seed)) return cache.get(seed);
  const rnd = mulberry32((seed * 7919 + 13) >>> 0), draw = () => { let r = rnd() * 100; for (const [id, w] of MIX) if ((r -= w) < 0) return id; return 'sun'; }, list = [draw()];
  for (let i = 1; i < 6; i++) { const last = list[i - 1]; let next = last; if (rnd() < 0.45) next = last === 'sun' ? 'clouds' : last === 'clouds' ? ['sun', 'rain', 'sun'][Math.floor(rnd() * 3)] : last === 'rain' ? (rnd() < 0.7 ? 'clouds' : 'storm') : last === 'fog' ? 'sun' : last === 'storm' ? 'rain' : last; list.push(next); }
  cache.set(seed, list); return list;
}
export const weatherAt = (choice, seed, minute) => (choice && choice !== 'random' ? choice : forecast(seed)[Math.max(0, Math.min(5, Math.floor((minute - 360) / BLOCK)))]);
/** The day opens at 06:00, but the light starts where the sun is well up and warm (07:24) and meets the real clock shortly after 09:00. */
export const hourAt = (choice, minute) => FIXED_TIME[choice] ?? Math.max(minute / 60, 7.4 + (minute / 60 - 6) * 0.55);
