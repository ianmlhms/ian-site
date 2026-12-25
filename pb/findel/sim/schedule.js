// Makes the flight list of one day: waves over the day, only planes the airport can really park, seeded.
import { STAND_BY_ID, fits, SIZES } from "../airport.js";
import { AIRLINES, TYPES, isCargo } from "./types.js";

export const OPEN = 360, CLOSE = 1380, MIN_PER_S = 1.7;   // clock minutes; one play second is 1.7 minutes
export const DAY_SECONDS = (CLOSE - OPEN) / MIN_PER_S;
export const clockAt = t => OPEN + t * MIN_PER_S;

/** Seconds between touchdown and a finished turnaround when nobody dawdles. */
const TURN = { S: 106, M: 128, L: 165, XL: 190 };
const CARGO_TAXI = 20, SLACK = 28;
const LANDING = { S: 18, M: 22, L: 24, XL: 25 }, COMMIT = 6, TAKEOFF = { S: 18, M: 20, L: 24, XL: 25 }, TAXI_OUT = 46, RUNWAY_MARGIN = 2;   // runway seconds
const MIN_GAP = 24, LAST_ARRIVAL = DAY_SECONDS - 75;
const EARLY = 28, LEAVE = 45;                                // a stand is taken from the approach on and until the plane has rolled away
const PER_STAND = 2;                                       // arrivals a stand can take in a day without a queue
const LAST_PUSH = DAY_SECONDS - 25;                        // who would leave later stays over night
/** Arrivals per day by tier, and planes that slept here and leave in the morning. */
export const VOLUME = [null, { flights: 10, night: 1 }, { flights: 11, night: 2 }, { flights: 11, night: 3 }, { flights: 11, night: 4 }, { flights: 12, night: 5 }, { flights: 12, night: 6 }];
const WAVES = [0.75, 1.35, 0.9, 1.3, 0.8];                 // gap factors over the day: small = busy

export const turnTime = type => TURN[TYPES[type].size] + (isCargo(type) ? CARGO_TAXI : 0);

export function makeSchedule(rng, kit, { flights: wanted, night = 0, nightAt = 14, first = 34, gap = null, stays = true }) {
  const flights = Math.min(wanted, PER_STAND * kit.stands.length), rows = [], busy = [], runway = [];                 // busy: { stand, from, to }, runway: [from, to]
  const runwayFree = (from, to) => runway.every(([a, b]) => to <= a || from >= b);
  /** Earliest push time from `at` on that finds a free take-off slot. */
  const pushTime = (type, at) => {
    const out = TAXI_OUT + (isCargo(type) ? 8 : 0), run = TAKEOFF[TYPES[type].size];
    while (!runwayFree(at + out - RUNWAY_MARGIN, at + out + run)) at += 3;
    runway.push([at + out, at + out + run]);
    return at;
  };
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
    const depAt = pushTime(choice.type, nightAt + i * 22);
    busy.push({ stand: stand.id, from: 0, to: depAt + LEAVE });
    add(choice, null, depAt, stand.id);
  }
  // Planned touchdown times: waves over the day, a little chance.
  const weight = i => WAVES[Math.min(WAVES.length - 1, Math.floor(i / flights * WAVES.length))] * rng.range(0.8, 1.2);
  const weights = Array.from({ length: flights }, (_, i) => i ? weight(i) : 0), total = weights.reduce((a, b) => a + b, 0);
  let planned = first, at = first;
  for (let i = 0; i < flights; i++) {
    planned += gap ? (i ? gap : 0) : weights[i] / total * (LAST_ARRIVAL - first);
    at = Math.max(planned, i ? at + MIN_GAP : 0);
    let placed = false;
    for (let shift = 0; shift < 120 && !placed; shift += 4) {
      for (let attempt = 0; attempt < 4 && !placed; attempt++) {
        const choice = rng.weighted(choices), arrAt = at + shift, slot = [arrAt - COMMIT, arrAt + LANDING[TYPES[choice.type].size]];
        if (!runwayFree(...slot)) continue;
        const push = arrAt + turnTime(choice.type) + SLACK, over = stays && push > LAST_PUSH, until = over ? 1e9 : push + LEAVE + 15;
        const stand = freeStand(choice.type, arrAt - EARLY, until);
        if (!stand || arrAt > LAST_ARRIVAL + 20) continue;
        runway.push(slot);
        const depAt = over ? null : pushTime(choice.type, push);
        busy.push({ stand: stand.id, from: arrAt - EARLY, to: over ? 1e9 : depAt + LEAVE });
        add(choice, arrAt, depAt);
        at = arrAt; placed = true;
      }
    }
  }
  return rows;
}
