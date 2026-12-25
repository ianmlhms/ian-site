/* Findel: how it looks and what it costs. The day of the week (a mid-size airport) is run to a busy moment, then fixed cameras at fixed times of day and
 * weathers: one picture each (FINDEL_SHOTS=folder keeps them) and the draw calls, triangles and frame time. Fails over the iPad budget of DESIGN.md. */
import fs from "node:fs";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const BUDGET = { calls: 250, triangles: { low: 450000, medium: 450000, high: 650000 } };      // the design sets medium (iPad); high is for computers
const VIEWS = {
  overview: (g) => g.shots.pose("overview"), apron: () => ({ x: 690, z: -380, yaw: -2.2, dist: 170, tilt: 0 }), close: (g, p) => ({ x: p.x, z: p.z, yaw: p.h + 2.6, dist: 62, tilt: -0.05 }),
  runway: (g) => g.shots.pose("runway"), cargo: () => ({ x: 1480, z: -400, yaw: -1.9, dist: 260, tilt: 0 }),
};
const LOOKS = [["dawn", "overview", 6.9, "sun"], ["noon", "apron", 13, "clouds"], ["noon-close", "close", 11, "sun"], ["gold", "runway", 19.6, "sun"], ["rain", "apron", 20.2, "rain"], ["fog", "overview", 8, "fog"],
  ["snow", "apron", 10, "snow"], ["night", "overview", 22.6, "sun"], ["night-close", "close", 22.6, "rain"], ["storm", "cargo", 17, "storm"]];

export const flow = {
  name: "findel_look", fullChromium: true, touch: true, measuresFrames: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step }) {
    const out = process.env.FINDEL_SHOTS, quality = process.env.FINDEL_QUALITY || "medium", only = process.env.FINDEL_ONLY; if (out) fs.mkdirSync(out, { recursive: true });
    if (process.env.FINDEL_SIZE) { const [width, height] = process.env.FINDEL_SIZE.split("x").map(Number); await page.setViewportSize({ width, height }); }
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript((q) => localStorage.setItem("findel_settings_v1", JSON.stringify({ quality: q, sound: false, music: false })), quality);
    step("boot"); await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    await page.tap("[data-a=week]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]"); await page.waitForTimeout(500);
    await page.evaluate(() => { const g = window.__findel; g.shots.cancel(); for (let i = 0; i < 230 * 6; i++) { g.sim.step(1 / 6); for (const p of g.sim.state.planes) if (p.want) g.sim.command({ type: "want", plane: p.id }); } g.sim.events(); });
    for (const [name, view, time, weather] of LOOKS) {
      if (only && !only.split(",").includes(name)) continue; step(name);
      await page.evaluate(([source, time, weather]) => {
        const g = window.__findel, p = g.sim.state.planes.find((q) => q.phase === "parked" && q.service && q.service.pax > 0 && q.service.pax < 1) || g.sim.state.planes.find((q) => q.phase === "parked") || g.sim.state.planes[0];
        g.freeze(time, weather); g.rig.jump({ tilt: 0, ...new Function("g", "p", `return (${source})(g, p)`)(g, p) });
      }, [VIEWS[view].toString(), time, weather]);
      await page.waitForTimeout(1600);
      const cost = await page.evaluate(async () => { const g = window.__findel, t = []; for (let i = 0; i < 40; i++) { const a = performance.now(); await new Promise(requestAnimationFrame); t.push(performance.now() - a); } t.sort((a, b) => a - b); return { calls: g.stage.info.calls, triangles: g.stage.info.triangles, ms: +t[20].toFixed(1), slow: +t[37].toFixed(1), cpu: +g.stage.info.cpu.toFixed(1) }; });
      expect(cost.calls <= BUDGET.calls && cost.triangles <= BUDGET.triangles[quality], `${name}: ${cost.calls} draw calls, ${Math.round(cost.triangles / 1000)}k triangles, ${cost.ms} ms (slowest ${cost.slow}), script ${cost.cpu} ms`);
      if (out) await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 82 });
    }
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};

runIfMain(import.meta.url, flow);
