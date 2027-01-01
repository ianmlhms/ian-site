/* The track of a day: many candidates, the best one that the drivers of the medals can finish. Core (but for dayOf, which asks for the date). */
import { SKILLS, drive } from './bot.js';
import { seedOf } from './dmath.js';
import { plan } from './plan.js';
import { build } from './track.js';
import { lightOf, worldOf } from './worlds.js';

export const GEN = 1;                  // the generation of tracks and physics: raise it with every change of a core file
export const LIMITS = Object.freeze({ shortest: 29000, longest: 70000, pays: 600, tooGood: 3600 });      // ms: gold, bronze, what a short cut saves
export const MEDALS = Object.freeze(['gold', 'silver', 'bronze']);
const CANDIDATES = 30, MOST = 150;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' in Luxembourg. */
export function dayOf(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Luxembourg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function dayNumber(day) {
  if (!DAY.test(day)) throw new Error(`not a day: ${day}`);
  return Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);
}
export const dayAfter = (day, n) => new Date((dayNumber(day) + n) * 86400000).toISOString().slice(0, 10);

/** How promising a plan looks: many different parts, something in the air, up and down, both ways round. */
function rate(p) {
  const types = p.pieces.map((q) => q.cut || q.type), has = (id) => types.includes(id), kinds = new Set(types);
  const again = types.filter((t) => t !== 'run').length - [...kinds].filter((t) => t !== 'run').length, runs = types.filter((t) => t === 'run').length;
  let low = 1e9, high = -1e9, turn = 0;
  for (let i = 0; i < p.main.n; i++) { low = Math.min(low, p.main.y[i]); high = Math.max(high, p.main.y[i]); turn += p.K[i]; }
  return 3 * kinds.size - 2.5 * again - 1.2 * runs + (has('jump') && p.pieces.some((q) => q.jump) ? 4 : 0) + (has('cross') ? 6 : 0) + (has('bridge') ? 2 : 0) + Math.min(24, high - low) * 0.15 - Math.min(6, Math.abs(turn));
}

/** Lets the bots drive. Returns the medals, or null when something on this track cannot be done or does not pay. */
export function prove(track) {
  const bronze = drive(track, SKILLS.bronze), silver = bronze.ms && drive(track, SKILLS.silver);
  if (!silver || !silver.ms || bronze.ms > LIMITS.longest) return null;
  const plain = drive(track, SKILLS.gold, { cuts: false });
  if (!plain.ms) return null;
  for (let i = 0; i < track.alts.length; i++) {
    const one = drive(track, SKILLS.gold, { cuts: track.alts.map((_, k) => k === i) }), saves = plain.ms - one.ms;
    if (!one.ms || saves < LIMITS.pays || saves > LIMITS.tooGood) return null;
  }
  const gold = drive(track, SKILLS.gold);
  if (!gold.ms || gold.ms < LIMITS.shortest || gold.ms > silver.ms - 1000 || silver.ms > bronze.ms - 1000) return null;
  return { gold, silver, bronze };
}

/** The track of a day with its medals. `known`: the number of the candidate, when it was found before (it is checked all the same). */
export function trackOf(day, known = -1) {
  const number = dayNumber(day), worldId = worldOf(number), seed = (k) => seedOf(`${GEN}/${day}/${k}`);
  const found = (p, k) => {
    const track = build(p), medals = prove(track);
    return medals && { day, number, worldId, light: lightOf(worldId, number), candidate: k, track, medals };
  };
  if (known >= 0) { const p = plan(seed(known), worldId), hit = p && found(p, known); if (hit) return hit; }
  for (let from = 0; from < MOST; from += CANDIDATES) {
    const list = [];
    for (let k = from; k < from + CANDIDATES; k++) { const p = plan(seed(k), worldId); if (p) list.push({ p, k, rate: rate(p) }); }
    list.sort((a, b) => b.rate - a.rate || a.k - b.k);
    for (const { p, k } of list) { const hit = found(p, k); if (hit) return hit; }
  }
  throw new Error(`no track for ${day}`);
}
