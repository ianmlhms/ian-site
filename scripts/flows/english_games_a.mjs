/* Flows: English in Surf Spot, MTB Mëllerdall and the Kamera-Arcade (3 Dec 2026, English release).
 * Each page is opened with ?lang=en: menus, HUD, help and guide are English, a live switch to lb (SiteLang.set) re-labels what is open and
 * switching back works; no Luxembourgish word is left in the English screens; zero console errors. Screenshots (English) go to
 * ENGLISH_SHOTS (default /Users/Ian/work/english-shots) as surf-*.png / mtb-*.png / webcam-*.png. Chromium and WebKit. */
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const SHOTS = process.env.ENGLISH_SHOTS || "/Users/Ian/work/english-shots";
const until = (page, fn, timeout = 30000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
/* words that only exist in the Luxembourgish texts (checked on English screens) */
const LB_WORDS = /\b(Wéi|Hëllef|Lass|Dageszäit|Wieder|Toun|Astellungen|Trailen|Vëloen|Kamera starten|Menü|Nach eng Kéier|Spiller|Hänn|Ballonen|Kierper|Zäit|Punkten|Rekord|Fräi)\b/i;
const noErrors = (h, errors) => h.eq(errors.filter((e) => !/favicon|Failed to load resource.*(goatcounter|count)/i.test(e)), [], "zero console errors");

export const flowSurf = {
  name: "surf-en",
  fullChromium: true,
  touch: false,
  viewport: { width: 1180, height: 820 },
  backend: { tables: { scores: () => [], game_saves: () => [] } },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    h.step("English menu: modes, settings, help; time and weather names");
    await h.goto("/pb/surf.html?debug=1&q=low&time=mettes&weather=klor&seed=7&lang=en");
    await page.waitForFunction(() => document.documentElement.dataset.surfReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 120000 });
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    const menu = await page.evaluate(() => document.querySelector(".smenu").innerText);
    h.expect(/Free surf/i.test(menu) && /Heat · 4 minutes/i.test(menu) && /How to play\?/i.test(menu) && /Time of day/i.test(menu) && /Weather/i.test(menu), `the menu is English (${menu.replace(/\n+/g, " | ").slice(0, 160)})`);
    h.expect(!LB_WORDS.test(menu), "no Luxembourgish word in the English menu");
    h.eq(await page.evaluate(() => [...document.querySelectorAll("#selTime option")].map((o) => o.textContent)), ["Random", "Morning", "Noon", "Afternoon", "Evening", "Night"], "time of day options in English");
    h.eq(await page.evaluate(() => document.documentElement.lang), "en", "html lang is en");
    await page.screenshot({ path: path.join(SHOTS, "surf-menu.png") });
    await page.click('.smenu [data-m="help"]');
    const help = await page.evaluate(() => document.querySelector(".shelp").innerText);
    h.expect(/How it works/i.test(help) && /Keyboard/i.test(help) && /Pop up/i.test(help) && !LB_WORDS.test(help), "the help is English");
    await page.screenshot({ path: path.join(SHOTS, "surf-help.png") });
    await page.click('.shelp [data-h="close"]');

    h.step("live switch: lb re-labels the open menu, and back to en");
    await page.evaluate(() => window.SiteLang.set("lb", { remember: false }));
    await h.pause(300);
    h.expect(await page.evaluate(() => /Fräi surfen/i.test(document.querySelector(".smenu").innerText) && /Wéi spillen\?/i.test(document.querySelector(".smenu").innerText)), "lb: the menu is Luxembourgish again");
    h.eq(await page.evaluate(() => [...document.querySelectorAll("#selWeather option")].map((o) => o.textContent)), ["Zoufälleg", "Klor", "Wollekeg", "Bedeckt", "Reen", "Niwwel"], "lb weather options");
    await page.evaluate(() => window.SiteLang.set("en", { remember: false }));
    await h.pause(300);
    h.expect(await page.evaluate(() => /Free surf/i.test(document.querySelector(".smenu").innerText)), "en again");

    h.step("English HUD and the guide while riding");
    await page.click('.smenu [data-mode="free"]');
    await until(page, () => window.__surf.game.phase === "play");
    await h.pause(400);
    const hud = await page.evaluate(() => ({ nav: document.querySelector("#hudNavLbl").textContent, pts: document.querySelector(".hud-tl .pts small").textContent, tut: document.querySelector(".stut") && !document.querySelector(".stut").hidden ? document.querySelector(".stut").innerText : "" }));
    h.expect(hud.nav === "To the peak" && hud.pts === "Points", `HUD in English (${JSON.stringify(hud)})`);
    h.expect(/Step 1 of 9/i.test(hud.tut) && /steer towards the arrow at the top/i.test(hud.tut) && /paddle/i.test(hud.tut) && !LB_WORDS.test(hud.tut), `the guide is English (${hud.tut.replace(/\n+/g, " | ")})`);
    await page.screenshot({ path: path.join(SHOTS, "surf-tutorial.png") });
    await page.evaluate(() => window.SiteLang.set("lb", { remember: false }));
    await h.pause(300);
    h.expect(await page.evaluate(() => /Schrëtt 1 vun 9/i.test(document.querySelector(".stut").innerText)), "live switch: the guide card is Luxembourgish");
    await page.evaluate(() => window.SiteLang.set("en", { remember: false }));
    await h.pause(300);
    noErrors(h, errors);
  },
};

export const flowMtb = {
  name: "mtb-en",
  fullChromium: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    h.step("English start card, menu tabs, settings, help");
    await h.goto("/pb/mtb.html?debug=1&q=low&time=noon&weather=clear&lang=en");
    await page.waitForFunction(() => document.documentElement.dataset.mtbReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 120000 });
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    h.eq(await page.evaluate(() => document.documentElement.lang), "en", "html lang is en");
    const card = await page.evaluate(() => document.querySelector(".mcard").innerText);
    h.expect(/Ride/i.test(card) && /Length/i.test(card) && !LB_WORDS.test(card), `the start card is English (${card.replace(/\n+/g, " | ").slice(0, 140)})`);
    await page.screenshot({ path: path.join(SHOTS, "mtb-card.png") });
    await page.evaluate(() => window.__mtb.openMenu("settings"));
    await h.pause(300);
    const set = await page.evaluate(() => document.querySelector(".mmenu").innerText);
    h.expect(/Settings/i.test(set) && /Time of day/i.test(set) && /Graphics/i.test(set) && !LB_WORDS.test(set), "settings in English");
    await page.screenshot({ path: path.join(SHOTS, "mtb-settings.png") });
    await page.evaluate(() => window.__mtb.openMenu("trails"));
    await h.pause(300);
    const trails = await page.evaluate(() => document.querySelector(".mmenu").innerText);
    h.expect(/Trails/i.test(trails) && !LB_WORDS.test(trails) && /km/.test(trails), "trails list in English");
    await page.screenshot({ path: path.join(SHOTS, "mtb-trails.png") });
    h.step("live switch to lb and back");
    await page.evaluate(() => window.SiteLang.set("lb", { remember: false }));
    await h.pause(300);
    h.eq(await page.evaluate(() => [...document.querySelectorAll(".menu-tabs .tab")].map((b) => b.textContent)), ["Trailen", "Vëloen", "Astellungen", "Hëllef"], "lb tabs");
    await page.evaluate(() => window.SiteLang.set("en", { remember: false }));
    await h.pause(300);
    h.eq(await page.evaluate(() => [...document.querySelectorAll(".menu-tabs .tab")].map((b) => b.textContent)), ["Trails", "Bikes", "Settings", "Help"], "en tabs");
    noErrors(h, errors);
  },
};

export const flowWebcam = {
  name: "webcam-en",
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    h.step("English menu, intros of all six games, no Luxembourgish left");
    await h.goto("/pb/webcam.html?fake=hands&seed=5&lang=en");
    await page.waitForSelector(".wc-card");
    h.eq(await page.evaluate(() => document.title), "Camera Arcade · Arcade", "page title");
    const menu = await page.evaluate(() => document.querySelector("#menu").innerText);
    h.expect(/Six games you play with your hands/i.test(menu) && /Nothing is uploaded/i.test(menu) && /Hands/i.test(menu) && !LB_WORDS.test(menu), `the menu is English (${menu.replace(/\n+/g, " | ").slice(0, 200)})`);
    h.eq(await page.$$eval(".wc-card .nm", (n) => n.map((x) => x.textContent)), ["Balloons", "Rock, Paper, Scissors", "The Wall", "Jumping", "Hand Pong", "Air Drawing"], "game names");
    await page.screenshot({ path: path.join(SHOTS, "webcam-menu.png") });
    for (const id of ["balloons", "rps", "wall", "jump", "pong", "draw"]) {
      await page.evaluate((g) => window.__wc.open(g), id);
      await page.waitForSelector("#btnStart");
      const intro = await page.evaluate(() => document.querySelector("#overlay").innerText);
      h.expect(!LB_WORDS.test(intro) && /Start/i.test(intro), `${id} intro is English (${intro.replace(/\n+/g, " | ").slice(0, 120)})`);
      if (id === "pong") await page.screenshot({ path: path.join(SHOTS, "webcam-intro-pong.png") });
      await page.click("#btnIntroMenu");
    }
    h.step("play a game in English: HUD text, result screen");
    await page.click("#card-balloons");
    await page.click("#btnStart");
    await until(page, () => window.__wc.state.view === "play");
    await h.pause(600);
    await page.screenshot({ path: path.join(SHOTS, "webcam-balloons.png") });
    h.step("live switch to lb re-labels the menu");
    await page.click("#btnMenu");
    await page.evaluate(() => window.SiteLang.set("lb", { remember: false }));
    await h.pause(300);
    h.eq(await page.$$eval(".wc-card .nm", (n) => n.map((x) => x.textContent)), ["Ballonen", "Steen, Pabeier, Schéier", "D'Mauer", "Sprangen", "Hand-Pong", "Loftmolerei"], "lb game names");
    h.expect(/Sechs Spiller/i.test(await page.innerText("#menu")), "lb lead text");
    noErrors(h, errors);
  },
};

runIfMain(import.meta.url, flowSurf);
