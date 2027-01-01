// Real frames in WebKit at the size of a school iPad: frame rate, draw calls, triangles, memory (macOS `footprint`), and how fast it starts again.
// node scripts/dagesstreck/performance.cjs [day ...]      needs HOST, WEBKIT and NODE_PATH; LEVEL=low|medium|high
const { execSync } = require('node:child_process'), { webkit } = require('playwright');
const DAYS = process.argv.length > 2 ? process.argv.slice(2) : ['2027-01-02', '2027-01-04', '2027-01-06', '2027-01-08', '2027-01-15'], SECONDS = 9;
const LIMIT = { fps: 50, calls: 200, triangles: 700000, memory: 520, again: 300 };
const pages = () => { try { return execSync("pgrep -f 'webkit.*WebContent'").toString().trim().split('\n'); } catch { return []; /* none is running */ } };
(async () => {
  const others = new Set(pages()), b = await webkit.launch({ executablePath: process.env.WEBKIT }); let bad = 0;
  try {
    const open = async () => { const page = await b.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', (e) => console.log('BAD  page error', e.message, ++bad));
    await page.addInitScript((l) => localStorage.setItem('arcade_gfx', l), process.env.LEVEL || 'medium'); return page; };
    // the page is the largest process that was not there before
    const memory = () => Math.max(...pages().filter((id) => !others.has(id)).map((id) => { try { return Number(execSync('footprint -p ' + id).toString().match(/Footprint: (\d+) MB/)[1]); } catch { return 0; /* it has just ended */ } }));
    let page = null;
    for (const day of DAYS) {
      if (page) await page.close(); page = await open(); const from = Date.now(); await page.goto(`${process.env.HOST}/pb/dagesstreck.html?test&day=${day}`);
      await page.waitForFunction(() => window.dagesstreck && !document.getElementById('play').disabled, null, { timeout: 90000 }); const ready = Date.now() - from;
      const r = await page.evaluate(async (seconds) => {
        const D = dagesstreck; D.drive('gold'); let calls = 0, triangles = 0, frames = 0, slow = 0, last = performance.now(); const start = last;
        await new Promise((done) => { const f = (now) => { frames++; if (now - last > 34) slow++; last = now; calls = Math.max(calls, D.stage.info.calls); triangles = Math.max(triangles, D.stage.info.triangles); now - start < seconds * 1000 ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
        const fps = (frames * 1000) / (last - start), t0 = performance.now(); document.getElementById('restart').click(); await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return { fps, slow, calls, triangles, ratio: D.stage.info.ratio, world: D.found.worldId, again: performance.now() - t0, tick: D.race.tick };
      }, SECONDS);
      r.memory = memory();
      const ok = r.fps >= LIMIT.fps && r.calls <= LIMIT.calls && r.triangles <= LIMIT.triangles && r.memory <= LIMIT.memory && r.again <= LIMIT.again; if (!ok) bad++;
      console.log(ok ? 'ok  ' : 'BAD ', day, r.world.padEnd(10), `ready ${ready} ms, ${r.fps.toFixed(1)} fps, ${r.slow} slow frames, ${r.calls} calls, ${Math.round(r.triangles / 1000)}k triangles, ${r.memory} MB, sharpness ${r.ratio.toFixed(2)}, again in ${Math.round(r.again)} ms`);
    }
    // other days one after the other in the same page. Held = after a forced collection: that must not grow. The peak holds garbage WebKit has not collected yet.
    const peak = [], held = [], collect = async () => { for (let k = 0; k < 2; k++) { await page.requestGC(); await page.waitForTimeout(1200); } held.push(memory()); };
    await collect();
    for (let round = 0; round < 3; round++) {
      for (let n = 1; n <= 7; n++) { await page.evaluate((k) => { document.querySelector(`#days button:nth-child(${k})`).click(); }, n); await page.waitForTimeout(200); await page.waitForFunction(() => !dagesstreck.loading, null, { timeout: 60000 }); await page.waitForTimeout(400); }
      peak.push(memory()); await collect();
    }
    const fine = Math.max(...held) < 250 && held[3] < held[1] + 25; if (!fine) bad++;
    console.log(fine ? 'ok  ' : 'BAD ', `21 other days in one page: held ${held.join(', ')} MB, before collecting ${peak.join(', ')} MB`);
  } finally { await b.close(); }
  process.exit(bad ? 1 : 0);
})();
