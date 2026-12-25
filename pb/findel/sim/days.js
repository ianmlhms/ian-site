// The first four days of a career: short, written by hand, one new thing each (notes: NOTES-hands-sim.md).
import { AIRLINES, TYPES } from "./types.js";
import { clockAt } from "./schedule.js";

export const SCRIPT_DAYS = 4;
const DAY_MINUTES = 720;                 // a short day runs from 06:00 to about 18:00, so it never ends in the dark

// arr: latest touchdown in seconds (null = slept here), dep: planned departure (null = stays), cue: n-th push-back that calls it in earlier.
const DAYS = [
  { seconds: 200, rows: [
    { type: "regio", arr: 30, dep: 100, prefer: "V12" },
    { type: "regio", arr: 72, dep: null, prefer: "V31" },
    { type: "regio", arr: 175, dep: null, cue: 1 },
  ] },
  { seconds: 230, rows: [
    { type: "prop", arr: null, dep: 55, stand: "V10" },
    { type: "prop", arr: 75, dep: 130, cue: 1, prefer: "V31" },
    { type: "prop", arr: 120, dep: null, prefer: "V12" },
    { type: "regio", arr: 170, dep: null, cue: 2, prefer: "V29" },
    { type: "prop", arr: 215, dep: null },
  ] },
  { seconds: 240, tugs: 1, rows: [
    { type: "prop", arr: null, dep: 60, stand: "V10" },
    { type: "prop", arr: null, dep: 60, stand: "V12" },
    { type: "prop", arr: 40, dep: null, prefer: "V29" },
    { type: "prop", arr: 100, dep: 160, cue: 1, prefer: "V31" },
    { type: "regio", arr: 165, dep: null, cue: 3 },
    { type: "prop", arr: 210, dep: null },
  ] },
  { seconds: 260, rows: [
    { type: "prop", arr: null, dep: 150, stand: "V10" },
    { type: "prop", arr: 40, dep: 105 },
    { type: "narrow", arr: 90, dep: 170 },
    { type: "prop", arr: 140, dep: null, cue: 1 },
    { type: "narrow", arr: 185, dep: null, cue: 3 },
    { type: "prop", arr: 215, dep: null },
  ] },
];

export function scriptDay(day) {
  const script = DAYS[day - 1];
  if (!script) return null;
  const rate = DAY_MINUTES / script.seconds, routes = AIRLINES.gutland.routes;
  const rows = script.rows.map(({ type, arr, dep, stand = null, cue = 0, prefer = null }, i) => ({
    flight: `GU ${day}${String(i + 1).padStart(2, "0")}`, airline: "gutland", type, size: TYPES[type].size,
    from: arr === null ? "Lëtzebuerg" : routes[(day + i) % routes.length], to: dep === null ? "Lëtzebuerg" : routes[(day + i + 2) % routes.length],
    arrAt: arr, depAt: dep, arr: arr === null ? null : Math.round(clockAt(arr, rate)), dep: dep === null ? null : Math.round(clockAt(dep, rate)),
    stand, status: "planned", cue, prefer,
  }));
  return { rows, rate, tugs: script.tugs ?? null };
}

/** The n-th push-back of the day calls in the arrivals waiting for it. They never come later than written down. */
export function cueArrivals(S, pushes, pushedBack) {
  // Touchdown this long after the push-back, so that the arrival and the departure meet at the runway.
  const lead = pushedBack ? 62 : 50;
  for (const row of S.rows) {
    if (row.cue !== pushes || row.plane || row.arrAt <= S.t + lead) continue;
    row.arrAt = S.t + lead;
    row.arr = Math.round(clockAt(row.arrAt, S.clockRate));
  }
}
