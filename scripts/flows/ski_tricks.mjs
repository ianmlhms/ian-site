/* Flow: Ski Alpen tricks (1 Dec 2026; a player on a keyboard: "almost impossible to land a trick, you always need to land perfectly ... land
 * backwards with the skis ... more tricks on other letters"; Ian: twin tips that ride backwards, an easier gear switch, no busier riding screen).
 *   - park runs in Espace Killy (Grattalu) on skis and on the snowboard: a park rider holds the kicker lanes, the REAL keys are pressed in the air:
 *     U / O spins (tap = 180, hold = more, it finishes itself), B backflip, 1-4 grabs; every trick is named (board / ski names, Switch / Fakie)
 *     and nobody falls; a 180 on skis lands switch (no fall, «Switch» in the name) and turns back round after a moment
 *   - forgiving landings: the yaw is turned right before touch-down: 30 deg = clean, 55 deg = a wobble (sketchy), 85 deg = a fall
 *   - twin tips: U on the snow = a 180 into switch, he rides backwards as long as he likes (a bit slower), D still turns to the right, the
 *     figure faces back; O turns him round again
 *   - the gear switch: the 🎿 button only standing still (never while riding), H cycles Ski -> Twin-Tip -> Snowboard (refused while riding
 *     fast), the small gear card, the toggle on the map's start panel, the pause menu row + the controls list with the new keys
 *   - iPhone landscape 874x402: the gear card fits.
 * Shots: SKI_TRICK_SHOTS (default ~/work/ski-shots) tricks-*.png. Chromium + WebKit (FLOW_BROWSER=webkit). Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const OUT = process.env.SKI_TRICK_SHOTS || path.join(os.homedir(), "work/ski-shots");
const WK = process.env.FLOW_BROWSER === "webkit" ? "-webkit" : "";

export const flow = {
  name: "ski-tricks",
  fullChromium: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {
      try {
        if (!sessionStorage.getItem("skiTricksInit")) {
          sessionStorage.setItem("skiTricksInit", "1");
          localStorage.removeItem("pb_ski_save"); localStorage.removeItem("pb_ski_cam"); localStorage.removeItem("pb_ski_npcs"); localStorage.removeItem("pb_ski_lastski");
          localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday");
        }
      } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    fs.mkdirSync(OUT, { recursive: true });
    const shot = (name) => page.screenshot({ path: path.join(OUT, `tricks-${name}${WK}.png`) });
    const S = (fn, arg) => page.evaluate(fn, arg);

    h.step("boot: free ride in Espace Killy");
    await h.goto("/pb/ski.html?resort=killy&go=1&debug=1&q=low");
    await page.waitForFunction(() => (window.__ski && window.__ski.game.mode === "freeride" && window.__ski.game.phase === "running" && document.documentElement.dataset.skiScreen === "ski") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
    h.eq(await S(() => document.documentElement.dataset.bootError || ""), "", "boots without an error");
    h.eq(await S(() => window.__ski.gear), "ski", "a new player starts on skis");

    /* ---------------- park runs: the real keys in the air ---------------- */
    /** Starts a park run with the park rider in the kicker lanes; in the air the keyboard's trick keys are merged in; __trk.inject = deg
     *  turns the yaw right before touch-down. */
    const parkRun = async () => {
      await S(async () => {
        const S2 = window.__ski;
        S2.startPark();
        const { parkRider } = await import("/pb/ski/modes/park-check.js");
        const L = S2.parkLayout, plan = [];
        for (const k of L.kickers) { plan.push({ v: k.v, until: k.s0 + k.run + 2, speed: k.size === "L" ? 12.5 : 11 }); plan.push({ v: k.v, until: k.end + 6, speed: 11 }); }
        plan.push({ v: 0, until: 1e9, speed: 10 });
        const rider = parkRider(L, plan);
        window.__trk = { inject: null, injected: null };
        S2.game.bot = (st) => {
          const b = rider(st);
          if (st.grounded) return b;
          const k = S2.input.read();
          const T = window.__trk;
          if (T.inject != null && st.vy < 0 && st.air > 0.3) {
            const gap = st.y - S2.world.height(st.x, st.z);
            if (gap < -st.vy * (1 / 120) * 2.5 + 0.01) {
              const off = T.inject * Math.PI / 180;
              S2.game.state = { ...st, heading: st.heading + off, spin: (st.spin || 0) + off, spinGo: 0, flipGo: 0 };
              T.injected = T.inject; T.inject = null;
            }
          }
          return { ...b, steer: k.spinKey ? 0 : b.steer, spinKey: k.spinKey, flipKey: k.flipKey, grabKey: k.grabKey, trick: b.trick || k.trick };
        };
      });
      await page.waitForFunction(() => window.__ski.game.mode === "park" && window.__ski.game.phase === "running", null, { timeout: 30000 });
    };
    const endPark = () => S(() => { window.__ski.game.bot = null; window.__trk = null; });
    /** Waits for the next air (off a kicker), runs act() in it, waits for the landing; returns what happened. */
    const air = async (label, act, { inject = null, after = null } = {}) => {
      await page.waitForFunction(() => { const s = window.__ski.state; return s && s.crash === 0 && s.grounded; }, null, { timeout: 60000, polling: 16 });
      const n0 = await S(() => window.__ski.modes.judge.tricks.length);
      if (inject != null) await S((d) => { window.__trk.inject = d; }, inject);
      await page.waitForFunction(() => { const s = window.__ski.state; return s && !s.grounded && s.air > 0.05 && s.crash === 0; }, null, { timeout: 60000, polling: 16 });
      await act();
      await page.waitForFunction(() => { const s = window.__ski.state; return s && (s.grounded || s.crash > 0); }, null, { timeout: 15000, polling: 16 });
      const r = await S((n) => { const s = window.__ski.state, t = window.__ski.modes.judge.tricks; return { crash: s.crash > 0, kind: s.crashKind, landSw: s.landSw, landRes: s.landRes, landQ: s.landQ, trick: t.length > n ? t[t.length - 1] : null, injected: window.__trk && window.__trk.injected }; }, n0);
      if (after) await after(r);
      console.log(`      ${label}: ${r.crash ? `FALL (${r.kind})` : r.trick ? `${r.trick.name} · ${r.trick.quality} +${r.trick.points}` : "no trick"}${r.landRes ? ` · ${r.landRes}° left over` : ""}`);
      return r;
    };
    const tap = async (key, ms = 60) => { await page.keyboard.down(key); await h.pause(ms); await page.keyboard.up(key); };
    const holdKeys = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await h.pause(ms); for (const k of keys) await page.keyboard.up(k); };

    for (const gear of ["ski", "board"]) {
      const board = gear === "board";
      h.step(`${board ? "snowboard" : "skis"}: a park run with the trick keys (U / O, B, 1-4)`);
      await S(() => { window.__ski.game.bot = null; window.__ski.showMap(); });
      await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 30000 });
      await S((g) => window.__ski.setGear(g, true), gear);
      h.eq(await S(() => window.__ski.gear), gear, `gear: ${gear}`);
      await parkRun();
      const a0 = await air("U tap", () => tap("u"), {
        after: async (r) => {
          if (!board && !r.crash) { await S(() => { window.__ski.game.paused = true; }); await h.pause(250); await shot("ski-switch"); await S(() => { window.__ski.game.paused = false; }); }
        },
      });
      h.expect(!a0.crash && a0.trick && /180/.test(a0.trick.name) && a0.landSw === 1 && (board ? /Fakie/ : /Switch/).test(a0.trick.name), `U tap: a 180, landed ${board ? "fakie" : "switch"} without a fall (${a0.trick ? a0.trick.name : "-"})`);
      if (!board) {
        const back = await page.waitForFunction(() => window.__ski.state.sw === 0, null, { timeout: 4000, polling: 50 }).then(() => true, () => false);
        h.expect(back, "normal skis: after the switch landing he turns back round by himself");
      }
      const a1 = await air(board ? "2 = Indy" : "1 = Safety", async () => {
        await page.keyboard.down(board ? "2" : "1");
        await h.pause(330);
        if (board) {
          await S(() => { window.__ski.game.paused = true; window.__ski.orbit(110, 5.5, 1.4, 50); });
          await h.pause(450); await shot("board-grab");
          await S(() => { window.__ski.orbit(null); window.__ski.game.paused = false; });
        }
        await h.pause(120);
        await page.keyboard.up(board ? "2" : "1");
      });
      h.expect(!a1.crash && a1.trick && (board ? /Indy/ : /Safety/).test(a1.trick.name), `grab key: ${a1.trick ? a1.trick.name : "-"}`);
      const a2 = await air(`O held + ${board ? "1 Mute" : "3 Tail grab"}`, async () => { await holdKeys(["o"], 380); await holdKeys([board ? "1" : "3"], 380); });
      h.expect(!a2.crash && a2.trick && /360/.test(a2.trick.name) && (board ? /Mute/ : /Tail grab/).test(a2.trick.name), `spin + grab add up: ${a2.trick ? `${a2.trick.name} +${a2.trick.points}` : "-"}`);
      const a3 = await air(`B + 4 ${board ? "Method" : "Japan"}`, async () => { await tap("b", 80); await h.pause(150); await holdKeys(["4"], 420); });
      h.expect(!a3.crash && a3.trick && /Backflip/.test(a3.trick.name) && (board ? /Method/ : /Japan/).test(a3.trick.name), `backflip key + grab: ${a3.trick ? a3.trick.name : "-"}`);
      await endPark();

      h.step(`${board ? "snowboard" : "skis"}: forgiving landings (the yaw turned right before touch-down)`);
      await parkRun();
      // (turned ~2-3 physics steps before the contact: the settle takes ~3° a step back, so 39 lands with ~30 left over)
      const l30 = await air("~30 deg left over", async () => {}, { inject: 39 });
      h.expect(l30.injected === 39 && !l30.crash && l30.landRes >= 24 && l30.landRes <= 40 && l30.landQ === 0, `~30° left over at touch-down: no fall, snapped clean (${l30.landRes}°, ${l30.trick ? l30.trick.quality : "no trick"})`);
      const l55 = await air("~55 deg left over", async () => {}, { inject: 64 });
      h.expect(l55.injected === 64 && !l55.crash && l55.landRes > 40 && l55.landQ === 1, `~55° left over: a wobble (sketchy), no fall (${l55.landRes}°, ${l55.trick ? `${l55.trick.name} ${l55.trick.quality}` : "-"})`);
      const l85 = await air("~80 deg left over", async () => {}, { inject: 88 });
      h.expect(l85.injected === 88 && l85.crash && l85.landRes > 70, `~80° left over (clearly sideways): a fall (${l85.landRes}°, ${l85.kind})`);
      await endPark();
    }

    /* ---------------- twin tips: riding backwards ---------------- */
    h.step("twin tips: U on the snow = switch, backwards as long as he likes, D turns right, O turns round");
    await S(() => window.__ski.goFree(window.__ski.spawn.id));
    await page.waitForFunction(() => window.__ski.game.mode === "freeride" && window.__ski.game.phase === "running", null, { timeout: 30000 });
    h.expect(await S(() => window.__ski.setGear("twin", true)), "standing at the lift: twin tips on");
    h.eq(await S(() => [document.documentElement.dataset.skiType, window.__ski.world.switchFree]), ["park", true], "the twin tips (type 'park') ride switch freely");
    const spot = await S(() => {
      const S2 = window.__ski;
      const L = S2.pistes.list.filter((p) => (p.diff === "blue" || p.diff === "red") && p.length > 900);
      for (const p of L) for (const f of [0.3, 0.45, 0.6]) {
        const a = p.at(p.length * f, {}), b = p.at(Math.min(p.length, p.length * f + 120), {});
        if ((S2.surface.height(a.x, a.z) - S2.surface.height(b.x, b.z)) / 120 > 0.18) return { x: a.x, z: a.z, h: Math.atan2(a.dz, a.dx) };
      }
      const p = L[0], a = p.at(p.length * 0.4, {}); return { x: a.x, z: a.z, h: Math.atan2(a.dz, a.dx) };
    });
    const ride = async (sw, secs) => {
      await S((p) => { window.__ski.place(p.x, p.z, p.h); }, spot);
      await page.evaluate(({ x, z }) => window.__ski.streamer.ready(x, z, 300), spot);
      await h.pause(300);
      if (sw) { await tap("u", 80); await page.waitForFunction(() => window.__ski.state.sw === 1 && Math.abs(window.__ski.state.swa - Math.PI) < 0.05, null, { timeout: 4000 }); }
      await page.keyboard.down("Space");
      await h.pause(secs * 1000);
      const r = await S(() => { const s = window.__ski.state; return { sw: s.sw, swa: s.swa, kmh: s.speed * 3.6, travel: Math.atan2(s.vz, s.vx), crash: s.crash > 0 }; });
      return r;
    };
    const fwd = await ride(false, 4);
    await page.keyboard.up("Space");
    const back = await ride(true, 4);
    h.expect(back.sw === 1 && !back.crash && back.kmh > 8, `switch: riding backwards at ${back.kmh.toFixed(0)} km/h after 4 s (forward from the same spot: ${fwd.kmh.toFixed(0)} km/h)`);
    h.expect(back.kmh < fwd.kmh, `switch is a bit slower (${back.kmh.toFixed(1)} < ${fwd.kmh.toFixed(1)} km/h)`);
    const t0 = back.travel;
    await page.keyboard.down("d"); await h.pause(700); await page.keyboard.up("d");
    const turned = await S((a) => { const s = window.__ski.state, t = Math.atan2(s.vz, s.vx); return Math.atan2(Math.sin(t - a), Math.cos(t - a)); }, t0);
    h.expect(turned > 0.05, `D while switch turns to the right like forwards (${(turned * 180 / Math.PI).toFixed(0)}°)`);
    await h.pause(2500);
    const still = await S(() => { const s = window.__ski.state, m = window.__ski.skier; return { sw: s.sw, swa: s.swa, crash: s.crash > 0 }; });
    h.expect(still.sw === 1 && !still.crash, `twin tips: still switch after ${(4 + 3.2).toFixed(0)} s (no forced turn-round)`);
    await S(() => window.__ski.orbit(null));
    await h.pause(300);
    await shot("twintip-switch");
    await S(() => { window.__ski.game.paused = true; window.__ski.orbit(75, 3.6, 1.1); });
    await h.pause(450);
    await shot("twintip-switch-side");
    await S(() => { window.__ski.orbit(null); window.__ski.game.paused = false; });
    await page.keyboard.up("Space");
    await tap("o", 80);
    const fwdAgain = await page.waitForFunction(() => window.__ski.state.sw === 0, null, { timeout: 4000 }).then(() => true, () => false);
    h.expect(fwdAgain, "O on the snow: back to forwards");

    /* ---------------- the gear switch ---------------- */
    h.step("the gear switch: only standing still, H cycles, refused while riding fast, the small card");
    await S((p) => { window.__ski.place(p.x, p.z, p.h); }, spot);
    await h.pause(700);
    const countHud = () => S(() => [...document.querySelectorAll(".hud button, .hud .minimap, #touchControls button, .liftbtn, .skibtn")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && !e.hidden && e.offsetParent !== null && getComputedStyle(e).visibility !== "hidden"; }).map((e) => e.id || e.dataset.b || e.className));
    const standing = await countHud();
    const btn = await S(() => { const b = document.getElementById("skiSwap"); return b && !b.hidden ? b.textContent : null; });
    h.expect(btn && /Twin-Tip/.test(btn), `standing still: the gear button shows (${btn})`);
    await tap("h");
    h.eq(await S(() => window.__ski.gear), "board", "H: Twin-Tip -> Snowboard");
    await page.keyboard.down("Space");
    await page.waitForFunction(() => window.__ski.state.speed > 4, null, { timeout: 8000 });
    await h.pause(400);
    const moving = await countHud();
    const hidden = await S(() => document.getElementById("skiSwap").hidden);
    h.expect(hidden && !moving.some((n) => /skibtn/.test(String(n))), `riding: no gear button (${moving.length} HUD controls riding, ${standing.length} standing)`);
    console.log(`      HUD controls riding: ${moving.length} [${moving.join(", ")}]`);
    await tap("h");
    const refused = await S(() => ({ gear: window.__ski.gear, toast: (document.querySelector(".hud .toast, #hToast") || {}).textContent || "" }));
    h.expect(refused.gear === "board", `H while riding fast: refused, still the board (${refused.toast})`);
    await page.keyboard.up("Space");
    await S((p) => { window.__ski.place(p.x, p.z, p.h); }, spot);
    await page.waitForFunction(() => !document.getElementById("skiSwap").hidden, null, { timeout: 5000 });
    await page.click("#skiSwap");
    await page.waitForSelector("#gearCard");
    const cardBtns = await page.$$eval("#gearCard [data-gear]", (b) => b.map((x) => `${x.dataset.gear}:${x.getAttribute("aria-pressed")}`));
    h.eq(cardBtns, ["ski:false", "twin:false", "board:true"], "the gear card: Ski · Twin-Tip · Snowboard, the board marked");
    await shot("gear-switch");
    await page.click('#gearCard [data-gear="ski"]');
    await page.waitForFunction(() => !document.getElementById("gearCard") && window.__ski.gear === "ski", null, { timeout: 5000 });
    h.eq(await S(() => [window.__ski.skier.board, window.__ski.progress().ski]), [false, "allmountain"], "picked Ski: skis on the figure at once, saved");

    h.step("the pause menu: the gear row and the controls list with the new keys");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#menuCard");
    const menu = await page.textContent("#menuCard");
    h.expect(/Ausrüstung/.test(menu) && (await page.$$("#mGear [data-gear]")).length === 3, "the menu has the gear row (3 choices)");
    h.expect(/U \/ O/.test(menu) && /Backflip/.test(menu) && /1 2 3 4/.test(menu) && /Ëmdréien/.test(menu) && /Ausrüstung\s*H/.test(menu.replace(/\s+/g, " ")), "the controls list names U / O, B, 1 2 3 4, the ground 180 and H");
    await page.$eval("#menuCard .rows", (e) => e.scrollIntoView({ block: "center" }));
    await shot("controls");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("menuCard"), null, { timeout: 5000 });

    h.step("the map: the gear toggle in its header (next to Weiderfueren), on every tab");
    await page.keyboard.press("m");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 30000 });
    const seg = await page.$$eval("#segGear [data-gear]", (b) => b.map((x) => ({ g: x.dataset.gear, on: x.classList.contains("on"), vis: x.getBoundingClientRect().width > 20 })));
    h.expect(seg.length === 3 && seg.every((x) => x.vis) && seg.find((x) => x.g === "ski").on, `three-way toggle visible on the piste tab (${JSON.stringify(seg)})`);
    await page.click('#segGear [data-gear="twin"]');
    h.eq(await S(() => [window.__ski.gear, document.documentElement.dataset.skiType]), ["twin", "park"], "a tap on Twin-Tip: the twin tips");
    await page.click('.modetabs [data-mode="park"]');
    h.expect(await page.$eval("#segGear", (e) => e.getBoundingClientRect().height > 20), "the toggle stays in view on the park tab");
    await shot("map-gear");
    await page.click('#segGear [data-gear="ski"]');
    await page.click('.modetabs [data-mode="piste"]');

    h.step("iPhone landscape 874x402: the gear card fits");
    await page.click("#mapResume").catch(() => page.keyboard.press("Escape"));
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running", null, { timeout: 30000 });
    await page.setViewportSize({ width: 874, height: 402 });
    await S((p) => { window.__ski.place(p.x, p.z, p.h); }, spot);
    await page.waitForFunction(() => !document.getElementById("skiSwap").hidden, null, { timeout: 5000 });
    await page.click("#skiSwap");
    await page.waitForSelector("#gearCard");
    const fit = await page.$eval("#gearCard", (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
    h.expect(fit, "the gear card is inside the phone screen");
    await shot("gear-switch-phone");
    await page.click('#gearCard [data-a="close"]');
    await page.setViewportSize({ width: 1180, height: 820 });

    h.eq(errors, [], "zero page errors");
  },
};

runIfMain(import.meta.url, flow);
