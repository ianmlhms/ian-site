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
      assert.deepEqual(errors, []);
      console.log(size, 'ok', target.name);
      await c.close();
    }
  } finally {
    await b.close();
  }
})();
