/* Pictures of the player's tram in the tram simulator, from poses in its own frame, and from the game's cameras.
 *   node scripts/zuch/tram_vehicle_shot.mjs <outDir> [--tod noon|night] [--quality high|medium|low] [--s 700] [--route luxtram-stad] [--only name,name]
 * Prints the draw calls and triangles of the vehicle (what the renderer would draw of it, lamp effects included). */
import path from 'node:path';
import { openSim } from './zlib.mjs';
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const tod = flag('tod', 'noon'), quality = flag('quality', 'high'), S = flag('s', '700'), route = flag('route', 'luxtram-stad'), only = flag('only', '');
const outDir = argv[0];
if (!outDir) { console.error('usage: tram_vehicle_shot.mjs <outDir> [--tod night] [--quality q] [--s m | curve]'); process.exit(2); }
// eye / at: metres ahead of the nose, to the right, above the rail
const POSES = [
  { name: 'front5', eye: [5, -3, 1.7], at: [-3, 0, 1.9], fov: 55 }, { name: 'front15', eye: [13, -6, 1.9], at: [-6, 0, 1.8], fov: 38 },
  { name: 'side40', eye: [14, -34, 7], at: [-20, 0, 2], fov: 40 }, { name: 'side5', eye: [-9, -5.6, 1.8], at: [-13, 0, 1.8], fov: 62 },
  { name: 'rear15', eye: [-57, -6, 1.9], at: [-42, 0, 1.8], fov: 38 }, { name: 'curve', s: 'curve', eye: [6, -13, 5], at: [-18, 0, 1.5], fov: 60 },
  { name: 'joint', s: 'curve', eye: [-6, -5, 2.4], at: [-11, 0, 1.6], fov: 60 }, { name: 'jointOut', s: 'curve', eye: [-8, 6, 3.4], at: [-13, 0, 1.4], fov: 60 }, { name: 'top', s: 'curve', eye: [-20, -4, 38], at: [-21, 0, 0], fov: 60 },
  { name: 'doors5', doors: true, eye: [-9, -5.6, 1.8], at: [-13, 0, 1.8], fov: 62 },
].filter((p) => !only || only.split(',').includes(p.name));
const CAMS = [['cab', 0], ['inside', 0], ['inside', 1], ['inside', 2], ['chase', 0]].filter(([c, k]) => !only || only.split(',').includes(c + k));
const sim = await openSim({ quality, tod, train: 'tram' });
try {
  await sim.start(route, 'tram', { lazy: true });
  const curveS = await sim.evalGame(({ track }) => {
    let best = 0, at = 300;
    for (let s = 120; s < track.length - 120; s += 5) { const a = track.frameAt(s - 14).tangent, b = track.frameAt(s + 14).tangent, turn = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)); if (turn > best) { best = turn; at = s + 22; } }
    return at;
  });
  await sim.page.evaluate(() => __tsTest.setCamera('chase'));      // (the cab view hides the nose of the player's tram)
  const sOf = (v) => (v === 'curve' ? curveS : Number(v));
  const settle = async (s) => { await sim.page.evaluate((ts) => { __tsTest.setFreeCam(null); __tsTest.placeAt(ts, 0); __tsTest.internals().world.landscape.warm(ts); }, s); await sim.frames(20); };
  for (const p of POSES) {
    const s = sOf(p.s || S);
    await settle(s);
    await sim.evalGame(({ track, THREE }, { p, s }) => {
      const P = ([u, r, h]) => { const f = track.frameAt(s + u); const v = new THREE.Vector3().copy(f.pos).addScaledVector(f.right, r); v.y += h; return [v.x, v.y, v.z]; };
      __tsTest.setFreeCam({ pos: P(p.eye), look: P(p.at), fov: p.fov });
    }, { p, s });
    if (p.doors) await sim.evalGame(({ world }) => { world.model.setDoors(1); world.model.setDoors = () => {}; });      // (kept open: the game shuts them every frame while it stands between stops)
    await sim.page.waitForTimeout(2500);
    await sim.shot(path.join(outDir, p.name + '.png'));
    console.log(p.name, 's=' + s, JSON.stringify(await sim.stats()));
  }
  await settle(sOf(S));
  for (const [cam, k] of CAMS) {
    await sim.page.evaluate((c) => { __tsTest.setFreeCam(null); __tsTest.setCamera(c); }, cam);
    for (let i = 0; i < 3 && cam === 'inside' && (await sim.page.evaluate(() => __tsTest.state().insidePos)) !== k; i++) await sim.page.keyboard.press('5');
    await sim.page.waitForTimeout(1500);
    await sim.shot(path.join(outDir, cam + k + '.png'));
  }
  await sim.page.evaluate(() => __tsTest.setCamera('chase'));
  await sim.frames(5);
  console.log('vehicle', JSON.stringify(await sim.evalGame(({ world }) => {
    let draws = 0, tris = 0;
    world.model.group.traverse((o) => {
      if (!(o.isMesh || o.isSprite)) return;
      for (let q = o; q && q !== world.model.group.parent; q = q.parent) if (!q.visible) return;
      if (world.cab && (() => { for (let q = o; q; q = q.parent) if (q === world.cab.group) return true; return false; })()) return;
      draws += Array.isArray(o.material) ? o.material.length : 1;
      if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    });
    return { cars: world.model.cars.length, length: +world.model.totalLength.toFixed(2), draws, tris: Math.round(tris), doors: world.model.cars.map((c) => c.doors.filter((d) => d.side === 'right').length) };
  })));
  console.log('errors', sim.errors.slice(0, 5));
} finally { await sim.close(); }
