/* Findel: the extras on screen: logbook, the list of landing challenges, a challenge flown to its result, an event with a choice, a special visitor. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "findel_extras", fullChromium: true, touch: true, viewport: { width: 820, height: 1180 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg), ready = () => page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    step("logbook"); await goto("/pb/findel.html?test=1"); await ready();
    await page.tap("[data-v=logbook]"); await page.waitForTimeout(700); await shot("logbook"); await page.tap("[data-a=back]"); await page.waitForTimeout(400);

    step("challenges"); await page.tap("[data-v=practice], [data-a=practice]"); await page.waitForTimeout(700);
    expect((await page.locator(".fi-ch-item").count()) === 12, "twelve challenges are listed"); expect((await page.locator("button[data-a=challenge]").count()) >= 1, "the first one is open"); await shot("challenges");
    await page.locator("button[data-a=challenge]").first().tap(); await page.waitForTimeout(5000); await shot("challenge-fly");
    expect(await game(() => window.__findel.mode === "challenge"), "the challenge starts in the air");
    await page.waitForFunction(() => document.querySelector(".fi-ch-result") || document.querySelector(".ff-card:not([hidden]) button"), null, { timeout: 110000 });
    await shot("challenge-card"); if (!(await page.locator(".fi-ch-result").count())) { await page.locator(".ff-card button").last().tap(); await page.waitForSelector(".fi-ch-result", { timeout: 9000 }); }
    await page.waitForTimeout(900); await shot("challenge-result"); await page.locator("[data-a=challengeBack]").first().tap(); await page.waitForTimeout(500);
    expect((await page.locator(".fi-ch-item").count()) === 12, "back in the list");

    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
