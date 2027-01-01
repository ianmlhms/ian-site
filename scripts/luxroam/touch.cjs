const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, webkit } = require('playwright');
const dir = process.env.C + '/shots-r2/gameplay';
fs.mkdirSync(dir, { recursive: true });
(async () => {
  const b = process.env.WEBKIT
    ? await webkit.launch({ executablePath: process.env.WEBKIT })
    : await chromium.launch({
        executablePath: process.env.CHROME,
        args:
          process.platform === 'darwin'
            ? ['--use-angle=metal', '--enable-gpu']
            : ['--enable-unsafe-swiftshader'],
      });
  try {
    for (const [width, height] of [
      [1180, 820],
      [844, 390],
      [390, 844],
    ]) {
      const p = await b.newPage({
        viewport: { width, height },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test&lang=en');
      await p.waitForSelector('#touchControls .tbtn', { state: 'attached' });
      const page = await p.evaluate(() => {
        const pinch = new Event('gesturestart', { bubbles: true, cancelable: true });
        document.querySelector('#touchControls .tbtn').dispatchEvent(pinch);
        const press = new Event('touchstart', { bubbles: true, cancelable: true });
        document.querySelector('#touchControls .tbtn i').dispatchEvent(press);
        const sign = getComputedStyle(document.querySelector('#touchControls .tbtn i'));
        return { zoom: getComputedStyle(document.documentElement).touchAction, pinch: pinch.defaultPrevented, press: press.defaultPrevented, select: sign.userSelect || sign.webkitUserSelect };
      });
      assert.deepEqual(page, { zoom: 'pan-x pan-y', pinch: true, press: true, select: 'none' }, 'the page can zoom or a pedal can be selected');
      await p.waitForFunction(() => window.roam?.land.tiles.size > 4);
      assert.equal(await p.locator('#drive').textContent(), 'Start driving');
      await p.screenshot({ path: dir + '/menu-' + width + '.png' });
      await p.tap('#go');
      await p.waitForSelector('#touchControls .pad', { state: 'visible', timeout: 4500 });
      await p.evaluate(() => {
        const touch = (target, num, dx) => {
          const el = document.querySelector(target),
            r = el.getBoundingClientRect();
          el.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              pointerType: 'touch',
              pointerId: num,
              clientX: r.x + r.width * dx,
              clientY: r.y + r.height * 0.5,
            }),
          );
        };
        touch('.pad', 5, 0.62);
        touch('[data-btn="throttle"]', 4, 0.5);
      });
      await p.waitForFunction(() => roam.car.state.speed > 4);
      const result = await p.evaluate(() => ({
        speed: roam.car.state.speed,
        steer: roam.car.state.steer,
        source: roam.input.source,
        touch: matchMedia('(pointer:coarse)').matches,
      }));
      console.log(width, result, errors);
      assert(result.source === 'touch' && result.steer > 0);
      await p.screenshot({ path: dir + '/touch-' + width + '.png' });
      await p.tap('#pause');
      await p.tap('#resume');
      await p.evaluate(() => {
        roam.setManual(true);
        const e = roam.world.edges.find((e) => e.id === 6180);
        roam.start([e.a]);
        const d = 48;
        roam.place(
          {
            x: e.b.x - d * Math.cos(e.h),
            z: e.b.z - d * Math.sin(e.h),
            y: e.b.y - (d / e.len) * (e.b.y - e.a.y),
          },
          e.b,
        );
        roam.render(0);
        roam.display(0);
      });
      await p.waitForFunction(() => {
        const { x, z } = roam.car.state;
        roam.render(0);
        return roam.land.tiles.has(Math.floor(x / 1000) * 100 + Math.floor(z / 1000));
      });
      assert.equal(await p.locator('#signal:visible').getAttribute('aria-label'), 'Red light 46 m');
      const overlap = await p.evaluate(() => {
        const a = document.querySelector('#speed').getBoundingClientRect();
        return ['.pad', '[data-btn="brake"]', '#map', '#nav'].some((q) => {
          const b = document.querySelector(q).getBoundingClientRect();
          return a.left < b.right && a.right > b.left && a.bottom > b.top && a.top < b.bottom;
        });
      });
      assert(!overlap, 'speedometer covers a control');
      await p.screenshot({ path: dir + '/signal-' + width + '.png' });
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
