/* Flow: Ski Alpen «Wäitste Skifuerer» (28 Nov 2026): the lifetime DISTANCE skied (modes/distance.js; server scripts/ski-distance-v1.sql, the RPCs
 * ski_distance_submit / ski_distance_board over the arcade's RPC bridge, mocked here like the server: one row per player, the larger value per
 * resort wins, top 20 + your own row).
 *   guest (standalone page)   the player's OWN skiing (keys) raises the total (saved: progress.dist, per resort), a lift ride does not, a teleport
 *                             does not, the scripted skier (bot / override) does not; the Ziler tab shows the own km and the guest hint, 0 requests
 *   guest (arcade frame)      the board is public to read (rows, no own row), nothing is submitted
 *   signed in (arcade frame)  the first tick submits {resort: metres} (matches the save), a second tick inside 3 min sends nothing, hiding the page
 *                             (flush) sends again; the Ziler tab: own km with one decimal, top 20 + a gap row + your place, the area tab asks for
 *                             that resort; the 🏆 dialog of the arcade lists the same board under the piste board
 *   real database             an anonymous call of the REAL board function parses with the game's reader (the table is empty or not: both
 *                             fine), an anonymous submit is refused; nothing is written
 * Node: stepMetres / tracker rules (crash, ride, jump, scripted), cloud k. Zero page errors. */
import { runIfMain, REPO } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const imp = (p) => import(pathToFileURL(path.join(REPO, "pb/ski", p)).href);
const OTHERS = ["Emma", "Max", "Lena", "Tom", "Anna", "Jo", "Sara", "Luc", "Mia", "Paul", "Nora", "Sam", "Zoe", "Ben", "Eva", "Leo", "Ida", "Kim", "Joe", "Liv", "Ron", "Uli", "Fee", "Tim", "Pit"];

// the mock server: the others fixed, "Du" = the larger value per resort of everything submitted
const state = { self: {}, submits: [], boards: [] };
const rows = (resort) => {
  const list = OTHERS.map((name, i) => ({ name, m: (resort ? 300000 : 900000) - i * 11000 }));
  const mine = resort ? state.self[resort] || 0 : Object.values(state.self).reduce((a, b) => a + b, 0);
  if (mine > 0) list.push({ name: "Du", m: mine, self: true });
  return list.sort((a, b) => b.m - a.m).map((r, i, all) => ({ rank: i + 1, username: r.name, metres: r.m, is_self: !!r.self, total: all.length })).filter((r) => r.rank <= 20 || r.is_self);
};
const rpc = {
  ski_distance_submit: ({ p_by }) => {
    state.submits.push({ ...p_by });
    for (const [k, v] of Object.entries(p_by)) state.self[k] = Math.max(state.self[k] || 0, v);
    return { total_m: Object.values(state.self).reduce((a, b) => a + b, 0), by_resort: state.self, accepted_m: 0, clamped: false };
  },
  ski_distance_board: ({ p_resort }) => { state.boards.push(p_resort || null); return rows(p_resort || null); },
};

export const flow = {
  name: "ski-distance-board",
  fullChromium: true,
  viewport: { width: 1180, height: 820 },
  backend: { rpc },
  async run(h) {
    const { page } = h;
    state.self = {}; state.submits.length = 0; state.boards.length = 0;
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(() => { try { localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (error) { /* ignore */ } });
    const gameFrame = async () => {
      await page.waitForFunction(() => { const d = document.getElementById("gf")?.contentDocument; return !!(d && d.documentElement && d.documentElement.dataset.skiReady === "1"); }, null, { timeout: 120000 });
      return page.frames().find((f) => f.url() === "about:srcdoc");
    };
    const dist = (t) => t.evaluate(() => { window.__ski.modes.distance.tick(false); return window.__ski.progress().dist; });
    const total = (d) => Object.values(d || {}).reduce((a, b) => a + b, 0);
    // the player's own keys (the game listens on window): hold the push + tuck keys for ms
    const ski = async (t, ms) => {
      await t.evaluate(() => { for (const code of ["ArrowUp", "Space"]) window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true })); });
      await page.waitForTimeout(ms);
      await t.evaluate(() => { for (const code of ["ArrowUp", "Space"]) window.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true, cancelable: true })); });
    };
    const toLift = async (t) => {
      await t.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 90000 });
      await t.click('.modetabs [data-mode="freeride"]');
      await t.waitForSelector(".lrow");
      const liftId = await t.evaluate(() => { const l = window.__ski.modes.lifts.list.find((x) => /Grattalu/.test(x.name)) || window.__ski.modes.lifts.list[0]; return l.id; });
      await t.evaluate(() => window.__ski.explore.discoverAll());
      await t.click(`.lrow[data-lift="${liftId}"]`);
      await t.waitForFunction(() => document.documentElement.dataset.skiFreeReady === "1", null, { timeout: 60000 });
      await t.click("#freeStart");
      await t.waitForFunction(() => window.__ski.game.mode === "freeride" && window.__ski.game.phase === "running", null, { timeout: 15000 });
    };
    // a long piste, a point of it (s metres down) with its heading
    const spotOn = (t, s) => t.evaluate((at) => {
      const p = window.__ski.pistes.list.filter((q) => q.length > 900).sort((a, b) => b.src.drop / b.length - a.src.drop / a.length)[0];
      const a = p.at(Math.min(at, p.length - 60), {});
      return { x: a.x, z: a.z, heading: Math.atan2(a.dz, a.dx), len: p.length };
    }, s);

    h.step("rules in Node: what counts as skiing (stepMetres), the tracker drops scripted input, cleanDist / fmtKm");
    {
      const D = await imp("modes/distance.js");
      const s0 = { x: 0, z: 0, crash: 0 };
      h.eq(D.stepMetres(s0, { x: 1.5, z: 2, crash: 0 }), 2.5, "a normal step counts its horizontal length");
      h.eq([D.stepMetres(s0, { x: 3, z: 0, crash: 1 }), D.stepMetres({ ...s0, crash: 2 }, { x: 3, z: 0, crash: 0 }), D.stepMetres(s0, { x: 3, z: 0, crash: 0, ride: true })], [0, 0, 0], "a crash or a lift ride counts nothing");
      h.eq([D.stepMetres(s0, { x: 400, z: 0, crash: 0 }), D.stepMetres(s0, { x: NaN, z: 0, crash: 0 }), D.stepMetres(null, s0)], [0, 0, 0], "a jump (teleport / respawn), NaN and no state count nothing");
      let saved = { dist: {} };
      const store = { get: () => saved, set: (p) => { saved = p; } };
      const t = D.createDistanceTracker({ store, getRid: () => "killy", board: { available: false, submit: async () => false }, win: null });
      for (let i = 0; i < 100; i++) t.add({ x: i, z: 0, crash: 0 }, { x: i + 0.5, z: 0, crash: 0 });
      t.tick(true);
      h.eq(saved.dist, {}, "scripted: what was counted is dropped");
      for (let i = 0; i < 100; i++) t.add({ x: i, z: 0, crash: 0 }, { x: i + 0.5, z: 0, crash: 0 });
      t.tick(false);
      h.eq(saved.dist, { killy: 50 }, "own skiing: 100 steps x 0.5 m = 50 m saved");
      h.eq([D.fmtKm(12345), D.fmtKm(0), D.fmtKm(1234567)], ["12,3 km", "0,0 km", "1.234,6 km"], "km with one decimal (Luxembourg style)");
      h.eq(D.cleanDist({ killy: 5.9, "!!": 3, zermatt: -1, laax: 1e12 }), { killy: 5, laax: 1e8 }, "cleanDist drops bad keys / negatives, floors, caps");
    }

    h.step("guest (standalone page): own skiing counts, a lift ride / a teleport / the scripted skier do not");
    await h.goto("/pb/ski.html?resort=killy&map=1&debug=1&timescale=2&q=low");
    await toLift(page);
    h.eq(total(await dist(page)), 0, "a new save starts at 0 km");
    // 1. a lift ride: hundreds of metres, nothing counted
    await page.waitForFunction(() => !document.getElementById("liftBtn").hidden, null, { timeout: 8000 });
    await page.click("#liftBtn");
    await page.waitForFunction(() => window.__ski.ride && window.__ski.ride.canSkip, null, { timeout: 20000 });
    await page.click("#rSkip");
    await page.waitForFunction(() => window.__ski.game.phase === "running" && document.documentElement.dataset.skiLifts === "1", null, { timeout: 40000 });
    h.eq(total(await dist(page)), 0, "a lift ride (1 lift, hundreds of metres up) adds 0 km");
    // 2. own skiing
    const spot = await spotOn(page, 300);
    await page.evaluate((s) => window.__ski.place(s.x, s.z, s.heading), spot);
    await page.waitForTimeout(300);
    const s0 = await page.evaluate(() => window.__ski.modes.freeRun.stats.distance);
    await ski(page, 5000);
    const d1 = total(await dist(page));
    const s1 = await page.evaluate(() => window.__ski.modes.freeRun.stats.distance);
    h.expect(d1 > 60, `skiing 5 s on a piste: ${d1} m counted`);
    h.expect(Math.abs(d1 - (s1 - s0)) <= 0.04 * (s1 - s0) + 12, `the lifetime counter agrees with the HUD's session counter (${d1} m vs ${Math.round(s1 - s0)} m)`);
    const per = await dist(page);
    h.eq(Object.keys(per), ["killy"], "saved per resort (killy)");
    await h.shot("guest-skiing");
    // 3. a teleport: 1+ km away in one step, no hold, no key
    const far = await page.evaluate(() => { const p = window.__ski.pistes.list.filter((q) => q.length > 900).sort((a, b) => a.length - b.length).pop(); const a = p.at(p.length - 80, {}); return { x: a.x, z: a.z, heading: Math.atan2(a.dz, a.dx), jump: Math.hypot(a.x - window.__ski.state.x, a.z - window.__ski.state.z) }; });
    await page.evaluate((s) => window.__ski.place(s.x, s.z, s.heading), far);
    await page.waitForTimeout(700);
    const d2 = total(await dist(page));
    h.expect(far.jump > 300 && d2 - d1 < 80, `a teleport of ${Math.round(far.jump)} m adds only what the slide after it covers (${d2 - d1} m)`);
    // 4. scripted: override input and the bot
    await page.evaluate(() => window.__ski.setInput({ steer: 0, tuck: 1, brake: 0, push: 1, jump: false }));
    await page.waitForTimeout(3500);
    await page.evaluate(() => window.__ski.setInput(null));
    const d3 = total(await dist(page));
    h.eq(d3, d2, `the scripted skier (override) adds nothing (${d3 - d2} m)`);
    await page.evaluate(async () => { const { createBot } = await import("/pb/ski/bot.js"); const s = window.__ski.state; const n = window.__ski.pistes.nearest(s.x, s.z, 250); if (n) window.__ski.game.bot = createBot(n.piste); });
    await page.waitForTimeout(3500);
    await page.evaluate(() => { window.__ski.game.bot = null; });
    const d4 = total(await dist(page));
    h.eq(d4, d3, `the bot adds nothing (${d4 - d3} m)`);
    // 5. saved on this device, still there after a reload; the Ziler tab shows it, guest hint, 0 requests
    await page.evaluate(() => window.__ski.modes.distance.flush());
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pb_ski_save")).dist);
    h.eq(total(stored), d4, "the save in localStorage has the total");
    await h.goto("/pb/ski.html?resort=killy&map=1&debug=1&q=low");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 90000 });
    await page.click('.modetabs [data-mode="goals"]');
    await page.waitForSelector("#distMine b");
    const mine = (await page.textContent("#distMine")).replace(/\s+/g, " ").trim();
    h.expect(new RegExp(`^${(d4 / 1000).toLocaleString("de-LU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace(".", "\\.")} km gefuer`).test(mine), `the Ziler header after a reload: "${mine}"`);
    await page.waitForSelector("#distBoard [data-distbody] p");
    h.expect(/Mell dech am Arcade un/.test(await page.textContent("#distBoard")), "guest: «Mell dech am Arcade un …» in the Wäitste Skifuerer board");
    h.eq(state.boards.length + state.submits.length, 0, "guest: no request to the server");
    await page.evaluate(() => document.querySelector("#distBoard").scrollIntoView({ block: "start" }));
    await h.shot("guest-ziler");

    h.step("guest in the arcade frame: the board is public to read, nothing is submitted");
    await h.goto("/pixelbreak.html?g=ski&resort=killy&map=1&debug=1&timescale=2&q=low");
    let f = await gameFrame();
    await f.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 90000 });
    await f.click('.modetabs [data-mode="goals"]');
    await f.waitForSelector("#distBoard .dbrows li");
    h.eq(await f.$$eval("#distBoard .dbrows li", (l) => l.length), 20, "top 20 rows, you are not on it");
    h.eq(state.submits.length, 0, "a guest submits nothing");
    await f.evaluate(() => { window.__ski.modes.distance.flush(); });
    await page.waitForTimeout(300);
    h.eq(state.submits.length, 0, "not even when the page hides");

    h.step("signed in (arcade): first tick submits {resort: metres}; a second tick inside 3 min does not; hiding the page does");
    await h.signIn();
    await h.goto("/pixelbreak.html?g=ski&resort=killy&map=1&debug=1&timescale=2&q=low");
    f = await gameFrame();
    await toLift(f);
    const spot2 = await spotOn(f, 300);
    await f.evaluate((s) => window.__ski.place(s.x, s.z, s.heading), spot2);
    await page.waitForTimeout(300);
    await ski(f, 4000);
    const e1 = total(await dist(f));
    await page.waitForTimeout(500);
    h.eq(state.submits.length, 1, "the first tick sends one submit");
    h.expect(Object.keys(state.submits[0]).join() === "killy" && state.submits[0].killy > 0 && state.submits[0].killy <= e1, `it carries {resort: metres} (${JSON.stringify(state.submits[0])}; ${e1} m saved a moment later)`);
    await ski(f, 3000);
    const e2 = total(await dist(f));
    await page.waitForTimeout(400);
    h.expect(e2 > e1, `more skiing: ${e2 - e1} m`);
    h.eq(state.submits.length, 1, "a second tick inside 3 minutes sends nothing");
    await f.evaluate(() => window.__ski.modes.distance.flush());
    await page.waitForTimeout(500);
    h.eq(state.submits.length, 2, "flush (page hidden) sends again");
    const saved = await f.evaluate(async () => { const { encodeCloud } = await import("/pb/ski/modes/cloud.js"); const p = window.__ski.progress(); return { dist: p.dist, k: encodeCloud(p).k }; });
    h.expect(state.submits[1].killy >= e2 && Math.abs(state.submits[1].killy - saved.dist.killy) <= 12, `…with the newest total (${state.submits[1].killy} m; saved ${saved.dist.killy} m)`);
    h.eq(saved.k, saved.dist, "the cloud save carries k = the same metres (tiny)");

    h.step("the board in the Ziler tab: own km with one decimal, top 20 + a gap + your place; the area tab asks for the resort");
    await f.evaluate(() => { for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { code: "KeyM", bubbles: true, cancelable: true })); });
    await f.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 10000 });
    await f.click('.modetabs [data-mode="goals"]');
    await f.waitForSelector("#distBoard .dbrows li.me");
    const lis = await f.$$eval("#distBoard .dbrows li", (l) => l.map((x) => ({ me: x.classList.contains("me"), gap: x.classList.contains("gap"), text: x.textContent.replace(/\s+/g, " ").trim() })));
    h.expect(lis.length === 22 && lis[20].gap && lis[21].me && /\(du\)/.test(lis[21].text) && /^26/.test(lis[21].text), `top 20, a gap row, then you (${lis[0].text} … ${lis[21].text})`);
    h.expect(/^1Emma900,0 km$/.test(lis[0].text), `km with one decimal and a decimal comma (${lis[0].text})`);
    const foot = (await f.textContent("#distBoard .dbfoot")).replace(/\s+/g, " ");
    h.expect(/26 Skifuerer am Klassement · Du bass 26\. mat \d+,\d km/.test(foot), `footer: ${foot}`);
    h.expect(/^\d+,\d km gefuer/.test((await f.textContent("#distMine")).trim()), `own km in the header: "${(await f.textContent("#distMine")).replace(/\s+/g, " ").trim()}"`);
    await f.evaluate(() => document.querySelector("#distBoard").scrollIntoView({ block: "start" }));
    await h.shot("ziler-board");
    await f.click('#distBoard .dtab[data-dtab="killy"]');
    await f.waitForFunction(() => document.querySelector("#distBoard [data-distboard]").dataset.scope === "killy", null, { timeout: 5000 });
    h.eq(state.boards.at(-1), "killy", "the area tab asks the server for killy");
    h.expect(/^1Emma300,0 km$/.test((await f.$$eval("#distBoard .dbrows li", (l) => l[0].textContent.replace(/\s+/g, " ").trim()))), "the area board is a different list");
    await f.evaluate(() => document.querySelector("#distBoard").scrollIntoView({ block: "start" }));
    await h.shot("ziler-board-area");

    h.step("the 🏆 dialog of the arcade: «Wäitste Skifuerer» under the piste board");
    await page.evaluate(() => window.PB.openBoard());
    await page.waitForSelector("#pbSkiDist .pb-skidist-row");
    const trows = await page.$$eval("#pbSkiDist .pb-skidist-row", (l) => l.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    h.expect(trows.length === 21 && /^1\.Emma900,0 km$/.test(trows[0]) && /\(du\)/.test(trows[20]), `top 20 + you: ${trows[0]} … ${trows[20]}`);
    h.expect(/Wäitste Skifuerer/.test(await page.textContent("#pbSkiDist h3")) && /km gefuer/.test(await page.textContent("#pbSkiDist h3")), "the heading «Wäitste Skifuerer · km gefuer»");
    await h.shot("arcade-trophy-dialog");

    h.step("the real database: the public board function answers (anonymous), a submit is refused, nothing is written");
    {
      const cfg = fs.readFileSync(path.join(REPO, "pixelbreak-config.js"), "utf8");
      const url = (cfg.match(/url:\s*"([^"]+)"/) || [])[1], key = (cfg.match(/anonKey:\s*"([^"]+)"/) || [])[1];
      h.expect(!!url && !!key, "the public Supabase URL + anon key are in the site's config");
      const call = (fn, body) => fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      const board = await call("ski_distance_board", {});
      const data = board.ok ? await board.json() : null;
      const { readDistBoard } = await imp("modes/distance.js");
      h.expect(board.ok && !!readDistBoard(data), `ski_distance_board answers over HTTP ${board.status}: ${Array.isArray(data) ? data.length : "?"} rows, parsed by the game's reader`);
      const bad = await call("ski_distance_board", { p_resort: "Bad;drop" });
      h.expect(bad.ok && (await bad.json()).length === 0, "a bad resort name returns an empty board");
      const sub = await call("ski_distance_submit", { p_by: { killy: 1 } });
      h.expect(!sub.ok && sub.status >= 400 && sub.status < 500, `an anonymous submit is refused (HTTP ${sub.status})`);
    }
    h.eq(errors, [], "zero page errors");
  },
};

runIfMain(import.meta.url, flow);
