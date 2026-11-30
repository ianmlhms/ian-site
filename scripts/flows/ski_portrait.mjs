/* Flow: Ski Alpen on an iPad in PORTRAIT (820x1180) and the guidance chip on both iPad shapes (30 Nov 2026):
 *   chip     the Dagesfuerderung chip in the WRONG ski area is ONE compact line (never wider than 300 px / 46 % of the width, under 60 px tall),
 *            a tap on the line opens the challenge's title + progress, the small switch button is there; in the right area / while navigating
 *            the chip (normal, or the navigation one) stays in the top-left block, never over the minimap / the right buttons, never taller than ~38 % of the height
 *   all 11   every resort at the spawn (a shot) and on the big map (a shot): the painted panorama fills the map box (no grey band on the sides /
 *            top / bottom), "Du" is on the map, the legend is inside the box
 * Shots (SKI_PORTRAIT_SHOTS=dir, default ~/Library/Caches/ski-work/small-30nov/): LOOK at them. Chromium. Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const RESORTS = ["killy", "3vallees", "zermatt", "arlberg", "kronplatz", "vialattea", "obertauern", "livigno", "davos", "laax", "soelden"];

export const flow = {
  name: "ski-portrait",
  fullChromium: true,
  touch: true,
  viewport: { width: 820, height: 1180 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {
      try { localStorage.removeItem("pb_ski_save"); localStorage.removeItem("pb_ski_mapview"); localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const outDir = process.env.SKI_PORTRAIT_SHOTS || path.join(os.homedir(), "Library/Caches/ski-work/small-30nov");
    const shot = async (label) => { fs.mkdirSync(outDir, { recursive: true }); await page.screenshot({ path: path.join(outDir, `portrait-${label}.png`) }); };
    const boot = async (resort) => {
      await h.goto(`/pb/ski.html?resort=${resort}&go=1&debug=1&timescale=3&q=low`);
      await page.waitForFunction(() => (document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
      h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", `${resort} boots into the free ride`);
      await h.pause(1200);
    };
    const chipBox = () => page.evaluate(() => {
      const c = document.getElementById("dgChip");
      if (!c || c.hidden) return null;
      const r = c.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
      const others = [...document.querySelectorAll("#minimap, .hud .tr, .hud .rb, .hud canvas#mini")].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 20 && b.height > 20);
      const hit = others.some((b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top);
      return { w: r.width, h: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom, vw, vh, wrong: c.classList.contains("wrong"), hit, text: c.innerText.replace(/\s+/g, " ").slice(0, 120) };
    });
    const chipChecks = (label, b) => {
      h.expect(!!b, `${label}: the chip is there`);
      if (!b) return;
      h.expect(b.w <= Math.min(420, b.vw * 0.46) + 1 && b.h < b.vh * 0.38, `${label}: chip ${Math.round(b.w)} x ${Math.round(b.h)} in ${b.vw} x ${b.vh} (${b.text})`);
      h.expect(!b.hit, `${label}: the chip does not overlap the minimap / the right buttons`);
      h.expect(b.left >= 0 && b.right <= b.vw && b.bottom <= b.vh, `${label}: the chip is inside the screen`);
    };

    // ---- the chip, wrong area first (today's challenge is in one resort; the others show the compact chip)
    for (const [vp, label] of [[{ width: 820, height: 1180 }, "portrait"], [{ width: 1180, height: 820 }, "landscape"]]) {
      await page.setViewportSize(vp);
      h.step(`${label}: the daily chip in the wrong area, the normal one, and with a navigation`);
      const ch = await (async () => { await boot("killy"); return page.evaluate(() => (window.__ski.coach && window.__ski.coach.ch) || null); })();
      const todays = ch ? ch.rid : null;
      const other = (todays === "killy" ? "davos" : "killy");
      await boot(other);
      let b = await chipBox();
      if (b) {
        h.expect(b.wrong, `${label}: ${other} is the wrong area for ${todays}`);
        chipChecks(`${label} wrong`, b);
        h.expect(b.w <= 300 && b.h <= 60, `${label} wrong: one compact line (${Math.round(b.w)} x ${Math.round(b.h)})`);
        await shot(`chip-wrong-${label}`);
        await page.click("#dgTitle");
        await h.pause(300);
        const o = await chipBox();
        h.expect(o && o.h > b.h + 10 && o.w <= 300 && /Dagesfuerderung/.test(o.text), `${label} wrong: a tap opens the challenge (${o && Math.round(o.h)} px)`);
        chipChecks(`${label} wrong open`, o);
        await shot(`chip-wrong-open-${label}`);
        await page.click("#dgTitle");
      }
      if (todays) {
        await boot(todays);
        b = await chipBox();
        chipChecks(`${label} right area`, b);
        await shot(`chip-right-${label}`);
        // navigation to the farthest lift: the nav chip replaces the daily one (stacked in the same top-left block)
        const started = await page.evaluate(() => {
          const S = window.__ski, list = S.modes.lifts.list.filter((q) => q.kind === "chair" || q.kind === "gondola");
          if (!S.navCoach || !list.length) return false;
          const far = [...list].sort((p, c) => Math.hypot(c.bottom.x - S.state.x, c.bottom.z - S.state.z) - Math.hypot(p.bottom.x - S.state.x, p.bottom.z - S.state.z))[0];
          const r = S.navCoach.begin({ type: "lift", lift: far });
          return !!(r && r.ok !== false);
        });
        if (started) {
          await h.pause(2500);
          b = await chipBox();
          chipChecks(`${label} navigation`, b);
          await shot(`chip-nav-${label}`);
        }
      }
    }

    // ---- all 11 resorts in portrait
    await page.setViewportSize({ width: 820, height: 1180 });
    for (const rid of RESORTS) {
      h.step(`${rid}: portrait spawn + big map`);
      await boot(rid);
      await shot(`${rid}-1-spawn`);
      await page.evaluate(() => window.__ski.showMap());
      await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map" && window.__ski.pisteMap, null, { timeout: 15000 });
      await h.pause(1800);
      const m = await page.evaluate(() => {
        const S = window.__ski, pm = S.pisteMap, cv = document.getElementById("mapCanvas"), r = cv.getBoundingClientRect(), you = pm.you, xy = you ? pm.screenXY(you.x, you.z) : null;
        const ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
        const grey = (px, py) => { const d = ctx.getImageData(Math.min(W - 1, Math.max(0, Math.round(px))), Math.min(H - 1, Math.max(0, Math.round(py))), 1, 1).data; return d[3] < 250 || (Math.abs(d[0] - d[1]) < 6 && Math.abs(d[1] - d[2]) < 6 && d[0] > 100 && d[0] < 215); };
        const edge = [[0.5, 0.02], [0.5, 0.98], [0.02, 0.5], [0.98, 0.5]].map(([a, b]) => grey(a * W, b * H));
        const legend = document.getElementById("mapLegend"), lb = legend ? legend.getBoundingClientRect() : null;
        return { style: pm.style, zoom: pm.zoom, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, you: !!you, xy, edge, legendIn: !lb || (lb.left >= -1 && lb.right <= innerWidth + 1 && lb.bottom <= innerHeight + 1) };
      });
      await shot(`${rid}-2-map`);
      h.expect(m.you && m.xy && m.xy[0] > 0 && m.xy[1] > 0 && m.xy[0] < m.w && m.xy[1] < m.h, `${rid}: "Du" is on the map at ${m.xy && m.xy.map(Math.round)}`);
      h.expect(m.legendIn, `${rid}: the legend is inside the screen`);
      h.expect(m.zoom > 0.85 && m.zoom < 1.35, `${rid}: the map opens on the whole sheet (zoom ${m.zoom.toFixed(2)})`);
      h.expect(m.w >= m.vw * 0.9, `${rid}: the map is ${Math.round(m.w)} px of ${m.vw} wide`);
      console.log(`  ${rid}: style ${m.style} zoom ${m.zoom.toFixed(2)}, grey edge samples ${JSON.stringify(m.edge)}`);
    }
    h.eq(errors, [], "no page errors");
  },
};

await runIfMain(import.meta.url, flow);
