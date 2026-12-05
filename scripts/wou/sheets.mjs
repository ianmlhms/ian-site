/* Wou ass dat? curation: renders the contact sheets that `python3 scripts/wou/curate.py sheets` wrote as HTML into JPEGs next to
 * them (WOU_PRIVATE/sheets/sheet-NN.jpg), so they can be looked at. Private folder only: the sheets show the candidate places.
 * Run through the browser slot: BROWSER_POOL=light python3 ~/Library/Caches/browser-slot.py node scripts/wou/sheets.mjs */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launchBrowser } from "../flows/lib.mjs";

const PRIVATE = process.env.WOU_PRIVATE || path.join(os.homedir(), "Library/CloudStorage/OneDrive-Mulheims/WouAssDat");
const dir = path.join(PRIVATE, process.env.WOU_SHEETS || "sheets");   // WOU_SHEETS=mly_sheets: the Mapillary ones (curate_mly.py)
const pages = fs.readdirSync(dir).filter((f) => /^sheet-\d+\.html$/.test(f)).sort();
const browser = await launchBrowser({});
try {
  const context = await browser.newContext({ viewport: { width: 1962, height: 1000 } });
  const page = await context.newPage();
  for (const f of pages) {
    await page.goto("file://" + path.join(dir, f));
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 30000 }).catch(() => {});
    const out = path.join(dir, f.replace(/\.html$/, ".jpg"));
    await page.screenshot({ path: out, fullPage: true, type: "jpeg", quality: 72 });
    console.log(out);
  }
} finally {
  await browser.close();
}
