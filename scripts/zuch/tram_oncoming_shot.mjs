/* Pictures of an oncoming tram beside the player's tram, and the smallest distance between the two tracks of the route.
 *   node scripts/zuch/tram_oncoming_shot.mjs <outDir> [noon|night] [route] */
import path from 'node:path';
import { openSim } from './zlib.mjs';
const [outDir, tod = 'noon', route = 'luxtram-stad'] = process.argv.slice(2);
if (!outDir) { console.error('usage: tram_oncoming_shot.mjs <outDir> [noon|night] [route]'); process.exit(2); }
const sim = await openSim({ quality: 'high', tod, train: 'tram' });
try {
  await sim.start(route, 'tram', { lazy: true });
  console.log('track distance', JSON.stringify(await sim.evalGame(({ track }) => {
    const found = [];
    for (let s = 0; s < track.length; s += 2) {
      if (!track.opposite || !track.opposite.has(s)) continue;
      const a = track.frameAt(s), b = track.opposite.frameAt(s);
      found.push([Math.abs((b.pos.x - a.pos.x) * a.right.x + (b.pos.z - a.pos.z) * a.right.z), s]);
    }
    found.sort((p, q) => p[0] - q[0]);
    return { samples: found.length, min: found.slice(0, 3), under28: found.filter((f) => f[0] < 2.8).length };
  })));
  const s = 700;
  await sim.page.evaluate(async (at) => { __tsTest.setCamera('chase'); __tsTest.placeAt(at, 0); __tsTest.internals().world.landscape.warm(at); for (let i = 0; i < 20 && !TS.luxTraffic.last.spawnOncoming(90); i++) await new Promise((r) => setTimeout(r, 300)); }, s);
  for (let i = 0; i < 4; i++) {
    const o = await sim.evalGame(({ track, THREE }) => {
      const on = TS.luxTraffic.last.state().oncoming; if (!on) return null;
      const f = track.frameAt(on.s), v = new THREE.Vector3().copy(f.pos).addScaledVector(f.tangent, on.dir * 13).addScaledVector(f.right, -9);
      __tsTest.setFreeCam({ pos: [v.x, on.y + 2.2, v.z], look: [on.x, on.y + 1.7, on.z], fov: 50 });
      return on;
    });
    await sim.page.waitForTimeout(400);
    await sim.shot(path.join(outDir, `oncoming${i}.png`));
    console.log(JSON.stringify(o), JSON.stringify(await sim.stats()));
    await sim.page.waitForTimeout(1200);
  }
  console.log('errors', sim.errors.slice(0, 5));
} finally { await sim.close(); }
