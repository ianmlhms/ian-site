/* Wou ass dat? look run: plays real guest games (live Supabase + live image proxy, served from a local copy of the site) at phone,
 * phone-landscape, iPad and desktop size and saves menu / round / walked / result / final screenshots to WOU_SHOTS (default
 * /Users/Ian/work/geo-shots). The proxy only answers ian.lu, so its answers are fetched here and handed to the page with a CORS
 * header for localhost. FLOW_BROWSER=webkit runs it in WebKit.
 * Every round is saved (round1..5, with its source); at the end all rounds go into one contact sheet WOU_SHEET (default
 * <WOU_SHOTS>/mapillary-sheet.jpg), and the number of image-proxy requests per game is printed (Cloudflare free plan budget).
 *   BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node scripts/wou/shots.mjs [phone|landscape|ipad|desktop ...] */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser, startServer } from "../flows/lib.mjs";

const OUT = process.env.WOU_SHOTS || "/Users/Ian/work/geo-shots";
const ENGINE = process.env.FLOW_BROWSER === "webkit" ? "webkit" : "chromium";
const SIZES = {
  phone: { width: 390, height: 844, touch: true, dsf: 3 },
  landscape: { width: 874, height: 402, touch: true, dsf: 3 },
  ipad: { width: 1180, height: 820, touch: true, dsf: 2 },
  desktop: { width: 1440, height: 900, touch: false, dsf: 1 },
};
const wanted = process.argv.slice(2).filter((a) => SIZES[a]);
const list = wanted.length ? wanted : Object.keys(SIZES);
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launchBrowser({ fullChromium: true });
const { origin, server } = await startServer();
const problems = [];
const rounds = [];   // { file, label } for the contact sheet
const SHEET = process.env.WOU_SHEET || path.join(OUT, "mapillary-sheet.jpg");
try {
  for (const name of list) {
    const s = SIZES[name];
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dsf, hasTouch: s.touch, isMobile: s.touch && ENGINE === "chromium", locale: "lb-LU" });
    const proxyCalls = { n: 0, img: 0, nav: 0, tile: 0 };
    await context.route(/wou-img\.ianlu\.workers\.dev\//, async (route) => {
      proxyCalls.n++;
      const kind = new URL(route.request().url()).pathname.split("/");
      if (kind[1] === "n") proxyCalls.nav++; else if (kind[3] === "t") proxyCalls.tile++; else proxyCalls.img++;
      try {
        const res = await fetch(route.request().url(), { headers: { origin: "https://ian.lu" } });
        const body = Buffer.from(await res.arrayBuffer());
        await route.fulfill({ status: res.status, body, headers: { "content-type": res.headers.get("content-type") || "application/octet-stream", "access-control-allow-origin": "*", "cache-control": "private, max-age=3600" } });
      } catch (error) { await route.abort(); }
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror " + e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/favicon|count/.test(m.text())) errors.push(m.text()); });
    const shot = (label) => page.screenshot({ path: path.join(OUT, `${ENGINE}-${name}-${label}.png`) });
    const phase = (p, timeout = 60000) => page.waitForFunction((w) => document.documentElement.dataset.wouPhase === w, p, { timeout });
    await page.goto(origin + "/pb/wou.html", { waitUntil: "domcontentloaded" });
    await phase("menu");
    await sleep(1500);
    await shot("menu");
    await page.click("#btnStart");
    await phase("play");
    await sleep(2500);                       // the sharper tiles arrive after a moment
    const roundShot = async (n) => {
      const src = await page.evaluate(() => window.__wou.game.round.source || "panoramax");
      const file = path.join(OUT, `${ENGINE}-${name}-round${n}.png`);
      await page.screenshot({ path: file });
      rounds.push({ file, label: `${name} · round ${n} · ${src}` });
    };
    await roundShot(1);
    const box = await page.locator("#pano").boundingBox();
    if (!s.touch) { await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.45, { steps: 10 }); await page.mouse.up(); }
    await page.click("#btnFwd").catch(() => {});
    await sleep(1200);
    await page.click("#btnFwd").catch(() => {});
    await sleep(1800);
    await shot("walked");
    for (let n = 1; n <= 5; n++) {
      if (n > 1) { await phase("play"); await sleep(2500); await roundShot(n); }
      const phoneLayout = await page.evaluate(() => document.documentElement.classList.contains("wou-phone"));
      if (phoneLayout) { await page.click("#btnMap"); await sleep(450); if (n === 1) await shot("map-open"); }
      const mb = await page.locator("#guessMap").boundingBox();
      const x = mb.x + mb.width * (0.35 + 0.06 * n), y = mb.y + mb.height * (0.3 + 0.08 * n);
      if (s.touch) await page.touchscreen.tap(x, y); else { await page.mouse.move(x, y); await sleep(350); const mb2 = await page.locator("#guessMap").boundingBox(); await page.mouse.click(mb2.x + mb2.width * (0.35 + 0.06 * n), mb2.y + mb2.height * (0.3 + 0.08 * n)); }
      await sleep(500);
      if (n === 1 && !phoneLayout) await shot("pin");
      await sleep(1300);
      await page.click("#btnGuess");
      await phase("result");
      await sleep(1400);
      if (n === 1) await shot("result");
      const answer = await page.evaluate(() => { const r = window.__wou.game.results.at(-1); return `${r.commune} (${r.source || "panoramax"}${r.author ? ", " + r.author : ""})`; });
      const last = rounds.filter((r) => r.label.startsWith(name + " ")).at(-1);
      if (last) last.label += " → " + answer;
      await page.click("#btnNext");
    }
    await phase("final");
    await sleep(2200);
    await shot("final");
    if (errors.length) problems.push(`${name}: ${errors.join(" | ")}`);
    console.log(`${ENGINE} ${name}: done, ${proxyCalls.n} image-proxy requests in this game (${proxyCalls.img} pictures, ${proxyCalls.nav} walk answers, ${proxyCalls.tile} tiles)${errors.length ? " with errors: " + errors.join(" | ") : ""}`);
    await context.close();
  }
  // the contact sheet of every round
  const sheet = await browser.newContext({ viewport: { width: 1800, height: 1000 } });
  const sp = await sheet.newPage();
  const cells = rounds.map((r) => `<figure><img src="data:image/png;base64,${fs.readFileSync(r.file).toString("base64")}"><figcaption>${r.label.replace(/</g, "&lt;")}</figcaption></figure>`).join("");
  await sp.setContent(`<!doctype html><meta charset=utf-8><style>body{margin:0;background:#222;color:#eee;font:13px sans-serif;display:grid;grid-template-columns:repeat(5,352px);gap:6px;padding:6px;width:1790px;align-items:start}figure{margin:0}img{width:352px;max-height:420px;object-fit:contain;display:block;background:#000}</style>${cells}`);
  await sp.waitForFunction(() => [...document.images].every((i) => i.complete));
  await sp.screenshot({ path: SHEET, fullPage: true, type: "jpeg", quality: 70 });
  console.log("contact sheet:", SHEET);
  await sheet.close();
} finally {
  await browser.close();
  server.close();
}
if (problems.length) { console.log(problems.join("\n")); process.exit(1); }
