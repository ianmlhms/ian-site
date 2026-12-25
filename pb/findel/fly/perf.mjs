/* Findel, fly part: how long one picture takes (update + render + GPU finish) at iPad size, and what the garbage collector gets.  node pb/findel/fly/perf.mjs [query] (through browser-slot.py) */
import { launchBrowser, startServer } from "../../../scripts/flows/lib.mjs";
process.env.FLOW_CHROME ||= "shell";      // the shell with the Metal flags: real GPU
const server = await startServer(), browser = await launchBrowser();
try {
  const p = await (await browser.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 })).newPage();
  await p.goto(`${server.origin || server.url || server}/pb/findel/fly/preview.html?shoot&bot=perfect&q=medium&${process.argv[2] || "type=wide"}`); await p.waitForFunction("window.__ready", null, { timeout: 60000 });
  console.log(JSON.stringify(await p.evaluate(() => {
    const f = window.__fly, gl = f.renderer.getContext(), px = new Uint8Array(4), out = {};
    for (const [name, stop] of [["far", 0], ["near", -900], ["ground", 420]]) {
      f.until(`b.s > ${stop || -9999}`); const all = [], cpu = [];
      for (let i = 0; i < 90; i++) { const t0 = performance.now(); f.tick(1 / 60); const t1 = performance.now(); f.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t0); cpu.push(t1 - t0); }
      const mid = (a) => +a.sort((x, y) => x - y)[45].toFixed(2); out[name] = { frame: mid(all), worst: +all[88].toFixed(1), update: mid(cpu), calls: f.renderer.info.render.calls, tris: f.renderer.info.render.triangles };
    }
    return out;
  })));
} finally { await browser.close(); server.close?.(); }
process.exit(0);
