// The growing airport between the days: what you own, what you can buy, contracts, reputation. Pure functions, new objects.
import { STANDS } from "../airport.js";
import { AIRLINES, TYPES } from "./types.js";
export { AIRLINES, TYPES };

const START_STANDS = STANDS.filter(stand => stand.price === 0).map(stand => stand.id);

export const newCareer = () => ({
  v: 1, tb: 0, day: 1, tier: 1, money: 0, earned: 0, rep: 1, owned: [], contracts: { gutland: { level: 1, ok: 0 } },
  best: 0, days: 0, landings: 0, seed: 2412,
});

const item = (id, kind, tier, price, effect, requires = []) => ({ id, kind, tier, price, requires, effect });
export const CATALOG = [
  ...STANDS.filter(stand => stand.price > 0).map(stand => item(`stand:${stand.id}`, "stand", stand.tier, stand.price, { stand: stand.id })),
];
export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map(entry => [entry.id, entry]));

/** Everything the sim needs to know about the airport. */
export function kitOf(career) {
  const owned = career.owned.map(id => CATALOG_BY_ID[id]).filter(Boolean);
  return {
    tier: career.tier,
    stands: [...START_STANDS, ...owned.filter(entry => entry.effect.stand).map(entry => entry.effect.stand)],
    airlines: Object.entries(career.contracts).map(([id, { level }]) => ({ id, level })),
    vehicles: { stairs: 2, bags: 2, fuel: 1, catering: 1, bus: 1, tug: 2, "belt@cargo": 1, "fuel@cargo": 1, "tug@cargo": 1 },
    speed: 1, drive: 1, boarding: 1,
    staff: { apron: 0, dispatch: 0, tower: 0 },
    pay: 1, patience: 1,
  };
}
export const canBuy = (career, id) => {
  const entry = CATALOG_BY_ID[id];
  return !!entry && !career.owned.includes(id) && entry.tier <= career.tier && career.money >= entry.price && entry.requires.every(need => career.owned.includes(need));
};
/** Returns a new career, or the same one when the purchase is not possible. */
export function buy(career, id) {
  if (!canBuy(career, id)) return career;
  return { ...career, money: career.money - CATALOG_BY_ID[id].price, owned: [...career.owned, id] };
}
