// Fixed inspection cameras. The scene, visibility, assets and lighting are the game's.
const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
const before = !!process.env.BASELINE;
const views = {
  // Offsets from the site's local origin to the eye and the aim point.
  'pont-adolphe': [77, 36, 55, 0, 33, 0],
  'pont-rouge': [-128, 66, 182, 0, 57, 0],
  philharmonie: [-72, 20, 78, 0, 14, 0],
  'cour-de-justice': [127, 87, 166, 0, 67, 0],
  cathedrale: [-80, 65, 57, 0, 26, 0],
  'palais-grand-ducal': [-35, 17, 5, -11, 15, 4],
  'gelle-fra': [-16, 22, 25, 0, 14, 0],
  'oberanven-kierch': [41, 18, 29, 0, 14, 0],
  bock: [-35, 35, -91, 0, 9, 0],
  passerelle: [142, 65, 58, 0, 32, 0],
  coque: [-64, 55, 120, 0, 12, 0],
  'fort-thuengen': [-54, 36, 46, 0, 8, 0],
  mudam: [66, 42, -61, 0, 16, 0],
  bcee: [-41, 56, -79, 0, 24, 0],
  'gare-centrale': [-98, 33, -7, 0, 16, 0],
  campus: [-76, 48, 67, 0, 9, 0],
  belval: [135, 82, 55, 0, 35, -37],
  vianden: [120, 66, -84, 0, 16, 0],
  clervaux: [67, 49, 66, 0, 14, 0],
  bourscheid: [86, 82, 120, 0, 10, 0],
  beaufort: [58, 32, -24, 0, 8, 0],
  echternach: [-57, 30, -70, -9, 16, -7],
  schiessentuempel: [4, 4, -10, 0, 2, 0],
  schengen: [13, 9, 6, 0, 3, 0],
  moselle: [124, 76, 35, 0, 1, 0],
  wasserbillig: [-26, 9, -3, 20, 7, 0],
  mondorf: [-14, 14, 44, 0, 6, 0],
};
(async () => {
  const dir = join(homedir(), 'Library/Caches/luxroam-work/shots-r2', process.env.VIEWS || 'landmarks');
  mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  const reference = [
    ...require('../../pb/lux-roam/data/capital.json').models,
    ...require('../../pb/lux-roam/data/sites.json'),
  ];
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    p.on('pageerror', (e) => errors.push(e.stack));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    // The archived Round 1 test API lacks renderer handles. Expose just
    // those two references in-memory to put the same cameras on both builds.
    if (before)
      await p.route('**/lux-roam/main.js', async (route) => {
        const source = await route.fetch();
        await route.fulfill({
          response: source,
          body: (await source.text()).replace('window.roam = {', 'window.roam = { camera,renderer,'),
        });
      });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    await p.evaluate(() => {
      roam.setManual?.(true);
      roam.camera.clearViewOffset();
    });
    await p.addStyleTag({ content: 'body > :not(#view){display:none!important}' });
    for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(views)) {
      const shot = await p.evaluate(
        async ([id, offset, reference]) => {
          const { land, world, camera, renderer, car, scene, day, place } = roam;
          const models = reference || world.capital.models;
          const m =
            id === 'campus'
              ? { x: 35930.4, z: 76011.1 }
              : models.find((v) => v.id === id) || world.sites?.find((v) => v.id === id);
          if (!m) throw Error('Missing ' + id);
          const { x, z } = m;
          const y = m.anchor && !m.relief ? m.anchor : world.height(x, z);
          const [dx, dy, dz, U, H, V] = offset;
          place({ x, z, y }, { x: x - dx, z: z - dz });
          for (let i = 0; i < 80; i++) {
            land.update(car.state);
            if (i < 8 || land.places?.pending.size || i % 15 === 0)
              await new Promise((r) => setTimeout(r, 20));
          }
          if (!reference && !land.places.active.has(id === 'campus' ? 'campus-S' : id))
            throw Error('Not loaded ' + id);
          camera.position.set(x + dx, y + dy, z + dz);
          camera.lookAt(x + U, y + H, z + V);
          day?.update(camera, 0, 1);
          renderer.render(scene, camera);
          return [id, x, z, +y.toFixed(1), renderer.info.render.calls, renderer.info.render.triangles];
        },
        [id, views[id], before ? reference : null],
      );
      console.log(shot.join(' '));
      await p.screenshot({ path: join(dir, id + '.png') });
    }
    if (errors.length) throw Error(errors.join('\n'));
  } finally {
    if (errors.length) console.error(errors[0]);
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
