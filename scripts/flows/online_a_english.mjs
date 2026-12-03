/* Flow — English for the board/dice online games (connect4, checkers, dots, battleship, dice-duel, tictactoe), solo pages (?ai=1):
 * ?lang=en shows English and no Luxembourgish word, a live switch (SiteLang.set) repaints, ?lang=lb is unchanged. */
import { runIfMain } from "./lib.mjs";

const LB_WORDS = /\b(Du bass|drun|Géigner|Computer denkt|Dammspill|Véier|Kniffel|Wërfelen|Wierfel|Mëschen|Läschen|Prett|Nei Partie|Nach eng|Flott|Schëff|Treffer|Dernieft|Rei|Kolonn|Këschten|Punkten|Einfach|Schwéier|Mëttel|Dräi)\b/;
const GAMES = [
  { id: "connect4", ready: "#board .cell", en: /Your turn/, lb: /Du bass drun/ },
  { id: "checkers", ready: "#board .sq", en: /Your turn/, lb: /Du bass drun/ },
  { id: "dots", ready: "#board .edge", en: /Close a box/, lb: /Maach eng Këscht/ },
  { id: "battleship", ready: "#ready", en: /Place your ships/, lb: /Setz deng Schëffer/ },
  { id: "dice-duel", ready: "#roll", en: /Your turn/, lb: /Du bass drun/ },
  { id: "tictactoe", ready: "#board .cell", en: /Your turn/, lb: /Du bass drun/ },
];
const body = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

export const flow = {
  name: "online-a-english",
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const g of GAMES) {
      const url = `${h.origin}/${g.id}.html?ai=1`;
      h.step(`${g.id}: English with ?lang=en`);
      await page.goto(url + "&lang=en", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(g.ready, { timeout: 20000 });
      await page.waitForTimeout(500);
      let t = await body(page);
      h.expect(g.en.test(t), `${g.id}: English text shown (${t.slice(0, 120)})`);
      h.expect(!LB_WORDS.test(t), `${g.id}: no Luxembourgish word left (${(t.match(LB_WORDS) || [""])[0]})`);
      if (g.id === "battleship") h.expect((await page.$$("#own .cell")).length === 64, "battleship: 64 grid cells drawn");
      if (/connect4|checkers|dots|battleship/.test(g.id)) await page.screenshot({ path: `/Users/Ian/work/english-shots/online-a-${g.id}.png` });

      h.step(`${g.id}: live switch to Luxembourgish and back`);
      await page.evaluate(() => SiteLang.set("lb", { remember: false }));
      await page.waitForTimeout(400);
      t = await body(page);
      h.expect(g.lb.test(t), `${g.id}: Luxembourgish after the switch`);
      await page.evaluate(() => SiteLang.set("en", { remember: false }));
      await page.waitForTimeout(400);
      t = await body(page);
      h.expect(g.en.test(t), `${g.id}: English again`);

      h.step(`${g.id}: ?lang=lb unchanged`);
      await page.goto(url + "&lang=lb", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(g.ready, { timeout: 20000 });
      await page.waitForTimeout(300);
      t = await body(page);
      h.expect(g.lb.test(t), `${g.id}: ?lang=lb is Luxembourgish`);
    }
    h.expect(errors.length === 0, "no page errors: " + errors.join(" | "));
  },
};

runIfMain(import.meta.url, flow);
