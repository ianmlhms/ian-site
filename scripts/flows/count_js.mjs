/* Flow — ian.lu's own counter (count.js): index.html and the arcade still work with it, the first view is sent once with a sid that
 * lives in sessionStorage, opening a game from the arcade hub is a second view with the game's path, a game inside the frame sends
 * nothing itself, and without the test switch (a webdriver browser on localhost) nothing is sent at all. The endpoint is stubbed.
 * Device flags: the browser keeps only the date of its last counted visit (ic_last); the first view of a Luxembourg day sends yes/no
 * flags, checked here over day, week, month and year boundaries with a fixed clock, without storage and with Do Not Track. */
import { runIfMain } from "./lib.mjs";

const ENDPOINT = "http://127.0.0.1:9999/__count";   // never answers for real (not port 9: WebKit refuses it): the route below fulfils it

async function withCounter(h, enabled) {
  const sent = [];
  await h.context.route("**/__count", async (route) => {
    const request = route.request();
    try { sent.push(JSON.parse(request.postData() || "{}")); } catch { sent.push({ unreadable: true }); }
    await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
  });
  if (enabled) await h.context.addInitScript((endpoint) => { window.__IAN_COUNT_TEST__ = { endpoint, sidPrefix: "test-" }; }, ENDPOINT);
  return sent;
}

const flagsOf = (s) => (s && "nd" in s ? [s.nd, s.nw, s.nm, s.nn, s.a] : null);

/* A browser of its own (not signed in) that reaches only the local server and the stubbed counter. */
async function device(h, { init, timezoneId } = {}) {
  // no service worker: from the second tab on it would carry the request past the route below (seen in WebKit)
  const context = await h.context.browser().newContext({ serviceWorkers: "block", ...(timezoneId ? { timezoneId } : {}) });
  const sent = [];
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (!url.includes("__count")) return url.startsWith(h.origin) ? route.continue() : route.abort();
    sent.push(JSON.parse(route.request().postData() || "{}"));
    return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
  });
  await context.addInitScript((endpoint) => { window.__IAN_COUNT_TEST__ = { endpoint, sidPrefix: "test-" }; }, ENDPOINT);
  if (init) await context.addInitScript(init);
  const open = async () => {                                     // a new tab each time: a new tab session, the same localStorage
    const tab = await context.newPage();
    sent.length = 0;
    await tab.goto(`${h.origin}/privacy.html`, { waitUntil: "load" });
    await tab.waitForTimeout(700);
    return tab;
  };
  return { context, sent, open };
}

export const flow = {
  name: "count-js",
  async run(h) {
    const { page } = h;
    await h.signIn();
    const sent = await withCounter(h, true);

    h.step("home page loads with count.js: one view, first-visit flag, a test- sid, no query or address");
    await h.goto("/index.html");
    await page.waitForFunction(() => !!window.ianCount);
    await h.pause(800);
    h.eq(sent.length, 1, "exactly one hit after loading index.html");
    h.eq(sent[0]?.kind, "view", "it is a view");
    h.eq(sent[0]?.path, "/index.html", "with the page path");
    h.eq(sent[0]?.f, 1, "flagged as the first hit of the tab session");
    h.expect(/^test-[0-9a-f]{24}$/.test(sent[0]?.sid ?? ""), "random sid with the test prefix");
    h.expect(await page.evaluate((sid) => sessionStorage.getItem("ic_sid") === sid && !localStorage.getItem("ic_sid") && !document.cookie, sent[0]?.sid), "sid only in sessionStorage, no cookie");
    h.expect(await page.evaluate(() => document.querySelectorAll("#gtIndex a").length > 5), "home page still renders its index");
    const sid = sent[0]?.sid;
    h.eq(sent[0]?.via, "", "no promo tag without ?via=");
    h.eq(flagsOf(sent[0]), [1, 1, 1, 1, 1], "first visit of this browser: first today/week/month, new, signed in");
    h.expect(await page.evaluate(() => /^\d{4}-\d{2}-\d{2}$/.test(localStorage.getItem("ic_last"))), "only the date is stored");
    const stored = await page.evaluate(() => localStorage.getItem("ic_last"));
    h.expect(!JSON.stringify(sent).includes(stored) && !JSON.stringify(sent).includes("lvksqmgfwkfbblfsozfk"), "neither the date nor the sign-in token is sent");

    h.step("a promo link (?via=ski) sends its tag with the first view only, nothing else from the query");
    await page.evaluate(() => sessionStorage.removeItem("ic_first"));
    sent.length = 0;
    await h.goto("/index.html?via=ski&x=secret");
    await page.waitForFunction(() => !!window.ianCount);
    await h.pause(800);
    h.eq(sent.map((s) => [s.path, s.f, s.via]), [["/index.html", 1, "ski"]], "first view carries via=ski and a clean path");
    h.expect(!JSON.stringify(sent).includes("secret"), "the rest of the query is not sent");
    await page.evaluate(() => window.ianCount.view("/x.html"));
    await h.pause(300);
    h.eq(sent[1]?.via, "", "later views carry no tag");
    h.eq(sent.map(flagsOf), [null, null], "counted today already: no device flags, not even in a new tab session");

    h.step("arcade hub: loading it is a view, opening a game is another with ?g=<id>, the game frame sends nothing");
    sent.length = 0;
    await h.goto("/pixelbreak.html");
    await page.waitForFunction(() => !!window.ianCount && typeof openGame === "function");
    await h.pause(500);
    h.eq(sent.map((s) => [s.kind, s.path, s.f]), [["view", "/pixelbreak.html", 0]], "arcade page view (not a first hit any more)");
    h.eq(sent[0]?.sid, sid, "same sid in the same tab session");
    await page.evaluate(() => openGame(GAMES.findIndex((g) => g.id === "snake")));
    await page.waitForFunction(() => document.getElementById("gf")?.contentDocument?.readyState === "complete");
    await h.pause(1500);
    h.eq(sent.map((s) => [s.kind, s.path]), [["view", "/pixelbreak.html"], ["view", "/pixelbreak.html?g=snake"]], "game open = view with the game's path, nothing from the frame");
    h.expect(await page.evaluate(() => document.getElementById("overlay").classList.contains("open")), "the game opened");

    h.step("a deep link counts once (the hub does not add a second view)");
    sent.length = 0;
    await h.goto("/pixelbreak.html?g=snake");
    await page.waitForFunction(() => document.getElementById("gf")?.contentDocument?.readyState === "complete");
    await h.pause(1200);
    h.eq(sent.filter((s) => s.kind === "view").map((s) => s.path), ["/pixelbreak.html?g=snake"], "one view for the deep link");   // the page left may still ping

    h.step("without the test switch (webdriver, not ian.lu) a page sends nothing and still has window.ianCount undefined");
    const other = await h.context.browser().newContext();
    const stray = [];
    await other.route("**/*", (route) => {
      const url = route.request().url();
      if (/__count|ian-count/.test(url)) stray.push(url);
      return url.startsWith(h.origin) ? route.continue() : route.abort();
    });
    const plain = await other.newPage();
    await plain.goto(`${h.origin}/index.html`, { waitUntil: "domcontentloaded" });
    await plain.waitForTimeout(1500);
    h.eq(stray.length, 0, "no counter request from a plain (webdriver) browser");
    h.expect(await plain.evaluate(() => !window.ianCount), "count.js stayed inactive");
    await other.close();

    h.step("devices: a second tab the same day is not counted again");
    const d = await device(h);
    await d.context.clock.setFixedTime(new Date("2026-12-29T11:00:00Z"));      // Tuesday, ISO week 53
    const tab = await d.open();
    h.eq(d.sent.map(flagsOf), [[1, 1, 1, 1, 0]], "new browser, not signed in");
    await d.open();
    h.eq(d.sent.map((s) => [s.f, flagsOf(s)]), [[1, null]], "second tab: a new visit, not a second device");

    h.step("devices: next day, next week, next month, new year inside week 53, then week 1");
    for (const [now, last, want, what] of [
      ["2026-12-29T11:00:00Z", "2026-12-28", [1, 0, 0, 0, 0], "next day, same week and month"],
      ["2026-12-29T11:00:00Z", "2026-12-27", [1, 1, 0, 0, 0], "Sunday before: new week"],
      ["2026-12-01T11:00:00Z", "2026-11-30", [1, 0, 1, 0, 0], "new month inside one week"],
      ["2027-01-01T11:00:00Z", "2026-12-31", [1, 0, 1, 0, 0], "new year, still week 53"],
      ["2027-01-04T11:00:00Z", "2027-01-03", [1, 1, 0, 0, 0], "week 53 to week 1"],
    ]) {
      await d.context.clock.setFixedTime(new Date(now));
      await tab.evaluate((day) => localStorage.setItem("ic_last", day), last);
      await d.open();
      h.eq(d.sent.map(flagsOf), [want], what);
    }
    await d.context.close();

    h.step("devices: the day is Luxembourg's, whatever the device's own time zone");
    const far = await device(h, { timezoneId: "Pacific/Auckland" });
    await far.context.clock.setFixedTime(new Date("2026-12-29T22:30:00Z"));    // 23:30 in Luxembourg, the 30th in Auckland
    const farTab = await far.open();
    h.eq(await farTab.evaluate(() => localStorage.getItem("ic_last")), "2026-12-29", "Luxembourg's date");
    await far.context.clock.setFixedTime(new Date("2026-12-29T23:30:00Z"));
    await far.open();
    h.eq(far.sent.map(flagsOf), [[1, 0, 0, 0, 0]], "after Luxembourg's midnight it is the next day");
    await far.context.close();

    h.step("devices: without localStorage the view is counted, with no flags");
    const blocked = await device(h, { init: () => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); } });
    await blocked.open();
    h.eq(blocked.sent.map((s) => [s.kind, flagsOf(s)]), [["view", null]], "one view, no flags");
    await blocked.context.close();

    h.step("devices: Do Not Track sends nothing and stores no date");
    const dnt = await device(h, { init: () => { Object.defineProperty(navigator, "doNotTrack", { get: () => "1" }); } });
    const dntTab = await dnt.open();
    h.eq(dnt.sent.length, 0, "nothing sent");
    h.eq(await dntTab.evaluate(() => localStorage.getItem("ic_last")), null, "nothing stored");
    await dnt.context.close();
  },
};

runIfMain(import.meta.url, flow);
