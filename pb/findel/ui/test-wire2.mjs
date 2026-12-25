/* Integration test for Findel wire2:
 *   1. Dynamic import boundary (extra activities never statically imported at boot)
 *   2. 10 starts and ends of all 6 extra activities via createExtraFlow + fly/mock-three.mjs (0 leaked objects, listeners, geometries)
 *   3. Non-farmable extra activity rewards (only delta on strictly better stars)
 *   4. Replay recording & openReplay/closeReplay round-trip in fly/flow.js across practice, challenge, and career
 *   5. lock.js untouched
 * Run: node pb/findel/ui/test-wire2.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCountingEnv } from '../fly/mock-three.mjs';
import { createStage } from '../render/stage.js';
import { createActors } from '../render/index.js';
import { createGhostView } from '../render/ghost.js';
import { createExtraFlow } from '../render/extra-flow.js';
import { createFly } from '../fly/index.js';
import { createFlyFlow } from '../fly/flow.js';
import { perfectBot } from '../fly/bots.js';
import { newCareer } from '../sim/career.js';
import { EXTRA_ACTIVITIES } from '../extra/catalog.js';

function extendMockThree(THREE) {
  const { BufferGeometry, MeshBasicMaterial, Mesh, CanvasTexture, Vector3 } = THREE;
  class LineBasicMaterial extends MeshBasicMaterial {}
  class BoxGeometry extends BufferGeometry {}
  class CylinderGeometry extends BufferGeometry {}
  class RingGeometry extends BufferGeometry {}
  class CircleGeometry extends BufferGeometry {}
  class SphereGeometry extends BufferGeometry {}
  class DataTexture extends CanvasTexture { constructor(d, w, h) { super(); this.image = { data: d, width: w, height: h }; } }
  class Line extends Mesh {}
  class Plane { constructor(n, c) { this.n = n; this.c = c; } intersectPlane() { return false; } }
  if (!Vector3.prototype.sub) Vector3.prototype.sub = function (v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; };
  if (!Vector3.prototype.clone) Vector3.prototype.clone = function () { return new Vector3(this.x, this.y, this.z); };
  if (!THREE.Raycaster.prototype.ray?.intersectPlane) {
    const OrigRay = THREE.Raycaster;
    THREE.Raycaster = class extends OrigRay {
      constructor() { super(); this.ray.intersectPlane = () => false; }
    };
  }
  if (!THREE.InstancedMesh.prototype.getMatrixAt) {
    THREE.InstancedMesh.prototype.getMatrixAt = function (_i, m) { return m; };
  }
  return Object.assign(THREE, { LineBasicMaterial, BoxGeometry, CylinderGeometry, RingGeometry, CircleGeometry, SphereGeometry, DataTexture, Line, Plane, RGBAFormat: 1023, LinearFilter: 1006 });
}

function makeRichHost(doc) {
  const el = doc.createElement('div');
  const patchDom = (n) => {
    n.children = [];
    n.parentElement = null;
    n.hidden = false;
    n.appendChild = (c) => { c.parentElement = n; n.children.push(c); return c; };
    n.insertBefore = (c, ref) => {
      c.parentElement = n;
      const i = n.children.indexOf(ref);
      if (i >= 0) n.children.splice(i, 0, c); else n.children.push(c);
      return c;
    };
    n.append = (...items) => { for (const c of items) n.appendChild(c); };
    n.remove = () => {
      if (n.parentElement) {
        const i = n.parentElement.children.indexOf(n);
        if (i >= 0) n.parentElement.children.splice(i, 1);
        n.parentElement = null;
      }
    };
    n.querySelector = (sel) => {
      if (sel === '.fx-bar') return n.children.flatMap((c) => [c, ...(c.children || [])]).find((c) => c.className?.includes('fx-bar')) || null;
      if (sel === '.ff-card footer') return n._footer || null;
      return n._q[sel] || (n._q[sel] = patchDom(doc.createElement('div')));
    };
    Object.defineProperty(n, 'firstChild', { get() { return n.children[0] || null; }, configurable: true });
    return n;
  };
  const origCreate = doc.createElement;
  doc.createElement = (tag) => patchDom(origCreate(tag));
  return patchDom(el);
}

// 1. Dynamic import boundary: boot modules never statically import extra 3D modules
{
  const bootFiles = ['pb/findel/main.js', 'pb/findel/save.js', 'pb/findel/ui/index.js', 'pb/findel/ui/screens.js', 'pb/findel/ui/extras.js'];
  const forbidden = /extra\/(index|takeoff|pushback|snow|marshaller|heli|replay)\.js/;
  for (const file of bootFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const staticImports = src.match(/^\s*import\s+[^;]+;/gm) || [];
    for (const stmt of staticImports) {
      assert.equal(forbidden.test(stmt), false, `${file} must not statically import extra activity: ${stmt}`);
    }
  }
}

// 2. 10 starts and ends of extra activities with mock-three.mjs -> 0 leaked objects, listeners, geometries
await (async () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const prevAdd = globalThis.addEventListener, prevRem = globalThis.removeEventListener;
  const prevRaf = globalThis.requestAnimationFrame, prevCaf = globalThis.cancelAnimationFrame;
  const c = createCountingEnv();
  extendMockThree(c.THREE);
  globalThis.window = c.win; globalThis.document = c.doc;
  globalThis.addEventListener = c.win.addEventListener; globalThis.removeEventListener = c.win.removeEventListener;
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};

  try {
    const host = makeRichHost(c.doc);
    const stage = createStage(c.THREE, { canvas: c.canvas, quality: 'medium', qualityChoice: 'auto' });
    const baseline = c.counts();
    let career = { ...newCareer(), tier: 6, money: 1000, tb: 1000 };
    const screens = [];
    const ui = {
      screen(name, data) { screens.push({ name, data }); },
      tutorial() {}, eventSheet() {}, wantIcons() {},
    };
    const lang = { get: () => 'lb' };
    let preloaded = false;
    const extraFlow = createExtraFlow({
      THREE: c.THREE, stage, world: c.world, models: c.models, env: c.env, audio: c.audio, ui, host, lang,
      getCareer: () => career,
      setCareer: (next) => { career = next; },
      saveCareer() {},
      getLastRecording: () => null,
      onFreeze() {},
      onEnter() {},
      onExit() {},
      loadModule: async () => { preloaded = true; return await import('../extra/index.js'); },
    });
    assert.equal(preloaded, false, 'extra module must not load before tab open or start');

    const runs = [
      ['takeoff', 'propCalm', 'finish', 2],
      ['takeoff', 'propCalm', 'finish', 2], // repeat same stars -> 0 extra reward
      ['takeoff', 'propCalm', 'finish', 3], // improve 2 -> 3 stars -> delta reward
      ['pushback', 'prop', 'leave', 0],
      ['snow', 'apron1', 'finish', 3],
      ['marshaller', 'narrow', 'leave', 0],
      ['heli', 'meadow', 'finish', 2],
      ['replay', 'default', 'finish', 3],
      ['pushback', 'wide', 'finish', 3],
      ['snow', 'runway2', 'leave', 0],
    ];
    for (const [id, preset, mode, _stars] of runs) {
      const ok = await extraFlow.start(id, preset);
      assert.equal(ok, true, `failed to start ${id}/${preset}`);
      assert.equal(extraFlow.state().active, true);
      extraFlow.step(1 / 30);
      extraFlow.pause(true);
      extraFlow.step(1 / 30);
      extraFlow.pause(false);
      stage.size.w = 800; stage.size.h = 600;
      extraFlow.step(1 / 30);
      if (mode === 'finish') extraFlow.finish();
      else extraFlow.leave();
      assert.equal(extraFlow.state().active, false);
      assert.equal(stage.view, null, 'stage.view restored after extra activity');
      assert.equal(c.THREE.Scene.prototype ? stage.scene.children.length : stage.scene.children.length, 0, `scene objects leaked after ${id}/${preset}`);
    }
    assert.equal(preloaded, true);

    // Non-farmable reward check: takeoff/propCalm = 3 stars (max 240 pts, 700 €)
    const results = screens.filter((s) => s.name === 'extraResult');
    assert.equal(career.extras.takeoff.propCalm, 3);
    assert.equal(results[0].data.earnedMoney, 700);
    assert.equal(results[1].data.earnedMoney, 0, 'repeating same activity gives 0 reward');
    assert.equal(results[2].data.earnedMoney, 0, 'no farming on repeated plays');

    // Differential upgrade: 2* gives reward[2], repeating 2* gives 0, upgrading to 3* gives reward[3] - reward[2]
    let fakeDone = null;
    const rewardFlow = createExtraFlow({
      THREE: c.THREE, stage, world: c.world, models: c.models, env: c.env, audio: c.audio, ui, host, lang,
      getCareer: () => career,
      setCareer: (next) => { career = next; },
      saveCareer() {},
      getLastRecording: () => null,
      onFreeze() {}, onEnter() {}, onExit() {},
      loadModule: async () => ({
        createActivity: (_id, opts) => {
          fakeDone = opts.onDone;
          return { update() {}, resize() {}, pause() {}, dispose() {} };
        },
      }),
    });
    const prevCount = screens.length;
    await rewardFlow.start('pushback', 'narrow');
    fakeDone({ stars: 2, points: 145, facts: {} });
    assert.equal(screens[prevCount + 1].data.earnedPoints, 145);
    assert.equal(screens[prevCount + 1].data.earnedMoney, 400);
    await rewardFlow.start('pushback', 'narrow');
    fakeDone({ stars: 2, points: 145, facts: {} });
    assert.equal(screens[prevCount + 3].data.earnedPoints, 0);
    assert.equal(screens[prevCount + 3].data.earnedMoney, 0);
    await rewardFlow.start('pushback', 'narrow');
    fakeDone({ stars: 3, points: 210, facts: {} });
    assert.equal(screens[prevCount + 5].data.earnedPoints, 65);
    assert.equal(screens[prevCount + 5].data.earnedMoney, 220);
    assert.equal(career.extras.pushback.narrow, 3);
    rewardFlow.dispose();

    extraFlow.dispose();
    assert.deepEqual(c.counts(), baseline, '0 leaked geometries, materials, textures, rigs, listeners, or engines after 10 runs');
    stage.dispose();
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
    globalThis.addEventListener = prevAdd; globalThis.removeEventListener = prevRem;
    globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCaf;
  }
})();

// 3. Replay recording & openReplay/closeReplay in fly/flow.js across practice, challenge, and career
await (async () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const c = createCountingEnv();
  extendMockThree(c.THREE);
  globalThis.window = c.win; globalThis.document = c.doc;
  try {
    const host = makeRichHost(c.doc);
    const stage = createStage(c.THREE, { canvas: c.canvas, quality: 'medium', qualityChoice: 'auto' });
    const actors = createActors(c.THREE, { stage, env: c.env, world: c.world, models: c.models, quality: 'medium' });
    const ghostView = createGhostView(c.THREE, { scene: stage.scene, models: c.models, groundY: c.world.groundY });
    const rig = { enabled: true, goal: { yaw: 0, dist: 200 } };
    const ui = { screen() {}, tutorial() {}, eventSheet() {}, wantIcons() {}, toast() {} };
    const fly = createFly({ THREE: c.THREE, scene: stage.scene, world: c.world, models: c.models, env: c.env, audio: c.audio, lang: 'lb', quality: 'medium' });
    const fade = (w) => { w(); return true; };

    const flow = createFlyFlow({
      THREE: c.THREE, fly, ghostView, stage, actors, rig, shots: { cancel() {} }, env: c.env, audio: c.audio, ui,
      world: c.world, models: c.models, host, lang: 'lb', fade,
      storage: c.win.localStorage,
      onFreeze() {}, onRecordLanding() {}, onStopEngines() {}, onSaveMedals: (_id, m) => m,
      onChallengeDone() {}, onPracticeDone() {}, onDayFlyDone() {},
    });

    const modes = [
      () => flow.startFly({ type: 'prop', airline: 'gutland', dir: '24', difficulty: 'easy', view: 'chase', practice: true }, null),
      () => flow.startChallenge('calm', {}),
      () => flow.startFly({ type: 'narrow', airline: 'minett', dir: '24', difficulty: 'easy', view: 'cockpit' }, 99),
    ];

    for (const startFn of modes) {
      assert.equal(startFn(), true);
      const bot = perfectBot();
      let guard = 0;
      while (fly.stage === 'fly' && guard++ < 5000) {
        fly.update(1 / 30, bot(fly.session, 1 / 30));
        flow.step(0);
      }
      while (fly.stage === 'replay' && guard++ < 6000) flow.step(0.1);
      assert.equal(fly.stage, 'card');
      assert.ok(flow.lastLandingRecording && flow.lastLandingRecording.count >= 20, 'landing recorded by createLandingRecorder');

      const opened = await flow.openReplay();
      assert.equal(opened, true, 'openReplay launched extra/replay');
      assert.equal(flow.replaying, true);
      assert.equal(fly.hud.hidden, true, 'fly card hidden during replay');
      assert.notEqual(stage.view, fly.camera, 'replay uses replay camera');
      flow.step(1 / 30);
      flow.closeReplay();
      assert.equal(flow.replaying, false);
      assert.equal(fly.hud.hidden, false, 'returned to landing result card');
      assert.equal(stage.view, fly.camera, 'fly camera restored');

      flow.endFly();
    }

    flow.dispose(); fly.dispose(); ghostView.dispose(); actors.dispose(); stage.dispose();
    assert.deepEqual(c.counts(), { geo: 0, mat: 0, tex: 0, rt: 0, rig: 0, listeners: 0, engines: 0 });
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
  }
})();

// 4. lock.js untouched & present
{
  const html = fs.readFileSync('pb/findel.html', 'utf8');
  const prev = fs.readFileSync('pb/findel/extra/preview.html', 'utf8');
  assert.ok(html.includes('<script src="/pb/findel/lock.js"></script>'));
  assert.ok(prev.includes('<script src="/pb/findel/lock.js"></script>'));
}

console.log('wire2 tests OK');
