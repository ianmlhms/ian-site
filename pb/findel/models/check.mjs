/* node pb/findel/models/check.mjs : geometry is finite, true to size, stands on its wheels, within budget; vehicles touch their anchors */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const THREE = createRequire(import.meta.url)('../../../assets/vendor/three/three-0.160.0.min.js');
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 500 }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 1, height: 1 }) };
const M = await import('./index.js'), near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} should be ${b} ± ${tol}`);

const bounds = (mesh) => { const box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4(), { position: P, skinIndex: J } = mesh.geometry.attributes; mesh.skeleton.update(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.fromArray(mesh.skeleton.boneMatrices, J.getX(i) * 16)); assert.ok(Number.isFinite(v.x + v.y + v.z), 'finite'); box.expandByPoint(v); } return box; };
for (const [type, spec] of Object.entries(M.PLANE_TYPES)) for (const airline of ['gutland', 'kueb']) for (const level of ['near', 'far']) {
  const p = M.createPlane(THREE, { type, airline, level }), { anim, stats, anchors } = p.userData; let body = null; p.updateMatrixWorld(true); p.traverse((o) => { if (o.isSkinnedMesh && !body) body = o; });
  const b = bounds(body), name = `${type} ${airline} ${level}`, reach = spec.length * .03; near(b.min.y, 0, .09, name + ' stands on the ground'); near(b.max.x - b.min.x, spec.length, reach, name + ' length'); near(b.max.z - b.min.z, spec.span, 1.6, name + ' span'); near(b.max.y, spec.height, .8, name + ' height');
  assert.ok(stats.near <= 14000 && stats.far <= 2600, `${name} budget ${JSON.stringify(stats)}`); anim.gear(0); assert.ok(bounds(body).min.y > .3, name + ' wheels are up'); anim.gear(1); anim.flaps(1); anim.doors(1); anim.engines(1, .1); anim.steer(.3); anim.rudder(1); anim.elevator(1); anim.aileron(1); anim.lights({ nav: 1, beacon: 1, landing: 1, cabin: 1 }, 1); bounds(body);
  for (const [k, a] of Object.entries(anchors)) assert.ok(b.clone().expandByScalar(.3).containsPoint(a), `${name} anchor ${k} is on the plane`); anim.dispose();
}
for (const kind of M.VEHICLE_KINDS) { const v = M.createVehicle(THREE, { kind, airline: 'musel' }); v.updateMatrixWorld(true); for (const l of [0, 1]) { v.userData.anim.lift(l); v.userData.anim.wheels(1); near(bounds(v.children[0]).min.y, 0, .12, `${kind} on the ground`); } }
for (const type of Object.keys(M.PLANE_TYPES)) for (const kind of ['stairs', 'belt', 'catering', 'tug']) {
  const d = M.dockPose(type, kind), a = M.createPlane(THREE, { type, airline: 'gutland', level: 'far' }).userData.anchors[{ stairs: 'stairsFront', belt: 'bags', catering: 'catering', tug: 'tug' }[kind]], k = M.DOCK[kind], c = Math.cos(d.h), s = Math.sin(d.h);
  near(d.x + k.x * c - k.z * s, a.x, .3, `${type} ${kind} x`); near(d.z + k.x * s + k.z * c, a.z, .3, `${type} ${kind} z`); if (kind !== 'tug') near(k.y0 + d.lift * (k.y1 - k.y0), a.y, .85, `${type} ${kind} height`);
}
M.createCrowd(THREE, { max: 3 }).set(0, 0, 0, 0, 0, .2, '#f00'); console.log('models ok');
