// Guided growing (first five evenings): what the shop shows, what to buy first and what a purchase does. Pure.
import { CATALOG_BY_ID, blockedBy, buy, kitOf } from "./career.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";
import { FEE } from "./score.js";
import { VOLUME } from "./schedule.js";

const GROUPS = ["vehicles", "stands", "staff", "airlines", "buildings"];
/** Evening by evening: the card group that is new, what to buy first and why. */
const EVENINGS = [
  { buy: ["fuel:1", "bags:1"], reason: "fasterReady" },
  { buy: ["stand:V27", "stand:V13"], reason: "moreStands" },
  { buy: ["dispatch:1"], reason: "sendsVehicles" },
  { buy: ["airline:eislek"], reason: "newAirline" },
  { buy: ["gardens", "floodlights"], reason: "looks" },
];
export const FIRST_PAY = 4500;                // day 1 pays at least the first fuel truck

/** Which shop group a catalog entry belongs to. */
export const groupOf = id => ({ vehicle: "vehicles", stand: "stands", staff: "staff", airline: "airlines" })[CATALOG_BY_ID[id]?.kind] ?? "buildings";

export function introOf(career) {
  const evening = career.day - 1, step = EVENINGS[evening - 1];
  if (!step) return { evening: 0, show: evening > 0 ? [...GROUPS] : [], buyFirst: null, reason: null };
  const buyFirst = step.buy.find(id => [null, "money"].includes(blockedBy(career, id))) ?? null;
  return { evening, show: GROUPS.slice(0, evening), buyFirst, reason: buyFirst ? step.reason : null };
}

// ---- what a purchase does ----
const DRIVE = 9, ASKED_AFTER = 12, STAFF_AFTER = [ASKED_AFTER, 6, 3.5, 2];   // seconds, as in desk.js
const GUEST_WORTH = 0.7, NIGHT_SHARE = 0.75;                                 // not every flight also leaves the same day

/** Seconds to get a small jet ready when every passenger stand is taken. */
function turnSeconds(kit) {
  const stands = kit.stands.filter(id => !id.startsWith("Z")).length, plane = TYPES.regio;
  let worst = plane.people * kit.boarding;
  for (const [kind, seconds] of Object.entries(plane.needs)) {
    const count = kit.vehicles[kind] ?? 0;
    if (count) worst = Math.max(worst, Math.max(1, stands / count) * (DRIVE / kit.drive + seconds / kit.speed));
  }
  return Math.round(worst);
}
function planesPerDay(kit) { return Math.min(16, VOLUME[kit.tier].flights, 2 * kit.stands.length); }
/** About what a good day pays: all flights times the mean fee of who comes. */
function eurosPerDay(kit) {
  let sum = 0, weight = 0;
  const cargoStands = kit.stands.some(id => id.startsWith("Z"));
  for (const { id, level } of kit.airlines) for (const type of AIRLINES[id].ladder[level - 1]) {
    if (isCargo(type) && !cargoStands) continue;
    const share = 2 / AIRLINES[id].ladder[level - 1].length;                  // a contract flies more often than a visitor
    sum += FEE[type] * (1 + (kit.airlinePay[id] ?? 0)) * share; weight += share;
  }
  const guests = Math.max(0, 5 - kit.airlines.length);
  sum += (FEE.prop + FEE.regio) / 2 * GUEST_WORTH * guests * 0.6; weight += guests * 0.6;
  const flights = planesPerDay(kit) * NIGHT_SHARE * sum / weight * kit.pay;
  return Math.round((flights * 1.24 + 200 * kit.tier) / 100) * 100;
}
const numbers = career => {
  const kit = kitOf(career), staff = kit.staff.apron + kit.staff.dispatch + kit.staff.tower;
  return { turnSeconds: turnSeconds(kit), stands: kit.stands.length, planes: planesPerDay(kit), euros: eurosPerDay(kit), answerSeconds: STAFF_AFTER[Math.min(3, staff)] };
};
const MAIN = { vehicle: "turnSeconds", stand: "planes", staff: "answerSeconds", tier: "planes" };

/** { id, main, before, after }: the numbers without and with it; `main` names the one to show. Null = no such thing. */
export function effectOf(career, itemId) {
  const entry = CATALOG_BY_ID[itemId];
  if (!entry) return null;
  const without = { ...career, owned: career.owned.filter(id => id !== itemId) };
  if (entry.effect.airline) {
    const { [entry.effect.airline]: gone, ...rest } = without.contracts;
    without.contracts = rest;
  }
  const rich = { ...without, money: Infinity, rep: 5, tier: Math.max(without.tier, entry.tier), owned: [...new Set([...without.owned, ...entry.requires])] };
  const before = numbers(rich), after = numbers(buy(rich, itemId));
  let main = MAIN[entry.kind] ?? "euros";
  if (before[main] === after[main]) main = Object.keys(after).find(key => after[key] !== before[key]) ?? main;
  return { id: itemId, main, before, after };
}

/** Days of play until this much money is there, at about the present pace. 0 = now. */
export function daysUntil(career, price) {
  return price <= career.money ? 0 : Math.ceil((price - career.money) / eurosPerDay(kitOf(career)));
}
