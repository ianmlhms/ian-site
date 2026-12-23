/* Surf Spot: how the top of the wave behaves (21 Dec 2026). Headless: the real ocean and surfer physics, ridden by scripted riders that
 * are dropped onto the face of a breaking wave (like __surf.pose):
 *   neutral  never steers (a beginner who lets go)          turner  bottom turn, up to the top, top turn down (0.25 s reaction)
 *   kicker   straight up and over the back                  topper  tries to ride along the crest
 *   cheater  over the back, then steers back in             masher  random steering, pumping and ollies
 *   slow     drops in slowly, then points the board up the face
 * "On top" = standing more than 0.4 m behind the edge where the face ends (the flat top, the back, the top of a thrown lip).
 * Prints per rider: onTop = share of the time on top, backIns = times per ride he was on top and got back onto the face standing,
 * atEdge = share of the time within 0.3 m of the edge or on top, longest = s on top in one go, overToEnd = s from there to the end of the ride (median).
 * And the feel of the rest (22 Dec 2026), see "feel" below: the other surfers, stalling, falls, duck dives.
 *   node scripts/surf/crest-probe.mjs [--root <a pb/surf folder>] [--check]     (--check: the regression test, exit 1 on a failure) */
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire, registerHooks } from "node:module";

// bots.js draws its surfers with three.js: headless they are nobody
registerHooks({ load: (url, ctx, next) => (url.endsWith("/surfer-model.js") ? { format: "module", shortCircuit: true, source: "export const createSurferModel = () => ({ update() {}, setVisible() {} }); export const placeModel = () => {};" } : next(url, ctx)) });

const args = process.argv.slice(2);
const at = args.indexOf("--root");
const ROOT = at >= 0 ? path.resolve(args[at + 1]) : path.resolve(import.meta.dirname, "../../pb/surf");
const mod = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const { createOcean, seabedY } = await mod("ocean.js");
const { createSurfer } = await mod("surfer.js");
const { createBots } = await mod("bots.js");
const STEP = 1 / 120, RIDES = 60, SECS = 14;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (s, phi) => Math.max(-1, Math.min(1, wrap(phi - s.phi) * 2.5));

/** Riders: (s, ctx) => inputs. ctx: t, rel (height share), d (m in front of the crest, - = behind), mem (own memory), rnd. */
const RIDERS = {
  neutral: () => ({}),
  slow: (s) => ({ steer: toward(s, 1.0) }),
  turner: (s, c) => {
    if (c.mem.up === undefined) c.mem.up = false;
    if (!c.mem.up && c.rel < 0.35) c.mem.up = true;
    if (c.mem.up && c.rel > 0.72) c.mem.up = false;
    return { steer: toward(s, c.mem.up ? 0.6 : -0.95), up: c.mem.up };
  },
  kicker: (s) => ({ steer: toward(s, 1.2), up: true }),
  topper: (s, c) => ({ steer: toward(s, -0.55 - 0.5 * Math.max(-1, Math.min(1, -0.6 - c.d))), up: true }),
  cheater: (s, c) => {
    if (c.d < -0.8) c.mem.back = true;
    if (c.d > 1.5) c.mem.back = false;
    return { steer: toward(s, c.mem.back ? -1.2 : 0.9), up: true };
  },
  masher: (s, c) => {
    if (c.t >= (c.mem.next || 0)) { c.mem.next = c.t + 0.2 + c.rnd() * 0.8; c.mem.steer = [-1, 0, 1][Math.floor(c.rnd() * 3)]; c.mem.up = c.rnd() < 0.5; c.mem.jump = c.rnd() < 0.12; }
    const jumpPressed = !!c.mem.jump; c.mem.jump = false;
    return { steer: c.mem.steer, up: c.mem.up, jumpPressed };
  },
};

/** Where the face ends at the top: profile index (open swell: the crest itself; steep: the lip's edge) and forward position (m). */
const edgeS = (b) => 5 + 3 * Math.max(0, Math.min(1, (b - 0.2) / 0.4));
function edgeP(ocean, w, x, cp) {
  const e = edgeS(ocean.controlPoints(w, x, cp)), k = Math.floor(e);
  return cp[2 * k] + (cp[2 * k + 2] - cp[2 * k]) * (e - k);
}

function run(name) {
  const drive = RIDERS[name];
  const sum = { time: 0, onTop: 0, high: 0, backIns: 0, viaAir: 0, longest: 0, ends: {}, len: 0, afterOver: [], reentry: 0, quick: 0 };
  for (let r = 0; r < RIDES; r++) {
    let seed = 1000 + r * 7919;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const ocean = createOcean({ seed: r + 1 }); ocean.prime(6);
    for (let i = 0; i < (8 + (r % 5)) / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0];
    const x = ocean.peelX(w) + 8 + (r % 4) * 4, cp = new Float64Array(36), smp = {};
    let end = "";
    const p = createSurfer({ ocean, onEvent: (t, d) => { if (t === "wipe") end = "wipe:" + d.reason; if (t === "rideEnd") end = d.reason; if (t === "reentry") sum.reentry++; } });
    let z = w.zc - 0.3 * w.L;                                                          // the face at half its height
    for (; ; z -= 0.1) { ocean.sample(x, z, 9, smp); if (smp.y < smp.h * 0.5) break; }
    p.place(x, z, -0.5); p.s.y = smp.y; p.forceRide(-0.5, name === 'slow' ? 4.5 : 9);
    const s = p.s, c = { mem: {}, rnd, t: 0, rel: 0, d: 0 };
    let wasBehind = false, backT = 0, overAt = 0;
    for (let i = 0; i < SECS / STEP && !end; i++) {
      c.t = i * STEP;
      ocean.step(STEP);
      const d = (w.zc - s.z) - edgeP(ocean, w, s.x, cp);
      if (i % 30 === 0) { c.d = d; c.rel = s.y / Math.max(1.5, s.b ? w.H : 3); }        // he sees it 4 times a second
      p.step(STEP, { steer: 0, up: false, down: false, jump: false, jumpPressed: false, downPressed: false, ...drive(s, c) });
      if (end) break;
      sum.time += STEP; sum.len += STEP;
      if (s.mode === "ride" && d < 0.3 && s.prof < 9.5) sum.high += STEP;
      const top = d < -0.4 && s.prof < 8.5;                                              // (under the lip, on the face, prof is 12+)
      if (s.mode === "ride" && top) { sum.onTop += STEP; backT += STEP; sum.longest = Math.max(sum.longest, backT); if (!wasBehind) overAt = c.t; wasBehind = true; }
      else if (!top && s.prof > 8) { if (wasBehind) { if (s.mode === "air") sum.viaAir++; else { sum.backIns++; } } wasBehind = false; backT = 0; }
    }
    if (wasBehind) sum.afterOver.push(c.t - overAt);
    if (end === "over" && c.t < 1.5) { sum.quick++; }
    sum.ends[end || "riding on"] = (sum.ends[end || "riding on"] || 0) + 1;
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  const over = sum.afterOver.sort((a, b) => a - b);
  return { rider: name, onTop: r2(sum.onTop / sum.time), atEdge: r2(sum.high / sum.time), backIns: r2(sum.backIns / RIDES), viaAir: r2(sum.viaAir / RIDES), longest: r2(sum.longest), overToEnd: r2(over[Math.floor(over.length / 2)] || 0), len: r2(sum.len / RIDES), turnedAtTop: sum.reentry, overIn1_5s: sum.quick, ends: sum.ends };
}

/* ---- feel: the other surfers. `player` puts the player in their way: "away" (alone), "lying" on the face in front of a rider,
 * "dropin" (takes off right in front of a rider) */
function lineUp(player) {
  const camera = { position: { x: 0, y: 2, z: 900 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };      // far out: nobody looks
  const r = { rides: 0, falls: 0, jumps: 0, flicker: 0, frames: 0, inside: 0, dropIns: 0, together: 0, met: 0 };
  for (let seed = 1; seed <= 6; seed++) {
    const ocean = createOcean({ seed }); ocean.prime(13);
    const p = createSurfer({ ocean });
    p.place(-200, 60);
    const line = createBots({ scene: null, ocean, effects: {}, seed, onDropIn: () => { r.dropIns++; } });
    const last = [], side = [];
    let metAt = -20;
    for (let i = 0; i < 240 / STEP; i++) {
      ocean.step(STEP);
      const rider = line.bots.find((b) => b.s.mode === "ride" && b.s.t > 3 && !b.s.inTube);
      if (player !== "away" && rider && ocean.time > metAt + 12) {
        metAt = ocean.time; r.met++;
        const ahead = 9 + (r.met % 5) * 2, w = ocean.waves.find((v) => v.id === rider.s.waveId), face = {};
        ocean.faceAt(w, rider.s.x + ahead, 0.3 + (r.met % 3) * 0.15, face);
        p.place(rider.s.x + ahead, w.zc - face.p, player === "lying" ? Math.PI / 2 : -0.5);
        if (player === "dropin") p.forceRide(-0.5, 7);
      }
      p.step(STEP, { steer: 0, up: player === "lying", down: false, jump: false, jumpPressed: false, downPressed: false });
      line.step(STEP, p.s);
      line.bots.forEach((b, k) => {
        const s = b.s, l = last[k];
        for (const e of b.events) { if (e.type === "takeoff") r.rides++; if (e.type === "wipe") r.falls++; }
        b.events.length = 0;
        if (l) {
          if (Math.hypot(s.x - l.x, s.z - l.z) > 0.8 && ocean.time > metAt + 0.1) r.jumps++;      // (just now the player was put next to him; 0.7 m = from the water onto his board)
          if (s.mode === "ride") { r.frames++; if (Math.abs(wrap(s.phi - l.phi)) / STEP > 8) r.flicker++; }
        }
        if (Math.hypot(s.x - p.s.x, s.z - p.s.z) < 1.4 && Math.abs(s.y - p.s.y) < 1.4) r.inside++;
        const isNear = s.mode === "ride" && p.s.mode === "ride" && !s.inTube && s.waveId === p.s.waveId && Math.hypot(s.x - p.s.x, s.z - p.s.z) < 16;
        side[k] = isNear ? (side[k] || 0) + STEP : 0;
        r.together = Math.max(r.together, side[k]);                                       // s in one go close to each other on one wave
      });
      if (i % 2 === 0) line.draw(2 * STEP, ocean.time, camera);                              // (puts them back in the line-up)
      line.bots.forEach((b, k) => { last[k] = { x: b.s.x, z: b.s.z, phi: b.s.phi }; });
    }
  }
  return r;
}
const line = Object.fromEntries(["away", "lying", "dropin"].map((k) => [k, lineUp(k)]));
console.log(JSON.stringify({ line }));

/** A player who trims along the wave 13 m ahead of the curl and then holds the crouch: s until he is in the barrel (99 = never), and his speed 2 s in. */
function stall() {
  const waits = [], speeds = [];
  for (let seed = 1; seed <= 12; seed++) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) + 13, face = {}, smp = {};
    ocean.faceAt(w, x, 0.45, face);
    let end = false, steer = 0, wait = 99;
    const p = createSurfer({ ocean, onEvent: (t) => { if (t === "wipe" || t === "rideEnd") end = true; } }), s = p.s;
    p.place(x, w.zc - face.p, -0.3); p.forceRide(-0.3, 8);
    for (let i = 0; i < 14 / STEP && !end && wait === 99; i++) {
      ocean.step(STEP);
      const t = i * STEP;
      if (i % 24 === 0) steer = toward(s, s.y / Math.max(1.5, ocean.sample(s.x, s.z, s.y + 0.3, smp).h || 3) > 0.5 ? -0.5 : -0.1);
      p.step(STEP, { steer, up: false, down: t > 1.5, jump: false, jumpPressed: false, downPressed: false });
      if (i === Math.round(3.5 / STEP)) speeds.push(s.speed);
      if (s.inTube) wait = t - 1.5;
    }
    waits.push(wait);
  }
  const mid = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  return { wait: mid(waits), speed: mid(speeds) };
}
const stalled = stall();

/** Falls of every kind (straight into the curl, off the top of a hollow wave, asleep on his board in the impact zone): the path of the body. */
function falls() {
  const r = { n: 0, reasons: {}, step: 0, leash: 0, dry: 0, buried: 0, headOut: 0, rolled: 0, long: 0 };
  for (let seed = 1; seed <= 8; seed++) for (const kind of ["curl", "lip", "asleep"]) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) + (kind === "asleep" ? 12 : 8), face = {}, smp = {};
    let why = "", done = false;
    const p = createSurfer({ ocean, onEvent: (t, d) => { if (t === "wipe") why = why || d.reason; if (t === "surface") done = true; } }), s = p.s;
    ocean.faceAt(w, x, 0.5, face);
    p.place(x, w.zc - face.p - (kind === "asleep" ? 14 : 0), kind === "asleep" ? 1.4 : -0.3);
    if (kind !== "asleep") p.forceRide(kind === "curl" ? -2.7 : -0.2, 8);
    let was = null, t = 0, top = 0;
    for (let i = 0; i < 16 / STEP && !done; i++) {
      ocean.step(STEP);
      p.step(STEP, { steer: kind === "curl" ? toward(s, -2.8) : 0, up: false, down: kind === "lip", jump: false, jumpPressed: false, downPressed: false });
      if (!why || done) continue;
      top = ocean.sample(s.x, s.z, s.y + 0.5, smp).y;
      if (was) r.step = Math.max(r.step, Math.hypot(s.x - was.x, s.y - was.y, s.z - was.z) / STEP);
      was = { x: s.x, y: s.y, z: s.z }; t += STEP;
      r.leash = Math.max(r.leash, Math.hypot(s.board.x - s.x, s.board.y - s.y, s.board.z - s.z));
      if (t > 0.7 && s.y > top - 0.2 && s.vy > -1) r.dry += STEP;                                       // he hangs in the air
      if (s.y < seabedY(s.x, s.z)) r.buried += STEP;
      r.headOut = s.y - top; r.rolled = Math.max(r.rolled, s.tumble);
    }
    if (!why) continue;
    r.n++; r.reasons[why] = (r.reasons[why] || 0) + 1; r.long = Math.max(r.long, t);
    r.worstHead = Math.max(r.worstHead || 0, Math.abs(r.headOut + 0.6));
  }
  return r;
}
const fell = falls();

/** Falls in the tube and in the lip with the chase camera: how long the wave stands between it and him (s, the worst of all falls). */
async function lostInFalls() {
  globalThis.window = globalThis;
  globalThis.THREE = createRequire(import.meta.url)("../../assets/vendor/three/three-0.160.0.min.js");
  const { createChaseCam } = await mod("camera.js");
  const r = { n: 0, worst: 0 };
  const LINES = [() => 0, (t) => 0.5 * Math.sin(t * 2), () => -0.35, (t) => 0.35 * Math.sin(t * 1.1 + 1), (t) => -0.6 * Math.sin(t * 1.5)];
  for (let seed = 1; seed <= 200; seed++) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) + 4 + (seed % 7) * 2, face = {};
    const p = createSurfer({ ocean, onEvent() {} }), s = p.s, cam = new THREE.PerspectiveCamera(60, 1.6), chase = createChaseCam(cam, ocean);
    ocean.faceAt(w, x, 0.3 + (seed % 4) * 0.15, face);
    p.place(x, w.zc - face.p, -0.3); p.forceRide(-0.3, 8 + (seed % 4));
    chase.snap({ ...s });
    let t = 0, lost = 0;
    for (let i = 0; i < 14 / STEP && t < 1.2 && (!t || s.mode === "wipe"); i++) {
      ocean.step(STEP);
      p.step(STEP, { steer: LINES[seed % LINES.length](i * STEP), up: seed % 5 === 1, down: seed % 5 === 2 || seed % 5 === 3, jump: false, jumpPressed: false, downPressed: false });
      if (i % 2) continue;
      if (seed % 2 && s.mode === "ride" && i * STEP > 0.6 + (seed % 9) * 0.35) p.bail();      // half of them go down out on the face
      chase.update(2 * STEP, { ...s });
      if (s.mode !== "wipe") continue;
      t += 2 * STEP;
      const c = cam.position, isWet = (u) => ocean.inWater(c.x + (s.x - c.x) * u, c.y + (s.y + 0.45 - c.y) * u, c.z + (s.z - c.z) * u);
      const wet = Array.from({ length: 17 }, (_, k) => isWet(0.05 + k * 0.05)).filter(Boolean).length;
      if (isWet(0) ? wet < 17 : wet > (isWet(1) ? 4 : 0)) lost += 2 * STEP;      // (from the air a little way into the water he is still seen)
    }
    if (t) { r.n++; r.worst = Math.max(r.worst, lost); }
  }
  return r;
}
const lost = await lostInFalls();

/** Paddling out into the whitewater and ducking `early` s before it is there: how many of 12 get rolled. */
function duck(early) {
  let rolled = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) - 6;
    let hit = false;
    const p = createSurfer({ ocean, onEvent: (t) => { if (t === "wipe") hit = true; } });
    p.place(x, w.zc - 22, Math.PI / 2);
    let at = -1;
    for (let i = 0; i < 8 / STEP; i++) {
      ocean.step(STEP);
      const st = ocean.stateAt(w, p.s.x, {}), room = w.zc - p.s.z - st.h * 2.6;                  // m until the broken water is over him
      if (at < 0 && room / (5.4 + Math.max(0, p.s.vz)) < early) at = i;
      p.step(STEP, { steer: 0, up: true, down: at >= 0 && i - at < 60, jump: false, jumpPressed: false, downPressed: at === i });
    }
    if (hit) rolled++;
  }
  return rolled;
}
/** Lying down the wave has got him, and he dives instead of standing up: it must roll over him, not take him along under it. */
function letGo() {
  const r = { dives: 0, rolled: 0, longest: 0, carried: 0, stillCaught: 0 };
  for (let seed = 1; seed <= 12; seed++) for (const off of [-4, 4, 12]) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) + off;
    let hit = false, at = -1, z0 = 0;
    const p = createSurfer({ ocean, onEvent: (t) => { if (t === "wipe") hit = true; } }), s = p.s;
    p.place(x, w.zc - 12, -Math.PI / 2);
    for (let i = 0; i < 9 / STEP && !hit; i++) {
      ocean.step(STEP);
      const dive = at < 0 && s.caught;
      p.step(STEP, { steer: 0, up: at < 0, down: false, jump: false, jumpPressed: false, downPressed: dive });
      if (dive) { at = i; z0 = s.z; r.dives++; }
      if (at >= 0 && s.mode === "duck") { r.longest = Math.max(r.longest, (i - at) * STEP); r.carried = Math.max(r.carried, z0 - s.z); if (s.caught) r.stillCaught++; }
      if (at >= 0 && s.mode === "paddle") break;
    }
    if (hit && at >= 0) r.rolled++;
  }
  return r;
}
/** Speed needs a cause. "beach": straight to the beach and on in front of the wave; "cutback": one hard turn at 11 m/s.
 *  gain = the most energy (as m/s) he wins in 0.5 s that no drop explains; left = the speed after the turn; caught = how often the broken water gets him. */
function speed(kind) {
  const r = { gain: 0, left: 0, caught: 0 };
  for (let seed = 1; seed <= 10; seed++) {
    const ocean = createOcean({ seed }); ocean.prime(6);
    for (let i = 0; i < 9 / STEP; i++) ocean.step(STEP);
    const w = ocean.waves.filter((v) => v.P > 5).sort((a, b) => a.P - b.P)[0], x = ocean.peelX(w) + (kind === "beach" ? 12 : 30), face = {}, was = [];
    let end = "", turned = 0;
    const p = createSurfer({ ocean, onEvent: (t, d) => { if (t === "wipe" || t === "rideEnd") end = end || d.reason; } }), s = p.s;
    ocean.faceAt(w, x, 0.5, face); p.place(x, w.zc - face.p, -0.3); p.forceRide(kind === "beach" ? -1.2 : -0.3, kind === "beach" ? 9 : 11);
    for (let i = 0; i < (kind === "beach" ? 12 : 3) / STEP && !end && turned < 2.1; i++) {
      ocean.step(STEP);
      p.step(STEP, { steer: kind === "beach" ? toward(s, -1.5) : -1, up: false, down: false, jump: false, jumpPressed: false, downPressed: false });
      if (kind === "cutback") { turned = Math.abs(s.phi + 0.3); continue; }
      was.push({ e: s.speed * s.speed / 2 + 9.81 * s.y, v: s.speed });
      const old = was[was.length - 61];
      if (old && !end && s.mode === "ride") r.gain = Math.max(r.gain, (s.speed * s.speed / 2 + 9.81 * s.y - old.e) / Math.max(1, old.v));
    }
    r.left = Math.max(r.left, s.speed); if (end === "whitewater") r.caught++;
  }
  return r;
}
const beach = speed("beach"), cut = speed("cutback");
console.log(JSON.stringify({ beach, cut }));

const ducks = { early: duck(0.7), late: duck(0.05) };
const free = letGo();
console.log(JSON.stringify({ ducks, free }));
console.log(JSON.stringify({ fell }));

// the guide calls the next wave in early: it never runs into the one before it (hard cuts in the water, the surfer sank into the wrong wave)
const near = { least: Infinity, later: 0 };
for (let seed = 1; seed <= 12; seed++) {
  const ocean = createOcean({ seed }); ocean.prime(6);
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 120; k++) ocean.step(1 / 120);
    if (ocean.nextArrival().in > 6) ocean.scheduleNext(6);
    const [a, b] = ocean.waves.slice().sort((p, q) => Math.abs(p.zc - 10) - Math.abs(q.zc - 10));
    if (b) near.least = Math.min(near.least, Math.abs(a.zc - b.zc) - Math.min(66, 10 * (a.L + b.L)));      // (66 m: the closest two waves come by themselves)
  }
  ocean.scheduleNext(60); near.later = Math.max(near.later, Math.abs(ocean.nextArrival().in - 60));
}
console.log(JSON.stringify({ near }));

/* "is the camera under water?": in the water yes, in the air under a thrown lip no (22 Dec 2026: the picture went green in the barrel) */
const wet = { barrels: 0, shut: 0, wrong: 0 };
for (let seed = 1; seed <= 6; seed++) {
  const ocean = createOcean({ seed }), at = {}; ocean.prime(8);
  for (let t = 0; t < 30; t++) {
    for (let k = 0; k < 120; k++) ocean.step(STEP);
    for (const w of ocean.waves) for (let x = 0; x < 80; x += 4) for (let z = w.zc - 9; z < w.zc + 3; z += 0.5) {
      const top = ocean.sample(x, z, 60, at).y;
      if (ocean.inWater(x, top + 0.05, z)) wet.wrong++;
      const { y, gap } = ocean.sample(x, z, -5, at);                 // the lowest surface, the lip's underside `gap` above it
      if (!ocean.inWater(x, y - 0.3, z)) wet.wrong++;
      if (gap > 0.5 && gap < 9) { wet.barrels++; if (ocean.inWater(x, y + gap / 2, z)) wet.shut++; }      // (shut: the lip has just touched down there, `gap` is its thickness)
    }
  }
}
console.log(JSON.stringify({ wet }));

const res = Object.fromEntries(Object.keys(RIDERS).map((n) => [n, run(n)]));
for (const r of Object.values(res)) console.log(JSON.stringify(r));
if (args.includes("--check")) {
  let fails = 0;
  const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails++; };
  const all = Object.values(res);
  ok(all.every((r) => r.backIns === 0), "nobody rides back onto the face from behind the crest");
  ok(all.every((r) => r.longest <= 0.8), `over the back ends the ride within 0.8 s (longest ${Math.max(...all.map((r) => r.longest))})`);
  ok(res.topper.onTop < 0.05 && res.cheater.onTop < 0.15, "no riding along the top or behind it");
  ok((res.kicker.ends.over || 0) >= RIDES * 0.8, `steering up and over is a kick-out (${JSON.stringify(res.kicker.ends)})`);
  ok((res.turner.ends.over || 0) <= RIDES * 0.05, `a turn at the top does not end the ride (${JSON.stringify(res.turner.ends)})`);
  ok(res.slow.overIn1_5s <= RIDES * 0.1, `too slow for the climb: he stalls first (over the top within 1.5 s: ${res.slow.overIn1_5s} of ${RIDES})`);
  const { away, lying, dropin } = line, three = [away, lying, dropin];
  ok(three.every((r) => r.jumps === 0 && r.flicker < r.frames * 0.002), `the other surfers never jump or flicker (${three.map((r) => `${r.jumps}/${r.flicker}`)})`);
  ok(away.rides >= 40 && away.falls >= 3 && away.falls < away.rides * 0.4, `they ride, and fall now and then (${away.rides} rides, ${away.falls} falls)`);
  ok(three.every((r) => r.inside === 0), `they never ride through the player (${three.map((r) => r.inside)})`);
  ok(dropin.dropIns >= dropin.met * 0.6 && dropin.together < 4, `a drop-in is noticed and the other one leaves the wave (${dropin.dropIns} of ${dropin.met}, at most ${dropin.together.toFixed(1)} s together)`);
  ok(stalled.wait < 7 && stalled.speed < 8.2, `crouching stalls: the curl catches him (after ${stalled.wait.toFixed(1)} s, ${stalled.speed.toFixed(1)} m/s after 2 s)`);
  ok(beach.gain < 3 && beach.caught >= 8, `straight to the beach: no speed out of nothing, the broken water catches him (${beach.gain.toFixed(1)} m/s in 0.5 s, ${beach.caught} of 10)`);
  ok(cut.left < 10.9, `a hard turn at 11 m/s costs speed (${cut.left.toFixed(1)} m/s left)`);
  ok(fell.n >= 16 && fell.step < 16 && fell.leash < 2.2, `a fall is one path through the water, the board on its leash (${fell.n} falls, at most ${fell.step.toFixed(0)} m/s, ${fell.leash.toFixed(1)} m of leash)`);
  ok(fell.dry < 0.5 && fell.buried === 0 && fell.rolled > 6 && fell.long < 2.6, `he is rolled under water, not in the air or the reef (${fell.dry.toFixed(1)} s dry, ${fell.buried} s in the reef)`);
  ok(fell.worstHead < 0.35, `and comes up with his head out (off by ${fell.worstHead.toFixed(2)} m)`);
  ok(lost.n >= 30 && lost.worst < 0.3, `the camera keeps him in view when he falls in the tube (at most ${lost.worst.toFixed(2)} s hidden, ${lost.n} falls)`);
  ok(ducks.early <= 1 && ducks.late >= 9, `a duck dive in time is safe, one at the last moment is not (rolled ${ducks.early} and ${ducks.late} of 12)`);
  ok(free.dives >= 10 && free.rolled <= 1 && !free.stillCaught && free.longest < 2.4 && free.carried < 4, `diving when the wave has got him lets it roll over (at most ${free.longest.toFixed(1)} s down, ${free.carried.toFixed(1)} m along, ${free.dives} dives)`);
  ok(near.least > -0.5 && near.later < 0.1, `a wave called in early keeps its distance (${near.least.toFixed(1)} m to spare), a late one comes late`);
  ok(wet.barrels > 100 && wet.wrong === 0 && wet.shut < wet.barrels / 100, `under water or in the air under the lip is told apart (${wet.wrong} wrong, ${wet.barrels} points in barrels)`);
  console.log(fails ? `${fails} FAILED` : "all ok");
  process.exit(fails ? 1 : 0);
}
