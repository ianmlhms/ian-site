const { chromium } = require('playwright');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { mkdirSync } = require('node:fs');
const out = join(homedir(), 'Library/Caches/luxroam-work/shots-r2/transit');
mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  try {
    const errors = [];
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    p.on('pageerror', (e) => errors.push(e.stack));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    await p.evaluate(() => {
      roam.setManual?.(true);
      roam.camera.clearViewOffset();
    });
    await p.addStyleTag({ content: 'body > :not(#view){display:none!important}' });
    console.log(
      await p.evaluate(() => {
        const { world, land } = roam,
          { network, sim, rail } = land.transport;
        let steepest = 0;
        for (const [i, t] of network.tracks.entries()) {
          if (
            !['Luxexpo', 'Gare Centrale', 'Stadion', 'Findel - Luxembourg Airport'].every((name) =>
              network.stops[i].some((s) => s.name === name),
            )
          )
            throw Error('Missing stop');
          for (let d = 1; d < t.length; d++)
            steepest = Math.max(steepest, Math.abs(t.level(d) - t.level(d - 1)));
        }
        if (!(steepest <= 0.0851)) throw Error('Tram grade ' + steepest);
        if (!world.transit[3].length) throw Error('Missing train station platforms');
        return {
          length: network.tracks.map((t) => t.length),
          stops: network.stops.map((l) => l.length),
          steepest,
          vehicles: sim.trams.length,
          rail: world.transit[0].filter(([k]) => !(k & 1)).length,
          platforms: world.transit[3].length,
          served: rail.centres.length,
        };
      }),
    );
    for (const id of ['Luxtram', 'Pafendall', 'Findel', 'Gare', 'Wasserbillig', 'Munsbach', 'Crossing']) {
      console.log(
        id,
        await p.evaluate(async (id) => {
          const { land, world, camera, renderer, car, scene, day, place } = roam;
          const { network, sim, tram, rail } = land.transport;
          const name = {
            Luxtram: 'Philharmonie - MUDAM',
            Pafendall: 'Rout Bréck - Pafendall',
            Findel: 'Findel - Luxembourg Airport',
            Gare: 'Gare Centrale',
          }[id];
          const stop = network.stops[1].find((s) => s.name === name);
          let { x, z, dx, dz } = stop ? network.tracks[1].at(stop.s, {}) : { x: 0, z: 0, dx: 1, dz: 0 };
          if (id === 'Crossing') {
            [x, z] = world.transit[2].find(([x, z]) => {
              const q = world.near(x, z);
              return q?.dist < 0.6 && q.e.kind <= 5 && !q.e.bridge;
            });
            const { h } = world.near(x, z).e;
            dx = Math.cos(h);
            dz = Math.sin(h);
          } else if (!name) {
            [, , x, z] = world.transit[1].find(([k, n]) => n === id);
          }
          const y = stop ? network.tracks[1].level(stop.s) : world.height(x, z);
          place({ x, z, y }, { x: x + dx, z: z + dz });
          for (let i = 0; i < 80; i++) {
            land.update(car.state);
            if (i % 5 === 0) await new Promise((r) => setTimeout(r, 25));
          }
          if (id === 'Luxtram' && tram.instanced.solid.geometry.instanceCount + tram.instanced.far.geometry.instanceCount === 0) throw Error('No tram on screen');
          if (!name && !rail.active.size) throw Error('No railway on screen');
          const height = id === 'Gare' ? 11 : stop ? 6 : id === 'Crossing' ? 7 : 23;
          const reach = id === 'Crossing' ? 14 : id === 'Gare' ? 20 : 32;
          const side = id === 'Crossing' ? 3 : id === 'Gare' ? 8 : 16;
          camera.position.set(x + dx * reach - dz * side, y + height, z + dz * reach + dx * side);
          camera.lookAt(x, y + 1.6, z);
          day.update(camera, 0, 1);
          renderer.render(scene, camera);
          return [
            x,
            z,
            tram.stats(),
            tram.instanced.solid.geometry.instanceCount,
            rail.active.size,
            renderer.info.render.triangles,
          ];
        }, id),
      );
      await p.screenshot({ path: join(out, id + '.png') });
    }
    console.log(
      await p.evaluate(() => {
        const { sim } = roam.land.transport,
          initial = sim.trams.map((t) => t.s);
        let dwells = 0,
          moving = 0;
        const at = new Set();
        for (let j = 0; j < 6000; j++) {
          sim.update(1 / 30);
          for (const t of sim.trams) {
            if (!Number.isFinite(t.s)) throw Error('Bad tram position');
            if (t.mode === 'dwell' && t.s !== initial[t.id]) {
              dwells++;
              at.add(t.id);
            }
            if (t.v > 1) moving++;
          }
        }
        if (at.size !== sim.trams.length || !moving) throw Error('Trams did not reach subsequent stops');
        return { dwellFrames: dwells, movingFrames: moving, arrivals: at.size };
      }),
    );
    if (errors.length) throw Error(errors.join('\n'));
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
