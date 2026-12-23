// How high is the step between lanes that overlap at a roundabout? Fails above 0.4 m.
import fs from 'node:fs';
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(url)));
const { load } = await import('../../pb/lux-roam/world.js');
const { roadHeight, roadWidth } = await import('../../pb/lux-roam/profiles.js');
const { roundabouts } = await import('../../pb/lux-roam/roundabouts.js');
const world = await load(),
  MOST = 0.4, // m
  BRIDGE = 3;
const found = [];
for (const { x, z, radius, ring } of roundabouts(world.edges)) {
  const roads = world.area(x, z, radius + 30).filter((e) => !e.tube);
  let step = 0;
  for (const e of roads)
    for (let u = 0; u <= e.len; u++)
      for (const side of [-0.95, -0.5, 0, 0.5, 0.95]) {
        const t = u / e.len,
          out = side * roadWidth(e, t),
          px = e.a.x + (e.b.x - e.a.x) * t - Math.sin(e.h) * out,
          pz = e.a.z + (e.b.z - e.a.z) * t + Math.cos(e.h) * out;
        if (Math.hypot(px - x, pz - z) > radius + 20) continue;
        for (const q of roads) {
          const dx = q.b.x - q.a.x,
            dz = q.b.z - q.a.z,
            k = Math.max(0, Math.min(1, ((px - q.a.x) * dx + (pz - q.a.z) * dz) / (q.len * q.len)));
          if (Math.hypot(px - q.a.x - k * dx, pz - q.a.z - k * dz) > q.w * 0.98) continue;
          // Past its end a road has no surface: there the next piece carries on.
          const end = k === 0 ? q.a : k === 1 ? q.b : null;
          if (end && (end === e.a || end === e.b)) continue;
          const d = Math.abs(roadHeight(q, k) - roadHeight(e, t));
          if (d < BRIDGE) step = Math.max(step, d);
        }
      }
  found.push({ step, name: ring[0].name, x: Math.round(x), z: Math.round(z) });
}
found.sort((a, b) => b.step - a.step);
const over = (m) => found.filter((r) => r.step > m).length;
console.log(found.length, 'roundabouts, step over 0.2 m:', over(0.2), 'over 0.3 m:', over(0.3), 'over 0.5 m:', over(0.5));
for (const r of found.slice(0, 5)) console.log(r.step.toFixed(2), r.name, r.x, r.z);
if (!found.length || over(MOST)) process.exit(1);
