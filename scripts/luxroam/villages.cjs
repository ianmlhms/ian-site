// Nothing of a village stands on a road, in a house or in another thing, and every
// wall has whole windows. Walks through the blocks of a dozen places.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const PLACES = ['Niederanven', 'Remerschen', 'Hosingen', 'Bech', 'Beaufort', 'Ehnen', 'Kehlen', 'Useldange', 'Wahl', 'Clervaux', 'Dippach', 'Wincrange', 'Niederdonven', 'Schoenfels'];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam);
    const found = await p.evaluate(async (names) => {
      const { bays } = await import(new URL('lux-roam/fronts.js', location.href).href);
      const { world, land } = roam,
        faults = [],
        total = { walls: 0, cars: 0, things: 0, plants: 0 };
      for (let len = 1.7; len < 60; len += 0.1) if (len / bays(len) < 1.7) faults.push(['narrow bay', len]);
      roam.setManual(true);
      roam.start([world.places[names[0]]]);
      for (const name of names) {
        const { x, z } = world.places[name],
          s = { ...roam.car.state, x, z, y: world.height(x, z), heading: 0 };
        for (let k = 0; k < 400; k++) {
          land.update(s);
          await new Promise((r) => setTimeout(r, 10));
          if (k > 60 && [...land.blocks.values()].every((b) => Math.hypot(b.x + 125 - x, b.z + 125 - z) > 400 || (b.detail && b.life))) break;
        }
        const houses = [...land.town.all].flatMap((c) => (Math.hypot(c.x - x, c.z - z) < 700 ? c.items : []));
        for (const block of land.blocks.values()) {
          if (!block.life) continue;
          for (const [ax, az, bx, bz] of block.life.walls)
            for (const t of [0, 0.25, 0.5, 0.75, 1]) {
              const X = ax + (bx - ax) * t,
                Z = az + (bz - az) * t,
                q = world.near(X, Z);
              total.walls++;
              if (q && q.dist < q.e.w + 0.3) faults.push([name, 'wall on the road', X | 0, Z | 0, +(q.dist - q.e.w).toFixed(2)]);
            }
          for (const [X, , Z] of [...block.meshes.bushes, ...block.meshes.grove]) {
            const q = world.near(X, Z);
            total.plants++;
            if (q && q.dist < q.e.w + 0.3) faults.push([name, 'plant on the road', X | 0, Z | 0, +(q.dist - q.e.w).toFixed(2)]);
          }
          for (const c of block.life.cars) {
            total.cars++;
            const near = block.life.cars.filter((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 2);
            if (near.length) faults.push([name, 'cars in one another', c.x | 0, c.z | 0]);
            const inside = houses.some(({ pts }) => {
              let hit = false;
              for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2)
                if (pts[i + 1] > c.z !== pts[j + 1] > c.z && c.x < pts[j] + ((pts[i] - pts[j]) * (c.z - pts[j + 1])) / (pts[i + 1] - pts[j + 1])) hit = !hit;
              return hit;
            });
            if (inside) faults.push([name, 'car in a house', c.x | 0, c.z | 0]);
          }
          total.things += block.life.things.length;
        }
      }
      return { faults, total };
    }, PLACES);
    console.log(JSON.stringify(found.total), found.faults.length, JSON.stringify(found.faults.slice(0, 40)));
    assert.deepEqual(errors, []);
    assert(found.total.walls > 5000 && found.total.cars > 300 && found.total.things > 50, 'the villages are empty');
    assert.equal(found.faults.length, 0);
  } finally {
    await b.close();
  }
})();
