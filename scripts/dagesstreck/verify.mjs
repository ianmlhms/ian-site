// Drives the runs of the board again: node scripts/dagesstreck/verify.mjs rows.json      rows: [{ "day", "value", "log" }, ...]
// Prints every row whose log does not give its time. Exit code 1 when there is one.
import { readFileSync } from 'node:fs';
import { trackOf } from '../../pb/dagesstreck/day.js';
import { replay, unpackLog } from '../../pb/dagesstreck/race.js';

const tracks = new Map();
/** The time a log really gives, or 0. */
export function trueTime(day, text) {
  if (!tracks.has(day)) tracks.set(day, trackOf(day).track);
  const log = unpackLog(text), r = log && replay(tracks.get(day), log);
  return r && r.done ? r.ms : 0;
}
if (process.argv[1].endsWith('verify.mjs')) {
  let bad = 0; const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const { day, value, log, ...who } of rows) { const ms = trueTime(day, log); if (ms !== value) { bad++; console.log('FALSE', day, `says ${value}, drives ${ms || 'no finish'}`, JSON.stringify(who)); } }
  console.log(`${rows.length} runs, ${bad} false`); process.exit(bad ? 1 : 0);
}
