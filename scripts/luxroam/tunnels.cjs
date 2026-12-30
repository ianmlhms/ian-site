// Every tunnel in the country: rays go up from the lanes and forward along them.
// Whatever they meet (hill, wall, house) does not belong there. About 5 minutes.
const { chromium } = require('playwright');
const ALLOWED = 20; // of 39,000 rays: slivers a hand below the ceiling
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args:
      process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  });
  try {
    const p = await b.newPage({ viewport: { width: 600, height: 400 } });
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam, null, { timeout: 60000 });
    const out = await p.evaluate(async () => {
      const { world, car, land, scene } = roam;
      roam.setManual(true);
      roam.start([Object.values(world.places)[0]]);
      const { pose } = await import('/pb/lux-roam/departures.js');
      const { roadHeight } = await import('/pb/lux-roam/profiles.js');
      const tubes = world.edges.filter((e) => e.tube && e.kind < 9),
        done = new Set(),
        found = [],
        across = [],
        solid = [], // what the car would drive into
        ray = new THREE.Raycaster();
      const up = new THREE.Vector3(0, 1, 0);
      let rays = 0;
      for (const e of tubes) {
        if (done.has(e)) continue;
        const c = pose(e, false, e.len / 2);
        roam.place(c, { x: c.x + Math.cos(c.h), z: c.z + Math.sin(c.h) });
        for (let k = 0; k < 45; k++) {
          land.update(car.state);
          await new Promise((r) => setTimeout(r, 8));
        }
        roam.advance(1 / 30, false);
        roam.display(0);
        const meshes = [];
        scene.traverseVisible((o) => {
          const a = o.geometry?.attributes;
          if (o.isMesh && !o.isInstancedMesh && a.position && (a.paint || a.color)) meshes.push(o);
        });
        for (const q of tubes) {
          if (done.has(q) || Math.hypot((q.a.x + q.b.x) / 2 - c.x, (q.a.z + q.b.z) / 2 - c.z) > 130) continue;
          done.add(q);
          const dx = (q.b.x - q.a.x) / q.len,
            dz = (q.b.z - q.a.z) / q.len;
          roam.collider.update({ x: (q.a.x + q.b.x) / 2, z: (q.a.z + q.b.z) / 2 });
          for (let u = 1; u < q.len; u += 2.5)
            for (const v of [0.7 - q.w, 0, q.w - 0.7]) {
              rays++;
              const at = [q.a.x + dx * u - dz * v, q.a.z + dz * u + dx * v];
              const block = roam.collider.solid(at[0], at[1], 0.5, roadHeight(q, u / q.len) + 0.42);
              // Where a tube gets narrower, its own wall is close to the edge line.
              if (block && !(block.type === 'tunnel' && Math.abs(v) > 1.5)) solid.push([q.name, block.type, Math.round(at[0]), Math.round(at[1]), v.toFixed(1)]);
              // Forward: a wall across the lanes. The slope is far below the height of the ray.
              ray.far = Math.min(2.5, q.len - u);
              ray.set(new THREE.Vector3(at[0], roadHeight(q, u / q.len) + 1.3, at[1]), new THREE.Vector3(dx, 0, dz));
              const wall = ray.intersectObjects(meshes, false)[0];
              if (wall && Math.hypot(wall.point.x - car.state.x, wall.point.z - car.state.z) > 4)
                across.push([q.name, Math.round(wall.point.x), Math.round(wall.point.z)]);
              ray.far = 4;
              const y = roadHeight(q, u / q.len);
              ray.set(new THREE.Vector3(q.a.x + dx * u - dz * v, y + 0.45, q.a.z + dz * u + dx * v), up);
              const hit = ray.intersectObjects(meshes, false)[0];
              // The player's car stands in the first tunnel.
              if (!hit || Math.hypot(hit.point.x - car.state.x, hit.point.z - car.state.z) < 4) continue;
              found.push([q.name, Math.round(hit.point.x), Math.round(hit.point.z), +(hit.point.y - y).toFixed(1)]);
            }
        }
      }
      return { tubes: tubes.length, rays, found, across, solid };
    });
    console.log(JSON.stringify(out));
    if (out.rays < 30000 || out.found.length > ALLOWED || out.across.length || out.solid.length) throw Error('Something hangs into a tunnel');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
