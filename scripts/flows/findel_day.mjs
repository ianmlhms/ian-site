/* Findel: the whole first day on an upright iPad: the airport works by itself, offers four jobs by hand (here always left to it) and asks only when there
 * is a choice; then the report, something from the airport shop, and the start of day 2. Waiting is fast-forwarded through the test hook.
 * The jobs themselves are played in findel_first_day.mjs. */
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

    step("play day 1"); const answered = new Set(), offered = new Set(); let lookedAtCard = false;
    for (let i = 0; i < 300 && (await game(() => window.__findel.mode)) === "day"; i++) {
      await game(() => { const g = window.__findel; for (let k = 0; k < 90 && !g.sim.state.over && !g.sim.state.planes.some((p) => p.want || p.hand); k++) g.sim.step(1 / 10); });
      await page.waitForTimeout(250); if (i === 40) await shot("day");
      const hand = page.locator(".fi-pin:not([hidden]) .fi-hand:not([hidden])").first();
      if (await hand.count()) {
        offered.add(await hand.getAttribute("data-job"));
        if (!lookedAtCard) {      // once: the button, the card with the controls, and back without doing it
          await hand.tap({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400);
          if (await page.locator(".fi-howcard").count()) { await shot("howto"); await page.locator(".fi-howcard [data-how=back]").tap(); lookedAtCard = true; expect(await game(() => !window.__findel.flying && window.__findel.mode === "day"), "back from the card stays in the day"); }
          continue;
        }
        await page.locator(".fi-pin:not([hidden]) .fi-skip:not([hidden])").first().tap({ timeout: 800 }).catch(() => {});
        await game(() => { const g = window.__findel; for (let k = 0; k < 30; k++) g.sim.step(1 / 10); }); continue;
      }
      const choice = page.locator(".fi-ask:not([hidden]) .fi-choice").first();      // two planes want the same thing: the card asks
      if (await choice.count()) { await choice.tap({ timeout: 1500 }).catch(() => {}); continue; }
      const want = page.locator(".fi-pin:not([hidden]) .fi-want:not([hidden])").first();
      if (await want.count()) { answered.add(await game(() => window.__findel.sim.state.focus?.want)); await want.tap({ timeout: 1500 }).catch(() => {}); }
    }
    for (const job of ["fly", "marshal", "push", "takeoff"]) expect(offered.has(job), `the day offered by hand: ${job}`);
    expect(lookedAtCard, "the controls card came with the first job");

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
