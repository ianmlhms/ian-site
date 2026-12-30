// Real memory of the page in WebKit (macOS `footprint`) on a long drive at the low level:
// WEBKIT=.../pw_run.sh node scripts/luxroam/memory.cjs ["Echternach>Rambrouch" [minutes [host]]]
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const path = require('node:path');
const { webkit } = require('playwright');
const MOST = 550; // MB
const [, , trip = 'Echternach>Rambrouch', minutes = '6', host = 'http://127.0.0.1:8743'] = process.argv;
const pages = () => {
  try {
    return execSync("pgrep -f 'webkit.*WebContent'").toString().trim().split('\n');
  } catch {
    return []; // none is running
  }
};
(async () => {
  const others = new Set(pages());
  const browser = await webkit.launch({ executablePath: process.env.WEBKIT });
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto(host + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await page.waitForFunction(() => window.roam);
    const [pid] = pages().filter((id) => !others.has(id));
    const megabytes = () => Number(execSync('footprint -p ' + pid).toString().match(/Footprint: (\d+) MB/)[1]);
    await page.waitForTimeout(5000);
    const used = [megabytes()];
    await page.addScriptTag({ path: path.join(__dirname, 'driver.js') });
    await page.evaluate(async ([from, to]) => {
      const field = (id) => document.getElementById(id);
      field('start').value = from;
      field('end').value = to;
      field('trip').requestSubmit();
      roam.setManual(true);
      for (let k = 0; k < 40; k++) {
        roam.land.update(roam.car.state);
        await new Promise((done) => setTimeout(done, 16));
      }
      roam.renderer.setPixelRatio(0.7);
      const driver = await createDriver(from);
      roam.setManual(false);
      window.frames60 = 0;
      let last = performance.now();
      const step = (now) => {
        driver.drive(Math.min(0.1, Math.max(0.001, (now - last) / 1000)));
        last = now;
        window.frames60++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, trip.split('>'));
    for (let k = 0; k < Number(minutes); k++) {
      await page.waitForTimeout(60000);
      used.push(megabytes());
      const [metres, frames] = await page.evaluate(() => [Math.round(roam.trip.metres), window.frames60]);
      console.log(`${k + 1} min ${used.at(-1)} MB, ${metres} m, ${(frames / 60 / (k + 1)).toFixed(1)} fps`);
    }
    console.log(trip, 'menu', used[0], 'MB, most', Math.max(...used), 'MB');
    assert(Math.max(...used) < MOST);
  } finally {
    await browser.close();
  }
})();
