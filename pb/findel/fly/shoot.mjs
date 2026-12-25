/* Findel, fly part: pictures of a landing at chosen moments. One browser, several pages one after the other.
 *   BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node pb/findel/fly/shoot.mjs <job> [job ...]
 * job = name:size:query[:moments]   size ipad|phone|desk|land   moments = comma list out of MOMENTS (default all)
 * e.g. ipad1:ipad:type=narrow&bot=perfect:start,mid,short,flare,roll,card */
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { launchBrowser, startServer } from "../../../scripts/flows/lib.mjs";

const OUT = path.join(os.homedir(), "Library/Caches/findel-work/shots/fly"); fs.mkdirSync(OUT, { recursive: true });
const SIZES = { ipad: [820, 1180], phone: [390, 844], desk: [1440, 900], land: [844, 390], ipadl: [1180, 820] };
export const MOMENTS = {
  start: "ss.time > 2", early: "b.s > -3800", mid: "b.s > -2200", near: "b.s > -900", short: "b.s > -150", thresh: "b.s > 60", flare: "b.y < ss.type.flareH * 0.7", touch: "ss.touch && ss.time > 0 && b.ground", smoke: "ss.touch && b.s > ss.touch.dist + 45", roll: "ss.touch && b.us < 45", slow: "ss.touch && b.us < 15",
  replay25: "stage === 'replay' && (window.__rp = (window.__rp || 0) + 1) > 66",
  replay1: "stage === 'replay'", replay2: "stage === 'replay' && (window.__rp = (window.__rp || 0) + 1) > 48", replay3: "stage === 'replay' && (window.__rp = (window.__rp || 0) + 1) > 85", card: "stage === 'card' && (window.__cd = (window.__cd || 0) + 1) > 3", around: "b.s > -700 && (ss.goAround('side'), b.y > 62)", lost: "stage === 'card' && (window.__cd = (window.__cd || 0) + 1) > 3",
};
process.env.FLOW_CHROME ||= "shell";      // the shell with the Metal flags: real GPU
const server = await startServer(), origin = server.origin || server.url || server, browser = await launchBrowser();
let bad = 0;
try {
  for (const job of process.argv.slice(2)) {
    const [name, size, query, moments] = job.split(":"), [width, height] = SIZES[size];
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: size !== "desk", locale: "lb-LU" }), page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { console.log(`  [${name}] ${m.type()}: ${m.text().slice(0, 300)}`); if (m.type() === "error") bad++; } }); page.on("pageerror", (e) => { bad++; console.log(`  [${name}] ${e.stack?.slice(0, 500)}`); });
    await page.goto(`${origin}/pb/findel/fly/preview.html?shoot&${query}`); await page.waitForFunction("window.__ready", null, { timeout: 60000 });
    for (const m of moments ? moments.split(",") : Object.keys(MOMENTS).filter((k) => k !== "around" && k !== "lost")) {
      const info = await page.evaluate((test) => { window.__rp = 0; return window.__fly.until(test); }, MOMENTS[m] || m);
      if (m === "card") await page.waitForTimeout(1300); else await page.waitForTimeout(260);
      await page.waitForTimeout(80); await page.evaluate(() => { window.__fly.tick(1 / 60); window.__fly.draw(); }); // the cockpit screens redraw by the wall clock
      await page.screenshot({ path: path.join(OUT, `${name}-${m.replace(/\W+/g, "_")}.jpg`), type: "jpeg", quality: 86 });
      console.log(name, m, JSON.stringify(info));
    }
    await context.close();
  }
} finally { await browser.close(); server.close?.(); }
process.exit(bad ? 1 : 0);
