/* Findel, fly part: the player flies the last kilometres (contract 4.6 in DESIGN.md).
 *   const fly = createFly({ THREE, scene, world, models, env, audio, lang, quality });
 *   host.appendChild(fly.hud); fly.onDone((result) => ...); fly.start({ type, airline, dir, wind, difficulty, view, practice, seed });
 *   every frame: fly.update(dt); env.update(dt, fly.camera); renderer.render(scene, fly.camera);
 * wind = { dir: radians it blows towards (airport frame, like env.windDir), kt, gust: 0..1 }; left out = the wind of env.
 * practice: true adds "try again" to the card. The fly part shows its own score card; onDone comes after it was closed. */
import { announce, pickVariety } from "../extra/variety.js";
import { APPROACH, FT, KT, DEG, clamp, pathY } from "./config.js";
import { LEAD, createSession, neutralInput, roughness } from "./session.js";
import { createFrame } from "./frame.js";
import { createView } from "./view.js";
import { createControls } from "./controls.js";
import { createHud } from "./hud.js";
import { createGates, createPapi, createSmoke, createWindow, createZone } from "./effects.js";
import { makeText } from "./text.js";

const GUST = { sun: 0.15, clouds: 0.35, fog: 0.05, rain: 0.6, snow: 0.4, storm: 1 };
const REPLAY = { before: 1.7, after: 2.7, speed: 1.05 };       // about 4 seconds
const FRAMES_KEY = "findel_fly_frames";
const FADE_MS = 900;
const REC = 9, REC_MAX = 1400;
const SIDES = [-1, 1];

export function createFly({ THREE, scene, world = null, models, env = null, audio = null, lang, quality = "medium" }) {
  const text = makeText(lang);
  const view = createView(THREE, { scene });
  let curQuality = quality, effectsScale = 1;
  const gates = createGates(THREE), zone = createZone(THREE), papi = createPapi(THREE), smoke = createSmoke(THREE, quality === "low" ? 90 : 160), glass = createWindow(THREE);
  const extras = new THREE.Group(); extras.name = "fly"; extras.add(gates.object, zone.object, papi.object, smoke.object, glass.object); extras.visible = false; scene.add(extras);
  const hud = createHud({ text, act });
  const controls = createControls({ pad: hud.pad, knob: hud.knob, base: hud.base, brake: hud.brake, throttle: hud.lever, onKey });
  let leaving = 0, wispT = 0, ss = null, frame = createFrame("24"), opts = null, stage = "off", done = [], starTimers = [], t = 0, frames = true, runFrames = true, result = null, replayT = 0, replaySmoked = false, tutorial = 0, width = 1, height = 1, windTick = 0, touchedOnce = false, brakeSound = false, tries = 0, cardK = 0, unannounce = () => {};
  const rec = new Float32Array(REC * REC_MAX); const dials = {}; let recN = 0, recHead = 0, touchAt = 0, fakeBody = null;
  const lampState = { nav: 1, beacon: 1, landing: 1, cabin: 0 };
  const engState = { type: "jet", power: 0, x: 0, z: 0 };
  const ambState = { weather: "sun", windKt: 0 };
  try { frames = globalThis.window?.localStorage?.getItem(FRAMES_KEY) !== "0"; } catch { /* private mode: on */ }
  const sound = (name, o) => audio?.play?.(name, o);
  const clearStars = () => { for (const id of starTimers) clearTimeout(id); starTimers.length = 0; };

  function start(options) {
    clearTimeout(leaving); clearStars();
    if (stage !== "off") { controls.stop(); hud.movie(false); hud.closeCard(); audio?.engine?.("fly", null); }
    opts = { type: "narrow", airline: "gutland", dir: "24", difficulty: "easy", view: "cockpit", practice: false, seed: (Date.now() & 0xffff) + 1, ...options };
    frame = createFrame(opts.dir); tries = 0;
    begin();
  }

  function begin() {
    clearTimeout(leaving); clearStars();
    const w = opts.wind || { dir: env?.windDir ?? 0, kt: env?.windKt ?? 6 };
    const defaultGust = w.kt === 0 ? 0 : (GUST[env?.weather] ?? 0.2);
    const wind = { ...frame.wind(w.dir ?? 0, w.kt ?? 0), gust: w.gust ?? defaultGust };
    // a landing inside a running day: the short approach that lets go after the roll-out
    const job = opts.difficulty === "easy" && opts.stopAt > 1.2 && opts.lead != null && opts.lead < LEAD.easy;
    const variety = job ? pickVariety({ job: "fly", type: opts.type, env, seed: opts.seed }) : null;
    if (variety === "wind") wind.cross = (opts.seed & 1 ? 5 : -5);
    if (job) runFrames = true;
    runFrames = typeof opts.frames === "boolean" ? opts.frames : frames;
    ss = createSession({ type: opts.type, wind, difficulty: opts.difficulty, seed: opts.seed + tries * 101, ground: world?.groundY ? (s, c) => world.groundY(frame.x(s), frame.z(c)) : null, offset: opts.offset || null, idle: Boolean(opts.idle), zone: opts.zone || null, lead: opts.lead ?? null, stopAt: opts.stopAt, job });
    unannounce(); unannounce = variety ? announce(hud.root, text(`v_${variety}`)) : () => {};
    view.load(models, ss.type, opts.type, opts.airline, curQuality, frame); view.setMode(opts.view);
    zone.place(frame, ss.zone); smoke.clear(); extras.visible = true; view.show(true);
    recN = recHead = 0; touchAt = 0; replayT = 0; replaySmoked = false; cardK = 0; smoking = 0; smokeTick = 0; wispT = 0; sprayT = 0;
    result = null; stage = "fly"; t = 0; tutorial = 0; touchedOnce = false; brakeSound = false; windTick = 0;
    hud.start(ss.easy, job); if (ss.idle) hud.lever.hidden = true; hud.base.classList.remove("idle"); hud.frames(runFrames, typeof opts.frames === "boolean"); controls.reset(ss.easy); if (ss.idle) { controls.input.flaps = 0; controls.input.throttle = 0; } size(true);
    view.place(ss.body, frame); view.update(0.001, ss.body, frame, 0, false);
  }

  function act(name) {
    if (name === "ok" && stage === "card") return finish();
    if (name === "again" && stage === "card") { tries++; sound("tap"); return begin(); }
    if (name === "skip" && stage === "replay") return toCard();
    if (!ss || stage !== "fly") return;
    if (name === "around") ss.goAround("player");
    else if (name === "view") { opts.view = view.mode === "cockpit" ? "chase" : "cockpit"; view.setMode(opts.view); sound("tap"); }
    else if (name === "frames") { if (typeof opts.frames === "boolean") return; frames = !frames; runFrames = frames; hud.frames(runFrames); sound("tap"); try { globalThis.window?.localStorage?.setItem(FRAMES_KEY, frames ? "1" : "0"); } catch { /* private mode */ } }
    else if (name === "gear") { controls.gear(); sound("gear"); }
    else if (name === "flaps") { if (controls.input.flaps === 3) controls.flaps(-3); else controls.flaps(1); sound("flaps"); }
    else if (name === "trimUp") controls.trim(1);
    else if (name === "trimDown") controls.trim(-1);
  }

  function onKey(code, shift) {
    if (code === "Enter" || code === "Escape") { if (stage === "replay") { act("skip"); return true; } if (code === "Escape" && stage === "fly") { act("around"); return true; } if (code === "Escape" && stage === "card") { act("ok"); return true; } return false; }
    if (code === "KeyV" || code === "KeyC") act("view"); else if (code === "KeyH") act("frames");
    else if (!ss?.easy && code === "KeyG") act("gear");
    else if (!ss?.easy && code === "KeyF") { controls.flaps(shift ? -1 : 1); sound("flaps"); }
    else if (!ss?.easy && code === "BracketLeft") controls.trim(-1); else if (!ss?.easy && code === "BracketRight") controls.trim(1);
    else return false;
    return true;
  }

  function finish() {
    if (!result) return;
    const out = { landed: result.landed, stars: result.stars, vs: result.vs, offset: result.offset, dist: result.dist, bounce: result.bounce };
    // the last picture stays under the shell's fade, then the plane leaves the scene
    stage = "off"; clearStars(); controls.stop(); hud.closeCard(); sound("tap"); clearTimeout(leaving); leaving = setTimeout(abort, FADE_MS);
    [...done].forEach((f) => f(out));
  }

  function toCard() {
    if (!result) return;
    clearStars();
    stage = "card"; hud.card(result, { again: opts.practice, zone: ss?.zone });
    if (result.landed) for (let i = 0; i < result.stars; i++) starTimers.push(setTimeout(() => { if (stage === "card") sound("star", { index: i }); }, 330 + i * 280));
  }

  function happened(e) {
    const b = ss.body;
    if (e.type === "call") { if (e.n < 500 && !ss.job) { hud.call(String(e.n)); sound("callout", { value: e.n }); } }
    else if (e.type === "gate") { if (runFrames && e.hit) sound("gate", { index: e.index }); }
    else if (e.type === "gear") sound("gear");
    else if (e.type === "flare") sound("flare");
    else if (e.type === "touch" || e.type === "retouch") {
      if (e.type === "touch") touchAt = ss.time;
      view.bump(0.12 + e.vs * 0.22); sound(e.vs > 2.7 ? "bump" : "touchdown", { power: e.vs }); if (e.vs > 2.7) sound("touchdown"); burst(clamp(0.5 + e.vs * 0.25, 0.6, 1.5));
      navigator.vibrate?.(Math.round(20 + e.vs * 25));
    } else if (e.type === "spoilers") { sound("spoilers"); controls.input.touched = true; }
    else if (e.type === "goAround") { sound("goAround"); hud.rolling(false); result = null; }
    else if (e.type === "stopped" || e.type === "gone") {
      result = ss.result(); controls.stop();
      if (ss.job) { const out = globalThis.document?.querySelector(".fi-job-out"); if (out) out.style.display = "none"; }   // down is down: nothing left to leave audio?.engine?.("fly", null);
      if (e.type === "stopped") { stage = "replay"; replayT = 0; replaySmoked = false; cardK = 0; smoking = 0; smoke.clear(); hud.movie(true); } else toCard();
    }
  }

  /* tyre smoke: the wheels leave a cloud where they touched and trail it for a moment */
  let smoking = 0, smokePower = 1, smokeTick = 0;
  function burst(power) { smoking = 0.38; smokePower = power; smokeTick = 0; }
  function smokeOn(b, dt) {
    if (smoking <= 0) return; smoking -= dt; smokeTick -= dt; if (smokeTick > 0) return; smokeTick = effectsScale < 0.5 ? 0.06 : 0.03;
    const wet = (env?.wet ?? 0) > 0.4 || (env?.snow ?? 0) > 0.4, wide = Math.max(2, ss.type.span * 0.095);
    for (const side of SIDES) smoke.puff(frame.x(b.s - 1.5 - Math.abs(Math.sin(t * 91)) * 2), 0.6, frame.z(b.c + side * (wide + Math.sin(t * 63) * 0.7)), frame.sign * b.us * 0.16, 1.6 + smoking * 3, side * 1.6, 1.3 + smokePower, 6 * smokePower + 1, 1.3 + smoking * 1.6, (wet ? 0.45 : 0.85) * Math.min(1, smokePower));
  }
  /* thin wisps of cloud that rush past while the plane is still high: the only thing up there that shows the speed */
  function wisps(b, dt) {
    if (b.y < 95 || effectsScale < 0.35) return; wispT -= dt; if (wispT > 0) return;
    const thick = env?.weather === "sun" || !env ? 0 : 1; wispT = (thick ? 0.3 : 0.9) / Math.max(0.4, effectsScale);
    const n = t * 12.9898, c = Math.sin(n) * 75, up = Math.sin(n * 1.7 + 2) * 26 + 6;
    smoke.puff(frame.x(b.s + 430), b.y - 22 + up, frame.z(b.c + c), 0, 0, 0, 75 + 30 * Math.sin(n * 2.3), 1, 5.5, thick ? 0.16 : 0.08);
  }
  let sprayT = 0;
  function spray(b, dt) {
    if (effectsScale < 0.3) return;
    const wet = Math.max(env?.wet ?? 0, env?.snow ?? 0); sprayT += dt;
    const reverse = b.reverse > 0.5 && b.us > 22; if ((wet < 0.3 && !reverse) || b.us < 14 || sprayT < (effectsScale < 0.6 ? 0.09 : 0.045)) return; sprayT = 0;
    const strong = clamp(b.us / 60, 0.2, 1) * (wet > 0.3 ? 1 : 0.28), side = Math.sin(t * 77) > 0 ? 1 : -1, wide = ss.type.span * (wet > 0.3 ? 0.09 : 0.17);
    smoke.puff(frame.x(b.s - (reverse ? -2 : 3)), 0.7, frame.z(b.c + side * wide), frame.sign * b.us * (reverse ? 0.75 : 0.45), 2.2 * strong, side * 3, 1.6, 7 * strong + 2, 1.1, 0.34 * strong);
  }

  function record() {
    const b = ss.body, o = recHead * REC; rec[o] = ss.time; rec[o + 1] = b.s; rec[o + 2] = b.y; rec[o + 3] = b.c; rec[o + 4] = b.psi; rec[o + 5] = b.theta; rec[o + 6] = b.phi; rec[o + 7] = b.us; rec[o + 8] = b.spoilers;
    recHead = (recHead + 1) % REC_MAX; recN = Math.min(REC_MAX, recN + 1);
  }
  function sample(time) {
    if (recN === 0) return ss.body;
    const first = (recHead - recN + REC_MAX) % REC_MAX;
    if (recN === 1) {
      const a = first * REC;
      fakeBody = fakeBody || {}; fakeBody.s = rec[a + 1]; fakeBody.y = rec[a + 2]; fakeBody.c = rec[a + 3]; fakeBody.psi = rec[a + 4]; fakeBody.theta = rec[a + 5]; fakeBody.phi = rec[a + 6]; fakeBody.us = rec[a + 7]; fakeBody.spoilers = rec[a + 8];
      return fakeBody;
    }
    let i = 0; while (i < recN - 2 && rec[((first + i + 1) % REC_MAX) * REC] < time) i++;
    const a = ((first + i) % REC_MAX) * REC, b = ((first + i + 1) % REC_MAX) * REC, k = clamp((time - rec[a]) / Math.max(1e-4, rec[b] - rec[a]), 0, 1), mix = (n) => rec[a + n] + (rec[b + n] - rec[a + n]) * k;
    fakeBody = fakeBody || {}; fakeBody.s = mix(1); fakeBody.y = mix(2); fakeBody.c = mix(3); fakeBody.psi = mix(4); fakeBody.theta = mix(5); fakeBody.phi = mix(6); fakeBody.us = mix(7); fakeBody.spoilers = mix(8);
    return fakeBody;
  }

  function size(force) {
    const w = hud.root.clientWidth || globalThis.window?.innerWidth || 1, h = hud.root.clientHeight || globalThis.window?.innerHeight || 1;
    if (force || w !== width || h !== height) { width = w; height = h; view.resize(w, h); if (stage === "fly") controls.rest(); }
  }

  function animate(b, dt, input) {
    const a = view.plane?.userData.anim, power = clamp(b.reverse > 0.3 ? 0.9 : ss.body.thrust, 0, 1);
    lampState.cabin = env?.night > 0.3 ? 1 : 0;
    if (a) { a.gear?.(ss.body.gear); a.flaps?.(ss.body.flaps); a.engines?.(0.35 + power * 0.65, dt); a.lights?.(lampState, t); a.aileron?.(clamp(input.x, -1, 1)); a.elevator?.(clamp(input.y, -1, 1)); a.rudder?.(clamp(ss.ctl.rudder, -1, 1)); a.steer?.(0); a.spoilers?.(ss.body.spoilers); }
    const c = view.cabin?.userData.anim;
    if (c && view.mode === "cockpit") {
      const far = Math.max(60, APPROACH.aim - b.s), down = ss.phase === "ground";
      c.yoke?.(clamp(input.y, -1, 1), clamp(input.x, -1, 1)); c.throttle?.(power); c.lights?.(env?.night ?? 0);
      const d = dials; d.speed = b.V / KT; d.bug = ss.type.vref / KT; d.alt = d.radio = b.y / FT; d.vs = b.uy / FT * 60; d.pitch = b.theta / DEG; d.roll = b.phi / DEG; d.heading = (((opts.dir === "06" ? 60 : 240) + b.psi / DEG) % 360 + 360) % 360;
      d.loc = down ? 0 : clamp(Math.atan2(-b.c, far) / (2 * DEG), -1, 1); d.gs = down ? 0 : clamp((pathY(b.s) - b.y) / (far * 0.012), -1, 1); d.dist = Math.max(0, -b.s); d.track = Math.atan2(b.uc, Math.max(10, b.us)) / DEG; d.n1 = 0.25 + power * 0.7; d.flaps = ss.body.flaps; d.gear = ss.body.gear; d.runway = opts.dir;
      c.needles?.(d);
    }
  }

  function noise(b, dt) {
    engState.type = opts.type === "prop" ? "prop" : "jet"; engState.power = clamp(b.reverse > 0.3 ? 1 : 0.12 + b.thrust * 0.9, 0, 1); engState.x = view.rig.position.x; engState.z = view.rig.position.z;
    audio?.engine?.("fly", engState);
    audio?.listener?.(view.camera.position.x, view.camera.position.z, view.mode === "cockpit" ? 14 : 30);
    windTick -= dt; if (windTick > 0) return; windTick = 0.2;
    // rushing air: the ambience wind follows the airspeed, louder with the wheels out
    ambState.weather = env?.weather ?? "sun"; ambState.windKt = clamp((b.V - 12) / 62, 0, 1.2) * (22 + 7 * b.gear);
    audio?.ambience?.(ambState);
  }

  /** The hint for right now: first how to steer, then the frames, then whatever the session asks for. */
  function showHint(input) {
    const touch = Boolean(globalThis.matchMedia?.("(pointer:coarse)")?.matches) || (globalThis.navigator?.maxTouchPoints ?? 0) > 0;
    if (input.touched && !touchedOnce) { touchedOnce = true; tutorial = t; hud.base.classList.add("idle"); }
    if (ss.hint === "flare" && ss.job) return hud.hint("flare", touch ? "flareJobTouch" : "flareJobKeys", "up");
    if (ss.hint === "flare") return hud.hint("flare", ss.easy ? "flareEasy" : "flareReal", ss.easy || !touch ? (ss.easy ? "up" : "down") : "down");
    if (ss.phase !== "fly") return hud.hint(ss.hint);
    if (!touchedOnce && t < 9) return hud.hint("steer", touch ? (ss.easy ? "steerEasy" : "steerReal") : ss.easy ? "steerKeysEasy" : "steerKeysReal");
    if (runFrames && t < tutorial + 3.5 && tries === 0) return hud.hint("gates");
    hud.hint(ss.hint);
  }

  function update(dt, given) {
    if (stage === "off" || !ss) return;
    if (typeof document !== "undefined" && document.hidden) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    dt = clamp(dt, 0, 0.1); t += dt; size();
    const night = env?.night ?? 0, fogged = env?.fog ?? 0;
    if (stage === "fly") {
      const own = controls.read(dt), input = given && Number.isFinite(given.x) ? given : own;
      ss.step(dt, input); for (const e of ss.drain()) happened(e);
      if (ss) record();
      if (stage === "fly" && ss) {
        const b = ss.body;
        view.place(b, frame); view.update(dt, b, frame, roughness(ss), ss.phase === "ground"); animate(b, dt, input); noise(b, dt);
        hud.dials(b, ss.type.vref, input, ss.phase); hud.rolling(ss.phase === "ground"); showHint(input);
        smokeOn(b, dt); if (ss.phase === "fly") wisps(b, dt * ss.warp);
        if (ss.phase === "ground") { spray(b, dt); if (b.reverse > 0.3 && !brakeSound) { brakeSound = true; sound("reverse"); } }
        gates.object.visible = runFrames && ss.phase === "fly"; if (gates.object.visible) gates.update(ss.gates, b, frame, dt, t, night);
        zone.update(t, (runFrames || Boolean(opts.zone)) && ss.phase === "fly" ? clamp((b.s + 5200) / 1500, 0, 1) * (1 - clamp((b.s - 500) / 300, 0, 1)) : 0);
        papi.update(b, frame, view.camera.fov > 60 ? 0.85 : 1, fogged > 0.3 ? 900 : 9000);
        glass.update(t, view.mode === "cockpit" ? env?.rain ?? 0 : 0, view.camera.aspect, night, b.V);
      }
    } else if (stage === "replay" || (stage === "card" && result.landed)) {
      glass.object.visible = gates.object.visible = papi.object.visible = false; zone.update(t, runFrames || Boolean(opts.zone) ? 0.8 : 0);
      if (stage === "replay") {
        const first = replayT === 0; replayT += dt * REPLAY.speed;
        const at = touchAt - REPLAY.before + replayT, b = sample(at);
        view.place(b, frame); view.replay(ss.touch, frame, first ? 0 : 1, dt);
        if (!replaySmoked && at >= touchAt) { replaySmoked = true; burst(clamp(0.5 + result.vs * 0.25, 0.6, 1.5)); sound(result.vs > 2.7 ? "bump" : "touchdown"); }
        smokeOn(b, dt); if (at > touchAt) spray(b, dt);
        view.plane?.userData?.anim?.gear?.(1);
        if (replayT > REPLAY.before + REPLAY.after) toCard();
      } else { cardK += (1 - cardK) * Math.min(1, dt * 5); view.replay(ss.touch, frame, 1, dt, cardK); }
    } else { ss.step(dt, neutralInput()); view.place(ss.body, frame); view.update(dt, ss.body, frame, 0.1, false); gates.object.visible = false; zone.update(t, 0); glass.update(t, view.mode === "cockpit" ? env?.rain ?? 0 : 0, view.camera.aspect, night, 70); }
    papi.object.visible = stage === "fly" || stage === "card";
    smoke.update(dt, height * Math.min(2, globalThis.window?.devicePixelRatio || 1), view.camera.fov, night);
  }

  function abort() { clearTimeout(leaving); clearStars(); stage = "off"; ss = null; result = null; smoking = 0; replayT = 0; controls.stop(); hud.movie(false); hud.closeCard(); hud.rolling(false); view.show(false); view.clear(); extras.visible = false; smoke.clear(); audio?.engine?.("fly", null); }

  return {
    start, update, abort, camera: view.camera, hud: hud.root,
    setQuality(q) { if (q) curQuality = q; },
    setProfile(p) { if (p && Number.isFinite(p.effects)) effectsScale = clamp(p.effects, 0, 1); },
    onDone(fn) { done.push(fn); return () => { done = done.filter((f) => f !== fn); }; },
    get stage() { return stage; }, get session() { return ss; },
    dispose() { abort(); controls.dispose(); hud.dispose(); view.dispose(); scene.remove(extras); for (const o of [gates, zone, papi, smoke, glass]) o.dispose(); done = []; },
  };
}
export default createFly;
export { DEG };
