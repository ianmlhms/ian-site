/* Flow: a reload must not lose progress. The three idle games and Burger hand their last state to the arcade while the
 * page unloads (a postMessage sent then is never delivered). Starts from old saves; the reload happens at once, long
 * before the next 5 s / 15 s save. */
import { runIfMain } from "./lib.mjs";
import { nextTap } from "./burger.mjs";

const OLD = {
  "cookie-clicker": { v: 1, c: 500, tb: 900, tc: 20, u: [1], cu: [1] },
  "idle-empire": { v: 1, cash: 5000, lifetime: 9000, owned: { lemonade: 3 }, managers: {}, investors: 0, ts: 1 },
  "bus-tycoon": { v: 1, p: 400, tb: 900, owned: { school: 2 }, upgrades: [] },
};
const BURGER = { v: 1, day: 1, coins: 40, lifetimeCoins: 40, stars: 0, kit: {}, int: {}, prem: {} };

export const flow = {
  name: "saves-reload", touch: true, viewport: { width: 1080, height: 810 },
  backend: { tables: { game_saves: () => [] } },
  async run(h) {
    const { page } = h;
    const frame = async () => (await page.$("#gf")).contentFrame();
    const local = (id) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), "pb_save_" + id);
    const open = async (id, save, query = "") => {
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); localStorage.setItem(key, JSON.stringify(value)); }, ["pb_save_" + id, save]);
      await h.goto(`/pixelbreak.html?g=${id}${query}`);
      await page.waitForFunction(() => document.getElementById("gf")?.contentDocument?.readyState === "complete" && document.getElementById("gf").contentDocument.querySelector("button, canvas"));
      await h.pause(1500);
    };
    await h.signIn();
    for (const [id, save] of Object.entries(OLD)) {
      h.step(`${id}: old save, reload right away`);
      await open(id, save);
      const before = await page.evaluate(() => Date.now());
      await page.reload();
      const after = await local(id);
      h.expect(after?.savedAt >= before, `the state at the reload reached the local save (${after ? after.savedAt - before : "nothing"})`);
      h.expect((after?.tb ?? 0) >= (save.tb ?? save.lifetime), `not older or emptier than the old save (${after?.tb})`);
    }

    h.step("a newer save written by another tab is not overwritten on the way out");
    await open("cookie-clicker", OLD["cookie-clicker"]);
    await page.evaluate(() => localStorage.setItem("pb_save_cookie-clicker", JSON.stringify({ v: 1, c: 9e6, tb: 9e6, savedAt: Date.now() })));
    await page.reload();
    h.expect((await local("cookie-clicker"))?.tb >= 9e6, "the other tab's progress is still there");

    h.step("burger: takings of the running day survive a reload");
    await open("burger", BURGER, "&burgerTest=1");
    const tap = async (selector) => {
      const box = await (await frame()).$eval(selector, (n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      const offset = await (await page.$("#gf")).boundingBox();
      await page.touchscreen.tap(offset.x + box.x, offset.y + box.y);
    };
    const state = async () => (await frame()).evaluate(() => window.__burgerTest.state());
    await tap("#startButton");
    await (await frame()).evaluate(() => window.__burgerTest.speed(4));
    let s = await state();
    for (const started = Date.now(); s.progress.lifetimeCoins === BURGER.lifetimeCoins && Date.now() - started < 40_000; s = await state()) {
      const selector = nextTap(s);
      if (selector) await tap(selector); else await h.pause(60);
    }
    const earned = s.progress.lifetimeCoins;
    h.expect(earned > BURGER.lifetimeCoins, `something was sold (${earned})`);
    await page.reload();
    h.expect((await local("burger"))?.lifetimeCoins >= earned, "the takings are in the local save");
  },
};

runIfMain(flow, import.meta.url);
