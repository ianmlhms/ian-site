/* Flow: Bus / Zuch stops (29 Nov 2026, "connect-all"). Where the real way between two parts of a resort is a bus or a train (Davos: Parsenn <-> Jakobshorn, ...),
 * data/<rid>/transfers.json has the stops + links. Checked here (Davos, touch, Chromium; WebKit untested while Playwright WebKit is broken on this Mac):
 *   - the stops are in the world (one instanced mesh), the prompt «Mam Bus / Zuch op …» shows when he stands at one, with every link of the stop
 *   - a route planned across the areas has a «Bus / Zuch: A → B, ~N Min» step, the chip says so, the guidance follows it
 *   - taking the bus: fade, the skier stands at the other stop (facing it), the navigation counts the bus step as done (no re-route) and goes on
 *   - «Net elo» dismisses the prompt until he walked away
 * Shots: ~/Library/Caches/ski-work/connect-all/ (LOOK at them). Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const OUT = process.env.SKI_BUS_SHOTS || path.join(os.homedir(), "Library/Caches/ski-work/connect-all");

export const flow = {
  name: "ski-bus",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {
      window.__skiAllowBotScore = true;
      try { localStorage.removeItem("pb_ski_nav_opts"); localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    fs.mkdirSync(OUT, { recursive: true });
    const shot = async (label) => { await h.shot(label); await page.screenshot({ path: path.join(OUT, `${label}.png`) }); };
    const root = (k) => page.evaluate((key) => document.documentElement.dataset[key] || "", k);

    h.step("Davos: boot");
    await h.goto("/pb/ski.html?resort=davos&go=1&debug=1&q=low&timescale=3");
    await page.waitForFunction(() => (document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
    h.eq(await root("bootError"), "", "Davos boots into the free ride");
    const info = await page.evaluate(() => { const t = window.__ski.resort.transfers; return { stops: t ? t.stops.length : 0, links: t ? t.links.length : 0, mesh: !!window.__ski.busStops && window.__ski.busStops.stops.length }; });
    h.expect(info.stops >= 6 && info.links >= 5 && info.mesh === info.stops, `Davos has ${info.stops} bus / train stops and ${info.links} links in the world`);

    // ---- the prompt at a stop
    h.step("the prompt at a stop");
    const at = (id, dx = 0) => page.evaluate(async ([sid, off]) => {
      const s = window.__ski.resort.transfers.stops.find((q) => q.id === sid);
      await window.__ski.teleportTo({ x: s.x - Math.cos(s.heading || 0) * 9 + off, z: s.z - Math.sin(s.heading || 0) * 9, heading: s.heading || 0, kind: "bus", ok: true });
      return s.name;
    }, [id, dx]);
    await at("dd");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running" && !document.getElementById("skiFade")?.classList.contains("on"), null, { timeout: 60000 });
    await page.waitForFunction(() => document.documentElement.dataset.skiBusPrompt === "dd", null, { timeout: 20000 });
    const pr = await page.evaluate(() => { const e = document.getElementById("busPrompt"); const bs = [...e.querySelectorAll("button")]; return { on: e.classList.contains("on"), text: e.textContent, btns: bs.map((b) => b.getBoundingClientRect().height) }; });
    h.expect(pr.on && /op Davos Platz/.test(pr.text), `the prompt: ${pr.text}`);
    h.expect(/Zuch op Davos Platz/.test(pr.text) && /Bus op|Zuch op Klosters/.test(pr.text), "both links of Davos Dorf are offered (train to Davos Platz, train to Klosters)");
    h.expect(pr.btns.every((b) => b >= 38), `buttons are big enough: ${pr.btns.map((b) => Math.round(b)).join(",")}`);
    await h.pause(500);
    await shot("10-bus-stop-prompt");
    // «Net elo»: dismissed
    await page.click("#busPrompt button.no");
    h.expect(await page.evaluate(() => !document.getElementById("busPrompt").classList.contains("on")), "«Net elo» closes the prompt");
    await h.pause(1200);
    await shot("10b-bus-stop-sign-shelter");
    h.expect(await page.evaluate(() => !document.getElementById("busPrompt").classList.contains("on")), "it stays closed while he stands there");

    // ---- take the train
    h.step("take the train");
    await at("dp");
    await page.waitForFunction(() => document.documentElement.dataset.skiBusPrompt === "dp", null, { timeout: 20000 });
    await page.click("#busPrompt button.no");
    await h.pause(300);
    await page.evaluate(() => { document.documentElement.dataset.skiBusGo = ""; });
    await at("dd");
    await page.waitForFunction(() => document.documentElement.dataset.skiBusPrompt === "dd", null, { timeout: 20000 });
    await page.evaluate(() => { const b = [...document.querySelectorAll("#busPrompt button:not(.no)")].find((x) => /Davos Platz/.test(x.textContent)); b.click(); });
    await page.waitForFunction(() => /dd>dp/.test(document.documentElement.dataset.skiBusGo || ""), null, { timeout: 10000 });
    await page.waitForFunction(() => { const s = window.__ski.game.state, t = window.__ski.resort.transfers.stops.find((q) => q.id === "dp"); return s && t && Math.hypot(s.x - t.x, s.z - t.z) < 40 && !document.getElementById("skiFade")?.classList.contains("on"); }, null, { timeout: 60000 });
    h.expect(true, "after the train he stands at Davos Platz");
    await h.pause(1500);
    h.expect(await page.evaluate(() => !document.getElementById("busPrompt").classList.contains("on")), "no prompt right after arriving (he came by it)");
    await shot("11-arrived-davos-platz");

    // ---- navigation across areas: a bus step
    h.step("navigation with a bus step");
    const plan = await page.evaluate(() => {
      const L = window.__ski.modes.lifts.list, a = L.find((l) => l.name === "Parsennbahn 1"), b = L.find((l) => l.name === "Jakobshornbahn Sektion 1");
      const r = window.__ski.navCoach.plan({ type: "lift", lift: b }, undefined, { atBottom: a.id });
      return { ok: r.ok, steps: r.ok ? r.steps.map((s) => ({ type: s.type, text: window.__ski.navCoach.stepText(s) })) : [], text: r.ok ? window.__ski.navCoach.summary(r).text : "" };
    });
    h.expect(plan.ok && plan.steps.some((s) => s.type === "bus" && /^(Zuch|Bus): Davos Dorf/.test(s.text)), `Parsenn -> Jakobshorn plans a bus / train step: ${plan.steps.map((s) => s.text).join(" > ")}`);
    // start guidance from Davos Dorf and follow it: the chip names the bus step
    await at("dd");
    await page.waitForFunction(() => document.documentElement.dataset.skiBusPrompt === "dd", null, { timeout: 20000 });
    await page.evaluate(() => {
      const b = window.__ski.modes.lifts.list.find((l) => l.name === "Jakobshornbahn Sektion 1");
      window.__ski.navCoach.begin({ type: "lift", lift: b });
    });
    await h.pause(900);
    const chip = await page.evaluate(() => { const c = document.getElementById("dgChip"); return c && !c.hidden ? { prog: document.getElementById("dgProg").textContent, title: document.getElementById("dgTitle").textContent, detail: (document.getElementById("dgDetail") || {}).textContent || "" } : null; });
    h.expect(chip && /Zuch: Davos Dorf.*→ Davos Platz/.test(chip.prog + " " + chip.detail), `the chip names the train: ${JSON.stringify(chip)}`);
    await shot("12-nav-chip-train");
    // taking the train from the prompt (still open) completes the step (no re-route)
    await page.evaluate(() => { document.documentElement.dataset.skiNavReroutes = "0"; [...document.querySelectorAll("#busPrompt button:not(.no)")].find((x) => /Davos Platz/.test(x.textContent)).click(); });
    await page.waitForFunction(() => { const s = window.__ski.game.state, t = window.__ski.resort.transfers.stops.find((q) => q.id === "dp"); return s && Math.hypot(s.x - t.x, s.z - t.z) < 40 && !document.getElementById("skiFade")?.classList.contains("on"); }, null, { timeout: 60000 });
    await h.pause(1800);
    const nv = await page.evaluate(() => { const n = window.__ski.navCoach; return { active: n.active, idx: n.tracker ? n.tracker.index : -1, step: n.tracker && n.tracker.state.step ? n.tracker.state.step.type : "", rer: Number(document.documentElement.dataset.skiNavReroutes || 0), steps: n.route ? n.route.steps.map((s) => s.type).join(",") : "" };
    });
    h.expect(nv.active && nv.rer === 0 && nv.idx >= 1, `the train counted as a done step, no re-route: ${JSON.stringify(nv)}`);
    await shot("13-nav-after-train");

    // ---- the big map with the route over the train
    h.step("the map");
    await page.evaluate(() => window.__ski.showMap());
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map" && window.__ski.pisteMap, null, { timeout: 60000 });
    await h.pause(900);
    await shot("14-map-with-bus-route");

    h.eq(errors, [], "no page errors");
  },
};

runIfMain(import.meta.url, flow);
