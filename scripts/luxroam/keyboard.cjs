const { chromium, webkit } = require('playwright');
const { begin, cases } = require('./journeys.cjs');
const fs = require('node:fs');
const { join } = require('node:path');
const dir = join(process.env.C, 'shots-r2', process.env.VIEWS || 'after');
fs.mkdirSync(dir, { recursive: true });
const engine = process.env.ENGINE || 'chromium';
async function journey(name) {
  const { world, car, land, renderer, scene, ai } = roam;
  const s = car.state,
    driver = await window.createDriver(name);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 100);
  const stats = {
    name,
    holes: 0,
    falls: 0,
    launches: 0,
    missing: 0,
    rays: 0,
    steps: 0,
    tiles: 0,
    collisions: 0,
    air: 0,
    stuck: 0,
    peak: 0,
    offroad: 0,
    at130: 0,
    redWait: 0,
    queueWait: 0,
  };
  const errors = [],
    hits = [],
    log = [],
    fines = [],
    contacts = [],
    flight = [],
    verges = [],
    snapshot = [];
  const dt = 1 / 25;
  const record = (reason, ...data) => {
    if (errors.length < 10) errors.push([reason, +s.x.toFixed(2), +s.z.toFixed(2), ...data]);
  };
  let air = 0,
    stuck = 0,
    lastPaint = -100,
    lastProbe = -100,
    lastLog = -1,
    lastProgress = 0;
  const photos = new Set(),
    offsets = [];
  const entered = new Set(),
    crossings = new Set();
  const timer = performance.now();
  for (let i = 0; i < 120000 && roam.trip.playing; i++) {
    const x = s.x,
      z = s.z,
      before = roam.trip.fines;
    driver.drive(dt);
    roam.advance(dt, false);
    stats.steps++;
    const trip = roam.trip,
      m = trip.metres;
    const node = driver.edges[driver.at],
      q = world.near(s.x, s.z, s.y - 0.42, false, s.heading);
    if (roam.input.source !== 'keyboard') throw Error('Missing keyboard input');
    if (!Number.isFinite(s.y + s.speed)) throw Error('Invalid vehicle state');
    if (q?.e.bridge && q.e.name) crossings.add(q.e.name);
    if (q?.e.tube) entered.add(q.e.id);
    const block = land.under(s.x, s.z);
    if (!block?.meshes[0]?.parent) {
      stats.holes++;
      record('tile');
    }
    if (!land.tiles.has(Math.floor(s.x / 1000) * 100 + Math.floor(s.z / 1000))) {
      stats.missing++;
      record('missing');
    }
    stats.tiles = Math.max(stats.tiles, land.tiles.size);
    stats.peak = Math.max(stats.peak, s.speed * 3.6);
    if (s.speed * 3.6 >= 129.5) stats.at130 += dt;
    const outside = !q || q.dist > q.e.w + 0.45;
    if (outside) {
      stats.offroad += dt;
      if (verges.length < 50)
        verges.push({
          metres: m,
          position: [s.x, s.z, s.y, s.heading],
          road: q?.e.id,
          street: q?.e.name,
          nominalWidth: q?.e.w * 2,
          beyondEdge: q && q.dist - q.e.w,
          trace: driver.trace.slice(-3),
        });
    }
    const ground = world.height(s.x, s.z, s.y - 0.42, s.heading);
    if (s.y < ground - 0.08) {
      stats.falls++;
      record('ground', ground, s.y);
    }
    air = !s.grounded || s.y > ground + 1.6 ? air + dt : 0;
    if (air && flight.length < 80) flight.push([driver.at, q.e.id, s.x, s.z, s.y, ground, s.vy]);
    stats.air = Math.max(stats.air, air);
    if (i % 5 === 0) {
      snapshot.push(
        ai.cars
          .filter((c) => c.e && Math.hypot(c.x - s.x, c.z - s.z) < 34)
          .map((c) => [c.id, c.e.id, c.x - s.x, c.z - s.z, c.v, c.h, c.reason, c.wait, c.behind, c.length]),
      );
      if (snapshot.length > 12) snapshot.shift();
    }
    if (air > 1) {
      stats.launches++;
      record('air', air);
    }
    const waiting = driver.wanted < 0.6;
    if (waiting && driver.reason === 'red') stats.redWait += dt;
    if (waiting && driver.reason === 'queue') stats.queueWait += dt;
    stuck = !waiting && Math.hypot(s.x - x, s.z - z) < dt * 0.3 ? stuck + dt : 0;
    stats.stuck = Math.max(stats.stuck, stuck);
    if (trip.fines !== before)
      fines.push([
        driver.at,
        q?.e.id,
        q?.e.limit,
        Math.round(s.speed * 3.6),
        node.e.id,
        document.querySelector('#fine').textContent,
      ]);
    if (s.hits > stats.collisions) {
      contacts.push({
        at: driver.at,
        snapshot: [...snapshot],
        s: [s.x, s.z, s.speed, s.heading],
        trace: driver.trace.slice(-5),
        near: ai.cars
          .filter((c) => c.e && Math.hypot(c.x - s.x, c.z - s.z) < 13)
          .map((c) => [c.id, c.e.id, c.x, c.z, c.v, c.h, c.reason, c.wait, c.behind, c.length]),
      });
      stats.collisions = s.hits;
      const hit = [
        driver.at,
        node.e.id,
        node.e.name,
        s.lastHitType,
        +s.lastHitSpeed.toFixed(1),
        +s.x.toFixed(1),
        +s.z.toFixed(1),
      ];
      if (hits.length < 16) hits.push(hit);
      console.log('contact ' + JSON.stringify(hit));
    }
    if ((outside || m - lastProbe > 8) && block) {
      ray.ray.origin.set(s.x, ground + 1.65, s.z);
      // A long road can be batched in a neighbouring cell and the
      // tunnel floor has its own material. Include both in the check.
      let hits = ray.intersectObject(block.meshes[0], false);
      if (!hits.length || hits[0].point.y < ground - 0.04) {
        const roadMeshes = [];
        for (const b of land.blocks.values()) {
          if (!b.detail) continue;
          for (const mesh of b.meshes)
            if (
              !mesh.isInstancedMesh &&
              mesh.geometry.boundingSphere?.containsPoint(ray.ray.origin) !== false
            )
              roadMeshes.push(mesh);
        }
        hits = ray.intersectObjects(roadMeshes, false);
      }
      stats.rays++;
      lastProbe = m;
      if (!hits.length) {
        stats.holes++;
        record('ray', q?.e.id);
      } else {
        const gap = hits[0].point.y - ground;
        // A wide junction can project beyond the nominal width of its
        // approach. Record the topmost triangle as well as the road match.
        if (outside && verges.at(-1)?.metres === m) {
          const hit = hits[0],
            paint = hit.object.geometry.attributes.paint;
          verges.at(-1).surface = paint
            ? [paint.getX(hit.face.a), paint.getY(hit.face.a), paint.getZ(hit.face.a)].map((v) =>
                Math.round(v * 255),
              )
            : null;
          verges.at(-1).groundGap = gap;
        }
        if (gap < -0.32) {
          stats.holes++;
          record('support', q?.e.id, gap);
        }
        if (hits[0].point.y > s.y + 0.35) {
          stats.falls++;
          record('mesh', q?.e.id, hits[0].point.y, s.y);
        }
        if (Math.abs(gap - 0.07) > 0.18)
          offsets.push([driver.at, q?.e.id, +s.x.toFixed(2), +s.z.toFixed(2), +gap.toFixed(2)]);
      }
    }
    if (driver.progress > lastProgress + 4) {
      lastProgress = driver.progress;
      lastLog = trip.elapsed;
    }
    if (trip.elapsed - lastLog > 26 || stuck > 4 || driver.stopped > 26 || roam.path !== window.startPath) {
      record(
        'interrupted',
        node.e.id,
        node.e.name,
        driver.reason,
        driver.stopped,
        roam.path !== window.startPath,
      );
      break;
    }
    let label;
    if (name === 'A1' && s.speed * 3.6 >= 130) label = 'A1-130';
    if (name === 'Kirchberg' && q?.e.bridge && q.e.name.startsWith('Pont'))
      label = q.e.name === 'Pont Adolphe' ? 'pont-adolphe' : 'pont-rouge';
    if (name === 'Niederanven') {
      if (roam.nav.total - driver.progress < 52) label = 'laml';
      else if (q?.e.tube && q.e.name.includes('Schuman')) label = 'schuman';
      else if (q?.e.name.includes('Échangeur') && q.t > 0.4) label = 'kirchberg-exit';
      else if (q?.e.name.includes('Serra')) label = 'serra';
    }
    if (outside && !label) label = name + '-verge';
    const photo = label && !photos.has(label);
    if ((photo || m - lastPaint > 60) && trip.playing) {
      roam.display(0);
      roam.paint(dt);
      if (photo) {
        photos.add(label);
        await window.saveView(label);
      }
      lastPaint = m;
      log.push([
        Math.round(m),
        driver.at,
        node.e.id,
        Math.round(s.speed * 3.6),
        stats.holes,
        stats.collisions,
        renderer.info.render.calls,
        renderer.info.render.triangles,
      ]);
      if (log.length % 25 === 1) console.log(name + ' ' + JSON.stringify(log.at(-1)));
      await new Promise((resolve) => setTimeout(resolve, 1));
    } else {
      roam.chase.update(s, dt, trip.mode, trip.elapsed);
      if (i % 80 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  driver.release();
  if (roam.trip.playing) {
    roam.display(0);
    roam.paint(0.12);
  }
  const trip = roam.trip;
  return {
    stats: {
      ...stats,
      keys: driver.keys,
      finished: trip.finished,
      km: trip.metres / 1000,
      seconds: trip.elapsed,
      damage: trip.damage,
      fines: trip.fines,
      wall: (performance.now() - timer) / 1000,
    },
    errors,
    hits,
    fines,
    contacts,
    flight,
    verges,
    offsets,
    photos: [...photos],
    trace: driver.trace,
    log,
    crossings: [...crossings],
    tunnels: [...entered],
    state: {
      x: s.x,
      z: s.z,
      h: s.heading,
      at: driver.at,
      speed: s.speed,
      road: driver.edges[driver.at].e.id,
    },
    near: ai.cars
      .filter((c) => c.e && Math.hypot(c.x - s.x, c.z - s.z) < 100)
      .map((c) => [
        c.id,
        c.e.id,
        c.x,
        c.z,
        c.v,
        c.h,
        c.reason,
        c.wait,
        c.behind,
        c.junction?.node.i,
        c.junction?.d,
      ]),
  };
}
(async () => {
  const b =
    engine === 'webkit'
      ? await webkit.launch({ executablePath: process.env.WEBKIT })
      : await chromium.launch({
          executablePath: process.env.CHROME,
          args:
            process.platform === 'darwin'
              ? ['--use-angle=metal', '--enable-gpu']
              : ['--enable-unsafe-swiftshader'],
        });
  const errors = [];
  try {
    const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
    await p.exposeFunction('saveView', async (label) => {
      if (!/^[a-zA-Z0-9-]+$/.test(label)) throw Error('Invalid screenshot path');
      await p.screenshot({ path: join(dir, label + '.png') });
    });
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
      if (m.type() === 'log' || m.type() === 'error') console.log(m.text().slice(-300));
    });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam);
    await p.addScriptTag({ path: join(__dirname, 'driver.js') });
    const summary = [];
    for (const name of process.argv.length > 2 ? process.argv.slice(2) : cases) {
      const meta = await p.evaluate(begin, name);
      console.log('start', name, JSON.stringify(meta));
      await p.evaluate(() => {
        window.startPath = roam.path;
      });
      await p.screenshot({ path: join(dir, name + '.png') });
      if (name === 'Niederanven') {
        await p.keyboard.press('m');
        await p.evaluate(() => roam.display(0));
        await p.screenshot({ path: join(dir, 'minimap.png') });
        await p.keyboard.press('m');
      }
      const result = await p.evaluate(journey, name);
      result.meta = meta;
      const stats = result.stats;
      summary.push(stats);
      console.log('finish', JSON.stringify(stats), JSON.stringify(result.errors.slice(0, 2)));
      fs.writeFileSync(
        join(process.env.C, 'drive-' + engine + '-' + name + '.json'),
        JSON.stringify(result, null, 2),
      );
      await p.screenshot({ path: join(dir, name + '-end.png') });
      if (
        !stats.finished ||
        stats.holes ||
        stats.falls ||
        stats.launches ||
        stats.missing ||
        stats.collisions ||
        stats.fines ||
        (name === 'A1' && stats.peak < 130)
      )
        process.exitCode = 1;
    }
    fs.writeFileSync(join(process.env.C, 'keyboard-' + engine + '.json'), JSON.stringify(summary, null, 2));
    if (errors.length) {
      console.error(errors.slice(0, 3));
      process.exitCode = 1;
    }
  } finally {
    await b.close();
  }
})();
