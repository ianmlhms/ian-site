// Independent check on the shipped data: every rail/road crossing has headroom.
// node scripts/luxroam/railcheck.mjs [x z radius] lists the crossings near a point.
import fs from 'node:fs';
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(url)));
const { load } = await import('../../pb/lux-roam/world.js');
const { roadHeight } = await import('../../pb/lux-roam/profiles.js');
const world = await load();
const [X, Z, R] = process.argv.slice(2).map(Number);
const HEADROOM = 4.5,
  count = {},
  bad = [];
for (const [flags, p, ys] of world.transit[0]) {
  if (flags & 5) continue;
  for (let i = 1; i < ys.length; i++) {
    const [ax, az, bx, bz] = p.slice(2 * i - 2, 2 * i + 2).map((v) => v / 10),
      dx = bx - ax,
      dz = bz - az;
    for (const e of world.area((ax + bx) / 2, (az + bz) / 2, Math.hypot(dx, dz) / 2 + 5)) {
      const ex = e.b.x - e.a.x,
        ez = e.b.z - e.a.z,
        d = dx * ez - dz * ex;
      if (Math.abs(d) < 1e-6) continue;
      const t = ((e.a.x - ax) * ez - (e.a.z - az) * ex) / d,
        u = ((e.a.x - ax) * dz - (e.a.z - az) * dx) / d;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const gap = (ys[i - 1] + (ys[i] - ys[i - 1]) * t) / 20 - roadHeight(e, u);
      const kind = flags & 2 ? 'rail over' : e.bridge ? 'road over' : e.tube ? 'tunnel' : 'level';
      count[kind] = (count[kind] || 0) + 1;
      // The deck is 1.6 m thick below the rails.
      const room = kind === 'rail over' ? gap - 1.6 : kind === 'road over' ? -gap - 0.9 : HEADROOM;
      if (room < HEADROOM || (kind === 'level' && Math.abs(gap) > 0.7)) bad.push([kind, e.name, Math.round(ax + dx * t), Math.round(az + dz * t), +gap.toFixed(1)]);
      if (R && Math.hypot(ax + dx * t - X, az + dz * t - Z) < R)
        console.log(kind, e.name, Math.round(ax + dx * t), Math.round(az + dz * t), gap.toFixed(1), 'edge', e.id);
    }
  }
}
console.log(count, 'bad', bad.length);
for (const b of bad.slice(0, 40)) console.log(...b);
if (bad.length) process.exit(1);
