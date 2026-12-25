/* Findel: no label ever lies on a button. Days 1 to 5 run by themselves at three screen sizes in turn; time is stepped on through the test hook, the labels that
 * only come with play (job result, message, who the camera is on) are called up, and every button is probed at fifteen points: what is on top there must be it. */
import { runIfMain } from "./lib.mjs";

const SIZES = [[1440, 820], [1180, 820], [390, 844]], DAYS = Number(process.env.FINDEL_DAYS || 5);

export const flow = {
  name: "findel_overlap", fullChromium: true, touch: true, measuresFrames: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    const game = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms);
    const found = new Map();
    const check = async (label) => {
      const bad = await game(() => {
        const q = (x) => document.querySelector(x);
        if (window.__findel.mode !== "day" || q(".fi-howcard") || q(".fi-screen:not([hidden])")) return [];      // a card over the whole day is meant to cover it
        const style = document.head.appendChild(Object.assign(document.createElement("style"), { textContent: ".fi *{pointer-events:auto!important}" +
          ".fi .fi-day-layer,.fi .fi-spot,.fi .fi-pins,.fi .fi-pin,.fi .fi-tile,.fi .fi-lead,.fi .fi-hudhost,.fi .fi-hud,.fi .fi-bar,.fi .fi-controls,.fi .fi-ticks,.fi .fi-ticks *,.fi .fi-badges{pointer-events:none!important}" }));      // boxes that only hold things
        const out = [], name = (e) => e.closest(".fi-toast,.fi-goal,.fi-peek,.fi-skipsign,.fi-jobres,.fi-day-guide,.fi-list,.fi-camcard,.fi-ask,.fi-pin,.fi-hud,.fi-badges")?.className.split(" ")[0] || e.className || e.tagName;
        for (const b of document.querySelectorAll(".fi button")) {
          const r = b.getBoundingClientRect(); if (!r.width || getComputedStyle(b).visibility === "hidden") continue;
          let hit = null;
          for (const fx of [0.15, 0.3, 0.5, 0.7, 0.85]) for (const fy of [0.2, 0.5, 0.8]) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
            const top = document.elementFromPoint(x, y); if (top && !b.contains(top) && !b.closest(".fi-ask,.fi-list")?.contains(top)) hit = top;
          }
          if (hit) out.push(`${name(hit)} lies on ${b.className.split(" ")[0] || name(b)} "${b.textContent.trim().slice(0, 24)}"`);
        }
        style.remove();
        return out;
      });
      for (const text of bad) if (!found.has(text)) { found.set(text, label); console.log(`    ${label}: ${text}`); await shot(`overlap-${found.size}`); }
    };

    step("boot"); await goto("/pb/findel.html?test=1");
    await page.waitForFunction(() => document.documentElement.dataset.findelReady, null, { timeout: 60000 });
    await page.tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]");
    await page.waitForFunction(() => window.__findel.mode === "day");
    let samples = 0;
    for (let day = 1; day <= DAYS; day++) {
      step(`day ${day}`);
      for (let i = 0; i < 400 && (await game(() => window.__findel.mode)) === "day"; i++) {
        const [width, height] = SIZES[i % 3]; await page.setViewportSize({ width, height });
        await game(() => { const s = window.__findel.sim; for (let k = 0; k < 25 && !s.state.over; k++) s.step(0.1); });
        await wait(350);
        if (i % 7 === 3) await game(() => { const ui = window.__findel.ui; ui.day.result(3, 500); ui.toast("eventDone", { title: "Gepäckband steet", amount: 100 }); });
        if (i % 11 === 5) await game(() => document.querySelector(".fi-list [data-flight]")?.click());
        await wait(120); samples++; await check(`day ${day} ${width}x${height}`);
        if (i % 11 === 8) await game(() => document.querySelector(".fi-peek:not([hidden])")?.click());
        if (i % 4 === 2) await game(() => document.querySelector(".fi-ask:not([hidden]) .fi-choice")?.click());
      }
      await wait(2500); await page.setViewportSize({ width: 1180, height: 820 });
      await page.tap("[data-a=toAirport]"); await wait(600); await page.tap("[data-a=nextDay]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]");
      await page.waitForFunction(() => window.__findel.mode === "day");
    }
    console.log(`    ${samples} pictures of the screen checked`);
    expect(found.size === 0, `no label lies on a button (${found.size}: ${[...found.keys()].slice(0, 4).join(" | ")})`);
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
