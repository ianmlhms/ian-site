const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  try {
    const p = await b.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    const result = await p.evaluate(async () => {
      const { traffic } = await import('/pb/lux-roam/traffic.js');
      const player = { x: 120, z: 120, y: 0, speed: 0, heading: 0, vx: 0, vz: 0 };
      const ai = traffic(new THREE.Scene(), { area: () => [], near: () => null });
      function node(x, z, light = 0) {
        return { x, z, y: 0, i: 0, w: 2, out: [], degree: 0, light };
      }
      function edge(a, b, kind = 3, round = false) {
        const e = {
          a,
          b,
          kind,
          round,
          w: 2,
          one: true,
          limit: 50,
          lanes: 1,
          len: Math.hypot(a.x - b.x, a.z - b.z),
          h: Math.atan2(b.z - a.z, b.x - a.x),
        };
        a.out.push(e);
        a.degree++;
        b.degree++;
        return e;
      }
      function car(id, e, gap, v = 7) {
        const { a, b } = e;
        const c = ai.cars[id];
        Object.assign(c, {
          a,
          b,
          e,
          u: e.len - gap,
          h: e.h,
          v,
          x: b.x - gap * Math.cos(e.h),
          z: b.z - gap * Math.sin(e.h),
          y: 0,
          hold: 0,
          previous: null,
          ability: 0.85,
          wait: 0,
          plan: [],
          type: 'hatch',
          length: 4.25,
          width: 1.8,
        });
        return c;
      }
      function run(t, n) {
        const events = new Set();
        for (let i = 0; i < n; i++) {
          ai.move(player, 1 / 30, t + i / 30);
          events.add(ai.cars[0].reason);
        }
        return [...events];
      }
      const lamp = node(0, 0, 1),
        prev = node(-3, 0);
      const a = edge(node(-100, 0), prev),
        q = edge(prev, lamp);
      edge(lamp, node(160, 0));
      const stopped = car(0, a, 16),
        follower = car(1, a, 29);
      run(0, 140);
      const red = {
        v: stopped.v,
        x: stopped.x,
        back: follower.x,
        gap: stopped.x - follower.x,
        tail: follower.v,
      };
      run(10, 110);
      const green = { v: stopped.v, x: stopped.x, back: follower.x };
      function encounter(circle) {
        ai.reset();
        const n = node(0, 0),
          minor = edge(node(0, 60), n, 6),
          major = edge(node(-60, 0), n, 2, circle);
        edge(n, node(100, 0), 2, circle);
        const entrant = car(0, minor, 11, 5),
          first = car(1, major, 15, 7);
        let closest = Infinity,
          conflict = false,
          reasons = new Set(),
          crossed = [];
        for (let i = 0; i < 195; i++) {
          ai.move(player, 1 / 30, i / 30);
          const d = Math.hypot(entrant.x - first.x, entrant.z - first.z);
          closest = Math.min(closest, d);
          if (d < 3.8) conflict = true;
          if (first.e !== major && !crossed.includes(1)) crossed.push(1);
          if (entrant.e !== minor && !crossed.includes(0)) crossed.push(0);
          reasons.add(entrant.reason);
        }
        return { closest, conflict, reasons: [...reasons], crossed };
      }
      const junction = encounter(false),
        roundabout = encounter(true);
      ai.reset();
      const e = edge(node(-100, 0), node(100, 0));
      const c = car(0, e, 100);
      const hit = ai.collide(c.x, c.z + 0.5, 1, 0),
        above = ai.collide(c.x, c.z + 0.5, 1, 9);
      return { red, green, junction, roundabout, contact: !!hit, above: !!above };
    });
    console.log(JSON.stringify(result));
    const { red, green, junction, roundabout } = result;
    assert(red.v === 0 && red.x < 0 && red.x > -5 && red.tail < 0.1 && red.gap > 4.5);
    assert(green.v > 1 && green.x > 0 && green.back > red.back);
    for (const [name, q] of Object.entries({ junction, roundabout })) {
      assert(q.reasons.includes(name) && !q.conflict);
      assert.deepEqual(q.crossed, [1, 0]);
    }
    assert(result.contact && !result.above);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
