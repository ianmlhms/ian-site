/* Flow — site language (lang.js, LANG.md): Luxembourgish stays the default, English is added.
 * - browser language lb / de / fr -> Luxembourgish, anything else -> English (navigator.languages, first entry)
 * - the "LB | EN" switch changes the hub, is remembered (localStorage, and the account when signed in) and survives a reload
 * - ?lang=en|lb overrides the stored choice and the browser; a wrong value is ignored
 * - a game in the hub frame hears the language: window.__pbLang before its first script, the __pbLang message on a switch, and
 *   lang.js inside the frame follows it
 * - English catalogue names, t(dict, key), withLang(), and no console errors. */
import { runIfMain, ME, fakeJwt } from "./lib.mjs";

const LB_INTRO = "Direkt am Browser, ouni Download. Op iPad, Handy a Laptop.";
const EN_INTRO = "Right in your browser, no download. On iPad, phone and laptop.";

async function pageWithLanguages(h, languages) {
  const page = await h.context.newPage();
  await page.addInitScript((list) => {
    Object.defineProperty(navigator, "languages", { get: () => list });
    Object.defineProperty(navigator, "language", { get: () => list[0] });
  }, languages);
  return page;
}

/* A page signed in as an account (seeded session in localStorage, this page only: h.signIn() would clobber it for the whole context).
 * withLang: the account's saved language; the mocked auth backend answers without one, so /auth/v1/user and /token say it here. */
async function accountPage(h, languages, withLang) {
  const page = await pageWithLanguages(h, languages);
  const user = { id: ME, aud: "authenticated", role: "authenticated", email: "t@example.test", user_metadata: { username: "tester", ...(withLang ? { lang: withLang } : {}) }, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: fakeJwt(), refresh_token: "r", token_type: "bearer", expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version", "access-control-allow-methods": "GET,POST,PUT,OPTIONS", "content-type": "application/json" };
  if (withLang) await page.route(/\/auth\/v1\/(user|token)/, (route) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ status: 200, headers: cors, body: JSON.stringify(/token/.test(route.request().url()) ? session : user) }));
  await page.addInitScript(([key, value]) => { try { if (!sessionStorage.getItem("seeded")) { localStorage.clear(); sessionStorage.setItem("seeded", "1"); localStorage.setItem(key, JSON.stringify(value)); } } catch { /* about:blank has no storage */ } }, ["sb-lvksqmgfwkfbblfsozfk-auth-token", session]);
  return page;
}
const intro = (page) => page.evaluate(() => document.querySelector(".arc-sub")?.textContent.trim());
async function openHub(h, page, query = "") {
  await page.goto(h.origin + "/pixelbreak.html" + query, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.SiteLang && document.querySelector(".arc-sub")?.textContent.trim());
  await page.waitForTimeout(300);
}

export const flow = {
  name: "lang",
  locale: "en-US",
  async run(h) {
    const { context } = h;
    const errors = [];
    context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));

    h.step("browser language decides: lb / de / fr -> Luxembourgish, en / pt / ja -> English");
    for (const [languages, expected] of [[["lb-LU", "lb"], "lb"], [["de-DE", "de"], "lb"], [["fr-FR", "fr"], "lb"], [["fr-CH", "en"], "lb"], [["en-US", "en"], "en"], [["en-GB"], "en"], [["pt-PT"], "en"], [["ja-JP"], "en"], [["en-US", "lb"], "en"]]) {
      const page = await pageWithLanguages(h, languages);
      await openHub(h, page);
      h.eq(await page.evaluate(() => [SiteLang.get(), document.documentElement.lang, localStorage.getItem("site_lang"), localStorage.getItem("site_lang_pref")]), [expected, expected, expected, null], `${languages.join(",")} -> ${expected} (html lang + mirror set, no own choice stored)`);
      h.eq(await intro(page), expected === "lb" ? LB_INTRO : EN_INTRO, `${languages[0]}: hub text is ${expected}`);
      await page.close();
    }

    h.step("the LB | EN switch: shown in the hub header, toggles, remembers, survives a reload and a second tab");
    const page = await pageWithLanguages(h, ["en-US", "en"]);
    await openHub(h, page);
    h.eq(await page.evaluate(() => [...document.querySelectorAll("#langSw button")].map((b) => [b.dataset.lang, b.textContent, b.getAttribute("aria-pressed")])), [["lb", "LB", "false"], ["en", "EN", "true"]], "switch shows LB and EN, EN pressed");
    await page.click('#langSw button[data-lang="lb"]');
    await page.waitForFunction(() => document.querySelector(".arc-sub").textContent.trim() === "Direkt am Browser, ouni Download. Op iPad, Handy a Laptop.");
    h.eq(await page.evaluate(() => [SiteLang.get(), localStorage.getItem("site_lang_pref"), localStorage.getItem("site_lang"), document.documentElement.lang]), ["lb", "lb", "lb", "lb"], "LB clicked: hub in Luxembourgish, choice stored");
    h.eq(await page.evaluate(() => document.getElementById("search").placeholder), "Spiller sichen…", "search placeholder follows");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelector(".arc-sub")?.textContent.trim());
    h.eq(await intro(page), LB_INTRO, "after reload an English browser still shows the own choice (Luxembourgish)");
    const second = await context.newPage();
    await second.addInitScript(() => { Object.defineProperty(navigator, "languages", { get: () => ["en-US"] }); });
    await openHub(h, second);
    h.eq(await intro(second), LB_INTRO, "a second tab sees the stored choice");
    await second.click('#langSw button[data-lang="en"]');
    await second.waitForFunction(() => document.querySelector(".arc-sub").textContent.trim() === "Right in your browser, no download. On iPad, phone and laptop.");
    h.eq(await second.evaluate(() => localStorage.getItem("site_lang_pref")), "en", "EN clicked: stored");
    await second.close();

    h.step("English names in the catalogue follow the language; proper names stay");
    await page.evaluate(() => SiteLang.set("en"));
    await page.waitForTimeout(300);
    h.eq(await page.evaluate(() => [arcadeGameById("drive-mad").name, arcadeGameById("train-sim").short, arcadeGameById("ski").name, ArcadeCatalogue.descOf(arcadeGameById("ski"), SiteLang.get()).slice(0, 8)]), ["Stunt Driver", "Train Simulator", "Ski Alpen", "Ski the "], "names en");
    h.expect((await page.evaluate(() => document.body.innerText)).includes("Stunt Driver"), "the hub tile says Stunt Driver");
    await page.evaluate(() => SiteLang.set("lb"));
    await page.waitForTimeout(300);
    h.eq(await page.evaluate(() => arcadeGameById("drive-mad").name), "Stunt-Foerer", "names lb");
    h.expect((await page.evaluate(() => document.body.innerText)).includes("Stunt-Foerer"), "the hub tile says Stunt-Foerer again");

    h.step("?lang= overrides the browser and the stored choice; a wrong value is ignored; no URL choice is stored");
    await page.evaluate(() => localStorage.clear());
    await openHub(h, page, "?lang=lb");
    h.eq(await intro(page), LB_INTRO, "English browser + ?lang=lb -> Luxembourgish");
    h.eq(await page.evaluate(() => localStorage.getItem("site_lang_pref")), null, "the URL does not become the visitor's own choice");
    await page.evaluate(() => SiteLang.set("lb"));
    await openHub(h, page, "?lang=en");
    h.eq(await intro(page), EN_INTRO, "stored lb + ?lang=en -> English");
    await openHub(h, page, "?lang=xx");
    h.eq(await intro(page), LB_INTRO, "?lang=xx ignored, stored choice wins");
    h.eq(await page.evaluate(() => [SiteLang.withLang("pb/ski.html?x=1"), SiteLang.t({ a: { lb: "Moien {n}", en: "Hello {n}" } }, "a", { n: 2 }), SiteLang.t({ lb: { b: "Jo" }, en: {} }, "b"), SiteLang.t({}, "zz")]), ["/pb/ski.html?x=1&lang=lb", "Moien 2", "Jo", "zz"], "withLang and t() (both dict shapes, vars, fallback to lb, missing key visible)");
    await page.evaluate(() => localStorage.clear());

    h.step("a game in the hub frame: language before its first script, a message on every switch, lang.js inside follows");
    await openHub(h, page, "?lang=en");
    await page.evaluate(() => openGame(GAMES.findIndex((g) => g.id === "lux-drive")));
    await page.waitForFunction(() => document.getElementById("gf")?.contentDocument?.querySelector("canvas") && document.getElementById("gf").contentWindow.__pbLang);
    const frameInfo = () => page.evaluate(() => { const w = document.getElementById("gf").contentWindow; return [w.__pbLang, w.SiteLang ? w.SiteLang.get() : null, w.__got || null, w.document.documentElement.lang]; });
    h.eq((await frameInfo()).slice(0, 2), ["en", null], "frame has window.__pbLang = en (set by the hub, game has no lang.js yet)");
    await page.evaluate(() => {
      const w = document.getElementById("gf").contentWindow;
      w.addEventListener("message", (e) => { if (e.data && e.data.__pbLang) w.__got = e.data.__pbLang; });
      const s = w.document.createElement("script"); s.src = "/lang.js"; w.document.head.appendChild(s);
    });
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.SiteLang);
    h.eq((await frameInfo()).slice(0, 2), ["en", "en"], "lang.js loaded inside the frame starts in the hub's language");
    await page.evaluate(() => SiteLang.set("lb"));   // the hub header is behind the open game: same call the switch makes
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.__got === "lb");
    h.eq((await frameInfo()).slice(0, 3), ["lb", "lb", "lb"], "switch to LB: the frame got the message and lang.js changed");
    h.eq((await frameInfo())[3], "lb", "frame <html lang> follows");
    await page.evaluate(() => SiteLang.set("en"));
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.SiteLang.get() === "en");

    h.step("the switch is in the open game's bar (hub): shows the other language, switches the open game live, bar texts follow");
    h.eq(await page.$$eval("#gh .arcade-bar__lang", (e) => e.length), 1, "one language button in the game bar");
    h.eq((await page.textContent("#gh .arcade-bar__lang")).trim(), "LB", "in English the button offers LB");
    h.eq(await page.getAttribute("#gh .arcade-bar__mute", "aria-label"), "Sound off", "bar texts are English (mute)");
    await page.click("#gh .arcade-bar__lang");
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.__got === "lb");
    h.eq((await frameInfo()).slice(0, 2), ["lb", "lb"], "button click: the open game switched to lb");
    h.eq((await page.textContent("#gh .arcade-bar__lang")).trim(), "EN", "in Luxembourgish the button offers EN");
    h.eq(await page.getAttribute("#gh .arcade-bar__mute", "aria-label"), "Toun aus", "bar texts follow (mute, lb)");
    await page.click("#gh .arcade-bar__lang");
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.SiteLang.get() === "en");
    h.eq(await page.evaluate(() => SiteLang.get()), "en", "and back to English");

    h.step("account: the choice is pushed to the account (user_metadata.lang)");
    const puts = [];
    context.on("request", (request) => { if (request.method() === "PUT" && /\/auth\/v1\/user/.test(request.url())) puts.push(request.postData()); });
    const signed = await accountPage(h, ["en-US"], null);
    await openHub(h, signed);
    await signed.waitForFunction(() => document.querySelector(".pb-acct")?.textContent.includes("tester"), null, { timeout: 8000 });
    await signed.click('#langSw button[data-lang="lb"]');
    await signed.waitForTimeout(1200);
    h.expect(puts.some((body) => /"lang":"lb"/.test(body || "")), `account got user_metadata.lang=lb (${puts.length} update call(s))`);
    await signed.close();

    h.step("an account saved as English reaches an lb browser that has no own choice yet");
    const fresh = await accountPage(h, ["lb-LU"], "en");
    await openHub(h, fresh);
    await fresh.waitForFunction(() => document.querySelector(".arc-sub").textContent.trim() === "Right in your browser, no download. On iPad, phone and laptop.", null, { timeout: 8000 }).catch(() => {});
    h.eq(await intro(fresh), EN_INTRO, "account language (en) applied on a device with an lb browser");
    h.eq(await fresh.evaluate(() => localStorage.getItem("site_lang_pref")), "en", "and kept as this device's choice");
    await fresh.close();
    await page.close();

    h.step("no uncaught errors");
    h.eq(errors, [], "no page errors");
  },
};
runIfMain(import.meta.url, flow);
