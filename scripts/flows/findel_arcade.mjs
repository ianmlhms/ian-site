/* Findel inside the arcade frame (srcdoc: no URL of its own) on a phone: it boots and a tap on a sign is heard. */
import fs from "node:fs";
import path from "node:path";
import { REPO, runIfMain } from "./lib.mjs";

const TILE = '{id:"findel",name:"Findel",emoji:"✈️",group:"drive",thumb:"pb/thumbs/surf.webp",desc:"",cats:["action"],tags:[],src:"pb/findel.html"},\n';

export const flow = {
  name: "findel_arcade", fullChromium: true, touch: true, viewport: { width: 390, height: 844 },
  async run({ page, goto, expect, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const list = fs.readFileSync(path.join(REPO, "arcade-catalogue.js"), "utf8");
    // until the tile is in the real list, the test puts it there
    if (!list.includes('id:"findel"')) await page.route("**/arcade-catalogue.js*", (r) => r.fulfill({ contentType: "text/javascript", body: list.replace(/^\{id:"surf",/m, (m) => TILE + m) }));
    await goto("/pixelbreak.html?g=findel");
    await page.waitForFunction(() => { const d = document.getElementById("gf")?.contentDocument?.documentElement; return d && (d.dataset.findelReady || d.dataset.bootError); }, null, { timeout: 60000 });
    const frame = page.frames().find((f) => f.parentFrame());
    expect(!(await frame.evaluate(() => document.documentElement.dataset.bootError)), "it starts in the arcade frame");
    await frame.tap("[data-a=start]"); await frame.waitForSelector("[data-a=go]", { timeout: 8000 }); await frame.tap("[data-a=go]");
    const sign = frame.locator('.fi-pin:not([hidden])[data-want="land"] .fi-want').first(); await sign.waitFor({ timeout: 8000 }); await sign.tap();
    expect(await frame.waitForSelector('.fi-pin:not([hidden])[data-want="stand"]', { timeout: 5000 }).then(() => true, () => false), "a tap on the landing sign is heard"); await shot("arcade");
    expect(errors.length === 0, `no errors: ${errors.slice(0, 3).join(" | ")}`);
  },
};

runIfMain(import.meta.url, flow);
