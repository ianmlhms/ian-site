/* Findel, fly part: tests for challenges, ghost recorder, and rare runtime edge cases. Runs in node, no browser, no DOM dependency. */
import assert from "node:assert/strict";
import { RUNWAY } from "../airport.js";
import { DEG, APPROACH } from "./config.js";
import { createFrame } from "./frame.js";
import { createWind } from "./flight.js";
import { createSession } from "./session.js";
import { perfectBot, learnerBot, kidBot, sleepyBot } from "./bots.js";
import { CHALLENGES, CHALLENGE_BY_ID, challengeStart, isUnlocked, unlockedChallenges, evaluateChallenge, bestMedals } from "./challenges.js";
import { createGhostRecorder, loadGhost, isBetterGhost, GHOST_MAX_BYTES, GHOST_VERSION } from "./ghost.js";
import { createControls } from "./controls.js";
import { createFly } from "./index.js";

const DT = 1 / 60;

function runChallenge(ch, makeBot, extraSeed = 0) {
  const results = [];
  for (let k = 0; k < ch.runs; k++) {
    const o = challengeStart(ch, k);
    const frame = createFrame(o.dir);
    const wind = { ...frame.wind(o.wind.dir, o.wind.kt), gust: o.wind.gust };
    const ss = createSession({ type: o.type, wind, difficulty: o.difficulty, seed: o.seed + extraSeed, offset: o.offset || null, idle: Boolean(o.idle), zone: o.zone || null, lead: o.lead ?? null });
    const bot = makeBot(k + 1 + extraSeed, o.difficulty);
    let guard = 0;
    while (ss.phase !== "stopped" && ss.phase !== "gone") {
      ss.step(DT, bot(ss, DT));
      assert.ok((guard += DT) < 180, `challenge ${ch.id} never ended`);
    }
    results.push(ss.result());
  }
  const res = ch.runs > 1 ? results : results[0];
  return { medals: ch.goal(res), results };
}

export function testChallenges(verbose = false) {
  assert.equal(CHALLENGES.length, 12, "12 landing challenges");
  const seen = new Set();
  for (let i = 0; i < CHALLENGES.length; i++) {
    const ch = CHALLENGES[i];
    assert.ok(!seen.has(ch.id), `duplicate challenge id ${ch.id}`); seen.add(ch.id);
    assert.equal(ch.order, i + 1);
    assert.equal(ch.titleKey, `challenge.${ch.id}.title`);
    assert.equal(ch.textKey, `challenge.${ch.id}.text`);
    assert.equal(ch.requires, i === 0 ? null : CHALLENGES[i - 1].id);
    assert.equal(ch.goal(null), 0, `${ch.id}: null result gives 0 medals`);
    assert.equal(ch.goal({ landed: false, stars: 0, vs: 0, offset: 0, dist: 0, bounce: 0 }), 0, `${ch.id}: go-around gives 0`);
  }
  // unlock chain & immutable medals
  assert.deepEqual(unlockedChallenges({}).map((c) => c.id), ["calm"]);
  assert.equal(isUnlocked("otherEnd", {}), false);
  let saved = bestMedals({}, "calm", 2);
  assert.equal(isUnlocked("otherEnd", saved), true);
  assert.equal(isUnlocked("crosswind", saved), false);
  saved = bestMedals(saved, "calm", 1); // never downgrades
  assert.equal(saved.calm, 2);
  assert.deepEqual(bestMedals(null, "unknown", 2), {});
  assert.deepEqual(evaluateChallenge("streak", [{ landed: true, stars: 3, vs: 1.2, offset: 0, dist: 400, bounce: 0 }]), { id: "streak", passed: false, medals: 0 });
  assert.equal(CHALLENGE_BY_ID.streak.goal([
    { landed: true, stars: 3, vs: 1.1, offset: 0, dist: 400, bounce: 0 },
    { landed: true, stars: 2, vs: 2.1, offset: 0, dist: 400, bounce: 0 },
    { landed: true, stars: 3, vs: 1.1, offset: 0, dist: 400, bounce: 0 },
  ]), 2);

  let midTotal = 0, midGolds = 0;
  for (const ch of CHALLENGES) {
    const perf = runChallenge(ch, () => perfectBot());
    assert.equal(perf.medals, 3, `challenge ${ch.id}: perfectBot should earn 3 medals (got ${perf.medals})`);
    for (let i = 0; i < 3; i++) {
      const slp = runChallenge(ch, () => sleepyBot(), i * 17);
      assert.equal(slp.medals, 0, `challenge ${ch.id}: sleepyBot must not pass (seed +${i * 17})`);
    }
    const mids = Array.from({ length: 4 }, (_, i) => runChallenge(ch, (s, d) => (d === "real" ? learnerBot(s) : kidBot(s)), i * 13).medals);
    midTotal += mids.length;
    midGolds += mids.filter((m) => m === 3).length;
    if (verbose) console.log(`  challenge ${String(ch.order).padStart(2)} ${ch.id.padEnd(10)} perf=${perf.medals}M mid=[${mids.join(",")}] sleepy=0M`);
  }
  assert.ok(midGolds < midTotal * 0.7, `challenges must not be trivially all gold for mid bots (${midGolds}/${midTotal})`);
}

export function testGhost() {
  for (const [type, dir] of [["prop", "06"], ["jumbo", "24"]]) {
    const ss = createSession({ type, wind: { along: -4, cross: 3, gust: 0.3 }, difficulty: "real", seed: 7 });
    const rec = createGhostRecorder({ type, dir, challenge: type === "jumbo" ? "jumbo" : null });
    const bot = perfectBot(), checks = [];
    while (ss.phase !== "stopped" && ss.phase !== "gone") {
      ss.step(DT, bot(ss, DT));
      rec.push(ss.time, ss.body);
      if (checks.length === 0 || ss.time - checks[checks.length - 1].t >= 1) checks.push({ t: ss.time, s: ss.body.s, y: ss.body.y, c: ss.body.c, psi: ss.body.psi });
    }
    rec.push(ss.time, ss.body, true);
    const track = rec.finish(ss.result());
    assert.ok(track, `${type} ghost finished`);
    const json = track.serialize();
    const bytes = Buffer.byteLength(json, "utf8");
    assert.ok(bytes <= GHOST_MAX_BYTES, `${type} ghost ${bytes} B exceeds ${GHOST_MAX_BYTES} B`);
    const loaded = loadGhost(json);
    assert.ok(loaded, `${type} ghost reloads cleanly`);
    assert.equal(loaded.type, type);
    assert.equal(loaded.dir, dir);
    assert.equal(loaded.stars, ss.result().stars);

    // interpolation accuracy + zero-allocation reuse of `out`
    const out = {};
    for (const p of checks) {
      const g = loaded.sample(p.t, out);
      assert.equal(g, out);
      assert.ok(Math.abs(g.s - p.s) < 2.5, `${type} s err ${Math.abs(g.s - p.s)}`);
      assert.ok(Math.abs(g.y - p.y) < 1.0, `${type} y err ${Math.abs(g.y - p.y)}`);
      assert.ok(Math.abs(g.c - p.c) < 1.5, `${type} c err ${Math.abs(g.c - p.c)}`);
    }
    // clamping before start & after end + random seeks
    assert.equal(loaded.sample(-5, out).done, false);
    assert.equal(loaded.sample(loaded.tEnd + 10, out).done, true);
    const midT = (loaded.t0 + loaded.tEnd) * 0.5;
    const seekA = { ...loaded.sample(midT, {}) };
    loaded.sample(loaded.t0, out);
    const seekB = loaded.sample(midT, out);
    assert.ok(Math.abs(seekA.s - seekB.s) < 1e-4 && Math.abs(seekA.y - seekB.y) < 1e-4);
  }

  // angle wrap across +/- PI stays within [-PI, PI]
  {
    const rec = createGhostRecorder({ type: "narrow", dir: "24" });
    assert.equal(rec.push(-1, { s: 0, y: 0, c: 0, psi: 0, theta: 0, phi: 0 }, true), false, "negative t rejected");
    assert.equal(rec.push(0, { s: NaN, y: 0, c: 0, psi: 0, theta: 0, phi: 0 }, true), false, "NaN body rejected");
    rec.push(0, { s: -100, y: 10, c: 0, psi: 3.1, theta: 0.05, phi: 0 }, true);
    rec.push(1, { s: -40, y: 5, c: 0, psi: -3.1, theta: 0.05, phi: 0 }, true);
    const tr = rec.finish({ stars: 3, vs: 1.0, offset: 0 });
    const mid = tr.sample(0.5, {}), late = tr.sample(0.7, {});
    assert.ok(Math.abs(Math.abs(mid.psi) - Math.PI) < 0.05, `psi wrap midpoint got ${mid.psi}`);
    assert.ok(Math.abs(late.psi) <= Math.PI + 1e-6, `wrapped psi stays in [-PI, PI] (got ${late.psi})`);
  }

  // very long flight auto-decimates under 3 KB
  {
    const rec = createGhostRecorder({ type: "wide", dir: "24" });
    for (let i = 0; i <= 500; i++) {
      const t = i * 0.4;
      rec.push(t, { s: -5000 + t * 35, y: Math.max(0, 250 - t * 1.3), c: Math.sin(t * 0.1) * 15, psi: 0, theta: 0.03, phi: 0.02 }, true);
    }
    const tr = rec.finish({ stars: 2, vs: 2.0, offset: 1 });
    assert.ok(tr, "long ghost still packs");
    assert.ok(Buffer.byteLength(tr.serialize(), "utf8") <= GHOST_MAX_BYTES, "long ghost stays <= 3 KB");
  }

  // strict validation on load
  const validRec = createGhostRecorder({ type: "narrow", dir: "24" });
  validRec.push(0, { s: -200, y: 20, c: 0, psi: 0, theta: 0, phi: 0 }, true);
  validRec.push(1, { s: -130, y: 16, c: 0, psi: 0, theta: 0, phi: 0 }, true);
  const validObj = JSON.parse(validRec.finish({ stars: 3, vs: 1.2, offset: 0.3 }).serialize());
  // craft a tampered payload where psi step bytes decode to 32.767 rad (out of [-3.2, 3.2])
  const badPsiBytes = Buffer.from(validObj.d, "base64");
  badPsiBytes.writeInt16LE(32767, 7);
  for (const bad of [
    null, undefined, "", 42, [], "{not json",
    JSON.stringify({ ...validObj, pad: "x".repeat(GHOST_MAX_BYTES) }),
    { ...validObj, v: GHOST_VERSION + 1 },
    { ...validObj, type: "rocket" },
    { ...validObj, dir: "18" },
    { ...validObj, stars: 5 },
    { ...validObj, vs: -1 },
    { ...validObj, o: [0, 0, 0] },
    { ...validObj, o: [-1, 0, 0, 0, 0, 0, 0] },
    { ...validObj, n: 1 },
    { ...validObj, n: 50 },
    { ...validObj, d: "!!!!" },
    { ...validObj, d: "AA=A" },
    { ...validObj, d: validObj.d.slice(0, 4) },
    { ...validObj, d: badPsiBytes.toString("base64") },
  ]) {
    assert.equal(loadGhost(bad), null, `invalid ghost must be rejected: ${JSON.stringify(bad)?.slice(0, 60)}`);
  }

  // best-landing comparator
  assert.equal(isBetterGhost({ landed: false, stars: 0, vs: 0, offset: 0 }, null), false);
  assert.equal(isBetterGhost({ landed: true, stars: 2, vs: 2.0, offset: 2 }, null), true);
  assert.equal(isBetterGhost({ landed: true, stars: 3, vs: 1.8, offset: 3 }, { stars: 2, vs: 1.1, offset: 0 }), true);
  assert.equal(isBetterGhost({ landed: true, stars: 3, vs: 1.2, offset: 3 }, { stars: 3, vs: 1.5, offset: 0 }), true);
  assert.equal(isBetterGhost({ landed: true, stars: 3, vs: 1.2, offset: 0.4 }, { stars: 3, vs: 1.2, offset: 1.5 }), true);
}

/** Minimal event-target DOM + THREE stubs so controls.js and createFly() can be exercised deterministically in node. */
function makeDomStub() {
  const listeners = new Map();
  const makeEl = (tag = "div") => {
    const map = new Map(), attrs = {}, cls = new Set(), props = {};
    const node = {
      tagName: tag.toUpperCase(), hidden: false, innerHTML: "", textContent: "", title: "", dataset: {},
      clientWidth: 820, clientHeight: 1180, offsetWidth: 100,
      style: { transform: "", setProperty(k, v) { props[k] = v; }, getPropertyValue(k) { return props[k]; } },
      classList: { add(...a) { a.forEach((c) => cls.add(c)); }, remove(...a) { a.forEach((c) => cls.delete(c)); }, toggle(c, on) { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); }, contains(c) { return cls.has(c); } },
      get className() { return [...cls].join(" "); },
      set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k]; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 820, height: 1180 }; },
      addEventListener(t, fn) { (map.get(t) || map.set(t, new Set()).get(t)).add(fn); },
      removeEventListener(t, fn) { map.get(t)?.delete(fn); },
      dispatch(t, e = {}) { const ev = { preventDefault() {}, ...e }; for (const fn of [...(map.get(t) || [])]) fn(ev); },
      setPointerCapture() {}, blur() {}, focus() {}, remove() {}, appendChild(c) { return c; },
      querySelector(sel) { return node._q[sel] || (node._q[sel] = makeEl()); },
      get firstElementChild() { return node._fc || (node._fc = makeEl("span")); },
      get lastElementChild() { return node._lc || (node._lc = makeEl("small")); },
      _q: {},
    };
    return node;
  };
  const win = {
    innerWidth: 820, innerHeight: 1180, devicePixelRatio: 2,
    addEventListener(t, fn) { (listeners.get(t) || listeners.set(t, new Set()).get(t)).add(fn); },
    removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
    dispatch(t, e = {}) { for (const fn of [...(listeners.get(t) || [])]) fn({ preventDefault() {}, ...e }); },
    matchMedia: () => ({ matches: false }),
  };
  const docMap = new Map();
  const doc = {
    hidden: false,
    head: { appendChild() {} },
    getElementById: () => ({}),
    createElement: (tag) => makeEl(tag),
    addEventListener(t, fn) { (docMap.get(t) || docMap.set(t, new Set()).get(t)).add(fn); },
    removeEventListener(t, fn) { docMap.get(t)?.delete(fn); },
    dispatch(t, e = {}) { for (const fn of [...(docMap.get(t) || [])]) fn(e); },
  };
  return { win, doc, makeEl };
}

function makeThreeStub() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    lerp(v, k) { this.x += (v.x - this.x) * k; this.y += (v.y - this.y) * k; this.z += (v.z - this.z) * k; return this; }
    applyAxisAngle() { return this; }
    distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z) || 1; }
  }
  class Quat { copy() { return this; } multiply() { return this; } setFromEuler() { return this; } }
  class Euler { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(e) { this.x = e.x; this.y = e.y; this.z = e.z; return this; } }
  class Mat4 { compose() { return this; } }
  class Color { constructor(r = 1, g = 1, b = 1) { this.r = r; this.g = g; this.b = b; } setScalar(s) { this.r = this.g = this.b = s; return this; } }
  class Attr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.needsUpdate = false; }
    setXYZ(i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; }
    setXYZW(i, x, y, z, w) { this.array[i * 4] = x; this.array[i * 4 + 1] = y; this.array[i * 4 + 2] = z; this.array[i * 4 + 3] = w; }
    setZ(i, z) { this.array[i * 3 + 2] = z; }
    setY(i, y) { this.array[i * 3 + 1] = y; }
    getX(i) { return this.array[i * 3]; } getY(i) { return this.array[i * 3 + 1]; } getZ(i) { return this.array[i * 3 + 2]; }
  }
  class Geo {
    constructor() { this.attributes = {}; }
    setAttribute(k, v) { this.attributes[k] = v; return this; }
    translate() { return this; } rotateX() { return this; } rotateY() { return this; } dispose() {}
  }
  class Mat { constructor(o = {}) { this.uniforms = o.uniforms || {}; this.transparent = Boolean(o.transparent); } dispose() {} }
  class Obj3D {
    constructor() { this.children = []; this.position = new Vec3(); this.rotation = new Euler(); this.scale = new Vec3(1, 1, 1); this.quaternion = new Quat(); this.visible = true; this.userData = {}; this.parent = null; }
    add(...items) { for (const o of items) { o.parent = this; this.children.push(o); } }
    remove(...items) { for (const o of items) { o.parent = null; const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); } }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
    localToWorld(v) { return v.add(this.position); }
    updateMatrixWorld() {} lookAt() {} rotateX() {} rotateY() {} rotateZ() {}
  }
  Obj3D.DEFAULT_UP = new Vec3(0, 1, 0);
  class Mesh extends Obj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } dispose() {} }
  class InstancedMesh extends Mesh { constructor(g, m) { super(g, m); this.instanceMatrix = { needsUpdate: false }; this.count = 0; } setMatrixAt() {} }
  class Cam extends Obj3D { constructor(fov, aspect) { super(); this.fov = fov; this.aspect = aspect; } updateProjectionMatrix() {} }
  class Path { moveTo() {} lineTo() {} quadraticCurveTo() {} }
  class Shape extends Path { constructor() { super(); this.holes = []; } }
  return {
    Object3D: Obj3D, Group: Obj3D, Scene: Obj3D, PerspectiveCamera: Cam, Mesh, InstancedMesh, Points: Mesh,
    Vector3: Vec3, Quaternion: Quat, Euler, Matrix4: Mat4, Color,
    BufferGeometry: Geo, PlaneGeometry: Geo, ExtrudeGeometry: Geo, BufferAttribute: Attr, InstancedBufferAttribute: Attr,
    MeshBasicMaterial: Mat, ShaderMaterial: Mat, Shape, Path, DoubleSide: 2,
  };
}

export function testEdgeCases() {
  // 1. Zero wind & missing/NaN wind
  {
    for (const dir of ["24", "06"]) {
      const f = createFrame(dir);
      const w0 = f.wind(0, 0), wUndef = f.wind(undefined, undefined), wNan = f.wind(NaN, NaN);
      assert.equal(Object.is(w0.along, -0), false);
      assert.equal(w0.along, 0); assert.equal(w0.cross, 0);
      assert.equal(wUndef.along, 0); assert.equal(wNan.cross, 0);
    }
    const wf = createWind();
    const sample = wf(12, 30, 1);
    assert.deepEqual(sample, { s: 0, y: 0, c: 0, roll: 0, pitch: 0 });
    const ss = createSession({ type: "narrow", wind: null, difficulty: "real", seed: 3 });
    const bot = perfectBot();
    while (ss.phase !== "stopped" && ss.phase !== "gone") ss.step(DT, bot(ss, DT));
    assert.equal(ss.result().stars, 3, "zero/null wind lands cleanly with 3 stars");
  }

  // 2. Both runway ends (24 and 06): geometry, heading, wind sign flip, full landings
  {
    const f24 = createFrame("24"), f06 = createFrame("06");
    assert.equal(f24.x(0), RUNWAY.x1 - RUNWAY.thresholdOffset);
    assert.equal(f06.x(0), RUNWAY.x0 + RUNWAY.thresholdOffset);
    assert.ok(f24.x(-1000) > f24.x(0), "24 approaches from +x");
    assert.ok(f06.x(-1000) < f06.x(0), "06 approaches from -x");
    assert.equal(f24.z(10), -10); assert.equal(f06.z(10), 10);
    // West wind blowing towards +x (dir=0): headwind on 24, tailwind on 06
    const w24 = f24.wind(0, 10), w06 = f06.wind(0, 10);
    assert.ok(w24.along < -5 && w06.along > 5, "headwind on 24 is tailwind on 06");
    // Crosswind blowing towards +z (dir=+PI/2): pushes left on 24, right on 06
    assert.ok(f24.wind(Math.PI / 2, 10).cross < -5 && f06.wind(Math.PI / 2, 10).cross > 5);
    for (const dir of ["24", "06"]) {
      const f = createFrame(dir);
      const wind = { ...f.wind(dir === "24" ? 0 : Math.PI, 8), gust: 0.2 };
      const ss = createSession({ type: "regio", wind, difficulty: "real", seed: 4 });
      const bot = perfectBot();
      while (ss.phase !== "stopped" && ss.phase !== "gone") ss.step(DT, bot(ss, DT));
      assert.equal(ss.result().stars, 3, `runway ${dir} lands with 3 stars`);
    }
  }

  // 3. Long dt, zero/negative/NaN dt, and bad ground callback in session.js
  {
    const ss = createSession({ type: "narrow", wind: {}, difficulty: "easy", seed: 2, ground: () => NaN });
    const sBefore = ss.body.s;
    ss.step(0); ss.step(-5); ss.step(NaN);
    assert.equal(ss.time, 0, "non-positive/NaN dt must not advance time");
    assert.equal(ss.body.s, sBefore, "non-positive/NaN dt must not move body");
    ss.step(42); // huge dt after tab hidden
    assert.ok(ss.time <= 0.1001 && ss.time > 0.09, `huge dt must clamp ss.time to 0.1 s (got ${ss.time})`);
    for (const v of [ss.body.s, ss.body.y, ss.body.c, ss.body.V]) assert.ok(Number.isFinite(v));
  }

  // 4. Touch lost, blur, hidden page in controls.js + abort in replay & start twice in createFly()
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const { win, doc, makeEl } = makeDomStub();
  globalThis.window = win;
  globalThis.document = doc;
  try {
    // 4a. controls.js: touch lost, zero-height throttle, blur, visibilitychange
    const pad = makeEl(), knob = makeEl(), base = makeEl(), brake = makeEl(), throttle = makeEl();
    const ctl = createControls({ pad, knob, base, brake, throttle, onKey: () => false });
    ctl.reset(false);
    pad.dispatch("pointerdown", { pointerId: 1, clientX: 400, clientY: 600 });
    pad.dispatch("pointermove", { pointerId: 1, clientX: 480, clientY: 560 });
    ctl.read(0.1);
    assert.ok(ctl.input.x > 0.4, "touch drag steers");
    pad.dispatch("lostpointercapture", { pointerId: 1 });
    for (let i = 0; i < 15; i++) ctl.read(0.1);
    assert.equal(ctl.input.x, 0, "lostpointercapture centres stick");

    brake.dispatch("pointerdown", { pointerId: 2 });
    ctl.read(0.05); assert.equal(ctl.input.brake, 1);
    brake.dispatch("pointercancel", { pointerId: 2 });
    ctl.read(0.05); assert.equal(ctl.input.brake, 0, "pointercancel releases brake");

    throttle.dispatch("pointerdown", { pointerId: 3, clientY: 100 });
    const thrAfter = ctl.input.throttle;
    throttle.dispatch("lostpointercapture", { pointerId: 3 });
    throttle.dispatch("pointermove", { pointerId: 3, clientY: 900 });
    assert.equal(ctl.input.throttle, thrAfter, "lostpointercapture detaches throttle");

    // zero-height throttle must not produce NaN
    throttle.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
    throttle.dispatch("pointerdown", { pointerId: 4, clientY: 0 });
    assert.ok(Number.isFinite(ctl.input.throttle), "zero-height throttle stays finite");

    // hidden page releases held stick, brake, and keys
    pad.dispatch("pointerdown", { pointerId: 5, clientX: 400, clientY: 600 });
    pad.dispatch("pointermove", { pointerId: 5, clientX: 480, clientY: 600 });
    brake.dispatch("pointerdown", { pointerId: 6 });
    win.dispatch("keydown", { code: "ArrowRight" });
    ctl.read(0.1);
    assert.ok(ctl.input.x > 0.5 && ctl.input.brake === 1);
    doc.hidden = true;
    doc.dispatch("visibilitychange");
    ctl.read(0.05);
    assert.equal(ctl.input.x, 0, "visibilitychange releases stick");
    assert.equal(ctl.input.brake, 0, "visibilitychange releases brake");
    doc.hidden = false;
    ctl.dispose();

    // 4b. createFly(): abort in replay, start twice, hidden page pause, long dt, zero wind
    const THREE = makeThreeStub(), scene = new THREE.Scene();
    const models = {
      createPlane: () => { const o = new THREE.Group(); o.userData.anim = { gear() {}, flaps() {}, engines() {}, lights() {}, aileron() {}, elevator() {}, rudder() {}, steer() {}, spoilers() {}, dispose() {} }; return o; },
      createCockpit: () => { const o = new THREE.Group(); o.userData.eye = new THREE.Vector3(0, 0, 0); o.userData.anim = { yoke() {}, throttle() {}, lights() {}, needles() {}, dispose() {} }; return o; },
    };
    const fly = createFly({ THREE, scene, models, lang: "en" });
    let doneCount = 0;
    fly.onDone(() => { doneCount++; });

    // Start twice during fly -> clean restart
    fly.start({ type: "prop", dir: "24", wind: { dir: 0, kt: 0 }, difficulty: "easy", seed: 1 });
    fly.update(0.05, perfectBot()(fly.session, 0.05));
    const firstSession = fly.session;
    fly.start({ type: "regio", dir: "06", wind: { dir: Math.PI, kt: 0 }, difficulty: "easy", seed: 2 });
    assert.notEqual(fly.session, firstSession, "second start replaces session cleanly");
    assert.equal(fly.stage, "fly");

    // Hidden page pauses fly.update(), long/NaN dt does not break state
    const tBeforeHide = fly.session.time;
    doc.hidden = true;
    fly.update(0.05);
    assert.equal(fly.session.time, tBeforeHide, "hidden page pauses fly.update");
    doc.hidden = false;
    fly.update(NaN); fly.update(-1);
    assert.equal(fly.session.time, tBeforeHide, "NaN/negative dt ignored");
    fly.update(60);
    assert.ok(fly.session.time - tBeforeHide <= 0.1001, "long dt clamped in fly.update");

    // Fly all the way into replay, then abort in the middle of replay!
    const bot = perfectBot();
    let guard = 0;
    while (fly.stage === "fly" && guard++ < 8000) fly.update(DT, bot(fly.session, DT));
    assert.equal(fly.stage, "replay", "landed session enters replay stage");
    assert.equal(fly.hud.classList.contains("ff-bars"), true, "replay shows letterbox bars");
    fly.update(0.5);
    fly.abort();
    assert.equal(fly.stage, "off", "abort during replay sets stage=off");
    assert.equal(fly.hud.classList.contains("ff-bars"), false, "abort during replay removes letterbox bars");
    assert.equal(doneCount, 0, "abort during replay does not trigger onDone");
    fly.update(0.1); // must be a safe no-op after abort

    // Start again after aborting in replay -> works cleanly all the way to card, then start again from card
    fly.start({ type: "prop", dir: "24", wind: { dir: 0, kt: 0 }, difficulty: "easy", seed: 9 });
    const bot2 = perfectBot();
    guard = 0;
    while (fly.stage === "fly" && guard++ < 8000) fly.update(DT, bot2(fly.session, DT));
    assert.equal(fly.stage, "replay");
    while (fly.stage === "replay" && guard++ < 9000) fly.update(0.1);
    assert.equal(fly.stage, "card", "replay finishes into card");
    fly.start({ type: "narrow", dir: "06", difficulty: "real", frames: false, idle: true, seed: 10 });
    assert.equal(fly.stage, "fly", "start called during card restarts cleanly");
    assert.equal(fly.hud.querySelector('[data-f="frames"]').hidden, true, "locked frames hides toggle button");
    assert.equal(fly.hud.querySelector(".ff-lever").hidden, true, "idle mode hides throttle lever");
    fly.dispose();
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
}

// Allow running standalone: node pb/findel/fly/tests-fly.mjs [-v]
if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now(), verbose = process.argv.includes("-v");
  testChallenges(verbose);
  testGhost();
  testEdgeCases();
  console.log(`fly extra tests OK (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
