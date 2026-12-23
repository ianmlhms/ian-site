/* Flow: Surf Spot first-time guide (2 Dec 2026). A fresh player starts free surf: the guide opens by itself and walks through its
 * nine steps (paddle to the peak, paddle into a wave, stand up, steer, pump, a turn, an air, the barrel, a duck dive), each one only
 * moving on when it was done; keyboard caps on desktop, the touch buttons on a phone (and the real button pulses); skip works; it is
 * remembered (local storage + the save) and can be started again from the menu ("Wéi spillen?"). Zero console errors.
 * SURF_TUT_SHOTS=<dir> also saves tutorial-*.png there. Run in Chromium and WebKit: FLOW_BROWSER=webkit node scripts/flows/run_all.mjs =surf-tutorial */
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const PAGE = "/pb/surf.html?debug=1&q=low&time=mettes&weather=klor&seed=7";
const until = (page, fn, timeout = 30000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const shotDir = process.env.SURF_TUT_SHOTS || "";

/* In the page: plays each step the way a player would (autopilot for paddling / take-off, inputs for the rest). */
const DRIVER = () => {
  const S = window.__surf;
  let k = 0;
  window.__tutDriver = setInterval(() => {
    const id = S.tutorial.stepId, s = S.player.s, riding = s.mode === "ride" || s.mode === "air";
    k++;
    S.ap.trick = false; S.ap.flip = false;
    // the guide's card is the only instruction: the status line only ever shows the time in the tube
    const line = document.querySelector("#hudStatus").textContent;
    if (id && id !== "done" && line && !/^Tube! [\d.,]+ s( · \d+ s (geséchert|safe))?$/.test(line)) (window.__twoLines ||= []).push(`${id}: ${line}`);
    if (id === "pump" && s.mode === "ride") { S.ap.on = false; S.setInput({ up: true, steer: -0.35 }); return; }
    if (id === "turn" && s.mode === "ride") { S.ap.on = false; S.setInput({ steer: Math.floor(k / 7) % 2 ? 1 : -1, up: true }); return; }
    if (id === "duck" && s.mode === "paddle") { S.ap.on = false; S.setInput(k % 6 < 2 ? { down: true } : {}); return; }
    if (id === "tube" && s.mode === "ride" && !window.__tubePosed) { window.__tubePosed = true; S.pose({ off: -1.5, p: 0.85, phi: -0.15, speed: 8, crouch: 1, freeze: false }); S.ap.rideT = 2; }
    S.setInput(null); S.ap.on = true;
    S.ap.trick = id === "air"; S.ap.tube = id === "tube";
    void riding;
  }, 50);
};

export const flow = {
  name: "surf-tutorial",
  fullChromium: true,
  touch: true,
  viewport: { width: 1280, height: 800 },
  backend: { tables: { scores: () => [], game_saves: () => [] } },
  async run(h) {
    const { page } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const card = () => page.evaluate(() => { const b = document.querySelector(".stut"); return { shown: !!b && !b.hidden && getComputedStyle(b).display !== "none", step: window.__surf.tutorial.stepId, text: b ? b.querySelector(".tut-text").textContent : "", caps: b ? [...b.querySelectorAll("kbd.cap")].map((e) => e.textContent) : [], hint: [...document.querySelectorAll("#touchControls .hint")].map((e) => e.dataset.btn || "pad") }; });
    const save = async (name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, `tutorial-${name}.png`) }); await h.shot(name); };

    h.step("a fresh player: free surf opens the guide by itself (step 1: paddle to the peak, keyboard caps)");
    await h.goto(PAGE);
    await page.waitForFunction(() => document.documentElement.dataset.surfReady === "1" || document.documentElement.dataset.bootError, null, { timeout: 120000 });
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    h.expect(await page.evaluate(() => /Wéi spillen\?|How to play\?/.test(document.querySelector(".smenu").textContent)), "the menu offers the guide (Wéi spillen? / How to play?)");
    await page.click('.smenu [data-mode="free"]');
    await until(page, () => window.__surf.game.phase === "play");
    await page.keyboard.down("KeyW"); await h.pause(500); await page.keyboard.up("KeyW");
    let c = await card();
    h.expect(c.shown && c.step === "peak" && /Paddelen|Paddle/.test(c.text), `the guide shows step 1 (${JSON.stringify(c)})`);
    h.expect(c.caps.includes("W") && c.caps.includes("A"), `with the keyboard keys as caps (${c.caps})`);
    await save("desktop-1");

    h.step("the guide waits until each step is done, then moves on (played through: peak, wave, stand up, steer, pump, turn, air, barrel, duck dive)");
    await page.evaluate(DRIVER);
    await until(page, () => ["steer", "pump"].includes(window.__surf.tutorial.stepId) || !window.__surf.tutorial.active, 120000).catch(() => {});
    await save("desktop-4");
    await until(page, () => !window.__surf.tutorial.active, 300000).catch(() => {});
    const seen = await page.evaluate(() => window.__surf.tutorial.st.log.filter((id, i, a) => id !== a[i - 1]));
    // a missed wave sends him back from "stand" to "wave": that is allowed, the order must hold
    const order = ["peak", "wave", "stand", "steer", "pump", "turn", "air", "tube", "duck", "done"];
    const ok = seen.every((id, i) => i === 0 || order.indexOf(id) === order.indexOf(seen[i - 1]) + 1 || (id === "wave" && seen[i - 1] === "stand"));
    h.expect(ok && seen[seen.length - 1] === "done" && order.every((id) => seen.includes(id)), `every step came, in order, each only after it was done (${seen.join(" > ")})`);
    h.eq(await page.evaluate(() => window.__twoLines || []), [], "never a second instruction in the status line");
    const fin = await page.evaluate(() => ({ active: window.__surf.tutorial.active, ls: localStorage.getItem("pb_surf_tut"), tut: window.__surf.progress().tut }));
    h.eq([fin.active, fin.ls, fin.tut], [false, "1", 1], "finished: remembered in local storage and in the save");
    await page.evaluate(() => { clearInterval(window.__tutDriver); window.__surf.ap.on = false; window.__surf.setInput(null); });

    h.step("from the menu again, on a phone in landscape: the touch buttons, the real button pulses; skip ends it");
    await page.setViewportSize({ width: 874, height: 402 });
    await h.pause(400);
    await page.evaluate(() => window.__surf.openMenu());
    await page.click('.smenu [data-m="tutorial"]');
    await until(page, () => window.__surf.tutorial.active && window.__surf.game.phase === "play");
    const up = await page.locator('#touchControls [data-btn="up"]').boundingBox();
    await page.evaluate(({ x, y }) => { const b = document.querySelector('#touchControls [data-btn="up"]'); b.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 31, clientX: x, clientY: y, bubbles: true, pointerType: "touch" })); b.dispatchEvent(new PointerEvent("pointerup", { pointerId: 31, bubbles: true, pointerType: "touch" })); }, { x: up.x + 10, y: up.y + 10 });
    await h.pause(400);
    c = await card();
    h.expect(c.shown && c.step === "peak" && c.caps.includes("▲") && c.hint.includes("up"), `touch caps and the pulsing ▲ button (${JSON.stringify(c)})`);
    const layout = () => page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const t = r(".stut"), items = [r("#touchControls .pad"), ...[...document.querySelectorAll("#touchControls .tbtn")].map((e) => e.getBoundingClientRect()), r(".shud .hud-tc"), r(".shud .hud-tl")];
      const hit = items.filter((b) => b && b.width && t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top).length;
      const head = document.querySelector("#tutStep").getBoundingClientRect();
      return { hit, isHeadOk: head.height < 20 && head.right <= document.querySelector("#tutSkip").getBoundingClientRect().left, inside: t.left >= 0 && t.right <= innerWidth && t.bottom <= innerHeight && t.top >= 0, right: +(t.right / innerWidth).toFixed(2) };
    });
    let lay = await layout();
    h.expect(lay.hit === 0 && lay.isHeadOk && lay.inside && lay.right < 0.4, `the guide card overlaps no control nor the points, and leaves the middle to the surfer (${JSON.stringify(lay)})`);
    await page.setViewportSize({ width: 667, height: 375 });
    await page.evaluate(() => { document.querySelector("#tutText").textContent = "Stay close to the foam and crouch: the wave rolls over you, that is the tube."; });
    lay = await layout();
    h.expect(lay.hit === 0 && lay.isHeadOk && lay.inside && lay.right < 0.4, `nor on a small phone with the longest line (${JSON.stringify(lay)})`);
    const toast = await page.evaluate(() => {
      const e = document.querySelector("#hudToast"), was = e.textContent; e.textContent = "+15.317 (×3,3)";
      const t = e.getBoundingClientRect(), p = document.querySelector("#touchControls .pad").getBoundingClientRect(), c = document.querySelector(".stut").getBoundingClientRect(); e.textContent = was;
      return { pad: Math.round(t.left - p.right), card: Math.round(t.top - c.bottom), middle: Math.round(innerWidth / 2 - t.right) };
    });
    h.expect(toast.pad >= 4 && toast.card >= 4 && toast.middle >= 30, `the points of a chain stand between the pad and the surfer (${JSON.stringify(toast)})`);
    await save("phone-small");
    await page.setViewportSize({ width: 820, height: 1180 });
    const gap = await page.evaluate(() => {
      const st = document.querySelector("#hudStatus"), clock = document.querySelector("#hudClock"), nav = document.querySelector("#hudNav"), was = [st.textContent, st.className, clock.hidden, nav.hidden];
      st.textContent = "Dréi dech Richtung Strand a paddel!"; st.className = "status go"; clock.hidden = false; nav.hidden = false;
      const under = Math.round(document.querySelector(".stut").getBoundingClientRect().top - Math.max(clock.getBoundingClientRect().bottom, st.getBoundingClientRect().bottom));
      [st.textContent, st.className, clock.hidden, nav.hidden] = was;
      return under;
    });
    h.expect(gap >= 0, `an upright tablet: the guide card is below the arrow, a hint of two lines and the clock (${gap} px)`);
    await page.setViewportSize({ width: 1180, height: 820 });
    const fall = await page.evaluate(() => {
      const el = document.querySelector("#hudBanner"), was = [el.textContent, el.className];
      el.textContent = window.__surf.tutorial.failText("over"); el.className = "banner bad show";
      const view = document.querySelector("#surfCanvas").getBoundingClientRect(), bottom = +((el.getBoundingClientRect().bottom - view.top) / view.height).toFixed(2);
      const card = getComputedStyle(document.querySelector(".stut")).visibility;
      [el.textContent, el.className] = was;
      return { bottom, card };
    });
    h.expect(fall.bottom < 0.36 && fall.card === "hidden", `a fall during the guide: its message takes the card's place, above the surfer (${JSON.stringify(fall)})`);
    await page.setViewportSize({ width: 874, height: 402 });
    await save("phone-1");
    await page.evaluate(() => { window.__surf.player.place(16, 0, -Math.PI / 2); });
    await until(page, () => window.__surf.tutorial.stepId === "wave", 8000).catch(() => {});
    await save("phone-2");
    h.step("a missed wave (he only lies there): one sentence says what to do differently");
    await until(page, () => /fort|gone/.test(document.querySelector("#hudBanner.bad.show")?.textContent || ""), 25000).catch(() => {});
    const missed = await page.evaluate(() => [document.querySelector("#hudBanner").textContent, window.__surf.tutorial.failText("stand")]);
    h.eq(missed[0], missed[1], "the wave had him: press \"stand up\" sooner");
    await page.click("#tutSkip");
    await h.pause(300);
    h.eq(await page.evaluate(() => [window.__surf.tutorial.active, document.querySelector(".stut").hidden]), [false, true], "skip closes the guide");

    const real = errors.filter((e) => !/favicon|Failed to load resource.*(goatcounter|count)/i.test(e));
    h.eq(real, [], "zero console errors");
  },
};

runIfMain(import.meta.url, flow);
