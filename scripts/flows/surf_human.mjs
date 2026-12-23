/* Flow: Surf Spot played like a human (4 Dec 2026, the "still really buggy" round). Replays what a first-timer did in the human bug
 * hunt (scripts/surf/human-hunt.mjs) with real keys and real touches, and checks each bug stays fixed:
 *   - Space on flat water at the line-up does nothing (it was a "Ze fréi!" wipeout: 29 wipeouts in 150 s of key mashing)
 *   - Space mashed during a ride: no 0.03 s hop chains, no flip that can not come round ("Schlecht gelant")
 *   - R during a duck dive, then the next duck dive still works (it was blocked for 99 s)
 *   - H during a ride pauses the game, H again goes on (the help opened over a running ride)
 *   - the guide far from the peak says "back to the peak", not "turn to the beach" (a beginner paddled to the beach for minutes)
 *   - paddling at the beach stops on the sand line (he paddled up the beach, under the sand)
 *   - iPad portrait: the wave card leaves the touch buttons free, the status line clears the top-right buttons
 *   - nor does the card cover the surfer; paddling for a wave without ever standing up: he stays in view all the way;
 *     a fall: he comes up next to his board, and the card waits until then
 *   - a language switch while the wave card shows: it still hides
 *   - touch: steering with the thumb anywhere on the left of the picture
 *   - 60 s of human-like free surf with keys (reaction delays, mistakes): no errors, no mode that never ends, the rider on screen
 * Zero page / console errors. Chromium and WebKit: FLOW_BROWSER=webkit node scripts/flows/run_all.mjs =surf-human */
import { runIfMain } from "./lib.mjs";

const PAGE = "/pb/surf.html?debug=1&q=low&time=mettes&weather=klor&seed=7&tut=0";
const until = (page, fn, timeout = 30000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 50 });
const ready = (page) => page.waitForFunction(() => (window.__surf && document.documentElement.dataset.surfReady === "1") || document.documentElement.dataset.bootError, null, { timeout: 120000 });

/* In the page: a monitor for the free-surf part (modes that never end, the rider off screen, NaN) */
const MONITOR = () => {
  const S = window.__surf, v = new window.THREE.Vector3();
  const M = window.__hm = { n: 0, on: 0, nan: 0, stuck: [], mode: "", since: performance.now() };
  window.__hmTimer = setInterval(() => {
    if (S.game.phase !== "play" || S.game.paused) return;
    const s = S.player.s;
    if (!["x", "y", "z", "vx", "vz", "phi"].every((k) => Number.isFinite(s[k])) || !Number.isFinite(S.camera.position.y)) M.nan++;
    if (s.mode !== M.mode) { M.mode = s.mode; M.since = performance.now(); }
    const max = { duck: 5, wipe: 5, fall: 4, air: 7 }[s.mode];
    if (max && (performance.now() - M.since) / 1000 > max) { M.stuck.push(s.mode); M.since = performance.now(); }
    if (["paddle", "ride", "air"].includes(s.mode)) { M.n++; v.set(s.x, s.y + 0.7, s.z).project(S.camera); if (v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95) M.on++; }
  }, 100);
};

export const flow = {
  name: "surf-human",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  backend: { tables: { scores: () => [], game_saves: () => [] } },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const S = (fn, arg) => page.evaluate(fn, arg);

    h.step("boot, free surf with the keyboard");
    await h.goto(PAGE);
    await ready(page);
    h.eq(await S(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    await page.click('.smenu [data-mode="free"]');
    await until(page, () => window.__surf.game.phase === "play");

    h.step("Space on flat water while waiting at the peak: nothing happens (no 'Ze fréi!' wipeout)");
    await S(() => { const G = window.__surf; G.toPeak(); G.ocean.scheduleNext(40); });
    await h.pause(400);
    const w0 = await S(() => window.__surf.stats.wipes);
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Space"); await h.pause(90); }
    await h.pause(600);
    const flat = await S(() => ({ wipes: window.__surf.stats.wipes, mode: window.__surf.player.s.mode }));
    h.expect(flat.wipes === w0 && flat.mode === "paddle", `six presses of Space on flat water: still paddling, no wipeout (${JSON.stringify(flat)})`);

    h.step("R in the middle of a duck dive, then duck dive again: it works (the dive was blocked for 99 s)");
    await page.keyboard.press("KeyS");
    await until(page, () => window.__surf.player.s.mode === "duck", 3000).catch(() => {});
    h.eq(await S(() => window.__surf.player.s.mode), "duck", "S dives under");
    await page.keyboard.press("KeyR");
    await h.pause(300);
    h.eq(await S(() => window.__surf.player.s.mode), "paddle", "R: back on the board at the peak");
    await page.keyboard.press("KeyS");
    const again = await until(page, () => window.__surf.player.s.mode === "duck", 3000).then(() => true).catch(() => false);
    h.expect(again, "the next S duck dives again right away");
    await until(page, () => window.__surf.player.s.mode === "paddle", 8000).catch(() => {});

    h.step("a ride: Space mashed (no hop chains, no crash from an accidental flip), H pauses the game and H goes on");
    await S(() => window.__surf.pose({ off: 12, frac: 0.45, phi: -0.3, speed: 10, freeze: false }));
    await h.pause(500);
    const before = await S(() => ({ log: window.__surf.stats.log.length, wipes: window.__surf.stats.wipes }));
    for (let i = 0; i < 4; i++) { await page.keyboard.press("Space"); await h.pause(45); }
    await h.pause(1800);
    const mash = await S((n) => { const L = window.__surf.stats.log; const recent = L.slice(-Math.min(L.length, 20)); return { launches: recent.filter((l) => / launch /.test(l)).length, crash: recent.filter((l) => /"quality":"crash"/.test(l)).length, landWipe: recent.filter((l) => /wipe \{"reason":"land"\}/.test(l)).length, mode: window.__surf.player.s.mode }; }, before.log);
    h.expect(mash.launches <= 1, `four quick Space presses: at most one ollie (${mash.launches})`);
    h.expect(mash.crash === 0 && mash.landWipe === 0, `no bad landing from the extra presses (${JSON.stringify(mash)})`);
    if (["ride", "air"].includes(await S(() => window.__surf.player.s.mode))) {
      const t0 = await S(() => window.__surf.ocean.time);
      await page.keyboard.press("KeyH");
      await h.pause(700);
      const paused = await S((t) => ({ help: !document.querySelector(".shelp").hidden, dt: window.__surf.ocean.time - t, paused: window.__surf.game.paused }), t0);
      h.expect(paused.help && paused.paused && paused.dt < 0.05, `H opens the help and pauses the ride (${JSON.stringify(paused)})`);
      await page.keyboard.press("KeyH");
      await h.pause(400);
      const resumed = await S((t) => ({ help: !document.querySelector(".shelp").hidden, dt: window.__surf.ocean.time - t, paused: window.__surf.game.paused }), t0);
      h.expect(!resumed.help && !resumed.paused && resumed.dt > 0.1, `H again closes it and the ride goes on (${JSON.stringify(resumed)})`);
    } else h.expect(true, "(the ride had ended before the help check: skipped)");

    h.step("the beach: paddling straight at it stops at the sand line");
    await until(page, () => ["paddle"].includes(window.__surf.player.s.mode), 12000).catch(() => {});
    await S(() => { const G = window.__surf; G.ocean.scheduleNext(60); G.lineup.cancel(); G.player.place(40, -205, -Math.PI / 2); });
    await page.keyboard.down("KeyW");
    await h.pause(9000);
    await page.keyboard.up("KeyW");
    const beach = await S(() => { const s = window.__surf.player.s; return { z: +s.z.toFixed(1), y: +s.y.toFixed(2), mode: s.mode }; });
    h.expect(beach.z > -233, `stopped before the dry sand (z ${beach.z}, the waterline is -232)`);
    await page.keyboard.press("KeyR");

    h.step("the guide far from the peak: 'back to the peak', never 'turn to the beach'");
    await S(() => { const G = window.__surf; G.tutorial.start(); G.tutorial.st.i = 1; G.lineup.cancel(); G.player.place(30, -120, Math.PI / 2); });
    await h.pause(800);
    const far = await S(() => ({ text: document.querySelector("#tutText").textContent, arrow: document.querySelector("#hudNav").hidden ? "" : document.querySelector("#hudNav").textContent.trim() }));
    h.expect(/dem Feil uewen no/.test(far.text) && !/Strand/.test(far.text + far.arrow) && /Op de Peak/.test(far.arrow), `120 m inside, the guide says: "${far.text}", the arrow "${far.arrow}"`);
    await S(() => window.__surf.tutorial.stop());

    h.step("iPad portrait: the wave card leaves the touch buttons free, the status line clears the top buttons");
    await page.setViewportSize({ width: 820, height: 1180 });
    await S(() => { document.body.classList.add("touch"); window.__surf.toPeak(); });
    await h.pause(500);
    // a finished wave: a short scored ride that ends
    // a wave that is peeling now (wait for one if none is)
    await S(() => window.__surf.ocean.scheduleNext(3, true));
    await until(page, () => window.__surf.ocean.waves.some((w) => w.P > 12 && w.P < 180), 25000).catch(() => {});
    const posed = await S(() => window.__surf.pose({ off: 12, frac: 0.45, phi: -0.3, speed: 10, freeze: false, minP: 10 }));
    h.expect(typeof posed === "object", `on a peeling wave (${JSON.stringify(posed)})`);
    await h.pause(600);
    await S(() => { const s = window.__surf.player.s; if (s.mode === "ride") s.z += 30; });     // over the back: the ride ends cleanly
    await until(page, () => !document.querySelector("#waveCard").hidden, 25000).catch(() => {});
    const cover = await S(() => {
      const card = document.querySelector("#waveCard").getBoundingClientRect();
      const hits = [...document.querySelectorAll("#touchControls .tbtn, #touchControls .pad")].map((b) => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { btn: b.dataset.btn || "pad", free: !!e && (e === b || b.contains(e)) }; });
      const G = window.__surf, s = G.player.s, v = new window.THREE.Vector3(s.x, s.y + 0.3, s.z).project(G.camera), c = document.querySelector("#surfCanvas").getBoundingClientRect();
      const x = c.left + (v.x + 1) / 2 * c.width, y = c.top + (1 - v.y) / 2 * c.height;
      return { onHim: x > card.left && x < card.right && y > card.top && y < card.bottom, cardShown: !document.querySelector("#waveCard").hidden, card: [Math.round(card.left), Math.round(card.top), Math.round(card.width)], hits };
    });
    h.expect(cover.cardShown, "the wave card shows after the ride");
    h.expect(!cover.onHim, "and does not cover the surfer");
    h.expect(cover.hits.every((x) => x.free), `every touch button is free to press with the card open (${JSON.stringify(cover)})`);
    await S(() => { const st = document.querySelector("#hudStatus"); st.textContent = "Dréi dech Richtung Strand a paddel!"; st.className = "status go"; });
    const clear = await S(() => {
      const rg = document.createRange(); rg.selectNodeContents(document.querySelector("#hudStatus")); const a = rg.getBoundingClientRect();
      const b = document.querySelector(".shud .hud-btns").getBoundingClientRect();
      return { textRight: Math.round(a.right), btnsLeft: Math.round(b.left) };
    });
    h.expect(clear.textRight <= clear.btnsLeft, `the long status line ends left of the buttons (${JSON.stringify(clear)})`);

    h.step("a language switch while the card shows: the card still hides by itself");
    await S(() => window.SiteLang && window.SiteLang.set("en"));
    await h.pause(300);
    const cardEn = await S(() => document.querySelector("#waveCard").textContent);
    h.expect(/Wave|Points/.test(cardEn), "the card switched to English");
    const hid = await until(page, () => document.querySelector("#waveCard").hidden, 9000).then(() => true).catch(() => false);
    h.expect(hid, "and hid within 9 s (it stayed for ever)");
    await S(() => window.SiteLang && window.SiteLang.set("lb"));

    h.step("a small phone held sideways: the fall message fits between the clock and the surfer (he hangs in the middle of the picture)");
    await page.setViewportSize({ width: 667, height: 375 });
    const fallMsg = await S(() => {
      const el = document.querySelector("#hudBanner"), clock = document.querySelector("#hudClock"), nav = document.querySelector("#hudNav"), was = [el.textContent, el.className, clock.hidden, nav.hidden];
      el.textContent = "Wipeout! D'Lëps huet dech erwëscht! Kette verluer (−1.498)"; el.className = "banner bad show"; clock.hidden = false; nav.hidden = false;      // (back up at once: the arrow to the peak is there again, and gives way)
      const view = document.querySelector("#surfCanvas").getBoundingClientRect(), b = el.getBoundingClientRect(), c = clock.getBoundingClientRect();
      const under = Math.round(b.top - c.top);
      el.className = "banner bad"; const fade = getComputedStyle(el).transitionDuration;
      [el.textContent, el.className, clock.hidden, nav.hidden] = was;
      return { under, fade, bottom: +((b.bottom - view.top) / view.height).toFixed(2) };
    });
    h.expect(fallMsg.under > 10 && fallMsg.bottom < 0.36 && fallMsg.fade === "0s", `below the clock, in the top third, gone at once when the next hint comes (${JSON.stringify(fallMsg)})`);
    h.step("a phone held sideways, a heat: the last move's points leave the clock alone, the longest tube line the points");
    await page.setViewportSize({ width: 874, height: 402 });
    const small = await S(() => {
      const $ = (id) => document.querySelector(id), pop = $("#hudPop"), st = $("#hudStatus"), clock = $("#hudClock"), nav = $("#hudNav"), pts = $("#hudPts");
      const was = [st.textContent, st.className, clock.textContent, nav.hidden, pts.textContent];
      nav.hidden = false; const praise = getComputedStyle(pop).visibility;
      nav.hidden = true; clock.textContent = "4:00"; pts.textContent = "16.903"; st.className = "status tube"; st.textContent = "Tube! 2,1 s · 2 s geséchert · Méi séier!";
      const rg = document.createRange(); rg.selectNodeContents(st);
      const gap = Math.round(rg.getBoundingClientRect().left - pts.getBoundingClientRect().right);
      [st.textContent, st.className, clock.textContent, nav.hidden, pts.textContent] = was;
      return { praise, gap, lines: Math.round(rg.getBoundingClientRect().height / 18) };
    });
    h.expect(small.praise === "hidden" && small.gap > 12, `(${JSON.stringify(small)})`);
    await page.setViewportSize({ width: 1180, height: 820 });

    h.step("paddling for a wave and never standing up: he stays in view, the whole board (upright screen); the lip rolls him, he comes up at his board");
    await page.setViewportSize({ width: 820, height: 1180 });
    await until(page, () => window.__surf.player.s.mode === "paddle", 15000).catch(() => {});
    await S(() => {
      const G = window.__surf, L = window.__late = { n: 0, seen: 0, whole: 0, up: null, card: false };
      G.lineup.cancel(); G.setupTakeoff(4);
      G.setInput({ up: true });
      window.__lateTimer = setInterval(() => {
        const s = G.player.s, c = G.camera.position;
        if (s.mode === "wipe") { L.fell = true; L.card = L.card || !document.querySelector("#waveCard").hidden; L.up = Math.hypot(s.x - s.board.x, s.z - s.board.z); }
        if (s.mode !== "paddle" || L.fell || s.b < 0.3) return;
        L.n++;
        let clear = true;
        for (let u = 0.05; u < 0.85; u += 0.1) { const y = c.y + (s.y + 0.45 - c.y) * u; if (G.ocean.sample(c.x + (s.x - c.x) * u, c.z + (s.z - c.z) * u, y + 0.1, {}).y > y) clear = false; }
        if (clear) L.seen++;
        const ends = [-1, 0.9].map((e) => new window.THREE.Vector3(s.x + Math.cos(s.phi) * e, s.y + 0.1, s.z + Math.sin(s.phi) * e).project(G.camera));
        if (ends.every((v) => Math.abs(v.x) < 1 && Math.abs(v.y) < 1)) L.whole++;
      }, 50);
    });
    await until(page, () => window.__late.fell && window.__surf.player.s.mode === "paddle", 25000).catch(() => {});
    const late = await S(() => { clearInterval(window.__lateTimer); window.__surf.setInput(null); return window.__late; });
    h.expect(late.n > 20 && late.seen >= late.n * 0.93, `in view in ${late.seen} of ${late.n} looks`);
    h.expect(late.whole >= late.n * 0.97, `nose and tail in the picture in ${late.whole}`);
    h.expect(late.fell && late.up < 1 && !late.card, `rolled, and up again next to his board (${JSON.stringify(late)})`);

    h.step("diving under a wave, riding into the lip (still the upright screen): he is never lost behind the water or beside the picture, and the lens never sits in its surface");
    const dive = await S(async () => {
      const G = window.__surf, D = { looks: 0, dives: 0, falls: 0, off: 0, hidden: 0, longest: 0, lens: 0 };
      const watch = async (seconds, input) => {
       const t0 = G.ocean.time; let since = 0, was = "";
       while (G.ocean.time < t0 + seconds) {
        await new Promise((r) => requestAnimationFrame(r));
        const s = G.player.s, c = G.camera.position, at = (x, y, z) => G.ocean.sample(x, z, y, {}).y;
        G.setInput(input(s));
        if (s.mode === "duck" && was !== "duck") D.dives++;
        if (s.mode === "wipe" && was !== "wipe") D.falls++;
        was = s.mode; D.looks++;
        const top = at(c.x, c.y, c.z);
        if (Math.abs(c.y - top) < 0.1) D.lens++;
        let hid = false;
        for (let u = 0.05; u <= 1 && c.y < top && !hid; u += 0.0791) { const y = c.y + (s.y + 0.45 - c.y) * u; hid = y - 0.3 > at(c.x + (s.x - c.x) * u, y, c.z + (s.z - c.z) * u); }
        for (let u = 0.05; u < 0.9 && c.y >= top && !hid; u += 0.085) { const y = c.y + (s.y + ((s.mode === "wipe" || s.mode === "fall") && s.rise > 0.8 ? 1.3 : 0.45) - c.y) * u; hid = at(c.x + (s.x - c.x) * u, y, c.z + (s.z - c.z) * u) > y + 0.1; }
        const v = new THREE.Vector3(s.x, s.y + 0.3, s.z).project(G.camera); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) D.off++;
        since = hid ? since || G.ocean.time : 0;
        if (hid) { D.hidden++; D.longest = Math.max(D.longest, +(G.ocean.time - since).toFixed(2)); }
       }
      };
      G.lineup.cancel(); G.player.place(20, -4, Math.PI / 2); G.ocean.scheduleNext(3, true);
      const w = G.ocean.nextArrival().wave;
      await watch(7, (s) => { const isNear = w.zc - s.z < 9 && w.zc > s.z; return { up: true, down: isNear, downPressed: s.mode === "paddle" && isNear }; });
      G.setupTakeoff(4);
      await watch(9, (s) => ({ up: s.mode === "paddle", jumpPressed: s.mode === "paddle" && s.caught }));      // straight down, no turn: the lip gets him
      G.setInput(null);
      return D;
    });
    h.expect(dive.dives > 0 && dive.falls > 0 && dive.longest < 0.4 && dive.lens <= 2 && dive.off <= 2, `(${JSON.stringify(dive)})`);
    await page.setViewportSize({ width: 1180, height: 820 });

    h.step("touch: the thumb steers anywhere on the left of the picture");
    await until(page, () => window.__surf.player.s.mode === "paddle", 15000).catch(() => {});
    const turn = await S(async () => {
      const G = window.__surf, c = document.querySelector("#surfCanvas");
      const phi0 = G.player.s.phi;
      c.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 77, clientX: 250, clientY: 500, bubbles: true, pointerType: "touch" }));
      c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 77, clientX: 320, clientY: 500, bubbles: true, pointerType: "touch" }));
      await new Promise((r) => setTimeout(r, 500));
      const phi1 = G.player.s.phi;
      c.dispatchEvent(new PointerEvent("pointerup", { pointerId: 77, clientX: 320, clientY: 500, bubbles: true, pointerType: "touch" }));
      await new Promise((r) => setTimeout(r, 300));
      const phi2 = G.player.s.phi;
      await new Promise((r) => setTimeout(r, 300));
      return { d1: +(phi1 - phi0).toFixed(2), after: +(G.player.s.phi - phi2).toFixed(3) };
    });
    h.expect(turn.d1 > 0.3, `a thumb dragged right on the left of the picture turns him right (${turn.d1} rad in 0.5 s)`);
    h.expect(Math.abs(turn.after) < 0.02, `and lifting the thumb stops the turn (${turn.after})`);

    h.step("60 s of human-like free surf with real keys: no errors, no endless mode, the rider on screen");
    await S(MONITOR);
    let rs = 99;
    const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
    const held = new Set();
    const key = async (k, on) => { if (on === held.has(k)) return; if (on) { held.add(k); await page.keyboard.down(k); } else { held.delete(k); await page.keyboard.up(k); } };
    await S(() => window.__surf.ocean.scheduleNext(8, true));
    const end = Date.now() + 60000;
    let nextTurn = 0, dir = 1;
    while (Date.now() < end) {
      const v = await S(() => { const G = window.__surf, s = G.player.s; const m = /rotate\(([-\d.]+)rad\)/.exec(document.querySelector("#hudArrow").style.transform); return { mode: s.mode, phi: s.phi, status: document.querySelector("#hudStatus").textContent, nav: document.querySelector("#hudNav").hidden || !m ? null : +m[1], caught: s.caught }; });
      await page.waitForTimeout(200 + rnd() * 200);                     // reaction time
      if (v.mode === "paddle") {
        if (/ënnerdauchen/.test(v.status)) { await page.keyboard.press("KeyS"); continue; }
        if (v.caught || /Opstoen/.test(v.status)) { await page.keyboard.press("Space"); continue; }
        const beach = /Strand|Paddel!/.test(v.status);
        const target = beach ? -Math.PI / 2 : null;
        const err = target !== null ? Math.atan2(Math.sin(target - v.phi), Math.cos(target - v.phi)) : v.nav !== null ? v.nav : 0;
        await key("KeyW", beach || v.nav !== null);
        await key("KeyD", err > 0.3); await key("KeyA", err < -0.3);
      } else if (v.mode === "ride") {
        await key("KeyW", false);
        if (Date.now() > nextTurn) { dir = -dir; nextTurn = Date.now() + 700 + rnd() * 900; }
        await key("KeyD", dir > 0); await key("KeyA", dir < 0);
        if (rnd() < 0.08) await page.keyboard.press("Space");
      } else { for (const k of [...held]) await key(k, false); }
    }
    for (const k of [...held]) await key(k, false);
    const hm = await S(() => { clearInterval(window.__hmTimer); return { ...window.__hm, takeoffs: window.__surf.stats.takeoffs }; });
    h.expect(hm.nan === 0, `no NaN / Infinity in the state or the camera (${hm.nan})`);
    h.expect(hm.stuck.length === 0, `no mode that never ends (${JSON.stringify(hm.stuck)})`);
    h.expect(hm.n > 100 && hm.on / hm.n >= 0.97, `the rider on screen in ${hm.on} of ${hm.n} samples`);
    h.expect(errors.length === 0, `no console errors (${errors.slice(0, 3).join(" | ")})`);
  },
};

runIfMain(import.meta.url, flow);
