// Checks the tracks of many days: every one can be driven, is as long as it should be and differs from the day before.
// node scripts/dagesstreck/check.mjs [first day] [days] [--list]     400 days take about a minute on 4 processes
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LIMITS, dayAfter, dayOf, trackOf } from '../../pb/dagesstreck/day.js';
import { packLog, replay, unpackLog } from '../../pb/dagesstreck/race.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), list = process.argv.includes('--list');
const first = args[0] || dayOf(), days = Number(args[1] || 400), WORKERS = 4;
if (process.argv.includes('--part')) {
  for (let i = 0; i < days; i += WORKERS) {
    const day = dayAfter(first, i), from = performance.now();
    try {
      const t = trackOf(day), { track, medals } = t, used = performance.now() - from, again = replay(track, unpackLog(packLog(medals.gold.log)));
      console.log(JSON.stringify({ day, world: t.worldId, k: t.candidate, m: Math.round(track.length), gates: track.gates.length - 1, gold: medals.gold.ms, silver: medals.silver.ms, bronze: medals.bronze.ms, cuts: track.alts.map((a) => a.kind), parts: track.pieces.map((p) => p.cut || p.type), log: packLog(medals.gold.log).length, same: again.ms === medals.gold.ms, falls: medals.gold.falls + medals.silver.falls + medals.bronze.falls, used: Math.round(used) }));
    } catch (error) { console.log(JSON.stringify({ day, error: error.message })); }
  }
} else {
  const rows = [], self = fileURLToPath(import.meta.url), from = Date.now();
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise((done) => {
    const p = spawn(process.execPath, [self, dayAfter(first, w), String(days - w), '--part'], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = ''; p.stdout.on('data', (d) => { text += d; }); p.on('close', () => { rows.push(...text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))); done(); });
  })));
  rows.sort((a, b) => (a.day < b.day ? -1 : 1));
  const bad = [];
  rows.forEach((r, i) => {
    if (r.error) { bad.push(`${r.day}: ${r.error}`); return; }
    if (r.gold < LIMITS.shortest || r.bronze > LIMITS.longest) bad.push(`${r.day}: ${r.gold} to ${r.bronze} ms`);
    if (r.falls || !r.same) bad.push(`${r.day}: falls ${r.falls}, the log drives ${r.same ? 'the same' : 'another'} run`);
    if (i && rows[i - 1].world === r.world) bad.push(`${r.day}: the same world as the day before`);
    if (list) console.log(r.day, r.world.padEnd(11), `#${r.k}`.padEnd(5), `${r.m} m`, (r.gold / 1000).toFixed(1), (r.silver / 1000).toFixed(1), (r.bronze / 1000).toFixed(1), r.gates, 'gates', r.parts.join(' '));
  });
  const range = (key) => { const v = rows.filter((r) => !r.error).map((r) => r[key]).sort((a, b) => a - b); return `${v[0]} .. ${v[v.length >> 1]} .. ${v[v.length - 1]}`; };
  const count = (key) => JSON.stringify(rows.filter((r) => !r.error).flatMap((r) => r[key]).reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {}));
  console.log(`${rows.length} days in ${Math.round((Date.now() - from) / 1000)} s (least .. middle .. most)`);
  for (const key of ['gold', 'silver', 'bronze', 'm', 'gates', 'log', 'used']) console.log(key.padEnd(7), range(key));
  console.log('worlds ', count('world')); console.log('cuts   ', count('cuts')); console.log('parts  ', count('parts'));
  console.log(bad.length ? `BAD ${bad.length}\n${bad.slice(0, 20).join('\n')}` : 'ok: all can be driven');
  process.exit(bad.length || rows.length !== days ? 1 : 0);
}
