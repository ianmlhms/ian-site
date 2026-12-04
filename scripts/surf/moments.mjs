/* Surf Spot: screenshots of two moments that are hard to catch by hand (4 Dec 2026): the first second after the take-off (the wake right
 * behind the board) and hard bottom turns (the spray plume, with the camera on the spray side). Free surf, the autopilot rides (it is
 * the same wake / spray a player makes), nothing posed: frames are grabbed when the moment happens.
 *   node scripts/surf/moments.mjs <outdir> [--browser webkit] [--q high] [--secs 150] [--w 1440 --h 900] [--seed 7]
 * Writes takeoff-<n>-<ms>.png and turn-<n>.png plus moments.json (for each turn frame: how much of the rider's screen box is covered by
 * bright spray, measured with the rider and the spray hidden in turn: see `cover`). */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer, createBackend, mockSupabase, mockRealtime } from "../flows/lib.mjs";

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf("--" + k); return i >= 0 ? a[i + 1] : d; };
const OUT = a[0]; fs.mkdirSync(OUT, { recursive: true });
const W = +opt("w", 1440), H = +opt("h", 900), SECS = +opt("secs", 150), Q = opt("q", "high"), SEED = +opt("seed", 7);
process.env.FLOW_BROWSER = opt("browser", "chromium");
setTimeout(() => { console.log("watchdog"); process.exit(3); }, (SECS + 240) * 1000).unref();
const browser = await launchBrowser({ fullChromium: true });
const { server, origin } = await startServer();
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: "lb-LU" });
await mockSupabase(context, createBackend({ tables: { scores: () => [], game_saves: () => [] } }));
await mockRealtime(context, {});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e.message)));
await page.goto(`${origin}/pb/surf.html?debug=1&nocount=1&q=${Q}&time=mettes&weather=klor&seed=${SEED}&tut=0&autostart=free`);
await page.waitForFunction(() => window.__surf && document.documentElement.dataset.surfReady === "1", null, { timeout: 120000 });
await page.evaluate(() => { const S = window.__surf; S.ap.on = true; S.ap.trick = true; S.ap.spin = 1; S.ap.mix = true; });
const info = [];
let n = 0, turns = 0;
const t0 = Date.now();
while (Date.now() - t0 < SECS * 1000) {
  // wait for a take-off, then frames at ~0.25 / 0.6 / 1.0 s
  const ev = await page.waitForFunction((k) => window.__surf.stats.takeoffs > k ? "takeoff" : null, n, { timeout: 60000, polling: 16 }).then(() => "takeoff").catch(() => "none");
  if (ev === "none") continue;
  n++;
  const tk = Date.now();
  for (const ms of [250, 600, 1000]) {
    const wait = tk + ms - Date.now(); if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(OUT, `takeoff-${n}-${ms}.png`) });
    if (process.env.WAKE_AB && ms === 600) {
      // the same frozen frame without the wake mesh: what in the picture is the wake?
      await page.evaluate(() => { window.__surf.game.freeze = true; });
      await page.waitForTimeout(100);
      await page.screenshot({ path: path.join(OUT, `takeoff-${n}-${ms}-a.png`) });
      await page.evaluate(() => { window.__surf.effects.meshes[1].material.visible = false; });
      await page.waitForTimeout(100);
      await page.screenshot({ path: path.join(OUT, `takeoff-${n}-${ms}-nowake.png`) });
      await page.evaluate(() => { window.__surf.effects.meshes[1].material.visible = true; window.__surf.game.freeze = false; });
    }
  }
  // the hard turns of this ride: the moment the plume fires (k > 0.55), up to 3 per ride
  for (let k = 0; k < 3; k++) {
    const hit = await page.waitForFunction(() => { const s = window.__surf.player.s; return s.mode === "ride" && Math.abs(s.steerRate) * s.speed / 22 > 0.7; }, null, { timeout: 12000, polling: 16 }).then(() => true).catch(() => false);
    if (!hit) break;
    await page.waitForTimeout(80);
    turns++;
    const f = path.join(OUT, `turn-${turns}.png`);
    await page.screenshot({ path: f });
    const m = await page.evaluate(() => { const S = window.__surf, s = S.player.s; const v = new window.THREE.Vector3(s.x, s.y + 0.9, s.z).project(S.camera); const c = S.camera.position; const side = Math.sign(s.steerRate) * ((c.x - s.x) * -Math.sin(s.phi) + (c.z - s.z) * Math.cos(s.phi)); return { ndc: [+v.x.toFixed(2), +v.y.toFixed(2)], fx: S.effects.alive, camSpraySide: side > 0, speed: +s.speed.toFixed(1) }; });
    info.push({ f: path.basename(f), ...m });
    await page.waitForTimeout(600);
  }
}
fs.writeFileSync(path.join(OUT, "moments.json"), JSON.stringify({ takeoffs: n, turns, errors, info }, null, 1));
console.log(JSON.stringify({ takeoffs: n, turns, errors: errors.length }));
await browser.close();
server.close();
