/* Flow: English in the small arcade games (P-SMALL-A/B/C, P-IDLE, Mordsfall). Each game page is opened standalone with
 * ?lang=en: the visible text (innerText, titles, aria-labels, placeholders) must hold no Luxembourgish word, and ?lang=lb
 * must still show the Luxembourgish page. Games that need a click to show more text get a short script. */
import { runIfMain } from "./lib.mjs";

/* words that exist in Luxembourgish and not in English, plus the accented letters Luxembourgish uses */
const LB_WORDS = /\b(Dag|Deeg|Zäit|Mënz\w*|Ufänken|Spill\w*|Punkten|Rekord|fäerdeg|Gedrénks|Paus|Zou|Buttek|Zil|Kichen|Wierder|vun|fir|net|dës|dat|och|Kéier|ëm|mat|kënnt|wëll|Zréck|Weider|eng|ee|Kaart|Niveau|Verluer|Gewonnen|Géint|Zu zweet|Moien|Dir|Dëst|nei|nach|Strooss|Brems|Auer|Ofhuelen|Liwwer\w*|Sprooch|Wëllkomm|Hëllef|Nächst\w*|Lëtzebuerg|Ouni|Méi|Wann|dëse|däi|deng|ass|sinn|huet|hunn|musst)\b/;
const LB_LETTERS = /[ëäöüéèàâêôç]/i;
const ALLOWED = /(Parc de la Pétrusse|Look: Auto \(tippen fir ze wiesselen\)|Mordsfall|Luxembourg|Café|café|Müller|Mëllerdall|Schueberfouer|Ski Alpen|Kirchberg|Hoffmann|Bellevue|Surf Spot|Gare Centrale|Bäckerei|Boulangerie|Crèche|Lycée|Banque|Supermarché|Conservatoire|Musée)/g;

export async function visibleText(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = (root) => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        const el = n.parentElement;
        if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const t = n.textContent.replace(/\s+/g, " ").trim();
        if (t) out.push(t);
      }
    };
    walk(document.body);
    document.querySelectorAll("[aria-label],[title],[placeholder]").forEach((el) => {
      for (const a of ["aria-label", "title", "placeholder"]) if (el.getAttribute(a)) out.push(el.getAttribute(a));
    });
    out.push(document.title);
    return [...new Set(out)];
  });
}

export function lbLeftovers(lines) {
  return lines.filter((line) => { const t = line.replace(ALLOWED, ""); return LB_WORDS.test(t) || LB_LETTERS.test(t); });
}

/* words a Luxembourgish page must not show (games that are translated in full: `full: true`) */
const EN_WORDS = /\b(Play|Paused|Resume|Score|Best|Lives|Wave|Lines|Next|Undo|Game over|again|the|your|you|Tap|Swipe|Moves|Pairs|Height|Continue)\b/;

const GAMES = [
  { name: "geometrydash", url: "/geometrydash.html", lb: "Trainingsmodus", en: "Practice mode", full: true },
  { name: "color-clash", url: "/pb/color-clash.html", lb: "Spillen", en: "Play", full: true },
  { name: "crossy-road", url: "/pb/crossy-road.html", lb: "Endlos spillen", en: "Play endless", full: true },
  { name: "doodle-jump", url: "/pb/doodle-jump.html", lb: "Spillen", en: "Play", full: true },
  { name: "whack-a-mole", url: "/pb/whack-a-mole.html", lb: "Spillen", en: "Play", full: true },
  { name: "run-3", url: "/pb/run-3.html", lb: "Spillen", en: "Play", full: true },
  { name: "gravity-ball", url: "/pb/gravity-ball.html", lb: "Spillen", en: "Play", full: true },
  { name: "maze", url: "/pb/maze.html", lb: "Spillen", en: "Play", full: true },
  { name: "dino", url: "/pb/dino.html", lb: "Kakteeën", en: "Jump over the cacti", full: true },
  { name: "fruit-slash", url: "/pb/fruit-slash.html", lb: "Spillen", en: "Play", full: true },
  { name: "tower-stack", url: "/pb/tower-stack.html", lb: "Tuerm stapelen", en: "Tower Stacking", full: true },
  { name: "tictactoe", url: "/pb/tictactoe.html", lb: "Du bass drun", en: "Your turn", full: true },
  { name: "pixel-painter", url: "/pb/pixel-painter.html", lb: "Pinsel", en: "Brush size", full: true },
  { name: "breakout", url: "/pb/breakout.html", lb: "Spillen", en: "Play", full: true },
  { name: "flappy", url: "/pb/flappy.html", lb: "Spillen", en: "Play", full: true },
  { name: "bubble-shooter", url: "/pb/bubble-shooter.html", lb: "Spillen", en: "Play", full: true },
  { name: "memory", url: "/pb/memory.html", lb: "Spillen", en: "Play", full: true },
  { name: "snake", url: "/pb/snake.html", lb: "Spillen", en: "Play", full: true },
  { name: "pacman", url: "/pb/pacman.html", lb: "Spillen", en: "Play", full: true },
  { name: "minesweeper", url: "/pb/minesweeper.html", lb: "Gruewen", en: "Dig", full: true },
  { name: "solitaire", url: "/pb/solitaire.html", lb: "Neit", en: "New", full: true },
  { name: "tetris", url: "/pb/tetris.html", lb: "Spillen", en: "Play", full: true },
  { name: "space-invaders", url: "/pb/space-invaders.html", lb: "Spillen", en: "Play", full: true },
  { name: "asteroids", url: "/pb/asteroids.html", lb: "Spillen", en: "Play", full: true },
  { name: "2048", url: "/pb/2048.html", lb: "Spillen", en: "Play", full: true },
  { name: "burger", url: "/pb/burger.html", lb: "ufänken", en: "Start day", steps: [["#shopButton"]] },
  { name: "paket-express", url: "/pb/paket-express.html", lb: "Fräi fueren", en: "Free drive", wait: 5000 },
  { name: "typing", url: "/pb/typing.html", lb: "Tipp-Test", en: "Typing Speed", full: true,
    after: async (page, h) => { await page.click("#playBtn"); await page.waitForTimeout(300); return visibleText(page); },
    sentence: true },
  { name: "reaction", url: "/pb/reaction.html", lb: "Reaktiounszäit", en: "Reaction Time", full: true },
  { name: "word-scramble", url: "/pb/word-scramble.html", lb: "Wierder sortéieren", en: "Word Unscramble", full: true, sentence: true,
    after: async (page) => { await page.click("#playBtn"); await page.waitForTimeout(300); return visibleText(page); } },
  { name: "chill-drive", url: "/pb/chill-drive.html", lb: "Zen, ouni Verkéier", en: "Zen, no traffic", wait: 3000 },
  { name: "drive-mad", url: "/pb/drive-mad.html", lb: "STUNT-FOERER", en: "STUNT DRIVER", wait: 3000, full: true },
  { name: "towerdefense", url: "/pb/towerdefense.html", lb: "Schluechtfelder", en: "Battlefields", wait: 2500, full: true },
  { name: "cookie-clicker", url: "/pb/cookie-clicker.html", lb: "Kichelcher", en: "cookies", wait: 2000, full: true },
  { name: "idle-empire", url: "/pb/idle-empire.html", lb: "Limonadsstand", en: "Lemonade Stand", wait: 2000, full: true },
  { name: "bus-tycoon", url: "/pb/bus-tycoon.html", lb: "Engem Bus wénken", en: "Wave a bus", wait: 2000, full: true },
  { name: "mordsfall", url: "/mordsfall.html", lb: "Wien wor et?", en: "Who did it?", wait: 2500,
    after: async (page, h) => { await page.evaluate(() => window.__mordsfall.openCase("ve1")); await page.waitForTimeout(600); const t = await visibleText(page); await page.screenshot({ path: `${process.env.SMALL_SHOTS || "/tmp"}/small-mordsfall-case.png` }); return t; },
    extra: async (page, h) => {
      const buttons = await page.$$eval("#mfLangs button", (b) => b.map((x) => x.dataset.lang));
      h.eq(buttons, ["lb", "en"], "mordsfall: language buttons are lb and en only");
    } },
  { name: "advent", url: "/advent.html", lb: "Adventskalenner", en: "Advent Calendar", wait: 2500 },
];

export const flow = {
  name: "small-english", locale: "en-US", touch: false,
  async run(h) {
    const { page } = h;
    const problems = [];
    page.on("pageerror", (e) => problems.push(e.message));
    const only = (process.env.SMALL_ONLY || "").split(",").filter(Boolean);
    for (const game of GAMES.filter((g) => !only.length || only.includes(g.name))) {
      h.step(`${game.name}: English`);
      await h.goto(`${game.url}?lang=en`);
      await page.waitForTimeout(game.wait || 1500);
      if (game.before) await game.before(page, h);
      let lines = await visibleText(page);
      h.expect(lines.some((l) => l.includes(game.en)), `${game.name}: shows "${game.en}"`);
      for (const [sel] of game.steps || []) {
        const el = await page.$(sel);
        if (el) { await el.click({ force: true }).catch(() => {}); await page.waitForTimeout(400); lines = lines.concat(await visibleText(page)); }
      }
      if (game.after) lines = lines.concat(await game.after(page, h));
      if (game.extra) await game.extra(page, h);
      const left = lbLeftovers(lines);
      h.expect(left.length === 0, `${game.name}: no Luxembourgish left (${left.slice(0, 8).join(" | ")})`);
      if (process.env.SMALL_SHOTS) await page.screenshot({ path: `${process.env.SMALL_SHOTS}/small-${game.name}.png` });
      h.step(`${game.name}: Luxembourgish unchanged`);
      await h.goto(`${game.url}?lang=lb`);
      await page.waitForTimeout(game.wait || 1500);
      if (game.before) await game.before(page, h);
      const lb = await visibleText(page);
      h.expect(lb.some((l) => l.includes(game.lb)), `${game.name}: lb shows "${game.lb}"`);
      if (game.full) {
        const english = lb.filter((l) => EN_WORDS.test(l));
        h.expect(english.length === 0, `${game.name}: no English left in lb (${english.slice(0, 8).join(" | ")})`);
      }
    }
    h.expect(problems.length === 0, `no page errors (${problems.slice(0, 3).join(" | ")})`);
  },
};

runIfMain(import.meta.url, flow);
