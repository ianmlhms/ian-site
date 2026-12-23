/* Surf Spot: does a clumsy newcomer stand on a wave within two minutes? (23 Dec 2026)
 * Every run is a first game with an empty save. The bot knows only what the screen says (guide card, status line, arrow, banner). It reads
 * late (0.6-1.5 s), turns the wrong way at first, taps ▲ where it should hold, taps too short, sometimes hits the wrong button and dreams
 * now and then. Two different instructions at once: it follows either. The page runs on a virtual clock without drawing, so
 * two minutes of play take seconds; the input goes through real key / pointer events.
 *
 *   node scripts/surf/newcomer.mjs [--size desktop|ipad|ipad-p|phone] [--runs 20] [--first 1] [--secs 120] [--lang en] [--calm] [--all] [--verbose] [--check]
 * --root <dir>: play another copy of the site (an older version)
 * --calm: a careful beginner (reads quickly, no mistakes)   --all: play on to the end of the guide (time per step)
 * --live <dir>: in real time and drawn, a picture there whenever the instruction changes (--q high: that graphics level)
 * --never stand|turn|paddle|arrow|steer: ignores that instruction (what does the game say then?)
 * --check: exit 1 when fewer than 80 % stand, two instructions were on screen at once, or the card jumped to another one
 * and back within a second. Every device plays its own 20 seeds. */
import path from "node:path";
import { launchBrowser, startServer, createBackend, mockSupabase, mockRealtime } from "../flows/lib.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes(`--${k}`);
const SIZES = { desktop: [1440, 900, false], ipad: [1180, 820, true], "ipad-p": [820, 1180, true], phone: [874, 402, true] };
const SIZE = opt("size", "ipad"), RUNS = +opt("runs", 20), FIRST = +opt("first", 1), SECS = +opt("secs", 120), LANG = opt("lang", "lb");
const LIVE = opt("live", ""), CHUNK_MS = LIVE ? 400 : 1000;
const [W, H, TOUCH] = SIZES[SIZE];
const GOAL = 0.8;

/** The page's own clock: after __clock.take() time only moves in __clock.run(ms), frame by frame, as fast as the computer can. */
function CLOCK() {
  const real = { now: performance.now.bind(performance), date: Date.now, raf: requestAnimationFrame.bind(window), set: setTimeout.bind(window), clear: clearTimeout.bind(window) };
  let isTaken = false, t = 0, date0 = 0, id = 1e6, frames = [];
  const timers = new Map(), FRAME = 1000 / 60;
  performance.now = () => (isTaken ? t : real.now());
  Date.now = () => (isTaken ? date0 + t : real.date());
  window.requestAnimationFrame = (f) => { if (!isTaken) return real.raf(f); frames.push(f); return 0; };
  window.setTimeout = (f, ms = 0, ...a) => { if (!isTaken || typeof f !== "function") return real.set(f, ms, ...a); timers.set(++id, { at: t + ms, f, a }); return id; };
  window.clearTimeout = (i) => { if (!timers.delete(i)) real.clear(i); };
  window.__clock = {
    take() { t = real.now(); date0 = real.date() - t; isTaken = true; },
    run(ms) {
      for (const end = t + ms; t < end;) {
        t += FRAME;
        for (const [i, w] of [...timers]) if (t >= w.at) { timers.delete(i); w.f(...w.a); }
        const list = frames; frames = [];
        for (const f of list) f(t);
      }
    },
  };
}

/** The player, in the page: looks at the screen every 50 ms. */
function PLAYER({ seed, touch, calm, never }) {
  const S = window.__surf, q = (sel) => document.querySelector(sel);
  let rs = seed * 7919 + 13;
  const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const between = (a, b) => a + rnd() * (b - a);
  const chance = (p) => !calm && rnd() < p;
  const seen = (e) => !!e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).visibility !== "hidden";
  const KEY = { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", jump: "Space" };
  const held = new Set();
  const send = (k, on) => {
    if (held.has(k) === on) return;
    if (on) held.add(k); else held.delete(k);
    if (!touch) { window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code: KEY[k], bubbles: true })); return; }
    const isSteer = k === "left" || k === "right", el = isSteer ? q("#touchControls .pad") : q(`#touchControls [data-btn="${k}"]`);
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, id = { left: 41, right: 41, up: 42, down: 43, jump: 44 }[k];
    const ev = (type, dx = 0) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x + dx, clientY: y, bubbles: true, pointerType: "touch" }));
    if (!on) { ev("pointerup"); return; }
    ev("pointerdown");
    if (isSteer) ev("pointermove", (k === "right" ? 1 : -1) * (calm ? 55 : between(25, 60)));       // (a thumb does not push the pad all the way)
  };
  const releases = [];                                    // [time, key]
  const press = (k, sec) => { send(k, true); releases.push([now + sec, k]); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  /** what a line of text tells him to do */
  const meaning = (text) => {
    if (/dauch|duck/i.test(text)) return "duck";
    if (/opstoen|pop up|stand up/i.test(text)) return "stand";
    if (/Waart|Wait/.test(text)) return "wait";
    if (/Dréi dech.*Feil|Turn to.*arrow/.test(text)) return "turn";
    if (/Feil|arrow/i.test(text)) return "arrow";
    if (/Strand|beach/i.test(text)) return "beach";
    if (/Hol déi|Catch the|Paddel|Paddle/.test(text)) return "paddle";
    if (/hock|crouch/i.test(text)) return "crouch";
    if (/sprang|jump/i.test(text)) return "jump";
    if (/Pompel|Pump/.test(text)) return "pump";
    if (/erop|up the wave/.test(text)) return "carve";
    if (/Lenk|Steer/.test(text)) return "steer";
    return null;
  };
  const N = window.__newcomer = { t: 0, steps: [], lines: [], stoodAt: null, rodeAt: null, conflict: 0, falls: [], said: [], flicker: 0 };
  const cards = [];                                       // [text, since, lying or riding]
  let now = 0, aim = null, aimText = "", next = null, choice = 0, choiceT = 0, dreamT = between(8, 20), dreamEnd = 0;
  let said = "", holds = true, tapT = 0, lookT = 0, wrongT = 0, wrongBy = 0, pressT = 0, standing = 0, last = "", lastStep = "", wipes = 0, side = 1, readAt = 0;
  const newAim = (a, text) => {
    aim = a; aimText = text; pressT = now;
    holds = calm || rnd() < (/\bhal|gedréckt|\bhold/i.test(text) ? 0.75 : 0.45);
    wrongT = chance(0.35) ? now + between(0.8, 2.5) : 0; wrongBy = (rnd() < 0.5 ? -1 : 1) * between(1.2, 3);
    side = rnd() < 0.5 ? -1 : 1; lookT = 0;
  };
  const paddle = () => {
    if (holds) { send("up", true); return; }
    if (now >= tapT) { press("up", between(0.12, 0.45)); tapT = now + between(0.5, 1.1); }
  };
  /** turn by `err` rad: a press, then a look at where he points now */
  const turn = (err, slack) => {
    if (now < lookT) return;
    const e = wrap(err + (now < wrongT ? wrongBy : 0));
    if (Math.abs(e) < slack) return;
    const k = (Math.abs(e) > 2.6 ? side : Math.sign(e)) > 0 ? "right" : "left";          // (right behind him: either way round)
    const sec = calm ? Math.min(0.9, Math.abs(e) / 1.9) : Math.min(1.1, Math.abs(e) / 1.9 * between(0.4, 1.4));
    press(k, Math.max(0.08, sec)); lookT = now + sec + (calm ? 0.1 : between(0.25, 0.7));
  };
  const button = (k, sec) => { if (now < pressT) return; press(chance(0.15) ? ["up", "down", "jump"][Math.floor(rnd() * 3)] : k, sec); pressT = now + (calm ? 0.6 : between(0.7, 1.6)); };

  const LOOK_MS = 49, t0 = performance.now();
  (function look() {
    setTimeout(look, LOOK_MS);
    const dt = (performance.now() - t0) / 1000 - now;
    now += dt; N.t = now;
    const s = S.player.s, card = q(".stut"), status = q("#hudStatus"), banner = q("#hudBanner"), arrow = q("#hudArrow");
    const cardText = seen(card) ? q("#tutText").textContent : "", statusText = seen(status) ? status.textContent : "", bad = /show/.test(banner.className) ? banner.textContent : "";
    // the log: what was on screen, how far he got
    const line = `${s.mode}${s.caught ? "*" : ""} | ${cardText} | ${statusText.replace(/\d+/g, "#")} | ${bad} | ${seen(q("#hudNav")) ? q("#hudNavLbl").textContent : ""}`;
    if (line !== last) { last = line; N.lines.push(`${now.toFixed(1)} ${line} | peak ${Math.hypot(16 - s.x, 5 - s.z).toFixed(0)} m, heading ${(s.phi * 57.3).toFixed(0)}, next ${(S.ocean.nextArrival() || { in: 99 }).in.toFixed(1)} s, held ${[...held]}`); }
    if (cardText && (!cards.length || cards[cards.length - 1][0] !== cardText)) {
      cards.push([cardText, now, s.mode]);
      const [a, b, c] = cards.slice(-3);
      if (c && a[0] === c[0] && a[2] === c[2] && b[2] === c[2] && now - b[1] < 1) N.flicker++;
    }
    if (S.tutorial.stepId !== lastStep) { lastStep = S.tutorial.stepId; N.steps.push([lastStep || "end", +now.toFixed(1)]); }
    if (S.stats.wipes > wipes) { wipes = S.stats.wipes; N.falls.push([+now.toFixed(1), s.wipeReason, bad]); }
    if (bad && bad !== said) N.said.push(`${now.toFixed(0)} s: ${bad}`);
    said = bad;
    standing = s.mode === "ride" || s.mode === "air" ? standing + dt : 0;
    if (standing >= 1 && N.stoodAt === null) N.stoodAt = +now.toFixed(1);
    if (standing >= 4 && N.rodeAt === null) N.rodeAt = +now.toFixed(1);
    for (let i = releases.length - 1; i >= 0; i--) if (now >= releases[i][0]) { const [, k] = releases[i]; releases.splice(i, 1); if (!releases.some((r) => r[1] === k)) send(k, false); }
    // what he reads
    const told = [[cardText, meaning(cardText)], [statusText, meaning(statusText)]].filter(([, m]) => m);
    const isTorn = told.length === 2 && told[0][1] !== told[1][1];
    if (isTorn) N.conflict += dt;
    if (now > choiceT) { choice = calm ? 0 : Math.floor(rnd() * 2); choiceT = now + between(2, 4); }
    const pick = told.length ? told[isTorn ? choice : 0] : null;
    const want = pick ? pick[1] : null;
    if (want !== (next ? next[1] : aim) ) { next = pick; readAt = now + (calm ? 0.35 : between(0.6, 1.5)); if (!pick) next = null; }
    if (next && now >= readAt) { for (const k of [...held]) send(k, false); releases.length = 0; newAim(next[1], next[0]); next = null; }
    if (aim && pick && pick[1] === aim && now - pressT > 9 && ["arrow", "turn", "beach", "paddle"].includes(aim)) newAim(aim, pick[0]);      // nothing works: tries again
    if (!calm && now > dreamT) { dreamEnd = now + between(1, 3); dreamT = now + between(12, 25); for (const k of [...held]) send(k, false); releases.length = 0; }
    if (now < dreamEnd || !aim || aim === never) return;
    // what he does
    const m = /rotate\(([-\d.]+)rad\)/.exec(arrow.style.transform), arrowBy = seen(q("#hudNav")) && m ? +m[1] : null;
    const riding = s.mode === "ride", toBeach = wrap(-Math.PI / 2 - s.phi);
    if (aim === "arrow") { if (arrowBy !== null) turn(arrowBy, calm ? 0.2 : 0.45); paddle(); }
    else if (aim === "turn") { if (arrowBy !== null) turn(arrowBy, calm ? 0.2 : 0.45); }
    else if (aim === "beach") { turn(toBeach, calm ? 0.2 : 0.5); paddle(); }
    else if (aim === "paddle") paddle();
    else if (aim === "wait") send("up", false);
    else if (aim === "stand") button("jump", between(0.06, 0.25));
    else if (aim === "duck") button("down", between(0.06, 0.4));
    else if (riding && aim === "steer") turn(wrap((calm ? -0.1 : between(-0.9, 0.7)) - s.phi), 0.25);
    else if (riding && aim === "pump") send("up", true);
    else if (riding && aim === "carve") turn(wrap((Math.floor(now / 1.1) % 2 ? 0.8 : -0.8) - s.phi), 0.25);
    else if (riding && aim === "jump") { turn(wrap(0.7 - s.phi), 0.3); send("up", true); if (now > pressT + 2) { press("jump", 0.12); pressT = now; } }
    else if (riding && aim === "crouch") { send("down", true); turn(wrap(0.1 - s.phi), 0.4); }
  })();
}

const browser = await launchBrowser({ fullChromium: true });
const { server, origin } = await startServer(opt("root", undefined));
setTimeout(() => { console.log("watchdog: took too long"); process.exit(3); }, 900000).unref();
const results = [];
for (let run = FIRST; run < FIRST + RUNS; run++) {
  const seed = run + { ipad: 0, "ipad-p": 0, phone: 100, desktop: 200 }[SIZE];
  const context = await browser.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, hasTouch: TOUCH, isMobile: TOUCH, locale: LANG === "en" ? "en-US" : "lb-LU" });
  await mockSupabase(context, createBackend({ tables: { scores: () => [], game_saves: () => [] } }));
  await mockRealtime(context, {});
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`run ${seed}: page error ${e.message}`));
  await page.addInitScript(CLOCK);
  await page.goto(`${origin}/pb/surf.html?debug=1&nocount=1&q=${opt("q", "low")}&time=mettes&weather=klor&seed=${seed}&lang=${LANG}`);
  await page.waitForFunction(() => document.documentElement.dataset.surfReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 120000 });
  if (!LIVE) await page.evaluate(() => { window.__surf.renderer.render = () => {}; window.__clock.take(); });
  await page.waitForTimeout(100);          // (the last real frame hands the loop over)
  await page.evaluate(() => document.querySelector('.smenu [data-mode="free"]').click());
  await page.evaluate(PLAYER, { seed, touch: TOUCH, calm: has("calm"), never: opt("never", "") });
  let r = null, shown = "";
  for (let ms = 0; ms < SECS * 1000; ms += CHUNK_MS) {
    if (!LIVE) await page.evaluate((n) => window.__clock.run(n), CHUNK_MS);
    else {
      await page.waitForTimeout(CHUNK_MS);
      const text = await page.evaluate(() => (document.querySelector("#hudBanner.bad.show") || document.querySelector("#tutText")).textContent);
      if (text !== shown) { shown = text; await page.waitForTimeout(500); await page.screenshot({ path: path.join(LIVE, `${SIZE}-${seed}-${String(Math.round(ms / CHUNK_MS)).padStart(3, "0")}.jpg`), type: "jpeg", quality: 80 }); }
    }
    r = await page.evaluate(() => { const { t, steps, lines, stoodAt, rodeAt, conflict, falls, said, flicker } = window.__newcomer; return { said, flicker, t, steps, lines, stoodAt, rodeAt, conflict: +conflict.toFixed(1), falls, isOver: !window.__surf.tutorial.active }; });
    if (has("all") ? r.isOver : r.rodeAt !== null) break;
  }
  results.push({ seed, ...r });
  console.log(`run ${seed}: ${r.stoodAt === null ? `NOT standing after ${r.t.toFixed(0)} s` : `stands after ${r.stoodAt} s`}, rides 4 s ${r.rodeAt === null ? "never" : `after ${r.rodeAt} s`} · two instructions ${r.conflict} s, flickers ${r.flicker} · falls ${JSON.stringify(r.falls)} · ${r.steps.map(([id, t]) => `${id} ${t}`).join(" > ")}`);
  if (opt("never")) console.log(r.said.map((l) => `    ${l}`).join("\n"));
  if (has("verbose")) console.log(r.lines.map((l) => `    ${l}`).join("\n"));
  await context.close();
}
await browser.close(); server.close();
const within = (k) => results.map((r) => r[k]).filter((t) => t !== null && t <= 120).sort((a, b) => a - b);
const stood = within("stoodAt"), rode = within("rodeAt");
const conflict = results.reduce((a, r) => a + r.conflict, 0), flicker = results.reduce((a, r) => a + r.flicker, 0), total = results.reduce((a, r) => a + r.t, 0);
console.log(`${SIZE} ${LANG}${has("calm") ? " calm" : ""}: ${stood.length}/${results.length} stand within two minutes, half of them after ${stood[Math.floor(stood.length / 2)] ?? "–"} s, slowest ${stood[stood.length - 1] ?? "–"} s; ${rode.length} ride for 4 s, half of them after ${rode[Math.floor(rode.length / 2)] ?? "–"} s; two instructions at once ${(100 * conflict / total).toFixed(0)} % of the time, the card flickered ${flicker} times`);
if (has("check") && (stood.length < GOAL * results.length || conflict > 0 || flicker > 0)) process.exit(1);
