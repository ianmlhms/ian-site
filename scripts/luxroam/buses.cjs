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
    const extra = await p.evaluate(() => {
      const { ai, renderer, car } = roam,
        buses = ai.cars.filter((c) => c.bus);
      // 1. ai.reset() does not leak bus geometry and resets bus state.
      ai.reset();
      const b0 = buses[0],
        startAt = b0.bus.at;
      const { e, a, b: bn } = b0.bus.road(0);
      Object.assign(b0, { e, a, b: bn, u: 5, type: 'avl', width: 2.55, length: 12, ability: 0.86, v: 0, h: e.h, plan: [] });
      ai.draw(0, { x: a.x, y: a.y, z: a.z });
      const geom0 = renderer.info.memory.geometries;
      b0.bus.step(2);
      ai.reset();
      ai.draw(0, { x: a.x, y: a.y, z: a.z });
      const geom1 = renderer.info.memory.geometries;
      const resetOk = b0.bus.at === startAt && b0.bus.u === 0 && geom0 === geom1;

      // 2. Bus behind player does not reverse after a standoff.
      ai.reset();
      while (b0.bus.at !== 157) b0.bus.step(1);
      const r157 = b0.bus.road(0),
        h157 = Math.atan2(r157.b.z - r157.a.z, r157.b.x - r157.a.x),
        dx = Math.cos(h157),
        dz = Math.sin(h157);
      Object.assign(b0, { x: r157.a.x + dx * 5, z: r157.a.z + dz * 5, y: r157.a.y, e: r157.e, a: r157.a, b: r157.b, u: 5, type: 'avl', width: 2.55, length: 12, ability: 0.86, v: 0, h: h157, plan: [] });
      const blocker = { x: r157.a.x + dx * 19, z: r157.a.z + dz * 19, y: r157.a.y, speed: 0, heading: h157 + Math.PI, vx: 0, vz: 0 };
      let backed = false;
      for (let i = 0; i < 30 * 8; i++) {
        ai.move(blocker, 1 / 30, i / 30);
        backed ||= b0.back > 0;
      }
      blocker.x = b0.x - dx * 10;
      blocker.z = b0.z - dz * 10;
      for (let i = 30 * 8; i < 30 * 14; i++) {
        ai.move(blocker, 1 / 30, i / 30);
        blocker.x = b0.x - dx * 10;
        blocker.z = b0.z - dz * 10;
      }
      const noRevBehind = backed && b0.back === 0 && !b0.yielded;

      // 3. No bus appears or vanishes within 290 m straight ahead of the player.
      ai.reset();
      const s0 = b0.bus.line.stops[0];
      while (b0.bus.at !== s0[0]) b0.bus.step(1);
      const ra = b0.bus.road(0),
        watch = { x: ra.a.x + 15, z: ra.a.z + 15, y: ra.a.y, speed: 0, heading: ra.e.h, vx: 0, vz: 0 },
        prev = new Map();
      let popInFront = false;
      for (let step = 0; step < 30 * 120; step++) {
        const t = step / 30;
        ai.move(watch, 1 / 30, t);
        for (const q of buses) {
          const was = prev.get(q.id),
            now = !!q.e;
          if (t > 2 && was !== now) {
            const ahead = (q.x - watch.x) * Math.cos(watch.heading) + (q.z - watch.z) * Math.sin(watch.heading),
              d = Math.hypot(q.x - watch.x, q.z - watch.z);
            if (ahead >= d * 0.4 && d < 290) popInFront = true;
          }
          prev.set(q.id, now);
        }
      }

      // 4. Two buses of the same line do not roll onto each other.
      ai.reset();
      const [ba, bb] = buses.filter((c) => c.bus.line.line === '18');
      while (ba.bus.at !== 111) ba.bus.step(1);
      while (bb.bus.at !== 110) bb.bus.step(1);
      const r111 = ba.bus.road(0);
      Object.assign(ba, { e: r111.e, a: r111.a, b: r111.b, u: 10, type: 'avl', width: 2.55, length: 12, ability: 0.86, v: 0, h: r111.e.h, plan: [] });
      ba.bus.u = 10;
      bb.bus.u = Math.max(0, bb.bus.road(0).e.len - 20);
      const far = { x: r111.a.x + 2000, z: r111.a.z + 2000, y: r111.a.y, speed: 0, heading: 0, vx: 0, vz: 0 };
      let overlapped = false;
      for (let i = 0; i < 30 * 30; i++) {
        ai.move(far, 1 / 30, i / 30);
        if (bb.bus.behind(ba.bus, 12)) overlapped = true;
      }

      // 5. Crashing into a stopped bus preserves its dwell time.
      ai.reset();
      while (b0.bus.at !== 111) b0.bus.step(1);
      Object.assign(b0, { e: r111.e, a: r111.a, b: r111.b, u: 50, hold: 9, v: 0, h: r111.e.h, type: 'avl', width: 2.55, length: 12, ability: 0.86, plan: [] });
      ai.move({ x: r111.a.x + 100, z: r111.a.z + 100, y: r111.a.y, speed: 0, heading: 0, vx: 0, vz: 0 }, 1 / 30, 0);
      car.reset(b0.x - Math.cos(b0.h) * 8.1, b0.z - Math.sin(b0.h) * 8.1, b0.h);
      car.state.vx = Math.cos(b0.h) * 10;
      car.state.vz = Math.sin(b0.h) * 10;
      car.state.speed = 10;
      car.update(1 / 30, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      const dwellKept = b0.hold > 8;
      return { resetOk, noRevBehind, popInFront, overlapped, dwellKept };
    });
    assert(extra.resetOk, 'ai.reset resets bus state without leaking geometry');
    assert(extra.noRevBehind, 'bus behind player does not reverse');
    assert(!extra.popInFront, 'bus does not appear or vanish in front of player');
    assert(!extra.overlapped, 'two buses of one line stay separated');
    assert(extra.dwellKept, 'crashing into a stopped bus preserves dwell');
    assert.deepEqual(errors, []);
    console.log('buses ok');
  } finally {
    await b.close();
  }
})();
