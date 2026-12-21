/* Flow — Hotel Atlas (/hotels/): the list loads from the small index file, search / region / status / chips / sort filter it,
 * "show more" appends, a card opens and lazy-loads its region file (sources, checked date, one short excerpt), a shared link
 * (#h-<id>) opens that hotel, the lazy map shares filters and cards, both languages work, every file stays small, and the PRIVACY assertion:
 * the page text and every published JSON file contain no name or relation of a private person, no stay or trip hint, no
 * research-process words, and no review excerpt longer than 15 words. */
import { runIfMain } from "./lib.mjs";

const FORBIDDEN = new RegExp([
  "ownStay", "our stay", "we stayed", "\\bian\\b", "\\bquinn\\b", "\\bmaureen\\b", "\\braoul\\b", "mulheim", "\\bpapa\\b", "\\bmama\\b",
  "\\bmum\\b", "\\bmom\\b", "\\bdad\\b", "teen", "\\bkids?\\b", "\\b(?:my|our|his|her) son\\b", "12-year", "\\b12\\+", "12-17",
  "(?<![\\w-])(?:the|this|our|your|my) family\\b(?![- ]\\w)", "\\bfamilies with\\b", "\\bwe\\b", "\\bour\\b", "\\bours\\b", "\\bmy\\b",
  "\\bstayed\\b", "\\bbooked\\b", "\\bparents?\\b", "luxair", "connector", "snippet", "existing record", "hotels\\.json", "claude", "\\bllm\\b", "\\bagent\\b",
].join("|"), "i");
const MAX_FILE_BYTES = 1_500_000;
const MAX_CHUNK_BYTES = 310 * 1024;
const MAX_INDEX_BYTES = 335_070 + 2_000;
const TILE_HOST = "https://tile.openstreetmap.org/";
const EMPTY_TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");

async function storage(page) {
  return page.evaluate(() => ({
    local: { ...localStorage }, session: { ...sessionStorage }, cookies: document.cookie
  }));
}

function choice(page, field, value) {
  return page.locator(`#hx${field}Choices input[type="checkbox"][value="${value}"]`);
}

async function selectChoices(page, field, ...values) {
  await page.click(`#hx${field}`);
  for (const value of values) await choice(page, field, value).check();
  await page.keyboard.press("Escape");
}

async function checkMultipleChoices(h, hotels) {
  const { page } = h;
  const count = async () => Number((await page.locator("#hxCount").innerText()).split(" of ")[0].replace(/\D/g, ""));
  const checked = (field) => page.locator(`#hx${field}Choices input:checked`).evaluateAll((boxes) => boxes.map((box) => box.value));
  const params = () => new URL(page.url()).searchParams;

  h.step("country search and checkboxes work with the keyboard");
  const country = page.getByRole("button", { name: "Country All countries", exact: true });
  await country.press("Enter");
  h.eq(await country.getAttribute("aria-expanded"), "true", "Enter opens the country disclosure");
  h.expect(await page.getByRole("group", { name: "Country", exact: true }).isVisible(), "the panel has an accessible group name");
  await page.keyboard.press("Tab");
  h.eq(await page.evaluate(() => document.activeElement.id), "hxCountrySearch", "Tab reaches the country search");
  const search = page.getByRole("searchbox", { name: "Search countries" });
  await search.fill("zzzzz");
  h.expect(await page.isVisible("#hxCountryEmpty"), "a search with no matching countries has a status message");
  await search.fill("france");
  const france = page.getByRole("checkbox", { name: /^France \(\d+\)$/ });
  h.eq(await page.getByRole("group", { name: "Country", exact: true }).getByRole("checkbox").count(), 1, "search narrows the checkbox list");
  // WebKit on macOS uses Option-Tab to include every interactive element.
  const fullTab = process.env.FLOW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(fullTab);
  h.eq(await page.evaluate(() => document.activeElement.textContent), "Clear all", "keyboard navigation reaches the panel's Clear all button");
  await page.keyboard.press(fullTab);
  h.eq(await page.evaluate(() => document.activeElement.value), "France", "Tab reaches the matching checkbox");
  await page.keyboard.press("Space");
  h.expect(await france.isChecked(), "Space selects France");
  h.eq(await page.evaluate(() => document.activeElement.value), "France", "the checkbox keeps focus when counts update");
  h.eq(await count(), hotels.filter((hotel) => hotel.k === "France").length, "one country returns only its hotels");
  await search.fill("italy");
  await page.getByRole("checkbox", { name: /^Italy \(\d+\)$/ }).check();
  const union = hotels.filter((hotel) => ["France", "Italy"].includes(hotel.k));
  h.eq(await count(), union.length, "France plus Italy gives the union");
  h.eq(await page.locator("#hxCountry").innerText(), `2 of ${new Set(hotels.map((hotel) => hotel.k)).size} selected`, "country summary counts selections, including those hidden by search");
  await page.keyboard.press("Escape");
  h.eq(await page.locator("#hxCountry").getAttribute("aria-expanded"), "false", "Escape closes the disclosure");
  h.eq(await page.evaluate(() => document.activeElement.id), "hxCountry", "Escape returns focus to the button");

  h.step("multiple choices combine across facets and round-trip in the URL");
  await selectChoices(page, "Region", "Europe", "Alps");
  await selectChoices(page, "Type", "l", "c");
  await selectChoices(page, "Size", "60", "301");
  await page.selectOption("#hxStatus", "f");
  const inRegions = (hotel) => ["Europe", "Alps"].includes(hotel.r);
  const inSizes = (hotel) => hotel.m > 0 && (hotel.m <= 60 || hotel.m > 300);
  const expected = union.filter((hotel) => inRegions(hotel) && inSizes(hotel) && hotel.f);
  h.eq(await count(), expected.length, "choices are ANDed across facets and status");
  h.eq(await page.locator("#hxToggle").textContent(), "Filters (5)", "the badge counts five active filter groups");
  const selectedParams = { r: "Europe,Alps", c: "France,Italy", t: "l,c", z: "60,301", s: "f" };
  h.eq(Object.fromEntries(Object.keys(selectedParams).map((key) => [key, params().get(key)])), selectedParams, "multi-value URL contains comma-separated choices");
  const roundTrip = new URL(page.url());
  await h.goto(roundTrip.pathname + roundTrip.search);
  await page.waitForSelector(".hx-row");
  h.eq(await count(), expected.length, "the shared URL restores the same results");
  h.eq(await checked("Country"), ["France", "Italy"], "the shared URL restores both country checkboxes");
  h.eq(await checked("Region"), ["Europe", "Alps"], "the shared URL restores both regions");
  h.eq(await checked("Type"), ["l", "c"], "the shared URL restores both types");
  h.eq(await checked("Size"), ["60", "301"], "the shared URL restores both sizes");
  await page.click("#hxCountry");
  const belgium = hotels.filter((hotel) => hotel.k === "Belgium" && inRegions(hotel) && inSizes(hotel) && hotel.f).length;
  h.expect(await page.getByRole("checkbox", { name: `Belgium (${belgium})`, exact: true }).isVisible(), "country counts ignore country selections and respect other filters");
  h.eq(await choice(page, "Country", "Japan").count(), 0, "country options stay within the selected regions");
  await choice(page, "Country", "Belgium").check();
  await page.click("#hxRegion");
  h.expect(await page.isHidden("#hxCountryChoices"), "clicking outside closes the previous disclosure");
  await choice(page, "Region", "Europe").uncheck();
  h.eq(params().get("c"), "France,Italy", "narrowing the region drops Belgium and keeps both Alpine countries");
  await page.keyboard.press("Escape");
  await page.click("#hxCountry");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  h.eq(await checked("Country"), [], "panel Clear all deselects all countries");
  h.expect(!params().has("c") && params().get("r") === "Alps", "panel Clear all affects only that filter");
  await page.click("#hxReset");
  h.eq(await count(), hotels.length, "page Reset restores the full list");
  h.expect(["r", "c", "t", "z", "s"].every((key) => !params().has(key)), "page Reset clears filter URL parameters");
  h.eq(await page.locator("#hxRegion").innerText(), "All regions", "empty selections use the unfiltered summary");

  h.step("old single-value links and mixed-validity URLs");
  const legacy = hotels.filter((hotel) => hotel.r === "Europe" && hotel.k === "France" && !hotel.cy && hotel.m > 0 && hotel.m <= 150);
  await h.goto("/hotels/?r=Europe&c=France&t=l&z=150&lang=en");
  await page.waitForSelector(".hx-row");
  h.eq(await count(), legacy.length, "a legacy single-value URL keeps its original meaning");
  await h.goto("/hotels/?r=Europe,toString&c=France,France,Japan,unknown&t=l,invalid&z=150,999&lang=en");
  await page.waitForSelector(".hx-row");
  h.eq(await count(), legacy.length, "invalid, duplicate and out-of-region values do not change the result");
  h.eq(await checked("Country"), ["France"], "only the valid country in the selected region is checked");
  await page.click("#hxReset");
}

async function checkPins(h, hotels, geo, label) {
  const count = hotels.filter((hotel) => geo[hotel.i]).length;
  const format = (n) => n.toLocaleString("en-GB");
  await h.page.waitForFunction((n) => document.querySelector("#hxMap").dataset.pins === String(n), count);
  h.eq(await h.page.locator("#hxMap").getAttribute("data-pins"), String(count), `${label}: ${count} pins`);
  h.eq(await h.page.locator("#hxMapCount").innerText(), `${format(count)} on the map · ${format(hotels.length - count)} without a position`, "visible count includes hotels without a position");
  h.eq(await h.page.locator("#hxCount").innerText().then((text) => text.split(" of ")[0]), format(hotels.length), "same filtered total as the list");
}

async function checkBeach(h, index, geo, network) {
  const { page } = h;
  const path = `/hotels/data/beach.${index.v}.json`;
  const requests = () => network.filter(({ url }) => new URL(url).pathname === path).length;
  const select = page.getByRole("combobox", { name: "Distance to the beach", exact: true });
  const count = async () => Number((await page.locator("#hxCount").innerText()).split(" of ")[0].replace(/\D/g, ""));
  const params = () => new URL(page.url()).searchParams;
  h.step("beach distances stay lazy until a valid radius is selected");
  h.eq(index.beach, "beach", "the index names the beach dataset");
  await h.goto("/hotels/?lang=en&b=501");
  await page.waitForSelector(".hx-row");
  h.eq(await select.inputValue(), "", "an unsupported radius is ignored");
  h.eq(await count(), index.hotels.length, "invalid radius leaves the list unfiltered");
  h.eq(requests(), 0, "list, details, map and invalid radius have not requested beach data");
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === path);
  await select.selectOption("10000");
  const bytes = await (await response).body();
  const distances = JSON.parse(bytes);
  const ids = new Set(index.hotels.map((hotel) => hotel.i));
  h.expect(bytes.length <= 64 * 1024 && Object.entries(distances).every(([id, m]) =>
    ids.has(id) && Number.isInteger(m) && m >= 0 && m <= 10000), "beach file fits 64 KiB and only contains published ids and integer metres");
  await page.waitForSelector("#hxList .hx-row");
  const within = (radius) => index.hotels.filter((hotel) => hotel.bt === "own" || distances[hotel.i] <= radius);
  let previous = ids;
  for (const radius of [10000, 5000, 2000, 1000, 500, 100]) {
    await select.selectOption(String(radius));
    const expected = within(radius);
    h.eq(await count(), expected.length, `${radius} m includes ${expected.length} hotels`);
    const rows = await page.evaluate((limit) => {
      const more = document.querySelector("#hxMore");
      for (let i = 0; !more.hidden && i < limit; i++) more.click();
      return [...document.querySelectorAll("#hxList .hx-row")].map((row) => row.dataset.id);
    }, Math.ceil(index.hotels.length / 30));
    const current = new Set(rows);
    h.expect(rows.length === expected.length && expected.every(({ i }) => current.has(i)), `${radius} m returns exactly the mapped matches plus own beaches`);
    h.expect(current.size < previous.size && rows.every((id) => previous.has(id)), `${radius} m is a strict subset of the previous results`);
    previous = current;
  }
  h.eq(requests(), 1, "all six radii reuse one file");
  h.eq(params().get("b"), "100", "beachfront is shareable in metres");
  h.eq(await page.locator("#hxToggle").textContent(), "Filters (1)", "distance counts as one active filter");
  const own = index.hotels.find((hotel) => hotel.bt === "own" && distances[hotel.i] == null);
  h.expect(own && !(await page.locator(`#h-${own.i} .hx-tags`).innerText()).includes("OpenStreetMap"), "own beach without a distance gets no estimate");
  h.expect(await page.getByText("Beach approx. 0 m (OpenStreetMap)", { exact: true }).count() > 0, "a known zero is shown");
  await page.click('[data-k="beach"]');
  h.eq(await count(), index.hotels.filter((hotel) => hotel.bt === "own").length, "own beach remains a separate filter");
  await page.click('[data-k="beach"]');
  await page.fill("#hxQ", "zzzzzzzz");
  await page.waitForSelector("#hxEmpty");
  h.expect((await page.locator("#hxEmpty").innerText()).includes("distance to the beach"), "empty results suggest changing the radius");
  await page.fill("#hxQ", "");
  await page.waitForSelector(".hx-row");

  h.step("shared beach radius restores the list, translates, fits a phone and filters the map");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hx-row");
  await page.click("#hxToggle");
  h.eq(await select.inputValue(), "100", "shared link selects beachfront");
  h.eq(await count(), within(100).length, "the URL restores the same results");
  await page.click('#langSw [data-lang="lb"]');
  h.eq(await page.locator("#hxLblBeach").innerText(), "Distanz zum Strand", "Luxembourgish beach label");
  h.expect(await page.locator(".hx-tags").filter({ hasText: /Strand ca\. .* m \(OpenStreetMap\)/ }).count() > 0, "Luxembourgish card distances");
  h.expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "phone filters and cards fit without horizontal scrolling");
  await page.click('#langSw [data-lang="en"]');
  await page.click("#hxMapView");
  await page.waitForSelector("#hxMap .leaflet-tile-loaded");
  await checkPins(h, within(100), geo, "beachfront");
  await select.selectOption("500");
  await checkPins(h, within(500), geo, "500 m");
  await selectChoices(page, "Region", "Europe", "Asia");
  await checkPins(h, within(500).filter((hotel) => ["Europe", "Asia"].includes(hotel.r)), geo, "500 m in Europe or Asia");
  h.eq(await page.locator("#hxToggle").textContent(), "Filters (2)", "the radius and multiple regions count as two filters");
  await page.click("#hxReset");
  await checkPins(h, index.hotels, geo, "reset beach radius");
  h.expect(!params().has("b") && await select.inputValue() === "", "Reset clears the radius and URL");
  await page.setViewportSize({ width: 1180, height: 820 });

  h.step("unavailable distances show a message and can be retried");
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await page.route("**" + path, async (route) => {
    await pending;
    await route.fulfill({ json: { invalid: -1 } });
  }, { times: 1 });
  await h.goto("/hotels/?lang=en&b=500");
  await page.getByText("Loading beach distances…").waitFor();
  h.expect(await page.isHidden(".hx-row") && await page.isHidden("#hxEmpty"), "loading shows neither unfiltered hotels nor an empty result");
  release();
  await page.waitForSelector("#hxBeachRetry");
  h.expect((await page.locator("#hxCount").innerText()).includes("could not be loaded") && await page.isHidden(".hx-row"), "invalid data never shows unfiltered results");
  await page.click("#hxBeachRetry");
  await page.waitForSelector("#hxList .hx-row");
  h.eq(await count(), within(500).length, "retry applies the shared radius");

  const outside = index.hotels.find((hotel) => hotel.bt !== "own" && distances[hotel.i] > 100 && distances[hotel.i] < 1000);
  await h.goto(`/hotels/?lang=en&b=100#h-${outside.i}`);
  const card = page.locator(`#h-${outside.i}`);
  await card.locator(".hx-detail:not([hidden]) .hx-prices").waitFor();
  h.expect(!params().has("b") && await select.inputValue() === "", "a shared hotel clears a conflicting radius after distances load");
  h.expect((await card.locator(".hx-tags").innerText()).includes(`Beach approx. ${distances[outside.i]} m (OpenStreetMap)`), "the open card shows the mapped distance");
}

async function checkTripLink(h, card, hotel, detail, trip) {
  const link = card.locator('[data-price="booking"]');
  await link.waitFor();
  const url = new URL(await link.getAttribute("href"));
  const params = new URLSearchParams();
  if (!detail.bku) params.set("ss", [hotel.n, hotel.p, hotel.k].filter(Boolean).join(", "));
  params.set("checkin", trip.arrival);
  params.set("checkout", trip.departure);
  params.set("group_adults", trip.adults);
  params.set("group_children", trip.children);
  for (const age of trip.ages) params.append("age", age);
  params.set("no_rooms", trip.rooms);
  params.set("selected_currency", "EUR");
  h.eq(url.origin, "https://www.booking.com", "booking opens Booking.com");
  h.eq(url.pathname, detail.bku ? new URL(detail.bku).pathname : "/searchresults.html", "booking uses the hotel page or hotel-name search");
  h.eq([...url.searchParams], [...params], "booking has exactly the trip parameters");
  h.eq(await link.getAttribute("target"), "_blank", "booking opens in a new tab");
  h.eq(await link.getAttribute("rel"), "noopener nofollow", "booking link attributes");
}

async function checkTrip(h, index, details, geo, network, hits, walk) {
  const { page } = h;
  await page.click('#langSw [data-lang="en"]');
  const byId = Object.fromEntries(details);
  const tripPath = `/hotels/data/${index.trip}.${index.v}.json`;
  const tripRequests = () => network.filter(({ url }) => new URL(url).pathname === tripPath);
  h.eq(tripRequests(), [], "trip facts stay lazy throughout list and map interactions without a trip");
  h.eq(await page.evaluate(() => localStorage.getItem("hotelAtlasTrip")), null, "no trip saved initially");

  h.step("practical filters work without a trip");
  await page.selectOption("#hxRating", "45");
  await page.click('[data-k="food"]');
  await page.click('[data-k="beach"]');
  await page.click('[data-k="modern"]');
  const filtered = index.hotels.filter((hotel) => (hotel.ta ? hotel.ta[0] >= 4.5 : hotel.bk?.[0] >= 9) &&
    hotel.fs >= 4 && hotel.bt === "own" && hotel.st === "modern");
  h.expect(filtered.length > 0, "combined practical filters have results");
  h.eq(Number((await page.locator("#hxCount").innerText()).split(" of ")[0].replace(/\D/g, "")), filtered.length, "practical filters share the list pipeline");
  const filters = new URL(page.url()).searchParams;
  h.expect(filters.get("rating") === "45" && ["food", "beach", "modern"].every((key) => filters.get(key) === "1"), "practical filters are shareable");
  await page.click("#hxReset");
  h.eq(tripRequests(), [], "practical filters do not fetch trip data");

  h.step("an empty trip has no default party, validates dates and requires each child's age");
  await page.locator("#hxList .hx-head").first().click();
  await page.locator("[data-trip-edit]").click();
  h.eq(await page.evaluate(() => document.activeElement.id), "hxArrival", "the card prompt opens and focuses the trip editor");
  h.eq(await page.locator("#hxAdults").inputValue(), "", "no default adults");
  h.eq(await page.locator("#hxChildren").inputValue(), "", "no default children");
  h.eq(await page.locator("#hxRooms").inputValue(), "", "no default rooms");
  await page.click("#hxTripSave");
  h.eq(await page.locator("#hxTripError").innerText(), "Enter the arrival and departure dates.", "empty dates are rejected");
  const year = await page.evaluate(() => new Date().getFullYear() + 1);
  const trip = { v: 1, arrival: `${year}-01-12`, departure: `${year}-01-19`, adults: 2, children: 1, rooms: 1, ages: [8] };
  await page.fill("#hxArrival", trip.arrival);
  await page.fill("#hxDeparture", trip.departure);
  await page.selectOption("#hxAdults", "2");
  await page.selectOption("#hxChildren", "1");
  await page.selectOption("#hxRooms", "1");
  h.eq(await page.locator("#hxAge0").inputValue(), "", "no default child age");
  await page.click("#hxTripSave");
  h.eq(await page.locator("#hxTripError").innerText(), "Choose an age for each child.", "child age is required");
  h.eq(tripRequests(), [], "invalid trips do not fetch facts");
  await page.selectOption("#hxAge0", "8");
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === tripPath);
  await page.click("#hxTripSave");
  const bytes = await (await response).body();
  const facts = JSON.parse(bytes);
  h.eq(tripRequests().length, 1, "setting the trip fetches one trip data file");
  h.expect(bytes.length <= MAX_CHUNK_BYTES, "trip facts stay within 310 KB");
  h.expect(Object.keys(facts).length === index.hotels.length && index.hotels.every(({ i }) => Array.isArray(facts[i]) &&
    facts[i].length === 3 && facts[i].every((v, k) => v === null || (Number.isInteger(v) && v >= 0 && v <= (k === 0 ? 4095 : 1)))),
  "trip data has only a month mask and two capacity flags per hotel id");
  walk(facts, "trip", "trip");
  h.eq(hits, [], "trip data passes the privacy scan");
  h.eq(await page.evaluate(() => JSON.parse(localStorage.getItem("hotelAtlasTrip"))), trip, "trip data is saved on this device");
  h.expect(!page.url().includes(trip.arrival) && !page.url().includes(trip.departure), "saving does not put dates in the address");

  const open = (hotel) => facts[hotel.i][0] === null || (facts[hotel.i][0] & 1) !== 0;
  const fits = (hotel) => facts[hotel.i][1] !== 0;
  const childrenOK = index.hotels.filter((hotel) => !hotel.ao);
  const shown = childrenOK.filter((hotel) => open(hotel) && fits(hotel));
  const listCount = `${shown.length.toLocaleString("en-GB")} of ${index.hotels.length.toLocaleString("en-GB")} hotels · ${(index.hotels.length - shown.length).toLocaleString("en-GB")} hidden for this trip`;
  await page.waitForFunction((count) => document.querySelector("#hxCount").textContent === count, listCount);
  h.expect(childrenOK.length < index.hotels.length && childrenOK.some((hotel) => !open(hotel) && fits(hotel)) &&
    childrenOK.some((hotel) => open(hotel) && !fits(hotel)), "adults-only, closed and known-too-small exclusions each have a fixture");
  h.expect(await page.locator("#hxList .hx-row").evaluateAll((rows, ids) => rows.every((row) => ids.includes(row.dataset.id)), shown.map((hotel) => hotel.i)), "visible list cards all pass the trip filters");

  h.step("booking and hotel website links use the same trip in list details");
  const direct = shown.find((hotel) => /^https?:\/\/(?:[\w-]+\.)?booking\.com\/hotel\/[a-z]{2}\/[^/?#]+\.html(?:[?#]|$)/i.test(byId[hotel.i].bku || "") && byId[hotel.i].web);
  const fallback = shown.find((hotel) => !byId[hotel.i].bku && facts[hotel.i][0] === null && facts[hotel.i][1] === null);
  h.expect(direct && fallback, "both direct booking and fallback fixtures exist");
  const openSharedCard = async (hotel) => {
    const id = encodeURIComponent(hotel.i);
    await h.goto(`/hotels/?lang=en&card=${id}#h-${id}`);
    const card = page.locator(`#h-${hotel.i}`);
    await card.locator(".hx-prices").waitFor();
    return card;
  };
  const directCard = await openSharedCard(direct);
  h.eq(await directCard.locator(".hx-prices h3").textContent(), "Prices for your trip", "English pricing heading");
  await checkTripLink(h, directCard, direct, byId[direct.i], trip);
  const website = directCard.locator('[data-price="website"]');
  h.eq(await website.innerText(), "Hotel website", "English hotel website button");
  h.eq(await website.getAttribute("href"), new URL(byId[direct.i].web).href, "website URL carries no trip parameters");
  h.eq(await website.getAttribute("target"), "_blank", "hotel website opens in a new tab");
  h.eq(await website.getAttribute("rel"), "noopener nofollow", "website link attributes");
  h.eq(await directCard.locator(".hx-prices small").innerText(), "Enter the dates again there", "website date note");
  const fallbackCard = await openSharedCard(fallback);
  await checkTripLink(h, fallbackCard, fallback, byId[fallback.i], trip);
  await fallbackCard.getByText("Season unknown", { exact: true }).waitFor();
  h.expect(await fallbackCard.getByText("Room for 3: not confirmed", { exact: true }).isVisible(), "unknown facts remain visible and are labelled");

  h.step("map pin count reflects the trip and both trip chips");
  await page.click("#hxMapView");
  await page.waitForSelector("#hxMap .leaflet-tile-loaded");
  await checkPins(h, shown, geo, "trip filters on");
  await selectChoices(page, "Country", "France", "Italy");
  await checkPins(h, shown.filter((hotel) => ["France", "Italy"].includes(hotel.k)), geo, "country union with trip filters on");
  await page.click("#hxReset");
  h.eq(await page.locator("#hxSeasonFilter").innerText(), "Open on your dates", "English season chip");
  h.eq(await page.locator("#hxPartyFilter").innerText(), "Fits 3 people", "English party chip");
  await page.click("#hxSeasonFilter");
  await checkPins(h, childrenOK.filter(fits), geo, "season filter off");
  await page.click("#hxPartyFilter");
  await checkPins(h, childrenOK, geo, "both trip chips off; adults-only still excluded");
  h.expect(new URL(page.url()).searchParams.get("season") === "0" && new URL(page.url()).searchParams.get("party") === "0", "trip filter switches are shareable");
  await page.click("#hxReset");
  await checkPins(h, shown, geo, "trip filters restored by Reset");
  const mapHotel = shown.find((hotel) => hotel.n === "Abu Camp");
  await page.fill("#hxQ", mapHotel.n);
  await checkPins(h, [mapHotel], geo, "one hotel with trip filters active");
  await page.locator("#hxMap .hx-pin").click();
  await checkTripLink(h, page.locator("#hxMapCard"), mapHotel, byId[mapHotel.i], trip);

  h.step("trip survives reload, translates, and fits the phone and both tablet layouts");
  await page.reload({ waitUntil: "domcontentloaded" });
  await checkPins(h, [mapHotel], geo, "remembered trip after reload");
  h.eq(await page.evaluate(() => JSON.parse(localStorage.getItem("hotelAtlasTrip"))), trip, "same trip after reload");
  h.expect((await page.locator("#hxTripSummary").innerText()).includes("2 adults · 1 child (8)"), "English summary carries the saved party");
  await page.click('#langSw [data-lang="lb"]');
  h.eq(await page.locator("#hxSeasonFilter").innerText(), "Op an deem Zäitraum", "Luxembourgish season chip");
  h.eq(await page.locator("#hxPartyFilter").innerText(), "Passt fir 3 Persounen", "Luxembourgish party chip");
  h.expect((await page.locator("#hxTripSummary").innerText()).includes("2 Erw. · 1 Kand (8)"), "Luxembourgish summary");
  await page.locator("#hxMap .hx-pin").click();
  await page.locator("#hxMapCard .hx-prices h3").waitFor();
  h.eq(await page.locator("#hxMapCard .hx-prices h3").textContent(), "Präisser fir är Rees", "Luxembourgish prices heading");
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820]]) {
    await page.setViewportSize({ width, height });
    h.expect(await page.isHidden("#hxTripForm"), `${width}px: trip starts collapsed`);
    await page.click("#hxTripEdit");
    h.eq(await page.locator("#hxAge0").inputValue(), "8", "editor retains the saved age");
    h.expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: trip fields fit the viewport`);
    await page.click("#hxTripCancel");
  }

  h.step("multiple child ages repeat in the link, and two rooms disable the room filter");
  await page.click('#langSw [data-lang="en"]');
  await page.click("#hxListView");
  await page.click("#hxTripEdit");
  await page.selectOption("#hxChildren", "2");
  h.eq(await page.locator("#hxAge0").inputValue(), "8", "existing age stays when adding a child");
  await page.selectOption("#hxAge1", "0");
  await page.selectOption("#hxRooms", "2");
  await page.click("#hxTripSave");
  h.expect(await page.isHidden("#hxPartyFilter"), "two rooms remove the party filter");
  const multiTrip = { ...trip, children: 2, rooms: 2, ages: [8, 0] };
  await checkTripLink(h, await openSharedCard(direct), direct, byId[direct.i], multiTrip);
  const beforeForget = tripRequests().length;
  await page.click("#hxTripForget");
  h.eq(await page.evaluate(() => localStorage.getItem("hotelAtlasTrip")), null, "Forget removes the local trip");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#hxList .hx-row");
  h.eq(tripRequests().length, beforeForget, "reloading after Forget does not request trip facts");
  h.eq(await page.locator("#hxTripEdit").innerText(), "Add trip", "empty trip after reload");
  h.expect(await page.isHidden("#hxTripChips"), "trip chips disappear after forgetting");
  for (const [label, raw] of [["corrupt", "{"], ["expired", JSON.stringify({ ...trip, arrival: "2000-01-12", departure: "2000-01-19" })]]) {
    await page.evaluate((value) => localStorage.setItem("hotelAtlasTrip", value), raw);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#hxList .hx-row");
    h.eq(await page.evaluate(() => localStorage.getItem("hotelAtlasTrip")), null, `${label} trip is discarded on read`);
  }
  h.eq(tripRequests().length, beforeForget, "discarded trips do not load the trip facts");

  const leaks = network.filter(({ url, body }) => /(?:checkin|checkout|group_adults|group_children|no_rooms|(?:[?&])age|hotelAtlasTrip)=|hotelAtlasTrip|"(?:arrival|departure|adults|children|ages)"\s*:/.test(decodeURIComponent(url) + " " + (body || "")) ||
    [trip.arrival, trip.departure].some((date) => (url + (body || "")).includes(date)));
  h.eq(leaks, [], "no request to the site, analytics or any third party carries trip entry data");
  h.expect(![...new URL(page.url()).searchParams.keys()].some((key) => ["checkin", "checkout", "group_adults", "group_children", "age", "no_rooms"].includes(key)), "the address contains no trip inputs");
}

export const flow = {
  name: "hotels",
  locale: "en-US",
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const policyErrors = [], consoleErrors = [], mapRequests = [], network = [];
    page.on("console", (message) => {
      if (/integrity|digest|content.security.policy|\bCSP\b/i.test(message.text())) policyErrors.push(message.text());
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("request", (request) => {
      const url = request.url();
      network.push({ url, body: request.postData() });
      if (url.startsWith(TILE_HOST) || url.includes("cdnjs.cloudflare.com/") || url.includes("/geo.")) mapRequests.push(url);
    });
    await page.route(TILE_HOST + "**", (route) => route.fulfill({ contentType: "image/png", body: EMPTY_TILE }));
    const requests = [];
    page.on("response", (r) => { if (r.url().includes("/hotels/data/")) requests.push(r.url()); });

    h.step("the page loads: a count, the first 30 cards, no data file but the index yet");
    await h.goto("/hotels/");
    await page.waitForSelector(".hx-row");
    const total = await page.evaluate(() => document.getElementById("hxCount").textContent);
    h.expect(/^\d[\d,]* of \d[\d,]+ hotels$/.test(total), `the count line reads "${total}"`);
    h.eq(await page.locator(".hx-row").count(), 30, "30 cards at first, the rest behind Show more");
    h.expect(requests.length === 1 && /index\.[0-9a-f]+\.json/.test(requests[0]), `only the index was fetched (${requests.length} data request)`);
    h.expect((await page.locator("#hxStats").textContent()).includes("countries"), "stats line shows hotels, countries and fits");
    h.expect(await page.evaluate(() => document.documentElement.lang === "en"), "English browser: <html lang=en>");

    h.step("search narrows the list, a second word narrows further");
    const all = Number((await page.locator("#hxCount").textContent()).split(" of ")[1].replace(/\D/g, ""));
    await page.fill("#hxQ", "maldives");
    await page.waitForFunction(() => document.getElementById("hxCount").textContent.split(" of ")[0] !== "" && Number(document.getElementById("hxCount").textContent.split(" of ")[0].replace(/\D/g, "")) < 300);
    const maldives = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(maldives > 20 && maldives < all, `"maldives" finds ${maldives} of ${all}`);
    h.expect((await page.locator(".hx-row .hx-place").first().textContent()).toLowerCase().includes("maldives"), "the first result is in the Maldives");

    h.step("filters: region, status, served dinner, padel; reset brings everything back");
    await page.click("#hxReset");
    await page.waitForFunction((n) => document.getElementById("hxCount").textContent.endsWith(`of ${n.toLocaleString("en-GB")} hotels`) && document.querySelectorAll(".hx-row").length === 30, all);
    await selectChoices(page, "Region", "Alps");
    await page.selectOption("#hxStatus", "f");
    const alpsFit = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(alpsFit > 5 && alpsFit < 200, `Alps + fit = ${alpsFit}`);
    h.expect(await page.evaluate(() => [...document.querySelectorAll(".hx-row .hx-side .gt-tag")].every((t) => t.textContent === "Fit")), "every shown card is marked Fit");
    await page.click('.hx-chip[data-k="p"]');
    const alpsPadel = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(alpsPadel < alpsFit && alpsPadel > 0, `padel narrows it to ${alpsPadel}`);
    h.expect(await page.evaluate(() => [...document.querySelectorAll(".hx-row")].every((r) => r.querySelector(".hx-tags").textContent.includes("Padel"))), "every card shows the Padel tag");
    h.expect(page.url().includes("r=Alps") && page.url().includes("p=1"), "the filters are in the URL (shareable)");
    await page.click("#hxReset");
    await selectChoices(page, "Type", "c");
    const cityCount = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(cityCount > 100 && cityCount < all, `city only = ${cityCount}`);
    await page.click("#hxType");
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.click('.hx-chip[data-k="fb"]');
    const forbes = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(forbes > 50 && forbes < all, `Forbes-rated = ${forbes}`);
    await page.click("#hxReset");
    await selectChoices(page, "Size", "60");
    h.expect(await page.evaluate(() => [...document.querySelectorAll(".hx-row .hx-tags")].every((t) => { const m = /(\d+) rooms/.exec(t.textContent); return m && Number(m[1]) <= 60; })), "size filter: every card has at most 60 rooms");
    await page.click("#hxReset");

    h.step("sort by name starts with the early alphabet; show more appends 30 without closing an open card");
    await page.selectOption("#hxSort", "name");
    const first = (await page.locator(".hx-row .hx-name").first().textContent()).trim();
    h.expect(/^[A-C0-9]/i.test(first), `first by name: ${first}`);
    await page.locator(".hx-head").first().click();
    await page.waitForSelector(".hx-detail:not([hidden]) .hx-blk");
    await page.click("#hxMore");
    h.eq(await page.locator(".hx-row").count(), 60, "Show more adds 30");
    h.eq(await page.locator('.hx-head[aria-expanded="true"]').count(), 1, "the open card stays open");
    await page.selectOption("#hxSort", "match");

    h.step("a card opens: region file loads once, facts, sources with links and the checked date; close hides it");
    const before = requests.length;
    const head = page.locator(".hx-head").first();
    await head.click();
    await page.waitForSelector(".hx-detail:not([hidden]) .hx-blk");
    h.eq(requests.length, before + 1, "one detail file fetched for the first card");
    const detail = await page.locator(".hx-detail:not([hidden])").first().innerText();
    h.expect(/SOURCES\s*·\s*CHECKED 20\d\d-\d\d-\d\d/i.test(detail), "sources heading shows the checked date");
    h.expect(await page.locator(".hx-detail:not([hidden]) .hx-src a").count() >= 1, "source links are present");
    h.expect(await page.evaluate(() => [...document.querySelectorAll(".hx-detail a")].every((a) => /^https?:/.test(a.href) && a.rel.includes("noopener"))), "every outside link is http(s) with rel=noopener");
    h.expect(await page.evaluate(() => document.querySelector(".hx-detail").lang === "en"), "hotel text is marked lang=en");
    await head.click();
    h.expect(await page.evaluate(() => document.querySelector(".hx-detail").hidden), "a second click closes the card");

    h.step("a shared link opens that hotel even when the page filters would hide it");
    await h.goto("/hotels/?r=Asia&s=b#h-quellenhof-luxury-resort-lazise");
    await page.waitForSelector("#h-quellenhof-luxury-resort-lazise .hx-detail:not([hidden]) .hx-blk");
    h.expect((await page.locator("#h-quellenhof-luxury-resort-lazise .hx-name").textContent()).includes("Quellenhof"), "the linked hotel is open");

    h.step("one review excerpt per hotel at most, 15 words at most, with source, date and link");
    const chunks = await page.evaluate(async () => {
      const v = document.querySelector('meta[name="hotels-data"]').content;
      const bytes = await (await fetch(`/hotels/data/index.${v}.json`)).arrayBuffer();
      const index = JSON.parse(new TextDecoder().decode(bytes));
      const files = { index: [bytes.byteLength, index] };
      for (const name of index.chunks) {
        const r = await fetch(`/hotels/data/${name}.${v}.json`);
        const data = await r.arrayBuffer();
        files[name] = [data.byteLength, JSON.parse(new TextDecoder().decode(data))];
      }
      return files;
    });
    const details = Object.entries(chunks).filter(([name]) => name !== "index").flatMap(([, [, data]]) => Object.entries(data));
    const quotes = details.filter(([, d]) => d.q);
    h.expect(quotes.length > 300, `${quotes.length} hotels carry an excerpt`);
    h.expect(quotes.every(([, d]) => d.q[0].split(/\s+/).length <= 15 && d.q[1] && /^[A-Z][a-z]{2} 20\d\d$/.test(d.q[2]) && /^https?:\/\//.test(d.q[3])), "excerpts: <= 15 words, with source, 'Mon YYYY' and an http link");
    h.eq(details.filter(([, d]) => d.q && !Array.isArray(d.q)).length, 0, "an excerpt is a single one");

    h.step("privacy: no private names, relations, stay or trip hints, research words or ownStay in any published file or in the page");
    const hits = [];
    const walk = (node, path, id) => {
      if (typeof node === "string") {
        if (/^https?:\/\//.test(node) || path.endsWith(".src")) return;   // addresses and their host labels (expedia.com.my) are not texts
        const m = FORBIDDEN.exec(node.replace(/https?:\/\/\S+/g, ""));
        if (m) hits.push(`${id} ${path}: "${m[0]}" in ${node.slice(0, 90)}`);
      } else if (Array.isArray(node)) node.forEach((x) => walk(x, path, id));
      else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`, id);
    };
    for (const [name, [, data]] of Object.entries(chunks)) walk(data, name, name);
    h.eq(hits.slice(0, 5), [], `no forbidden word in ${details.length} hotels' data (${hits.length} hits)`);
    const raw = JSON.stringify(chunks);
    h.expect(!/ownStay|Our stay|our stay/.test(raw), "no ownStay / Our stay anywhere in the data");
    await page.waitForTimeout(300);
    const pageText = await page.evaluate(() => document.body.innerText);
    const pageHit = FORBIDDEN.exec(pageText);
    h.expect(!pageHit, `the visible page text has no forbidden word${pageHit ? ` (${pageHit[0]})` : ""}`);

    h.step("Luxembourgish: a Luxembourgish browser gets Luxembourgish labels; the switch flips them");
    await h.goto("/hotels/?lang=lb");
    await page.waitForSelector(".hx-row");
    h.expect((await page.locator("#hxLead").textContent()).startsWith("Hotellen op der ganzer Welt"), "lead text in Luxembourgish");
    h.expect((await page.locator("#hxCount").textContent()).includes(" vun "), "count line in Luxembourgish");
    const lbCountries = await page.locator("#hxCountryChoices label").allTextContents();
    h.expect(lbCountries.some(o => o.startsWith("Belsch")) && !lbCountries.some(o => o.startsWith("Belgium")), "country names in Luxembourgish");
    await selectChoices(page, "Region", "Alps", "Europe");
    h.eq(await page.locator("#hxRegion").innerText(), "2 vun 9 gewielt", "Luxembourgish selection summary");
    await page.click("#hxRegion");
    await page.getByRole("button", { name: "Alles läschen", exact: true }).click();
    h.eq(await page.locator("#hxRegion").innerText(), "All Regiounen", "Luxembourgish clear and unfiltered summary");
    await page.keyboard.press("Escape");
    await page.fill("#hxQ", "Spuenien");
    await page.waitForTimeout(400);
    h.expect((await page.locator(".hx-place").first().textContent()).includes("Spuenien"), "search finds the Luxembourgish country name");
    await page.fill("#hxQ", "");
    await h.goto("/hotels/?lang=en");
    await page.waitForSelector(".hx-row");
    h.expect((await page.locator("#hxLead").textContent()).startsWith("Hotels worldwide"), "and in English");
    h.expect((await page.locator("#hxCountryChoices label").allTextContents()).some(o => o.startsWith("Belgium")), "country names in English");
    const index = chunks.index[1];
    await checkMultipleChoices(h, index.hotels);

    h.step("map opens on demand with real cdnjs assets, clustered pins and stubbed tiles");
    h.eq(mapRequests, [], "no cdnjs, tile or geo request during any list interaction");
    h.expect(await page.locator("#hxViews button").evaluateAll((buttons) => buttons.every((b) => b.offsetHeight >= 44 && b.offsetWidth >= 44)), "view buttons have 44 px touch targets");
    const initialStorage = await storage(page);
    const geoResponse = page.waitForResponse((response) => response.url().endsWith(`/hotels/data/${index.geo}.${index.v}.json`));
    await page.focus("#hxMapView");
    await page.keyboard.press("Enter");
    const geoBytes = await (await geoResponse).body();
    const geo = JSON.parse(geoBytes);
    await page.waitForSelector("#hxMap .leaflet-tile-loaded");
    h.expect(await page.evaluate(() => !!window.L && typeof L.markerClusterGroup === "function"), "Leaflet and markercluster loaded");
    h.expect(mapRequests.some((url) => url.startsWith(TILE_HOST)), "the map requested tiles");
    h.expect(await page.locator("#hxMap .hx-cluster").count() > 0, "visible marker clusters");
    h.expect(await page.evaluate(() => {
      const tags = [...document.querySelectorAll('script[src*="cdnjs."], link[href*="cdnjs."]')];
      return tags.length === 4 && tags.every((t) => t.integrity.startsWith("sha384-") && t.crossOrigin === "anonymous" && t.referrerPolicy === "no-referrer") &&
        getComputedStyle(document.querySelector(".leaflet-tile-pane")).position === "absolute";
    }), "all four assets have SRI and the Leaflet stylesheet is active");
    h.expect(page.url().includes("view=map") && await page.isHidden("#hxList") && await page.isHidden("#hxMore"), "map URL, list and Show more hidden");
    await checkPins(h, index.hotels, geo, "all hotels");

    h.step("geo privacy and uncompressed byte limits");
    const sizes = [...Object.entries(chunks).map(([name, [len]]) => [name, len]), ["geo", geoBytes.length]];
    h.expect(sizes.every(([, len]) => len < MAX_FILE_BYTES), `every data file is under 1.5 MB (largest ${Math.max(...sizes.map(([, l]) => l))} bytes)`);
    h.expect(sizes.every(([name, len]) => len <= (name === "index" ? MAX_INDEX_BYTES : MAX_CHUNK_BYTES)), "index within 2 KB of map release, each region and geo within 310 KB");
    const ids = new Set(index.hotels.map((hotel) => hotel.i));
    h.expect(Object.entries(geo).every(([id, p]) => ids.has(id) && Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
      Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180), "geo contains only hotel ids and coordinate pairs");
    walk(geo, "geo", "geo");
    h.expect(!hits.length && !/ownStay|Our stay|our stay/.test(JSON.stringify(geo)), "geo passes the privacy checks");

    h.step("filter map by region, status and search, then open a pin");
    await selectChoices(page, "Region", "Alps");
    await page.selectOption("#hxStatus", "f");
    await checkPins(h, index.hotels.filter((hotel) => hotel.r === "Alps" && hotel.f), geo, "Alps + fit");
    await page.click("#hxReset");
    await page.fill("#hxQ", "maldives");
    await checkPins(h, index.hotels.filter((hotel) => [hotel.n, hotel.p, hotel.k].some((s) => /maldives/i.test(s))), geo, "Maldives search");
    const hotel = index.hotels.find((hotel) => hotel.n === "Abu Camp");
    await page.fill("#hxQ", hotel.n);
    await checkPins(h, [hotel], geo, "single hotel");
    const beforePin = requests.length;
    await page.locator("#hxMap .hx-pin").click();
    await page.waitForSelector("#hxMapCard .hx-detail:not([hidden]) .hx-blk");
    h.eq(await page.locator("#hxMapCard .hx-name").innerText(), hotel.n, "pin opens the matching hotel card");
    h.eq(requests.slice(beforePin).map((url) => url.split("/").pop()), [`${index.chunks[hotel.x]}.${index.v}.json`], "one region fetched on pin click");
    h.expect(await page.evaluate(() => document.querySelectorAll("[id]").length === new Set([...document.querySelectorAll("[id]")].map((e) => e.id)).size), "no duplicate element ids");
    h.expect(!FORBIDDEN.test(await page.locator("body").innerText()), "map and expanded hotel pass the page privacy check");
    h.eq(await storage(page), initialStorage, "map use leaves localStorage, sessionStorage and cookies unchanged");

    h.step("language switch keeps the map and translates its open card");
    const cdnCount = () => mapRequests.filter((url) => url.includes("cdnjs.cloudflare.com/")).length;
    const beforeLanguage = cdnCount();
    await page.click('#langSw [data-lang="lb"]');
    h.eq(await page.locator("#hxViews button").allTextContents(), ["Lëscht", "Kaart"], "Luxembourgish view switch");
    h.eq(await page.locator("#hxMapCount").innerText(), "1 op der Kaart · 0 ouni Positioun", "Luxembourgish map count");
    h.expect((await page.locator("#hxMapCard .hx-detail").textContent()).includes("Firwat"), "translated open card");
    h.eq(cdnCount(), beforeLanguage, "no Leaflet reload on language switch");
    await page.click("#hxMapCard .hx-close");
    h.eq(await page.locator("#hxMapCard .hx-row").count(), 0, "close removes the map card");
    await page.click("#hxReset");

    h.step("map fits phone and landscape tablet, a shared map URL opens directly");
    for (const [width, height] of [[820, 1180], [390, 844], [1180, 820]]) {
      await page.setViewportSize({ width, height });
      if (width === 390) {
        await h.goto("/hotels/?view=map&lang=lb");
        await page.waitForSelector("#hxMap .leaflet-tile-loaded");
        await page.click("#hxToggle");
      }
      await page.click("#hxCountry");
      h.expect(await page.evaluate(() => {
        const panel = document.querySelector("#hxCountryChoices");
        const { left, right, width } = panel.getBoundingClientRect();
        return width > 0 && left >= 0 && right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
      }), `${width}×${height}: open country panel fits without horizontal scrolling`);
      await page.keyboard.press("Escape");
      await page.locator("#hxMap").scrollIntoViewIfNeeded();
      h.expect(await page.isVisible("#hxMap") && await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth && document.getElementById("hxMap").offsetHeight >= 360), `${width}×${height}: visible map, no overflow`);
      if (process.env.FLOW_SHOTS_DIR) {
        for (const colorScheme of ["light", "dark"]) {
          await page.emulateMedia({ colorScheme });
          await h.pause(300);
          await h.shot(`map-${width}-${colorScheme}`);
        }
      }
    }
    await checkBeach(h, index, geo, network);
    h.eq(consoleErrors, [], "no console errors during list and map interactions");
    await page.route("**/hotels/data/geo.*.json", (route) => route.fulfill({ status: 503 }), { times: 1 });
    await h.goto("/hotels/?view=map&lang=en");
    await page.waitForSelector("#hxMapRetry");
    h.expect((await page.locator("#hxMapStatus").innerText()).includes("could not be loaded"), "a failed geo request offers a retry");
    await page.click("#hxMapRetry");
    await page.waitForSelector("#hxMap .leaflet-tile-loaded");
    h.eq(await page.locator("#hxMapView").getAttribute("aria-pressed"), "true", "shared link selects Map");
    await page.click("#hxListView");
    h.eq(await page.locator("#hxList .hx-row:visible").count(), 30, "back to 30 list cards");
    h.expect(await page.isVisible("#hxMore") && !page.url().includes("view=map"), "Show more restored and map parameter cleared");
    h.expect(!mapRequests.some((url) => /marker-(icon|shadow)/.test(url)), "no default Leaflet marker images");
    h.eq(policyErrors, [], "no SRI or CSP errors");

    await checkTrip(h, index, details, geo, network, hits, walk);
    h.eq(errors, [], "no uncaught page errors");
  },
};

runIfMain(import.meta.url, flow);
