/* Flow — front seat (vir.html), phone size. All data FAKE; Supabase, Photon and OSRM are mocked.
 * Signed out: nothing about anyone. Signed in: enter a trip, take the suggestion, save, way back,
 * correct who sat where, delete, both languages, another account sees nothing. */
import { runIfMain, ME } from "./lib.mjs";

const OTHER = "22222222-2222-4222-8222-222222222222";
let trips = [];
let log = [];
let member = true;
let n = 0;
const reset = () => { trips = []; log = []; member = true; n = 0; };
const stamp = (action, t) => log.unshift({ trip_id: t.id, action, by_user: ME, at: new Date().toISOString(), legs: t.legs });
const PLACES = { alpha: [6.1, 49.6], bravo: [6.2, 49.65], charlie: [6.3, 49.7] };

export const flow = {
  name: "vir",
  viewport: { width: 390, height: 844 },
  touch: true,
  backend: {
    functions: { "vir-places": (body) => ({ places: body.q === "museum" ? [{ name: "Google museum", address: "alpha" }] : [], sources: body.q === "museum" ? [{ title: "Google museum - Google Maps", uri: "https://maps.google.com/?cid=1" }] : [] }) },
    tables: {
      front_seat_people: () => (member ? [{ user_id: ME, seat: "a", name: "Anna", home: { name: "Test home, Teststad", lat: 49.62, lon: 6.15 }, places: [{ name: "Test garage, Suburb", lat: 49.6, lon: 6.14 }] }, { user_id: OTHER, seat: "b", name: "Ben" }] : []),
      front_seat_log: () => (member ? log : []),
      front_seat_trips: ({ url, method, body }) => {
        if (method === "POST") {
          const t = { id: `t${++n}`, legs: body.legs, created_at: new Date().toISOString(), created_by: ME, updated_at: null, updated_by: null, deleted_at: null };
          trips = [...trips, t];
          stamp("add", t);
          return [{ id: t.id }];
        }
        if (method === "PATCH") {
          const id = url.searchParams.get("id").slice(3);
          trips = trips.map((t) => (t.id === id ? { ...t, ...body, updated_at: new Date().toISOString(), updated_by: ME } : t));
          const t = trips.find((x) => x.id === id);
          stamp(body.deleted_at ? "delete" : "edit", t);
          return [{ id }];
        }
        return member ? trips : [];
      },
    },
  },
  async run(h) {
    const { page, context } = h;
    reset();
    await context.route(/photon\.komoot\.io/, (route) => {
      const q = new URL(route.request().url()).searchParams.get("q").toLowerCase();
      const hit = Object.entries(PLACES).find(([name]) => name.startsWith(q));
      route.fulfill({ json: { features: hit ? [{ properties: { name: `Test ${hit[0]}`, city: "Teststad", countrycode: "LU" }, geometry: { coordinates: hit[1] } }] : [] }, headers: { "access-control-allow-origin": "*" } });
    });
    await context.route(/routing\.openstreetmap\.de/, (route) => route.fulfill({ json: { routes: [{ duration: 1200 }] }, headers: { "access-control-allow-origin": "*" } }));
    const text = () => page.textContent("main");
    const minutes = () => page.$$eval("[data-min]", (els) => els.map((e) => e.value));
    const pick = async (i, query) => {
      await page.fill(`[data-place="${i}"]`, query);
      await page.click(`[data-sugg="${i}"] [data-k="0"]`);
    };

    h.step("signed out: a notice and nothing else");
    await h.goto("/vir.html");
    await page.waitForSelector("#gateBtn");
    h.expect(!/Anna|Ben/.test(await page.content()), "no name in the page");
    h.eq(h.backend.calls.filter((c) => /^front_seat/.test(c.name)).length, 0, "no front_seat request");
    await h.shot("1-out");

    h.step("another account: nothing");
    await h.signIn();
    member = false;
    await h.goto("/vir.html");
    await page.waitForFunction(() => /net fir dëse Kont/.test(document.body.textContent));
    h.expect(await page.isHidden("#app"), "app stays hidden");
    member = true;

    h.step("a place OpenStreetMap does not know comes from Google Maps");
    await h.goto("/vir.html");
    await page.waitForSelector('[data-place="0"]');
    await page.fill('[data-place="0"]', "museum");
    await page.waitForFunction(() => /Google museum, alpha.*Google Maps/.test(document.querySelector('[data-sugg="0"]').textContent));

    h.step("no stops: one brother takes it");
    await h.goto("/vir.html");
    await page.waitForSelector('[data-place="0"]');
    await page.fill('[data-place="0"]', "zzz");
    await page.waitForFunction(() => /Näischt fonnt/.test(document.querySelector('[data-sugg="0"]').textContent));
    await page.fill('[data-place="0"]', "");
    await h.goto("/vir.html");
    await page.click('[data-home="1"]');
    h.eq(await page.inputValue('[data-place="1"]'), "Test home, Teststad", "home button fills the field");
    await page.fill('[data-place="0"]', "garage suburb");
    await page.click('[data-sugg="0"] [data-k="0"]');
    h.eq(await page.inputValue('[data-place="0"]'), "Test garage, Suburb", "a place only we know is found");
    await h.goto("/vir.html");
    await pick(0, "alpha");
    await pick(1, "bravo");
    await page.waitForFunction(() => document.querySelector("[data-min]")?.value === "20");
    h.expect(/Duerno läit Anna 20 Min\. vir\./.test(await text()), "reason names who is ahead");
    await h.shot("2-new");
    await page.click("#save");
    await page.waitForFunction(() => /Anna souz 20 Min\./.test(document.querySelector("#balance").textContent));
    h.eq(trips[0].legs.map((l) => l.front), ["a"], "saved as suggested");

    h.step("way back: the one behind sits in front");
    await page.click("#wayBack");
    h.eq(await minutes(), ["20"], "minutes kept");
    h.expect(/Ben huet 20 Min\. gefeelt\. Duerno sidd dir quitt\./.test(await text()), "evens out");

    h.step("a stop, a manual correction, an adult in front, a place that is not found");
    await page.click("#addStop");
    await page.fill('[data-place="1"]', "nowhere");
    await page.fill('[data-min="0"]', "15");
    await page.locator('[data-min="0"]').blur();
    await page.fill('[data-min="1"]', "10");
    await page.locator('[data-min="1"]').blur();
    await h.pause(400);
    await page.click('[data-leg="1"][data-flag="adult"]');
    h.expect(/Zielt net\./.test(await text()), "adult leg does not count");
    await page.click('[data-leg="0"][data-front="a"]');
    h.expect(/Vun dir geännert\./.test(await text()), "manual seat is marked");
    await h.shot("3-legs");
    await page.click("#save");
    await page.waitForFunction(() => /Anna souz 35 Min\./.test(document.querySelector("#balance").textContent));
    h.eq(trips[1].legs.map((l) => [l.min, l.front, l.adult]), [[15, "a", false], [10, null, true]], "saved as corrected");

    h.step("correct who really sat there, then delete");
    await page.click('[data-edit="t2"]');
    await page.click('[data-leg="0"][data-front="b"]');
    await page.click("#save");
    await page.waitForFunction(() => /Anna souz 5 Min\./.test(document.querySelector("#balance").textContent));
    h.expect(/Geännert: Anna/.test(await text()), "who changed it is shown");
    page.on("dialog", (d) => d.accept());
    await page.click('[data-del="t1"]');
    await page.waitForFunction(() => /Ben souz 15 Min\./.test(document.querySelector("#balance").textContent));
    await page.click("#history summary");
    h.expect(/Anna huet geläscht/.test(await text()), "deletion stays in the change list");
    await h.shot("4-history");

    h.step("recent places and English");
    await page.focus('[data-place="0"]');
    h.expect(/Viru kuerzem/.test(await text()), "recent places offered");
    await page.click('[data-sugg="0"] [data-k="0"]');
    h.expect((await page.inputValue('[data-place="0"]')) !== "", "a recent place fills the field");
    await page.click('#langSw [data-lang="en"], #langSw button:has-text("EN")');
    await page.waitForFunction(() => document.querySelector("#title").textContent === "Who sits in front?");
    h.expect(!/Faart|Umellen|Minutten|Geännert/.test(await text()), "no Luxembourgish left");
    await page.evaluate(() => scrollTo(0, 0));
    await h.shot("5-en");
    h.expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
  },
};

runIfMain(import.meta.url, flow);
