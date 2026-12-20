import { other, angle, distance, mix } from './world.js';
const T = THREE;
export function box(parent, tint, x, y, z, w, h, d) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color: tint }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
export function vehicle(scene, paint) {
  const g = new T.Group();
  box(g, paint, 0, 0.62, 0, 4.35, 0.72, 1.87);
  box(g, 0x243e50, -0.22, 1.18, 0, 2.52, 0.62, 1.68);
  box(g, paint, -0.2, 1.52, 0, 2.29, 0.12, 1.68);
  box(g, 0x24303a, -2.16, 0.41, 0, 0.1, 0.18, 1.8);
  box(g, 0xffd340, -2.19, 0.64, 0, 0.06, 0.22, 0.59);
  for (const s of [-1, 1]) {
    box(g, 0xff3635, -2.19, 0.82, 0.66 * s, 0.07, 0.2, 0.44);
    box(g, 0xfff7cc, 2.18, 0.82, 0.66 * s, 0.06, 0.2, 0.44);
    box(g, paint, -0.14, 1.18, 0.845 * s, 0.13, 0.62, 0.06);
    box(g, paint, 0.94, 1.09, s, 0.24, 0.14, 0.23);
    for (const x of [-1.4, 1.4]) {
      const wheel = new T.Mesh(
        new T.CylinderGeometry(0.37, 0.37, 0.24, 12),
        new T.MeshLambertMaterial({ color: 0x202530 }),
      );
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, 0.37, 0.88 * s);
      g.add(wheel);
    }
  }
  scene.add(g);
  return g;
}
export const red = (n, t) => n.light && (t + (n.i % 9)) % 24 < 10;
export function traffic(scene, world) {
  const cars = Array.from({ length: 10 }, (_, i) => ({
    mesh: vehicle(scene, [0xf7edd9, 0x416491, 0x972d37, 0x4d565b][i % 4]),
  }));
  const signals = Array.from({ length: 24 }, () => {
    const g = new T.Group();
    scene.add(g);
    box(g, 0x394251, 0, 1.7, 0, 0.15, 3.4, 0.15);
    box(g, 0x172327, 0, 3.4, 0, 0.58, 1.4, 0.58);
    const lamp = box(g, 0, 0, 3.75, 0, 0.61, 0.43, 0.61);
    return { g, lamp };
  });
  let local = [],
    lights = [],
    origin = { x: -1e5, z: 0 };
  function update(player, dt, t) {
    if (distance(origin, player) > 70) {
      origin = { x: player.x, z: player.z };
      local = world.area(player.x, player.z, 270);
      lights = [...new Set(local.flatMap((e) => [e.a, e.b]).filter((n) => n.light))].sort(
        (a, b) => distance(a, player) - distance(b, player),
      );
    }
    signals.forEach(({ g, lamp }, i) => {
      const n = lights[i];
      g.visible = !!n;
      if (!n) return;
      const e = n.out[0],
        h = e?.h || 0,
        w = e?.w || 4;
      g.position.set(n.x - Math.sin(h) * w, n.y, n.z + Math.cos(h) * w);
      lamp.position.y = red(n, t) ? 3.78 : 3.02;
      lamp.material.emissive.setHex(red(n, t) ? 0xff2617 : 0x15ff72);
    });
    for (const c of cars) {
      if (!c.e || distance(c, player) > 340) {
        c.mesh.visible = false;
        c.e = null;
        const e = local[Math.floor(Math.random() * local.length)];
        if (!e || distance(e.a, player) < 35 || cars.some((b) => b.e && distance(b, e.a) < 12)) continue;
        Object.assign(c, { e, a: e.a, b: e.b, u: 0, v: 0, x: e.a.x, z: e.a.z });
      }
      const { e, a, b } = c,
        h = angle(a, b),
        dx = Math.cos(h),
        dz = Math.sin(h);
      const blocked = [...cars, player].some((q) => {
        if (q === c || (!q.e && q !== player)) return false;
        const x = q.x - c.x,
          z = q.z - c.z,
          forward = x * dx + z * dz;
        return forward > 0 && forward < 6 + c.v * 0.7 && Math.abs(x * dz - z * dx) < 2.3;
      });
      const stop = blocked || (red(b, t) && e.len - c.u < 4 + c.v * 0.8);
      c.v = stop ? Math.max(0, c.v - 14 * dt) : Math.min(e.limit / 4.2, c.v + 3 * dt);
      c.u += c.v * dt;
      if (c.u >= e.len) {
        if (red(b, t) || blocked) {
          c.u = e.len - 0.01;
          c.v = 0;
        } else {
          const options = b.out.filter((r) => r !== e);
          c.e = options[Math.floor(Math.random() * options.length)] || b.out[0];
          c.a = b;
          c.u = 0;
          if (c.e) c.b = other(c.e, b);
          continue;
        }
      }
      const lane = e.one ? 0 : e.w * 0.48;
      c.x = a.x + c.u * dx - dz * lane;
      c.z = a.z + c.u * dz + dx * lane;
      c.mesh.visible = true;
      c.mesh.position.set(c.x, mix(a.y, b.y, c.u / e.len) + 0.08, c.z);
      c.mesh.rotation.y = -h;
    }
  }
  return { update, cars };
}
