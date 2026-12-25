/* Findel smooth2 node test suite:
 *   1. Adaptive iPad quality scaler (render/scaler.js)
 *   2. Memory / disposal over 30 simulated days and 30 landings with a counting mock of THREE
 *   3. State-machine / flow edge cases (double-tap, back during fade/ghost/challenge, week after challenge, long frames)
 *   4. Ghost plane & seasonal paint maths (position, heading, height above ground, visibility)
 *   5. Camera safety (gentle follow, ground & building clearance, reduced motion, immediate touch priority)
 * Run: node pb/findel/fly/test-smooth2.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createScaler, resolveProfile, STEPS } from '../render/scaler.js';
import { createStage } from '../render/stage.js';
import { createActors } from '../render/index.js';
import { createGhostView } from '../render/ghost.js';
import { createRig } from '../render/camera.js';
import { createBuildingClearance, HERO_BOXES } from '../render/buildings.js';
import { createShots } from '../render/shots.js';
import { createPlanes } from '../render/planes.js';
import { applyQualityProfile, createEngineAudio, flyOut } from '../render/shell-aux.js';
import { createFly } from './index.js';
import { createFlyFlow } from './flow.js';
import { createGhostRecorder, loadGhost } from './ghost.js';
import { createFrame } from './frame.js';
import { createView } from './view.js';
import { createSession } from './session.js';
import { CHALLENGES, challengeStart } from './challenges.js';
import { perfectBot } from './bots.js';
import { createSim } from '../sim/index.js';
import { newCareer } from '../sim/career.js';
import { STANDS } from '../airport.js';
import { createStore } from '../save.js';
import { SPECIAL_IDS } from '../models/index.js';
import { paintLivery } from '../models/livery.js';
import { createCountingEnv } from './mock-three.mjs';

function feed(scaler, seconds, dtMs, ctx = { playing: true, hidden: false, loading: false }) {
  const changes = [];
  for (let t = 0; t < seconds; t += dtMs / 1000) {
    const res = scaler.sample(dtMs, ctx);
    if (res) changes.push({ t, step: res.step, profile: { ...res } });
  }
  return changes;
}

export function testScaler() {
  // 1. Player's own explicit quality choice always wins
  for (const choice of ['low', 'medium', 'high']) {
    const sc = createScaler({ choice, autoBase: 'medium', devicePixelRatio: 2 });
    assert.equal(sc.locked, true, `${choice} choice locks scaler`);
    assert.equal(sc.profile.base, choice);
    assert.equal(feed(sc, 30, 65).length, 0, `${choice} never auto-steps down`);
  }
  // 2. Fixed mode (test mode) never steps
  assert.equal(feed(createScaler({ choice: 'auto', autoBase: 'medium', fixed: true, devicePixelRatio: 2 }), 30, 80).length, 0);

  // 3. Ignores warmup, hidden pages, loading, pauses, and huge/invalid spikes
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    assert.equal(feed(sc, 4.0, 75).length, 0, 'warmup ignores first 4s');
    assert.equal(feed(sc, 10.0, 90, { playing: true, hidden: true, loading: false }).length, 0, 'hidden ignored');
    assert.equal(feed(sc, 10.0, 90, { playing: true, hidden: false, loading: true }).length, 0, 'loading ignored');
    assert.equal(feed(sc, 10.0, 90, { playing: false, hidden: false, loading: false }).length, 0, 'paused ignored');
    assert.equal(feed(sc, 1.2, 85).length, 0, 'resume grace protects brief post-resume slow frames');
    for (let i = 0; i < 40; i++) {
      assert.equal(sc.sample(600, { playing: true }), null);
      assert.equal(sc.sample(NaN, { playing: true }), null);
      assert.equal(sc.sample(-10, { playing: true }), null);
    }
    assert.equal(sc.step, 0);
  }

  // 4. Slow frames during play step down one small step at a time across every lever
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    const changes = feed(sc, 45, 50);
    assert.deepEqual(changes.map((c) => c.step), [1, 2, 3, 4, 5], 'steps down sequentially');
    const p0 = resolveProfile('medium', 0, 2);
    const [p1, p2, p3, p4, p5] = changes.map((c) => c.profile);
    assert.ok(p1.shadowEvery > p0.shadowEvery && p1.mirrorScale < p0.mirrorScale && p1.effects < p0.effects);
    assert.ok(p2.dpr < p1.dpr && p2.shadowSize < p1.shadowSize);
    assert.ok(p3.mirrorScale === 0 && p3.people < p2.people && p3.worldQuality === 'low');
    assert.ok(p4.shadowSize === 0 && p4.shadowEvery === 0 && p4.dpr < p3.dpr);
    assert.ok(p5.people === 0 && p5.effects < p4.effects && p5.dpr >= 0.75);
  }

  // 5. Goes up again ONLY ONCE and slowly, and NEVER flickers between levels
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'high', devicePixelRatio: 2 });
    feed(sc, 16, 50);
    assert.equal(sc.step, 2);
    assert.equal(feed(sc, 8, 16).length, 0, 'must not jump up too fast');
    assert.equal(feed(sc, 12, 16).length, 1, 'recovers one step slowly');
    assert.equal(sc.step, 1);
    assert.equal(sc.upsUsed, 1);
    assert.equal(feed(sc, 60, 12).length, 0, 'goes up at most once');
    feed(sc, 10, 50);
    assert.equal(sc.step, 2);
    assert.equal(feed(sc, 60, 12).length, 0, 'never flickers back up after recovery used');
  }

  // 6. Oscillating frames inside deadband never flicker; switching choice overrides auto
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    feed(sc, 10, 50);
    assert.equal(sc.step, 1);
    for (let i = 0; i < 1500; i++) assert.equal(sc.sample(i % 2 === 0 ? 16 : 40, { playing: true }), null);
    const p = sc.setChoice('high');
    assert.equal(p.base, 'high'); assert.equal(p.step, 0); assert.equal(p.shadowSize, 3072);
    assert.equal(feed(sc, 20, 80).length, 0, 'explicit high wins');
    assert.equal(sc.setChoice('auto', 'low').dpr, 1);
    assert.equal(sc.locked, false);
  }
}

export function testMemory30DaysAnd30Landings() {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const prevAdd = globalThis.addEventListener, prevRem = globalThis.removeEventListener;
  const prevRaf = globalThis.requestAnimationFrame, prevCaf = globalThis.cancelAnimationFrame;
  const c = createCountingEnv();
  globalThis.window = c.win; globalThis.document = c.doc;
  globalThis.addEventListener = c.win.addEventListener; globalThis.removeEventListener = c.win.removeEventListener;
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};

  try {
    const stage = createStage(c.THREE, { canvas: c.canvas, quality: 'medium', qualityChoice: 'auto' });
    const actors = createActors(c.THREE, { stage, env: c.env, world: c.world, models: c.models, quality: 'medium' });
    const ghostView = createGhostView(c.THREE, { scene: stage.scene, models: c.models, groundY: c.world.groundY });
    const rig = createRig(c.THREE, { camera: stage.camera, canvas: c.canvas, groundY: c.world.groundY });
    const fly = createFly({ THREE: c.THREE, scene: stage.scene, world: c.world, models: c.models, env: c.env, audio: c.audio, lang: 'en', quality: 'medium' });
    const store = createStore(c.win);
    const engAudio = createEngineAudio({ audio: c.audio, stage });

    // 30 simulated days with wet/dry weather & adaptive profile changes
    const career = { ...newCareer(), tier: 3 };
    let snapDay5 = null, snapDay30 = null;
    for (let day = 1; day <= 30; day++) {
      c.env.wet = day % 2 === 0 ? 0.85 : 0.0;
      const sim = createSim({ save: career, day, seed: 100 + day, mode: 'career', autopilot: true, specials: true });
      applyQualityProfile(resolveProfile('medium', day % 6, 2), { stage, env: c.env, world: { quality() {} }, actors, fly });
      for (let f = 0; f < 160 && !sim.state.over; f++) {
        sim.step(4.5); sim.events();
        actors.update(sim.state, 0.1, 0.05);
        engAudio.update(sim.state, true);
        stage.render();
      }
      assert.ok(actors.planes.spareCount <= 12, `plane spare cap exceeded (${actors.planes.spareCount})`);
      assert.ok(actors.vehicles.spareCount <= 20, `vehicle spare cap exceeded (${actors.vehicles.spareCount})`);
      actors.clear();
      engAudio.stopAll();
      if (day === 5) snapDay5 = c.counts();
      if (day === 30) snapDay30 = c.counts();
    }
    assert.equal(snapDay30.geo, snapDay5.geo, 'no geometry leak across 30 days');
    assert.equal(snapDay30.tex, snapDay5.tex, 'no texture leak across 30 days');
    assert.ok(snapDay30.rt <= 1, 'render target bounded');
    assert.ok(snapDay30.rig <= 32, 'rig pool bounded');
    assert.ok(snapDay30.mat <= snapDay5.mat + 24, 'materials bounded across 30 days');
    assert.equal(snapDay30.engines, 0, 'sim audio voices cleaned up after day');
    actors.mirror.enabled = false;
    assert.equal(c.counts().rt, 0, 'disabling puddles disposes render target');

    // 30 full landings & challenges with ghost recording, playback & mid-flight aborts
    ghostView.setEnabled(true);
    let snapLand15 = null, snapLand30 = null;
    for (let i = 0; i < 30; i++) {
      const ch = CHALLENGES[i % CHALLENGES.length], opts = challengeStart(ch, i % 3), frame = createFrame(opts.dir);
      const rec = createGhostRecorder({ type: opts.type, dir: opts.dir, challenge: ch.id });
      const prevRaw = c.win.localStorage.getItem(`ghost:${ch.id}`);
      ghostView.prepare(prevRaw ? loadGhost(prevRaw) : null, frame);
      fly.start(opts);
      const bot = perfectBot();
      if (i % 7 === 6) {
        for (let k = 0; k < 20; k++) { fly.update(1 / 30, bot(fly.session, 1 / 30)); if (fly.session) ghostView.update(fly.session.time, true, fly.camera); }
        fly.abort();
      } else {
        let guard = 0;
        while (fly.stage === 'fly' && guard++ < 4000) {
          fly.update(1 / 30, bot(fly.session, 1 / 30));
          if (fly.session) { rec.push(fly.session.time, fly.session.body); ghostView.update(fly.session.time, true, fly.camera); }
        }
        if (fly.session) { rec.push(fly.session.time, fly.session.body, true); const tr = rec.finish(fly.session.result()); if (tr) c.win.localStorage.setItem(`ghost:${ch.id}`, tr.serialize()); }
        ghostView.hide(); fly.abort();
      }
      if (i === 14) snapLand15 = c.counts();
      if (i === 29) snapLand30 = c.counts();
    }
    assert.equal(snapLand30.geo, snapLand15.geo, 'no geometry leak across 30 landings');
    assert.equal(snapLand30.mat, snapLand15.mat, 'no material leak across 30 landings');
    assert.equal(snapLand30.tex, snapLand15.tex, 'no texture leak across 30 landings');
    assert.equal(snapLand30.rig, snapLand15.rig, 'no rig leak across 30 landings');
    assert.equal(snapLand30.engines, 0, 'fly audio voice released');
    ghostView.setEnabled(false);
    assert.equal(ghostView.mesh, null);

    // Full disposal returns EVERY tracked resource to 0
    fly.dispose(); ghostView.dispose(); actors.dispose(); rig.dispose(); stage.dispose(); store.dispose();
    assert.deepEqual(c.counts(), { geo: 0, mat: 0, tex: 0, rt: 0, rig: 0, listeners: 0, engines: 0 });
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
    globalThis.addEventListener = prevAdd; globalThis.removeEventListener = prevRem;
    globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCaf;
  }
}

export function testFlowAndStateBugs() {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const c = createCountingEnv();
  globalThis.window = c.win; globalThis.document = c.doc;
  try {
    const stage = createStage(c.THREE, { canvas: c.canvas, quality: 'medium', qualityChoice: 'auto' });
    const actors = createActors(c.THREE, { stage, env: c.env, world: c.world, models: c.models, quality: 'medium' });
    const ghostView = createGhostView(c.THREE, { scene: stage.scene, models: c.models, groundY: c.world.groundY });
    ghostView.setEnabled(true);
    const rig = { enabled: true, goal: { yaw: 0, dist: 200 } };
    let frozen = false, medals = {}, logged = [], stopEng = 0, chDone = null;
    const shots = { cancel() {} };
    const ui = { screen() {}, tutorial() {}, eventSheet() {}, wantIcons() {}, toast() {} };
    const fly = createFly({ THREE: c.THREE, scene: stage.scene, world: c.world, models: c.models, env: c.env, audio: c.audio, lang: 'en', quality: 'medium' });

    let pendingFade = null;
    const fade = (work, { supersede = false } = {}) => { if (pendingFade && !supersede) return false; pendingFade = work; return true; };
    const runFade = () => { const fn = pendingFade; pendingFade = null; fn?.(); };

    const flow = createFlyFlow({
      fly, ghostView, stage, actors, rig, shots, env: c.env, audio: c.audio, ui, fade,
      storage: c.win.localStorage,
      onFreeze(v) { frozen = v; },
      onRecordLanding(res, type, airline, opts) { logged.push({ res, type, airline, opts }); },
      onStopEngines() { stopEng++; },
      onChallengeStart() { frozen = true; },
      onSaveMedals(id, m, merge) { medals = merge(medals, id, m); return medals; },
      onChallengeDone(d) { chDone = d; },
    });

    // Double-tap protection & stale fade cancellation on back button
    assert.equal(flow.startChallenge('calm', medals), true);
    assert.equal(frozen, true);
    assert.equal(flow.startChallenge('calm', medals), false, 'double-tap challenge rejected');
    assert.equal(flow.startFly({ type: 'narrow', dir: '24' }, null), false, 'double-tap startFly rejected');
    flow.endFly();
    assert.equal(frozen, false);
    runFade();
    assert.equal(fly.stage, 'off', 'back during fade cancels pending fly.start');

    // Challenge landing saves ghost + logs landing once quietly, second attempt shows ghost, abort mid-ghost cleans up
    assert.equal(flow.startChallenge('calm', medals), true); runFade();
    const bot = perfectBot();
    let guard = 0;
    while (fly.stage === 'fly' && guard++ < 5000) { fly.update(1 / 30, bot(fly.session, 1 / 30)); flow.step(0); }
    while (fly.stage === 'replay' && guard++ < 6000) flow.step(0.1);
    assert.equal(fly.stage, 'card');
    assert.ok(c.win.localStorage.getItem('findel_ghost_v1:ch:calm'), 'ghost saved');
    assert.equal(logged.length, 1); assert.equal(logged[0].opts.quiet, true);
    flow.endFly();
    assert.equal(frozen, false, 'week mode after challenge has unfrozen sky');

    assert.equal(flow.startChallenge('calm', medals), true); runFade();
    flow.step(1 / 30);
    assert.ok(ghostView.mesh, 'ghost mesh created on second attempt');
    flow.endFly();
    assert.equal(ghostView.mesh.visible, false, 'abort mid-ghost hides ghost');
    assert.equal(frozen, false);

    // Retrying an already-completed challenge and failing (go-around) must still keep nextChallenge unlocked!
    medals = { calm: 2 }; chDone = null;
    assert.equal(flow.startChallenge('calm', medals), true); runFade();
    fly.session.goAround('player');
    for (let k = 0; k < 250 && fly.stage === 'fly'; k++) flow.step(0.05);
    assert.equal(fly.stage, 'card');
    // Press Escape on card -> ok -> finish -> onDone -> fade -> onChallengeDone
    c.win.dispatch('keydown', { code: 'Escape' });
    runFade();
    assert.ok(chDone && chDone.ev.passed === false, 'failed retry reports failed evaluation');
    assert.equal(chDone.nextChallenge?.id, 'otherEnd', 'nextChallenge stays unlocked after failed retry');

    // Mid-day fly with very long frame & NaN dt + flyOut helper
    assert.equal(flow.startFly({ type: 'prop', airline: 'gutland', dir: '24', difficulty: 'easy', view: 'cockpit' }, 42), true); runFade();
    assert.ok(actors.planes.hidden.has(42) && stopEng > 0);
    const t0 = fly.session.time;
    flow.step(99); flow.step(NaN); flow.step(-5);
    assert.ok(fly.session.time - t0 <= 0.101 && Number.isFinite(fly.session.time));
    flow.endFly();
    assert.equal(actors.planes.hidden.has(42), false);

    const climbP = { x: 0, y: 1495, z: 0, h: 0, pitch: 0.2, speed: 80, phase: 'climb', engines: 1 };
    flyOut(climbP, 0.5);
    assert.equal(climbP.phase, 'gone'); assert.equal(climbP.engines, 0);

    // Mid-day quality choice change: explicit locks scaler, auto unlocks
    stage.setQualityChoice('high', 'medium'); assert.equal(stage.scaler.locked, true);
    stage.setQualityChoice('auto', 'medium'); assert.equal(stage.scaler.locked, false);

    flow.dispose(); fly.dispose(); ghostView.dispose(); actors.dispose(); stage.dispose();
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
  }
}

function rotYZX(rx, ry, rz, vx, vy, vz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), x1 = vx, y1 = vy * cx - vz * sx, z1 = vy * sx + vz * cx;
  const cz = Math.cos(rz), sz = Math.sin(rz), x2 = x1 * cz - y1 * sz, y2 = x1 * sz + y1 * cz, z2 = z1;
  const cy = Math.cos(ry), sy = Math.sin(ry);
  return [x2 * cy + z2 * sy, y2, -x2 * sy + z2 * cy];
}

function makeCanvas2DMock() {
  const texts = [], grad = { addColorStop() {} };
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textBaseline: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {}, clip() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, roundRect() {}, fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, setLineDash() {},
    translate() {}, rotate() {}, scale() {}, transform() {}, setTransform() {}, createLinearGradient: () => grad,
    measureText: (s) => ({ width: String(s).length * 60 }), fillText(s) { texts.push(String(s)); }, strokeText() {},
  };
  return { width: 0, height: 0, texts, getContext: () => ctx };
}

export function testGhostAndSeasonalPaints() {
  const c = createCountingEnv();

  // Ghost plane: position, heading, YZX attitude, ground clearance & visibility across both runways
  for (const [type, dir] of [['prop', '24'], ['narrow', '06'], ['jumbo', '24']]) {
    const frame = createFrame(dir), wind = { ...frame.wind(Math.PI * 0.35, 10), gust: 0.3 };
    const ss = createSession({ type, wind, difficulty: 'real', seed: 11 }), rec = createGhostRecorder({ type, dir }), bot = perfectBot(), samples = [];
    while (ss.phase !== 'stopped' && ss.phase !== 'gone') {
      ss.step(1 / 60, bot(ss, 1 / 60)); rec.push(ss.time, ss.body);
      if (samples.length === 0 || ss.time - samples[samples.length - 1].t >= 3) samples.push({ t: ss.time, ...ss.body });
    }
    rec.push(ss.time, ss.body, true);
    const track = loadGhost(rec.finish(ss.result()).serialize());
    const scene = new c.THREE.Scene(), view = createView(c.THREE, { scene });
    const groundFn = (x) => (x > 2500 || x < -2500 ? 12 : 0);
    const ghost = createGhostView(c.THREE, { scene, models: c.models, groundY: groundFn });
    ghost.prepare(track, frame); ghost.update(10, true);
    assert.equal(ghost.mesh, null, 'disabled ghost allocates no mesh');
    ghost.setEnabled(true);
    const chaseCam = { position: { x: 0, y: 200, z: 200 } };

    for (const s of samples) {
      view.place(s, frame);
      chaseCam.position.x = view.rig.position.x + 60; chaseCam.position.y = view.rig.position.y + 15; chaseCam.position.z = view.rig.position.z + 10;
      ghost.update(s.t, true, chaseCam);
      const gm = ghost.mesh;
      assert.ok(gm && gm.visible && gm.rotation.order === 'YZX');
      assert.ok(Math.abs(gm.position.x - view.rig.position.x) < 2.0 && Math.abs(gm.position.z - view.rig.position.z) < 2.0);
      assert.ok(gm.position.y >= groundFn(gm.position.x, gm.position.z));
      const gn = rotYZX(gm.rotation.x, gm.rotation.y, gm.rotation.z, 1, 0, 0);
      const fn = rotYZX(view.rig.rotation.x, view.rig.rotation.y, view.rig.rotation.z, 1, 0, 0);
      assert.ok(gn[0] * fn[0] + gn[1] * fn[1] + gn[2] * fn[2] > 0.995);
      assert.ok(dir === '24' ? gn[0] < -0.9 : gn[0] > 0.9);
    }
    const gTest = rotYZX(0.2, -frame.h(0.15), 0.12, 1, 0, 0);
    assert.ok(gTest[1] > 0.1 && (dir === '24' ? gTest[2] < -0.1 : gTest[2] > 0.1));
    assert.ok(rotYZX(0.25, -frame.h(0), 0, 0, 0, 1)[1] < -0.2);

    const tMid = samples[Math.floor(samples.length / 2)].t;
    ghost.update(tMid, true, chaseCam);
    const { x: gx, y: gy, z: gz } = ghost.mesh.position;
    ghost.update(tMid, true, { position: { x: gx + 2, y: gy, z: gz } });
    assert.equal(ghost.mesh.visible, false, 'fades out inside cockpit <8m');
    ghost.update(tMid, true, { position: { x: gx + 15, y: gy, z: gz } });
    assert.ok(ghost.mesh.visible && ghost.mesh.children[0].material.opacity > 0.05 && ghost.mesh.children[0].material.opacity < 0.34);
    assert.equal(ghost.mesh.children[0].material.defines.ATM_ACTOR, 1);
    assert.equal(ghost.mesh.children[1].visible, false);
    ghost.update(tMid, false, chaseCam); assert.equal(ghost.mesh.visible, false);
    ghost.update(track.tEnd + 5, true, chaseCam); assert.equal(ghost.mesh.visible, false);
    view.dispose(); ghost.dispose();
  }

  // Seasonal paints: paintLivery for all 7 normal types x 3 seasonal paints + 30-day live render check
  const EXPECTED_TITLES = { 'special-1': 'FUSSBALL', 'special-2': 'CHRËSCHTDAG', 'special-3': 'WELTRAUM' };
  for (const type of ['prop', 'regio', 'narrow', 'narrowL', 'wide', 'freighter', 'jumbo']) {
    for (const sp of SPECIAL_IDS) {
      const cv = makeCanvas2DMock(); paintLivery(cv, type, sp, 0.5);
      assert.ok(cv.width === 1024 && cv.height === 512 && cv.texts.includes(EXPECTED_TITLES[sp]), `${type}/${sp}`);
    }
  }

  const scene = new c.THREE.Scene(), noop = { add() {}, emit() {} };
  const planes = createPlanes(c.THREE, { scene, models: c.models, env: c.env, mirror: null, groundY: () => 0, blobs: noop, glows: noop, puffs: noop, quality: 'medium' });
  const cam = new c.THREE.PerspectiveCamera(40, 1.33, 1, 9000); cam.position.set(700, 180, -250);
  const career = { ...newCareer(), tier: 6 }, seenSpecials = new Set(), lockedLivery = new Map();
  let seasonalCount = 0;

  for (let day = 1; day <= 30; day++) {
    const sim = createSim({ save: career, day, seed: 500 + day, mode: 'career', autopilot: true, specials: true });
    lockedLivery.clear();
    for (let step = 0; step < 120 && !sim.state.over; step++) {
      sim.step(5); sim.events(); planes.update(sim.state, 0.1, 0.05, cam, 768);
      for (const a of planes.live.values()) {
        if (lockedLivery.has(a.id)) assert.equal(a.airline, lockedLivery.get(a.id));
        else { lockedLivery.set(a.id, a.airline); if (SPECIAL_IDS.includes(a.airline)) { seasonalCount++; seenSpecials.add(a.airline); } }
        if (a.plane.special || ['heli', 'bizjet', 'oldie'].includes(a.type)) assert.equal(SPECIAL_IDS.includes(a.airline), false);
        if (SPECIAL_IDS.includes(a.airline)) {
          const o = a.shown;
          assert.ok(o && o.visible && o.position.x === a.x && o.position.z === a.z && o.position.y >= 0);
          assert.ok(o.rotation.order === 'YZX' && o.rotation.y === -a.h && o.children[0].material.defines.ATM_ACTOR === 1);
        }
      }
    }
    planes.clear();
  }
  assert.ok(seasonalCount >= 3 && seenSpecials.size === SPECIAL_IDS.length);
  planes.dispose();
}

export function testCamera() {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const prevAdd = globalThis.addEventListener, prevRem = globalThis.removeEventListener;
  const c = createCountingEnv();
  globalThis.window = c.win; globalThis.document = c.doc;
  globalThis.addEventListener = c.win.addEventListener; globalThis.removeEventListener = c.win.removeEventListener;

  try {
    const site = JSON.parse(fs.readFileSync(new URL('../data/site.json', import.meta.url), 'utf8'));
    const hills = (x, z) => (x > 1900 ? 35 : z < -700 ? 22 : 0);
    const clearance = createBuildingClearance(site, hills);
    assert.ok(clearance.count >= HERO_BOXES.length + 10);
    for (const s of STANDS) assert.equal(clearance.roofAt(s.x, s.z), -Infinity, `stand ${s.id} must not sit inside a building clearance box`);
    for (const rx of [-1500, 0, 1500]) assert.equal(clearance.roofAt(rx, 0), -Infinity, `runway x=${rx} must be clear of building boxes`);

    const cam = new c.THREE.PerspectiveCamera(36, 1.33, 2, 14000);
    let homes = 0, moves = 0;
    const rig = createRig(c.THREE, { camera: cam, canvas: c.canvas, groundY: hills, clearance, reducedMotion: false, onMove() { moves++; }, onHome() { homes++; } });

    for (const [x0, x1, z0, z1, top] of HERO_BOXES) {
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
      rig.jump({ x: mx + 40, z: mz, yaw: 0, dist: 42, tilt: -12 * Math.PI / 180 });
      assert.ok(cam.position.y >= top + 3.4, `hero clearance failed at (${mx},${mz})`);
    }
    rig.jump({ x: 2050, z: 0, yaw: 0, dist: 42, tilt: -12 * Math.PI / 180 });
    assert.ok(cam.position.y >= hills(cam.position.x, cam.position.z) + 3.9);

    // Gentle follow never hard-locks
    const target = { x: 100, y: 0, z: -200 };
    rig.jump({ x: 0, z: -200, dist: 200, yaw: 0, tilt: 0 });
    rig.follow(7, (out) => { out.x = target.x; out.y = target.y; out.z = target.z; return true; }, 180, false);
    for (let i = 0; i < 120; i++) rig.update(1 / 30);
    assert.ok(Math.abs(rig.cur.x - 100) < 5);
    target.x = 150; rig.update(1 / 60);
    assert.ok(rig.cur.x > 100 && rig.cur.x < 120, 'gentle follow eases instead of snapping');

    // Immediate touch priority over follow & flyTo
    const xBefore = rig.cur.x, mBefore = moves;
    c.canvas.dispatch('pointerdown', { pointerId: 1, clientX: 500, clientY: 400, button: 0 });
    assert.ok(moves > mBefore);
    target.x = 500; rig.update(1 / 30);
    assert.equal(rig.cur.x, xBefore, 'held finger pauses follow');
    c.canvas.dispatch('pointermove', { pointerId: 1, clientX: 540, clientY: 400 });
    assert.equal(rig.following, null, 'drag cancels follow immediately');
    c.canvas.dispatch('pointerup', { pointerId: 1, clientX: 540, clientY: 400, type: 'pointerup' });

    rig.follow(8, (out) => { out.x = 200; out.y = 0; out.z = -200; return true; }, 180, false);
    c.canvas.dispatch('pointerdown', { pointerId: 2, clientX: 400, clientY: 400, button: 0 });
    c.canvas.dispatch('pointerdown', { pointerId: 3, clientX: 500, clientY: 400, button: 0 });
    assert.equal(rig.following, null, 'two-finger touch cancels follow');
    c.doc.hidden = true; c.doc.dispatch('visibilitychange'); c.doc.hidden = false;

    rig.flyTo({ x: 800, z: -300, dist: 300 }, 2.0); assert.equal(rig.flying, true);
    c.canvas.dispatch('pointerdown', { pointerId: 4, clientX: 300, clientY: 300, button: 0 });
    assert.equal(rig.flying, false, 'pointerdown cancels flyTo immediately');
    c.canvas.dispatch('pointerup', { pointerId: 4, clientX: 300, clientY: 300, type: 'pointerup' });

    rig.follow(9, (out) => { out.x = 200; out.y = 0; out.z = -200; return true; }, 180, false);
    c.canvas.dispatch('wheel', { deltaY: -120, clientX: 500, clientY: 400 });
    assert.equal(rig.following, 9, 'zooming keeps the plane in the picture');
    const yaw0 = rig.goal.yaw; c.win.dispatch('keydown', { key: 'ArrowRight' }); rig.update(0.1); c.win.dispatch('keyup', { key: 'ArrowRight' });
    assert.ok(rig.goal.yaw > yaw0 && rig.following === 9, 'the arrow keys turn round the plane');
    c.canvas.dispatch('wheel', { deltaX: 100, deltaY: 5, clientX: 500, clientY: 400 }); assert.ok(rig.goal.yaw > yaw0 + 0.3, 'a sideways swipe turns');

    // Left far outside the airport: a key or the plane flying off brings the player home
    const out = { on: true }; homes = 0;
    rig.follow(11, (o) => { o.x = 6000; o.y = 300; o.z = 0; return out.on; }, 180, true); rig.update(0.03);
    c.win.dispatch('keydown', { key: 'w' }); c.win.dispatch('keyup', { key: 'w' }); assert.equal(homes, 1, 'a move key out in the fields goes home');
    out.on = false; rig.update(0.03); const wait = performance.now() + 1600; while (performance.now() < wait); rig.update(0.03);
    assert.equal(homes, 2, 'the followed plane is gone: home');
    rig.jump({ x: 400, z: -200, dist: 250 });

    rig.flyTo({ x: 400, z: -200, dist: 250 }, 2.0);
    c.win.dispatch('keydown', { key: 'w' }); assert.equal(rig.flying, false); c.win.dispatch('keyup', { key: 'w' });
    rig.dispose();

    // Reduced motion: zero swoop, zero follow chase, zero opening chase, zero fly shake
    const rRig = createRig(c.THREE, { camera: new c.THREE.PerspectiveCamera(36, 1.33, 2, 14000), canvas: c.canvas, groundY: () => 0, clearance, reducedMotion: true });
    rRig.flyTo({ x: 700, z: -350, dist: 280 }, 3.0); assert.equal(rRig.flying, false); assert.equal(rRig.cur.x, 700);
    rRig.follow(10, (out) => { out.x = 400; out.y = 10; out.z = -250; return true; }, 180, false);
    assert.equal(rRig.following, null); assert.equal(rRig.cur.x, 400);
    const rShots = createShots({ rig: rRig }); rShots.owned = ['V10', 'V11', 'V12', 'V13'];
    let chased = false; rShots.opening(() => { chased = true; }, false);
    assert.equal(chased, false); assert.equal(rRig.flying, false);
    rShots.cancel(); rRig.dispose();

    c.win.matchMedia = () => ({ matches: true });
    const fView = createView(c.THREE, { scene: new c.THREE.Scene() }), frame = createFrame('24');
    fView.load(c.models, { len: 37, span: 36, eye: 3 }, 'narrow', 'gutland', 'medium', frame);
    const body = { s: -200, y: 15, c: 0, psi: 0, theta: 0.04, phi: 0, V: 68, us: 68, uc: 0, gamma: -0.05, g: 1.4 };
    fView.place(body, frame); fView.update(1 / 60, body, frame, 0.9, false);
    const yCalm = fView.camera.position.y;
    fView.bump(1.4); fView.update(1 / 60, body, frame, 0.9, false);
    assert.equal(fView.camera.position.y, yCalm, 'reduced motion fly camera has zero jolt');
    fView.dispose();
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
    globalThis.addEventListener = prevAdd; globalThis.removeEventListener = prevRem;
  }
}

testScaler();
testMemory30DaysAnd30Landings();
testFlowAndStateBugs();
testGhostAndSeasonalPaints();
testCamera();
console.log('smooth2 tests OK');
