// Run with Playwright on NODE_PATH and a worktree HTTP server on port 8743.
const { chromium } = require('playwright');
const fs = require('node:fs');
const cache = process.env.C;
const cases = ['Niederanven', 'Kirchberg', 'A1', 'Esch-sur-Alzette', 'Clervaux', 'Vianden'];
async function drive(name) {
  const { world, route, start, car, land, pause, render, display, guidedStep } = window.roam;
  const p = world.places,
    s = car.state;
  const between = (a, b) => route(world, p[a], p[b]);
  let path;
  if (name === 'Kirchberg') {
    const bridge = (n) =>
      world.edges.find((e) => e.name === n && e.bridge)?.a || world.edges.find((e) => e.name === n).a;
    const a = bridge('Pont Grande-Duchesse Charlotte'),
      b = bridge('Pont Adolphe');
    path = [
      ...route(world, p.Kirchberg, a).slice(0, -1),
      ...route(world, a, b).slice(0, -1),
      ...route(world, b, p.Gare),
    ];
  } else if (name === 'A1') {
    path = [];
    for (const e of world.edges) {
      if (!['A 1', 'Autoroute de Trèves'].includes(e.name) || e.limit !== 130) continue;
      const trial = [e.a, e.b];
      let len = e.len;
      while (len < 4500) {
        const r = trial
          .at(-1)
          .out.find((q) => q.kind === 0 && q.limit === 130 && q.one && !trial.includes(q.b));
        if (!r) break;
        trial.push(r.b);
        len += r.len;
      }
      if (len > 3000) {
        path = trial;
        break;
      }
    }
  } else
    path = between(
      name,
      { Niederanven: 'Kirchberg', 'Esch-sur-Alzette': 'Schifflange', Clervaux: 'Marnach', Vianden: 'Bettel' }[
        name
      ],
    );
  if (path.length < 2) throw Error('Missing path ' + name);
  document.querySelector('#end').value = Object.keys(p).find((k) => p[k] === path.at(-1)) || name;
  start(path);
  pause(true);
  document.querySelector('#menu').hidden = true;
  document.querySelector('#hud').hidden = false;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 100);
  const stats = {
    name,
    km: 0,
    holes: 0,
    falls: 0,
    launches: 0,
    stuck: 0,
    tiles: 0,
    rays: 0,
    steps: 0,
    missing: 0,
  };
  let air = 0,
    stuck = 0,
    lastRay = -100,
    lastFrame = -100,
    frames = 0;
  const failures = [];
  render(0);
  await new Promise((r) => setTimeout(r, 450));
  const speed = (name === 'A1' ? 130 : 50) / 3.6;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      len = Math.hypot(a.x - b.x, a.z - b.z);
    if (!a.out.some((e) => e.b === b || (!e.one && e.a === b))) throw Error('Illegal edge');
    for (let u = 0; u < len;) {
      const dt = Math.min(1 / 30, (len - u) / speed),
        x = s.x,
        z = s.z;
      guidedStep(a, b, u, speed, dt);
      u += speed * dt;
      stats.km += (speed * dt) / 1000;
      stats.steps++;
      const block = land.under(s.x, s.z);
      if (!block?.meshes[0]?.parent) stats.holes++;
      if (!Number.isFinite(s.y)) throw Error('Invalid height');
      const expected = a.y + ((b.y - a.y) * u) / len;
      if (s.y < expected - 0.45) {
        stats.falls++;
        failures.push(['profile', s.x, s.z, s.y, expected]);
      }
      air = !s.grounded || s.y > expected + 1.6 ? air + dt : 0;
      if (air > 1) stats.launches++;
      stuck = Math.hypot(s.x - x, s.z - z) < dt ? stuck + dt : 0;
      stats.stuck = Math.max(stats.stuck, stuck);
      if (stats.km - lastRay > 0.015 && block) {
        ray.ray.origin.set(s.x, expected + 1.5, s.z);
        const hits = ray.intersectObject(block.meshes[0], false);
        stats.rays++;
        lastRay = stats.km;
        if (!hits.length) stats.holes++;
        else if (hits[0].point.y > s.y + 0.35) {
          stats.falls++;
          failures.push(['mesh', s.x, s.z, s.y, expected, hits[0].point.y]);
        }
      }
      if (stats.km - lastFrame > 0.065) {
        render(dt);
        display(dt);
        await frame();
        if (!land.tiles.has(Math.floor(s.x / 1000) * 100 + Math.floor(s.z / 1000))) stats.missing++;
        stats.tiles = Math.max(stats.tiles, land.tiles.size);
        lastFrame = stats.km;
        frames++;
      }
    }
  }
  // Separate real animation-frame timing from accelerated simulation.
  start(path);
  pause(true);
  document.querySelector('#menu').hidden = true;
  document.querySelector('#hud').hidden = false;
  render(0);
  display(0);
  await new Promise((r) => setTimeout(r, 350));
  let begin = performance.now(),
    now = begin,
    n = 0;
  do {
    car.update(1 / 60, { steer: 0, throttle: 1, brake: 0 });
    render(1 / 60);
    display(1 / 60);
    await frame();
    now = performance.now();
    n++;
  } while (now - begin < 1300);
  stats.fps = +((n * 1000) / (now - begin)).toFixed(1);
  stats.km = +stats.km.toFixed(2);
  return { ...stats, failures: failures.slice(0, 4) };
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await b.newPage({ viewport: { width: 1100, height: 700 } });
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    const begin = Date.now();
    await page.goto('http://127.0.0.1:8743/pb/lux-roam.html?test');
    await page.click('#go');
    console.log('boot ms', Date.now() - begin);
    await page.keyboard.down('w');
    await page.waitForTimeout(3300);
    await page.keyboard.up('w');
    console.log('keyboard', await page.evaluate(() => [roam.car.state.speed, roam.fines]));
    const checks = await page.evaluate(() => {
      const { car, world, start, pause, display, ai } = roam;
      const e = world.edges.find((e) => e.one && e.len > 25 && e.b.light);
      const player = car.state;
      start([e.a, e.b]);
      pause(true);
      const pose = (d, h) =>
        Object.assign(player, {
          x: e.b.x - d * Math.cos(e.h),
          z: e.b.z - d * Math.sin(e.h),
          y: e.b.y + 0.42,
          speed: 9,
          heading: h,
        });
      pose(8, e.h + Math.PI);
      display(0);
      const wrong = roam.fines;
      pose(4, e.h);
      display(0);
      pose(-0.1, e.h);
      display(0);
      const red = roam.fines - wrong;
      const c = ai.cars[0];
      Object.assign(c, { a: e.a, b: e.b, e, u: e.len - 3, v: 0, x: e.b.x, z: e.b.z });
      pose(24, e.h);
      ai.update(player, 0.05, 0);
      const stopped = c.v === 0;
      ai.update(player, 0.05, 11);
      return { wrong, red, stopped, moving: c.v > 0, lights: world.nodes.filter((n) => n.light).length };
    });
    console.log('rules', checks);
    if (!checks.wrong || !checks.red || !checks.stopped || !checks.moving)
      throw Error('Traffic rules failed');
    const results = [];
    for (const name of cases) {
      const stats = await page.evaluate(drive, name);
      results.push(stats);
      console.log(JSON.stringify(stats));
      await page.screenshot({ path: cache + '/shots/' + name + '.png' });
      if (name === 'Niederanven') {
        await page.evaluate(() => document.querySelector('#map').classList.add('big'));
        await page.waitForTimeout(100);
        await page.evaluate(() => roam.display(0));
        await page.screenshot({ path: cache + '/shots/minimap.png' });
        await page.evaluate(() => document.querySelector('#map').classList.remove('big'));
      }
    }
    fs.writeFileSync(cache + '/routes.json', JSON.stringify(results, null, 2));
    if (errors.length || results.some((r) => r.falls || r.holes || r.launches || r.stuck > 1))
      process.exitCode = 1;
  } finally {
    await b.close();
  }
})();
