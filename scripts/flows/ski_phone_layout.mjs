/* Flow: Ski Alpen phone layout (1 Dec 2026). The owner's iPhone (landscape, ~874x402, notch) showed the navigation chip covering half the view and the
 * big «Hocken» button sitting on top of the right-hand column of square buttons. Checked at iPhone landscape 874x402 / 932x430, small 667x375, iPhone
 * portrait 390x844 / 375x667 and iPad 1180x820 / 820x1180, free ride in the 3 Vallées with a navigation to a lift running (touch):
 *   - every visible touch control (pad, Trick / Sprong / Bremsen / Hocken, the HUD buttons, the nav chip with its stop button, the minimap) is
 *     inside the screen and no two of them overlap; the nav chip does not touch the top-left HUD texts (piste, time, km) or the speed
 *   - the touch targets are >= 40 px; the compact nav chip on a phone is at most ~28 % of the height and its stop control is a small ×
 * Shots: SKI_PHONE_SHOTS (default ~/work/ski-shots, names phone-hud-<tag>-<w>x<h>.png; SKI_PHONE_TAG = before | after). Chromium + WebKit. Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const VIEWPORTS = [[874, 402], [932, 430], [667, 375], [390, 844], [375, 667], [1180, 820], [820, 1180]];
const OUT = process.env.SKI_PHONE_SHOTS || path.join(os.homedir(), "work/ski-shots");
const TAG = process.env.SKI_PHONE_TAG || "after";

export const flow = {
  name: "ski-phone-layout",
  fullChromium: true,
  touch: true,
  viewport: { width: 874, height: 402 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {
      try { localStorage.removeItem("pb_ski_save"); localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    fs.mkdirSync(OUT, { recursive: true });
    const measure = () => page.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && !e.hidden && cs.display !== "none" && cs.visibility !== "hidden" && e.offsetParent !== null; };
      const items = [];
      const add = (name, e, target) => { if (e && vis(e)) { const r = e.getBoundingClientRect(); items.push({ name, target: !!target, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }); } };
      const ui = document.getElementById("touchControls");
      if (ui) {
        add("pad", ui.querySelector(".pad"), true);
        ui.querySelectorAll(".tbtn").forEach((e) => add(`tbtn-${e.dataset.k}`, e, true));
      }
      document.querySelectorAll(".hud .hbtn").forEach((e) => add(`hbtn-${e.dataset.b || e.id}`, e, true));
      add("dgStop", document.getElementById("dgStop"), true);
      add("dgTitle", document.getElementById("dgTitle"), false);
      add("minimap", document.querySelector(".hud .minimap"), false);
      add("speed", document.querySelector(".hud .tr .speed"), false);
      for (const sel of ["#hName", "#hClock", "#hSplit", "#hGates", "#freeHud"]) add(`tl-${sel.slice(1)}`, document.querySelector(sel), false);
      const chip = document.getElementById("dgChip");
      add("chip", chip, false);
      add("liftbtn", document.querySelector(".liftbtn"), true); add("skibtn", document.querySelector(".skibtn"), true);
      return { items, vw: innerWidth, vh: innerHeight, chip: chip && !chip.hidden ? chip.innerText.replace(/\s+/g, " ") : null };
    });
    const overlaps = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
    const IGNORE = new Set(["chip|dgStop", "chip|dgTitle", "dgStop|dgTitle"]);
    const check = (label, m) => {
      const pairs = [];
      for (let i = 0; i < m.items.length; i++) for (let j = i + 1; j < m.items.length; j++) {
        const a = m.items[i], b = m.items[j];
        if (IGNORE.has(`${a.name}|${b.name}`) || IGNORE.has(`${b.name}|${a.name}`)) continue;
        if (overlaps(a, b)) pairs.push(`${a.name} x ${b.name}`);
      }
      h.expect(!pairs.length, `${label}: no overlapping controls${pairs.length ? ` -> ${pairs.join(", ")}` : ""}`);
      const out = m.items.filter((i) => i.l < -0.5 || i.t < -0.5 || i.r > m.vw + 0.5 || i.b > m.vh + 0.5).map((i) => i.name);
      h.expect(!out.length, `${label}: everything inside the screen${out.length ? ` -> ${out.join(", ")}` : ""}`);
      const small = m.items.filter((i) => i.target && (i.w < 40 || i.h < 40)).map((i) => `${i.name} ${Math.round(i.w)}x${Math.round(i.h)}`);
      h.expect(!small.length, `${label}: touch targets >= 40 px${small.length ? ` -> ${small.join(", ")}` : ""}`);
      const chip = m.items.find((i) => i.name === "chip");
      h.expect(!!chip, `${label}: the navigation chip is shown (${m.chip})`);
      if (chip && m.vw > m.vh && m.vh <= 520) h.expect(chip.h <= m.vh * 0.28, `${label}: the chip is slim (${Math.round(chip.h)} of ${m.vh} px)`);
      if (chip && m.vw <= 620) h.expect(chip.h <= m.vh * 0.2, `${label}: the chip is slim (${Math.round(chip.h)} of ${m.vh} px)`);
    };
    const boot = async () => {
      await h.goto("/pb/ski.html?go=1&resort=3vallees&debug=1&timescale=3&q=low");
      await page.waitForFunction(() => (document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
      h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "boots into the free ride");
      await h.pause(1000);
    };
    await page.setViewportSize({ width: VIEWPORTS[0][0], height: VIEWPORTS[0][1] });
    await boot();
    // touch once so the touch controls show (like a finger on the phone)
    await page.evaluate(() => document.getElementById("touchControls") && (document.getElementById("touchControls").hidden = false));
    const started = await page.evaluate(() => {
      const S = window.__ski, list = S.modes.lifts.list.filter((q) => q.kind === "chair" || q.kind === "gondola");
      const far = [...list].sort((p, c) => Math.hypot(c.bottom.x - S.state.x, c.bottom.z - S.state.z) - Math.hypot(p.bottom.x - S.state.x, p.bottom.z - S.state.z))[0];
      const r = S.navCoach.begin({ type: "lift", lift: far });
      return !!(r && r.ok !== false);
    });
    h.expect(started, "a navigation to a lift is running");
    for (const [w, hgt] of VIEWPORTS) {
      h.step(`${w}x${hgt}`);
      await page.setViewportSize({ width: w, height: hgt });
      await h.pause(1400);
      const m = await measure();
      h.expect(m.items.some((i) => i.name === "tbtn-tuck"), `${w}x${hgt}: the touch controls are shown`);
      await page.screenshot({ path: path.join(OUT, `phone-hud-${TAG}-${w}x${hgt}${process.env.FLOW_BROWSER === "webkit" ? "-webkit" : ""}.png`) });
      check(`${w}x${hgt}`, m);
    }
    // trick buttons hidden / shown does not matter: the check above ran with the free ride's Trick button
    h.eq(errors, [], "no page errors");
  },
};

await runIfMain(import.meta.url, flow);
