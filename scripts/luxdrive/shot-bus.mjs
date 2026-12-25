/* Lux Drive: screenshots of the city buses (the buses stand still for the picture).
 *   BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node scripts/luxdrive/shot-bus.mjs <outdir> <pose.json|inline json array> [query]
 * A pose: { name, bus (index), s (m along its line) or stop (index), doors 0..1, az (deg from its heading: 0 = in front, 90 = the door side), dist, h, look, along, section, fov }
 * or with chase: true the player's own camera, the car at that place. */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
// the cloud container keeps Playwright in /opt/node-tools, the Mac in the global playwright-cli install
const PW_HOME = fs.existsSync("/opt/node-tools/node_modules/playwright") ? "/opt/node-tools/" : "/opt/homebrew/lib/node_modules/@playwright/cli/";
const require = createRequire(PW_HOME);
const { chromium } = require("playwright");
const MIME = { html: "text/html", js: "text/javascript", json: "application/json", css: "text/css", webp: "image/webp", png: "image/png", bin: "application/octet-stream" };

const [outDir, poseArg, query = "q=high&time=noon&weather=clear"] = process.argv.slice(2);
if (!outDir || !poseArg) throw new Error("usage: shot-bus.mjs <outdir> <poses json|file> [query]");
const poses = JSON.parse(fs.existsSync(poseArg) ? fs.readFileSync(poseArg, "utf8") : poseArg);
fs.mkdirSync(outDir, { recursive: true });

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || "/").split("?")[0]);
  const file = path.normalize(path.join(REPO, rel));
  if (!file.startsWith(REPO + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end("nf"); return; }
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1)] || "application/octet-stream");
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
// macOS renders on the Mac's own GPU (Metal: ~6x faster per shot and every tile loaded before the shot); Linux / the cloud keep software GL.
// SHOT_GL=swiftshader forces software rendering anywhere.
const USE_METAL = process.platform === "darwin" && process.env.SHOT_GL !== "swiftshader";
const GL_ARGS = USE_METAL ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const browser = await chromium.launch({ args: [...GL_ARGS, "--mute-audio"] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.goto(`${origin}/pb/lux-drive.html?${query}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.luxReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 240000 });
  if (await page.evaluate(() => document.documentElement.dataset.bootError)) throw new Error("boot error: " + await page.evaluate(() => document.documentElement.dataset.bootError) + "\n" + errors.join("\n"));
  await page.click('[data-act="drive"]');
  // the montages show the world, not the HUD (SHOT_HUD=1 keeps it)
  if (!process.env.SHOT_HUD) await page.addStyleTag({ content: "body > *:not(#shell), #shell > *:not(#luxCanvas) { display: none !important; }" });
  for (const pose of poses) {
    await page.evaluate((p) => {
      const m = window.__lux, sim = m.busSim, bus = sim.buses[p.bus || 0];
      if (!window.__busStep) window.__busStep = sim.update;
      sim.update = () => {};
      m.setCamera(null);
      if (p.s !== undefined) bus.s = p.s;
      if (p.stop !== undefined) bus.s = sim.stops[bus.line][p.stop].s;
      bus.mode = "run"; bus.v = 0; bus.timer = 0;
      sim.setObstacle(null); window.__busStep(1e-4);
      bus.doors = p.doors || 0; bus.brake = p.brake || 0;
      const q = bus.sections[p.section || 0], yaw = Math.atan2(q.dz, q.dx), a = yaw + (p.az || 0) * Math.PI / 180, u = p.along || 0;
      const tx = q.fx + q.dx * u, tz = q.fz + q.dz * u, x = tx + Math.cos(a) * p.dist, z = tz + Math.sin(a) * p.dist, y0 = m.ground.height(tx, tz);
      if (p.chase) { m.car.reset(x, z, p.face === "back" ? yaw + Math.PI : yaw); sim.setObstacle(null); }
      else { m.car.reset(tx + q.dx * 300, tz + q.dz * 300, yaw); m.setCamera({ x, y: Math.max(y0, m.ground.height(x, z)) + (p.h || 1.7), z, tx, ty: y0 + (p.look ?? 1.5), tz, fov: p.fov || 50 }); }
    }, pose);
    const WAIT_ITER = Number(process.env.SHOT_WAIT_ITER) || 30;
    for (let i = 0; i < WAIT_ITER; i++) { await page.waitForTimeout(400); const s = await page.evaluate(() => window.__lux.stats()); if (i > 2 && s.pending === 0 && s.cityPending === 0) break; }
    await page.screenshot({ path: path.join(outDir, `${pose.name}.png`) });
    const st = await page.evaluate(() => { const r = window.__lux.renderer.info.render; return { calls: r.calls, triangles: r.triangles, near: window.__lux.buses.group.children.map((c) => c.count) }; });
    console.log(pose.name, JSON.stringify(st));
  }
  if (errors.length) console.log("ERRORS", errors.slice(0, 6).join("\n"));
} finally { await browser.close(); server.close(); }
