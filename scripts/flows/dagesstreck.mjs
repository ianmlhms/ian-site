/* Dagesstreck: start, drive a whole run with the driver of a medal, result, start again, medal and ghost, back to the gate, language, touch, other day. */
import { runIfMain } from "./lib.mjs";

const DAY = "2027-01-05";
export const flow = {
  name: "dagesstreck", fullChromium: true, viewport: { width: 1180, height: 820 }, touch: true,
  async run({ page, goto, expect, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const ready = () => page.waitForFunction(() => window.dagesstreck && !dagesstreck.loading && !document.getElementById("play").disabled, null, { timeout: 90000 });
    const get = (f) => page.evaluate(f), until = (f, timeout = 60000) => page.waitForFunction(f, null, { timeout });
    // the clock of the page runs faster than the one on the wall: the steps stay the same, so a run stays the same
    const fast = () => page.evaluate(() => { dagesstreck.speed = 6; }), slow = () => page.evaluate(() => { dagesstreck.speed = 1; });
    await goto(`/pb/dagesstreck.html?test&lang=lb&day=${DAY}`); await ready(); await shot("menu");
    expect((await page.textContent("#playText")) === "Fueren" && (await page.textContent("#where")) === "Schmelz", "the menu is Luxembourgish and names the world");
    expect(!/board|Rangl|Klassement/i.test(await page.textContent("body").then((s) => s.replace(/<[^>]*>/g, ""))) || (await page.isHidden("#board")), "nothing promises a board");

    // by hand: the clock waits for the gas, W drives, B goes back, R starts again at once
    await page.click("#play"); await page.waitForTimeout(600);
    expect((await get(() => dagesstreck.race.tick)) === 0 && (await page.isVisible("#hint")), "the clock waits for the first gas");
    await page.keyboard.down("w"); await page.waitForTimeout(1800); await page.keyboard.up("w");
    expect((await get(() => dagesstreck.race.car.forward)) > 8 && (await page.isHidden("#hint")), "W drives the car"); await shot("drive");
    await page.keyboard.press("b"); await page.waitForTimeout(200); expect((await get(() => dagesstreck.race.falls)) === 1, "B goes back to the gate");
    const again = await get(async () => { const t = performance.now(); dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", bubbles: true })); await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))); dispatchEvent(new KeyboardEvent("keyup", { code: "KeyR", bubbles: true })); return { ms: performance.now() - t, tick: dagesstreck.race.tick }; });
    expect(again.ms < 300 && again.tick === 0, `R starts again at once (${Math.round(again.ms)} ms)`);
    await page.keyboard.press("Escape"); await page.waitForSelector("#pause:not([hidden])"); await page.click("#leave"); await page.waitForSelector("#menu:not([hidden])");

    // the driver of bronze to the finish
    await fast(); await get(() => dagesstreck.drive("bronze")); await until(() => dagesstreck.mode === "result"); await slow(); await shot("result");
    const first = await get(() => ({ ms: dagesstreck.race.ms, want: dagesstreck.found.medals.bronze.ms, card: dagesstreck.card(), parts: document.querySelectorAll("#parts li").length, gates: dagesstreck.found.track.gates.length - 1 }));
    expect(first.ms === first.want, `the log drives the same run on the screen (${first.ms} ms)`); expect((await page.textContent("#headline")) === "Bronze!", "bronze for the time of bronze");
    expect(first.parts === first.gates, "one bar for each section"); expect(/Dagesstreck/.test(first.card) && /🥉/u.test(first.card) && !/@/.test(first.card), "the card is plain text");
    // silver beats it: the own ghost drives along and the gap shows
    await fast(); await get(() => dagesstreck.drive("silver")); await until(() => dagesstreck.race.gate === 1); await slow(); await page.waitForTimeout(120);
    expect(await page.isVisible("#gap.ahead"), "the gap at the gate against the own best run"); await shot("gap");
    await fast(); await until(() => dagesstreck.mode === "result"); await slow(); expect((await page.textContent("#headline")) === "Sëlwer!", "silver is a new medal");
    await page.keyboard.press("Enter"); await page.waitForTimeout(150); expect((await get(() => dagesstreck.mode)) === "drive", "Enter starts again");
    await page.keyboard.press("Escape"); await page.click("#leave"); await page.waitForTimeout(200);
    expect(await page.isVisible("#goals li.got") && !/nach keng/.test(await page.textContent("#mine")), "the menu shows the time and the medals"); expect(await page.isEnabled("#cars button:nth-child(2)"), "the first medal opens a car");
    await page.click("#cars button:nth-child(2)"); await page.waitForTimeout(500); await shot("car");

    // another day, English, and the save after a reload
    await page.click("#days button:nth-child(3)"); await page.waitForTimeout(150); await ready(); expect((await get(() => dagesstreck.found.day)) !== DAY && (await page.textContent("#fun")).length > 10, "another day for fun");
    await goto(`/pb/dagesstreck.html?test&lang=en&day=${DAY}`); await ready(); expect((await page.textContent("#playText")) === "Drive" && /\d:\d\d\.\d\d/.test(await page.textContent("#mine")), "English, and the best time is still there");

    // fingers
    await page.tap("#play"); await page.waitForTimeout(300);
    await get(() => { const touch = (sel, id, u) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", pointerId: id, clientX: r.x + r.width * u, clientY: r.y + r.height / 2 })); }; touch("#touchControls [data-btn=throttle]", 4, 0.5); touch("#touchControls .pad", 5, 0.6); });
    await page.waitForTimeout(1600); await get(() => dispatchEvent(new Event("blur")));
    expect((await get(() => dagesstreck.race.car.forward)) > 6, "the pedals on the screen drive"); await shot("touch");
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};

runIfMain(import.meta.url, flow);
