// 12 clearly different seeded "day of the week" scenarios on the fixed fair airport (DESIGN 2.4).
// Pure IDs + parameters (no player text strings), zero weather influence. Same weekSeed = exact same day for everybody.

/** 12 distinct weekly templates varying runway direction, traffic wave shape, fleet mix, specials and day theme. */
export const WEEKS = Object.freeze([
  {
    id: "sunriseWave", dir: "24", theme: "morningRush", specials: false,
    schedule: { flights: 11, night: 4, nightGap: 38, wave: [0.74, 0.86, 1.14, 1.16, 1.1] },
  },
  {
    id: "eastWindRunway", dir: "06", theme: "precisionDay", specials: false,
    schedule: { flights: 10, night: 2, wave: [0.96, 1.02, 0.98, 1.02, 1.0] },
  },
  {
    id: "cargoConvoy", dir: "24", theme: "cargoDay", specials: false,
    schedule: { flights: 10, night: 2, cargoBoost: 6.0, wave: [0.92, 1.04, 0.96, 1.04, 0.98] },
  },
  {
    id: "regionalHop", dir: "06", theme: "smallPlanes", specials: false,
    schedule: { flights: 14, night: 1, sizeBoost: { S: 5.0 }, wave: [0.92, 0.96, 1.0, 0.96, 1.02] },
  },
  {
    id: "holidayPeak", dir: "24", theme: "holidayRush", specials: false,
    schedule: { flights: 13, night: 2, airlineBoost: { sonn: 3.5 }, wave: [0.8, 0.94, 1.14, 0.86, 1.16] },
  },
  {
    id: "twilightHub", dir: "06", theme: "nightShift", specials: false,
    schedule: { flights: 10, night: 4, nightGap: 38, wave: [1.14, 1.08, 1.0, 0.88, 0.84] },
  },
  {
    id: "matchDay", dir: "24", theme: "footballDay", specials: false,
    schedule: { flights: 12, night: 2, airlineBoost: { minett: 2.4, musel: 2.4 }, wave: [0.76, 1.24, 1.2, 0.76, 1.04] },
  },
  {
    id: "gutlandJubilee", dir: "06", theme: "anniversary", specials: false,
    airline: "gutland",
    schedule: { flights: 12, night: 2, airlineBoost: { gutland: 4.0 }, guaranteeAirline: "gutland", wave: [0.9, 1.02, 0.96, 1.04, 0.98] },
  },
  {
    id: "vipSummit", dir: "24", theme: "vipDay", specials: true,
    schedule: { flights: 11, night: 2, preferSpecial: "bizjet", airlineBoost: { musel: 2.6, gutland: 1.8 }, wave: [0.92, 0.98, 1.06, 0.98, 1.02] },
  },
  {
    id: "airshowDay", dir: "06", theme: "openDay", specials: true,
    schedule: { flights: 12, night: 2, preferSpecial: "oldie", wave: [0.94, 0.96, 1.02, 0.98, 1.02] },
  },
  {
    id: "middayCrunch", dir: "24", theme: "expressTurn", specials: false,
    schedule: { flights: 13, night: 1, wave: [1.12, 0.8, 0.82, 1.14, 1.12] },
  },
  {
    id: "fullThrottle", dir: "06", theme: "precisionDay", specials: false,
    schedule: { flights: 14, night: 3, nightGap: 40, cargoBoost: 2.5, wave: [0.9, 0.96, 0.96, 0.96, 0.98] },
  },
].map((w, index) => Object.freeze({ ...w, index })));

export const WEEK_BY_ID = Object.freeze(Object.fromEntries(WEEKS.map(w => [w.id, w])));

/** Picks the deterministic weekly scenario for an ISO `weekSeed`. Any 12 consecutive weeks cover all 12 distinct templates. */
export function weekSpec(seed) {
  const n = Math.floor(Number(seed) || 0);
  const len = WEEKS.length;
  const idx = ((n % len) + len) % len;
  const def = WEEKS[idx];
  return { ...def, seed: n, params: { dir: def.dir, flights: def.schedule.flights, night: def.schedule.night, ...(def.airline ? { airline: def.airline } : null) } };
}
