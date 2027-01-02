// Real frames in WebKit at the size of a school iPad: frame rate, draw calls, triangles and memory (macOS `footprint`).
// node scripts/stad/performance.cjs        needs HOST, WEBKIT and NODE_PATH as the other tests
const { execSync } = require('node:child_process'),
  { webkit } = require('playwright');
const SECONDS = 7,
  LIMIT = { fps: 45, calls: 180, triangles: 600000, memory: 520 };
// Places with a long view or a lot around: x, z, heading, in the car or on the lever of a tram.
const PLACES = {
  Hamilius: [36978, 74830, 1.5],
  'Pont Adolphe': [36985, 75050, 1.05],
  'Rout Bréck': [37225, 74130, -0.2],
  Gare: [37478, 76112, -0.75],
  Kierchbierg: [38092, 73935, 0.9],
  Grond: [37650, 75115, 0],
  'Lycée Aline Mayrisch': [36010, 75950, 2.2],
  'Hamilius, Auto': [36978, 74830, 1.5, true],
  'Kierchbierg, Auto': [38500, 73790, -0.5, true],
  'Hamilius, Tram': [36978, 74830, 1.5, 'tram'],
};
const pages = () => {
  try {
    return execSync("pgrep -f 'webkit.*WebContent'").toString().trim().split('\n');
  } catch {
    return []; // none is running
  }
};
(async () => {
  const others = new Set(pages()),
    browser = await webkit.launch({ executablePath: process.env.WEBKIT });
  let bad = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', (e) => console.log('BAD  page error', e.message, ++bad));
    const from = Date.now();
    await page.goto(process.env.HOST + '/pb/stad.html?test' + (process.env.SKY || ''));
    await page.waitForFunction(() => window.stad && !document.getElementById('go').disabled, null, { timeout: 90000 });
    console.log('ready after', Date.now() - from, 'ms');
    const [pid] = pages().filter((id) => !others.has(id)),
      memory = () => Number(execSync('footprint -p ' + pid).toString().match(/Footprint: (\d+) MB/)[1]);
    for (const [name, place] of Object.entries(PLACES)) {
      const r = await page.evaluate(
        async ([x, z, heading, car, seconds]) => {
          const S = stad;
          S.begin({ x, z, heading });
          await new Promise((done) => setTimeout(done, 1500));
          if (car === 'tram') {
            // At the nose of the next tram that stands at a stop.
            const { sim } = S.land.transport;
            let tram;
            for (let n = 0; n < 150 && S.ride.near() !== 'driveTram'; n++) {
              tram = sim.trams.find((t) => !t.hidden && t.mode === 'dwell' && t.timer > 5 && t.stop < 20);
              if (tram) {
                const p = S.ride.place(tram, 1.2, 2.3);
                S.put({ x: p.x, z: p.z, heading: p.h });
              }
              await new Promise((done) => setTimeout(done, 400));
            }
            S.use();
            for (let n = 0; n < 60 && S.player.mode !== 'tramcab'; n++) await new Promise((done) => setTimeout(done, 200));
            await new Promise((done) => setTimeout(done, 2000));
          } else if (car) {
            const c = S.vehicles.ownCar,
              side = c.width / 2 + 0.5;
            S.put({ x: c.x - Math.sin(c.h) * side, y: c.y, z: c.z + Math.cos(c.h) * side, heading: c.h });
            S.use();
            await new Promise((done) => setTimeout(done, 2600));
          }
          const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
          key('keydown', 'KeyW');
          key('keydown', 'ShiftLeft');
          let calls = 0,
            triangles = 0,
            frames = 0,
            long = 0,
            last = performance.now();
          const start = last;
          await new Promise((done) => {
            const frame = (now) => {
              frames++;
              long = Math.max(long, now - last);
              last = now;
              calls = Math.max(calls, S.renderer.info.render.calls);
              triangles = Math.max(triangles, S.renderer.info.render.triangles);
              now - start < seconds * 1000 ? requestAnimationFrame(frame) : done();
            };
            requestAnimationFrame(frame);
          });
          key('keyup', 'KeyW');
          key('keyup', 'ShiftLeft');
          return { mode: S.player.mode, fps: (frames * 1000) / (last - start), long, calls, triangles, quality: S.quality, way: Math.hypot(S.player.x - x, S.player.z - z) };
        },
        [...place.slice(0, 3), place[3], SECONDS],
      );
      r.memory = memory();
      const ok = r.fps >= LIMIT.fps && r.calls <= LIMIT.calls && r.triangles <= LIMIT.triangles && r.memory <= LIMIT.memory && r.mode === (place[3] === 'tram' ? 'tramcab' : place[3] ? 'car' : 'foot');
      if (!ok) bad++;
      console.log(ok ? 'ok  ' : 'BAD ', name.padEnd(18), `${r.fps.toFixed(1)} fps, longest ${r.long.toFixed(0)} ms, ${r.calls} calls, ${Math.round(r.triangles / 1000)}k triangles, ${r.memory} MB, sharpness ${r.quality.toFixed(2)}, ${r.mode} ${r.way.toFixed(0)} m`);
    }
  } finally {
    await browser.close();
  }
  process.exit(bad ? 1 : 0);
})();
