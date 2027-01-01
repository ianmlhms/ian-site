// Walks through the city and tries the cars: node scripts/stad/walk.cjs [part of a name]
// Needs HOST (a server of this folder), CHROME and NODE_PATH with playwright, as the other tests of Lux Roam.
const { chromium } = require('playwright'),
  path = require('path');
const ONLY = process.argv[2] || '';
// name: [from], [to], side of the street (1 right, -1 left, 0 the middle). On the way: every corner, kerb and crossing between the two.
const WALKS = {
  'Hamilius': [[36985, 74780], [36960, 74960], 1],
  'Groussgaass and Knuedler': [[37150, 74850], [37420, 74880], 1],
  'Pont Adolphe': [[36960, 75020], [37090, 75260], 1],
  'Pont Adolphe, left side': [[37090, 75260], [36960, 75020], -1],
  'Rout Bréck': [[37130, 74150], [37620, 74030], 1],
  'Passerelle': [[37540, 75300], [37470, 75560], 1],
  'Gëlle Fra': [[37130, 75080], [37330, 75060], 1],
  'Gare': [[37420, 75900], [37620, 76200], 1],
  'Grond': [[37560, 75080], [37760, 75230], 1],
  'Clausen': [[37950, 74620], [38280, 74640], 1],
  'Pafendall': [[37450, 74250], [37640, 73900], 1],
  'Kierchbierg': [[38050, 73960], [38420, 73800], 1],
  'Coque': [[38820, 73640], [39080, 73500], -1],
  'Limpertsbierg': [[36600, 73900], [36850, 73600], 1],
  'Bouneweg': [[37850, 76400], [38100, 76700], -1],
  'Merl': [[35800, 75450], [36050, 75750], 1],
  'Hollerech': [[36950, 76350], [36700, 76150], 1],
  'Bock': [[37600, 74830], [37840, 74700], 0],
};
const SPOTS = ['hamilius', 'gare', 'kirchberg', 'gellefra', 'grund'];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu'] });
  let bad = 0;
  const say = (ok, name, text = '') => {
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'BAD ', name, text);
  };
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    page.on('pageerror', (e) => say(false, 'page error', e.message));
    await page.goto(process.env.HOST + '/pb/stad.html?test');
    await page.waitForFunction(() => window.stad && !document.getElementById('go').disabled, null, { timeout: 60000 });
    await page.addScriptTag({ path: path.join(__dirname, 'pilot.js') });
    for (const [name, [from, to, side]] of Object.entries(WALKS)) {
      if (!name.toLowerCase().includes(ONLY.toLowerCase())) continue;
      const r = await page.evaluate(
        async ([from, to, side]) => {
          const way = pilot.street(from, to, side);
          if (way.length < 2) return { ok: false, faults: ['no way'] };
          const [a, b] = way;
          await pilot.settle(a.x, a.z, a.y, Math.atan2(b.z - a.z, b.x - a.x));
          return pilot.follow(way.slice(1));
        },
        [from, to, side],
      );
      say(r.ok, name, `${r.metres} m ${r.faults.join(' | ')}`);
    }
  } finally {
    await browser.close();
  }
  console.log(bad ? bad + ' BAD' : 'all good');
  process.exit(bad ? 1 : 0);
})();
