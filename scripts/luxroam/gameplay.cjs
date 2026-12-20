/* Focused collision, traffic and UI fixtures. The route harness does not
 * share these setups. Controls during each run are Playwright keyboard events. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const dir = process.env.C + '/shots-r2/gameplay';
fs.mkdirSync(dir, { recursive: true });
const url = (process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test';
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-300));
    });
    await p.goto(url);
    await p.waitForFunction(() => window.roam?.land.tiles.size >= 8);
    await p.waitForTimeout(500);
    const shot = async (n) => p.screenshot({ path: dir + '/' + n + '.png' });
    await shot('menu');
    await p.evaluate(() => roam.setManual(true));
    const step = async (seconds, key) => {
      if (key) await p.keyboard.down(key);
      const result = await p.evaluate((seconds) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) roam.advance(1 / 60, false);
        if (roam.trip.playing) {
          roam.display(0);
          roam.paint(1 / 60);
        }
        const { hits, lastHitType, speed, lastHitSpeed, x, z } = roam.car.state;
        return {
          ...roam.trip,
          x,
          z,
          hits,
          lastHitType,
          lastHitSpeed,
          speed,
          source: roam.input.source,
          design: roam.model.designId,
        };
      }, seconds);
      if (key) await p.keyboard.up(key);
      return result;
    };
    async function ready() {
      await p.waitForFunction(() => {
        const { x, z } = roam.car.state;
        return roam.land.tiles.has(Math.floor(x / 1000) * 100 + Math.floor(z / 1000));
      });
      await p.evaluate(() => {
        for (let i = 0; i < 12; i++) roam.render(0);
      });
    }
    const performance = {};
    for (const id of ['hatch', 'taxi', 'coupe']) {
      await p.click('[data-car=' + id + ']');
      await p.click('#go');
      await ready();
      const a = await step(2, 'w');
      assert.equal(a.design, id);
      assert.equal(a.source, 'keyboard');
      const stopped = await step(1.45, 's');
      performance[id] = { kmh: Math.round(a.speed * 3.6), stopped: stopped.speed };
      await shot(id);
      await p.keyboard.press('Escape');
    }
    console.log('2 s acceleration and braking', performance);
    assert(performance.coupe.kmh > performance.hatch.kmh && performance.hatch.kmh > performance.taxi.kmh);
    for (const v of Object.values(performance)) assert(Math.abs(v.stopped) < 0.5);
    await p.click('#freeMode');
    await p.click('#go');
    assert(await p.evaluate(() => roam.trip.free));
    await p.keyboard.press('c');
    assert.equal(await p.evaluate(() => roam.trip.mode), 1);
    await p.click('#cam');
    await p.click('#cam');
    await p.click('#audio');
    assert(await p.evaluate(() => roam.sound.muted));
    await p.click('#audio');
    await p.click('#pause');
    await p.click('#routeMode');
    await p.click('#go');
    assert(
      await p.evaluate(
        () =>
          roam.path.includes(roam.world.places.Kirchberg) &&
          roam.path.at(-1) === roam.world.places['Lycée Aline Mayrisch'],
      ),
    );
    await p.keyboard.press('m');
    await step(0.1);
    await shot('overview');
    await p.keyboard.press('m');
    // A stationary car on a long one-way segment. Start once, drive into it,
    // then reverse out without changing the car transform.
    await p.evaluate(() => {
      const e = roam.world.edges.find((e) => e.id === 6180);
      window.testEdge = e;
      roam.start([e.a]);
      roam.place(e.a, e.b);
    });
    await ready();
    await p.evaluate(() => {
      const { ai } = roam,
        e = window.testEdge,
        c = ai.cars[0];
      Object.assign(c, {
        type: 'hatch',
        length: 4.25,
        width: 1.8,
        a: e.a,
        b: e.b,
        e,
        u: 18,
        h: e.h,
        v: 0,
        hold: 20,
        x: e.a.x + 18 * Math.cos(e.h),
        z: e.a.z + 18 * Math.sin(e.h),
        y: e.a.y,
        previous: null,
        plan: [],
        ability: 0.8,
      });
    });
    const impact = await step(2.6, 'w');
    console.log('traffic impact', impact);
    assert(
      impact.lastHitType === 'traffic' && impact.damage > 0 && impact.fines === 150 && impact.hits === 1,
    );
    await shot('impact');
    await step(0.35, 's');
    await step(0.15);
    const reverse = await step(1.25, 's');
    assert(reverse.speed < 0 && Math.hypot(reverse.x - impact.x, reverse.z - impact.z) > 1);
    await p.evaluate(() => {
      const e = window.testEdge;
      roam.start([e.a]);
      const a = {
        x: e.b.x - 28 * Math.cos(e.h),
        z: e.b.z - 28 * Math.sin(e.h),
        y: e.b.y - (28 / e.len) * (e.b.y - e.a.y),
      };
      roam.place(a, e.b);
    });
    const red = await step(3.35, 'w');
    console.log('red light', red.fines, red.hits);
    assert(red.fines >= 145);
    await p.evaluate(() => {
      const e = window.testEdge;
      roam.start([e.a]);
      roam.place(e.b, e.a);
    });
    const wrong = await step(1, 'w');
    console.log('wrong way', wrong.fines);
    assert.equal(wrong.fines, 145);
    await p.evaluate(() => {
      const e = window.testEdge;
      roam.start([e.a]);
      roam.place(e.a, e.b);
    });
    const speeding = await step(4.05, 'w');
    console.log('speeding', speeding.fines);
    assert(speeding.fines >= 49);
    // Choose a clear, 12 m approach perpendicular to a real ACT wall.
    const target = await p.evaluate(() => {
      const { world, collider, car } = roam;
      const c = car.state;
      for (const a of new Set([...collider.grid.values()].flat())) {
        if (a.type !== 'building' || Math.hypot(a.ax - a.bx, a.az - a.bz) < 9) continue;
        const x = (a.ax + a.bx) / 2,
          z = (a.az + a.bz) / 2,
          y = world.height(x, z);
        for (const side of [1, -1]) {
          const h = Math.atan2(a.bz - a.az, a.bx - a.ax) + (Math.PI / 2) * side;
          let ok = true;
          for (let i = 2; i < 16; i++) {
            const X = x - Math.cos(h) * i,
              Z = z - Math.sin(h) * i;
            if (collider.solid(X, Z, 1.08, y) || Math.abs(world.height(X, Z, y) - y) > 0.6) {
              ok = false;
              break;
            }
          }
          if (ok && collider.solid(x, z, 1, y)?.type === 'building') {
            const e = window.testEdge;
            roam.start([e.a]);
            roam.place({ x: x - 12 * Math.cos(h), z: z - 12 * Math.sin(h), y }, { x, z });
            return { x, z, y };
          }
        }
      }
    });
    assert(target);
    await ready();
    const wall = await step(2.35, 'w');
    console.log(
      'building impact',
      wall.lastHitType,
      wall.hits,
      wall.damage,
      wall.fines,
      Math.hypot(wall.x - target.x, wall.z - target.z),
    );
    assert(wall.lastHitType === 'building' && wall.damage > 0 && wall.fines === 75);
    await shot('wall');
    await p.keyboard.press('r');
    await p.evaluate(() => {
      const e = window.testEdge;
      roam.start([e.a, e.b]);
    });
    await ready();
    const done = await step(7.5, 'w');
    console.log('arrival', done.finished, await p.locator('#result').innerText());
    assert(done.finished && done.fines > 0);
    await shot('result');
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
