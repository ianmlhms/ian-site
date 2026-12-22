// Every tunnel in the country: rays go up from the lanes. Whatever they meet
// under the ceiling (hill, wall, house) does not belong there. About 4 minutes.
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
    await p.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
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
        ray = new THREE.Raycaster();
      ray.far = 4;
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
          for (let u = 1; u < q.len; u += 2.5)
            for (const v of [0.7 - q.w, 0, q.w - 0.7]) {
              rays++;
              const y = roadHeight(q, u / q.len);
              ray.set(new THREE.Vector3(q.a.x + dx * u - dz * v, y + 0.45, q.a.z + dz * u + dx * v), up);
              const hit = ray.intersectObjects(meshes, false)[0];
              // The player's car stands in the first tunnel.
              if (!hit || Math.hypot(hit.point.x - car.state.x, hit.point.z - car.state.z) < 4) continue;
              found.push([q.name, Math.round(hit.point.x), Math.round(hit.point.z), +(hit.point.y - y).toFixed(1)]);
            }
        }
      }
      return { tubes: tubes.length, rays, found };
    });
    console.log(JSON.stringify(out));
    if (out.rays < 30000 || out.found.length > ALLOWED) throw Error('Something hangs into a tunnel');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
