/* Flow: an older save on this device must never replace a newer cloud save just because the cloud answered slowly or not at all
 * (reload, closing the game, app switch, the normal 3 s upload), and a game that was only hidden and comes back does not push
 * its unchanged state over what another device saved meanwhile. A real change still reaches the cloud at the next opening.
 * cookie-clicker has tb/rbc (the server trigger's fields), towerdefense has neither. Runs in WebKit too (FLOW_BROWSER=webkit). */
import { runIfMain, ME } from "./lib.mjs";

const OLD = 100, NEW = 1_000_000;
const GAMES = [
  { id: "cookie-clicker", make: (p) => ({ v: 1, c: 0, tb: p, tc: 0, rb: p, st: 0, rbc: 0, gd: "", rs: 0, savedAt: Date.now(), u: [], cu: [], giftIds: [] }), read: (s) => s.tb },
  { id: "towerdefense", make: (p) => ({ v: 1, level: 3, stars: { 1: 2 }, kills: p, meta: { shards: 5 } }), read: (s) => s.kills,
    file: /\/pb\/towerdefense\/main\.js/, before: "applyIncomingSave(window.__pbSave);\n",
    code: "window.__dirty = () => { progress = { ...progress, kills: progress.kills + 77 }; };\n" },
];
let cloud = null, mode = "ok", writes = [];

export const flow = {
  name: "cloud-save-late", viewport: { width: 1080, height: 810 },
  backend: { tables: { game_saves: ({ method, body }) => {
    if (method === "GET") return cloud ? [cloud] : [];
    writes.push(...[].concat(body).map((row) => row.data));
    return [];
  } } },
  async run(h) {
    const { page } = h;
    await page.context().route(/\/rest\/v1\/game_saves\?/, async (route) => {
      if (route.request().method() !== "GET" || mode === "ok") return route.fallback();
      if (mode === "fail") return route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: '{"message":"down"}' });
      await new Promise((resolve) => setTimeout(resolve, 20_000));
      await route.fallback().catch(() => {});   // the page that asked is usually gone by now
    });
    for (const g of GAMES.filter((x) => x.file)) {
      await page.context().route((url) => g.file.test(url.pathname), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace(g.before, () => g.code + g.before) });
      });
    }
    const frame = async () => (await page.$("#gf")).contentFrame();
    const sent = async () => [...writes,
      ...(await page.evaluate(() => JSON.parse(localStorage.getItem("pbTestKeepalive") || "[]"))).filter((r) => r.url.includes("/game_saves?")).map((r) => JSON.parse(r.body).data)];
    const load = async (g) => {
      await h.goto(`/pixelbreak.html?g=${g.id}`);
      await page.waitForFunction(() => window.PB?.current && document.getElementById("gf")?.contentDocument?.querySelector("button, canvas"));
      await h.pause(700);
    };
    /* when this device last sent its save (pixelbreak-records.js SYNCED_PREFIX) */
    const synced = (g, time) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [`pb_synced_${ME}:${g.id}`, String(time)]);
    const open = async (g, local) => {
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); localStorage.setItem(key, value); }, ["pb_save_" + g.id, JSON.stringify(local)]);
      await synced(g, Date.now() - 14 * 86_400_000);   // an iPad that was last used two weeks ago
      writes = [];
      await load(g);
    };
    const hide = async (hidden) => {
      for (const target of [await frame(), page]) {
        await target.evaluate((value) => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (value ? "hidden" : "visible") });
          Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
          document.dispatchEvent(new Event("visibilitychange"));
        }, hidden);
      }
      await h.pause(600);
    };
    const exits = [
      ["reload", () => page.reload()], ["closing the game", () => page.evaluate(() => window.closeGame())],
      ["switching apps", () => hide(true)], ["just staying (3 s upload)", () => h.pause(4000)],
    ];
    await h.signIn();
    for (const g of GAMES) {
      for (const answer of ["ok", "slow", "fail"]) {
        for (const [label, leave] of exits) {
          h.step(`${g.id}: ${answer} cloud answer, older local save, ${label}`);
          cloud = { data: g.make(NEW), updated_at: new Date().toISOString() };
          mode = answer;
          await open(g, g.make(OLD));
          await leave();
          await h.pause(800);
          const older = (await sent()).map(g.read).filter((value) => value < NEW);
          h.eq(older, [], "no older save went to the cloud");
        }
      }

      h.step(`${g.id}: hidden, back, another device saves, hidden again without playing`);
      mode = "ok";
      cloud = null;
      await open(g, g.make(OLD));
      await h.pause(3500);
      await hide(true); await hide(false);
      await h.pause(3500);
      const before = (await sent()).length;
      h.expect(before > 0, "an account without a cloud save gets one");
      await hide(true);
      await h.pause(3500);
      h.eq((await sent()).length - before, 0, "nothing more is sent");

      if (g.file) {
        h.step(`${g.id}: progress made while the cloud did not answer reaches it at the next opening`);
        cloud = { data: g.make(OLD), updated_at: new Date(Date.now() - 86_400_000).toISOString() };
        mode = "fail";
        await open(g, g.make(OLD));
        await synced(g, Date.parse(cloud.updated_at));   // this device wrote the cloud row itself
        await (await frame()).evaluate(() => window.__dirty());
        await page.reload();
        await h.pause(1000);
        h.eq((await sent()).length, 0, "not sent while the cloud copy is unknown");
        mode = "ok";
        await h.goto("/about.html");
        await load(g);
        await h.pause(4500);
        const last = (await sent()).at(-1);
        h.expect(!!last && g.read(last) >= OLD + 77, `the newer local save went up (${last ? g.read(last) : "nothing"})`);
      }
    }
  },
};

runIfMain(import.meta.url, flow);
