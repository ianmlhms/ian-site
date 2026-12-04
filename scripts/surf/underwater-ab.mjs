/* Surf Spot: what are the pale boxes under water? (4 Dec 2026) Free surf, the surfer is put just inside the break so the whitewater
 * comes over him; he duck dives (S); while he is under, the frame is frozen and shot with every candidate hidden in turn.
 *   node scripts/surf/underwater-ab.mjs <outdir> [--browser webkit] [--q high] */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer, createBackend, mockSupabase, mockRealtime } from "../flows/lib.mjs";

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf("--" + k); return i >= 0 ? a[i + 1] : d; };
const OUT = a[0]; fs.mkdirSync(OUT, { recursive: true });
process.env.FLOW_BROWSER = opt("browser", "chromium");
setTimeout(() => process.exit(3), 300000).unref();
const browser = await launchBrowser({ fullChromium: true });
const { server, origin } = await startServer();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "lb-LU" });
await mockSupabase(context, createBackend({ tables: { scores: () => [], game_saves: () => [] } }));
await mockRealtime(context, {});
const page = await context.newPage();
await page.goto(`${origin}/pb/surf.html?debug=1&nocount=1&q=${opt("q", "high")}&time=${opt("time", "nomettes")}&weather=wollekeg&seed=33&tut=0&autostart=free`);
await page.waitForFunction(() => window.__surf && document.documentElement.dataset.surfReady === "1", null, { timeout: 120000 });
// wait for a broken wave near the peak, put him in front of its whitewater, duck
await page.evaluate(() => window.__surf.ocean.scheduleNext(4));
await page.waitForTimeout(9000);
await page.evaluate(() => { const S = window.__surf; const w = S.ocean.waves.filter((x) => x.P > 8).sort((p, q) => q.zc - p.zc)[0]; S.player.place(S.ocean.peelX(w) - 8, w.zc - 4, Math.PI / 2); });
await page.keyboard.press("KeyS");
await page.waitForTimeout(900);
await page.evaluate(() => { window.__surf.game.freeze = true; });
await page.waitForTimeout(300);
const info = await page.evaluate(() => ({ under: window.__surf.env.uniforms.uUnder.value, mode: window.__surf.player.s.mode, meshes: window.__surf.scene.children.map((c, i) => `${i}:${c.type}:${c.renderOrder}:${c.visible}`) }));
console.log(JSON.stringify(info));
await page.screenshot({ path: path.join(OUT, "0-all.png") });
const S = window => window;
void S;
const hide = async (name, fn, arg) => { await page.evaluate(fn, arg); await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, `${name}.png`) }); };
await hide("1-no-effects", () => { for (const m of window.__surf.effects.meshes) m.visible = false; window.__surf.__fxOff = true; });
await hide("2-no-water", () => { window.__surf.water().mesh.visible = false; });
await hide("3-no-far", () => { window.__surf.water().far.visible = false; });
await hide("4-no-scene-groups", () => { for (const c of window.__surf.scene.children) if (c.type === "Group") c.visible = false; });
for (const i of [0, 1, 2, 3, 6, 8]) await hide(`5-no-child-${i}`, (k) => { window.__surf.scene.children.forEach((c, j) => { if (j === k) c.visible = false; }); }, i);
await browser.close();
server.close();
