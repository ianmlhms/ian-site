/* Flow: Surf Spot (2 Dec 2026). Boots the game, starts a heat from the menu, paddles to the peak with the real keys, catches a wave
 * (the autopilot times the take-off), rides, does an air, rides the barrel (tube camera, tube time), wipes out in the whitewater, checks the arcade score events (best wave board
 * "surf-well", the heat board "surf", the final heat score), the weather / time-of-day menu, the touch controls at phone and iPad sizes
 * (nothing overlaps, nothing off screen, the thumbs work), and the hub: the tile, the game in its frame, a score saved to the board.
 * Zero page errors and console errors. Run it in Chromium and in WebKit: FLOW_BROWSER=webkit node scripts/flows/run_all.mjs =surf */
import { runIfMain } from "./lib.mjs";

const PAGE = "/pb/surf.html?debug=1&q=low&time=mettes&weather=klor&seed=7&tut=0";
const SIZES = [{ name: "phone-landscape", w: 874, h: 402 }, { name: "phone-portrait", w: 390, h: 844 }, { name: "ipad-landscape", w: 1180, h: 820 }];

const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.surfReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 120000 });
const until = (page, fn, timeout = 30000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });

async function layout(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const pick = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === "fixed").map((e) => ({ sel, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.height > 0);
    const items = [...pick("#touchControls .pad"), ...pick("#touchControls .tbtn"), ...pick(".shud .hbtn"), ...pick(".shud .hud-tl .pts"), ...pick(".shud .nav"), ...pick(".shud .status"), ...pick(".shud .clock")]
      .filter((x) => !(x.sel.includes("status") && !document.querySelector(".shud .status").textContent));
    const overlaps = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].r, b = items[j].r;
      if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps.push(`${items[i].sel} x ${items[j].sel}`);
    }
    const off = items.filter((x) => x.r.left < -1 || x.r.top < -1 || x.r.right > vw + 1 || x.r.bottom > vh + 1).map((x) => x.sel);
    const small = items.filter((x) => /tbtn|hbtn|pad/.test(x.sel) && Math.min(x.r.width, x.r.height) < 40).map((x) => `${x.sel} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
    const touchShown = !!document.querySelector("#touchControls") && getComputedStyle(document.querySelector("#touchControls")).display !== "none";
    return { n: items.length, overlaps, off, small, touchShown, scrollX: document.documentElement.scrollWidth > vw + 1 };
  });
}

export const flow = {
  name: "surf",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  backend: { tables: { scores: ({ method, url }) => (method === "GET" ? (/user_id=eq/.test(url.search) ? [] : []) : []), game_saves: () => [] } },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

    h.step("boot: the menu with heat / free surf, time of day and weather (random by default)");
    await h.goto(PAGE);
    await ready(page);
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    await page.evaluate(() => { window.__scoresSeen = []; window.addEventListener("arcade:score", (e) => window.__scoresSeen.push({ ...e.detail, board: e.detail.board || "surf" })); });
    const menu = await page.evaluate(() => ({ open: !document.querySelector(".smenu").hidden, modes: document.querySelectorAll(".smenu [data-mode]").length, time: document.querySelector("#selTime").options.length, weather: document.querySelector("#selWeather").options.length, timeVal: document.querySelector("#selTime").value }));
    h.expect(menu.open && menu.modes === 2, `the start menu is open with two modes (${JSON.stringify(menu)})`);
    h.expect(menu.time >= 5 && menu.weather >= 5, `time of day and weather can be chosen (${menu.time} / ${menu.weather} options, incl. random)`);
    await page.selectOption("#selWeather", "wollekeg");
    await page.selectOption("#selTime", "owes");
    await h.pause(300);
    h.eq(await page.evaluate(() => [window.__surf.env.state.weatherId, window.__surf.env.state.timeId]), ["wollekeg", "owes"], "the menu changes the weather and the time of day");
    await h.shot("menu");
    await page.selectOption("#selTime", "mettes");
    await page.click('.smenu [data-mode="heat"]');
    await until(page, () => window.__surf.game.phase === "play");
    h.expect(await page.evaluate(() => document.querySelector(".smenu").hidden), "Heat starts the game and closes the menu");

    h.step("paddle towards the peak with the real keys (W + steering)");
    const d0 = await page.evaluate(() => { const s = window.__surf.player.s; return Math.hypot(16 - s.x, 5 - s.z); });
    await page.keyboard.down("KeyW");
    await h.pause(4000);
    await page.keyboard.up("KeyW");
    const p1 = await page.evaluate(() => { const s = window.__surf.player.s; return { d: Math.hypot(16 - s.x, 5 - s.z), mode: s.mode, nav: document.querySelector("#hudDist").textContent, navShown: !document.querySelector("#hudNav").hidden }; });
    h.expect(p1.d < d0 - 1 && p1.mode === "paddle", `paddling brings the surfer closer to the peak (${d0.toFixed(1)} -> ${p1.d.toFixed(1)} m)`);
    h.expect(p1.navShown && /\d+ m/.test(p1.nav), `the HUD points to the peak with the distance (${p1.nav})`);
    await page.keyboard.down("KeyA"); await h.pause(400); await page.keyboard.up("KeyA");
    await h.shot("paddle");

    h.step("catch a wave: paddle with it, pop up when it says so (the autopilot times it)");
    await page.evaluate(() => { window.__surf.ocean.scheduleNext(9, true); window.__surf.ap.on = true; });
    await until(page, () => window.__surf.stats.takeoffs > 0, 60000).catch(() => {});
    const t1 = await page.evaluate(() => ({ takeoffs: window.__surf.stats.takeoffs, mode: window.__surf.player.s.mode, log: window.__surf.stats.log.slice(-3) }));
    h.expect(t1.takeoffs === 1, `took off on a wave (${JSON.stringify(t1)})`);
    await h.pause(3000);
    const r1 = await page.evaluate(() => ({ mode: window.__surf.player.s.mode, speed: window.__surf.player.s.speed, pts: window.__surf.scoring.live(), wipes: window.__surf.stats.wipes }));
    h.expect(r1.mode === "ride" || r1.mode === "air", `riding the wave 3 s later (${JSON.stringify(r1)})`);
    h.expect(r1.speed > 5 && r1.pts > 0, `with speed (${r1.speed.toFixed(1)} m/s) and points (${r1.pts})`);
    await h.shot("ride");

    h.step("the water: two waves close together never fold the sheet over itself (hard straight cuts in the foam)");
    const fold = await page.evaluate(async () => {
      const G = window.__surf, w = G.water(), z = (r, C) => w.mesh.geometry.attributes.position.array[(r * C + C - 1) * 3 + 2];
      let C = 1; while (w.mesh.geometry.attributes.position.array[C * 3 + 2] === z(0, 1) && C < 4000) C++;      // columns: the first row lies at one z
      let back = 0;
      for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 200)); for (let r = 1; r < w.info.rows; r++) back = Math.max(back, z(r, C) - z(r - 1, C)); }
      return { C, back };
    });
    h.expect(fold.C < 4000 && fold.back < 0.01, `the rows only run towards the beach (${JSON.stringify(fold)})`);

    h.step("a trick: an air off the top of the face with a grab");
    await page.evaluate(() => { window.__surf.ap.trick = true; window.__surf.ap.nextAir = 0; });
    await until(page, () => window.__surf.stats.moves.some((m) => /^Air/.test(m)) || window.__surf.stats.wipes > 0 || window.__surf.player.s.mode === "paddle", 30000).catch(() => {});
    const tr = await page.evaluate(() => ({ moves: window.__surf.stats.moves, lands: window.__surf.stats.lands, log: window.__surf.stats.log.slice(-4) }));
    h.expect(tr.moves.some((m) => /^Air/.test(m)), `an air was scored (${JSON.stringify(tr)})`);
    await page.evaluate(() => { window.__surf.ap.trick = false; });

    h.step("a flip: jump again in the air = a backflip, timed to the air time left, landed clean and scored");
    await page.evaluate(() => { const S = window.__surf; S.ap.on = true; S.ap.trick = true; S.ap.flip = true; S.ap.nextAir = 0; window.__maxFlip = 0; window.__flipPoll = setInterval(() => { window.__maxFlip = Math.max(window.__maxFlip, S.player.s.flip || 0); }, 30); });
    await until(page, () => window.__surf.stats.moves.some((m) => /Backflip|Corked/.test(m)), 60000).catch(() => {});
    const fl = await page.evaluate(() => { clearInterval(window.__flipPoll); const S = window.__surf; S.ap.flip = false; S.ap.trick = false; return { moves: S.stats.moves.slice(-4), maxFlip: +window.__maxFlip.toFixed(2), log: S.stats.log.filter((l) => / (flip|land|launch) /.test(l)).slice(-4) }; });
    h.expect(fl.moves.some((m) => /Backflip|Corked/.test(m)), `a flip was scored (${JSON.stringify(fl)})`);
    h.expect(fl.maxFlip > 3, `the rider turned upside down in the air (max ${fl.maxFlip} rad)`);
    h.expect(await page.evaluate(() => /Salto|flip/.test(document.querySelector(".shelp").textContent)), "the help lists the flip (Salto)");

    h.step("the barrel: the lip curls over him, the camera moves into the tube, the tube time scores");
    await until(page, () => ["ride", "paddle"].includes(window.__surf.player.s.mode), 8000).catch(() => {});
    await page.evaluate(() => { const S = window.__surf; S.ap.on = true; S.ap.tube = true; S.ap.greedy = true; S.pose({ off: -1.5, p: 0.85, phi: -0.15, speed: 8, crouch: 1, freeze: false }); S.ap.rideT = 2; S.ap.exitAt = 0; });
    await h.pause(1600);
    const tb = await page.evaluate(() => { const S = window.__surf, s = S.player.s; return { mode: s.mode, inTube: s.inTube, gap: +s.gap.toFixed(2), b: +s.b.toFixed(2), cam: +S.tubeCam().toFixed(2), tubeT: +S.scoring.st.tubeT.toFixed(2), status: document.querySelector(".shud .status").textContent }; });
    h.expect(tb.mode === "ride" && tb.inTube && tb.gap > 1.2 && tb.gap < 4.4, `riding inside the barrel with the lip over him (${JSON.stringify(tb)})`);
    h.expect(tb.cam > 0.6, `the camera moved into the tube (${tb.cam})`);
    h.expect(tb.tubeT > 0.8 && /Tube/.test(tb.status), `the tube time counts on the HUD (${tb.status})`);
    await h.shot("tube");
    // every 2 s inside the tube its points so far are banked (a wipeout only loses the open part); the HUD says so
    await until(page, () => window.__surf.scoring.tubeInfo().banked > 0 || !window.__surf.player.s.inTube, 4000).catch(() => {});
    await h.pause(250);
    const tbk = await page.evaluate(() => { const S = window.__surf; return { info: S.scoring.tubeInfo(), banked: S.scoring.st.banked, status: document.querySelector(".shud .status").textContent, toast: document.querySelector("#hudToast").textContent }; });
    h.expect(tbk.info.banked > 0 && tbk.info.bankT >= 2 && tbk.banked >= tbk.info.banked, `2 s in the tube: its points are banked (${JSON.stringify(tbk)})`);
    h.expect(/geséchert|safe/.test(tbk.status), `the HUD shows the banked tube seconds (${tbk.status})`);
    // pump out of the tube down the line (the move is scored when he leaves it)
    await page.evaluate(() => { const S = window.__surf; S.ap.tube = false; S.ap.greedy = false; S.ap.on = false; S.setInput({ up: true, steer: -0.15 }); });
    await until(page, () => window.__surf.stats.moves.some((m) => /^Tube/.test(m)) || window.__surf.player.s.mode !== "ride", 12000).catch(() => {});
    await page.evaluate(() => { window.__surf.setInput(null); window.__surf.ap.on = true; });
    const tm = await page.evaluate(() => ({ moves: window.__surf.stats.moves.slice(-3), mode: window.__surf.player.s.mode }));
    h.expect(tm.moves.some((m) => /^Tube/.test(m)), `out of the tube: a Tube move was scored (${JSON.stringify(tm)})`);

    h.step("the foam ball: stalling deep in the tube, it catches him; only the open part of the tube is lost, the banked seconds stay");
    await until(page, () => ["ride", "paddle"].includes(window.__surf.player.s.mode), 8000).catch(() => {});
    await page.evaluate(() => { const S = window.__surf; S.setInput(null); S.ap.on = true; S.ap.tube = true; S.ap.greedy = true; S.pose({ off: -1.5, p: 0.85, phi: -0.15, speed: 8, crouch: 1, freeze: false }); S.ap.rideT = 2; S.ap.exitAt = 0; window.__fw = S.stats.wipes; });
    await until(page, () => window.__surf.scoring.tubeInfo().banked > 0 || window.__surf.player.s.mode !== "ride", 6000).catch(() => {});
    const fb0 = await page.evaluate(() => { const S = window.__surf; const i = S.scoring.tubeInfo(); S.ap.on = false; S.setInput({ down: true, steer: 0 }); return { banked: i.banked, total: S.scoring.total() }; });
    await until(page, () => window.__surf.stats.wipes > window.__fw || window.__surf.player.s.mode !== "ride", 10000).catch(() => {});
    await h.pause(300);
    const fb = await page.evaluate(() => { const S = window.__surf; S.setInput(null); return { log: S.stats.log.filter((l) => / wipe /.test(l)).slice(-1)[0] || "", banner: document.querySelector("#hudBanner").textContent, last: S.stats.scores[S.stats.scores.length - 1], card: document.querySelector("#waveCard").hidden ? "" : document.querySelector("#waveCard").innerText.replace(/\s+/g, " ") }; });
    // (since 4 Dec the foam ball touches him for 0.35 s before it takes him: stalling on, the closing roof can come first)
    h.expect(/"reason":"(foam|lip)"/.test(fb.log) && /Tube ass zougaangen|tube closed|Lëps|lip/.test(fb.banner), `stalling in the tube: the tube closes on him (${fb.banner} | ${fb.log.slice(0, 80)})`);
    h.expect(fb0.banked > 0 && fb.last >= fb0.total, `the banked tube points stay on the wave card (${fb.last} >= ${fb0.total}, tube banked ${fb0.banked}; ${fb.card})`);
    await h.shot("tube-foam");

    h.step("wipe out: into the whitewater behind the breaking lip");
    await until(page, () => ["ride", "paddle"].includes(window.__surf.player.s.mode), 8000).catch(() => {});
    const w0 = await page.evaluate(() => window.__surf.stats.wipes);
    await page.evaluate(() => { window.__surf.ap.on = false; window.__surf.pose({ off: -22, p: 1.0, phi: -0.3, speed: 8, freeze: false, minP: 8 }); });
    await until(page, (n) => window.__surf.stats.wipes > n, 8000, w0).catch(() => {});
    const wp = await page.evaluate(() => ({ wipes: window.__surf.stats.wipes, mode: window.__surf.player.s.mode, log: window.__surf.stats.log.slice(-2), banner: document.querySelector("#hudBanner").textContent }));
    h.expect(wp.wipes > w0 && /Wipeout|Wäisswaasser/.test(wp.banner), `the whitewater takes him: ${wp.banner} (${JSON.stringify(wp.log)})`);
    await h.pause(900);
    await h.shot("wipeout");
    await until(page, () => window.__surf.player.s.mode === "paddle", 8000).catch(() => {});
    h.eq(await page.evaluate(() => window.__surf.player.s.mode), "paddle", "back on the board after the hold-down");

    h.step("score reporting: best wave board, heat board, the final heat score");
    await page.evaluate(() => window.__surf.reportForTest(2345));
    await h.pause(600);
    await page.evaluate(() => { window.__surf.game.heatLeft = 0.3; });
    await until(page, () => window.__surf.game.phase === "result", 10000).catch(() => {});
    await h.pause(400);
    const sc = await page.evaluate(() => window.__scoresSeen);
    h.expect(sc.some((e) => e.board === "surf-well" && e.score > 0), `a wave went to the best-wave board (${JSON.stringify(sc)})`);
    h.expect(sc.some((e) => e.board === "surf" && e.final && e.score > 0), "the heat ended with a final score on the heat board");
    h.expect(await page.evaluate(() => !document.querySelector(".sresult").hidden), "the heat result shows");
    await h.shot("result");

    h.step("in-game time of day and weather (T / G)");
    await page.click('.sresult [data-r="again"]');
    await until(page, () => window.__surf.game.phase === "play");
    const before = await page.evaluate(() => [window.__surf.env.state.timeId, window.__surf.env.state.weatherId]);
    await page.keyboard.press("KeyT"); await page.keyboard.press("KeyG");
    const after = await page.evaluate(() => [window.__surf.env.state.timeId, window.__surf.env.state.weatherId]);
    h.expect(after[0] !== before[0] && after[1] !== before[1], `T and G change the time of day and the weather (${before} -> ${after})`);

    h.step("touch controls at phone and iPad sizes: nothing overlaps, nothing off screen, big enough; the thumbs work");
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.w, height: size.h });
      await h.pause(500);
      await page.evaluate(() => { window.__surf.toPeak(); });
      await h.pause(400);
      const lay = await layout(page);
      h.expect(lay.touchShown, `${size.name}: the touch controls are shown`);
      h.eq([lay.overlaps, lay.off, lay.small, lay.scrollX], [[], [], [], false], `${size.name} ${size.w}x${size.h}: ${lay.n} controls, no overlaps, none off screen, all >= 40 px`);
      await h.shot(`touch-${size.name}`);
    }
    await page.evaluate(() => { window.__surf.ocean.prime(20); window.__surf.toPeak(); });
    await h.pause(300);
    const up = await page.locator('#touchControls [data-btn="up"]').boundingBox();
    const v0 = await page.evaluate(() => window.__surf.player.s.speed);
    await page.evaluate(({ x, y }) => document.querySelector('#touchControls [data-btn="up"]').dispatchEvent(new PointerEvent("pointerdown", { pointerId: 21, clientX: x, clientY: y, bubbles: true, pointerType: "touch" })), { x: up.x + 10, y: up.y + 10 });
    await h.pause(1500);
    const v1 = await page.evaluate(() => window.__surf.player.s.speed);
    await page.evaluate(() => document.querySelector('#touchControls [data-btn="up"]').dispatchEvent(new PointerEvent("pointerup", { pointerId: 21, bubbles: true, pointerType: "touch" })));
    h.expect(v1 > v0 + 0.8, `the ▲ button paddles (${v0.toFixed(1)} -> ${v1.toFixed(1)} m/s)`);

    h.step("real play, no pose: the autopilot catches 3 waves in a row within 3 minutes (duck dives, back to the peak after a ride), the camera keeps the rider in view, the HUD never shows more points than the wave card");
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.evaluate(() => {
      const S = window.__surf;
      S.setInput(null); S.start("free"); S.ap.on = true; S.ap.trick = true; S.ap.spin = 1; S.ap.tube = false; S.ap.mix = true; S.ap.greedy = false; S.ap.flip = false; S.ap.duck = true;
      const t0 = { take: S.stats.takeoffs, wipes: S.stats.wipes, scores: S.stats.scores.length };
      const P = window.__play = { t0, samples: 0, clear: 0, onScreen: 0, maxHud: 0, rides: [], ducks: 0, pushes: 0, tooClose: 0, cards: [], backs: 0, lastMode: "" };
      let riding = false;
      const v = new S.camera.position.constructor();
      window.__playPoll = setInterval(() => {
        const s = S.player.s, ride = s.mode === "ride" || s.mode === "air";
        if (s.mode === "duck" && P.lastMode !== "duck") P.ducks++;
        P.lastMode = s.mode;
        if (S.game.riding) { riding = true; P.maxHud = Math.max(P.maxHud, Number(document.querySelector("#hudPts").textContent.replace(/\D/g, "")) || 0); }
        if (ride && !s.inTube) {
          P.samples++; if (S.camClear()) P.clear++;
          if (S.camera.position.distanceTo(v.set(s.x, s.y + 0.9, s.z)) < 1.8) P.tooClose++;
          v.set(s.x, s.y + 0.9, s.z).project(S.camera);
          if (Math.abs(v.x) < 0.75 && Math.abs(v.y) < 0.8 && v.z < 1) P.onScreen++;
        }
        if (riding && !S.game.riding) {
          riding = false;
          const card = document.querySelector("#waveCard");
          P.cards.push({ hudMax: P.maxHud, score: S.stats.scores[S.stats.scores.length - 1], card: card.hidden ? "" : card.innerText.replace(/\s+/g, " ") });
          P.maxHud = 0;
        }
      }, 120);
    });
    const t3 = Date.now();
    await until(page, () => window.__surf.stats.takeoffs - window.__play.t0.take >= 3, 180000).catch(() => {});
    const playSecs = (Date.now() - t3) / 1000;
    await until(page, () => !window.__surf.game.riding, 40000).catch(() => {});
    await h.pause(500);
    const pl = await page.evaluate(() => { clearInterval(window.__playPoll); const S = window.__surf, P = window.__play; S.ap.on = false; S.ap.trick = false; S.ap.spin = 0; S.ap.mix = false; return { takeoffs: S.stats.takeoffs - P.t0.take, wipes: S.stats.wipes - P.t0.wipes, ducks: P.ducks, samples: P.samples, clear: P.clear, tooClose: P.tooClose, onScreen: P.onScreen, cards: P.cards, pushedWipes: S.stats.log.filter((l) => / wipe \{"reason":"pushed"/.test(l)).length, log: S.stats.log.slice(-6) }; });
    h.expect(pl.takeoffs >= 3, `3 waves caught in ${playSecs.toFixed(0)} s of real play without pose (${pl.takeoffs} take-offs, ${pl.wipes} wipeouts, ${pl.ducks} duck dives)`);
    h.expect(pl.samples > 20 && pl.clear / pl.samples >= 0.9, `riding: the camera sees the rider (clear view in ${pl.clear} of ${pl.samples} samples)`);
    h.expect(pl.samples > 20 && pl.onScreen / pl.samples >= 0.97, `riding: the rider stays in the middle of the screen (${pl.onScreen} of ${pl.samples} samples)`);
    h.expect(pl.tooClose <= 1, `riding: the camera never comes closer than 1.8 m to him (${pl.tooClose} of ${pl.samples} samples)`);
    const badCards = pl.cards.filter((c) => !(c.hudMax <= c.score + 1) || (c.card && !(c.card.includes(c.score.toLocaleString("de-LU")) || c.card.includes(c.score.toLocaleString("en-US")))));
    h.eq(badCards, [], `the HUD during each wave never showed more than its wave card says (${JSON.stringify(pl.cards.map((c) => [c.hudMax, c.score, /verluer|lost/.test(c.card)]))})`);
    await h.shot("real-play");

    h.step("a slow tablet (every picture takes 34 ms on a 60 Hz display, from the first one on): Automatesch goes a level down by itself");
    await page.addInitScript(() => {
      if (!/slowtablet=1/.test(location.search)) return;
      let isDrawn = false;
      window.requestAnimationFrame = (cb) => setTimeout(() => { isDrawn = false; cb(performance.now()); }, 16);
      const draw = WebGL2RenderingContext.prototype.drawElements;
      WebGL2RenderingContext.prototype.drawElements = function slowDraw(...args) { draw.apply(this, args); if (!isDrawn) { isDrawn = true; const t = performance.now(); while (performance.now() - t < 34); } };
      localStorage.setItem("pb_surf_gfx_auto", "medium");
    });
    await h.goto("/pb/surf.html?debug=1&time=mettes&weather=klor&seed=7&tut=0&autostart=free&slowtablet=1");
    await ready(page);
    h.eq(await page.evaluate(() => document.documentElement.dataset.surfQuality), "medium", "it starts on Mëttel");
    const isLower = await page.waitForFunction(() => document.documentElement.dataset.surfQuality === "low", null, { timeout: 40000, polling: 250 }).then(() => true).catch(() => false);
    h.expect(isLower, `and drops to Niddreg (${JSON.stringify(await page.evaluate(() => window.__surf.gfx()))})`);

    h.step("the hub: the tile, the game in the arcade frame, a wave saved to the board");
    await h.signIn();
    await page.setViewportSize({ width: 1180, height: 820 });
    await h.goto("/pixelbreak.html");
    const tile = page.locator(".game-card", { hasText: "Surf Spot" }).first();
    await tile.waitFor({ timeout: 20000 });
    h.expect(await tile.isVisible(), "the Surf Spot tile is in the arcade");
    const from = h.backend.calls.length;
    await h.goto("/pixelbreak.html?g=surf");
    await page.waitForFunction(() => { const f = document.getElementById("gf"); return f && f.contentWindow && f.contentWindow.__surf && f.contentDocument.documentElement.dataset.surfReady === "1"; }, null, { timeout: 120000 });
    const frame = page.frames().find((f) => f.parentFrame());
    await frame.evaluate(() => { window.__surf.start("free"); window.__surf.reportForTest(3210); });
    await h.pause(4000);
    const posts = h.backend.calls.slice(from).filter((c) => c.name === "scores" && c.method === "POST").map((c) => ({ id: c.body.game_id, score: c.body.score }));
    h.expect(posts.some((p) => p.id === "surf-well" && p.score === 3210), `the hub saved the wave to the board surf-well (${JSON.stringify(posts)})`);
    await h.shot("hub");

    const real = errors.filter((e) => !/favicon|Failed to load resource.*(goatcounter|count)/i.test(e));
    h.eq(real, [], "zero console errors");
  },
};

runIfMain(import.meta.url, flow);
