// Seeded day themes from tier 2 onward: IDs and numeric/ID parameters only (no player text strings).
// Never tied to weather (DESIGN 2.4). At most every second day, never the same theme twice in a row.
import { STAND_BY_ID, fits } from "../airport.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";
import { createRng, hashSeed } from "./rng.js";

const hasChoice = (kit, pred) => kit.airlines.some(({ id, level }) =>
  AIRLINES[id].ladder[Math.min(level, AIRLINES[id].ladder.length) - 1].some(type =>
    pred(id, type) && kit.stands.some(s => STAND_BY_ID[s].kind === (isCargo(type) ? "cargo" : "pax") && fits(TYPES[type].size, STAND_BY_ID[s].size))));

const reward = (tier, moneyBase, pointsBase) => ({
  money: Math.round(moneyBase * (0.7 + tier * 0.35) / 100) * 100,
  points: pointsBase,
});

/** 12 day themes. Each alters the schedule and/or adds one clear bonus goal. Weather is never part of a theme. */
export const THEMES = Object.freeze([
  {
    id: "holidayRush", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2200, 350), target = Math.min(10, 6 + Math.floor(kit.tier / 2));
      return {
        schedule: { extraFlights: 2, wave: [0.82, 0.94, 1.12, 0.88, 1.14], airlineBoost: { sonn: 2.5 } },
        bonus: { kind: "onTimeCount", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "footballDay", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2000, 320), target = 90;
      return {
        schedule: { extraFlights: 1, wave: [0.8, 1.2, 1.16, 0.8, 1.04] },
        bonus: { kind: "happy", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "cargoDay", minTier: 4,
    eligible: kit => hasChoice(kit, (_id, type) => isCargo(type)),
    build(kit) {
      const r = reward(kit.tier, 2800, 420), target = kit.tier >= 6 ? 240 : 180;
      return {
        schedule: { cargoBoost: 4.5, guaranteeCargo: 2, extraFlights: 1 },
        bonus: { kind: "tons", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "smallPlanes", minTier: 2,
    eligible: kit => hasChoice(kit, (_id, type) => TYPES[type].size === "S"),
    build(kit) {
      const r = reward(kit.tier, 1900, 300), target = 18;
      return {
        schedule: { extraFlights: 2, sizeBoost: { S: 3.2 } },
        bonus: { kind: "chain", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "nightShift", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2100, 340), target = Math.min(12, 7 + Math.floor(kit.tier / 2));
      return {
        schedule: { extraNight: 2, wave: [1.1, 1.06, 1.02, 0.92, 0.88] },
        bonus: { kind: "departures", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "vipDay", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2400, 360), target = 92;
      return {
        schedule: { preferSpecial: "bizjet", wave: [0.95, 0.95, 1.05, 1.05, 1.0] },
        bonus: { kind: "happy", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "anniversary", minTier: 2,
    eligible: kit => kit.airlines.some(({ id }) => hasChoice(kit, aid => aid === id)),
    build(kit, rng) {
      const active = kit.airlines.map(a => a.id).filter(id => hasChoice(kit, aid => aid === id));
      const airline = rng.pick(active), r = reward(kit.tier, 2200, 350), target = 3;
      return {
        schedule: { airlineBoost: { [airline]: 2.8 }, guaranteeAirline: airline },
        bonus: { kind: "airlineOnTime", airline, target, ...r },
        params: { airline, target, ...r },
      };
    },
  },
  {
    id: "morningRush", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2300, 360), target = 85;
      return {
        schedule: { extraNight: 2, wave: [0.78, 0.9, 1.12, 1.12, 1.08] },
        bonus: { kind: "onTimeRate", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "precisionDay", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2400, 380), target = 6;
      return {
        schedule: { extraFlights: 1, wave: [0.98, 1.02, 0.98, 1.02, 1.0] },
        bonus: { kind: "noGoAround", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "expressTurn", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2200, 350), target = 22;
      return {
        schedule: { extraFlights: 1, wave: [1.04, 0.86, 0.88, 1.12, 1.1] },
        bonus: { kind: "chain", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "heavyGiants", minTier: 5,
    eligible: kit => hasChoice(kit, (_id, type) => TYPES[type].size === "L" || TYPES[type].size === "XL"),
    build(kit) {
      const r = reward(kit.tier, 3000, 450), target = 3;
      return {
        schedule: { sizeBoost: { L: 2.8, XL: 3.0 }, guaranteeHeavy: 2 },
        bonus: { kind: "heavyFlights", target, ...r },
        params: { target, ...r },
      };
    },
  },
  {
    id: "openDay", minTier: 2,
    eligible: () => true,
    build(kit) {
      const r = reward(kit.tier, 2100, 340), target = 2400 + kit.tier * 300;
      return {
        schedule: { extraFlights: 1, preferSpecial: "oldie" },
        bonus: { kind: "points", target, ...r },
        params: { target, ...r },
      };
    },
  },
].map(def => Object.freeze(def)));

export const THEME_BY_ID = Object.freeze(Object.fromEntries(THEMES.map(t => [t.id, t])));

/** Deterministic cadence: returns true on seeded theme days (day >= 2), strictly never two days in a row. */
export function isThemeDay(seed, day) {
  if (!Number.isInteger(day) || day < 2) return false;
  let lastWasTheme = false, dry = 0;
  for (let d = 2; d <= day; d++) {
    if (lastWasTheme) { lastWasTheme = false; dry = 1; continue; }
    const roll = createRng(hashSeed(`${seed}|themeDay|${d}`)).next();
    const fire = dry >= 2 || roll < 0.65;
    lastWasTheme = fire;
    dry = fire ? 0 : dry + 1;
  }
  return lastWasTheme;
}

/** Instantiates a specific theme ID for a given kit and seeded RNG, or null if not eligible. */
export function buildTheme(id, kit, rng) {
  const def = THEME_BY_ID[id];
  if (!def || kit.tier < def.minTier || !def.eligible(kit)) return null;
  const built = def.build(kit, rng);
  return { id: def.id, ...built };
}

/** Picks the best-ranked eligible theme for `(seed, day)` while excluding `excludeId`. Stable as new themes unlock. */
function rankPick(seed, day, eligible, excludeId) {
  let best = null, bestScore = -1;
  for (const t of eligible) {
    if (eligible.length > 1 && t.id === excludeId) continue;
    const score = hashSeed(`${seed}|themeRank|${day}|${t.id}`);
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best ?? eligible[0];
}

/** Picks the seeded theme for `(seed, day, kit)` from tier 2+, at most every second day, never two the same in a row. */
export function pickTheme(seed, day, kit, { prevId = null } = {}) {
  if (!kit || kit.tier < 2 || !isThemeDay(seed, day)) return null;
  const eligible = THEMES.filter(t => kit.tier >= t.minTier && t.eligible(kit));
  if (!eligible.length) return null;
  // Walk previous theme days on this seed so two theme days in a row never get the same theme ID.
  let lastId = prevId;
  if (!lastId) {
    let lastWasTheme = false, dry = 0;
    for (let d = 2; d < day; d++) {
      if (lastWasTheme) { lastWasTheme = false; dry = 1; continue; }
      const roll = createRng(hashSeed(`${seed}|themeDay|${d}`)).next();
      const fire = dry >= 2 || roll < 0.65;
      lastWasTheme = fire;
      dry = fire ? 0 : dry + 1;
      if (!fire) continue;
      lastId = rankPick(seed, d, eligible, lastId).id;
    }
  }
  const chosen = rankPick(seed, day, eligible, lastId);
  const rng = createRng(hashSeed(`${seed}|themePick|${day}|${chosen.id}`));
  return buildTheme(chosen.id, kit, rng);
}

/** Clamps a theme's bonus target against the actual generated schedule so no bonus goal is ever impossible. */
export function calibrateTheme(theme, rows) {
  if (!theme) return null;
  const b = theme.bonus, departures = rows.filter(r => r.depAt !== null);
  let kind = b.kind, target = b.target;
  const fallbackOnTime = () => { kind = "onTimeCount"; target = Math.max(1, Math.min(6, departures.length)); };
  if (kind === "onTimeCount" || kind === "departures" || kind === "noGoAround") {
    target = Math.max(1, Math.min(target, Math.max(1, departures.length)));
  } else if (kind === "airlineOnTime") {
    const avail = departures.filter(r => r.airline === b.airline).length;
    if (avail <= 0) fallbackOnTime();
    else target = Math.max(1, Math.min(target, avail));
  } else if (kind === "tons") {
    const avail = departures.reduce((sum, r) => sum + TYPES[r.type].tons, 0);
    if (avail <= 0) fallbackOnTime();
    else target = Math.min(avail, Math.max(95, Math.min(target, Math.floor(avail * 0.75) || avail)));
  } else if (kind === "heavyFlights") {
    const avail = rows.filter(r => r.size === "L" || r.size === "XL").length;
    if (avail <= 0) fallbackOnTime();
    else target = Math.max(1, Math.min(target, avail));
  }
  if (kind === b.kind && target === b.target) return theme;
  return { ...theme, bonus: { ...b, kind, target }, params: { ...theme.params, target } };
}

/** Evaluates whether the day's theme bonus goal was achieved. */
export function evaluateThemeBonus(theme, stats, basePoints, onTimeRate, happy, airlines) {
  if (!theme) return null;
  const b = theme.bonus;
  let done = 0, met = false;
  if (b.kind === "onTimeCount") { done = stats.onTime; met = done >= b.target; }
  else if (b.kind === "onTimeRate") { done = Math.round(onTimeRate * 100); met = done >= b.target; }
  else if (b.kind === "happy") { done = Math.round(happy * 100); met = done >= b.target; }
  else if (b.kind === "tons") { done = stats.tons; met = done >= b.target; }
  else if (b.kind === "chain") { done = stats.bestChain; met = done >= b.target; }
  else if (b.kind === "departures") { done = stats.flights; met = done >= b.target; }
  else if (b.kind === "airlineOnTime") { done = airlines[b.airline]?.onTime ?? 0; met = done >= b.target; }
  else if (b.kind === "noGoAround") { done = stats.goArounds === 0 ? stats.flights : 0; met = stats.goArounds === 0 && stats.flights >= b.target; }
  else if (b.kind === "heavyFlights") { done = stats.heavy ?? 0; met = done >= b.target; }
  else if (b.kind === "points") { done = basePoints; met = done >= b.target; }
  return { id: theme.id, params: theme.params, kind: b.kind, met, done, target: b.target, money: met ? b.money : 0, points: met ? b.points : 0 };
}
