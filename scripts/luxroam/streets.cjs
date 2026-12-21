// Fixed inspection cameras. The journey tests use keyboard controls separately.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  const dir = process.env.C + '/shots-r2/streets';
  fs.mkdirSync(dir, { recursive: true });
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-800));
    });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    await p.evaluate(() => {
      roam.setManual?.(true);
      roam.camera.clearViewOffset();
    });
    const list = await p.evaluate(() => {
      document.querySelector('#menu').hidden = true;
      const { world } = roam,
        items = [...world.streets.values()],
        signs = items.flatMap((s) => s.signs);
      const { Niederanven: N, Kirchberg: K } = world.places;
      const nearest = (arr, x) =>
        arr.sort(
          (a, b) =>
            Math.hypot((a.x ?? a.a.x) - x.x, (a.z ?? a.a.z) - x.z) -
            Math.hypot((b.x ?? b.a.x) - x.x, (b.z ?? b.a.z) - x.z),
        )[0];
      const views = {};
      for (const [kind, name] of ['speed', 'town', 'exit', 'direction', 'give-way'].entries()) {
        const q = nearest(
          signs.filter((s) => s.kind === kind && s.e.len > 9 && (!s.e.one || s.dir === 1)),
          N,
        );
        views[name] = { ...q, offset: kind === 3 ? 17 : 9 };
      }
      const interior = nearest(
        world.edges.filter((e) => e.tube && e.kind === 0 && e.len > 26),
        K,
      );
      const mouth = nearest(
        world.edges.filter((e) => e.tube && e.kind === 0 && e.a.tubes === 1),
        K,
      );
      const bridge = nearest(
        world.edges.filter((e) => e.bridge && !e.landmark && e.len > 32 && !e.tube),
        N,
      );
      const circle = nearest(
        items.flatMap((s) => s.islands).filter((q) => q.r > 5 && q.r < 20),
        N,
      );
      const crossing = nearest(
        world.edges.filter((e) => e.b.cross === e && e.len > 13),
        K,
      );
      Object.assign(views, {
        tunnel: { e: interior, t: 0.45, offset: 0 },
        portal: { e: mouth, t: 0, offset: 17 },
        bridge: { e: bridge, t: 0.3, offset: 0 },
        crossing: { e: crossing, t: 1, offset: 9 },
        island: { ...circle, t: 0.5, offset: 0 },
      });
      window.views = views;
      return Object.keys(views);
    });
    for (const key of list) {
      const result = await p.evaluate(async (key) => {
        const { land, world, scene, camera, renderer, car, day } = roam;
        const { e, t, dir = 1, offset, x, z, r, kind, label, dests } = window.views[key];
        const h = e.h + (dir === 1 ? 0 : Math.PI),
          c = Math.cos(h),
          v = Math.sin(h);
        const a = {
          x: e.a.x + (e.b.x - e.a.x) * t - offset * c,
          z: e.a.z + (e.b.z - e.a.z) * t - offset * v,
          y: e.a.y + (e.b.y - e.a.y) * t,
        };
        a.y = world.height(a.x, a.z, a.y);
        roam.place(a, { x: a.x + c, z: a.z + v });
        for (let i = 0; i < 32; i++) {
          land.update(car.state);
          await new Promise((f) => setTimeout(f, 18));
        }
        roam.render(0);
        if (key === 'island') {
          camera.position.set(x + r * 1.7, a.y + 15, z + 1.6 * r);
          camera.lookAt(x, a.y + 1, z);
          day.update(camera, 0, 1);
          renderer.render(scene, camera);
        }
        return {
          id: e.id,
          street: e.name,
          sign: label,
          dests,
          shown: kind == null ? true : land.furniture.shown.some((s) => s.e === e && s.kind === kind),
          tile: !!land.under(a.x, a.z)?.mask,
          lamps: land.furniture.lamps.count,
        };
      }, key);
      console.log(key, JSON.stringify(result));
      assert(result.tile && result.shown, key);
      await p.screenshot({ path: dir + '/' + key + '.png' });
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
