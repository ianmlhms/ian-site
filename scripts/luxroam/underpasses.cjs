// Every road under a railway bridge: rays go up from the lanes. Whatever they
// meet below 4 m (platform, hill, wall, house) does not belong there. About 3 minutes.
const { chromium } = require('playwright');
const REACH = 14; // metres of road before and after the track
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
    const out = await p.evaluate(async (REACH) => {
      const { world, car, land, scene } = roam;
      roam.setManual(true);
      roam.start([Object.values(world.places)[0]]);
      const { pose } = await import('/pb/lux-roam/departures.js');
      const { roadHeight } = await import('/pb/lux-roam/profiles.js');
      const spots = [],
        found = [],
        ray = new THREE.Raycaster();
      for (const [flags, p] of world.transit[0]) {
        if (flags & 5 || !(flags & 2)) continue;
        for (let i = 2; i < p.length; i += 2) {
          const [ax, az, bx, bz] = p.slice(i - 2, i + 2).map((v) => v / 10),
            dx = bx - ax,
            dz = bz - az;
          for (const e of world.area((ax + bx) / 2, (az + bz) / 2, Math.hypot(dx, dz) / 2 + 5)) {
            const ex = e.b.x - e.a.x,
              ez = e.b.z - e.a.z,
              d = dx * ez - dz * ex;
            if (e.tube || e.bridge || e.kind > 8 || Math.abs(d) < 1e-6) continue;
            const t = ((e.a.x - ax) * ez - (e.a.z - az) * ex) / d,
              u = ((e.a.x - ax) * dz - (e.a.z - az) * dx) / d;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) spots.push({ e, x: ax + dx * t, z: az + dz * t });
          }
        }
      }
      ray.far = 3.55;
      const up = new THREE.Vector3(0, 1, 0);
      let rays = 0;
      for (const { e, x, z } of spots) {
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
        for (const q of world.area(x, z, REACH)) {
          if (q.tube || q.bridge || q.kind > 8 || q.name !== e.name) continue;
          const dx = (q.b.x - q.a.x) / q.len,
            dz = (q.b.z - q.a.z) / q.len;
          for (let u = 1; u < q.len; u += 2)
            for (const v of [0.7 - q.w, 0, q.w - 0.7]) {
              if (Math.hypot(q.a.x + dx * u - x, q.a.z + dz * u - z) > REACH) continue;
              rays++;
              const y = roadHeight(q, u / q.len);
              ray.set(new THREE.Vector3(q.a.x + dx * u - dz * v, y + 0.45, q.a.z + dz * u + dx * v), up);
              const hit = ray.intersectObjects(meshes, false)[0];
              // Below 1 m it is the edge of a joining lane on a slope.
              if (hit && hit.point.y - y < 1) continue;
              // The player's car stands on this road.
              if (!hit || Math.hypot(hit.point.x - car.state.x, hit.point.z - car.state.z) < 4) continue;
              found.push([q.name, Math.round(hit.point.x), Math.round(hit.point.z), +(hit.point.y - y).toFixed(1)]);
            }
        }
      }
      return { spots: spots.length, rays, found };
    }, REACH);
    console.log(JSON.stringify(out));
    if (out.rays < 3000 || out.found.length) throw Error('Something hangs over the road under a railway bridge');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
