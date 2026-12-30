const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    for (const mode of process.argv[2] ? ['live'] : ['whole', 'range']) {
      const p = await b.newPage();
      const errors = [],
        status = [],
        files = [];
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('response', (r) => {
        if (r.url().includes('/region-')) {
          status.push(r.status());
          files.push(r.url());
        }
      });
      if (mode === 'range')
        await p.route('**/region-*.bin', async (route) => {
          const file = fs.readFileSync('pb/lux-roam/data/' + route.request().url().split('/').pop());
          const [a, z] = route.request().headers().range.slice(6).split('-').map(Number);
          await route.fulfill({
            status: 206,
            headers: { 'Content-Range': 'bytes ' + a + '-' + z + '/' + file.length },
            body: file.subarray(a, z + 1),
          });
        });
      const url = (process.argv[2] || process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test';
      const r = await p.goto(url);
      assert.equal(r.status(), 200);
      await p.click('#go', { timeout: 45000 });
      await p.waitForFunction(() => window.roam?.land.tiles.size === 9);
      await p.keyboard.down('w');
      await p.waitForFunction(() => Number(document.querySelector('#km').textContent) > 0);
      console.log(mode, await p.title(), status, errors);
      assert.deepEqual(errors, []);
      if (mode === 'whole') assert.equal(files.length, new Set(files).size);
      assert(status.length > 0 && status.every((s) => s === (mode === 'whole' ? 200 : 206)));
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
