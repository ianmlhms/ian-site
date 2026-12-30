// The choice of season, time and weather, and the snow: what is stored, that switching costs no
// memory and that the tyre tracks keep a fixed size.  HOST, CHROME as in the other tests.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const URL = (process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    const p = await b.newPage({ viewport: { width: 900, height: 600 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const open = async (query = '') => {
      await p.goto(URL + '?test' + query);
      await p.waitForFunction(() => window.roam && !document.getElementById('go').disabled);
      await p.evaluate(() => roam.setManual(true));
    };
    const pick = async (what, id) => {
      await p.selectOption('#' + what, id);
      return p.evaluate(() => roam.day.env.getChoice());
    };
    await open('&season=random');
    let c = await pick('season', 'autumn');
    assert.deepEqual([c.season, c.seasonId], ['autumn', 'autumn']);
    c = await pick('weather', 'snow');
    assert.deepEqual([c.seasonId, c.weatherId], ['winter', 'snow'], 'snow brings winter');
    c = await pick('season', 'spring');
    assert.ok(c.seasonId === 'spring' && c.weather === 'random' && c.weatherId !== 'snow', 'no snow in spring');
    await pick('weather', 'snow');
    const stored = await p.evaluate(() => [localStorage.pb_luxroam_season, localStorage.pb_luxroam_weather]);
    assert.deepEqual(stored, ['winter', 'snow']);

    const result = await p.evaluate(async () => {
      const { departure } = await import('/pb/lux-roam/departures.js'),
        { world, car, land, renderer, day, snow } = roam;
      roam.start(departure(world, 'Hosingen', world.places.Hosingen));
      const settle = async () => {
        for (let i = 0; i < 60; i++) {
          land.update(car.state);
          if (i % 12 === 0) roam.advance(1 / 60, true);
          await new Promise((r) => setTimeout(r, 10));
        }
        return { ...renderer.info.memory, programs: renderer.info.programs.length };
      };
      const around = async () => {
        let m;
        for (const [season, weather] of [['spring', 'clear'], ['summer', 'clear'], ['autumn', 'fog'], ['winter', 'clear'], ['winter', 'snow']]) {
          day.env.setSeason(season);
          day.env.setWeather(weather);
          m = await settle();
        }
        return m;
      };
      await around();
      const before = await around();
      for (let i = 0; i < 4; i++) await around();
      const after = await around();
      // A long drive in tight curves: more strokes than the ring holds.
      const s = car.state,
        o = { x: s.x, z: s.z, h: s.heading, vx: s.vx, vz: s.vz };
      for (let i = 0; i < 9000; i++) {
        s.heading = i * 0.03;
        s.x = o.x + 9 * Math.cos(i * 0.03);
        s.z = o.z + 9 * Math.sin(i * 0.03);
        s.vx = s.vz = 12;
        snow.update(renderer, roam.camera, s, 1 / 60, { deep: 1 });
      }
      return { before, after, full: renderer.info.memory, strokes: snow.strokes };
    });
    console.log(result);
    assert.deepEqual(result.after, result.before, 'switching the season keeps nothing');
    assert.equal(result.strokes, 16384);
    assert.equal(result.full.geometries, result.after.geometries);
    // The choice survives a visit without ?test.
    await p.goto(URL);
    await p.waitForFunction(() => document.getElementById('go') && !document.getElementById('go').disabled);
    assert.deepEqual(await p.evaluate(() => ['season', 'weather'].map((id) => document.getElementById(id).value)), ['winter', 'snow']);
    assert.deepEqual(errors, []);
    console.log('ok');
  } finally {
    await b.close();
  }
})();
