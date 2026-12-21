/* Surf Spot: how the top of the wave behaves (21 Dec 2026). Headless: the real ocean and surfer physics, ridden by scripted riders that
 * are dropped onto the face of a breaking wave (like __surf.pose):
 *   neutral  never steers (a beginner who lets go)          turner  bottom turn, up to the top, top turn down (0.25 s reaction)
 *   kicker   straight up and over the back                  topper  tries to ride along the crest
 *   cheater  over the back, then steers back in             masher  random steering, pumping and ollies
 *   slow     drops in slowly, then points the board up the face
 * "On top" = standing more than 0.4 m behind the edge where the face ends (the flat top, the back, the top of a thrown lip).
 * Prints per rider: onTop = share of the time on top, backIns = times per ride he was on top and got back onto the face standing,
 * atEdge = share of the time within 0.3 m of the edge or on top, longest = s on top in one go, overToEnd = s from there to the end of the ride (median).
 *   node scripts/surf/crest-probe.mjs [--root <a pb/surf folder>] [--check]     (--check: the regression test, exit 1 on a failure) */
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const at = args.indexOf("--root");
const ROOT = at >= 0 ? path.resolve(args[at + 1]) : path.resolve(import.meta.dirname, "../../pb/surf");
const mod = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const { createOcean } = await mod("ocean.js");
const { createSurfer } = await mod("surfer.js");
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
  console.log(fails ? `${fails} FAILED` : "all ok");
  process.exit(fails ? 1 : 0);
}
