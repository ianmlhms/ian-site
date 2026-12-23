/* Surf Spot: a bug hunt that plays like a human (4 Dec 2026). No autopilot, no pose: a "human" driver that only uses what a player
 * sees (the HUD status line, the arrow to the peak, the tutorial card, whether he lies or stands, roughly where the curl is), reacts
 * after 200-450 ms, makes mistakes, and presses real keys (keyboard) or real pointer events on the touch buttons (touch). Meanwhile an
 * in-page monitor logs: console / page errors, NaN / Infinity in the state or the camera, the camera under water when it should not be,
 * the rider off screen or tiny, modes that never end, HUD boxes overlapping, broken HUD text (undefined / NaN / {s}), HUD points above the
 * wave card's, tutorial steps that never finish, keys without an effect, GPU memory growth (three.js geometries / textures), frame time.
 * Screenshots at suspicious moments (one per issue kind and 8 s) and every --every ms.
 *
 *   node scripts/surf/human-hunt.mjs <outdir> --scenario first|masher|clumsy|lifecycle|long|heat|session [--browser chromium|webkit]
 *        [--size desktop|ipad-l|ipad-p|phone] [--secs 120] [--seed 7] [--q low|medium|high] [--every 0] [--lang en]
 * Run it through the browser slots: BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node scripts/surf/human-hunt.mjs ...
 * Prints one JSON summary line at the end (issues by kind, counts) and writes <outdir>/log.txt + issues.json. */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer, createBackend, mockSupabase, mockRealtime } from "../flows/lib.mjs";

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf("--" + k); return i >= 0 ? a[i + 1] : d; };
const OUT = a[0] && !a[0].startsWith("--") ? a[0] : "/tmp/surf-hunt";
fs.mkdirSync(OUT, { recursive: true });
const SCEN = opt("scenario", "first");
const BROWSER = opt("browser", "chromium");
const SIZE = opt("size", "desktop");
const SECS = +opt("secs", 120);
const SEED = +opt("seed", 7);
const Q = opt("q", "medium");
const EVERY = +opt("every", 0);
const LANG = opt("lang", "");
const SIZES = { desktop: [1440, 900, false], "ipad-l": [1180, 820, true], "ipad-p": [820, 1180, true], phone: [874, 402, true] };
const [W, H, TOUCH] = SIZES[SIZE];

let rs = SEED * 7919 + 13;
const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a hard stop: never hang a shared machine (Playwright closes its browsers on exit)
setTimeout(() => { console.log(JSON.stringify({ scenario: SCEN, error: "watchdog: run took too long" })); process.exit(3); }, (SECS + 300) * 1000).unref();

process.env.FLOW_BROWSER = BROWSER === "webkit" ? "webkit" : "chromium";
const browser = await launchBrowser({ fullChromium: true });
const { server, origin } = await startServer();
const context = await browser.newContext({ viewport: { width: W, height: H }, screenSize: { width: W, height: H }, deviceScaleFactor: TOUCH ? 2 : 1, hasTouch: TOUCH, isMobile: TOUCH, locale: LANG === "en" ? "en-US" : "lb-LU" });
await mockSupabase(context, createBackend({ tables: { scores: () => [], game_saves: () => [] } }));
await mockRealtime(context, {});
const page = await context.newPage();
const logLines = [];
const log = (s) => { const line = `${((Date.now() - T0) / 1000).toFixed(1)}s ${s}`; logLines.push(line); if (process.env.HUNT_VERBOSE) console.log(line); };
const issues = [];
const shotAt = {};
let shotN = 0;
async function shot(tag) {
  shotN++;
  const f = path.join(OUT, `${String(shotN).padStart(3, "0")}-${tag}.png`);
  try { await page.screenshot({ path: f, timeout: 8000 }); } catch (error) { log(`shot failed ${tag}: ${error.message}`); }
  return f;
}
function issue(kind, detail) {
  issues.push({ t: +((Date.now() - T0) / 1000).toFixed(1), kind, detail });
  log(`ISSUE ${kind} ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
}
page.on("pageerror", (e) => issue("pageerror", String(e.message || e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { const t = m.text(); if (!/GPU stall|GL Driver Message|WebGL: too many errors|Autofocus/.test(t)) issue(m.type() === "error" ? "console-error" : "console-warn", t.slice(0, 300)); } });

const T0 = Date.now();
const qs = `debug=1&nocount=1&q=${Q}&seed=${SEED}${SCEN === "first" ? "" : "&tut=0"}${LANG === "en" ? "&lang=en" : ""}`;
await page.goto(`${origin}/pb/surf.html?${qs}`);
await page.waitForFunction(() => (window.__surf && document.documentElement.dataset.surfReady === "1") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
const bootErr = await page.evaluate(() => document.documentElement.dataset.bootError || "");
if (bootErr) issue("boot", bootErr);

/* ---------------- the in-page monitor ---------------- */
await page.evaluate(() => {
  const S = window.__surf, THREE = window.THREE;
  const M = window.__hunt = { issues: [], n: 0, modeSince: 0, lastMode: "", tutSince: 0, tutStep: "", v: new THREE.Vector3(), keys: [], lat: [], gpu0: null, maxGeo: 0, maxTex: 0, fx: 0, frameMs: [], seenCard: "" };
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  const flag = (kind, detail) => { M.issues.push({ kind, detail, mode: S.player.s.mode, t: performance.now() }); };
  const vis = (e) => e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > 0.05;
  // key -> effect latency (the game's reaction to a real key)
  const downKeys = new Set();
  window.addEventListener("keyup", (e) => downKeys.delete(e.code), true);
  window.addEventListener("keydown", (e) => { if (e.repeat) return; downKeys.add(e.code); const s = S.player.s; const opp = { KeyA: ["KeyD", "ArrowRight"], ArrowLeft: ["KeyD", "ArrowRight"], KeyD: ["KeyA", "ArrowLeft"], ArrowRight: ["KeyA", "ArrowLeft"], KeyW: ["KeyS", "ArrowDown"], ArrowUp: ["KeyS", "ArrowDown"] }[e.code] || []; if (opp.some((c) => downKeys.has(c))) return; if (/KeyW|ArrowUp/.test(e.code) && (s.paddling > 0.98 || s.pump > 0.98)) return; if (/KeyS|ArrowDown/.test(e.code) && s.mode === "paddle" && s.duckCool > 0) return; M.keys.push({ code: e.code, t: performance.now(), mode: s.mode, phi: s.phi, paddling: s.paddling, crouch: s.crouch, pump: s.pump, caught: s.caught, phase: S.game.phase, paused: S.game.paused, help: !document.querySelector(".shelp").hidden, focus: document.activeElement ? document.activeElement.tagName + "." + document.activeElement.className : "" }); }, true);
  const checkKeys = () => {
    const s = S.player.s, now = performance.now();
    M.keys = M.keys.filter((k) => {
      if (k.phase !== "play" || k.paused || k.help) return false;
      const age = now - k.t;
      let done = false, relevant = true;
      if (["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(k.code)) { relevant = ["paddle", "ride", "duck", "air"].includes(k.mode); done = Math.abs(s.phi - k.phi) > 0.01 || s.mode !== k.mode || (s.mode === "air" && Math.abs(s.spin) > 0.01) || (s.mode === "air"); }
      else if (["KeyW", "ArrowUp"].includes(k.code)) { relevant = ["paddle", "ride"].includes(k.mode); done = s.paddling > k.paddling + 0.01 || s.pump > k.pump + 0.01 || s.mode !== k.mode; }
      else if (["KeyS", "ArrowDown"].includes(k.code)) { relevant = ["paddle", "ride"].includes(k.mode); done = s.mode !== k.mode || s.crouch > k.crouch + 0.01 || s.mode === "duck"; }
      else if (k.code === "Space") { relevant = k.caught && k.mode === "paddle"; done = s.mode !== "paddle"; }
      else relevant = false;
      if (!relevant) return false;
      if (done) { M.lat.push({ code: k.code, ms: Math.round(age), mode: k.mode }); return false; }
      const opposite = { KeyA: ["KeyD", "ArrowRight"], ArrowLeft: ["KeyD", "ArrowRight"], KeyD: ["KeyA", "ArrowLeft"], ArrowRight: ["KeyA", "ArrowLeft"] }[k.code] || [];
      if (opposite.some((c) => downKeys.has(c)) || !downKeys.has(k.code) && age < 120) return false;      // both held = no steer (right)
      if (age > 400) { flag("no-reaction", `${k.code} in ${k.mode} (focus ${k.focus}) -> nothing after 400 ms (now ${s.mode})`); return false; }
      return true;
    });
  };
  const names = { status: "#hudStatus", nav: "#hudNav", pop: "#hudPop.show", banner: "#hudBanner.show", toast: "#hudToast.show", card: "#waveCard", tut: ".stut", tl: "#hudPts", btns: ".shud .hud-btns", clock: "#hudClock", pad: "#touchControls .pad", tbtns: "#touchControls .btns" };
  const hudCheck = () => {
    const rects = [];
    for (const [k, sel] of Object.entries(names)) {
      const e = document.querySelector(sel);
      if (!vis(e) || !e.textContent.trim() && !["pad", "tbtns", "btns"].includes(k)) continue;
      // text lines: the box of the text itself (the status line is a full-width block that pulses)
      let r = e.getBoundingClientRect();
      if (["status", "pop", "banner", "tl"].includes(k)) { const rg = document.createRange(); rg.selectNodeContents(e); r = rg.getBoundingClientRect(); }
      if (r.width < 2 || r.height < 2) continue;
      rects.push({ k, r, text: e.textContent.trim().slice(0, 40) });
      if (/undefined|NaN|null|\{[a-z]+\}|Infinity/.test(e.textContent)) flag("bad-text", `${k}: ${e.textContent.trim().slice(0, 80)}`);
      if (r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2) flag("hud-offscreen", `${k} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} '${e.textContent.trim().slice(0, 30)}'`);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const A = rects[i].r, B = rects[j].r;
      const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      if (ox > 4 && oy > 4) flag("hud-overlap", `${rects[i].k}('${rects[i].text}') x ${rects[j].k}('${rects[j].text}') ${Math.round(ox)}x${Math.round(oy)}`);
    }
  };
  let tick = 0;
  setInterval(() => {
    try {
      tick++;
      const g = S.game, s = S.player.s, cam = S.camera;
      checkKeys();
      if (tick % 5 === 0) hudCheck();
      const mem = S.renderer.info.memory;
      if (!M.gpu0 && g.phase === "play") M.gpu0 = { geo: mem.geometries, tex: mem.textures };
      M.maxGeo = Math.max(M.maxGeo, mem.geometries); M.maxTex = Math.max(M.maxTex, mem.textures);
      M.fx = Math.max(M.fx, S.effects.alive || 0);
      M.frameMs.push(S.perf.ms);
      if (g.phase !== "play" || g.paused || document.hidden) { M.lastMode = ""; return; }
      M.n++;
      for (const k of ["x", "y", "z", "vx", "vz", "vy", "phi", "speed"]) if (!Number.isFinite(s[k])) flag("nan", `s.${k}=${s[k]}`);
      for (const k of ["x", "y", "z"]) if (!Number.isFinite(cam.position[k])) flag("nan", `camera.${k}`);
      // modes that should end
      if (s.mode !== M.lastMode) { M.lastMode = s.mode; M.modeSince = performance.now(); }
      const inMode = (performance.now() - M.modeSince) / 1000;
      const maxT = { duck: 5, wipe: 5, fall: 4, air: 7 }[s.mode];
      if (maxT && inMode > maxT) { flag("stuck-mode", `${s.mode} for ${inMode.toFixed(1)} s`); M.modeSince = performance.now(); }
      // the camera: under water (not on purpose), inside the water while riding, too far / too close
      S.ocean.sample(cam.position.x, cam.position.z, cam.position.y + 0.05, smp);
      const camUnder = S.ocean.inWater(cam.position.x, cam.position.y + 0.05, cam.position.z);
      if (camUnder && !["duck", "wipe", "fall"].includes(s.mode)) flag("cam-under", `cam ${cam.position.y.toFixed(2)} < water ${smp.y.toFixed(2)} mode ${s.mode} inTube ${s.inTube}`);
      const d = Math.hypot(cam.position.x - s.x, cam.position.y - s.y, cam.position.z - s.z);
      if (!["wipe", "fall"].includes(s.mode) && (d > 14 || d < 1.2)) flag("cam-dist", `${d.toFixed(1)} m in ${s.mode}`);
      // is he hidden behind water (or is only one of the two under it)?
      const camIn = cam.position.y < S.ocean.sample(cam.position.x, cam.position.z, cam.position.y, smp).y;
      let hid = false;
      if (camIn) for (let u = 0.05; u <= 1 && !hid; u += 0.0791) { const y = cam.position.y + (s.y + 0.45 - cam.position.y) * u; hid = y - 0.3 > S.ocean.sample(cam.position.x + (s.x - cam.position.x) * u, cam.position.z + (s.z - cam.position.z) * u, y, smp).y; }      // (air, or a wave's wall, between them)
      else for (let u = 0.05; u < 0.9 && !hid; u += 0.085) { const y = cam.position.y + (s.y + (["wipe", "fall"].includes(s.mode) && s.rise > 0.8 ? 1.3 : 0.45) - cam.position.y) * u; hid = S.ocean.sample(cam.position.x + (s.x - cam.position.x) * u, cam.position.z + (s.z - cam.position.z) * u, y, smp).y > y + 0.1; }
      if (!hid || !M.hidSince) M.hidSince = hid ? S.ocean.time : 0;      // (the game's clock: a screenshot stops the page for a while)
      else if (S.ocean.time - M.hidSince > 0.4) { flag("rider-hidden", `in ${s.mode}, cam ${camIn ? "under" : "above"} water`); M.hidSince = S.ocean.time + 2; }
      // the rider on screen
      if (!g.freeze) {
        M.v.set(s.x, s.y + (["wipe", "fall", "duck"].includes(s.mode) ? 0.3 : 0.7), s.z).project(cam);
        if (M.v.z > 1 || Math.abs(M.v.x) > 0.95 || Math.abs(M.v.y) > 0.95) flag("rider-offscreen", `ndc ${M.v.x.toFixed(2)},${M.v.y.toFixed(2)},${M.v.z.toFixed(2)} mode ${s.mode}`);
      }
      // rider far from the play area
      if (Math.abs(s.x) > 600 || s.z > 400 || s.z < -260) flag("far-away", `x ${s.x.toFixed(0)} z ${s.z.toFixed(0)} mode ${s.mode}`);
      // below the sea bed / on the beach
      if (s.mode === "paddle" && s.z < -200) flag("on-beach", `z ${s.z.toFixed(0)} y ${s.y.toFixed(2)}`);
      // HUD points while riding: never above what the wave card will say (checked when the card shows)
      const cardEl = document.querySelector("#waveCard");
      if (!cardEl.hidden) {
        const txt = cardEl.innerText.replace(/\s+/g, " ");
        if (txt !== M.seenCard) { M.seenCard = txt; M.cards = (M.cards || 0) + 1; const last = S.stats.lastWave; const b = cardEl.querySelector(".wc-row b"); const shown = b ? +b.textContent.replace(/[^\d]/g, "") : -1; if (shown !== Math.round(last)) flag("card-score", `card ${shown} vs stats ${last}`); }
      }
      // tutorial stuck on a step
      const st = S.tutorial.stepId;
      if (st !== M.tutStep) { M.tutStep = st; M.tutSince = performance.now(); }
      else if (st && (performance.now() - M.tutSince) / 1000 > 100) { flag("tut-stuck", `step ${st} for 100 s`); M.tutSince = performance.now(); }
      if (M.frameMs.length > 4000) M.frameMs.splice(0, 2000);
    } catch (error) { flag("monitor-error", String(error && error.message)); }
  }, 100);
});

/* ---------------- the human's view of the game (only what a player could see / feel) ---------------- */
const view = () => page.evaluate(() => {
  const S = window.__surf, s = S.player.s, g = S.game;
  const q = (sel) => document.querySelector(sel);
  const visible = (e) => e && !e.hidden && e.offsetParent !== null;
  let curl = null, h = 3, frac = 0;
  const w = s.waveId ? S.ocean.waves.find((x) => x.id === s.waveId) : null;
  if (w) { curl = S.ocean.peelX(w) - s.x; const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 }; S.ocean.sample(s.x, s.z, s.y + 0.3, smp); h = smp.h || 3; frac = smp.h ? s.y / smp.h : 0; }
  const arrow = q("#hudArrow");
  const m = /rotate\(([-\d.]+)rad\)/.exec(arrow ? arrow.style.transform : "");
  return {
    phase: g.phase, paused: g.paused, mode: s.mode, phi: s.phi, speed: s.speed, inTube: s.inTube, caught: s.caught, x: s.x, z: s.z,
    status: q("#hudStatus").textContent, statusCls: q("#hudStatus").className, banner: q("#hudBanner").className.includes("show") ? q("#hudBanner").textContent : "",
    nav: visible(q("#hudNav")) && m ? +m[1] : null, navDist: q("#hudDist").textContent,
    tut: S.tutorial.active ? S.tutorial.stepId : "", tutText: S.tutorial.active ? q("#tutText").textContent : "",
    menu: !q(".smenu").hidden, help: !q(".shelp").hidden, result: !q(".sresult").hidden, card: !q("#waveCard").hidden,
    curl, h, frac, takeoffs: S.stats.takeoffs, wipes: S.stats.wipes, scores: S.stats.scores.slice(), heatLeft: g.heatLeft, mode2: g.mode,
  };
});

/* ---------------- input: keyboard or touch (pointer events on the real buttons) ---------------- */
const held = new Set();
const KEY = { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", jump: "Space" };
const ALT = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" };
let useArrows = false;
const touchIds = { left: 41, right: 41, up: 42, down: 43, jump: 44 };
async function touchDown(k) {
  await page.evaluate(({ k, id }) => {
    const pad = document.querySelector("#touchControls .pad");
    const sel = k === "left" || k === "right" ? pad : document.querySelector(`#touchControls [data-btn="${k}"]`);
    if (!sel) return;
    const r = sel.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    // the element really under the thumb (a HUD box on top of a button would take the touch)
    const top = document.elementFromPoint(cx, cy);
    if (top && top !== sel && !sel.contains(top)) { window.__hunt.issues.push({ kind: "touch-blocked", detail: `${k} under ${top.tagName}.${top.className}`, mode: window.__surf.player.s.mode, t: performance.now() }); }
    sel.dispatchEvent(new PointerEvent("pointerdown", { pointerId: id, clientX: cx, clientY: cy, bubbles: true, pointerType: "touch", isPrimary: false }));
    if (k === "left" || k === "right") sel.dispatchEvent(new PointerEvent("pointermove", { pointerId: id, clientX: cx + (k === "right" ? 55 : -55), clientY: cy, bubbles: true, pointerType: "touch" }));
  }, { k, id: touchIds[k] });
}
async function touchUp(k) {
  await page.evaluate(({ k, id }) => {
    const sel = k === "left" || k === "right" ? document.querySelector("#touchControls .pad") : document.querySelector(`#touchControls [data-btn="${k}"]`);
    if (sel) sel.dispatchEvent(new PointerEvent("pointerup", { pointerId: id, bubbles: true, pointerType: "touch" }));
  }, { k, id: touchIds[k] });
}
async function press(k, on) {
  if (on === held.has(k)) return;
  if (on) held.add(k); else held.delete(k);
  if (TOUCH) { if (k === "left" || k === "right") { const other = k === "left" ? "right" : "left"; if (on && held.has(other)) { held.delete(other); } } return on ? touchDown(k) : touchUp(k); }
  const code = useArrows && ALT[k] ? ALT[k] : KEY[k];
  return on ? page.keyboard.down(code) : page.keyboard.up(code);
}
async function tap(k, ms = 90) { await press(k, true); await sleep(ms); await press(k, false); }
async function releaseAll() { for (const k of [...held]) await press(k, false); }
async function key(code) { await page.keyboard.press(code); }

/* reaction delay: a human acts on what he saw ~200-450 ms ago */
const react = () => sleep(200 + rnd() * 250);

/* ---------------- the human driver ---------------- */
const P = { skill: 0.6, clumsy: 0, masher: 0 };
let rideStyle = { line: 0, nextTurn: 0, turnDir: 1, nextJump: 0 };
async function humanStep(v) {
  if (v.phase !== "play" || v.paused || v.menu || v.help) { await releaseAll(); return; }
  const tutStatus = v.tut ? v.tutText : "";
  if (v.mode === "paddle") {
    rideStyle = { line: 0, nextTurn: Date.now() + 800 + rnd() * 1200, turnDir: 1, nextJump: Date.now() + 2500 + rnd() * 4000 };
    if (/ënnerdauchen|duck dive|Dauch/i.test(v.status + tutStatus) && rnd() < 0.85) { await react(); await tap("down", 120); return; }
    if (/Opstoen|Pop up/i.test(v.status) || v.caught) { await react(); if (rnd() < 0.9 - P.clumsy * 0.4) await tap("jump", 100); return; }
    if (/Strand|beach/i.test(v.status + tutStatus) || /Paddel!|Paddle!/.test(v.status) || (v.nav === null && /^Elo!|^Now!/.test(v.tutText))) {
      // turn to the beach (phi -pi/2) and paddle
      const err = Math.atan2(Math.sin(-Math.PI / 2 - v.phi), Math.cos(-Math.PI / 2 - v.phi));
      await press("up", true);
      if (Math.abs(err) > 0.25) { await press(err > 0 ? "right" : "left", true); await sleep(Math.min(700, Math.abs(err) / 1.9 * 1000 * (0.8 + rnd() * 0.5))); await press("left", false); await press("right", false); }
      return;
    }
    if (v.nav !== null) {
      // follow the arrow: + = to the right
      const a = v.nav;
      await press("up", true);
      if (Math.abs(a) > 0.3) { const dir = (a > 0) !== (rnd() < P.clumsy * 0.25) ? "right" : "left"; await press(dir, true); await sleep(150 + Math.min(600, Math.abs(a) * 300)); await press(dir, false); }
      return;
    }
    // waiting at the peak: face out to sea, idle; sometimes fidget
    await press("up", false);
    if (rnd() < 0.1) await tap(rnd() < 0.5 ? "left" : "right", 150);
    return;
  }
  if (v.mode === "ride") {
    await press("up", false);
    const now = Date.now();
    // the line: mostly down the line (+x = phi 0), weaving up and down the face; a clumsy rider points at the beach / the wrong way
    let targetPhi;
    if (P.clumsy > 0.5 && rnd() < 0.02) rideStyle.line = [-Math.PI / 2, Math.PI, 0.9, -1.2][Math.floor(rnd() * 4)];
    if (now > rideStyle.nextTurn) { rideStyle.turnDir *= -1; rideStyle.nextTurn = now + 700 + rnd() * 1300; }
    targetPhi = rideStyle.line || (rideStyle.turnDir > 0 ? 0.55 : -0.6);
    // too low on the face / too high: correct (a player sees it)
    if (!rideStyle.line) { if (v.frac < 0.25) targetPhi = 0.7; if (v.frac > 0.85) targetPhi = -0.7; if (v.curl !== null && v.curl > -1.5) targetPhi -= 0.2; }
    const err = Math.atan2(Math.sin(targetPhi - v.phi), Math.cos(targetPhi - v.phi));
    if (Math.abs(err) > 0.15) { const dir = err > 0 ? "right" : "left"; await press(dir === "right" ? "left" : "right", false); await press(dir, true); }
    else { await press("left", false); await press("right", false); }
    if (rnd() < 0.15 * P.skill) await press("up", true);       // pump now and then
    // crouch near the curl (the guide's barrel step says so: hold it), else now and then
    if (/Méi séier|Faster/.test(v.status)) { await react(); await press("down", false); await press("up", true); }
    else if (v.curl !== null && (v.tut === "tube" || v.inTube ? v.curl > -9 : v.curl > -3 && rnd() < 0.4)) await press("down", true); else await press("down", false);
    if (now > rideStyle.nextJump && rnd() < 0.3) { rideStyle.nextJump = now + 3000 + rnd() * 5000; await tap("jump", 80); if (rnd() < 0.5) { await sleep(120); await press(rnd() < 0.5 ? "left" : "right", true); await sleep(250 + rnd() * 300); await releaseAll(); } }
    return;
  }
  if (v.mode === "air") {
    if (rnd() < 0.3) await press("down", true);
    if (rnd() < 0.15) await tap("jump", 60);
    return;
  }
  await releaseAll();
}

/* the masher: random keys, two directions at once, transitions spammed */
async function mash() {
  const r = rnd();
  if (r < 0.2) { await press("left", true); await press("right", true); await sleep(200 + rnd() * 600); await press("left", false); await press("right", false); }
  else if (r < 0.35) { for (let i = 0; i < 5; i++) { await tap("jump", 30); await sleep(40); } }
  else if (r < 0.45) { for (let i = 0; i < 4; i++) { await tap("down", 40); await sleep(60); } }
  else if (r < 0.5 && !TOUCH) { await key("Escape"); await sleep(80 + rnd() * 400); await key("Escape"); }
  else if (r < 0.54 && !TOUCH) { await key("KeyH"); await sleep(300 + rnd() * 700); await key(rnd() < 0.5 ? "KeyH" : "Escape"); }
  else if (r < 0.58 && !TOUCH) { await key("KeyP"); await sleep(100); await key("KeyP"); }
  else if (r < 0.62) { if (!TOUCH) await key("KeyR"); else await page.click('.shud [data-act="peak"]').catch(() => {}); }
  else if (r < 0.66 && !TOUCH) { await key("KeyT"); await key("KeyG"); }
  else if (r < 0.69 && !TOUCH) { await key("KeyM"); }
  else if (r < 0.72 && !TOUCH) { await key("Enter"); }
  else if (r < 0.8) { await press("up", true); await press("down", true); await sleep(300); await press("up", false); await press("down", false); }
  else { const ks = ["left", "right", "up", "down", "jump"]; const k = ks[Math.floor(rnd() * ks.length)]; await tap(k, 50 + rnd() * 400); }
}

/* ---------------- monitor polling, screenshots ---------------- */
let monCursor = 0;
const kindsLast = {};
async function pollMonitor() {
  const r = await page.evaluate((c) => { const M = window.__hunt; return { list: M.issues.slice(c), n: M.issues.length }; }, monCursor).catch(() => ({ list: [], n: monCursor }));
  monCursor = r.n;
  for (const it of r.list) {
    issue(it.kind, `${it.detail} [mode ${it.mode}]`);
    const now = Date.now();
    if (!kindsLast[it.kind] || now - kindsLast[it.kind] > 8000) { kindsLast[it.kind] = now; await shot(it.kind); }
  }
}

async function startFromMenu(mode) {
  await page.waitForFunction(() => !document.querySelector(".smenu").hidden, null, { timeout: 20000 });
  await sleep(500 + rnd() * 800);
  if (TOUCH) await page.tap(`.smenu [data-mode="${mode}"]`); else await page.click(`.smenu [data-mode="${mode}"]`);
  await page.waitForFunction(() => window.__surf.game.phase === "play", null, { timeout: 20000 });
}

/* lifecycle tricks */
async function fakeHidden(ms) {
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("blur")); });
  await sleep(ms);
  await page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
}

/* ---------------- scenarios ---------------- */
let lastShot = Date.now();
async function loop(secs, { masher = 0, extra = null } = {}) {
  const end = Date.now() + secs * 1000;
  let prev = null, lastExtra = Date.now();
  while (Date.now() < end) {
    const v = await view().catch((e) => { issue("view-error", e.message); return null; });
    if (!v) { await sleep(500); continue; }
    if (prev && prev.mode !== v.mode) log(`mode ${prev.mode} -> ${v.mode} status='${v.status}' banner='${v.banner}' x=${v.x.toFixed(0)} z=${v.z.toFixed(0)}`);
    if (prev && v.tut !== prev.tut) log(`tutorial ${prev.tut} -> ${v.tut}`);
    if (v.result && (!prev || !prev.result)) { log(`RESULT scores ${JSON.stringify(v.scores)}`); await shot("result"); }
    if (v.card && (!prev || !prev.card)) { log(`CARD scores ${JSON.stringify(v.scores)}`); await shot("card"); }
    prev = v;
    if (v.result) { await sleep(1500 + rnd() * 1500); if (rnd() < 0.7) { if (TOUCH) await page.tap('.sresult [data-r="again"]'); else await key("Enter"); } else { if (TOUCH) await page.tap('.sresult [data-r="menu"]'); else await page.click('.sresult [data-r="menu"]'); await startFromMenu(rnd() < 0.5 ? "heat" : "free"); } continue; }
    if (v.phase === "menu" && v.menu) { await startFromMenu("heat"); continue; }
    if (v.help && !TOUCH && rnd() < 0.3) await key("Escape");
    if (v.menu && v.phase === "play" && rnd() < 0.3) { if (TOUCH) await page.tap("#menuResume").catch(() => {}); else await key("Escape"); }
    if (masher && rnd() < masher) await mash(); else await humanStep(v);
    if (extra && Date.now() - lastExtra > extra.every) { lastExtra = Date.now(); await extra.fn(v); }
    await pollMonitor();
    if (EVERY && Date.now() - lastShot > EVERY) { lastShot = Date.now(); await shot(`play-${v.mode}`); }
    await sleep(60 + rnd() * 80);
  }
  await releaseAll();
}

const scenarios = {
  // a first-timer: the tutorial runs (no ?tut=0), he follows it with human timing, then plays a heat
  async first() {
    await startFromMenu(rnd() < 0.5 ? "free" : "heat");
    P.skill = 0.5; P.clumsy = 0.3;
    await loop(SECS, { masher: 0.05 });
  },
  // the masher: keys at random, both directions at once, pause / help / restart spam, keys during transitions
  async masher() {
    await startFromMenu("heat");
    P.skill = 0.4; P.clumsy = 0.5;
    await loop(SECS, { masher: 0.45 });
  },
  // the clumsy rider: bad paddling, rides into the whitewater / the wrong way / over the back, off the map, sits still, duck spam
  async clumsy() {
    await startFromMenu("free");
    P.skill = 0.2; P.clumsy = 1;
    const phases = [
      ["normal", 0.3], ["still", 0.12], ["offmap-left", 0.12], ["duckspam", 0.08], ["normal", 0.2], ["offmap-beach", 0.1], ["normal", 0.08],
    ];
    for (const [ph, share] of phases) {
      const secs = SECS * share;
      log(`clumsy phase ${ph}`);
      if (ph === "normal") await loop(secs, { masher: 0.05 });
      else if (ph === "still") { await releaseAll(); const end = Date.now() + secs * 1000; while (Date.now() < end) { await pollMonitor(); await sleep(500); } await shot("still-end"); }
      else if (ph === "offmap-left") { await press("left", true); await sleep(1300); await press("left", false); await press("up", true); const end = Date.now() + secs * 1000; while (Date.now() < end) { await pollMonitor(); await sleep(500); } await releaseAll(); await shot("offmap-left"); }
      else if (ph === "offmap-beach") { const end = Date.now() + secs * 1000; while (Date.now() < end) { const v = await view(); if (v.mode === "paddle") { const err = Math.atan2(Math.sin(-Math.PI / 2 - v.phi), Math.cos(-Math.PI / 2 - v.phi)); await press("up", true); if (Math.abs(err) > 0.2) { await press(err > 0 ? "right" : "left", true); await sleep(200); await press("left", false); await press("right", false); } } else await humanStep(v); await pollMonitor(); await sleep(150); } await releaseAll(); await shot("offmap-beach"); }
      else if (ph === "duckspam") { const end = Date.now() + secs * 1000; while (Date.now() < end) { await tap("down", 60); await sleep(150 + rnd() * 200); await pollMonitor(); } }
    }
  },
  // lifecycle: tab-out mid-ride and mid-air, resize / rotate, quality switch, sound, language switch, pause mid-air
  async lifecycle() {
    await startFromMenu("free");
    P.skill = 0.6;
    let k = 0;
    await loop(SECS, { extra: { every: 7000, async fn(v) {
      k++;
      const what = ["hide", "resize", "gfx", "sound", "lang", "blur", "pause-air", "hide-air"][k % 8];
      log(`lifecycle ${what} in ${v.mode}`);
      if (what === "hide" || (what === "hide-air" && v.mode === "air")) { await fakeHidden(1500 + rnd() * 2000); await sleep(300); await shot(`after-${what}`); }
      else if (what === "resize") { const sz = (k / 8) % 2 < 1 ? [H, W] : [W, H]; await page.setViewportSize({ width: sz[0], height: sz[1] }); await sleep(800); await shot("after-resize"); }
      else if (what === "gfx") { await page.evaluate(() => window.__surf.openMenu()); await sleep(300); const lv = ["low", "high", "medium", "auto"][k % 4]; await page.selectOption("#selGfx", lv); await sleep(400); if (TOUCH) await page.tap("#menuResume"); else await key("Escape"); await sleep(1000); await shot(`after-gfx-${lv}`); }
      else if (what === "sound") { if (!TOUCH) { await key("KeyM"); await sleep(200); await key("KeyM"); } }
      else if (what === "lang") { await page.evaluate(() => { const L = window.SiteLang; if (L) L.set(L.get() === "en" ? "lb" : "en"); }); await sleep(800); await shot("after-lang"); }
      else if (what === "blur") { await page.evaluate(() => window.dispatchEvent(new Event("blur"))); }
      else if (what === "pause-air" && !TOUCH) { await key("Escape"); await sleep(1200); await key("Escape"); }
    } } });
    await page.setViewportSize({ width: W, height: H });
  },
  // a long heat session: heats one after another (result -> again), memory / frame time / drift
  async long() {
    await startFromMenu("heat");
    P.skill = 0.7; P.clumsy = 0.1;
    await loop(SECS, { masher: 0.03 });
  },
  // a heat to the end, then the result, best scores saved (signed out), a reload: the menu shows the best
  async heat() {
    await startFromMenu("heat");
    P.skill = 0.7;
    await page.evaluate(() => { window.__surf.game.heatLeft = Math.min(window.__surf.game.heatLeft, 70); });
    await loop(Math.min(SECS, 100));
    const before = await page.evaluate(() => ({ progress: window.__surf.progress(), scores: window.__surf.stats.scores }));
    log(`progress before reload ${JSON.stringify(before)}`);
    await sleep(2500);
    await page.reload();
    await page.waitForFunction(() => window.__surf && document.documentElement.dataset.surfReady === "1", null, { timeout: 120000 });
    await sleep(800);
    const after = await page.evaluate(() => ({ progress: window.__surf.progress(), bestHeat: document.querySelector("#bestHeat").textContent, bestWave: document.querySelector("#bestWave").textContent }));
    log(`after reload ${JSON.stringify(after)}`);
    if (before.progress.wave > 0 && !after.bestWave) issue("best-not-saved", JSON.stringify({ before: before.progress, after }));
    await shot("menu-after-reload");
  },
};

const fn = scenarios[SCEN];
if (!fn) { console.error("unknown scenario " + SCEN); process.exit(2); }
try { await fn(); } catch (error) { issue("driver-error", String(error && error.stack || error).slice(0, 400)); await shot("driver-error"); }
await pollMonitor();
const fin = await page.evaluate(() => {
  const S = window.__surf, M = window.__hunt;
  const fm = M.frameMs.slice().sort((x, y) => x - y);
  const lat = M.lat.map((l) => l.ms).sort((x, y) => x - y);
  return {
    samples: M.n, takeoffs: S.stats.takeoffs, wipes: S.stats.wipes, scores: S.stats.scores, lands: S.stats.lands, moves: S.stats.moves.length,
    gpu0: M.gpu0, gpuNow: { geo: S.renderer.info.memory.geometries, tex: S.renderer.info.memory.textures }, maxGeo: M.maxGeo, maxTex: M.maxTex,
    fxMax: M.fx, frameP50: fm[Math.floor(fm.length / 2)], frameP95: fm[Math.floor(fm.length * 0.95)],
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
    latP50: lat[Math.floor(lat.length / 2)], latP95: lat[Math.floor(lat.length * 0.95)], latN: lat.length,
    tut: S.tutorial.st.log, progress: S.progress(), log: S.stats.log.slice(-25), quality: S.quality, phase: S.game.phase,
  };
}).catch((e) => ({ error: e.message }));
await shot("end");
const byKind = {};
for (const it of issues) byKind[it.kind] = (byKind[it.kind] || 0) + 1;
fs.writeFileSync(path.join(OUT, "issues.json"), JSON.stringify({ scenario: SCEN, browser: BROWSER, size: SIZE, secs: SECS, byKind, fin, issues }, null, 1));
fs.writeFileSync(path.join(OUT, "log.txt"), logLines.join("\n") + "\n");
console.log(JSON.stringify({ scenario: SCEN, browser: BROWSER, size: SIZE, byKind, takeoffs: fin.takeoffs, wipes: fin.wipes, scores: fin.scores, frameP50: fin.frameP50, frameP95: fin.frameP95, heapMB: fin.heapMB, geo: [fin.gpu0, fin.gpuNow], fxMax: fin.fxMax, lat: [fin.latP50, fin.latP95, fin.latN], tut: fin.tut }));
await browser.close();
server.close();
