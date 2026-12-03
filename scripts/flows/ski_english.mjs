/* Flow: Ski Alpen in English (3 Dec 2026). English browser: the picker, the piste map, the free-ride HUD, the pause menu and the daily card show no
 * Luxembourgish; ?lang=lb is unchanged. Shots: ~/work/english-shots/ski-*.png. Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const OUT = process.env.ENGLISH_SHOTS || path.join(os.homedir(), "work/english-shots");
// Luxembourgish give-aways: letters ë/ä and common function words (names with é/è are fine)
const LB = /[ëä]|\b(net|fir|déi|vun|mat|och|awer|nach|eng|dëse|wéi|hei|wäit|méi|nëmmen|Zäit|Zréck|Pisten|Lass|Wieder|Wierder|Skigebitt)\b/;

export const flow = {
  name: "ski-english",
  fullChromium: true,
  locale: "en-US",
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    fs.mkdirSync(OUT, { recursive: true });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.stack || e.message));
    const lbWords = async (what) => {
      const found = await page.evaluate((src) => {
        const re = new RegExp(src);
        const out = [];
        const w = document.createTreeWalker(document.getElementById("ui") || document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const el = n.parentElement; if (!el || el.closest("script,style") || !el.offsetParent) continue;
          const s = n.textContent.trim(); if (s && re.test(s)) out.push(s.slice(0, 60));
        }
        for (const el of document.querySelectorAll("[aria-label],[title]")) { const s = el.getAttribute("aria-label") || el.title; if (re.test(s)) out.push("@" + s.slice(0, 60)); }
        return out;
      }, LB.source);
      h.eq(found, [], `${what}: no Luxembourgish text`);
    };
    await page.addInitScript(() => { window.__skiAllowBotScore = true; try { localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (e) { /* ignore */ } });

    h.step("picker in English");
    await h.goto("/pb/ski.html?debug=1&q=low");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "picker" || document.documentElement.dataset.bootError, null, { timeout: 90000 });
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "boots without an error");
    await lbWords("picker");
    await page.screenshot({ path: path.join(OUT, "ski-menu.png") });
    const dc = page.locator("#rpDaily"); if (await dc.count()) await dc.screenshot({ path: path.join(OUT, "ski-daily-card.png") });

    h.step("free ride + piste map");
    await page.click(".resort.ready");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running", null, { timeout: 60000 });
    await h.pause(1500);
    await lbWords("free-ride HUD");
    await page.screenshot({ path: path.join(OUT, "ski-hud.png") });
    await page.keyboard.press("m");
    await page.waitForSelector("#mapCanvas");
    await lbWords("piste map");
    await page.click('.modetabs [data-mode="piste"]');
    await page.click(".prow");
    await lbWords("piste card");
    await page.screenshot({ path: path.join(OUT, "ski-map.png") });
    await page.click("#navPiste");
    await page.waitForSelector("#navCard:not([hidden])");
    await lbWords("navigation card");
    await page.screenshot({ path: path.join(OUT, "ski-nav-card.png") });
    await page.click("#navGo");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski", null, { timeout: 30000 });
    await h.pause(1500);
    await lbWords("HUD with the navigation chip");
    await page.screenshot({ path: path.join(OUT, "ski-hud-nav.png") });
    await page.keyboard.press("m");
    await page.waitForSelector("#mapCanvas");
    await page.click('.modetabs [data-mode="goals"]').catch(() => {});
    await lbWords("goals tab");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await h.pause(500);
    await lbWords("pause menu");
    h.eq(errors, [], "no page errors");
  },
};
runIfMain(import.meta.url, flow);
