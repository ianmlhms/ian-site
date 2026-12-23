/* Flow: an older save on this device must never replace a newer cloud save just because the cloud answered slowly or not at all
 * (reload, closing the game, app switch, the normal 3 s upload), and a game that was only hidden and comes back does not push
 * its unchanged state over what another device saved meanwhile. A real change still reaches the cloud at the next opening, a failed
 * cloud load is retried, and a device whose clock is ahead does not take another device's row for its own.
 * cookie-clicker has tb/rbc (the server trigger's fields), towerdefense has neither. Runs in WebKit too (FLOW_BROWSER=webkit). */
import { runIfMain, ME } from "./lib.mjs";

const OLD = 100, NEW = 1_000_000;
const GAMES = [
  { id: "cookie-clicker", make: (p) => ({ v: 1, c: 0, tb: p, tc: 0, rb: p, st: 0, rbc: 0, gd: "", rs: 0, savedAt: Date.now(), u: [], cu: [], giftIds: [] }), read: (s) => s.tb },
  { id: "towerdefense", make: (p) => ({ v: 1, level: 3, stars: { 1: 2 }, kills: p, meta: { shards: 5 } }), read: (s) => s.kills,
    file: /\/pb\/towerdefense\/main\.js/, before: "applyIncomingSave(window.__pbSave);\n",
    code: "window.__dirty = () => { progress = { ...progress, kills: progress.kills + 77 }; };\n" },
];
let cloud = null, mode = "ok", writes = [], rows = [], reads = 0;
/* the row as Postgres hands it back: another spelling of the same time */
const asStored = (row) => ({ data: row.data, updated_at: row.updated_at.replace("Z", "+00:00") });

export const flow = {
  name: "cloud-save-late", viewport: { width: 1080, height: 810 },
  backend: { tables: { game_saves: ({ method, body }) => {
    if (method === "GET") { reads += 1; return cloud ? [cloud] : []; }
    for (const row of [].concat(body)) { writes.push(row.data); rows.push(row); }
    return [];
  } } },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {   // a device clock that runs `flowSkew` ms ahead
      const Real = Date, skew = () => Number(localStorage.getItem("flowSkew")) || 0;
      window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + skew()); } static now() { return Real.now() + skew(); } };
    });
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
    /* every row this device has sent, whichever way */
    const written = async () => [...rows,
      ...(await page.evaluate(() => JSON.parse(localStorage.getItem("pbTestKeepalive") || "[]"))).filter((r) => r.url.includes("/game_saves?")).map((r) => JSON.parse(r.body))];
    const load = async (g) => {
      await h.goto(`/pixelbreak.html?g=${g.id}`);
      await page.waitForFunction(() => window.PB?.current && document.getElementById("gf")?.contentDocument?.querySelector("button, canvas"));
      await h.pause(700);
    };
    const open = async (g, local) => {
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); localStorage.setItem(key, value); }, ["pb_save_" + g.id, JSON.stringify(local)]);
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [`pb_synced_${ME}:${g.id}`, JSON.stringify([Date.now() - 14 * 86_400_000])]);   // last used two weeks ago
      writes = []; rows = [];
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

      h.step(`${g.id}: a clock ten minutes ahead does not make another device's newer row "ours"`);
      mode = "ok";
      cloud = null;
      await h.goto("/about.html");
      await page.evaluate(([key, value]) => { localStorage.clear(); localStorage.setItem(key, value); localStorage.setItem("flowSkew", "600000"); }, ["pb_save_" + g.id, JSON.stringify(g.make(OLD))]);
      await load(g);
      await h.pause(3500);
      await hide(true); await hide(false);
      await h.pause(1000);
      h.expect((await written()).length > 0, "this device wrote a row with its fast clock");
      await h.goto("/about.html");
      await page.evaluate(() => localStorage.removeItem("flowSkew"));
      cloud = asStored({ data: g.make(NEW), updated_at: new Date().toISOString() });
      writes = [];
      await page.evaluate(() => localStorage.removeItem("pbTestKeepalive"));
      await load(g);
      await h.pause(4500);
      h.eq((await sent()).map(g.read).filter((value) => value < NEW), [], "no older save went to the cloud");

      h.step(`${g.id}: the cloud load fails and is retried; the game gets the newer row then`);
      cloud = asStored({ data: g.make(NEW), updated_at: new Date().toISOString() });
      mode = "fail";
      await open(g, g.make(OLD));
      await (await frame()).evaluate(() => {
        window.__got = [];
        addEventListener("message", (e) => { if (e.data?.__pbLoadSave === 1) window.__got.push(e.data.data); });
      });
      reads = 0;
      mode = "ok";
      await h.pause(8000);   // the first retry comes 5 s after the failure
      h.eq(reads, 1, "read once more, by itself");
      h.expect((await (await frame()).evaluate(() => window.__got)).map(g.read).includes(NEW), "the newer save reached the game");
      h.eq((await sent()).map(g.read).filter((value) => value < NEW), [], "no older save went to the cloud");
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await h.pause(1000);
      h.eq(reads, 1, "nothing left to retry once it has loaded");

      h.step(`${g.id}: back online retries at once; a closed game is not retried`);
      mode = "fail";
      await open(g, g.make(OLD));
      reads = 0;
      mode = "ok";
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await h.pause(1500);
      h.eq(reads, 1, "read at once on online");
      mode = "fail";
      await open(g, g.make(OLD));
      await page.evaluate(() => window.closeGame());
      reads = 0;
      mode = "ok";
      await h.pause(8000);
      h.eq(reads, 0, "no retry after the game was closed");

      if (g.file) {
        h.step(`${g.id}: the closing upload never arrives; the next opening sends it`);
        cloud = null;
        await open(g, g.make(OLD));
        await h.pause(3500);
        await hide(true); await hide(false);
        await h.pause(1000);
        const first = (await written()).at(-1);
        h.expect(!!first, "a first upload was made");
        cloud = asStored(first);   // the row stays as that upload left it: the next, closing one gets lost
        await (await frame()).evaluate(() => window.__dirty());
        await page.reload();
        await h.pause(1000);
        writes = [];
        await h.goto("/about.html");
        await load(g);
        await h.pause(4500);
        h.expect(writes.length > 0 && g.read(writes.at(-1)) >= OLD + 77, `the newer local save went up (${writes.length ? g.read(writes.at(-1)) : "nothing"})`);

        h.step(`${g.id}: progress made while the cloud did not answer reaches it at the next opening`);
        cloud = null;
        await open(g, g.make(OLD));
        await h.pause(3500);
        await hide(true); await hide(false);
        await h.pause(1000);
        cloud = asStored((await written()).at(-1));   // this device wrote the cloud row itself
        mode = "fail";
        writes = [];
        await page.evaluate(() => localStorage.removeItem("pbTestKeepalive"));
        await h.goto("/about.html");
        await load(g);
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
