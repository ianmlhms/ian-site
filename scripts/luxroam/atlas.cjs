// The big map by touch, at tablet and phone size: opens from the menu and from the drive, a tap
// far out zooms in, a tap on a street starts there, colour and picture are remembered:
// node scripts/luxroam/atlas.cjs [folder for pictures]
const assert = require('node:assert/strict');
const { webkit } = require('playwright');
const SIZES = { tablet: [1180, 820], phone: [390, 780], flat: [844, 390] };
(async () => {
  const b = await webkit.launch({ executablePath: process.env.WEBKIT });
  try {
    for (const [size, [width, height]] of Object.entries(SIZES)) {
      const c = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: 'en-GB' }),
        p = await c.newPage(),
        errors = [],
        shot = (name) => process.argv[2] && p.screenshot({ path: `${process.argv[2]}/${size}-${name}.png` });
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      const open = async () => {
        await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
        await p.waitForFunction(() => window.roam);
      };
      await open();
      const own = await p.evaluate(() => roam.model.colourId);
      await p.tap('[data-colour=green]');
      await p.selectOption('#skies label:last-child select', 'low');
      assert.equal(await p.evaluate(() => roam.trip.quality), 0.7);
      await shot('menu');
      assert(await p.evaluate(() => document.getElementById('go').getBoundingClientRect().bottom < innerHeight - 4), size + ': the start button is on the screen');
      await open();
      assert.deepEqual(await p.evaluate(() => [roam.model.colourId, roam.trip.quality]), ['green', 0.7], 'remembered');
      await p.tap('[data-car=taxi]');
      assert.equal(await p.evaluate(() => roam.model.colourId), 'green', 'the colour goes with every car');
      await p.tap('[data-car=coupe]');
      await p.tap('[data-colour=green]');
      assert.equal(await p.evaluate(() => roam.model.colourId), own, 'a second tap: its own colour');
      await p.tap('#mapMode');
      await p.waitForTimeout(400);
      const tap = (u, v) => p.touchscreen.tap(u, v),
        view = () => p.evaluate(() => roam.atlas.view);
      const before = await view();
      await tap(width / 2, height / 2);
      await p.waitForTimeout(300);
      assert((await view()).s > before.s * 3, 'a tap far out zooms in');
      assert(await p.isHidden('#atlasCard'));
      // The middle of a street that really is on the screen.
      const target = await p.evaluate(([w, h]) => {
        const { x, z, s } = roam.atlas.view;
        const e = roam.world.area(x, z, 160).filter((q) => q.kind < 7 && !q.tube && !q.round && q.len > 12 && q.name)
          .map((q) => ({ q, u: w / 2 + ((q.a.x + q.b.x) / 2 - x) * s, v: h / 2 + ((q.a.z + q.b.z) / 2 - z) * s }))
          .filter(({ u, v }) => Math.abs(u - w / 2) < w * 0.3 && Math.abs(v - h / 2) < h * 0.2)[0];
        return { u: e.u, v: e.v, name: e.q.name };
      }, [width, height]);
      await tap(target.u, target.v);
      await p.waitForSelector('#atlasCard:not([hidden])');
      assert.equal(await p.textContent('#atlasStreet'), target.name);
      await shot('street');
      const fits = await p.evaluate(() => {
        const box = document.getElementById('atlasCard').getBoundingClientRect(),
          go = document.getElementById('atlasGo').getBoundingClientRect(),
          zoom = document.getElementById('atlasZoom').getBoundingClientRect();
        return go.left >= box.left && go.right <= box.right && (box.right <= zoom.left || box.bottom <= zoom.top) && box.left >= 0;
      });
      assert(fits, size + ': the start button fits');
      await p.tap('#atlasGo');
      await p.waitForFunction(() => roam.trip.playing && !document.getElementById('road').textContent.includes('undefined'));
      const drive = await p.evaluate(() => [roam.trip.free, document.getElementById('road').textContent, roam.atlas.isOpen]);
      assert.deepEqual(drive, [true, target.name, false]);
      await p.tap('#map');
      await p.waitForTimeout(300);
      assert.deepEqual(await p.evaluate(() => [roam.trip.playing, roam.atlas.isOpen]), [false, true], 'the drive waits');
      await shot('drive-map');
      await p.tap('#atlasClose');
      assert.deepEqual(await p.evaluate(() => [roam.trip.playing, roam.atlas.isOpen]), [true, false], 'and goes on');
      // Two fingers down and lifting without moving must not select a street; pinch midpoint stays put.
      await p.tap('#map');
      await p.waitForTimeout(200);
      const pinch = await p.evaluate(() => {
        const el = document.getElementById('atlasView'),
          r = el.getBoundingClientRect();
        const ev = (type, id, u, v) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + u, clientY: r.top + v, bubbles: true }));
        ev('pointerdown', 1, r.width * 0.4, r.height * 0.4);
        ev('pointerdown', 2, r.width * 0.6, r.height * 0.6);
        ev('pointerup', 2, r.width * 0.6, r.height * 0.6);
        ev('pointerup', 1, r.width * 0.4, r.height * 0.4);
        const cardHiddenAfterTwoTap = document.getElementById('atlasCard').hidden;
        const { x: x0, z: z0, s: s0 } = roam.atlas.view;
        const u1 = r.width * 0.4, v1 = r.height * 0.5, u2 = r.width * 0.6, v2 = r.height * 0.5, u2b = r.width * 0.7;
        const wx0 = x0 + ((u1 + u2) / 2 - r.width / 2) / s0, wz0 = z0 + ((v1 + v2) / 2 - r.height / 2) / s0;
        ev('pointerdown', 3, u1, v1);
        ev('pointerdown', 4, u2, v2);
        ev('pointermove', 4, u2b, v2);
        ev('pointerup', 4, u2b, v2);
        ev('pointerup', 3, u1, v1);
        const { x: x1, z: z1, s: s1 } = roam.atlas.view;
        const wx1 = x1 + ((u1 + u2b) / 2 - r.width / 2) / s1, wz1 = z1 + ((v1 + v2) / 2 - r.height / 2) / s1;
        return { cardHiddenAfterTwoTap, drift: Math.hypot(wx1 - wx0, wz1 - wz0), zoomed: s1 > s0 };
      });
      assert(pinch.cardHiddenAfterTwoTap, size + ': two-finger lift does not tap');
      assert(pinch.zoomed && pinch.drift < 5, size + ': pinch midpoint stays put');
      await p.tap('#atlasClose');
      if (size === 'tablet') {
        // Key M opens from menu, Escape closes; held key, double open, sky panel, 30x open/close, picture auto after low.
        await p.keyboard.press('Escape');
        await p.keyboard.press('KeyM');
        assert(await p.evaluate(() => roam.atlas.isOpen && !roam.trip.playing), 'M opens atlas from menu');
        await p.keyboard.press('Escape');
        assert(await p.evaluate(() => !roam.atlas.isOpen && !roam.trip.playing), 'Escape returns to menu');
        await p.tap('#resume');
        await p.keyboard.down('KeyW');
        await p.keyboard.press('KeyM');
        assert.equal(await p.evaluate(() => roam.input.throttle), 0, 'held key forgotten when atlas opens');
        await p.keyboard.up('KeyW');
        await p.keyboard.press('Escape');
        assert(await p.evaluate(() => roam.trip.playing), 'resumes after held key');
        await p.tap('#sky');
        await p.keyboard.press('KeyM');
        assert(await p.evaluate(() => document.getElementById('skyPanel').hidden && roam.atlas.isOpen), 'sky panel closes when atlas opens');
        await p.evaluate(() => document.getElementById('map').click());
        assert(await p.evaluate(() => roam.atlas.isOpen), 'double open keeps atlas open');
        await p.keyboard.press('Escape');
        assert(await p.evaluate(() => roam.trip.playing), 'closing after double open still resumes');
        for (let i = 0; i < 30; i++) {
          await p.keyboard.press('KeyM');
          await p.keyboard.press('Escape');
        }
        assert(await p.evaluate(() => !roam.atlas.isOpen && roam.trip.playing), '30 open/close cycles');
        await p.tap('#sky');
        await p.selectOption('#picture', 'low');
        await p.selectOption('#weather', 'fog');
        assert.equal(await p.evaluate(() => roam.camera.far), 610, 'low keeps 610m far in fog');
        await p.selectOption('#picture', 'auto');
        assert(await p.evaluate(() => roam.trip.quality > 0.7 && roam.camera.far === 1350 && roam.day.haze < 0.003), 'auto after low restores sharpness and far plane');
        // Starting on one-way, short, bridge and steep roads places the car on the road facing the right way.
        const roadStarts = await p.evaluate(async () => {
          const { pose } = await import('/pb/lux-roam/departures.js');
          const { edges, near } = roam.world;
          const pickEdge = (fn) => edges.find((e) => !e.tube && !e.round && e.kind !== 9 && e.len >= 5 && fn(e));
          const cases = [
            ['oneway', pickEdge((e) => e.one)],
            ['short', pickEdge((e) => e.len < 7)],
            ['bridge', pickEdge((e) => e.bridge)],
            ['steep', pickEdge((e) => Math.abs(e.b.y - e.a.y) / e.len > 0.13)],
          ];
          return cases.map(([label, e]) => {
            const p = pose(e, false, e.len * 0.5);
            const nodes = [e.a];
            nodes.spawn = p;
            roam.start(nodes);
            const s = roam.car.state,
              q = near(s.x, s.z, s.y - 0.42, false, s.heading, e);
            return { label, ok: !!q && q.e === e && Math.cos(s.heading - p.h) > 0.99 && Math.abs(s.y - 0.42 - p.y) < 0.2 };
          });
        });
        assert(roadStarts.every((r) => r.ok), 'road starts ok: ' + JSON.stringify(roadStarts));
      }
      assert.deepEqual(errors, []);
      console.log(size, 'ok', target.name);
      await c.close();
    }
    // Blocked storage (private window) does not break boot or choices.
    const priv = await b.newContext();
    await priv.addInitScript(() => {
      Storage.prototype.getItem = () => { throw new DOMException('blocked', 'SecurityError'); };
      Storage.prototype.setItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    });
    const pp = await priv.newPage(),
      perr = [];
    pp.on('pageerror', (e) => perr.push(e.message));
    await pp.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await pp.waitForFunction(() => window.roam && !document.getElementById('go').disabled);
    await pp.click('[data-colour=blue]');
    await pp.selectOption('#skies label:last-child select', 'low');
    assert.deepEqual(await pp.evaluate(() => [roam.model.colourId, roam.trip.quality]), ['blue', 0.7]);
    assert.deepEqual(perr, []);
    await priv.close();
  } finally {
    await b.close();
  }
})();
