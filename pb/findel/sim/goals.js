// Data-driven career & day achievements: pure predicates over (career, report), rewards, IDs only (no UI texts).
import { AIRLINES } from "./types.js";

const ALL_AIRLINES = Object.keys(AIRLINES).length;
const ALL_LOOKS = ["gardens", "floodlights", "terrace", "tower2"];
const owns = (career, id) => Array.isArray(career?.owned) && career.owned.includes(id);

const goal = (id, category, money, check) => Object.freeze({
  id, category, reward: Object.freeze({ money }), check,
});

/** 31 achievements spanning day performance, chains, events, hand-flown landings, airport growth and special visitors. */
export const GOALS = Object.freeze([
  // Day performance
  goal("firstDay", "day", 500, (c, r) => (r?.flights ?? 0) >= 1 || (c?.flights ?? 0) >= 1),
  goal("threeStars", "day", 1500, (_c, r) => (r?.stars ?? 0) >= 3),
  goal("onTime100", "day", 2500, (_c, r) => (r?.flights ?? 0) >= 4 && (r?.onTime ?? 0) >= 0.999),
  goal("noGoAround", "day", 3000, (c, r) => (c?.tier ?? 1) >= 2 && (r?.flights ?? 0) >= 6 && (r?.goArounds ?? 1) === 0),
  goal("happyDay", "day", 2000, (_c, r) => (r?.flights ?? 0) >= 4 && (r?.happy ?? 0) >= 0.95),
  goal("score4000", "day", 3000, (_c, r) => (r?.points ?? 0) >= 4000),
  goal("score6000", "day", 6000, (_c, r) => (r?.points ?? 0) >= 6000),

  // Streaks & events
  goal("chain10", "events", 1000, (_c, r) => (r?.bestChain ?? 0) >= 10),
  goal("chain25", "events", 2500, (_c, r) => (r?.bestChain ?? 0) >= 25),
  goal("chain40", "events", 5000, (_c, r) => (r?.bestChain ?? 0) >= 40),
  goal("events3", "events", 1500, (_c, r) => (r?.eventsSolved ?? 0) >= 3),
  goal("eventsClean", "events", 2000, (_c, r) => (r?.eventsSolved ?? 0) >= 2 && (r?.eventsMissed ?? 0) === 0),

  // Self-landing (fly)
  goal("flyFirst", "fly", 1000, (c, r) => (c?.landings ?? 0) >= 1 || (r?.flown ?? 0) >= 1),
  goal("flyPerfect", "fly", 2500, (_c, r) => (r?.bestLanding ?? 0) >= 3),
  goal("flyThree", "fly", 4000, (_c, r) => (r?.flown ?? 0) >= 3),
  goal("fly10", "fly", 5000, c => (c?.landings ?? 0) >= 10),

  // Airport tiers & reputation
  goal("tier2", "career", 2000, c => (c?.tier ?? 1) >= 2),
  goal("tier3", "career", 5000, c => (c?.tier ?? 1) >= 3),
  goal("tier4", "career", 10000, c => (c?.tier ?? 1) >= 4),
  goal("tier5", "career", 20000, c => (c?.tier ?? 1) >= 5),
  goal("tier6", "career", 40000, c => (c?.tier ?? 1) >= 6),
  goal("repMax", "career", 15000, c => (c?.rep ?? 0) >= 5),

  // Purchases & fleet
  goal("firstBuy", "airport", 500, c => (c?.owned?.length ?? 0) >= 1),
  goal("staffAll", "airport", 8000, c => owns(c, "apron:1") && owns(c, "dispatch:1") && owns(c, "tower:1")),
  goal("airlinesAll", "airport", 12000, c => Object.keys(c?.contracts ?? {}).length >= ALL_AIRLINES),
  goal("looksAll", "airport", 15000, c => ALL_LOOKS.every(id => owns(c, id))),

  // Lifetime volume, cargo & special visitors
  goal("flights50", "career", 3000, c => (c?.flights ?? 0) >= 50),
  goal("flights250", "career", 12000, c => (c?.flights ?? 0) >= 250),
  goal("pax10000", "career", 10000, c => (c?.pax ?? 0) >= 10000),
  goal("cargo200", "day", 8000, (_c, r) => (r?.tons ?? 0) >= 200),
  goal("specialVisit", "day", 2500, (_c, r) => (r?.specials ?? 0) >= 1),
]);

export const GOAL_BY_ID = Object.freeze(Object.fromEntries(GOALS.map(g => [g.id, g])));

/** Returns newly satisfied goal definitions (pure, never mutates career or report). */
export function checkGoals(career, report = null, unlocked = career?.goals ?? []) {
  const done = new Set(unlocked);
  const fresh = [];
  for (const g of GOALS) if (!done.has(g.id) && g.check(career, report)) fresh.push(g);
  return fresh;
}

/** Pure helper returning a new career with newly unlocked goal IDs and reward money applied. */
export function applyGoals(career, report = null) {
  // Money is only paid with a day's report, where it shows; anything bought or flown in between waits for the evening.
  const fresh = checkGoals(career, report).filter(g => report?.flights !== undefined || !g.reward.money);
  if (!fresh.length) return { career, unlocked: [], money: 0 };
  const money = fresh.reduce((sum, g) => sum + g.reward.money, 0);
  const unlocked = fresh.map(g => g.id);
  const next = {
    ...career,
    money: (career.money ?? 0) + money,
    tb: (career.tb ?? 0) + money,
    goals: [...(career.goals ?? []), ...unlocked],
  };
  return { career: next, unlocked, money };
}
