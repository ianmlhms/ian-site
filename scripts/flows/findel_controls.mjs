import { runIfMain } from "./lib.mjs";
const phone = process.env.FINDEL_DEVICE === "phone";
export const flow = { name: "findel-controls-" + (phone ? "phone" : "mac"), fullChromium: true, touch: phone, viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, async run({ page, goto, expect, shot }) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady, null, { timeout: 60000 });
  await page.locator("[data-a=start]").first().click(); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.locator("[data-a=go]").first().click(); await page.waitForTimeout(1500);
  // day 1: the camera card waits until the first plane is down, so that it never stands next to the tower lead
  expect(await page.locator(".fi-camcard").count() === 0, "no card beside the first lesson");
  await page.evaluate(() => { const s = window.__findel.sim, id = s.state.planes[0].id; s.command({ type: "flyStart", plane: id }); s.command({ type: "flyEnd", plane: id, result: { skipped: true } }); for (let i = 0; i < 900 && !s.state.stats.landed; i++) s.step(0.1); });
  await page.waitForTimeout(1500);
  expect(await page.locator(".fi-camcard").count() === 1, "the card is there"); await shot("card");
  const cam = () => page.evaluate(() => { const r = window.__findel.rig; return { x: r.cur.x, z: r.cur.z, yaw: r.cur.yaw, dist: r.cur.dist, following: r.following }; });
  if (!phone) {
    const a = await cam(); await page.keyboard.down("ArrowRight"); await page.waitForTimeout(600); await page.keyboard.up("ArrowRight"); await page.waitForTimeout(400); const b = await cam();
    expect(b.yaw - a.yaw > 0.35 && b.following === a.following, `arrow turns and keeps the plane (${(b.yaw - a.yaw).toFixed(2)})`);
    expect(await page.locator(".fi-camcard li.done").count() === 1, "turning is ticked off"); await shot("ticked");
    await page.evaluate(() => { const r = window.__findel.rig; r.unfollow(); r.goal.x = 4200; }); await page.waitForTimeout(1200);      // lost in the fields
    await page.keyboard.press("w"); await page.waitForTimeout(2500); const c = await cam(); expect(c.x < 2700 && c.x > -2500 && c.following === null, `home again (${Math.round(b.x)} -> ${Math.round(c.x)})`); await shot("home");
    await page.keyboard.down("w"); await page.waitForTimeout(500); await page.keyboard.up("w"); await page.keyboard.down("+"); await page.waitForTimeout(500); await page.keyboard.up("+"); await page.waitForTimeout(2000);
    expect(await page.locator(".fi-camcard").count() === 0, "all done: the card is gone");
    await page.keyboard.press("Escape"); await page.waitForTimeout(500); await shot("pause"); await page.locator("[data-a=resume]").click();
  }
  await page.evaluate(() => window.__findel.sim.command({ type: "endDay" })); await page.waitForTimeout(2500);
  await page.locator("[data-a=toAirport]").click(); await page.waitForTimeout(900); const tab = page.locator(".fi-tabs [data-v=airline]"); if (await tab.count()) await tab.click();      // the first evening has one card and no tabs
  await page.waitForTimeout(500); await page.locator(".fi-card").first().scrollIntoViewIfNeeded(); await shot("airlines");
  const bad = await page.evaluate(() => [...document.querySelectorAll(".fi-card")].filter((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll("*")].some((e) => e.getBoundingClientRect().right > r.right + 2); }).length); expect(bad === 0, `nothing runs out of a card (${bad})`);
  expect(!errors.length, errors.join("|")); } };
runIfMain(import.meta.url, flow);
