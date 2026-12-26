/* Findel: the first day of somebody new, in real time and with real input only: the hand button, the controls card, every job by hand once
 * (one of them left half way), the choices, the report, and a reload in the evening that keeps the lessons.
 * FINDEL_DEVICE=mac: 1280x800, mouse and keys (phone: 390x844; default: iPad 1180x820, fingers). FINDEL_DAYS=3 plays on. FINDEL_FROM=6: starts from a rich save on that day. FINDEL_SKIP=1: a player who passes on every job and answers no card. FLOW_SHOTS_DIR: a picture every 12 s. */
import { runIfMain } from "./lib.mjs";

const mac = process.env.FINDEL_DEVICE === "mac", phone = process.env.FINDEL_DEVICE === "phone", DAYS = Number(process.env.FINDEL_DAYS || 1), SKIPS = Boolean(process.env.FINDEL_SKIP), FROM = Number(process.env.FINDEL_FROM || 1);
const JOB_OF = { marshaller: "marshal", pushback: "push", takeoff: "takeoff", fuel: "fuel" };

export const flow = {
  name: "findel_first_day", fullChromium: true, measuresFrames: true, touch: !mac, viewport: mac ? { width: 1280, height: 800 } : phone ? { width: 390, height: 844 } : { width: 1180, height: 820 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms);
    const t0 = Date.now(), now = () => Math.round((Date.now() - t0) / 1000);
    let pictures = 0, lastPicture = 0;
    const picture = async (label) => { lastPicture = Date.now(); await shot(`${String(++pictures).padStart(3, "0")}-${label}`); };
    const say = (text) => console.log(`  ${String(now()).padStart(4)} s  ${text}`);

    // ---- real fingers (or mouse and keys) ----
    const cdp = mac ? null : await page.context().newCDPSession(page);
    const touch = (type, points = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const at = async (selector) => { const b = await page.locator(selector).first().boundingBox().catch(() => null); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const tap = async (selector) => { await page.locator(selector).first().scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});      // a long report pushes its button below the fold
      const p = await at(selector); if (!p) return false; if (mac) await page.mouse.click(p.x, p.y); else await page.touchscreen.tap(p.x, p.y); return true; };
    let held = null;
    const release = async () => { if (!held) return; if (held.key) await page.keyboard.up(held.key); else if (mac) await page.mouse.up(); else await touch("touchEnd"); held = null; };
    const hold = async (what) => {      // what = {key} or {selector} or null
      const id = what && (what.key || what.selector);
      if (held?.id === id) return;
      await release(); if (!what) return;
      if (what.key) await page.keyboard.down(what.key);
      else { const p = await at(what.selector); if (!p) return; if (mac) { await page.mouse.move(p.x, p.y); await page.mouse.down(); } else await touch("touchStart", [p]); }
      held = { id, key: what.key };
    };

    step("boot"); await goto("/pb/findel.html?test=1");
    await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    expect(!(await game(() => document.documentElement.dataset.bootError)), "the game starts");
    await picture("title"); await tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await wait(2500); await picture("day1-board"); await tap("[data-a=go]");
    await page.waitForFunction(() => window.__findel.mode === "day");

    const done = new Set(), lessons = new Set(); let leftHalfWay = false;
    const watch = () => game(() => {
      const w = (window.__idle = { run: 0, max: 0, at: "", frames: [], trace: [], why: [] }); let last = performance.now();
      const seen = (x) => Boolean(document.querySelector(x)?.getBoundingClientRect().width);
      const loop = (t) => {
        if (window.__idle !== w) return; const dt = (t - last) / 1000; last = t; const g = window.__findel;
        const busy = g.mode !== "day" || g.flying || g.extras.state().active || [".fi-pin:not([hidden]) .fi-hand:not([hidden])", ".fi-pin:not([hidden]) .fi-want:not([hidden])", ".fi-ask:not([hidden])", ".fi-howcard"].some(seen);
        w.run = busy ? 0 : w.run + dt; if (busy) w.trace = []; else if (Math.floor(w.run) > w.trace.length) w.trace.push({ ...g.skip, sign: seen(".fi-skipsign:not([hidden])") }); if (w.run > w.max) { w.why = [...w.trace]; w.max = w.run; w.at = `${Math.floor(g.sim.state.clock / 60)}:${String(Math.floor(g.sim.state.clock % 60)).padStart(2, "0")}`; }
        if (seen(".fi-skipsign:not([hidden])")) w.frames.push(dt * 1000);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const table = [];
    if (FROM > 1) {
      await game(() => window.__findel.sim.command({ type: "endDay" })); await wait(2500);
      await game((day) => { const k = "findel_save_v1", v = JSON.parse(localStorage.getItem(k)); Object.assign(v.c, { day, money: 16000 }); localStorage.setItem(k, JSON.stringify(v)); }, FROM);
      await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.findelReady, null, { timeout: 60000 });
      await tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await wait(1500); await tap("[data-a=go]"); await page.waitForFunction(() => window.__findel.mode === "day");
    }
    const keysDown = new Set();
    for (let day = FROM; day <= DAYS; day++) {
      step(`day ${day}`); await watch(); const began = now(); let guideSeen = "", seenAt = 0, job = null, jobAt = 0, pushing = false, dayEnded = false;
      while (!dayEnded) {
        if (now() - began >= 600) break;
        const s = await game(() => {
          const g = window.__findel, q = (x) => document.querySelector(x), vis = (x) => Boolean(q(x)?.getBoundingClientRect().width), ex = g.extras.state(), ui = q(".fi");
          return { mode: g.mode, flying: Boolean(g.flying), extra: ex.active ? ex.id : null, howto: vis(".fi-howcard"), flyCard: vis(".ff-card"), skip: vis(".ff-skip"),
            guide: vis(".fi-day-guide") ? q(".fi-day-guide p").textContent : "", hand: q(".fi-pin:not([hidden]) .fi-hand:not([hidden])")?.dataset.job || null,
            ask: q(".fi-ask:not([hidden]) h3")?.textContent || "", want: vis(".fi-pin:not([hidden]) .fi-want:not([hidden])"), lesson: g.sim?.state.lesson?.id || null, screen: ui?.querySelector(".fi-screen:not([hidden])")?.dataset.screen || null };
        });
        if (s.lesson) lessons.add(s.lesson);
        if (s.mode === "report") { dayEnded = true; break; }
        if (Date.now() - lastPicture > 12000) await picture(`day${day}-t${now() - began}`);
        if (s.guide !== guideSeen) { guideSeen = s.guide; seenAt = Date.now(); if (s.guide) { say(`tower: ${s.guide}`); await wait(500); await picture(`day${day}-guide`); } }
        if (s.howto) { await picture(`day${day}-howto`); await wait(3000); if (mac) await page.keyboard.press("Enter"); else await tap(".fi-howcard [data-how=go]"); await wait(600); continue; }
        if (s.extra) {
          if (job !== s.extra) { job = s.extra; jobAt = now(); pushing = false; say(`job ${job} starts, ${await game(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => (performance.now() - t < 1000 ? (n++, requestAnimationFrame(f)) : r(n)); requestAnimationFrame(f); }))} pictures/s`); await wait(1500); await picture(`day${day}-job-${job}`); continue; }
          if (!leftHalfWay && job === "pushback" && now() - jobAt > 5) { leftHalfWay = true; await release(); done.add(JOB_OF[job]); await tap(".fi-extra-back"); say("left the pushback half way"); await wait(1500); await picture(`day${day}-left`); job = null; continue; }
          const want = await game(async (id) => {
            const g = window.__findel, sim = g.extras.sim(); if (!sim || sim.done) return null;
            if (id === "marshaller") { const m = await import("/pb/findel/extra/marshaller-sim.js"); return m.marshallerBot(sim); }
            if (id === "pushback") { const m = await import("/pb/findel/extra/pushback-sim.js"); return m.pushbackBot(sim); }
            if (id === "takeoff") return { phase: sim.phase, ...(await import("/pb/findel/extra/takeoff-sim.js")).takeoffBot(sim) };
            if (id === "fuel") { const b = (await import("/pb/findel/extra/fuel-sim.js")).fuelBot(sim), h = sim.plane.h; return b.aim ? { x: b.aim.z * Math.cos(h) - b.aim.x * Math.sin(h), y: b.aim.x * Math.cos(h) + b.aim.z * Math.sin(h) } : { x: 0, y: 0, action: b.fuel ? 1 : 0 }; }
            return { phase: sim.phase };
          }, s.extra);
          if (!want) { await release(); await wait(400); continue; }
          if (s.extra === "marshaller") {
            const n = { left: 1, slow: 2, right: 3, stop: 4 }[want.signal];
            if (mac) await hold(n ? { key: ["ArrowLeft", "ArrowDown", "ArrowRight", "Space"][n - 1] } : null);
            else if (n === 4) { await release(); await tap(".fx-actions .fx-btn:nth-child(4)"); }
            else await hold(n ? { selector: `.fx-actions .fx-btn:nth-child(${n})` } : null);
          } else if (s.extra === "pushback") {
            const push = want.y > 0.1;
            if (mac) {
              if (push !== pushing) { if (push) await page.keyboard.down("ArrowUp"); else await page.keyboard.up("ArrowUp"); pushing = push; }
              await hold(Math.abs(want.x) > 0.18 ? { key: want.x > 0 ? "ArrowRight" : "ArrowLeft" } : null);
            } else {
              if (push !== pushing) { await release(); await tap(".fx-actions .fx-btn:nth-child(1)"); pushing = push; }
              const x = 260 + Math.max(-1, Math.min(1, want.x)) * 90, y = 560;
              if (!held) { await touch("touchStart", [{ x: 260, y }]); held = { id: "stick" }; }
              await touch("touchMove", [{ x, y }]);
            }
          } else if (mac && (s.extra === "takeoff" || s.extra === "fuel")) {      // by touch both are played in findel_activities
            const d = s.extra === "fuel" ? Math.max(0.01, Math.hypot(want.x, want.y)) : 1, on = { ArrowRight: want.x / d > 0.35, ArrowLeft: want.x / d < -0.35, ArrowUp: want.y / d > 0.35, ArrowDown: want.y / d < -0.35, Space: Boolean(want.action) };
            for (const [k, v] of Object.entries(on)) if (v !== keysDown.has(k)) { if (v) { keysDown.add(k); await page.keyboard.down(k); } else { keysDown.delete(k); await page.keyboard.up(k); } }
          } else await hold(mac ? { key: want.phase === "climb" ? "KeyX" : "Space" } : { selector: ".fx-actions .fx-btn" });
          await wait(s.extra === "fuel" || s.extra === "takeoff" ? 50 : 120); continue;
        }
        if (job) { for (const k of keysDown) await page.keyboard.up(k); keysDown.clear(); await release(); if (pushing && mac) await page.keyboard.up("ArrowUp"); pushing = false; done.add(JOB_OF[job]); say(`job ${job} took ${now() - jobAt} s`); job = null; await wait(900); await picture(`day${day}-result`); continue; }
        if (s.flying) {
          if (!done.has("fly")) { done.add("fly"); jobAt = now(); say("flying"); await wait(3000); await picture(`day${day}-job-fly`); }
          if (s.flyCard) { await picture(`day${day}-fly-card`); await wait(2500); await tap(".ff-card [data-f=ok]"); say(`landing over after ${now() - jobAt} s`); await wait(1500); await picture(`day${day}-result`); }
          await wait(800); continue;
        }
        const patient = Date.now() - seenAt > 3000 || !s.guide;      // somebody new reads first
        if (SKIPS) { if (patient && s.hand && await page.locator(".fi-pin:not([hidden]) .fi-skip:not([hidden])").count()) { await wait(1500); say(`passes on "${s.hand}"`); await tap(".fi-pin:not([hidden]) .fi-skip:not([hidden])"); } await wait(500); continue; }
        if (patient && s.hand) { await wait(1800); say(`taps "${s.hand}"`); await tap(".fi-pin:not([hidden]) .fi-hand:not([hidden])"); await wait(700); continue; }
        if (patient && s.ask) { await wait(2000); await picture(`day${day}-ask`); say(`card: ${s.ask}`); if (mac) await page.keyboard.press("1"); else await tap(".fi-ask .fi-choice"); await wait(700); continue; }
        if (patient && s.want) { await wait(2000); await picture(`day${day}-ask`); await tap(".fi-pin:not([hidden]) .fi-want:not([hidden])"); say("answers"); continue; }
        await wait(500);
      }
      await release();
      const idle = await game(() => { const w = window.__idle, f = w.frames.sort((a, b) => a - b); window.__idle = null; return { max: +w.max.toFixed(1), at: w.at, why: w.max > 12 ? w.why : null, mid: +(f[f.length >> 1] ?? 0).toFixed(1), p95: +(f[Math.floor(f.length * 0.95)] ?? 0).toFixed(1), n: f.length }; });
      if (idle.why) console.log("    why", JSON.stringify(idle.why));
      delete idle.why; table.push({ day, seconds: now() - began, ...idle }); say(`day ${day}: longest ${idle.max} s with nothing to do (at ${idle.at}); frames while skipping: median ${idle.mid} ms, 95 % ${idle.p95} ms`);
      expect(idle.max <= 12, `day ${day}: never more than 12 s with nothing to do (${idle.max})`);
      expect(dayEnded, `day ${day} ends within 10 minutes`); say(`day ${day} over after ${now() - began} s`); await wait(3500); await picture(`day${day}-report`);
      const career = await game(() => window.__findel.career); expect(career.day === day + 1 && career.money > 0, `day ${day + 1} comes next, there is money (${career.money})`);
      await tap("[data-a=toAirport]"); await wait(2500); await picture(`day${day}-airport`);
      if (day === 1) {
        step("reload in the evening");
        const before = career.lessons; await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.findelReady, null, { timeout: 60000 });
        const after = await game(() => window.__findel.career.lessons);
        expect(before.length > 2 && JSON.stringify(after) === JSON.stringify(before), `the lessons are kept (${after})`);
        await tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await wait(1500); await tap("[data-a=go]");
        if (DAYS > 1) await page.waitForFunction(() => window.__findel.mode === "day");
      } else {
        if (!SKIPS) { await tap(".fi-screen [data-a=buy]:not([aria-disabled=true])"); await wait(2500); }
        await tap("[data-a=nextDay]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }).catch(async (e) => { await picture("no-go"); say(`no go button, on screen: ${await game(() => [...document.querySelectorAll(".fi [data-a]")].filter((x) => x.getBoundingClientRect().width).map((x) => x.dataset.a).join())}`); throw e; }); await wait(1500); await tap("[data-a=go]");
        await page.waitForFunction(() => window.__findel.mode === "day");
      }
    }
    if (!SKIPS && FROM === 1) for (const id of ["fly", "marshal", "push", "takeoff"]) expect(done.has(id), `the job by hand was played: ${id}`);
    expect(SKIPS || FROM > 1 || leftHalfWay, "one job was left half way");
    say(`lessons: ${[...lessons].join(", ")}`);
    console.log("  waits", JSON.stringify(table));
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
