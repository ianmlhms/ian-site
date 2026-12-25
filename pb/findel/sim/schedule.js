// Makes the flight list of one day: waves over the day, only planes the airport can really park, seeded.
import { STAND_BY_ID, fits, SIZES } from "../airport.js";
import { AIRLINES, TYPES, SPECIAL_TYPES, isCargo } from "./types.js";

export const OPEN = 360, CLOSE = 1380, MIN_PER_S = 1.7;   // clock minutes; one play second is 1.7 minutes
export const DAY_SECONDS = (CLOSE - OPEN) / MIN_PER_S;
export const clockAt = (t, rate = MIN_PER_S) => OPEN + t * rate;
const EVENING = 1320, LATEST = 1380;     // from 22:00 the evening slows down and never passes 23:00, however long a day gets
export const eveningClock = minute => minute <= EVENING ? minute : LATEST - (LATEST - EVENING) * Math.exp((EVENING - minute) / (LATEST - EVENING));

/** Seconds between touchdown and a finished turnaround when nobody dawdles. */
const TURN = { S: 122, M: 136, L: 185, XL: 215 };
const CARGO_TAXI = 52, SLACK = 28;
const LANDING = { S: 18, M: 20, L: 21, XL: 22 }, COMMIT = 5, TAKEOFF = { S: 17, M: 19, L: 22, XL: 23 }, TAXI_OUT = 46, RUNWAY_MARGIN = 2;   // runway seconds
const MIN_GAP = 29, LAST_ARRIVAL = DAY_SECONDS - 55;
const EARLY = 28, LEAVE = 45;                                // a stand is taken from the approach on and until the plane has rolled away
const PER_STAND = 2;                                       // arrivals a stand can take in a day without a queue
const LAST_PUSH = DAY_SECONDS - 25;                        // who would leave later stays over night
/** Arrivals per day by tier, and planes that slept here and leave in the morning. */
export const VOLUME = [null, { flights: 10, night: 1 }, { flights: 11, night: 2 }, { flights: 12, night: 2 }, { flights: 13, night: 3 }, { flights: 14, night: 3 }, { flights: 15, night: 4 }];
const WAVES = [0.92, 1.08, 0.96, 1.08, 0.94];              // gap factors over the day: gentle rhythm without long dead stretches

export const turnTime = type => TURN[TYPES[type].size] + (isCargo(type) ? CARGO_TAXI : 0);

export function makeSchedule(rng, kit, { flights: wanted, night = 0, nightAt = 12, nightGap = 44, first = 28, gap = null, minGap = MIN_GAP, even = false, stays = true, specials = false, theme = null }) {
  const mod = theme?.schedule ?? null;
  const maxFlights = Math.min(16, PER_STAND * kit.stands.length);
  const flights = Math.min(wanted + (mod?.extraFlights ?? 0), maxFlights);
  const totalNight = Math.min(night + (mod?.extraNight ?? 0), Math.max(0, kit.stands.length - 2));
  const waveShape = mod?.wave ?? WAVES;
  const rows = [], busy = [], runway = [];                 // busy: { stand, from, to }, runway: [from, to]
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
  const choices = kit.airlines.flatMap(({ id, level }) => AIRLINES[id].ladder[Math.min(level, AIRLINES[id].ladder.length) - 1].map(type => {
    let w = (isCargo(type) ? 0.7 : 1) * (1 + level * 0.15);
    if (mod?.airlineBoost?.[id]) w *= mod.airlineBoost[id];
    if (mod?.sizeBoost?.[TYPES[type].size]) w *= mod.sizeBoost[TYPES[type].size];
    if (mod?.cargoBoost && isCargo(type)) w *= mod.cargoBoost;
    return [{ airline: id, type }, w];
  }))
    .filter(([{ type }]) => kit.stands.some(id => STAND_BY_ID[id].kind === (isCargo(type) ? "cargo" : "pax") && fits(TYPES[type].size, STAND_BY_ID[id].size)));
  const add = (choice, arrAt, depAt, stand = null) => {
    const { airline, type } = choice, away = () => rng.pick(AIRLINES[airline].routes);
    rows.push({ flight: flightNumber(airline), airline, type, size: TYPES[type].size, from: arrAt === null ? "Lëtzebuerg" : away(), to: depAt === null ? "Lëtzebuerg" : away(),
      arrAt, depAt, arr: arrAt === null ? null : Math.round(clockAt(arrAt)), dep: depAt === null ? null : Math.round(clockAt(depAt)), stand, status: "planned", guest: false });
  };

  for (let i = 0; i < totalNight; i++) {
    const choice = rng.weighted(choices), stand = freeStand(choice.type, 0, 60 + i * nightGap);
    if (!stand) continue;
    const depAt = pushTime(choice.type, nightAt + i * nightGap);
    busy.push({ stand: stand.id, from: 0, to: depAt + LEAVE });
    add(choice, null, depAt, stand.id);
  }
  // Planned touchdown times: gently waved over the day so arrivals interleave with morning departures.
  const weight = i => (even ? 1 : waveShape[Math.min(waveShape.length - 1, Math.floor(i / flights * waveShape.length))]) * (even ? rng.range(0.95, 1.05) : rng.range(0.9, 1.1));
  const weights = Array.from({ length: flights }, (_, i) => i ? weight(i) : 0), total = weights.reduce((a, b) => a + b, 0) || 1;
  let planned = first, prevArr = -Infinity;
  const featuredChoices = mod?.guaranteeAirline ? choices.filter(([{ airline }]) => airline === mod.guaranteeAirline)
    : mod?.guaranteeCargo ? choices.filter(([{ type }]) => isCargo(type))
    : mod?.guaranteeHeavy ? choices.filter(([{ type }]) => TYPES[type].size === "L" || TYPES[type].size === "XL") : null;
  const featuredNeed = mod?.guaranteeAirline ? 3 : (mod?.guaranteeCargo ?? mod?.guaranteeHeavy ?? 0);
  let featuredPlaced = 0;
  for (let i = 0; i < flights; i++) {
    planned += gap ? (i ? gap : 0) : weights[i] / total * (LAST_ARRIVAL - first);
    const target = Math.max(planned, i ? prevArr + minGap : first);
    let placed = false;
    for (let step = 0; step <= 120 && !placed; step++) {
      const shift = step === 0 ? 0 : (step % 2 ? Math.ceil(step / 2) : -Math.floor(step / 2)) * 2;
      const arrAt = target + shift;
      if (arrAt < (i ? prevArr + minGap : 20) || arrAt > LAST_ARRIVAL + 20) continue;
      for (let attempt = 0; attempt < 4 && !placed; attempt++) {
        const pool = featuredChoices?.length && featuredPlaced < featuredNeed && i < flights - 2 && attempt === 0 ? featuredChoices : choices;
        const choice = rng.weighted(pool), slot = [arrAt - COMMIT, arrAt + LANDING[TYPES[choice.type].size]];
        if (!runwayFree(...slot)) continue;
        const push = arrAt + turnTime(choice.type) + SLACK, over = stays && push > LAST_PUSH, until = over ? 1e9 : push + LEAVE + 15;
        const stand = freeStand(choice.type, arrAt - EARLY, until);
        if (!stand) continue;
        runway.push(slot);
        const depAt = over ? null : pushTime(choice.type, push);
        busy.push({ stand: stand.id, from: arrAt - EARLY, to: over ? 1e9 : depAt + LEAVE });
        add(choice, arrAt, depAt);
        const matched = (mod?.guaranteeAirline && choice.airline === mod.guaranteeAirline) || (mod?.guaranteeCargo && isCargo(choice.type)) || (mod?.guaranteeHeavy && (TYPES[choice.type].size === "L" || TYPES[choice.type].size === "XL"));
        if (matched && !over) featuredPlaced++;
        prevArr = arrAt; placed = true;
      }
    }
  }
  if (specials && kit.tier >= 2 && stays) {
    const candidates = rows.filter(r => r.arrAt !== null && !isCargo(r.type) && (!mod?.guaranteeAirline || r.airline !== mod.guaranteeAirline));
    const count = candidates.length && (mod?.preferSpecial || rng.next() < 0.55) ? (kit.tier >= 4 && candidates.length > 2 && rng.next() < 0.25 ? 2 : 1) : 0;
    for (let k = 0; k < count; k++) {
      const idx = Math.floor(rng.next() * candidates.length);
      const row = candidates.splice(idx, 1)[0];
      const type = k === 0 && mod?.preferSpecial ? mod.preferSpecial : rng.pick(SPECIAL_TYPES);
      let num;
      do num = `LX ${rng.int(11, 98)}`; while (used.has(num));
      used.add(num);
      row.type = type; row.size = TYPES[type].size; row.flight = num; row.special = true;
    }
  }
  return rows;
}
