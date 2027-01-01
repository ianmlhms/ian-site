// The rows of dagesstreck_days as SQL: node scripts/dagesstreck/days.mjs <first day> [days]
import { GEN, dayAfter, dayOf, trackOf } from '../../pb/dagesstreck/day.js';

const FLOOR = 0.8;                     // of the gold driver: nobody is faster than that
const first = process.argv[2] || dayOf(), days = Number(process.argv[3] || 60), rows = [];
for (let i = 0; i < days; i++) { const d = dayAfter(first, i), t = trackOf(d); rows.push(`('${d}', ${GEN}, ${t.track.gates.length - 1}, ${Math.floor(t.medals.gold.ms * FLOOR)})`); }
console.log(`insert into public.dagesstreck_days(day, gen, gates, floor_ms) values\n${rows.join(',\n')}\non conflict (day) do update set gen = excluded.gen, gates = excluded.gates, floor_ms = excluded.floor_ms;`);
