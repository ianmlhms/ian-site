// Makes the flight list of one day: waves over the day, only planes the airport can really park, seeded.
import { STAND_BY_ID, fits, SIZES } from "../airport.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";

export const OPEN = 360, CLOSE = 1380, MIN_PER_S = 1.7;   // clock minutes; one play second is 1.7 minutes
export const DAY_SECONDS = (CLOSE - OPEN) / MIN_PER_S;
export const clockAt = t => OPEN + t * MIN_PER_S;

/** Seconds between touchdown and a finished turnaround when nobody dawdles. */
const TURN = { S: 125, M: 140, L: 170, XL: 185 };
const CARGO_TAXI = 20, SLACK = 30;
const LAST_ARRIVAL = DAY_SECONDS - 70;
/** Turnarounds per day by tier, and how many planes stay over night. */
export const VOLUME = [null, { flights: 6, night: 0 }, { flights: 8, night: 1 }, { flights: 9, night: 2 }, { flights: 10, night: 3 }, { flights: 11, night: 4 }, { flights: 12, night: 5 }];
const WAVES = [0.75, 1.35, 0.9, 1.3, 0.8];                 // gap factors over the day: small = busy

export const turnTime = type => TURN[TYPES[type].size] + (isCargo(type) ? CARGO_TAXI : 0);

export function makeSchedule(rng, kit, { flights, night = 0, first = 20, gap = null }) {
  const rows = [], busy = [];                              // busy: { stand, from, to }
  const used = new Set();
  const flightNumber = airline => {
    let text;
    do text = `${AIRLINES[airline].code} ${rng.int(101, 989)}`; while (used.has(text));
    used.add(text);
    return text;
  };
  const freeStand = (type, from, to) => {
    const size = TYPES[type].size, kind = isCargo(type) ? "cargo" : "pax";
    return kit.stands.map(id => STAND_BY_ID[id])
      .filter(s => s.kind === kind && fits(size, s.size) && !busy.some(b => b.stand === s.id && b.from < to && b.to > from))
      .sort((a, b) => SIZES[a.size].rank - SIZES[b.size].rank)[0];
  };
  const choices = kit.airlines.flatMap(({ id, level }) => AIRLINES[id].ladder[level - 1].map(type => [{ airline: id, type }, (isCargo(type) ? 0.7 : 1) * (1 + level * 0.15)]))
    .filter(([{ type }]) => kit.stands.some(id => STAND_BY_ID[id].kind === (isCargo(type) ? "cargo" : "pax") && fits(TYPES[type].size, STAND_BY_ID[id].size)));
  const add = (choice, arrAt, depAt, stand = null) => {
    const { airline, type } = choice, away = () => rng.pick(AIRLINES[airline].routes);
    rows.push({ flight: flightNumber(airline), airline, type, size: TYPES[type].size, from: arrAt === null ? "Lëtzebuerg" : away(), to: depAt === null ? "Lëtzebuerg" : away(),
      arrAt, depAt, arr: arrAt === null ? null : Math.round(clockAt(arrAt)), dep: depAt === null ? null : Math.round(clockAt(depAt)), stand, status: "planned" });
  };

  for (let i = 0; i < night; i++) {
    const choice = rng.weighted(choices), stand = freeStand(choice.type, 0, 60 + i * 30);
    if (!stand) continue;
    const depAt = 16 + i * 30;
    busy.push({ stand: stand.id, from: 0, to: depAt + 25 });
    add(choice, null, depAt, stand.id);
  }
  const arrivals = flights, spacing = gap ?? (LAST_ARRIVAL - first) / arrivals;
  let at = first + (night ? 14 : 0);
  for (let i = 0; i < arrivals; i++) {
    const over = i >= arrivals - night;
    let placed = false;
    for (let shift = 0; shift < 240 && !placed; shift += 8) {
      for (let attempt = 0; attempt < 4 && !placed; attempt++) {
        const choice = rng.weighted(choices), arrAt = at + shift;
        const depAt = over ? null : arrAt + turnTime(choice.type) + SLACK, until = depAt === null ? 1e9 : depAt + 28;
        const stand = freeStand(choice.type, arrAt - 10, until);
        if (!stand || arrAt > LAST_ARRIVAL + 20) continue;
        busy.push({ stand: stand.id, from: arrAt - 10, to: until });
        add(choice, arrAt, depAt);
        at = arrAt; placed = true;
      }
    }
    const wave = WAVES[Math.min(WAVES.length - 1, Math.floor(at / DAY_SECONDS * WAVES.length))];
    at += Math.max(27, spacing * wave * rng.range(0.85, 1.15));
  }
  return rows;
}
