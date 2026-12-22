/* Flow — Montecarlo score sheet (montecarlo.html), invented players only.
 * A stranger gets a notice and causes no request; a player enters a whole game with the quick entry, the total and the
 * winner follow; a lost connection keeps the round and sends it later; a round entered on another phone meanwhile survives. */
import { runIfMain } from "./lib.mjs";

const SESSION_KEY = "sb-lvksqmgfwkfbblfsozfk-auth-token";
const PLAYER = "a40ba59a-3460-4ef2-a8e8-3db0c91eac66";
const TABLE = "montecarlo_games";
const KEYS = ["streech", "haerz", "damm", "kinnek", "leschte", "uleeen"];
const game = (n, players, rows) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, played_at: `2026-0${1 + (n % 8)}-1${n % 9}T18:00:00+00:00`, players,
  scores: Object.fromEntries(KEYS.map((k, i) => [k, rows[i]])), note: null, rev: 0, created_at: "2026-01-01T00:00:00+00:00", deleted: false,
});
const ABC = ["Anna", "Ben", "Cleo"];
let rows = [];
const reset = () => {
  rows = Array.from({ length: 6 }, (_, i) => game(i + 1, ABC, [[3, 3, 2], [1, 5, 0], [6, 0, 2], [0, 8, 0], [8, 0, 0], i % 2 ? [-8, 0, 8] : [8, 0, -8]]));
  rows = [...rows, game(7, ["Anna", "Ben", "Cleo", "Dany", "Eve", "Finn"], [[3, 1, 1, 1, 2, 0], [3, 0, 0, 6, 0, 3], [6, 0, 0, 2, 0, 0], [0, 0, 0, 8, 0, 0], [0, 0, 0, 8, 0, 0], [-8, 8, -4, 12, 4, 0]])];
};
const eq = (url, key) => (url.searchParams.get(key) || "").replace(/^eq\./, "");
const table = ({ url, method, body }) => {
  if (method === "POST") { rows = [{ created_at: new Date().toISOString(), ...body }, ...rows]; return []; }
  if (method === "PATCH") {
    const hit = rows.filter((r) => r.id === eq(url, "id") && String(r.rev) === eq(url, "rev"));
    rows = rows.map((r) => (hit.includes(r) ? { ...r, ...body } : r));
    return hit.map((r) => ({ rev: r.rev + 1 }));
  }
  const id = eq(url, "id");
  return id ? rows.filter((r) => r.id === id) : rows.filter((r) => !r.deleted);
};

export const flow = {
  name: "montecarlo",
  viewport: { width: Number(process.env.MC_WIDTH || 390), height: 844 }, touch: true,
  backend: { tables: { [TABLE]: table } },
  async run(h) {
    const { page, context } = h;
    const act = (name, arg) => page.click(`[data-act="${name}"]${arg === undefined ? "" : `[data-arg="${arg}"]`}`);
    const nextButton = () => page.click(".mc-actions .grow");
    const newest = () => rows[0];
    const until = async (test) => { for (let i = 0; i < 60 && !test(); i++) await h.pause(100); return test(); };
    const noSideScroll = async (where) => h.expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scrolling: ${where}`);
    reset();
    await h.signIn();

    h.step("another account: notice, no request, no homepage link");
    await h.goto("/montecarlo.html");
    await page.waitForFunction(() => /nëmme fir den Ian an de Quinn/.test(document.body.textContent));
    h.eq(h.backend.callsTo(TABLE).length, 0, "no request for a stranger");

    h.step("as one of the two");
    await context.addInitScript(([key, id]) => {
      const s = JSON.parse(localStorage.getItem(key) || "null");
      if (s) localStorage.setItem(key, JSON.stringify({ ...s, user: { ...s.user, id } }));
    }, [SESSION_KEY, PLAYER]);
    await h.goto("/montecarlo.html");
    await page.waitForSelector(".mc-podium");
    h.eq(await page.locator(".mc-podium > div").count(), 3, "only regulars in the ranking, guests are not");
    h.eq(await page.locator(".mc-game").count(), 7, "all games listed");
    await noSideScroll("home");
    await h.shot("home");

    h.step("a six-player game fits the phone");
    await page.goto(`${h.origin}/montecarlo.html#g=${rows[6].id}`);
    await page.waitForSelector(".mc-score");
    await noSideScroll("six players");
    await h.shot("six");

    h.step("start a game with a new player");
    await page.goto(`${h.origin}/montecarlo.html#new`);
    await page.waitForSelector(".mc-people");
    await h.shot("new");
    for (const name of await page.locator('.mc-pick[aria-pressed="true"]').evaluateAll((all) => all.map((b) => b.dataset.arg))) await act("toggle", name);
    h.expect(await page.isDisabled('[data-act="start"]'), "cannot start without players");
    await act("toggle", "Ben");
    await act("toggle", "Anna");
    await page.fill("#addName", "<b>Zoe");
    await page.press("#addName", "Enter");
    await act("start");
    await page.waitForSelector(".mc-score");
    await until(() => newest().players.includes("<b>Zoe"));
    h.eq(newest().players, ["Ben", "Anna", "<b>Zoe"], "players saved in seat order, name kept as text");
    h.eq(await page.locator(".mc-score b").count(), 0, "a name cannot inject HTML");

    h.step("tricks: the sheet only takes 8");
    await nextButton();
    for (let i = 0; i < 3; i++) await act("plus", 0);
    h.expect(await page.isDisabled("#save"), "cannot save 3 of 8 tricks");
    await h.shot("count");
    for (let i = 0; i < 5; i++) await act("plus", 1);
    h.expect(await page.isDisabled('[data-act="plus"][data-arg="2"]'), "a ninth trick is not possible");
    await act("save");
    await until(() => newest().scores.streech);
    h.eq(newest().scores.streech, [3, 5, 0], "tricks saved");

    h.step("connection lost: the round is kept, also over a reload, and sent later");
    const dead = (route) => route.abort();
    await context.route(`**/rest/v1/${TABLE}*`, dead);
    await nextButton();
    for (let i = 0; i < 6; i++) await act("plus", 2);
    await act("save");
    await page.waitForSelector(".mc-sync:not([hidden])");
    h.eq(newest().scores.haerz, undefined, "server does not have it yet");
    await context.unroute(`**/rest/v1/${TABLE}*`, dead);
    await page.reload();
    await until(() => newest().scores.haerz);
    h.eq(newest().scores.haerz, [0, 0, 6], "sent after the reload");
    await page.waitForFunction(() => !localStorage.getItem("mc_drafts"));

    h.step("the other phone enters the queens while this one enters the king");
    await act("round", "kinnek");
    rows = [{ ...newest(), rev: newest().rev + 1, scores: { ...newest().scores, damm: [2, 2, 4] } }, ...rows.slice(1)];
    await act("pick", 1);
    await until(() => newest().scores.kinnek?.[1] === 8);
    h.eq([newest().scores.damm, newest().scores.kinnek], [[2, 2, 4], [0, 8, 0]], "both rounds survive");

    h.step("typed points with a warning, then the finishing order");
    await page.waitForFunction(() => !document.querySelector("#sheet").open);
    await act("round", "leschte");
    await act("mode");
    await page.fill("#t0", "10"); await page.fill("#t1", "0"); await page.fill("#t2", "0");
    h.expect(/10.*8/.test(await page.textContent("#warn")), "warns that the sum is unusual");
    await act("save");
    await until(() => newest().scores.leschte?.[0] === 10);
    await act("round", "uleeen");
    await act("order", 2);
    await act("order", 0);
    await h.shot("order");
    await act("save");
    await page.waitForSelector(".mc-win");
    await until(() => newest().scores.uleeen?.every(Number.isInteger));
    h.eq(newest().scores.uleeen, [0, 8, -8], "first out −8, the last one filled in by itself");
    h.eq(await page.locator(".mc-score tfoot td").allTextContents(), ["15", "23", "2"], "totals");
    h.eq(await page.textContent(".mc-win b"), "<b>Zoe", "lowest total wins");
    await noSideScroll("finished game");
    await h.shot("won");

    h.step("change a saved round, then delete the game");
    await act("round", "uleeen");
    await act("order", 2); await act("order", 0); await act("order", 1);
    await h.shot("reorder");
    await act("close");
    await page.click(".mc-more summary");
    await act("askDelete");
    await act("close");
    h.expect(!rows.some((r) => r.deleted), "keeping the game keeps it");
    await page.click(".mc-more summary");
    await act("askDelete");
    await act("delete");
    await until(() => rows.some((r) => r.deleted));
    await page.waitForSelector(".mc-podium");
    h.eq(await page.locator(".mc-game").count(), 7, "gone from the list");

    h.step("homepage link for the two");
    await h.goto("/");
    await page.waitForSelector('a[href="montecarlo.html"]:not([hidden])', { state: "attached" });
  },
};
runIfMain(import.meta.url, flow);
