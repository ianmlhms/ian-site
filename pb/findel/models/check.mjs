/* node pb/findel/models/check.mjs : geometry is finite, true to size, stands on its wheels, within budget; vehicles touch their anchors; measures triangles & draw calls */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const THREE = createRequire(import.meta.url)('../../../assets/vendor/three/three-0.160.0.min.js');
const paintedTexts = [];
const ctx = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 500 }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : k === 'fillText' ? (s) => paintedTexts.push(s) : () => {}),
  set: (t, k, v) => { t[k] = v; return true; },
});
globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 1, height: 1 }) };
const M = await import('./index.js'), near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} should be ${b} ± ${tol}`);

const callsOf = (o) => { let n = 0; o.traverse((x) => { if (x.isMesh) n++; }); return n; };
const bounds = (mesh) => {
  const box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4(), { position: P, skinIndex: J } = mesh.geometry.attributes;
  mesh.skeleton.update();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m.fromArray(mesh.skeleton.boneMatrices, J.getX(i) * 16));
    assert.ok(Number.isFinite(v.x + v.y + v.z), 'finite'); box.expandByPoint(v);
  }
  return box;
};

const planeRows = [];
for (const [type, spec] of Object.entries(M.PLANE_TYPES)) {
  let nearTris = 0, farTris = 0, nearCalls = 0, farCalls = 0;
  for (const airline of ['gutland', 'kueb', 'special-1', 'special-2', 'special-3']) for (const level of ['near', 'far']) {
    const p = M.createPlane(THREE, { type, airline, level }), { anim, stats, anchors } = p.userData; let body = null; p.updateMatrixWorld(true);
    p.traverse((o) => { if (o.isSkinnedMesh && !body) body = o; });
    const b = bounds(body), name = `${type} ${airline} ${level}`, reach = spec.length * .03, calls = callsOf(p);
    near(b.min.y, 0, .09, name + ' stands on the ground'); near(b.max.x - b.min.x, spec.length, reach, name + ' length');
    near(b.max.z - b.min.z, spec.span, 1.6, name + ' span'); near(b.max.y, spec.height, .8, name + ' height');
    assert.ok(stats.near <= 14000 && stats.far <= 2600, `${name} budget ${JSON.stringify(stats)}`);
    assert.ok(calls <= (level === 'near' ? 4 : 3), `${name} draw calls ${calls}`);
    if (airline === 'gutland') { if (level === 'near') { nearTris = stats.near; nearCalls = calls; } else { farTris = stats.far; farCalls = calls; } }
    anim.gear(0); assert.ok(bounds(body).min.y > .3, name + ' wheels are up');
    anim.gear(1); anim.flaps(1); anim.doors(1);
    const rotBefore = body.skeleton.boneMatrices.slice();
    anim.engines(1, .1); anim.steer(.3); anim.rudder(1); anim.elevator(1); anim.aileron(1);
    anim.lights({ nav: 1, beacon: 1, landing: 1, cabin: 1 }, 1); bounds(body);
    if (level === 'near' && airline === 'gutland') {
      let moved = 0; for (let i = 0; i < rotBefore.length; i++) if (Math.abs(rotBefore[i] - body.skeleton.boneMatrices[i]) > 1e-4) moved++;
      assert.ok(moved > 0, name + ' animates rotors/surfaces');
    }
    for (const [k, a] of Object.entries(anchors)) assert.ok(b.clone().expandByScalar(.3).containsPoint(a), `${name} anchor ${k} is on the plane`);
    anim.dispose();
  }
  const c = M.createCockpit(THREE, { type }); c.userData.anim.yoke(.3, -.2); c.userData.anim.throttle(.6); c.userData.anim.lights(1); c.userData.anim.dispose();
  planeRows.push({ type, nearTris, nearCalls, farTris, farCalls });
}
/* verify big-engine intake lips have outward/forward front normals and inward duct normals */
const { buildEngine, engineSpots } = await import('./plane-engines.js'), { Builder } = await import('./geo.js'), { PartList } = await import('./rig.js'), { makeAtlas } = await import('./livery.js');
for (const type of ['wide', 'freighter', 'jumbo']) {
  const spec = M.PLANE_TYPES[type], b = new Builder(), spot = engineSpots(spec)[0];
  buildEngine(b, null, spec, spot, makeAtlas(spec), new PartList(), true);
  let frontOk = 0, ductBad = 0;
  for (let i = 0; i < b.part.length; i++) {
    const px = b.pos[i * 3], py = b.pos[i * 3 + 1], pz = b.pos[i * 3 + 2], nx = b.nor[i * 3], ny = b.nor[i * 3 + 1], nz = b.nor[i * 3 + 2], r = Math.hypot(py - spot.y, pz - spot.z);
    if (px > spot.x + .005 * spot.e.len && r > .8 * spot.e.r && r < .89 * spot.e.r) { assert.ok(nx > .3, type + ' lip front normal'); frontOk++; }
    if (px < spot.x - .04 * spot.e.len && px > spot.x - .18 * spot.e.len && r > .75 * spot.e.r && r < .79 * spot.e.r && ny * (spot.y - py) + nz * (spot.z - pz) < -.01) ductBad++;
  }
  assert.ok(frontOk >= 28 && ductBad === 0, `${type} smooth engine lip check failed (${frontOk}, ${ductBad})`);
}
/* verify all three seasonal special liveries actually painted their unique markings */
for (const mark of ['FUSSBALL', 'LX-GOL', 'CHRËSCHTDAG', 'LX-XMS', 'WELTRAUM', 'LX-SPC']) assert.ok(paintedTexts.includes(mark), 'seasonal livery text ' + mark);
assert.deepEqual(M.SPECIAL_IDS, ['special-1', 'special-2', 'special-3']);

const vehRows = [];
for (const kind of M.VEHICLE_KINDS) {
  const v = M.createVehicle(THREE, { kind, airline: 'musel' }); v.updateMatrixWorld(true);
  for (const l of [0, 1]) { v.userData.anim.lift(l); v.userData.anim.wheels(1); v.userData.anim.beacon(1, 1); v.userData.anim.load(l); near(bounds(v.children[0]).min.y, 0, .12, `${kind} on the ground`); }
  const calls = callsOf(v);
  if (kind === 'bus') {
    assert.equal(calls, 3, 'bus body + lamps + translucent glass');
    assert.ok(v.children[2]?.material?.transparent, 'bus windows must be transparent so interior is visible');
  } else assert.equal(calls, 2, `${kind} draw calls`);
  vehRows.push({ kind, tris: v.userData.stats.near, calls });
  v.userData.anim.dispose();
}

for (const type of Object.keys(M.PLANE_TYPES)) for (const kind of ['stairs', 'belt', 'catering', 'tug']) {
  const d = M.dockPose(type, kind), a = M.createPlane(THREE, { type, airline: 'gutland', level: 'far' }).userData.anchors[{ stairs: 'stairsFront', belt: 'bags', catering: 'catering', tug: 'tug' }[kind]], k = M.DOCK[kind], c = Math.cos(d.h), s = Math.sin(d.h);
  near(d.x + k.x * c - k.z * s, a.x, .3, `${type} ${kind} x`); near(d.z + k.x * s + k.z * c, a.z, .3, `${type} ${kind} z`);
  if (kind !== 'tug') near(k.y0 + d.lift * (k.y1 - k.y0), a.y, .85, `${type} ${kind} height`);
}

/* crowd: 1 draw call, friendly faces facing +x, all roles/accessories exercised */
const crowd = M.createCrowd(THREE, { max: 30 }), crowdCalls = callsOf(crowd.group);
assert.equal(crowdCalls, 1, 'crowd must stay 1 draw call');
for (let i = 0; i < 24; i++) crowd.set(i, i, 0, 0, 0, (i * .13) % 1, i === 22 ? M.WORKER : i === 23 ? M.CREW : '#4f7fbf');
crowd.commit(24);
const cm = crowd.group.children[0], cg = cm.geometry, who = cg.attributes.who, extra = cg.attributes.extra;
for (let i = 0; i < cg.attributes.position.count; i++) assert.ok(Number.isFinite(cg.attributes.position.getX(i) + cg.attributes.position.getY(i) + cg.attributes.position.getZ(i)), 'crowd finite');
const roles = new Set(), hats = new Set(), bags = new Set(), chairs = new Set();
for (let i = 0; i < 24; i++) { roles.add(who.getY(i)); bags.add(who.getZ(i)); hats.add(extra.getX(i)); chairs.add(extra.getY(i)); }
assert.ok(roles.has(0) && roles.has(1) && roles.has(2), 'crowd roles: pax, worker, crew');
assert.ok(hats.has(0) && hats.has(1) && hats.has(2) && hats.has(3) && hats.has(4), 'crowd hats: hair, cap, beanie, helmet, crewCap');
assert.ok(bags.has(0) && bags.has(1) && bags.has(2), 'crowd bags: none, trolley, backpack');
assert.ok(chairs.has(0) && chairs.has(1), 'crowd wheelchair user present');
crowd.dispose();

console.log('Planes (near tris / calls | far tris / calls):');
for (const r of planeRows) console.log(`  ${r.type.padEnd(10)} ${String(r.nearTris).padStart(5)} / ${r.nearCalls} | ${String(r.farTris).padStart(4)} / ${r.farCalls}`);
console.log('Vehicles (tris / calls):');
for (const r of vehRows) console.log(`  ${r.kind.padEnd(10)} ${String(r.tris).padStart(5)} / ${r.calls}`);
console.log(`Crowd: ${crowd.stats.tris} tris/person / ${crowdCalls} call`);
console.log('models ok');
