import { SCHIESSENTUEMPEL as SPEC } from './mtb-sites.js';
import { buildBridge } from './bridge-model.js';
import { buildCascadeModel } from './cascade-model.js';
import { cascadeWater } from './cascade-water.js';
import { trees } from './city.js';

export function falls(m, world, day) {
  const {
    x,
    z,
    footbridge: [bx, bz],
  } = m;
  const group = new THREE.Group(),
    yaw = Math.atan2(x - bx, z - bz),
    s = Math.sin(yaw),
    a = Math.cos(yaw);
  const poolY = world.bed(x, z) + 0.45,
    lipY = poolY + SPEC.cascade.drop;
  const c = { x, z, a: [a, -s], f: [s, a], faceU: 1.55, lipY, drop: lipY - poolY, poolY };
  const { stone, wood } = buildBridge({ ...SPEC.bridge, deck: 2.55, endL: 0.72, endR: 0.72 });
  const { ledge, stones } = buildCascadeModel(c, { height: world.bed }, null);
  for (const [g, X, Y, Z, tint] of [
    [stone, bx, lipY, bz, 0x897a64],
    [wood, bx, lipY, bz, 0x9d7c5d],
    [ledge, x, lipY, z, 0x817356],
    [stones, x, lipY, z, 0x7e774e],
  ]) {
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({
        color: tint,
        vertexColors: !!g.attributes.color,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(X, Y, Z);
    mesh.rotation.y = yaw;
    group.add(mesh);
  }
  const grove = [];
  for (let i = 0; i < 42; i++) {
    const u = ((i * 19) % 26) - 15,
      v = (i % 2 ? 1 : -1) * (7.5 + ((i * 29) % 12));
    const X = x + a * v + s * u,
      Z = z - s * v + a * u,
      q = world.near(X, Z);
    if (!q || q.dist > q.e.w + 2) grove.push([X, world.bed(X, Z), Z, 7 + ((i * 7) % 8)]);
  }
  group.add(trees(grove));
  cascadeWater(group, day.env, c);
  return group;
}
