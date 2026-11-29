#!/usr/bin/env node
/* Before / after 3D shots of the piste edge poles (29 Nov 2026) + the draw calls of each.
 *   node scripts/ski/pole-shots.mjs OUT_DIR OLD_PROPS_JS [--spots killy:9046,9545,...]
 * "before" serves OLD_PROPS_JS (git show origin/main~:pb/ski/props.js) instead of props.js. Fixed camera 30 m over the ground looking at the spot,
 * then 7 m (skier height).  Run: BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node scripts/ski/pole-shots.mjs ... */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer } from "../flows/lib.mjs";

const out = process.argv[2], oldProps = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const SPOTS = [
  ["killy", "face", "face", 400], ["killy", "junction", "verbindung-face", 12],
  ["3vallees", "face", "face", 500], ["3vallees", "junction", "verbindung-grandes-bosses", 12],
  ["arlberg", "galzig", "kandahar-galzig", 500], ["arlberg", "kandahar", "kandahar", 800],
  ["vialattea", "nasi", "kandahar-nasi", 400], ["vialattea", "agnelli", "kandahar-agnelli-red", 300],
];
const only = process.argv.slice(4);
const browser = await launchBrowser({ fullChromium: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const results = [];
for (const variant of ["before", "after"]) {
  const overrides = variant === "before" ? new Map([["/pb/ski/props.js", fs.readFileSync(oldProps)]]) : null;
  const { server, origin } = await startServer(undefined, overrides ? { overrides } : undefined);
  try {
    for (const rid of [...new Set(SPOTS.map((s) => s[0]))]) {
      if (only.length && !only.includes(rid)) continue;
      const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
      await page.goto(`${origin}/pb/ski.html?resort=${rid}&debug=1&q=high&res=fixed&weather=sun&time=midday&go=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.documentElement.dataset.skiRunning === "1" || !!document.documentElement.dataset.bootError, null, { timeout: 200000 });
      await page.evaluate(() => { const S = window.__ski; S.game.bot = null; S.setInput({ steer: 0, tuck: 0, brake: 1, push: 0, jump: false }); });
      for (const [r, name, pid, ps] of SPOTS.filter((s) => s[0] === rid)) {
        for (const [view, above, back] of [["high", 30, 70], ["low", 6, 30]]) {
          await page.evaluate(([pid, ps, above, back]) => {
            const S = window.__ski, p = S.pistes.byId.get(pid), a = p.at(ps, {}), b = p.at(ps - back, {}), c = p.at(ps + 50, {});
            S.place(a.x, a.z, Math.atan2(a.dz, a.dx)); S.streamer.focus(a.x, a.z); S.setCamera(b.x, b.z, above, c.x, c.z, 0, 62);
          }, [pid, ps, above, back]);
          await page.waitForTimeout(4500);
          const info = await page.evaluate(() => window.__ski.info());
          await page.screenshot({ path: path.join(out, `${rid}-${name}-${view}-${variant}.png`) });
          results.push({ variant, spot: `${rid}/${name}/${view}`, calls: info.calls, triangles: info.triangles });
          console.log(variant, rid, name, view, "calls", info.calls, "tris", info.triangles);
        }
      }
      await ctx.close();
    }
  } finally { server.close(); }
}
await browser.close();
fs.writeFileSync(path.join(out, "calls.json"), JSON.stringify(results, null, 1));
