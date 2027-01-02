// Walks through the city, tries the cars, the map and touch: node scripts/stad/walk.cjs [walks | cars | checks | part of a name]
// Needs HOST (a server of this folder), CHROME and NODE_PATH with playwright, as the other tests of Lux Roam.
const { chromium } = require('playwright'),
  path = require('path');
const ONLY = process.argv[2] || '';
// name: { points } straight on, or [from], [to], side of the street (1 right, -1 left, 0 the middle). On the way: every corner, kerb and crossing between the two.
const WALKS = {
  'Hamilius': [[36985, 74780], [36960, 74960], 1],
  'Groussgaass and Knuedler': [[37150, 74850], [37420, 74880], 1],
  'Pont Adolphe': [[36960, 75020], [37090, 75260], 1],
  'Pont Adolphe, left side': [[37090, 75260], [36960, 75020], -1],
  'Rout Bréck': [[37130, 74150], [37620, 74030], 1],
  'Passerelle': [[37540, 75300], [37470, 75560], 1],
  'Gëlle Fra': { points: [[37199, 75078], [37199, 75049], [37189, 75039], [37199, 75030], [37209, 75039], [37203, 75046], [37240, 75050], [37300, 75062]] },
  'Gare': [[37420, 75900], [37620, 76200], 1],
  'Grond': [[37560, 75080], [37760, 75230], 1],
  'Clausen': [[37950, 74620], [38280, 74640], 1],
  'Pafendall': [[37450, 74250], [37640, 73900], 1],
  'Kierchbierg': [[38050, 73960], [38420, 73800], 1],
  'Coque': [[38820, 73640], [39080, 73500], -1],
  'Limpertsbierg': [[36600, 73900], [36850, 73600], 1],
  'Bouneweg': [[37850, 76400], [38100, 76700], -1],
  'Merl': [[35800, 75450], [36050, 75750], 1],
  // From the yard over the bridge to the door of the school, and back.
  ...Object.fromEntries([['main', 35984.25], ['middle', 35939.7], ['west', 35877.3]].map(([name, x]) => [`Mayrisch, ${name} bridge`, { points: [[x + 4, 75972], [x, 75981], [x, 75990], [x, 76001.2], [x - 1.5, 76000.5], [x, 75996], [x, 75981], [x - 5, 75970]] }])),
  'Mayrisch, stair to the street': { points: [[35885, 76037], [35880.5, 76030.6], [35870, 76030.6], [35867.5, 76030.4], [35867.5, 76026], [35900, 76026.5], [35990, 76026], [36004, 76025.3]] },
  'Mayrisch, hall': { points: [[35908, 75975], [35908, 75981], [35908, 75989], [35904, 75988], [35908, 75978]] },
  'Forum, over the square to the glass': { points: [[35992, 75962], [36025, 75970], [36042, 75977.3], [36052, 75970.5], [36066, 75967.3]] },
  'Hollerech': [[36950, 76350], [36700, 76150], 1],
  'Tram platform Hamilius': { stop: 'Hamilius' },
  'Tram platform Gare': { stop: 'Gare Centrale' },
  'Tram platform Rout Bréck': { stop: 'Rout Bréck' },
  'Tunnel Rue du Fort Thüngen': { tube: 'Rue du Fort Thüngen' },
  'Tunnel Schuman': { tube: 'Desserte Schuman' },
  'Bock': [[37600, 74830], [37840, 74700], 0],
};
// Further checks: each one gets the page and answers { ok, text }.
const check = (...pairs) => {
  const wrong = pairs.filter(([ok]) => !ok).map(([, text]) => text);
  return { ok: !wrong.length, text: wrong.join(' | ') };
};
const CHECKS = {
  // The court in front of the school is 3.6 m deep: nobody gets in, from the yard, the ends, a bridge or the arcade.
  async 'Mayrisch, nobody falls into the court'(page) {
    return page.evaluate(async () => {
      const south = Math.PI / 2,
        tries = [];
      for (let x = 35852; x < 36011; x += 5.3) tries.push([x, 75981, south]);
      for (const z of [75988, 75994]) tries.push([35845, z, 0], [36018, z, Math.PI]);
      for (const x of [35877.3, 35939.7, 35984.25]) for (const z of [75987, 75993, 76000]) tries.push([x, z, 0], [x, z, Math.PI]);
      const wrong = [];
      let last = -Infinity;
      for (const [x, z, heading] of tries) {
        if (Math.abs(x - last) > 15) await pilot.settle(x, z, 273.7, heading);
        last = x;
        // Straight at it, then along it to both sides: a gap shows on the way.
        for (const lean of [0, 0.7, -0.7]) {
          stad.put({ x, z, y: 273.7, heading });
          stad.orbit.o.yaw = heading + lean;
          for (let k = 0; k < 110; k++) stad.advance(1 / 30, false, { x: 0, y: 1, run: true });
          await pilot.pause(0);
          const { player } = stad;
          if (!(player.y > 273.2)) wrong.push(`${x.toFixed(1)},${z} ${lean}: fell to ${player.y.toFixed(1)} at ${player.x.toFixed(1)},${player.z.toFixed(1)}`);
        }
      }
      return { ok: !wrong.length, text: `${tries.length * 3} tries ` + wrong.slice(0, 8).join(' | ') };
    });
  },
  async 'start places'(page) {
    const wrong = await page.evaluate(async () => {
      const wrong = [];
      for (const [id, spot] of Object.entries(stad.SPOTS)) {
        await pilot.settle(spot.x, spot.z, spot.y, spot.heading);
        stad.begin(spot);
        const { player, walk, floor, inHouse, vehicles, ai } = stad,
          off = Math.hypot(player.x - spot.x, player.z - spot.z);
        if (off > 1.5) wrong.push(`${id}: ${off.toFixed(1)} m beside`);
        if (walk.blocked(player.x, player.z, player.y) || inHouse(player.x, player.z, player.y + 0.5)) wrong.push(id + ': in a wall');
        if (!(Math.abs(floor.ground(player.x, player.z, player.y + 0.1, player.y - 1).y - player.y) < 0.1)) wrong.push(id + ': no floor');
        const car = vehicles.ownCar,
          d = car ? Math.hypot(car.x - player.x, car.z - player.z) : Infinity;
        if (d > 75) wrong.push(`${id}: own car ${d.toFixed(0)} m away`);
        if (!ai.cars.length) wrong.push(id + ': no traffic');
      }
      return wrong;
    });
    return { ok: !wrong.length, text: wrong.join(' | ') };
  },
  async 'a jump to a place that is not loaded yet'(page) {
    return page.evaluate(async () => {
      const wrong = [];
      for (const [name, x, z] of [['Findel', 43520, 72150], ['Stadion', 35870, 78640], ['Coque', 38990, 73580]]) {
        stad.put({ x, z, heading: 0 });
        const { player, floor, orbit } = stad;
        for (let k = 0; k < 240; k++) {
          stad.advance(1 / 60, false, { x: 0, y: 0, run: false });
          await pilot.pause(8);
        }
        const from = { x: player.x, z: player.z },
          off = Math.abs(floor.ground(player.x, player.z, player.y + 0.2, player.y - 3).y - player.y);
        if (!(off < 0.1)) wrong.push(`${name}: ${off.toFixed(2)} m over the floor`);
        let most = 0;
        for (let turn = 0; turn < 4; turn++) {
          orbit.o.yaw = (turn * Math.PI) / 2;
          for (let k = 0; k < 60; k++) stad.advance(1 / 30, false, { x: 0, y: 1, run: false });
          most = Math.max(most, Math.hypot(player.x - from.x, player.z - from.z));
        }
        if (most < 1.5) wrong.push(name + ': cannot walk');
      }
      return { ok: !wrong.length, text: wrong.join(' | ') };
    });
  },
  async 'the end of the city'(page) {
    return page.evaluate(async () => {
      // Out of the commune along the road to Strassen; 45 m after the border it is over.
      await pilot.settle(33440, 75930, undefined, Math.PI);
      const { player, area } = stad;
      let most = 0;
      for (let k = 0; k < 2400; k++) {
        stad.advance(1 / 30, false, { x: 0, y: 1, run: true });
        const out = area.outside(player.x, player.z);
        stad.orbit.o.yaw = out.d > 0 ? Math.atan2(-out.z, -out.x) : Math.PI;
        most = Math.max(most, out.d);
        if (k % 6 === 0) await pilot.pause(0);
      }
      const text = document.getElementById('tip').textContent;
      return { ok: most > 1 && most < 46 && !document.getElementById('tip').hidden, text: `${most.toFixed(0)} m, "${text}"` };
    });
  },
  async 'the river stops'(page) {
    return page.evaluate(async () => {
      await pilot.settle(37647, 75114, 246, 0);
      const { player, orbit, floor } = stad;
      const wrong = [];
      for (let turn = 0; turn < 8; turn++) {
        orbit.o.yaw = (turn * Math.PI) / 4;
        for (let k = 0; k < 60; k++) {
          stad.advance(1 / 30, false, { x: 0, y: 1, run: true });
          if (floor.ground(player.x, player.z, player.y + 0.1, player.y - 1).kind === 5) wrong.push('in the water');
        }
        await pilot.pause(0);
      }
      return { ok: !wrong.length, text: wrong[0] || '' };
    });
  },
  async 'big map'(page) {
    const go = async () => {
      await page.evaluate(() => stad.action('map'));
      await page.waitForTimeout(300);
      const { width, height } = page.viewportSize();
      await page.mouse.click(width / 2, height / 2);
      await page.waitForTimeout(300);
      const street = await page.evaluate(
        ([w, h]) => {
          const { x, z, s } = stad.atlas.view,
            e = stad.world
              .area(x, z, 200)
              .filter((q) => q.kind < 7 && q.kind > 2 && !q.tube && !q.round && q.len > 12 && q.name)
              .map((q) => ({ name: q.name, u: w / 2 + ((q.a.x + q.b.x) / 2 - x) * s, v: h / 2 + ((q.a.z + q.b.z) / 2 - z) * s }))
              .filter(({ u, v }) => Math.abs(u - w / 2) < w * 0.35 && Math.abs(v - h / 2) < h * 0.25);
          return e[Math.floor(e.length / 2)];
        },
        [width, height],
      );
      await page.mouse.click(street.u, street.v);
      await page.waitForSelector('#atlasCard:not([hidden])', { timeout: 4000 });
      await page.click('#atlasGo');
      await page.waitForTimeout(200);
      return page.evaluate((name) => {
        stad.advance(1 / 60, true, { x: 0, y: 0, run: false, throttle: 0, brake: 0, steer: 0 });
        const { player, world, walk } = stad,
          q = world.near(player.x, player.z, player.y);
        return { open: stad.atlas.isOpen, playing: stad.playing, mode: player.mode, name, road: document.getElementById('road').textContent, off: q.dist - q.e.w, stuck: player.mode === 'foot' && !!walk.blocked(player.x, player.z, player.y) };
      }, street.name);
    };
    await page.evaluate(async () => pilot.settle(36978, 74830));
    const foot = await go();
    await page.evaluate(async () => {
      const { vehicles, player } = stad;
      stad.begin(stad.SPOTS.hamilius);
      await pilot.settle(36978, 74830);
      vehicles.bring();
      const c = vehicles.ownCar;
      stad.put({ x: c.x + Math.sin(c.h) * 1.45, z: c.z - Math.cos(c.h) * 1.45, y: c.y, heading: c.h });
      stad.use();
      for (let k = 0; k < 260 && player.mode !== 'car'; k++) stad.advance(1 / 60, false, { x: 0, y: 0, run: false });
    });
    const car = await go();
    return check([foot.playing && !foot.open && foot.mode === 'foot' && !foot.stuck && foot.off > -3, 'on foot ' + JSON.stringify(foot)], [car.playing && !car.open && car.mode === 'car' && car.off < 0 && car.road === car.name, 'in the car ' + JSON.stringify(car)]);
  },
};
/** The first minute of a new player in real time: start, turn the camera with the mouse to the own car, run there, get in, drive, get out. */
async function keyboard(browser, say) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 740 } }),
    shot = async (name) => process.env.PICTURES && page.screenshot({ path: `${process.env.PICTURES}/first-${name}.jpg`, type: 'jpeg', quality: 85 });
  page.on('pageerror', (e) => say(false, 'page error (keyboard)', e.message));
  await page.goto(process.env.HOST + '/pb/stad.html?test');
  await page.waitForFunction(() => window.stad && !document.getElementById('go').disabled, null, { timeout: 60000 });
  await shot('menu');
  await page.click('#go');
  await page.waitForTimeout(600);
  await shot('start');
  const from = Date.now(),
    off = () =>
      page.evaluate(() => {
        const { player, orbit, vehicles } = stad,
          car = vehicles.ownCar,
          a = Math.atan2(car.z - player.z, car.x - player.x) - orbit.o.yaw;
        return { turn: Math.atan2(Math.sin(a), Math.cos(a)), far: Math.hypot(car.x - player.x, car.z - player.z), button: !document.getElementById('use').hidden && vehicles.near() === 'getIn' };
      });
  let now = await off();
  const start = now.far;
  await page.keyboard.down('KeyW');
  await page.keyboard.down('Shift');
  for (let k = 0; k < 120 && !now.button; k++) {
    // As with the hand: press, pull, let go.
    await page.mouse.move(590, 300);
    await page.mouse.down();
    await page.mouse.move(590 + Math.max(-260, Math.min(260, now.turn / 0.0052)), 300, { steps: 4 });
    await page.mouse.up();
    if (now.far < 7) await page.keyboard.up('Shift');
    await page.waitForTimeout(150);
    if (k === 6) await shot('run');
    now = await off();
  }
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const seconds = (Date.now() - from) / 1000;
  await shot('door');
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(3200);
  const mode = await page.evaluate(() => stad.player.mode);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await shot('drive');
  const speed = await page.evaluate(() => stad.player.speed);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyS');
  for (let k = 0; k < 60 && (await page.evaluate(() => stad.vehicles.state.speed > 0.6)); k++) await page.waitForTimeout(100);
  await page.keyboard.up('KeyS');
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(3500);
  await shot('out');
  const r = check([mode === 'car', 'not in the car'], [speed > 4, 'does not drive'], [await page.evaluate(() => stad.player.mode === 'foot'), 'not out again'], [seconds < 30, 'too long to the car']);
  say(r.ok, 'keyboard and mouse', `${start.toFixed(0)} m to the car in ${seconds.toFixed(0)} s ${r.text}`);
  await page.close();
}
/** Two thumbs on a tablet: walk, look, run, get in. Real touch events. */
async function touch(browser, say) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true }),
    page = await context.newPage(),
    hand = await context.newCDPSession(page),
    send = (type, ...points) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) }),
    state = () => page.evaluate(() => ({ x: stad.player.x, z: stad.player.z, speed: stad.player.speed, yaw: stad.orbit.o.yaw, mode: stad.player.mode, scroll: scrollX + scrollY + document.documentElement.scrollTop }));
  page.on('pageerror', (e) => say(false, 'page error (touch)', e.message));
  await page.goto(process.env.HOST + '/pb/stad.html?test');
  await page.waitForFunction(() => window.stad && !document.getElementById('go').disabled, null, { timeout: 60000 });
  await page.tap('#go');
  await page.waitForTimeout(2500);
  const a = await state();
  await send('touchStart', [1, 170, 650]);
  await send('touchMove', [1, 170, 612]);
  await page.waitForTimeout(900);
  const b = await state();
  await send('touchStart', [1, 170, 612], [2, 760, 380]);
  for (let k = 1; k <= 8; k++) await send('touchMove', [1, 170, 612], [2, 760 + k * 14, 380]);
  const c = await state();
  await send('touchMove', [1, 170, 560], [2, 872, 380]);
  const run = await page.locator('.runButton').boundingBox();
  await send('touchStart', [1, 170, 560], [3, run.x + run.width / 2, run.y + run.height / 2]);
  await send('touchMove', [1, 170, 561]);
  await page.waitForTimeout(900);
  const d = await state();
  await send('touchEnd');
  await page.waitForTimeout(900);
  const e = await state();
  await page.evaluate(() => {
    const q = stad.vehicles.ownCar;
    stad.put({ x: q.x + Math.sin(q.h) * 1.45, z: q.z - Math.cos(q.h) * 1.45, y: q.y, heading: q.h });
  });
  await page.waitForTimeout(400);
  await page.tap('#use');
  await page.waitForTimeout(3200);
  const f = await state(),
    pads = await page.evaluate(() => ({ pad: !!document.querySelector('#touchControls .pad')?.offsetParent, stick: document.getElementById('walkControls').hidden }));
  const r = check([Math.hypot(b.x - a.x, b.z - a.z) > 0.5, 'the stick does not walk'], [Math.abs(c.yaw - b.yaw) > 0.3, 'the swipe does not look'], [d.speed > 2.5, 'does not run'], [e.speed < 0.2, 'does not stop'], [f.mode === 'car', 'the button does not get in'], [pads.pad && pads.stick, 'the pedals do not come'], [!f.scroll, 'the page scrolls']);
  say(r.ok, 'touch', r.text);
  await context.close();
}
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
    await page.addScriptTag({ path: path.join(__dirname, 'cars.js') });
    const wanted = (name, group) => [name, group].some((text) => text.toLowerCase().includes(ONLY.toLowerCase()));
    for (const [name, walk] of Object.entries(WALKS)) {
      if (!wanted(name, 'walks')) continue;
      const r = await page.evaluate(
        async (walk) => {
          const way = pilot.way(walk);
          if (way.length < 2) return { ok: false, faults: ['no way'] };
          const [a, b] = way;
          await pilot.settle(a.x, a.z, a.y, Math.atan2(b.z - a.z, b.x - a.x));
          return pilot.follow(way.slice(1));
        },
        walk,
      );
      say(r.ok, name, `${r.metres} m ${r.faults.join(' | ')}`);
    }
    for (const name of await page.evaluate(() => Object.keys(carTests))) {
      if (!wanted(name, 'cars')) continue;
      const r = await page.evaluate((name) => carTests[name](), name);
      say(r.ok, name, r.text);
    }
    for (const [name, run] of Object.entries(CHECKS)) {
      if (!wanted(name, 'checks')) continue;
      const r = await run(page);
      say(r.ok, name, r.text);
    }
    await page.close();
    if (wanted('keyboard and mouse', 'checks')) await keyboard(browser, say);
    if (wanted('touch', 'checks')) await touch(browser, say);
  } finally {
    await browser.close();
  }
  console.log(bad ? bad + ' BAD' : 'all good');
  process.exit(bad ? 1 : 0);
})();
