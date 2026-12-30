// Real animation frames. The trip harness accelerates simulation time, so
// its throughput must never be reported as a rendering measurement.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { chromium, webkit } = require('playwright');
const { begin, cases } = require('./journeys.cjs');
const root = process.env.C;
const dir = join(root, 'shots-r2', process.env.VIEWS || 'moving');
fs.mkdirSync(dir, { recursive: true });
const duration = Number(process.env.SECONDS_PER_PLACE || 12);
const host = process.env.HOST || 'http://127.0.0.1:8743';
const devices = {
  tablet: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

async function measure([name, duration]) {
  const d = await window.createDriver(name);
  const { car, renderer } = roam;
  const samples = [];
  let maxTriangles = 0,
    maxCalls = 0,
    stopped = 0,
    peak = 0;
  const from = roam.trip;
  return new Promise((resolve, reject) => {
    let start, prev;
    d.drive(0.016);
    roam.setManual(false);
    function frame(now) {
      if (!roam.trip.playing) return reject(Error('Unexpected pause'));
      if (start == null) {
        start = now;
        prev = now;
      }
      const delta = now - prev;
      if (delta > 0) {
        samples.push(delta);
        maxTriangles = Math.max(maxTriangles, renderer.info.render.triangles);
        maxCalls = Math.max(maxCalls, renderer.info.render.calls);
        peak = Math.max(peak, car.state.speed * 3.6);
        stopped = Math.max(stopped, d.stopped);
      }
      prev = now;
      d.drive(Math.min(0.1, delta / 1000));
      if (now - start < duration * 1000) return requestAnimationFrame(frame);
      roam.setManual(true);
      d.release();
      const trip = roam.trip;
      const frames = samples.length,
        ms = now - start,
        sorted = [...samples].sort((a, b) => a - b);
      const fps = (1000 * frames) / ms;
      const msAt = (p) => sorted[Math.floor((frames - 1) * p)];
      const n = (x) => +x.toFixed(2);
      resolve({
        name,
        frames,
        ms: n(ms),
        fps: n(fps),
        p50: n(msAt(0.5)),
        p95: n(msAt(0.95)),
        p99: n(msAt(0.99)),
        max: n(msAt(1)),
        over33: samples.filter((x) => x > 33.45).length,
        metres: n(trip.metres - from.metres),
        peak: n(peak),
        keys: d.keys,
        quality: trip.quality,
        hits: car.state.hits,
        maxCalls,
        maxTriangles,
        tiles: roam.land.tiles.size,
        longestStop: n(stopped),
        step: roam.input.source,
        intervals: samples.map(n),
      });
    }
    requestAnimationFrame(frame);
  });
}

async function suite(engine, label) {
  const device = devices[label];
  const browser =
    engine === 'webkit'
      ? await webkit.launch({ executablePath: process.env.WEBKIT })
      : await chromium.launch({
          executablePath: process.env.CHROME,
          args:
            process.platform === 'darwin'
              ? ['--use-angle=metal', '--enable-gpu']
              : ['--enable-unsafe-swiftshader'],
        });
  const stem = engine + '-' + label;
  try {
    const p = await browser.newPage(device),
      errors = [];
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const boot = performance.now();
    await p.goto(host + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam);
    const info = await p.evaluate(() => {
      const gl = roam.renderer.getContext(),
        dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        dpr: devicePixelRatio,
        width: innerWidth,
        height: innerHeight,
        gpu: gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        ua: navigator.userAgent,
      };
    });
    assert.equal(info.dpr, device.deviceScaleFactor);
    assert.deepEqual({ width: info.width, height: info.height }, device.viewport);
    const result = { engine, label, bootMs: Math.round(performance.now() - boot), ...info, runs: [] };
    console.log(stem, JSON.stringify(result));
    await p.addScriptTag({ path: join(__dirname, 'driver.js') });
    for (const name of process.argv.length > 2 ? process.argv.slice(2) : cases) {
      await p.evaluate(begin, name);
      const run = await p.evaluate(measure, [name, duration]);
      await p.screenshot({ path: join(dir, stem + '-' + name + '.png') });
      result.runs.push(run);
      const { intervals, ...summary } = run;
      console.log(stem, JSON.stringify(summary));
      assert(run.keys >= 2 && run.frames > 0 && run.metres > 1 && run.peak > 1.5 && run.step === 'keyboard');
      // These six measurement windows are all inside a full ring. Reject
      // timings taken on the cheap overview if the server goes away.
      assert.equal(run.tiles, 9, name + ' missing detail tiles');
      assert.equal(run.hits, 0, name + ' collision during measurement');
      assert.deepEqual(errors.slice(0, 3), []);
      fs.writeFileSync(join(root, 'fps-' + stem + '.json'), JSON.stringify(result, null, 2));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const engine of process.env.ENGINE ? [process.env.ENGINE] : ['chromium', 'webkit']) {
    for (const label of process.env.DEVICE ? [process.env.DEVICE] : ['tablet', 'desktop'])
      await suite(engine, label);
  }
})();
