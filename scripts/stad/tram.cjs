// Ride the tram, then drive it, as a player does it: with keys, and on glass. HOST, CHROME and NODE_PATH as the other tests.
// node scripts/stad/tram.cjs [ride|drive|touch]
const { chromium } = require('playwright');
const only = process.argv[2],
  STOPS = Number(process.env.STOPS) || 3; // on the lever, from Hamilius towards the stadium
let bad = 0;
const check = (ok, what) => {
  console.log(ok ? 'ok  ' : 'BAD ', what);
  if (!ok) bad++;
};
async function open(browser, touch) {
  const context = await browser.newContext(touch ? { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true } : { viewport: { width: 1180, height: 740 } }),
    page = await context.newPage();
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto(process.env.HOST + '/pb/stad.html?test');
  await page.waitForFunction(() => window.stad && !document.getElementById('go').disabled, null, { timeout: 90000 });
  await page.evaluate(() => {
    const S = stad;
    S.setManual(true);
    window.run = async (seconds, until, hand = null) => {
      for (let n = 0; n < seconds * 30; n++) {
        S.advance(1 / 30, n % 15 === 0, hand);
        if (until?.()) return n / 30;
        if (n % 10 === 0) await new Promise((done) => setTimeout(done));
      }
      return -1;
    };
    // On the platform of a stop: track, number of the stop, metres along the tram.
    window.onPlatform = async (track, i, back = 0) => {
      const { network } = S.land.transport,
        p = network.tracks[track].at(network.stops[track][i].s - back, {});
      const place = { x: p.x - p.dz * 2.3, z: p.z + p.dx * 2.3, heading: Math.atan2(p.dz, p.dx) };
      if (S.playing) S.put(place);
      else S.begin(place);
      await run(1.5);
    };
    window.text = () => document.getElementById('tip').textContent;
    window.button = () => (document.getElementById('use').hidden ? '' : document.getElementById('useText').textContent);
  });
  return page;
}
const stopOf = (page, name) => page.evaluate((n) => stad.land.transport.network.stops[0].findIndex((s) => s.name.startsWith(n)), name);

async function ride(browser) {
  const page = await open(browser, false),
    i = await stopOf(page, 'Hamilius');
  await page.evaluate((n) => onPlatform(0, n), i);
  const waited = await page.evaluate(() => run(120, () => button() !== '' && stad.ride.near() === 'getInTram'));
  check(waited >= 0, `a tram comes to whoever waits: ${waited.toFixed(0)} s, "${await page.evaluate(() => text())}"`);
  const aboard = await page.evaluate(async () => {
    stad.use();
    await run(1.2);
    return { mode: stad.player.mode, seat: stad.ride.near() };
  });
  check(aboard.mode === 'tram', 'inside: ' + JSON.stringify(aboard));
  const trip = await page.evaluate(async () => {
    const P = stad.player,
      from = [P.x, P.z],
      tram = stad.ride.tram,
      stop = tram.stop;
    await run(40, () => stad.ride.near() === 'sitDown' && tram.v > 3);
    stad.use();
    await run(1);
    const sat = stad.ride.near();
    const time = await run(200, () => tram.stop > stop && tram.mode === 'dwell' && tram.doors > 0.9);
    const offer = stad.ride.near();
    stad.use();
    await run(1.5);
    const q = stad.floor.ground(P.x, P.z, P.y + 0.6, P.y - 2);
    return { sat, time, offer, way: Math.hypot(P.x - from[0], P.z - from[1]), mode: P.mode, high: P.y - q.y, rail: stad.land.transport.sim.collide(P.x, P.z, 0.2) };
  });
  check(trip.sat === 'standUp', 'sits down');
  check(trip.time > 0 && trip.offer === 'getOffTram' && trip.way > 150, `to the next stop: ${trip.way.toFixed(0)} m in ${trip.time.toFixed(0)} s`);
  check(trip.mode === 'foot' && Math.abs(trip.high) < 0.1 && !trip.rail, 'stands on the platform ' + JSON.stringify(trip));
  await page.context().close();
}

async function drive(browser) {
  const page = await open(browser, false),
    i = await stopOf(page, 'Hamilius');
  await page.evaluate((n) => onPlatform(0, n, -21), i);
  const waited = await page.evaluate(() => run(120, () => stad.ride.near() === 'driveTram'));
  check(waited >= 0, `the front door offers the lever after ${waited.toFixed(0)} s`);
  await page.evaluate(() => stad.use());
  await page.waitForFunction(() => stad.player.mode === 'tramcab', null, { timeout: 30000 });
  check(true, 'in the cab');
  // Whoever does what the tip says gets to the next stop.
  const shift = await page.evaluate(async (wanted) => {
    const { ride } = stad,
      key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })),
      tap = (code) => (key('keydown', code), key('keyup', code)),
      said = new Set();
    const waits = [];
    let waited = 0;
    let stops = 0,
      fast = 0,
      last = '';
    for (let n = 0; n < 30 * 140 * wanted && stops < wanted; n++) {
      stad.advance(1 / 30, n % 30 === 0);
      if (n % 20 === 0) await new Promise((done) => setTimeout(done));
      const s = ride.cab.state,
        advice = ride.cab.advice();
      if (advice) said.add(advice);
      // Somebody in the way for long, and where.
      if (advice === 'ringBell') waited++;
      else waited = 0;
      if (waited === 30 * 20) waits.push([ride.info().next, Math.round(stad.player.x), Math.round(stad.player.z)].join(' '));
      fast = Math.max(fast, s.v * 3.6 - s.limitKmh);
      if (n % 5) continue;
      if (advice === 'shutDoors' && last !== advice) tap('KeyD');
      if (advice === 'openDoors' && s.v === 0) tap('KeyD');
      stops = ride.cab.summary.perfectStops + ride.cab.summary.okStops + ride.cab.summary.fairStops - 1; // the first is where the shift began
      last = advice;
      const go = s.distanceToHeading,
        red = s.signalAspect === 'red' ? Math.sqrt(1.2 * Math.max(0, s.nextSignalDistance - 6)) : 99,
        next = s.nextLimit ? Math.sqrt((s.nextLimit.kmh / 3.6) ** 2 + 1.2 * Math.max(0, s.nextLimit.distance - 8)) : 99,
        want = Math.min(red, next, s.limitKmh / 3.6 - 0.5, Math.sqrt(1.2 * Math.max(0, go - 0.5))),
        lever = advice === 'openDoors' ? 0 : go < 1 && !s.readyToDepart && s.doorPhase === 'closed' ? -3 : s.doorPhase !== 'closed' || !s.readyToDepart && advice === 'openDoors' ? 0 : s.v < want - 0.5 ? 4 : s.v > want + 0.15 ? Math.max(-6, -Math.ceil((s.v - want) * 4)) : 0;
      if (s.lever < lever) tap('KeyW');
      else if (s.lever > lever) tap('KeyS');
    }
    const marks = ride.cab.summary;
    await run(3);
    return { stops, waits, fast, said: [...said], perfect: marks.perfectStops, missed: marks.missedStops, at: ride.info(), calls: stad.renderer.info.render.calls, triangles: stad.renderer.info.render.triangles };
  }, STOPS);
  check(shift.stops === STOPS && !shift.missed, STOPS + ' stops: ' + JSON.stringify(shift));
  const out = await page.evaluate(async () => {
    const tram = stad.ride.tram,
      key = (type) => dispatchEvent(new KeyboardEvent(type, { code: 'KeyS', bubbles: true }));
    for (let n = 0; n < 12; n++) (key('keydown'), key('keyup'));
    await run(20, () => tram.v < 0.05);
    stad.use();
    await run(2);
    const s = tram.s;
    await run(40);
    return { mode: stad.player.mode, gone: tram.s - s, driven: tram.driven };
  });
  check(out.mode === 'foot' && !out.driven && out.gone > 20, 'gets out, the tram goes on by itself ' + JSON.stringify(out));
  await page.context().close();
}

async function touch(browser) {
  const page = await open(browser, true),
    i = await stopOf(page, 'Hamilius');
  await page.evaluate(async (n) => {
    await onPlatform(0, n, -21);
    await run(120, () => stad.ride.near() === 'driveTram');
    dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    stad.use();
  }, i);
  await page.waitForFunction(() => stad.player.mode === 'tramcab', null, { timeout: 30000 });
  const r = await page.evaluate(async () => {
    await run(1.5);
    const ui = document.getElementById('cabControls'),
      boxes = [...document.querySelectorAll('#cabControls button, #cabControls output, #use, #tools button, #map, #tip, #nav, #speed')].filter((b) => b.offsetParent !== null || getComputedStyle(b).position === 'fixed').filter((b) => !b.hidden && b.getBoundingClientRect().width).map((b) => [b.id || b.dataset.do || b.tagName, b.getBoundingClientRect()]);
    const over = [];
    boxes.forEach(([a, p], n) => boxes.slice(n + 1).forEach(([b, q]) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom && over.push(a + '/' + b)));
    const at = (name) => {
      const b = ui.querySelector(`[data-do=${name}]`).getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    return { shown: !ui.hidden, over, upAt: at('up'), downAt: at('down') };
  });
  // A real finger.
  const cdp = await page.context().newCDPSession(page),
    finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }),
    lever = (seconds) => page.evaluate(async (t) => (await run(t), Number(document.querySelector('#cabControls output').textContent)), seconds);
  await finger('touchStart', [r.upAt]);
  r.up = await lever(0.8);
  await finger('touchEnd', []);
  await lever(0.1);
  await finger('touchStart', [r.downAt]);
  await lever(0.07);
  await finger('touchEnd', []);
  r.down = await lever(0.1);
  check(r.shown && !r.over.length, 'buttons on the glass, none over another ' + JSON.stringify(r));
  check(r.up >= 3 && r.down === r.up - 1, 'the lever goes up while a finger holds it, and one notch back');
  await page.screenshot({ path: (process.env.SHOT || require('node:os').tmpdir()) + '/stad-cab.jpg', type: 'jpeg', quality: 85 });
  await page.context().close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    for (const [name, test] of Object.entries({ ride, drive, touch })) if (!only || only === name) await test(browser);
  } finally {
    await browser.close();
  }
  console.log(bad ? bad + ' bad' : 'all good');
  process.exit(bad ? 1 : 0);
})();
