/* Flow: what a game sends while the page closes still arrives: the last score (arcade reporter), the train's resume snapshot and
 * the Halloween pumpkins caught in the last seconds,
 * each uploaded exactly once, and nothing at all in test mode. Keepalive uploads are recorded by mockSupabase (lib.mjs), never
 * sent. Runs in WebKit too (FLOW_BROWSER=webkit). */
import { runIfMain, fakeJwt, ME } from "./lib.mjs";

const SNAPSHOT = JSON.stringify({ at: Date.now(), flow: "leave-messages" });
const owner = () => ({ access_token: fakeJwt(), refresh_token: "refresh-mock", token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400,
  user: { id: ME, aud: "authenticated", role: "authenticated", email: "konto@ian.lu", user_metadata: { username: "tester" }, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" } });

export const flow = {
  name: "leave-messages",
  backend: {
    tables: { scores: () => [], game_saves: () => [], game_resume: () => [] },
    rpc: { event_status: () => ({ active: true, count: 0, goal: 50 }), add_event_progress: () => ({ active: true, count: 1, goal: 50 }) },
  },
  async run(h) {
    const { page } = h;
    const frame = async () => (await page.$("#gf")).contentFrame();
    /* every upload of `table` so far: plain requests the mock saw, plus keepalive ones kept in the page */
    const uploads = async (table) => [
      ...h.backend.calls.filter((c) => c.name === table && c.method === "POST").flatMap((c) => [].concat(c.body)),
      ...(await page.evaluate(() => JSON.parse(localStorage.getItem("pbTestKeepalive") || "[]"))).filter((r) => r.url.includes(`/rest/v1/${table}?`)).map((r) => JSON.parse(r.body)),
    ];
    const open = async (id) => {
      await h.goto(`/pixelbreak.html?g=${id}`);
      await page.waitForFunction(() => window.PB?.current && document.getElementById("gf")?.contentDocument?.readyState === "complete");
      await h.pause(2000);
    };
    /* arm the game: a new best and a resume snapshot appear only once the page is already closing */
    const arm = async (score) => (await frame()).evaluate(([value, data]) => {
      window.addEventListener("beforeunload", () => { window.score = value; });
      window.addEventListener("pagehide", () => {   // the send train-sim.js postToHost makes
        const message = { __pbResume: 1, slot: "train-sim", data };
        if (window.__pbSend) window.__pbSend(message); else parent.postMessage(message, "*");
      });
    }, [score, SNAPSHOT]);
    const reset = async () => { h.backend.calls.length = 0; await page.evaluate(() => localStorage.clear()); };
    await h.signIn();
    let score = 4000;
    for (const [label, leave] of [["reload", () => page.reload()], ["going to another page", () => h.goto("/about.html")]]) {
      h.step(`snake: a best made while closing (${label})`);
      await h.goto("/about.html"); await reset();
      await open("snake");
      score += 1;
      await arm(score);
      await leave();
      await h.pause(2000);
      h.eq(await page.evaluate(() => Number(localStorage.getItem("pb_best_snake"))), score, "the best is kept on the device");
      h.eq((await uploads("scores")).filter((r) => r.game_id === "snake" && r.score === score).length, 1, "uploaded exactly once");
    }

    h.step("train sim: the resume snapshot sent while closing");
    await h.goto("/about.html"); await reset();
    await open("train-sim");
    await arm(0);
    await page.reload();
    await h.pause(2000);
    h.eq((await uploads("game_resume")).filter((r) => r.data === SNAPSHOT).length, 1, "uploaded exactly once");

    h.step("pumpkins caught just before a reload are counted, once");
    const counted = () => h.backend.calls.filter((c) => c.name === "add_event_progress").reduce((sum, c) => sum + c.body.p_count, 0);
    const pumpkin = async () => (await frame()).evaluate(() => parent.postMessage({ __pbEvent: { event: "halloween-2026", count: 1 } }, "*"));   // idle-extras.js
    await h.goto("/about.html"); await reset();
    await h.goto("/pixelbreak.html?halloween=1&g=cookie-clicker");
    await page.waitForFunction(() => window.PB?.current && document.getElementById("gf")?.contentDocument?.readyState === "complete");
    await h.pause(2000);
    await pumpkin();
    await h.pause(500);
    await pumpkin(); await pumpkin();   // inside the 6 s the hub waits between two calls
    await h.pause(100);
    await page.reload();
    await h.pause(9000);
    h.eq(counted(), 3, "all three counted");
    await page.reload();
    await h.pause(8000);
    h.eq(counted(), 3, "and not again at the next opening");

    h.step("test mode (owner): nothing is sent or kept");
    await page.context().addInitScript((session) => { localStorage.setItem("sb-lvksqmgfwkfbblfsozfk-auth-token", JSON.stringify(session)); }, owner());
    await h.goto("/pixelbreak.html"); await reset(); await h.goto("/pixelbreak.html");
    await page.waitForFunction(() => window.PB?.isOwner());
    await page.evaluate(() => { window.openGame(window.arcadeGameIndex("snake")); });
    await page.click('.pb-mode__box [data-mode="test"]');
    await page.waitForFunction(() => document.getElementById("gf")?.contentWindow?.__pbTestMode === true && document.getElementById("gf").contentDocument.readyState === "complete");
    await h.pause(2000);
    h.backend.calls.length = 0;
    await arm(99999);
    await page.reload();
    await h.pause(2000);
    h.eq([(await uploads("scores")).length, (await uploads("game_resume")).length], [0, 0], "no score and no snapshot uploaded");
    h.eq(await page.evaluate(() => localStorage.getItem("pb_best_snake")), null, "no local best either");
  },
};

runIfMain(import.meta.url, flow);
