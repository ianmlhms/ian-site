/* Flow — English for the casino online games (roulette, blackjack, reversi), solo pages (?ai=1):
 * ?lang=en shows English everywhere, ?lang=lb is unchanged, and a live switch (SiteLang.set) re-paints without a reload. */
import { runIfMain } from "./lib.mjs";

const LB_WORDS = /\b(Spill starten|Ronnen|Jetonen|Asaz|Waart|Géigner|Computer denkt|Fäerdeg|Raum|Nach eng|Zuch|Dësch|Rout|Schwaarz|Wäiss)\b/;
const body = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

export const flow = {
  name: "online-c-english",
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    h.step("roulette solo: English start screen, no Luxembourgish, switch live to lb and back");
    await page.goto(h.origin + "/roulette.html?ai=1&lang=en", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#startBtn");
    let t = await body(page);
    h.expect(/start game/i.test(t) && /rounds/i.test(t) && /chips/i.test(t), "start screen is English");
    h.expect(!LB_WORDS.test(t), "no Luxembourgish word on the English start screen");
    await page.click("#startBtn");
    await page.waitForSelector("#tbl .cell");
    t = await body(page);
    h.expect(/Round 1/.test(t) && /Red/.test(t) && /Black/.test(t) && /Column 1/.test(t) && /Dozen 1/.test(t) && /Clear/.test(t) && /Done/.test(t), "table is English");
    h.expect(!LB_WORDS.test(t), "no Luxembourgish word on the English table");
    await page.evaluate(() => SiteLang.set("lb", { remember: false }));
    await page.waitForFunction(() => /Ronn 1/.test(document.body.innerText));
    t = await body(page);
    h.expect(/Rout/.test(t) && /Schwaarz/.test(t) && /Kolonn 1/.test(t) && /Ewech/.test(t), "live switch to lb repaints the table");
    await page.evaluate(() => SiteLang.set("en", { remember: false }));
    await page.waitForFunction(() => /Round 1/.test(document.body.innerText));
    await page.screenshot({ path: "/Users/Ian/work/english-shots/online-c-roulette.png" });

    h.step("roulette solo: the final screen is English");
    await page.addInitScript(() => { window.__casinoTest = { betMs: 300, spinMs: 200, resultMs: 200 }; });
    await page.goto(h.origin + "/roulette.html?ai=1&lang=en", { waitUntil: "domcontentloaded" });
    await page.click('#wait .seg:first-of-type button >> nth=0').catch(() => {});
    await page.click("#startBtn");
    await page.waitForSelector("#over:not([hidden]) #againBtn", { timeout: 30000 });
    t = await body(page);
    h.expect(/play again/i.test(t) && /(ahead|behind|bank wins)/i.test(t) && /Chips/.test(t), "final screen is English");
    h.expect(!LB_WORDS.test(t), "no Luxembourgish word on the final screen");

    h.step("blackjack solo: English");
    await page.goto(h.origin + "/blackjack.html?ai=1&lang=en", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#startBtn");
    t = await body(page);
    h.expect(/You against the dealer/.test(t) && /Start game/.test(t), "start screen is English");
    h.expect(!LB_WORDS.test(t), "no Luxembourgish word on the English start screen");
    await page.click("#startBtn");
    await page.waitForSelector("#betGo");
    t = await body(page);
    h.expect(/Betting/.test(t) && /Bet \d+/.test(t) && /Time:/.test(t), "betting screen is English");
    h.expect(!LB_WORDS.test(t), "no Luxembourgish word on the English betting screen");
    await page.click("#betGo");
    await page.waitForSelector("#actions, #banner, [data-phase=result]", { timeout: 20000 }).catch(() => {});
    await page.screenshot({ path: "/Users/Ian/work/english-shots/online-c-blackjack.png" });
    await page.goto(h.origin + "/blackjack.html?ai=1&lang=lb", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#startBtn");
    h.expect(/Spill starten/.test(await body(page)), "?lang=lb is unchanged");

    h.step("reversi solo: English");
    await page.goto(h.origin + "/reversi.html?ai=1&lang=en", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#board .cell");
    t = await body(page);
    h.expect(/Reversi – against the computer/.test(t) && /Your turn/.test(t), "status is English");
    h.expect(await page.getAttribute("#board", "aria-label").then((a) => /Reversi board, 8 by 8/.test(a)), "board label is English");
    await page.screenshot({ path: "/Users/Ian/work/english-shots/online-c-reversi.png" });
    await page.goto(h.origin + "/reversi.html?ai=1&lang=lb", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#board .cell");
    h.expect(/Du bass drun/.test(await body(page)), "?lang=lb is unchanged");
    h.expect(errors.length === 0, "no page errors " + errors.join("|"));
  },
};
runIfMain(import.meta.url, flow);
