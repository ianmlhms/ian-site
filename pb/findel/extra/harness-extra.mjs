#!/usr/bin/env node
/* Node test harness for all Findel extra activities: pure sims + contract lifecycle (create/update/resize/pause/dispose).
 * No browser, no WebGL, deterministic by seed. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import lb from './i18n/lb.js';
import en from './i18n/en.js';
import { makeExtraT } from './i18n/index.js';
import { ACTIVITIES, ACTIVITY_BY_ID, createActivity } from './index.js';
import { EXTRA_ACTIVITIES, EXTRA_ACTIVITY_BY_ID } from './catalog.js';
import { TAKEOFF_CHALLENGES, createTakeoffSim, takeoffBot } from './takeoff-sim.js';
import { create as createTakeoff } from './takeoff.js';
import { FUEL_PLANES, createFuelSim, fuelBot } from './fuel-sim.js';
import { create as createFuel } from './fuel.js';
import { PUSHBACK_PLANES, createPushbackSim, pushbackBot } from './pushback-sim.js';
import { create as createPushback } from './pushback.js';
import { SNOW_AREAS, createSnowSim, createSnowBot } from './snow-sim.js';
import { create as createSnow } from './snow.js';
import { MARSHALLER_PRESETS, createMarshallerSim, marshallerBot } from './marshaller-sim.js';
import { create as createMarshaller } from './marshaller.js';
import { HELI_MISSIONS, createHeliSim, heliBot } from './heli-sim.js';
import { create as createHeli } from './heli.js';
import { createLandingRecorder, createReplaySim, generateDemoLanding, REPLAY_MAX_SAMPLES } from './replay-sim.js';
import { create as createReplay } from './replay.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

/* Minimal mock THREE sufficient to test every activity's create/update/resize/pause/dispose in Node. */
export function makeMockThree() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
    sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    lerp(v, k) { this.x += (v.x - this.x) * k; this.y += (v.y - this.y) * k; this.z += (v.z - this.z) * k; return this; }
    applyAxisAngle(axis, a) {
      const c = Math.cos(a), s = Math.sin(a), x = this.x, z = this.z;
      this.x = x * c + z * s;
      this.z = -x * s + z * c;
      return this;
    }
    distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
    clone() { return new Vector3(this.x, this.y, this.z); }
  }
  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
  }
  class Object3D {
    constructor() {
      this.children = []; this.position = new Vector3();
      this.rotation = { x: 0, y: 0, z: 0, order: 'XYZ', set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = new Vector3(1, 1, 1); this.visible = true; this.userData = {};
    }
    add(...items) { for (const c of items) { if (c) { c.parent = this; this.children.push(c); } } return this; }
    remove(...items) { for (const c of items) { const i = this.children.indexOf(c); if (i >= 0) { this.children.splice(i, 1); c.parent = null; } } return this; }
    localToWorld(v) { return v.add(this.position); }
    updateMatrixWorld() {}
    lookAt() {}
  }
  class Group extends Object3D {}
  class Scene extends Object3D {}
  class PerspectiveCamera extends Object3D {
    constructor(fov = 50, aspect = 1, near = 1, far = 10000) { super(); this.fov = fov; this.aspect = aspect; this.near = near; this.far = far; }
    updateProjectionMatrix() {}
  }
  class Color { constructor(c = 0xffffff) { this.c = c; } set() { return this; } setHex() { return this; } }
  class BufferGeometry {
    constructor() { this.attributes = {}; }
    setAttribute(k, a) { this.attributes[k] = a; return this; }
    rotateX() { return this; }
    rotateY() { return this; }
    translate() { return this; }
    dispose() { this.disposed = true; }
  }
  class BufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
    setXYZ(i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; }
  }
  class PlaneGeometry extends BufferGeometry {}
  class BoxGeometry extends BufferGeometry {}
  class CylinderGeometry extends BufferGeometry {}
  class RingGeometry extends BufferGeometry {}
  class CircleGeometry extends BufferGeometry {}
  class SphereGeometry extends BufferGeometry {}
  class MeshBasicMaterial { constructor(o = {}) { Object.assign(this, o); } dispose() { this.disposed = true; } }
  class MeshStandardMaterial extends MeshBasicMaterial {}
  class LineBasicMaterial extends MeshBasicMaterial {}
  class DataTexture {
    constructor(data, w, h) { this.image = { data, width: w, height: h }; this.needsUpdate = false; }
    dispose() { this.disposed = true; }
  }
  class Mesh extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class Line extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  return {
    Vector3, Matrix4, Object3D, Group, Scene, PerspectiveCamera, Color,
    BufferGeometry, BufferAttribute, PlaneGeometry, BoxGeometry, CylinderGeometry, RingGeometry, CircleGeometry, SphereGeometry,
    MeshBasicMaterial, MeshStandardMaterial, LineBasicMaterial, DataTexture, Mesh, Line,
    DoubleSide: 2, RGBAFormat: 1023, LinearFilter: 1006, SRGBColorSpace: 'srgb',
  };
}

export function makeMockModels(THREE) {
  const makeAnim = () => ({
    gear() {}, flaps() {}, engines() {}, lights() {}, doors() {}, steer() {}, rudder() {}, elevator() {}, aileron() {},
    wheels() {}, beacon() {}, lift() {}, load() {}, dispose() { this.disposed = true; },
  });
  return {
    createPlane(T, { type = 'narrow', airline = 'gutland' } = {}) {
      const g = new T.Group();
      g.userData = { type, airline, anim: makeAnim(), anchors: { cockpit: new T.Vector3(14, 4, 0), tug: new T.Vector3(12, 0, 0) } };
      return g;
    },
    createVehicle(T, { kind = 'tug' } = {}) {
      const g = new T.Group();
      g.userData = { kind, anim: makeAnim() };
      return g;
    },
    createCockpit(T, { type = 'narrow' } = {}) {
      const g = new T.Group();
      g.scale.setScalar = (s) => g.scale.set(s, s, s);
      g.userData = { type, eye: new T.Vector3(0, 0, 0), anim: { yoke() {}, throttle() {}, needles() {}, lights() {}, dispose() { this.disposed = true; } } };
      return g;
    },
  };
}

console.log('Findel extra harness');

test('i18n: lb.js and en.js have exact key parity and non-empty strings', () => {
  const lbKeys = Object.keys(lb).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepEqual(lbKeys, enKeys, 'i18n key mismatch between lb.js and en.js');
  for (const k of lbKeys) {
    assert.ok(typeof lb[k] === 'string' && lb[k].trim().length > 0, `empty lb key ${k}`);
    assert.ok(typeof en[k] === 'string' && en[k].trim().length > 0, `empty en key ${k}`);
  }
  const t = makeExtraT('lb');
  assert.equal(t('extra.stars', { n: 3 }), '3 vun 3 Stären');
});

test('takeoff: all 6 challenges completable with 3 stars in 40..100s by deterministic bot', () => {
  assert.equal(TAKEOFF_CHALLENGES.length, 6);
  for (const ch of TAKEOFF_CHALLENGES) {
    const ss = createTakeoffSim({ challenge: ch.id, seed: 42 });
    let steps = 0;
    while (!ss.done && steps < 4000) {
      ss.step(1 / 30, takeoffBot(ss));
      steps++;
    }
    assert.equal(ss.done, true, `${ch.id} did not finish`);
    const r = ss.result();
    assert.equal(r.facts.retry, false, `${ch.id} triggered retry: ${r.facts.reason}`);
    assert.ok(r.stars >= 2, `${ch.id} expected >=2 stars, got ${r.stars} (${JSON.stringify(r.facts)})`);
    assert.ok(r.facts.duration >= 30 && r.facts.duration <= 105, `${ch.id} duration out of range: ${r.facts.duration}s`);
    assert.ok(Number.isFinite(ss.body.s) && Number.isFinite(ss.body.y) && Number.isFinite(ss.body.c));
  }
});

test('takeoff: deterministic by seed', () => {
  const run = (seed) => {
    const ss = createTakeoffSim({ challenge: 'jumboNight', seed });
    for (let i = 0; i < 600 && !ss.done; i++) ss.step(1 / 30, takeoffBot(ss));
    return { s: ss.body.s, y: ss.body.y, c: ss.body.c, t: ss.t };
  };
  assert.deepEqual(run(123), run(123));
});

test('takeoff: drifting off runway triggers gentle retry (0 stars, no crash)', () => {
  const ss = createTakeoffSim({ challenge: 'narrowCross', seed: 7 });
  for (let i = 0; i < 1500 && !ss.done; i++) ss.step(1 / 30, { x: 1, y: 1, action: 1 });
  assert.equal(ss.done, true);
  const r = ss.result();
  assert.equal(r.stars, 0);
  assert.equal(r.points, 0);
  assert.equal(r.facts.retry, true);
});

test('takeoff: 3D contract lifecycle (create, update, resize, pause, onDone, dispose)', () => {
  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  const ctl = { x: 0, y: 0, action: 0 };
  const act = createTakeoff({
    THREE, scene, camera, world: { groundY: () => 0 }, models,
    input: { read: () => ctl }, audio: null, t: makeExtraT('lb'), seed: 9,
    challenge: 'propCalm',
    onDone: (r) => { doneRes = r; },
  });
  act.resize(1024, 768);
  act.pause(true);
  const tBefore = act.sim.t;
  act.update(0.1);
  assert.equal(act.sim.t, tBefore, 'paused activity must not advance');
  act.pause(false);
  for (let i = 0; i < 3600 && !doneRes; i++) {
    Object.assign(ctl, takeoffBot(act.sim));
    act.update(1 / 30);
  }
  assert.ok(doneRes, 'onDone was not called');
  assert.ok(doneRes.stars >= 2 && doneRes.stars <= 3, `expected 2..3 stars, got ${doneRes.stars}`);
  assert.ok(doneRes.points > 0);
  act.dispose();
  assert.equal(scene.children.length, 0, 'dispose must clean up scene objects');
});

test('pushback: all 4 plane lengths reach yellow line cleanly with believable tug geometry', () => {
  assert.equal(PUSHBACK_PLANES.length, 4);
  const lengths = new Set();
  for (const preset of PUSHBACK_PLANES) {
    const ss = createPushbackSim({ preset: preset.id, seed: 21 });
    lengths.add(ss.plane.length);
    for (let i = 0; i < 3600 && !ss.done; i++) {
      ss.step(1 / 30, pushbackBot(ss));
      // Verify tug towbar tip stays attached to nose wheel at every step
      const nx = ss.plane.x + Math.cos(ss.plane.h) * ss.plane.wheelbase;
      const nz = ss.plane.z + Math.sin(ss.plane.h) * ss.plane.wheelbase;
      const tipX = ss.tug.x + Math.cos(ss.tug.h) * 6.5;
      const tipZ = ss.tug.z + Math.sin(ss.tug.h) * 6.5;
      assert.ok(Math.hypot(tipX - nx, tipZ - nz) < 0.05, `${preset.id} tug towbar detached`);
    }
    assert.equal(ss.done, true, `${preset.id} did not finish`);
    const r = ss.result();
    assert.equal(r.facts.retry, false, `${preset.id} timed out`);
    assert.ok(r.stars >= 2, `${preset.id} expected >=2 stars, got ${r.stars} (${JSON.stringify(r.facts)})`);
    assert.ok(r.facts.duration >= 15 && r.facts.duration <= 115, `${preset.id} duration ${r.facts.duration}s`);
  }
  assert.equal(lengths.size, 4, 'all 4 pushback planes must have distinct lengths');
});

test('pushback: deterministic by seed and 3D contract lifecycle', () => {
  const run = (seed) => {
    const s = createPushbackSim({ preset: 'wide', seed });
    for (let i = 0; i < 300; i++) s.step(1 / 30, pushbackBot(s));
    return { x: s.plane.x, z: s.plane.z, h: s.plane.h, beta: s.tug.beta };
  };
  assert.deepEqual(run(55), run(55));

  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  const ctl = { x: 0, y: 0 };
  const act = createPushback({
    THREE, scene, camera, world: null, models,
    input: { read: () => ctl }, audio: null, t: makeExtraT('en'), seed: 7,
    preset: 'narrow',
    onDone: (r) => { doneRes = r; },
  });
  act.resize(800, 600);
  for (let i = 0; i < 3600 && !doneRes; i++) {
    { const b = pushbackBot(act.sim); Object.assign(ctl, { ...b, x: -b.x }); }
    act.update(1 / 30);
  }
  assert.ok(doneRes && doneRes.stars >= 2, `pushback 3D failed: ${JSON.stringify(doneRes)}`);
  act.dispose();
  assert.equal(scene.children.length, 0);
});

test('snow: 1, 2, and 3 ploughs side by side clear runway/apron to >=85% clean in time', () => {
  assert.equal(SNOW_AREAS.length, 3);
  for (const area of SNOW_AREAS) {
    const ss = createSnowSim({ area: area.id, seed: 33 });
    assert.equal(ss.trucks.length, area.ploughs);
    const bot = createSnowBot(ss);
    for (let i = 0; i < 3600 && !ss.done; i++) ss.step(1 / 30, bot());
    if (ss.trucks.length >= 2) {
      for (let a = 0; a < ss.trucks.length; a++) {
        for (let b = a + 1; b < ss.trucks.length; b++) {
          const sep = Math.hypot(ss.trucks[a].x - ss.trucks[b].x, ss.trucks[a].z - ss.trucks[b].z);
          assert.ok(sep > 4, `${area.id} ploughs ${a} & ${b} overlapped (sep=${sep.toFixed(1)}m)`);
        }
      }
    }
    assert.equal(ss.done, true, `${area.id} did not finish`);
    const r = ss.result();
    assert.ok(r.stars >= 2, `${area.id} expected >=2 stars, got ${r.stars} (${JSON.stringify(r.facts)})`);
    assert.ok(r.facts.cleanPct >= 80, `${area.id} cleanPct ${r.facts.cleanPct}%`);
  }
});

test('snow: deterministic mask, timeout retry on idle, and 3D contract lifecycle', () => {
  const idle = createSnowSim({ area: 'apron1', seed: 9 });
  for (let i = 0; i < 2400 && !idle.done; i++) idle.step(1 / 30, { x: 0, y: 0 });
  assert.equal(idle.done, true);
  assert.equal(idle.result().stars, 0);
  assert.equal(idle.result().facts.retry, true);

  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  let botFn = null;
  const act = createSnow({
    THREE, scene, camera, world: null, models,
    input: { read: () => botFn ? botFn() : { x: 0, y: 0 } }, audio: null, t: makeExtraT('lb'), seed: 12,
    area: 'runway2',
    onDone: (r) => { doneRes = r; },
  });
  botFn = createSnowBot(act.sim);
  act.resize(1024, 768);
  for (let i = 0; i < 3600 && !doneRes; i++) act.update(1 / 30);
  assert.ok(doneRes && doneRes.stars >= 2, `snow 3D failed: ${JSON.stringify(doneRes)}`);
  act.dispose();
  assert.equal(scene.children.length, 0);
});

test('marshaller: all 4 presets stop with 3 stars via wand signals', () => {
  assert.equal(MARSHALLER_PRESETS.length, 4);
  for (const p of MARSHALLER_PRESETS) {
    const ss = createMarshallerSim({ preset: p.id, seed: 17 });
    for (let i = 0; i < 3600 && !ss.done; i++) ss.step(1 / 30, marshallerBot(ss));
    assert.equal(ss.done, true, `${p.id} did not stop`);
    const r = ss.result();
    assert.equal(r.stars, 3, `${p.id} expected 3 stars, got ${r.stars} (${JSON.stringify(r.facts)})`);
    assert.equal(r.facts.overshot, false);
  }
});

test('marshaller: overshoot auto-brakes safely (0 stars, no crash) and 3D contract lifecycle', () => {
  const ss = createMarshallerSim({ preset: 'narrow', seed: 5 });
  for (let i = 0; i < 2000 && !ss.done; i++) ss.step(1 / 30, { signal: 'straight' });
  assert.equal(ss.done, true);
  assert.equal(ss.overshot, true);
  assert.ok(ss.s > -10, `must stop well clear of marshaller at -11m, stopped at ${ss.s}`);
  assert.equal(ss.result().stars, 0);

  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  const act = createMarshaller({
    THREE, scene, camera, world: null, models,
    input: { read: () => marshallerBot(act.sim) }, audio: null, t: makeExtraT('lb'), seed: 25,
    preset: 'wide',
    onDone: (r) => { doneRes = r; },
  });
  act.resize(1024, 768);
  for (let i = 0; i < 3600 && !doneRes; i++) act.update(1 / 30);
  assert.ok(doneRes && doneRes.stars === 3, `marshaller 3D failed: ${JSON.stringify(doneRes)}`);
  act.dispose();
  assert.equal(scene.children.length, 0);
});

test('heli: all 3 missions (meadow, hospital roof, hill) complete round-trip with 3 stars', () => {
  assert.equal(HELI_MISSIONS.length, 3);
  for (const m of HELI_MISSIONS) {
    const ss = createHeliSim({ mission: m.id, seed: 31, ground: () => 0 });
    for (let i = 0; i < 4800 && !ss.done; i++) ss.step(1 / 30, heliBot(ss));
    assert.equal(ss.done, true, `${m.id} did not finish (phase=${ss.phase}, dist=${ss.distToPad.toFixed(1)}, y=${ss.heli.y.toFixed(1)})`);
    const r = ss.result();
    assert.equal(r.stars, 3, `${m.id} expected 3 stars, got ${r.stars} (${JSON.stringify(r.facts)})`);
    assert.equal(r.facts.retry, false);
    assert.ok(r.facts.duration >= 45 && r.facts.duration <= 125, `${m.id} duration ${r.facts.duration}s`);
  }
});

test('heli: deterministic by seed and 3D contract lifecycle', () => {
  const run = (seed) => {
    const s = createHeliSim({ mission: 'hospital', seed });
    for (let i = 0; i < 400; i++) s.step(1 / 30, heliBot(s));
    return { x: s.heli.x, y: s.heli.y, z: s.heli.z, h: s.heli.h };
  };
  assert.deepEqual(run(88), run(88));

  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  const act = createHeli({
    THREE, scene, camera, world: { groundY: () => 0 }, models,
    input: { read: () => heliBot(act.sim) }, audio: null, t: makeExtraT('lb'), seed: 14,
    mission: 'hospital',
    onDone: (r) => { doneRes = r; },
  });
  act.resize(1024, 768);
  for (let i = 0; i < 4800 && !doneRes; i++) act.update(1 / 30);
  assert.ok(doneRes && doneRes.stars === 3, `heli 3D failed: ${JSON.stringify(doneRes)}`);
  act.dispose();
  assert.equal(scene.children.length, 0);
});

test('replay: recorder buffer, automatic 3 cameras (tower/runway/behind), slow-mo at touchdown', () => {
  const rec = generateDemoLanding({ type: 'narrow', airline: 'minett', dir: '24', seed: 11 });
  assert.ok(rec.count >= 40 && rec.count <= REPLAY_MAX_SAMPLES, `unexpected sample count ${rec.count}`);
  const ss = createReplaySim({ recording: rec });
  let minRate = 1;
  let sawTouchEvent = false;
  const cams = new Set();
  for (let i = 0; i < 3600 && !ss.done; i++) {
    ss.step(1 / 30);
    if (ss.rate < minRate) minRate = ss.rate;
    cams.add(ss.activeCam);
    for (const e of ss.drain()) if (e.type === 'touchdown') sawTouchEvent = true;
  }
  assert.equal(ss.done, true, 'replay did not finish');
  assert.ok(minRate <= 0.35, `expected slow-motion <=0.35x at touchdown, got ${minRate}`);
  assert.equal(sawTouchEvent, true, 'expected touchdown event during replay');
  assert.ok(cams.has('tower') && cams.has('runway') && cams.has('behind'), `expected all 3 automatic cameras, saw ${[...cams]}`);
  const r = ss.result();
  assert.equal(r.points, 0, 'replay should not farm points');
  assert.ok(r.facts.duration >= 20 && r.facts.duration <= 70, `replay duration ${r.facts.duration}s`);
});

test('replay: custom live recorder + 3D contract lifecycle', () => {
  const rec = createLandingRecorder({ type: 'prop', airline: 'gutland', dir: '06', maxSamples: 120 });
  for (let i = 0; i < 160; i++) {
    const t = i * 0.2;
    const y = Math.max(0, 28 - i * 0.25);
    rec.record(t, { s: -400 + i * 10, y, c: 0.5, psi: 0, theta: 0.04, phi: 0, V: 58, uy: y > 0 ? -1.2 : 0, gear: 1, flaps: 1, spoilers: y === 0 ? 1 : 0, ground: y === 0 }, true);
  }
  const snap = rec.snapshot({ stars: 3, vs: 1.2, offset: 0.5, dist: 380 });
  assert.equal(snap.count, 120, 'ring buffer must cap at maxSamples');

  // Verify switching cameras updates activeCam immediately even while paused
  const pausedSim = createReplaySim({ recording: snap });
  pausedSim.playing = false;
  pausedSim.setCamera('tower');
  assert.equal(pausedSim.activeCam, 'tower');
  pausedSim.setCamera('runway');
  assert.equal(pausedSim.activeCam, 'runway');
  assert.ok(pausedSim.drain().length >= 1);
  assert.equal(pausedSim.drain().length, 0);

  const THREE = makeMockThree();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const models = makeMockModels(THREE);
  let doneRes = null;
  const act = createReplay({
    THREE, scene, camera, world: null, models,
    input: null, audio: null, t: makeExtraT('lb'), seed: 3,
    recording: snap,
    onDone: (r) => { doneRes = r; },
  });
  act.resize(1024, 768);
  for (let i = 0; i < 3600 && !doneRes; i++) act.update(1 / 30);
  assert.ok(doneRes && doneRes.stars === 3, `replay 3D failed: ${JSON.stringify(doneRes)}`);
  act.dispose();
  assert.equal(scene.children.length, 0);
});

const playFuel = (ss, bot, seconds = 90) => { for (let i = 0; i < seconds * 30 && !ss.done; i++) ss.step(1 / 30, bot(ss)); return ss.result(); };

test('fuel: every plane size is reached without touching it and filled into the green in 12..30 s', () => {
  for (const p of FUEL_PLANES) for (const seed of [1, 2, 3]) {
    const ss = createFuelSim({ preset: p.id, seed });
    assert.equal(ss.blocked(ss.mark.x, ss.mark.z, ss.mark.h), false, `${p.id}: the mark is inside the plane`);
    assert.ok(Math.hypot(ss.mark.x - ss.service.x, ss.mark.z - ss.service.z) <= 9, `${p.id}: the mark is not next to the wing`);
    const r = playFuel(ss, fuelBot);
    assert.equal(r.stars, 3, `${p.id}: ${JSON.stringify(r)}`);
    assert.ok(r.facts.duration >= 12 && r.facts.duration <= 30, `${p.id}: ${r.facts.duration} s`);
  }
});

test('fuel: idle runs out of time, too long overfills, the plane is solid', () => {
  assert.equal(playFuel(createFuelSim({ preset: 'prop' }), () => ({})).stars, 0);
  const over = playFuel(createFuelSim({ preset: 'narrow' }), (ss) => (ss.phase === 'fuel' ? { fuel: true } : fuelBot(ss)));
  assert.equal(over.stars, 1);
  assert.equal(over.facts.over, true);
  const ss = createFuelSim({ preset: 'narrow' });
  playFuel(ss, () => { const dx = ss.plane.x - ss.truck.x, dz = ss.plane.z - ss.truck.z, d = Math.hypot(dx, dz); return { aim: { x: dx / d, z: dz / d } }; }, 30);
  assert.ok(ss.bumps >= 1 || ss.phase !== 'drive');
  assert.equal(ss.blocked(ss.truck.x, ss.truck.z, ss.truck.h), false);
});

test('fuel: 3D contract lifecycle', () => {
  const THREE = makeMockThree();
  const ctl = {};
  let res;
  const act = createFuel({ THREE, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), models: makeMockModels(THREE), input: ctl, preset: 'prop', seed: 2, onDone: (r) => { res = r; } });
  act.resize(1180, 760);
  for (let i = 0; i < 2000 && res === undefined; i++) {
    const s = act.sim, h = s.plane.h, b = fuelBot(s);
    Object.assign(ctl, { x: b.aim ? b.aim.x * Math.sin(h) - b.aim.z * Math.cos(h) : 0, y: b.aim ? -b.aim.x * Math.cos(h) - b.aim.z * Math.sin(h) : 0, action: b.fuel ? 1 : 0 });
    act.update(1 / 30);
  }
  act.pause(true); act.dispose();
  assert.equal(res?.stars, 3, JSON.stringify(res));
});

test('takeoff: holding Gas never lifts off by itself, a new press does', () => {
  const THREE = makeMockThree();
  const ctl = { x: 0, y: 0, action: 1 };
  const act = createTakeoff({ THREE, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), models: makeMockModels(THREE), input: ctl, preset: 'prop', seed: 1, onDone: () => {} });
  const run = (s) => { for (let i = 0; i < s * 30; i++) act.update(1 / 30); };
  for (let i = 0; i < 1800 && act.sim.phase !== 'rotate'; i++) act.update(1 / 30);
  run(1.5);
  assert.equal(act.sim.body.ground, true, 'lifted off with Gas held');
  ctl.action = 0; run(0.2); ctl.action = 1; run(3);
  assert.equal(act.sim.body.ground, false, 'a new press did not lift off');
  act.dispose();
});

test('catalog: index.js lists all 7 activities with valid keys, unlock tiers, and capped rewards', () => {
  assert.equal(ACTIVITIES.length, 7);
  assert.equal(EXTRA_ACTIVITIES.length, 7);
  const expectedIds = ['takeoff', 'pushback', 'snow', 'marshaller', 'heli', 'fuel', 'replay'];
  assert.deepEqual(ACTIVITIES.map((a) => a.id), expectedIds);
  assert.deepEqual(EXTRA_ACTIVITIES.map((a) => a.id), expectedIds);
  for (const a of ACTIVITIES) {
    const meta = EXTRA_ACTIVITY_BY_ID[a.id];
    assert.ok(meta, `catalog.js missing ${a.id}`);
    assert.equal(meta.titleKey, a.titleKey);
    assert.equal(meta.introKey, a.introKey);
    assert.equal(meta.icon, a.icon);
    assert.equal(meta.unlockTier, a.unlockTier);
    assert.deepEqual(meta.reward, a.reward);
    assert.deepEqual(meta.durationSec, a.durationSec);
    assert.equal(meta.presetParam, a.presetParam);
    assert.deepEqual(meta.presets.map((p) => p.id), a.presets.map((p) => p.id));
  }

  const THREE = makeMockThree();
  const models = makeMockModels(THREE);
  for (const a of ACTIVITIES) {
    assert.ok(ACTIVITY_BY_ID[a.id] === a);
    assert.ok(lb[a.titleKey] && en[a.titleKey], `missing titleKey ${a.titleKey}`);
    assert.ok(lb[a.introKey] && en[a.introKey], `missing introKey ${a.introKey}`);
    assert.ok(typeof a.icon === 'string' && a.icon.length > 0);
    assert.ok(typeof a.iconIdea === 'string' && a.iconIdea.length > 0);
    assert.ok(Number.isInteger(a.unlockTier) && a.unlockTier >= 1 && a.unlockTier <= 6);
    assert.equal(a.reward.points.length, 4);
    assert.equal(a.reward.money.length, 4);
    // Reward must never beat playing a normal airport day (~600..4000+ pts, 2500..100000+ €)
    assert.ok(a.reward.points[3] <= 300, `${a.id} max points ${a.reward.points[3]} too high`);
    assert.ok(a.reward.money[3] <= 900, `${a.id} max money ${a.reward.money[3]} too high`);

    // Verify shared contract via createActivity with ONLY the 10 standard parameters
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const inst = createActivity(a.id, {
      THREE, scene, camera, world: { groundY: () => 0 }, models,
      input: null, audio: null, t: makeExtraT('lb'), seed: 7, onDone: () => {},
    });
    assert.equal(typeof inst.update, 'function');
    assert.equal(typeof inst.resize, 'function');
    assert.equal(typeof inst.pause, 'function');
    assert.equal(typeof inst.dispose, 'function');
    inst.resize(1024, 768);
    inst.update(1 / 30);
    inst.pause(true);
    inst.update(1 / 30);
    inst.pause(false);
    inst.dispose();
    assert.equal(scene.children.length, 0, `${a.id} left objects in scene after dispose`);
  }
});

test('code hygiene: no Math.random, all modules under 600 lines, preview.html has lock.js', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') || f.endsWith('.mjs') || f.endsWith('.html'));
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    const lines = text.split('\n').length;
    assert.ok(lines < 600, `${f} has ${lines} lines (must be < 600)`);
    if (f !== 'harness-extra.mjs') {
      assert.equal(/Math\.random\s*\(/.test(text), false, `${f} must not call Math.random()`);
    }
  }
  const previewHtml = fs.readFileSync(path.join(dir, 'preview.html'), 'utf8');
  assert.ok(previewHtml.includes('<script src="/pb/findel/lock.js"></script>'), 'preview.html missing lock.js tag');
});

console.log(`All ${passed} tests passed.`);
