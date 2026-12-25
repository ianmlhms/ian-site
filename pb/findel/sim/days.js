// The first four days of a career: short, written by hand, one new thing each (notes: NOTES-hands-sim.md).
import { AIRLINES, TYPES } from "./types.js";
import { clockAt, eveningClock } from "./schedule.js";
import { giveCities } from "./mix.js";

export const SCRIPT_DAYS = 4;
const DAY_MINUTES = 970;                 // 06:00 to about 22:10: every day sees the sunset, `seconds` is how long it usually takes

// arr: latest touchdown in seconds (null = slept here), dep: planned departure (null = stays), cue: n-th push-back that calls it in earlier.
// Every flight has its own airline or type and its own city, so that nobody mixes two up.
const DAYS = [
  { seconds: 185, rows: [
    { airline: "gutland", type: "prop", city: "Paräis", arr: 30, dep: 100, prefer: "V12" },
    { airline: "eislek", type: "regio", city: "Wien", arr: 50, dep: null, prefer: "V31" },
    { airline: "sonn", type: "regio", city: "Palma", arr: 175, dep: null, cue: 1, lead: 58 },
  ] },
  { seconds: 230, rows: [
    { airline: "gutland", type: "prop", city: "Genf", arr: null, dep: 55, stand: "V10" },
    { airline: "minett", type: "regio", city: "Porto", arr: 75, dep: 130, cue: 1, prefer: "V31" },
    { airline: "musel", type: "prop", city: "London", arr: 140, dep: null, prefer: "V12" },
    { airline: "gutland", type: "prop", city: "Frankfurt", arr: 150, dep: null, cue: 2, prefer: "V29" },
    { airline: "eislek", type: "prop", city: "Berlin", arr: 215, dep: null },
  ] },
  { seconds: 240, tugs: 1, rows: [
    { airline: "gutland", type: "prop", city: "Amsterdam", arr: null, dep: 60, stand: "V10" },
    { airline: "eislek", type: "regio", city: "Kopenhagen", arr: null, dep: 60, stand: "V12" },
    { airline: "sonn", type: "prop", city: "Faro", arr: 45, dep: null, prefer: "V29" },
    { airline: "musel", type: "regio", city: "Dublin", arr: 100, dep: 160, cue: 1, prefer: "V31" },
    { airline: "gutland", type: "prop", city: "München", arr: 145, dep: null, cue: 3 },
    { airline: "minett", type: "prop", city: "Nice", arr: 210, dep: null },
  ] },
  { seconds: 260, rows: [
    { airline: "gutland", type: "prop", city: "Bréissel", arr: null, dep: 150, stand: "V10" },
    { airline: "eislek", type: "prop", city: "Prag", arr: 40, dep: 105 },
    { airline: "sonn", type: "regio", city: "Kreta", arr: 90, dep: 170 },
    { airline: "gutland", type: "prop", city: "Hamburg", arr: 140, dep: null, cue: 1 },
    { airline: "minett", type: "regio", city: "Barcelona", arr: 190, dep: null, cue: 3 },
    { airline: "musel", type: "prop", city: "Madrid", arr: 225, dep: null },
  ] },
];

export function scriptDay(day, kit) {
  const script = DAYS[day - 1];
  if (!script) return null;
  const rate = DAY_MINUTES / script.seconds;
  const rows = script.rows.map(({ airline, type, city, arr, dep, stand = null, cue = 0, lead = null, prefer = null }, i) => ({
    flight: `${AIRLINES[airline].code} ${day}${String(i + 1).padStart(2, "0")}`, airline, type, size: TYPES[type].size, city,
    guest: !kit.airlines.some(a => a.id === airline), arrAt: arr, depAt: dep, arr: arr === null ? null : Math.round(eveningClock(clockAt(arr, rate))), dep: dep === null ? null : Math.round(eveningClock(clockAt(dep, rate))),
    stand, status: "planned", cue, lead, prefer,
  }));
  giveCities({ pick: list => list[0], next: () => 0 }, rows);                // written down: everybody flies back home
  return { rows, rate, tugs: script.tugs ?? null };
}

/** The n-th push-back of the day calls in the arrivals waiting for it. They never come later than written down. */
export function cueArrivals(S, pushes, pushedBack) {
  // Touchdown this long after the push-back, so that the arrival and the departure meet at the runway.
  const usual = pushedBack ? 62 : 50;
  for (const row of S.rows) {
    const lead = row.lead ?? usual;
    if (row.cue !== pushes || row.plane || row.arrAt <= S.t + lead) continue;
    row.arrAt = S.t + lead;
    row.arr = Math.round(eveningClock(clockAt(row.arrAt, S.clockRate)));
  }
}
