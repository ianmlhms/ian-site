// The growing airport between the days: what you own, what you can buy, contracts, reputation. Pure functions, new objects.
import { STANDS, STAND_BY_ID, fits } from "../airport.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";
import { applyProjectBonuses, endlessStateOf } from "./endless.js";
import { knownLessons } from "./hands.js";
export { AIRLINES, TYPES };

export const MAX_TIER = 6;
const START_STANDS = STANDS.filter(stand => stand.price === 0).map(stand => stand.id);

export const newCareer = (seed = 2412) => ({
  v: 1, tb: 0, day: 1, tier: 1, money: 0, rep: 1, owned: [], contracts: { gutland: { level: 1, n: 0 } }, best: 0, landings: 0, flights: 0, pax: 0, seed, lessons: [],
});

const item = (id, kind, tier, price, effect, { requires = [], rep = 0 } = {}) => ({ id, kind, tier, price, requires, rep, effect });
/** Three steps of the same thing; each one needs the one before. */
const steps = (id, kind, rows) => rows.map(([tier, price, effect], i) => item(`${id}:${i + 1}`, kind, tier, price, effect, { requires: i ? [`${id}:${i}`] : [] }));
/** Tuned stand prices so cargo (tier 4) and widebody (tier 5) aprons actually open during the career instead of sitting unaffordable past tier 6. */
const STAND_PRICES = {
  V27: 4800,
  Z4: 52000, Z3: 82000, Z5: 105000, Z6: 145000, Z7: 220000, Z2: 240000, Z12: 260000, Z11: 280000, Z10: 310000,
  G05: 95000, G04: 135000, A2: 125000, A12: 85000, A14: 95000,
  B8: 120000, B6: 130000, B9: 135000, B7: 105000, B5: 145000, B4: 110000, B3: 110000,
  G03: 210000, G02: 230000, G01: 250000,
};

export const CATALOG = [
  // The next size of airport. `tier` is where you must be to see it.
  item("tier:2", "tier", 1, 9000, { tier: 2 }, { rep: 1.7 }),
  item("tier:3", "tier", 2, 30000, { tier: 3 }, { rep: 2.0 }),
  item("tier:4", "tier", 3, 60000, { tier: 4 }, { rep: 2.3 }),
  item("tier:5", "tier", 4, 130000, { tier: 5 }, { rep: 3.0 }),
  item("tier:6", "tier", 5, 260000, { tier: 6 }, { rep: 3.7 }),
  ...STANDS.filter(stand => stand.price > 0).map(stand => item(`stand:${stand.id}`, "stand", stand.tier, STAND_PRICES[stand.id] ?? stand.price, { stand: stand.id })),
  ...Object.entries(AIRLINES).filter(([id]) => id !== "gutland").map(([id, airline]) => item(`airline:${id}`, "airline", airline.tier, [0, 1500, 6000, 15000, 32000, 60000][airline.tier], { airline: id })),
  ...steps("bags", "vehicle", [[1, 3500, { vehicle: "bags" }], [3, 26000, { vehicle: "bags" }], [5, 90000, { vehicle: "bags" }]]),
  ...steps("fuel", "vehicle", [[1, 4500, { vehicle: "fuel", speed: 0.25 }], [3, 30000, { vehicle: "fuel" }], [5, 100000, { vehicle: "fuel" }]]),
  ...steps("stairs", "vehicle", [[2, 7000, { vehicle: "stairs" }], [4, 34000, { vehicle: "stairs" }]]),
  ...steps("bus", "vehicle", [[2, 9000, { vehicle: "bus" }], [5, 80000, { vehicle: "bus" }], [6, 160000, { vehicle: "bus" }]]),
  ...steps("catering", "vehicle", [[2, 9000, { vehicle: "catering" }], [4, 48000, { vehicle: "catering" }]]),
  ...steps("tug", "vehicle", [[2, 8000, { vehicle: "tug" }], [5, 90000, { vehicle: "tug" }]]),
  ...steps("belt", "vehicle", [[4, 60000, { vehicle: "belt@cargo" }], [6, 180000, { vehicle: "belt@cargo" }]]),
  ...steps("cargoFuel", "vehicle", [[4, 50000, { vehicle: "fuel@cargo" }], [6, 150000, { vehicle: "fuel@cargo" }]]),
  ...steps("apron", "staff", [[2, 12000, { staff: "apron" }], [3, 45000, { staff: "apron" }], [5, 150000, { staff: "apron" }]]),
  ...steps("dispatch", "staff", [[1, 4000, { staff: "dispatch", drive: 0.05 }], [4, 70000, { staff: "dispatch", drive: 0.06 }], [5, 180000, { staff: "dispatch", drive: 0.07 }]]),
  ...steps("tower", "staff", [[3, 40000, { staff: "tower" }], [4, 110000, { staff: "tower" }], [6, 260000, { staff: "tower" }]]),
  ...steps("crew", "tech", [[2, 14000, { speed: 0.12 }], [4, 80000, { speed: 0.12 }], [6, 220000, { speed: 0.12 }]]),   // better ground crew: jobs take less time
  item("lights", "tech", 2, 18000, { pay: 0.05 }),
  item("ils", "tech", 3, 65000, { calm: 1, pay: 0.08, patience: 0.1 }),         // calmer go-arounds + all-weather reliability bonus
  item("snow", "tech", 3, 30000, { snow: 1, events: 0.2, drive: 0.1 }),         // fewer regular disruptions + faster cleared service roads
  ...steps("terminal", "terminal", [[2, 24000, { pay: 0.1, patience: 0.05 }], [3, 85000, { pay: 0.1, patience: 0.05 }], [5, 240000, { pay: 0.15, patience: 0.05 }], [6, 600000, { pay: 0.15, patience: 0.05 }]]),
  ...steps("shops", "terminal", [[2, 15000, { pay: 0.06 }], [4, 90000, { pay: 0.08 }], [6, 300000, { pay: 0.1 }]]),
  item("gardens", "look", 1, 2500, { happy: 0.02, pay: 0.02 }),
  item("floodlights", "look", 2, 12000, { happy: 0.02, pay: 0.03 }),
  item("terrace", "look", 3, 50000, { happy: 0.03, pay: 0.05 }),
  item("tower2", "look", 5, 350000, { happy: 0.03, pay: 0.08 }),
];
export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map(entry => [entry.id, entry]));

/** Three levels of characterful wishes per airline (L1->2, L2->3, L3->mastered), each with a visible reward (cash + permanent airline fee bonus). */
const w = (kind, n, money, feeBonus) => Object.freeze({ kind, n, reward: Object.freeze({ money, feeBonus }) });
export const WISHES = Object.freeze({
  gutland: Object.freeze([w("onTime", 5, 1500, 0.05), w("firstTry", 12, 4500, 0.1), w("cleanDay", 3, 10000, 0.18)]),
  eislek: Object.freeze([w("firstTry", 6, 2000, 0.05), w("onTime", 14, 5000, 0.1), w("superHappy", 18, 12000, 0.18)]),
  minett: Object.freeze([w("flights", 8, 3500, 0.06), w("early", 10, 8000, 0.12), w("onTime", 20, 18000, 0.2)]),
  sonn: Object.freeze([w("happy", 8, 4000, 0.06), w("pax", 1500, 10000, 0.12), w("superHappy", 16, 22000, 0.2)]),
  musel: Object.freeze([w("superHappy", 6, 6000, 0.07), w("cleanDay", 3, 14000, 0.14), w("pax", 3000, 28000, 0.22)]),
  kueb: Object.freeze([w("flights", 6, 8000, 0.08), w("tons", 1000, 18000, 0.15), w("onTime", 14, 36000, 0.24)]),
  nordpol: Object.freeze([w("firstTry", 8, 12000, 0.08), w("pax", 2400, 22000, 0.16), w("cleanDay", 4, 45000, 0.25)]),
  grouss: Object.freeze([w("tons", 600, 15000, 0.1), w("early", 8, 30000, 0.18), w("tons", 2000, 60000, 0.28)]),
});

const isMastered = (id, contract) => {
  const top = WISHES[id]?.[2];
  return !!top && contract.level >= 3 && contract.n >= top.n;
};
const activeFeeBonus = (id, contract) => {
  const list = WISHES[id];
  if (!list || !contract) return 0;
  if (isMastered(id, contract)) return list[2].reward.feeBonus;
  return contract.level > 1 ? list[contract.level - 2].reward.feeBonus : 0;
};
const airlineNeedsCargo = id => AIRLINES[id].ladder[0].every(isCargo);
const hasStandFor = (stands, type) => stands.some(sid => STAND_BY_ID[sid].kind === (isCargo(type) ? "cargo" : "pax") && fits(TYPES[type].size, STAND_BY_ID[sid].size));

/** Proves whether a specific wish of an airline is achievable on a given airport kit. */
export function wishPossible(kit, airlineId, wish, level = 1) {
  const airline = AIRLINES[airlineId];
  if (!airline || !wish) return false;
  const planes = airline.ladder[Math.min(level, airline.ladder.length) - 1].filter(type => hasStandFor(kit.stands, type));
  if (!planes.length) return false;
  if (wish.kind === "pax") return planes.some(t => TYPES[t].pax > 0);
  if (wish.kind === "tons") return planes.some(t => TYPES[t].tons > 0);
  return ["flights", "onTime", "happy", "superHappy", "early", "firstTry", "cleanDay"].includes(wish.kind);
}

/** For the airport screen: one row per signed airline, with character, 3-level progress and visible reward. */
export const contracts = career => Object.entries(career.contracts).map(([id, contract]) => {
  const { level, n } = contract, list = WISHES[id], mastered = isMastered(id, contract);
  const wish = mastered ? null : (list[level - 1] ?? null);
  const next = AIRLINES[id].ladder[level] ?? null;
  return {
    id, level, maxLevel: list.length, mastered, character: AIRLINES[id].character,
    wish: wish?.kind ?? null, done: wish ? n : list[2].n, need: wish?.n ?? list[2].n,
    now: AIRLINES[id].ladder[Math.min(level, AIRLINES[id].ladder.length) - 1], next,
    reward: wish ? { ...wish.reward, nextPlanes: next } : null,
    activeBonus: activeFeeBonus(id, contract),
    wishes: list.map((entry, idx) => ({ level: idx + 1, kind: entry.kind, n: entry.n, reward: entry.reward, done: idx + 1 < level || (idx === 2 && mastered) })),
  };
});

const START_VEHICLES = { stairs: 2, bags: 2, fuel: 1, tug: 2 };
const TIER_VEHICLES = [null, {}, { catering: 1, bus: 1 }, {}, { "belt@cargo": 1, "fuel@cargo": 1, "tug@cargo": 1 }, {}, { "tug@cargo": 1 }];

/** Everything the sim needs to know about an airport. */
export function kitOf(career) {
  const kit = {
    tier: career.tier, stands: [...START_STANDS], vehicles: { ...START_VEHICLES }, staff: { apron: 0, dispatch: 0, tower: 0 },
    airlines: Object.entries(career.contracts).map(([id, { level }]) => ({ id, level })),
    airlinePay: Object.fromEntries(Object.entries(career.contracts).map(([id, contract]) => [id, activeFeeBonus(id, contract)])),
    speed: 1, drive: 1, boarding: 1, pay: 1, patience: 1, calm: 0, happy: 0, events: 1,
  };
  const addVehicle = (key, n) => { kit.vehicles[key] = (kit.vehicles[key] ?? 0) + n; };
  for (let tier = 1; tier <= career.tier; tier++) for (const [key, n] of Object.entries(TIER_VEHICLES[tier])) addVehicle(key, n);
  for (const id of career.owned) {
    const effect = CATALOG_BY_ID[id]?.effect;
    if (!effect) continue;
    if (effect.stand) { kit.stands.push(effect.stand); kit.pay += 0.015; }
    if (effect.vehicle) addVehicle(effect.vehicle, 1);
    if (effect.staff) kit.staff[effect.staff]++;
    for (const key of ["speed", "drive", "pay", "patience", "calm", "happy", "events"]) if (effect[key]) kit[key] += effect[key];
  }
  applyProjectBonuses(kit, career);
  kit.boarding = 1 / kit.speed;
  return kit;
}

/** Why something cannot be bought: null | 'owned' | 'tier' | 'requires' | 'rep' | 'money'. */
export function blockedBy(career, id) {
  const entry = CATALOG_BY_ID[id];
  if (!entry || career.owned.includes(id)) return "owned";
  if (entry.tier > career.tier) return "tier";
  if (!entry.requires.every(need => career.owned.includes(need))) return "requires";
  if (entry.effect.airline && airlineNeedsCargo(entry.effect.airline) && !career.owned.some(oid => CATALOG_BY_ID[oid]?.effect.stand && STAND_BY_ID[CATALOG_BY_ID[oid].effect.stand]?.kind === "cargo")) return "requires";
  if (entry.rep > career.rep + 1e-9) return "rep";
  return career.money < entry.price ? "money" : null;
}
/** Returns a new career, or the same one when the purchase is not possible. */
export function buy(career, id) {
  if (blockedBy(career, id)) return career;
  const { effect, price } = CATALOG_BY_ID[id];
  const next = { ...career, money: career.money - price, owned: [...career.owned, id] };
  if (effect.tier) next.tier = effect.tier;
  if (effect.airline) next.contracts = { ...career.contracts, [effect.airline]: { level: 1, n: 0 } };
  return next;
}

const REP_STEP = [0, 0.03, 0.1, 0.16];              // a weak day is slow, never a step back
/** Career after a finished day. `unlocks` lists airlines that now bring bigger planes. */
export function applyReport(career, report) {
  const next = {
    ...career, day: career.day + 1, money: career.money + report.money, tb: career.tb + report.money, best: Math.max(career.best, report.points),
    rep: Math.round(Math.max(1, Math.min(5, career.rep + REP_STEP[report.stars])) * 100) / 100,
    landings: career.landings + report.flown, flights: career.flights + report.flights, pax: career.pax + report.pax, contracts: { ...career.contracts },
  };
  const unlocks = [], contractRewards = [];
  let bonusMoney = 0;
  for (const [id, done] of Object.entries(report.airlines ?? {})) {
    const contract = career.contracts[id];
    if (!contract || isMastered(id, contract)) continue;
    const wish = WISHES[id]?.[contract.level - 1];
    if (!wish) continue;
    const gain = done[wish.kind] ?? 0;
    const n = contract.n + gain;
    if (n >= wish.n) {
      if (contract.level < 3) next.contracts[id] = { level: contract.level + 1, n: 0 };
      else next.contracts[id] = { level: 3, n: wish.n };
      bonusMoney += wish.reward.money;
      unlocks.push(id);
      contractRewards.push({ id, level: contract.level, mastered: contract.level === 3, ...wish.reward });
    } else {
      next.contracts[id] = { level: contract.level, n };
    }
  }
  if (bonusMoney > 0) { next.money += bonusMoney; next.tb += bonusMoney; }
  next.lessons = [...new Set([...knownLessons(career), ...(report.lessons ?? [])])];
  if (report.theme?.id) next.lastTheme = report.theme.id;
  if (career.tier >= MAX_TIER && report.endless) {
    const es = endlessStateOf(career);
    next.endless = report.endless.met
      ? { ...es, level: es.level + 1, cleared: es.cleared + 1 }
      : es;
  }
  return { career: next, unlocks, contractRewards };
}

// ---- the day of the week: the same airport for everybody ----
const WEEK_OWNED = ["tier:2", "tier:3", "tier:4", "stand:V27", "stand:V13", "stand:V11", "stand:V34", "stand:V32", "stand:A8", "stand:A6", "stand:A10", "stand:Z4", "stand:Z3",
  "bags:1", "bags:2", "fuel:1", "fuel:2", "stairs:1", "bus:1", "catering:1", "tug:1", "lights", "terminal:1"];
export const weekCareer = () => ({ ...newCareer(), tier: 4, day: 100, rep: 3, owned: WEEK_OWNED,
  contracts: { gutland: { level: 3, n: 0 }, minett: { level: 2, n: 0 }, sonn: { level: 2, n: 0 }, musel: { level: 1, n: 0 }, kueb: { level: 1, n: 0 } } });
/** Number of the ISO week, from UTC milliseconds: the seed of the day of the week. Changes on Monday 00:00 UTC. */
export const weekSeed = ms => Math.floor((ms / 86400000 + 3) / 7);
