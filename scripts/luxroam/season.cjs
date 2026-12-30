const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--use-angle=metal', '--enable-gpu'],
  });
  try {
    // The fair follows the date with "like today", otherwise the season the player chose.
    for (const [date, season, open] of [
      ['2026-12-01', 'today', false],
      ['2026-08-31', 'today', true],
      ['2026-12-01', 'summer', true],
      ['2026-08-31', 'winter', false],
    ]) {
      const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
      const errors = [];
      let visits = 0;
      p.on('response', (r) => {
        if (r.url().includes('fair.bin')) visits++;
      });
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await p.clock.setFixedTime(new Date(date + 'T12:00Z'));
      await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test&season=' + season);
      await p.waitForFunction(() => window.roam);
      await p.evaluate(() => {
        roam.setManual?.(true);
        roam.camera.clearViewOffset();
      });
      const visible = await p.evaluate(async () => {
        const { land, world, scene, camera, renderer, car, day } = roam;
        document.querySelector('#menu').hidden = true;
        const x = 36793,
          z = 74204,
          y = world.bed(x, z);
        roam.place({ x, z, y }, { x: x + 10, z });
        for (let i = 0; i < 32; i++) {
          land.update(car.state);
          await new Promise((r) => setTimeout(r, 28));
        }
        camera.position.set(x + 147, y + 60, z + 84);
        camera.lookAt(x, y + 6, z);
        day.update(camera, 0, 1);
        renderer.render(scene, camera);
        return land.places.active.get('fouer')?.userData.walls.length || 0;
      });
      console.log(date, season, { visits, visible, errors });
      assert.equal(visits, +open);
      assert.equal(visible, open ? 136 : 0);
      assert.deepEqual(errors, []);
      await p.screenshot({ path: `${process.env.C}/fair-${date}-${season}.png` });
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
