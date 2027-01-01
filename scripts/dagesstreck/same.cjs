// The tracks and the medal runs are the same to the last bit in Node, Chromium and WebKit.
// node scripts/dagesstreck/same.cjs [first day] [days]      needs HOST, CHROME, WEBKIT and NODE_PATH; one browser after the other
const { chromium, webkit } = require('playwright');
const [first = '2027-01-01', days = '24'] = process.argv.slice(2);
/** A number for everything that counts of a day: the ground, the road, the medals with their key presses. Runs in the page and in Node. */
async function fingerprints(base, first, days) {
  const { trackOf, dayAfter } = await import(`${base}/pb/dagesstreck/day.js`), out = [];
  for (let i = 0; i < days; i++) {
    const day = dayAfter(first, i), t = trackOf(day), bits = new DataView(new ArrayBuffer(8)); let h = 2166136261;
    const add = (v) => { bits.setFloat64(0, v); for (let k = 0; k < 8; k++) h = Math.imul(h ^ bits.getUint8(k), 16777619); };
    const { main, surface, props, trees } = t.track; for (const a of [main.x, main.y, main.z, main.tx, main.tz, main.bank, surface.heights]) for (const v of a) add(v);
    for (const p of props) { add(p.x); add(p.y); add(p.a); } for (const p of trees) { add(p.x); add(p.h); } for (const m of Object.values(t.medals)) { m.splits.forEach(add); m.log.forEach(add); add(m.speed); }
    out.push(`${day} ${t.candidate} ${t.medals.gold.ms} ${(h >>> 0).toString(16)}`);
  }
  return out;
}
(async () => {
  const results = { node: await fingerprints(require('node:path').resolve(__dirname, '../..'), first, +days) };
  for (const [name, kind, path] of [['chromium', chromium, process.env.CHROME], ['webkit', webkit, process.env.WEBKIT]]) {
    const b = await kind.launch({ executablePath: path });
    try { const p = await b.newPage(); await p.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await p.goto(`${process.env.HOST}/blank`); results[name] = await p.evaluate(`(${fingerprints})(${JSON.stringify(process.env.HOST)}, ${JSON.stringify(first)}, ${+days})`); } finally { await b.close(); }
  }
  let bad = 0;
  results.node.forEach((v, i) => { for (const k of ['chromium', 'webkit']) if (results[k][i] !== v) { bad++; console.log('BAD ', k, results[k][i], 'instead of', v); } });
  console.log(bad ? `${bad} differ` : `ok: ${days} days from ${first} are the same in Node, Chromium and WebKit`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
