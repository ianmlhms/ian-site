/* Findel: a new player's first six evenings with real taps. Days are ended through the test hook; the report, the shop, every purchase and every
 * "next day" are taps. Checks which groups are on screen, that purchases are saved, that no text leaves its box at four widths, and the console.
 * FINDEL_SHOTS=folder keeps a picture of every step, FINDEL_LANG=en plays in English. */
import fs from "node:fs";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const WIDTHS = [[390, 844], [744, 1133], [1180, 820], [1440, 900]];
const GROUPS = ["vehicles", "stands", "staff", "airlines", "buildings"];

export const flow = {
  name: "findel_evenings", fullChromium: true, touch: true, viewport: { width: 820, height: 1180 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg), out = process.env.FINDEL_SHOTS, lang = process.env.FINDEL_LANG || "lb";
    if (out) fs.mkdirSync(out, { recursive: true });
    await page.addInitScript((l) => localStorage.setItem("site_lang_pref", l), lang);
    const picture = async (name) => { await page.waitForTimeout(1900); await shot(name); if (out) await page.screenshot({ path: path.join(out, `${lang}-${name}.jpg`), type: "jpeg", quality: 80 }); };
    /** every element inside the sheet stays inside it, and no box is narrower than its own words */
    const fits = async (name) => {
      for (const [width, height] of WIDTHS) {
        await page.setViewportSize({ width, height }); await page.waitForTimeout(250);
        const bad = await game(() => {
          const sheet = document.querySelector(".fi-screen > *"), box = sheet.getBoundingClientRect(), list = [];
          for (const e of sheet.querySelectorAll("*")) {
            if (e.closest("svg, .fi-sr, .fi-tabs, .fi-meter, .fi-barcode")) continue;
            const r = e.getBoundingClientRect(); if (!r.width) continue;
            const style = getComputedStyle(e), clipped = e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && style.display !== "inline";
            if (r.right > box.right + 6 || r.left < box.left - 6 || clipped) list.push(`${e.tagName.toLowerCase()}.${e.className} "${e.textContent.trim().slice(0, 30)}"`);
          }
          const screen = document.querySelector(".fi-screen"); if (screen.scrollWidth > screen.clientWidth + 1) list.push("the screen scrolls sideways");
          return list;
        });
        expect(bad.length === 0, `${name} at ${width}px: nothing leaves its box ${bad.slice(0, 3).join(" | ")}`);
        if (out && width === 390) await page.screenshot({ path: path.join(out, `${lang}-${name}-390.jpg`), type: "jpeg", quality: 80 });
      }
      await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(200);
    };
    const playDay = async () => {
      await page.tap("[data-a=go]"); await page.waitForFunction(() => window.__findel.mode === "day");
      for (let i = 0; i < 80 && (await game(() => window.__findel.mode)) === "day"; i++) {
        await game(() => { const s = window.__findel.sim; for (let k = 0; k < 300 && !s.state.over; k++) { s.step(1 / 10); for (const p of s.state.planes) if (p.want && p.want !== "fix") s.command({ type: "want", plane: p.id }); for (const e of s.state.events) if (!e.solving) s.command({ type: "fix", event: e.id }); } });
        await page.waitForTimeout(150);
      }
      await page.waitForSelector(".fi-result", { timeout: 8000 });
    };

    step("boot"); await goto("/pb/findel.html?test=1");
    await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    await page.tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 });
    for (let evening = 1; evening <= 6; evening++) {
      step(`evening ${evening}`); await playDay();
      await picture(`e${evening}-1-report`); await fits(`e${evening}-report`);
      expect((await page.locator(".fi-big3").count()) === (evening <= 3 ? 1 : 0), `evening ${evening}: ${evening <= 3 ? "three big things" : "the full card"}`);
      await page.tap("[data-a=toAirport]"); await page.waitForSelector(".fi-airport"); await picture(`e${evening}-2-shop`); await fits(`e${evening}-shop`);
      const tabs = await page.locator(".fi-tabs [role=tab]").evaluateAll((list) => list.map((b) => b.dataset.v));
      const want = evening === 1 ? [] : evening > 5 ? GROUPS : GROUPS.slice(0, evening);
      expect(tabs.join() === want.join(), `evening ${evening}: groups on screen ${tabs.join() || "none"}`);
      expect((await page.locator(".fi-screen .fi-guide").count()) === (evening <= 5 ? 1 : 0), `evening ${evening}: the guide ${evening <= 5 ? "is there" : "is gone"}`);
      const buy = page.locator(".fi-next [data-a=buy]:not([aria-disabled=true])");
      if (evening === 1) expect((await buy.count()) === 1 && (await page.locator("[data-a=buy]").count()) === 1, "evening 1: one card only, and day 1 pays for it");
      if (await buy.count()) {
        const before = await game(() => window.__findel.career.owned.length); await buy.tap(); await page.waitForSelector(".fi-reveal", { timeout: 5000 });
        await page.waitForTimeout(1200); await picture(`e${evening}-3-new`); await fits(`e${evening}-new`);
        expect(await game((n) => window.__findel.career.owned.length === n + 1 && JSON.parse(localStorage.getItem("findel_save_v1")).c.owned.length === n + 1, before), `evening ${evening}: bought and saved`);
        console.log("    bought:", await page.locator(".fi-reveal").innerText().then((s) => s.replace(/\n/g, " · ")));
        if (evening === 1 || evening > 5) { await page.tap("[data-a=revealClose]"); await page.waitForSelector(".fi-airport"); if (evening === 1) await picture("e1-4-after"); }
      } else console.log("    nothing affordable:", await page.locator(".fi-next").innerText().then((s) => s.replace(/\n/g, " · ")).catch(() => "no card"));
      await page.locator("[data-a=nextDay]").tap(); await page.waitForSelector("[data-a=go]", { timeout: 8000 });
    }
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
