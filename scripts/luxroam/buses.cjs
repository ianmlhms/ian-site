// The city buses keep to their line, stop at every stop with the doors open and go on:
// node scripts/luxroam/buses.cjs [folder for pictures]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 760 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    const rows = await p.evaluate(() => {
      roam.setManual(true);
      const { ai } = roam,
        buses = ai.cars.filter((c) => c.bus),
        rows = [];
      for (const { line } of new Set(buses.map((c) => c.bus))) {
        if (rows.some((r) => r.line === line.line)) continue;
        const c = buses.find((q) => q.bus.line === line);
        for (const [road, metres, name] of line.stops) {
          ai.reset();
          // The player stands beside the stop, the bus is some streets before it.
          while (c.bus.at !== road) c.bus.step(1);
          const { e, a } = c.bus.road(0),
            u = metres / e.len,
            k = a === e.a ? u : 1 - u;
          const stop = { x: e.a.x + (e.b.x - e.a.x) * k, z: e.a.z + (e.b.z - e.a.z) * k };
          for (let d = 0; d < 190; ) {
            c.bus.step(-1);
            d += c.bus.road(0).e.len;
          }
          c.bus.u = 0;
          const player = { x: stop.x + 8, z: stop.z + 90, y: 0, speed: 0, heading: 0, vx: 0, vz: 0 };
          const row = { line: line.line, name, joined: null, stood: 0, off: null, left: false, beside: 0, jump: 0, waits: {} };
          let last = null;
          for (let i = 0; i < 30 * 200 && !row.left; i++) {
            ai.move(player, 1 / 30, i / 30);
            if (!c.e) { last = null; continue; }
            row.joined ??= +(i / 30).toFixed(1);
            const road0 = c.bus.road(0);
            if (road0.e !== c.e || road0.a !== c.a) row.lost = true;
            if (last) row.jump = Math.max(row.jump, Math.hypot(c.x - last.x, c.z - last.z));
            last = { x: c.x, z: c.z };
            const d = Math.hypot(c.x - stop.x, c.z - stop.z);
            if (c.hold > 0) { row.stood += 1 / 30; row.off ??= +d.toFixed(1); row.side = +(c.aside || 0).toFixed(2); }
            else if (row.stood && d > 25) row.left = true;
            else if (c.v < 0.1) row.waits[c.reason || '?'] = Math.round(((row.waits[c.reason || '?'] || 0) + 1 / 30) * 100) / 100;
          }
          row.stood = +row.stood.toFixed(1);
          row.jump = +row.jump.toFixed(2);
          rows.push(row);
        }
      }
      return rows;
    });
    for (const r of rows) console.log(JSON.stringify(r));
    for (const r of rows) {
      const where = r.line + ' ' + r.name;
      assert(!r.lost, where + ': on its line');
      assert(r.off !== null && r.off < 7, where + ': stops at the stop');
      assert(r.stood > 8 && r.stood < 11, where + ': stands with open doors');
      assert(r.left, where + ': goes on');
      assert(r.jump < 0.8, where + ': no jumps');
    }
    assert.deepEqual(errors, []);
    console.log('buses ok');
  } finally {
    await b.close();
  }
})();
