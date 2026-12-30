/* Lux Roam inside the arcade frame (srcdoc: no URL of its own): it loads, follows the arcade's language, drives, and keeps the chosen weather. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "luxroam_arcade", fullChromium: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const open = async (lang) => {
      await goto("/pixelbreak.html?g=lux-roam&lang=" + lang);
      await page.waitForFunction(() => document.getElementById("gf")?.contentDocument?.getElementById("go")?.disabled === false, null, { timeout: 60000 });
      return page.frames().find((f) => f.parentFrame());
    };
    let frame = await open("lb");
    expect((await frame.textContent("#drive")) === "Lassfueren", "Luxembourgish in the arcade");
    await frame.selectOption("#weather", "snow"); await shot("menu");
    await frame.click("#go"); await page.waitForTimeout(1500);
    await page.keyboard.down("ArrowUp"); await page.waitForTimeout(3500);
    const speed = Number.parseInt((await frame.textContent("#speed")).trim(), 10); await shot("drive"); await page.keyboard.up("ArrowUp");
    expect(speed > 10, `the arrow keys drive the car (${speed} km/h)`);
    await page.keyboard.press("Escape"); await frame.waitForSelector("#menu:not([hidden])", { timeout: 5000 });
    await frame.fill("#end", "Vianden"); await frame.press("#end", "Enter"); await page.waitForTimeout(800);
    expect(await frame.isHidden("#menu"), "Enter in the destination field starts the trip"); await shot("trip");
    frame = await open("en");
    expect((await frame.textContent("#drive")) === "Start driving", "English in the arcade");
    await page.evaluate(() => SiteLang.set("lb", { remember: false })); await page.waitForTimeout(400);
    expect((await frame.textContent("#drive")) === "Lassfueren" && (await frame.textContent("#weather option:checked")) === "Schnéi", "the arcade's language button reaches the open game");
    expect((await frame.inputValue("#weather")) === "snow" && (await frame.inputValue("#season")) === "winter", "the chosen weather is kept");
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};

runIfMain(import.meta.url, flow);
