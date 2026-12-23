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

let cloud = null;   // the signed-in player's cloud row
const cloudWrites = [];

export const flow = {
  name: "saves-reload", touch: true, viewport: { width: 1080, height: 810 },
  backend: {
    tables: {
      game_saves: ({ method, body }) => {
        if (method === "GET") return cloud ? [{ data: cloud }] : [];
        const row = [].concat(body)[0];
        if (row?.data) cloudWrites.push(row.data);
        return [];
      },
    },
  },
  async run(h) {
    const { page } = h;
    const frame = async () => (await page.$("#gf")).contentFrame();
    const local = (id) => page.evaluate((key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return "broken"; } }, "pb_save_" + id);
    const open = async (id, save, query = "") => {
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); if (value !== null) localStorage.setItem(key, value); }, ["pb_save_" + id, typeof save === "string" || save === null ? save : JSON.stringify(save)]);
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

    for (const [id, old] of Object.entries({ ...OLD, burger: BURGER })) {
      for (const [label, save] of [["no save", null], ["a broken save", '{"v":1,"tb":']]) {
        h.step(`${id}: ${label}, reload right away`);
        await open(id, save);
        await page.reload();
        const after = await local(id);
        h.expect(after === null || after === "broken" || after.v === 1, `nothing unreadable is written (${JSON.stringify(after).slice(0, 60)})`);
      }

      h.step(`${id}: a newer cloud save is not beaten by the older local one`);
      const tb = (old.tb ?? old.lifetime ?? old.lifetimeCoins) * 1000;
      cloud = { ...old, v: 1, tb, lifetime: tb, lifetimeCoins: tb, savedAt: Date.now() };
      cloudWrites.length = 0;
      await open(id, old, id === "burger" ? "&burgerTest=1" : "");
      await h.pause(1000);
      await page.reload();
      // Burger does not send a cloud save back to the hub until it changes: its local copy may stay as it was, never half of each
      const kept = await local(id);
      h.expect(kept?.tb >= tb || (id === "burger" && kept?.lifetimeCoins === old.lifetimeCoins), `the local save took over the cloud progress or is untouched (${kept?.tb ?? kept?.lifetimeCoins})`);
      if (id === "burger") {
        await h.pause(1500);
        const shown = await (await frame()).evaluate(() => window.__burgerTest.state().progress.lifetimeCoins);
        h.eq(shown, tb, "after the reload the game has the cloud progress");
      }
      await h.pause(4000);
      h.expect(cloudWrites.every((row) => row.tb >= tb), `no older save went to the cloud (${cloudWrites.map((row) => row.tb).join(",") || "no writes"})`);
      cloud = null;
    }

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
