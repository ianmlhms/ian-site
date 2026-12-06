/* Flow — Hotel Atlas (/hotels/): the list loads from the small index file, search / region / status / chips / sort filter it,
 * "show more" appends, a card opens and lazy-loads its region file (sources, checked date, one short excerpt), a shared link
 * (#h-<id>) opens that hotel, English and Luxembourgish both work, every data file stays small, and the PRIVACY assertion:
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

export const flow = {
  name: "hotels",
  locale: "en-US",
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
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
    await page.selectOption("#hxRegion", "Alps");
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
    await page.selectOption("#hxType", "c");
    const cityCount = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(cityCount > 100 && cityCount < all, `city only = ${cityCount}`);
    await page.selectOption("#hxType", "");
    await page.click('.hx-chip[data-k="fb"]');
    const forbes = Number((await page.locator("#hxCount").textContent()).split(" of ")[0].replace(/\D/g, ""));
    h.expect(forbes > 50 && forbes < all, `Forbes-rated = ${forbes}`);
    await page.click("#hxReset");
    await page.selectOption("#hxSize", "60");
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
      const index = await (await fetch(`/hotels/data/index.${v}.json`)).json();
      const files = { index: [JSON.stringify(index).length, index] };
      for (const name of index.chunks) {
        const r = await fetch(`/hotels/data/${name}.${v}.json`);
        const text = await r.text();
        files[name] = [text.length, JSON.parse(text)];
      }
      return files;
    });
    const sizes = Object.entries(chunks).map(([name, [len]]) => [name, len]);
    h.expect(sizes.every(([, len]) => len < MAX_FILE_BYTES), `every data file is under 1.5 MB (largest ${Math.max(...sizes.map(([, l]) => l))} bytes)`);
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
    const lbCountries = await page.locator("#hxCountry option").allTextContents();
    h.expect(lbCountries.some(o => o.startsWith("Belsch")) && !lbCountries.some(o => o.startsWith("Belgium")), "country names in Luxembourgish");
    await page.fill("#hxQ", "Spuenien");
    await page.waitForTimeout(400);
    h.expect((await page.locator(".hx-place").first().textContent()).includes("Spuenien"), "search finds the Luxembourgish country name");
    await page.fill("#hxQ", "");
    await h.goto("/hotels/?lang=en");
    await page.waitForSelector(".hx-row");
    h.expect((await page.locator("#hxLead").textContent()).startsWith("Hotels worldwide"), "and in English");
    h.expect((await page.locator("#hxCountry option").allTextContents()).some(o => o.startsWith("Belgium")), "country names in English");

    h.eq(errors, [], "no uncaught page errors");
  },
};

runIfMain(import.meta.url, flow);
