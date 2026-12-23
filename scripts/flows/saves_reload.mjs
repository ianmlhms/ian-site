/* Flow: a reload, closing the page or switching apps must not lose progress. Games hand their last state to the arcade while the
 * page unloads (a postMessage sent then is never delivered). Per game: old save, a change the game has not saved yet, reload at
 * once; hidden without any pagehide; missing and broken save; newer cloud save against the older local one; a second tab.
 * Also: a Pixel Painter drawing comes back. Runs in WebKit too (FLOW_BROWSER=webkit). */
import { runIfMain } from "./lib.mjs";
import { nextTap } from "./burger.mjs";

/* `make(n)` is a save whose progress number is n, `read` takes it back. `hook` adds window.__dirty() to the game's source:
 * progress changes and nothing saves it yet. Without a hook the game stamps savedAt on every save. */
const hook = (file, before, body) => ({ file, before, code: `window.__dirty = () => { ${body} };\n` });
const FOUER = { v: 2, t: 1700000000, p: "0".repeat(102), pu: "0", rb: 0, pi: 0, mg: 0, vo: "", lg: "", st: "", gi: [], n: "", tu: 99, ea: "", fw: 0, hd: 0 };
const TRAIN_HOOK = (career) => hook(/\/pb\/train-sim\.js/, "    window.addEventListener('pagehide', () => { saveSnapshotNow();",
  `save = { ...save, ${career}: { ...save.${career}, lifetime: (Number(save.${career}.lifetime) || 0) + 77 } };`);
const GAMES = [
  { id: "cookie-clicker", old: 900, make: (n) => ({ v: 1, c: 500, tb: n, tc: 20, u: [1], cu: [1] }), read: (s) => s.tb },
  { id: "idle-empire", old: 9000, make: (n) => ({ v: 1, cash: 5000, lifetime: n, tb: n, owned: { lemonade: 3 }, managers: {}, investors: 0, ts: 1 }), read: (s) => s.tb },
  { id: "bus-tycoon", old: 900, make: (n) => ({ v: 1, p: 400, tb: n, owned: { school: 2 }, upgrades: [] }), read: (s) => s.tb },
  { id: "paket-express", old: 500, make: (n) => ({ lifetime: n, wallet: n, tb: n }), read: (s) => s.lifetime,
    hook: hook(/\/pb\/paket-express\.js/, "  window.addEventListener('pagehide', save);", "progress = { ...progress, lifetime: progress.lifetime + 77, wallet: progress.wallet + 77 };") },
  { id: "train-sim", old: 500, make: (n) => ({ hints: true, tb: n, career: "rail", rail: { lifetime: n } }), read: (s) => s.tb, hook: TRAIN_HOOK("rail") },
  { id: "tram-sim", key: "train-sim", old: 500, make: (n) => ({ hints: true, tb: n, career: "tram", tram: { lifetime: n } }), read: (s) => s.tb, hook: TRAIN_HOOK("tram") },
  { id: "towerdefense", old: 50, make: (n) => ({ v: 1, level: 3, stars: { 1: 2 }, kills: n, meta: { shards: 5 } }), read: (s) => s.kills,
    hook: hook(/\/pb\/towerdefense\/main\.js/, "applyIncomingSave(window.__pbSave);\n", "progress = { ...progress, kills: progress.kills + 77 };") },
  { id: "park", old: 900, make: (n) => ({ ...FOUER, tb: n, c: 500 }), read: (s) => s.tb,
    hook: hook(/\/pb\/fouer\/game\.js/, '    win.addEventListener?.("pagehide", mirrorStandalone);', "state = { ...state, c: state.c + 77, tb: state.tb + 77 };") },
  { id: "mtb", old: 64, make: (n) => ({ v: 1, vp: n.toString(36) }), read: (s) => parseInt(s.vp, 36),   // the viewpoints found are bits: copies are joined, never compared
    hook: hook(/\/pb\/mtb\/main\.js/, "  const save = (next) => {", "progress = { ...progress, vp: (parseInt(progress.vp, 36) + 77).toString(36) };") },
  { id: "surf", old: 500, make: (n) => ({ v: 1, wave: n, waves: 3, tut: 1 }), read: (s) => s.wave,
    hook: hook(/\/pb\/surf\/save\.js/, "  window.addEventListener('pagehide', push);", "onState({ ...getState(), wave: getState().wave + 77 });") },
  // Ski loads its last resort (3D) before it saves anything; the park points stand for the progress
  { id: "ski", old: 500, make: (n) => ({ v: 1, tb: 0, s: {}, p: { killy: n }, b: {}, x: { o: 0, t: 0, k: "allmountain" } }), read: (s) => s.p?.killy,
    ready: () => document.getElementById("gf")?.contentDocument?.documentElement?.dataset.skiReady === "1",
    own: () => JSON.parse(localStorage.getItem("pb_ski_save") || "null")?.park?.killy,
    hook: hook(/\/pb\/ski\/modes\/host\.js/, "  const saveCloud = () => cloud.push(store.get());\n",
      "const p = store.get(); store.set({ ...p, park: { ...p.park, killy: (p.park?.killy || 0) + 77 } }); cloud.push(store.get());") },
  { id: "burger", old: 40, make: (n) => ({ v: 1, day: 1, coins: 40, lifetimeCoins: n, stars: 0, kit: {}, int: {}, prem: {} }), read: (s) => s.lifetimeCoins },
];

let cloud = null;   // the signed-in player's cloud row
const cloudWrites = [];

export const flow = {
  name: "saves-reload", touch: true, viewport: { width: 1080, height: 810 },
  backend: {
    tables: {
      game_saves: ({ method, body }) => {
        if (method === "GET") return cloud ? [{ data: cloud }] : [];
        const row = [].concat(body)[0];
        if (row?.data) cloudWrites.push(row.data);   // keepalive uploads are not seen here: read from the page below
        return [];
      },
    },
  },
  async run(h) {
    const { page } = h;
    for (const g of GAMES.filter((x) => x.hook)) {
      await page.context().route((url) => g.hook.file.test(url.pathname), async (route) => {
        const response = await route.fetch();
        const source = await response.text();
        if (!source.includes(g.hook.before)) throw new Error(`hook anchor gone: ${g.id}`);
        // both train entries share one file: the career of the open save decides which one the hook changes
        const code = g.key === "train-sim" || g.id === "train-sim"
          ? `window.__dirty = () => { const c = save.career; save = { ...save, [c]: { ...save[c], lifetime: (Number(save[c].lifetime) || 0) + 77 } }; };\n` : g.hook.code;
        await route.fulfill({ response, body: source.replace(g.hook.before, () => code + g.hook.before) });
      });
    }
    const frame = async () => (await page.$("#gf")).contentFrame();
    const keyOf = (g) => "pb_save_" + (g.key || g.id);
    const local = (g) => page.evaluate((key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return "broken"; } }, keyOf(g));
    const open = async (g, save, query = "") => {
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); if (value !== null) localStorage.setItem(key, value); }, [keyOf(g), typeof save === "string" || save === null ? save : JSON.stringify(save)]);
      await h.goto(`/pixelbreak.html?g=${g.id}${query}`);
      if (g.ready) await page.waitForFunction(g.ready, null, { timeout: 90_000 });
      await page.waitForFunction((dirty) => { const w = document.getElementById("gf")?.contentWindow; return !!w?.document.querySelector("button, canvas") && (!dirty || !!w.__dirty); }, !!g.hook);
      await h.pause(1500);
    };
    /* progress the game has not saved yet; returns what the save must then hold */
    const dirty = async (g) => {
      if (!g.hook) return { since: await page.evaluate(() => Date.now()) };
      await (await frame()).evaluate(() => window.__dirty());
      return { atLeast: g.old + 77 };
    };
    const kept = (g, want, save) => save && save !== "broken" && (want.since ? save.savedAt >= want.since : g.read(save) >= want.atLeast);
    const burgerStays = async (g) => {   // Burger saves on a sale or a purchase only: nothing to lose right after the start
      if (g.id !== "burger") return false;
      await page.reload();
      h.expect(g.read(await local(g)) >= g.old, "still there after a reload");
      return true;
    };
    const only = process.env.SAVE_GAMES?.split(",");
    await h.signIn();
    for (const g of GAMES.filter((x) => !only || only.includes(x.id))) {
      h.step(`${g.id}: old save, unsaved progress, reload right away`);
      await open(g, g.make(g.old));
      if (!await burgerStays(g)) {
        let want = await dirty(g);
        await page.reload();
        let save = await local(g);
        h.expect(kept(g, want, save), `the state at the reload reached the local save (${JSON.stringify(save).slice(0, 70)})`);

        h.step(`${g.id}: switching apps (hidden, no pagehide), then the page is thrown away`);
        await open(g, g.make(g.old));
        want = await dirty(g);
        await (await frame()).evaluate(() => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
          Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await h.pause(100);   // no unload event follows: what is stored now is all there will be
        save = await local(g);
        h.expect(kept(g, want, save), `hidden alone saved it (${JSON.stringify(save).slice(0, 70)})`);
      }

      for (const [label, stored] of [["no save", null], ["a broken save", '{"v":1,"tb":']]) {
        h.step(`${g.id}: ${label}, reload right away`);
        await open(g, stored);
        await page.reload();
        const after = await local(g);
        h.expect(after === null || after === "broken" || typeof after === "object", `still loads (${JSON.stringify(after).slice(0, 50)})`);
      }

      h.step(`${g.id}: a newer cloud save is not beaten by the older local one`);
      const big = g.old * 1000;
      cloud = { ...g.make(big), savedAt: Date.now() };
      cloudWrites.length = 0;
      await open(g, g.make(g.old), g.id === "burger" ? "&burgerTest=1" : "");
      await h.pause(1000);
      await page.reload();
      const saved = await local(g);
      const took = g.own ? await page.evaluate(g.own) : saved && g.read(saved);
      h.expect(took >= big, `the local save took over the cloud progress (${took} >= ${big})`);
      await h.pause(4000);
      const lastUploads = await page.evaluate(() => JSON.parse(localStorage.getItem("pbTestKeepalive") || "[]"));
      cloudWrites.push(...lastUploads.filter((r) => r.url.includes("/game_saves?")).map((r) => JSON.parse(r.body).data));
      h.expect(cloudWrites.every((row) => g.read(row) >= big), `no older save went to the cloud (${cloudWrites.map(g.read).join(",") || "no writes"})`);
      cloud = null;

      h.step(`${g.id}: a newer save written by another tab is not overwritten on the way out`);
      await open(g, g.make(g.old));
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [keyOf(g), JSON.stringify({ ...g.make(big), savedAt: Date.now() })]);
      await page.reload();
      const other = await local(g);
      h.expect(other && g.read(other) >= big, `the other tab's progress is still there (${other && g.read(other)})`);
    }

    if (!only || only.includes("burger")) {
      h.step("burger: takings of the running day survive a reload");
      const burger = GAMES.find((x) => x.id === "burger");
      await open(burger, burger.make(40), "&burgerTest=1");
      const tap = async (selector) => {
        const box = await (await frame()).$eval(selector, (n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
        const offset = await (await page.$("#gf")).boundingBox();
        await page.touchscreen.tap(offset.x + box.x, offset.y + box.y);
      };
      const state = async () => (await frame()).evaluate(() => window.__burgerTest.state());
      await tap("#startButton");
      await (await frame()).evaluate(() => window.__burgerTest.speed(4));
      let s = await state();
      for (const started = Date.now(); s.progress.lifetimeCoins === 40 && Date.now() - started < 40_000; s = await state()) {
        const selector = nextTap(s);
        if (selector) await tap(selector); else await h.pause(60);
      }
      const earned = s.progress.lifetimeCoins;
      h.expect(earned > 40, `something was sold (${earned})`);
      await page.reload();
      h.expect((await local(burger))?.lifetimeCoins >= earned, "the takings are in the local save");
    }

    if (!only || only.includes("pixel-painter")) {
      h.step("pixel painter: the drawing comes back after a reload");
      const g = { id: "pixel-painter" };
      await open(g, null);
      const box = await (await page.$("#gf")).boundingBox();
      const canvas = await (await frame()).$eval("canvas", (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      await page.touchscreen.tap(box.x + canvas.x + canvas.w / 2, box.y + canvas.y + canvas.h / 2);
      await h.pause(300);
      const drawn = (await local(g))?.g;
      h.expect(!!drawn && /[0-9a-f]/.test(drawn), "one stroke is saved");
      await page.reload();
      await page.waitForFunction(() => document.getElementById("gf")?.contentWindow?.document.querySelector("canvas"));
      await h.pause(1500);
      h.eq(await (await frame()).evaluate(() => encodeGrid()), drawn, "the same picture is on the canvas");
    }
  },
};

runIfMain(import.meta.url, flow);
