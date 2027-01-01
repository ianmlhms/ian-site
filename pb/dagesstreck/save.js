/* What stays on the device: the best run of each day, the medals, and the settings. */
import { GEN, dayAfter, dayOf } from './day.js';
import { packLog, unpackLog } from './race.js';

const KEY = 'pb_dagesstreck', KEEP_RUNS = 8;                      // days whose run is kept as a ghost
const MEDAL = ['gold', 'silver', 'bronze'];

function read() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && typeof d.days === 'object' && d.days) return { days: d.days, set: d.set || {} }; } catch (error) { console.warn('[dagesstreck] the save could not be read', error); }
  return { days: {}, set: {} };
}
let data = read();
const write = (next) => { data = next; try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (error) { console.warn('[dagesstreck] could not save', error); } };

export const setting = (name, otherwise) => data.set[name] ?? otherwise;
export const setSetting = (name, value) => write({ ...data, set: { ...data.set, [name]: value } });

/** { ms, splits, medal, log } of a day, or null. A run of an older generation keeps its time but cannot be driven again. */
export function bestOf(day) {
  const d = data.days[day]; if (!d || !(d.ms > 0)) return null;
  return { ms: d.ms, splits: d.splits || [], medal: d.medal || null, log: d.log && d.gen === GEN ? unpackLog(d.log) : null };
}
/** Stores a finished run if it is the best of its day. */
export function keep(day, run, medal) {
  const old = data.days[day], onTime = day === dayOf() || (old && old.onTime) || false;
  const entry = !old || run.ms < old.ms ? { ms: run.ms, splits: run.splits, log: packLog(run.log), gen: GEN, medal, onTime } : { ...old, onTime };
  const days = { ...data.days, [day]: entry }, late = Object.keys(days).sort().slice(0, -KEEP_RUNS);
  for (const d of late) if (days[d].log) { const { log, splits, ...rest } = days[d]; days[d] = rest; }
  write({ ...data, days });
}
export function medalCount() {
  const all = Object.values(data.days).map((d) => d.medal).filter((m) => MEDAL.includes(m));
  return { medals: all.length, gold: all.filter((m) => m === 'gold').length };
}
/** Days in a row with a finished run on the day itself. Today may still be open. */
export function streak(today = dayOf()) {
  let n = 0, day = data.days[today]?.onTime ? today : dayAfter(today, -1);
  while (data.days[day]?.onTime) { n++; day = dayAfter(day, -1); }
  return n;
}
/** The number of the candidate that was found for a day, so that the next visit starts faster. */
export const candidateOf = (day) => (data.set.found && data.set.found.key === `${GEN}/${day}` ? data.set.found.k : -1);
export const keepCandidate = (day, k) => setSetting('found', { key: `${GEN}/${day}`, k });
