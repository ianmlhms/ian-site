/* Pictures of a tram of Lux Drive from poses in its own frame, the vehicle held still at a place of the line.
 *   node scripts/luxdrive/tram-shot.mjs <outDir> '<poses json>' [query]
 * A pose: { name, track (0/1), s (m along the track, the front of the vehicle; "curve" = the tightest curve), eye: [ahead, right, up], at: [ahead, right, up], fov }
 * (metres from the front of the vehicle on the head of the rail; "ahead" follows the track, so it works beside a vehicle in a curve too). */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer } from "../flows/lib.mjs";

const [outDir, poseArg, query = "q=medium&time=noon&weather=clear"] = process.argv.slice(2);
if (!outDir || !poseArg) throw new Error("usage: tram-shot.mjs <outdir> <poses json|file> [query]");
const poses = JSON.parse(fs.existsSync(poseArg) ? fs.readFileSync(poseArg, "utf8") : poseArg);
fs.mkdirSync(outDir, { recursive: true });
process.env.FLOW_FULL ??= "1";
const [browser, { server, origin }] = await Promise.all([launchBrowser({ fullChromium: true }), startServer()]);
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.goto(`${origin}/pb/lux-drive.html?${query}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.luxReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 100000 });
  await page.click('[data-act="drive"]');
  await page.addStyleTag({ content: "body > *:not(#shell), #shell > *:not(#luxCanvas) { display: none !important; }" });
  for (const pose of poses) {
    const placed = await page.evaluate((p) => {
      const m = window.__lux, sim = m.tramSim, tram = sim.trams[0], track = sim.tracks[p.track || 0];
      sim.realUpdate ??= sim.update;
      const a = { x: 0, z: 0, dx: 0, dz: 0 }, b = { ...a };
      let s = p.s;
      if (s === "curve") {
        let best = 0;
        for (let q = 60; q < track.length - 60; q += 4) {
          track.at(q - 14, a); track.at(q + 14, b);
          const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
          if (turn > best) { best = turn; s = q + 22; }
        }
      }
      Object.assign(tram, { track: p.track || 0, s, v: 0, mode: "dwell", timer: 1e9, hidden: false });
      sim.realUpdate(0); sim.update = () => {};
      const P = ([u, r, h]) => {
        const q = Math.max(0, Math.min(track.length, s + u)); track.at(q, a);
        const over = s + u - q;
        const x = a.x + a.dx * over - a.dz * r, z = a.z + a.dz * over + a.dx * r;
        track.at(Math.min(track.length, s), b);
        return [x, m.surface.height(a.x, a.z) + 0.155 + h, z];
      };
      const e = P(p.eye), t = P(p.at);
      m.teleportNear(e[0], e[2], 300);
      m.setCamera({ x: e[0], y: e[1], z: e[2], tx: t[0], ty: t[1], tz: t[2], fov: p.fov || 45 });
      return { s, eye: e };
    }, pose);
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(400);
      const s = await page.evaluate(() => window.__lux.stats());
      if (i > 4 && s.pending === 0 && s.cityPending === 0) break;
    }
    const stats = await page.evaluate(() => {
      const inst = window.__lux.trams.instanced; let tris = 0, calls = 0;
      for (const m of Object.values(inst)) { if (!m.visible) continue; calls += 1; tris += m.geometry.index.count / 3 * m.geometry.instanceCount; }
      const s = window.__lux.stats(); return { calls: s.calls, triangles: s.triangles, tramCalls: calls, tramTris: tris };
    });
    await page.screenshot({ path: path.join(outDir, `${pose.name}.png`) });
    console.log(pose.name, JSON.stringify(placed), JSON.stringify(stats));
  }
  if (errors.length) console.log("CONSOLE ERRORS:\n" + errors.slice(0, 10).join("\n"));
} finally { await browser.close(); server.close(); }
