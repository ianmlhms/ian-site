// Post-tier-6 endless mode: growing daily targets, prestige-free legacy airport projects (money sink), and long goals.
// Zero pressure, zero resets, zero loss of progress. Pure IDs + numeric parameters (no UI text strings).
import { STAND_BY_ID, fits } from "../airport.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";
import { hashSeed } from "./rng.js";
import { WISHES, CATALOG } from "./career.js";

const hasCargo = kit => kit.airlines.some(({ id, level }) =>
  AIRLINES[id].ladder[Math.min(level, AIRLINES[id].ladder.length) - 1].some(t =>
    isCargo(t) && kit.stands.some(s => STAND_BY_ID[s].kind === "cargo" && fits(TYPES[t].size, STAND_BY_ID[s].size))));

const round100 = n => Math.round(n / 100) * 100;

/** 6 prestige-free legacy airport projects (5 ranks each = 30 ranks, >18M EUR sink) so money stays meaningful past day 60. */
export const ENDLESS_PROJECTS = Object.freeze([
  { id: "solarRoof", maxRank: 5, basePrice: 160000, stepMul: 1.55, effect: Object.freeze({ pay: 0.025 }) },
  { id: "greenPark", maxRank: 5, basePrice: 180000, stepMul: 1.55, effect: Object.freeze({ happy: 0.01, pay: 0.02 }) },
  { id: "museum", maxRank: 5, basePrice: 220000, stepMul: 1.6, effect: Object.freeze({ pay: 0.03 }) },
  { id: "railLink", maxRank: 5, basePrice: 260000, stepMul: 1.6, effect: Object.freeze({ patience: 0.03, pay: 0.025 }) },
  { id: "cargoHub", maxRank: 5, basePrice: 300000, stepMul: 1.65, effect: Object.freeze({ speed: 0.03, pay: 0.03 }) },
  { id: "academy", maxRank: 5, basePrice: 350000, stepMul: 1.65, effect: Object.freeze({ drive: 0.03, pay: 0.035 }) },
].map(p => Object.freeze(p)));

export const ENDLESS_PROJECT_BY_ID = Object.freeze(Object.fromEntries(ENDLESS_PROJECTS.map(p => [p.id, p])));

export function endlessStateOf(career) {
  const raw = career?.endless;
  return {
    level: Number.isInteger(raw?.level) && raw.level >= 1 ? raw.level : 1,
    cleared: Number.isInteger(raw?.cleared) && raw.cleared >= 0 ? raw.cleared : 0,
    projects: raw?.projects && typeof raw.projects === "object" ? { ...raw.projects } : {},
    goals: Array.isArray(raw?.goals) ? [...raw.goals] : [],
  };
}

/** Price for the next rank (1-indexed) of a legacy project, or null if maxed. */
export function projectNextPrice(id, currentRank = 0) {
  const def = ENDLESS_PROJECT_BY_ID[id];
  if (!def || currentRank >= def.maxRank) return null;
  return round100(def.basePrice * (def.stepMul ** currentRank));
}

export function totalProjectRanks(career) {
  const projects = career?.endless?.projects ?? {};
  let sum = 0;
  for (const def of ENDLESS_PROJECTS) sum += Math.min(def.maxRank, Math.max(0, Math.floor(projects[def.id] ?? 0)));
  return sum;
}

/** Pure purchase of one rank of an endless legacy project (tier 6 required, never resets progress). */
export function buyProject(career, id) {
  const def = ENDLESS_PROJECT_BY_ID[id];
  if (!def || (career?.tier ?? 1) < 6) return career;
  const es = endlessStateOf(career);
  const rank = Math.min(def.maxRank, Math.max(0, Math.floor(es.projects[id] ?? 0)));
  const price = projectNextPrice(id, rank);
  if (price === null || (career.money ?? 0) < price) return career;
  return {
    ...career,
    money: career.money - price,
    endless: { ...es, projects: { ...es.projects, [id]: rank + 1 } },
  };
}

/** Sums permanent bonuses from funded legacy projects into `kit`. */
export function applyProjectBonuses(kit, career) {
  const projects = career?.endless?.projects;
  if (!projects || typeof projects !== "object") return;
  for (const def of ENDLESS_PROJECTS) {
    const rank = Math.min(def.maxRank, Math.max(0, Math.floor(projects[def.id] ?? 0)));
    if (!rank) continue;
    for (const [k, v] of Object.entries(def.effect)) if (typeof kit[k] === "number") kit[k] += v * rank;
  }
}

/** Growing daily target kinds for tier 6+ endless days (weather-neutral, calibrated to the actual schedule). */
export const ENDLESS_TARGET_KINDS = Object.freeze(["points", "onTimeCount", "pax", "chain", "cleanOps", "tons"]);

export function pickEndlessTarget(seed, day, level, kit) {
  const lvl = Math.max(1, Math.floor(level || 1));
  const pool = hasCargo(kit) ? ENDLESS_TARGET_KINDS : ENDLESS_TARGET_KINDS.filter(k => k !== "tons");
  const idx = hashSeed(`${seed}|endlessTarget|${day}|${lvl}`) % pool.length;
  const kind = pool[idx];
  // Smooth, bounded growth so targets feel richer over dozens of days without becoming impossible.
  const step = Math.min(lvl - 1, 20) + Math.floor(Math.max(0, lvl - 21) * 0.35);
  const money = round100(12000 + lvl * 2500);
  const points = 400 + Math.min(800, lvl * 35);
  let target = 0;
  if (kind === "points") target = Math.round((4000 + step * 110) / 50) * 50;
  else if (kind === "onTimeCount") target = Math.min(14, 9 + Math.floor(step / 3));
  else if (kind === "pax") target = Math.round((1100 + step * 65) / 50) * 50;
  else if (kind === "chain") target = Math.min(44, 22 + Math.floor(step * 1.1));
  else if (kind === "cleanOps") target = Math.min(96, 82 + Math.floor(step * 0.7));   // % on-time with 0 go-arounds
  else if (kind === "tons") target = Math.min(400, 140 + Math.floor(step / 2) * 35);
  return { level: lvl, kind, target, money, points, params: { level: lvl, target, money, points } };
}

/** Clamps the endless target against the actual generated schedule so it is never impossible. */
export function calibrateEndlessTarget(targetObj, rows) {
  if (!targetObj) return null;
  const deps = rows.filter(r => r.depAt !== null);
  let { kind, target } = targetObj;
  if (kind === "tons") {
    const maxTons = deps.reduce((s, r) => s + TYPES[r.type].tons, 0);
    if (maxTons <= 0) { kind = "onTimeCount"; target = Math.min(deps.length, 9 + Math.floor(Math.min(targetObj.level - 1, 15) / 3)); }
    else target = Math.max(95, Math.min(target, maxTons));
  }
  if (kind === "onTimeCount") target = Math.max(1, Math.min(target, deps.length));
  else if (kind === "pax") {
    const maxPax = rows.reduce((s, r) => s + Math.round(TYPES[r.type].pax * 0.85), 0);
    target = maxPax > 0 ? Math.max(100, Math.min(target, Math.floor(maxPax * 0.9 / 50) * 50 || maxPax)) : 100;
  }
  if (kind === targetObj.kind && target === targetObj.target) return targetObj;
  return { ...targetObj, kind, target, params: { ...targetObj.params, target } };
}

export function evaluateEndlessTarget(targetObj, stats, basePoints, onTimeRate) {
  if (!targetObj) return null;
  let done = 0, met = false;
  if (targetObj.kind === "points") { done = basePoints; met = done >= targetObj.target; }
  else if (targetObj.kind === "onTimeCount") { done = stats.onTime; met = done >= targetObj.target; }
  else if (targetObj.kind === "pax") { done = stats.pax; met = done >= targetObj.target; }
  else if (targetObj.kind === "chain") { done = stats.bestChain; met = done >= targetObj.target; }
  else if (targetObj.kind === "cleanOps") { done = stats.goArounds === 0 ? Math.round(onTimeRate * 100) : 0; met = stats.goArounds === 0 && Math.round(onTimeRate * 100) >= targetObj.target; }
  else if (targetObj.kind === "tons") { done = stats.tons; met = done >= targetObj.target; }
  return {
    level: targetObj.level, kind: targetObj.kind, params: targetObj.params,
    done, target: targetObj.target, met,
    money: met ? targetObj.money : 0, points: met ? targetObj.points : 0,
  };
}

// ---- Prestige-free long-term goals (tier 6+ / 60+ days) ----
const allAirlinesMastered = (career, wishes) => {
  const list = Object.keys(AIRLINES);
  return list.every(id => {
    const c = career?.contracts?.[id], top = wishes?.[id]?.[2];
    return !!c && !!top && c.level >= 3 && c.n >= top.n;
  });
};

const longGoal = (id, money, check) => Object.freeze({ id, reward: Object.freeze({ money }), check });

export const ENDLESS_GOALS = Object.freeze([
  longGoal("endlessDay60", 50000, c => (c?.day ?? 1) >= 60),
  longGoal("endlessDay100", 100000, c => (c?.day ?? 1) >= 100),
  longGoal("endlessTargets5", 40000, c => (c?.endless?.cleared ?? 0) >= 5),
  longGoal("endlessTargets15", 90000, c => (c?.endless?.cleared ?? 0) >= 15),
  longGoal("endlessTargets30", 180000, c => (c?.endless?.cleared ?? 0) >= 30),
  longGoal("endlessFlights500", 60000, c => (c?.flights ?? 0) >= 500),
  longGoal("endlessFlights1000", 150000, c => (c?.flights ?? 0) >= 1000),
  longGoal("endlessPax50k", 80000, c => (c?.pax ?? 0) >= 50000),
  longGoal("endlessProjects10", 100000, c => totalProjectRanks(c) >= 10),
  longGoal("endlessProjectsAll", 500000, c => totalProjectRanks(c) >= ENDLESS_PROJECTS.reduce((s, p) => s + p.maxRank, 0)),
  longGoal("endlessContractsAll", 120000, (c, _r, ctx) => allAirlinesMastered(c, ctx?.wishes ?? WISHES)),
  longGoal("endlessCatalogAll", 200000, (c, _r, ctx) => (c?.owned?.length ?? 0) >= (ctx?.catalogLength ?? CATALOG.length)),
]);

export const ENDLESS_GOAL_BY_ID = Object.freeze(Object.fromEntries(ENDLESS_GOALS.map(g => [g.id, g])));

/** Pure check for newly completed prestige-free long goals. */
export function checkEndlessGoals(career, report = null, ctx = null) {
  const done = new Set(career?.endless?.goals ?? []);
  const fresh = [];
  for (const g of ENDLESS_GOALS) if (!done.has(g.id) && g.check(career, report, ctx)) fresh.push(g);
  return fresh;
}

/** Pure helper returning updated career with newly unlocked endless long goals and rewards applied once. */
export function applyEndlessGoals(career, report = null, ctx = null) {
  const fresh = checkEndlessGoals(career, report, ctx);
  if (!fresh.length) return { career, unlocked: [], money: 0 };
  const money = fresh.reduce((sum, g) => sum + g.reward.money, 0);
  const unlocked = fresh.map(g => g.id);
  const es = endlessStateOf(career);
  const next = {
    ...career,
    money: (career.money ?? 0) + money,
    tb: (career.tb ?? 0) + money,
    endless: { ...es, goals: [...es.goals, ...unlocked] },
  };
  return { career: next, unlocked, money };
}
