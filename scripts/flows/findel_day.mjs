/* Findel: the whole first day, played with taps like a child would: land, stand, service, push, take off, three times; then the report, something from the
 * airport shop, and the start of day 2. Waiting is fast-forwarded through the test hook, every decision is a real tap on the real button. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "findel_day", fullChromium: true, touch: true, viewport: { width: 820, height: 1180 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg);
    step("boot"); await goto("/pb/findel.html?test=1");
    await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    expect(!(await game(() => document.documentElement.dataset.bootError)), "the game starts");
    await page.tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]");
    await page.waitForFunction(() => window.__findel.mode === "day");

    step("play day 1"); const answered = new Set(); let tappedStand = false;
    for (let i = 0; i < 260 && (await game(() => window.__findel.mode)) === "day"; i++) {
      await game(() => { const g = window.__findel; for (let k = 0; k < 90 && !g.sim.state.over && !g.sim.state.planes.some((p) => p.want); k++) g.sim.step(1 / 10); });
      await page.waitForTimeout(120); if (i === 60) await shot("day");
      const want = await game(() => window.__findel.sim.state.focus); if (!want) continue; answered.add(want.want);
      if (want.want === "stand" && !tappedStand) {      // once by tapping the stand itself on the ground
        await page.waitForTimeout(1900);
        const at = await game((id) => { const g = window.__findel, best = g.sim.standOptions(id)[0]; if (!best) return null; const s = g.standById[best], o = g.pick.project(s.x, 0, s.z, {}), b = g.stage.renderer.domElement.getBoundingClientRect(); return { x: o.sx + b.left, y: o.sy + b.top, best }; }, want.plane);
        if (at) { await page.touchscreen.tap(at.x, at.y); await page.waitForTimeout(150); const got = await game((id) => (window.__findel.sim.state.planes.find((p) => p.id === id) || {}).stand, want.plane); expect(got === at.best, `a tap on the stand on the ground takes it (${at.best}, got ${got})`); tappedStand = true; continue; }
      }
      const button = page.locator(`.fi-pin:not([hidden])[data-want="${want.want}"] .fi-want`).first(); await button.tap({ timeout: 1500 }).catch(() => {});
    }
    for (const w of ["land", "stand", "service", "push", "takeoff"]) expect(answered.has(w), `the player was asked to: ${w}`);

    step("report"); expect((await game(() => window.__findel.mode)) === "report", "the day ends with the report");
    const career = await game(() => window.__findel.career); expect(career.day === 2 && career.money > 0, `day 2 comes next and there is money (${career.money})`);
    await page.waitForTimeout(1500); await shot("report"); await page.tap("[data-a=toAirport]"); await page.waitForTimeout(600); await shot("airport");

    step("buy"); await game(() => window.__findel.rich());      // whatever the first day pays, the shop itself is what is tested here
    await page.locator("[data-a=buy]:not([aria-disabled=true])").first().tap(); await page.waitForTimeout(400);
    const owned = await game(() => window.__findel.career.owned.length); expect(owned === 1, `one thing bought (${owned})`);
    expect(await game(() => JSON.parse(localStorage.getItem("findel_save_v1")).c.owned.length === 1), "the purchase is saved");
    await page.tap("[data-a=nextDay]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]"); await page.waitForTimeout(1200);
    expect(await game(() => window.__findel.mode === "day" && window.__findel.sim.state.schedule.length > 3), "day 2 runs"); await shot("day2");
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
