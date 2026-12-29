/* Findel inside the arcade frame (srcdoc: no URL of its own) on a phone: it boots and a tap on a sign is heard. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "findel_arcade", fullChromium: true, touch: true, viewport: { width: 390, height: 844 },
  async run({ page, goto, expect, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await goto("/pixelbreak.html?g=findel");
    await page.waitForFunction(() => { const d = document.getElementById("gf")?.contentDocument?.documentElement; return d && (d.dataset.findelReady || d.dataset.bootError); }, null, { timeout: 60000 });
    const frame = page.frames().find((f) => f.parentFrame());
    expect(!(await frame.evaluate(() => document.documentElement.dataset.bootError)), "it starts in the arcade frame");
    await frame.tap("[data-a=start]"); await frame.waitForSelector("[data-a=go]", { timeout: 8000 }); await frame.tap("[data-a=go]");
    const offer = frame.locator(".fi-pin:not([hidden]) .fi-hand:not([hidden])").first(); await offer.waitFor({ timeout: 15000 }); await offer.tap();
    expect(await frame.waitForSelector(".fi-howcard", { timeout: 5000 }).then(() => true, () => false), "a tap on the first offer is heard"); await shot("arcade");
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};

runIfMain(import.meta.url, flow);
