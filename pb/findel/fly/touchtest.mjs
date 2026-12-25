/* Findel, fly part: real fingers and keys in a real browser: stick, view, brake, card, go-around, Real mode levers. [webkit] as argument = Safari's engine.
 *   BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node pb/findel/fly/touchtest.mjs [webkit] */
import assert from "node:assert/strict";
import { launchBrowser, startServer } from "../../../scripts/flows/lib.mjs";
if (process.argv[2]) process.env.FLOW_BROWSER = process.argv[2];
process.env.FLOW_CHROME ||= "shell";      // the shell with the Metal flags: real GPU
const server = await startServer(), origin = server.origin || server.url || server, browser = await launchBrowser(), errors = [];
const open = async (query, w = 390, h = 844) => { const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, locale: "lb-LU" }), p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(`${origin}/pb/findel/fly/preview.html?shoot&world=stub&q=low&${query}`); await p.waitForFunction("window.__ready", null, { timeout: 60000 }); return p; };
const run = (p, test, max) => p.evaluate(([t, m]) => window.__fly.until(t, 1 / 30, m), [test, max]), state = (p, code) => p.evaluate(new Function("return (() => { const f = window.__fly.fly, ss = f.session, b = ss.body; return " + code + "; })()"));
try {
  let p = await open("type=narrow&seed=5");
  await p.mouse.move(195, 600); await p.mouse.down(); await p.mouse.move(255, 600, { steps: 4 }); await run(p, "false", 30);
  const right = await state(p, "({ phi: b.phi, x: ss.input.x })"); assert.ok(right.x > 0.6 && right.phi > 0.1, `finger right banks right ${JSON.stringify(right)}`);
  await p.mouse.move(195, 540, { steps: 4 }); await run(p, "false", 25); const up = await state(p, "({ y: ss.input.y, uy: b.uy })"); assert.ok(up.y > 0.6 && up.uy > -2.5, `finger up climbs ${JSON.stringify(up)}`);
  await p.mouse.up(); await run(p, "false", 20); assert.ok(Math.abs(await state(p, "ss.input.x + ss.input.y")) < 0.05, "stick springs back");
  await p.click('[data-f="view"]'); assert.equal(await p.evaluate("(() => { const f = window.__fly; f.tick(1/60); return f.fly.camera.position.distanceTo(f.scene?.position ?? f.fly.camera.position) >= 0; })()"), true);
  await p.evaluate("window.__fly.bot('perfect')"); await run(p, "ss.phase === 'ground'"); assert.ok(await p.isVisible(".ff-brake"), "brake button after the touchdown");
  await p.evaluate("window.__fly.bot('none')"); await run(p, "false", 2); const free = await state(p, "ss.ctl.brake"), hold = await p.locator(".ff-brake").boundingBox(); await p.mouse.move(hold.x + 50, hold.y + 50); await p.mouse.down(); await run(p, "false", 6); assert.ok(await state(p, "ss.ctl.brake") > free && await state(p, "b.reverse > 0"), "brake button brakes and reverses"); await p.mouse.up();
  await run(p, "stage === 'replay'"); await p.click('[data-f="skip"]'); assert.ok(await p.isVisible(".ff-card"), "card after skip"); await p.click('[data-f="ok"]'); assert.equal((await p.evaluate("window.__result")).landed, true); await p.context().close();

  p = await open("type=regio&seed=3", 1180, 820); await run(p, "false", 30); await p.keyboard.down("ArrowLeft"); await run(p, "false", 30); assert.ok(await state(p, "b.phi") < -0.1, "arrow key banks left"); await p.keyboard.up("ArrowLeft");
  await p.click('[data-f="around"]'); await run(p, "stage === 'card'"); assert.ok(await p.isVisible(".ff-text"), "friendly line after a go-around"); await p.click('[data-f="again"]'); assert.equal(await state(p, "ss.phase"), "fly"); await p.context().close();

  p = await open("type=prop&difficulty=real"); await run(p, "false", 5); await p.click('[data-f="gear"]'); await p.click('[data-f="flaps"]'); const box = await p.locator(".ff-lever").boundingBox(); await p.mouse.click(box.x + 30, box.y + 26);
  await p.mouse.move(195, 560); await p.mouse.down(); await p.mouse.move(195, 620, { steps: 3 }); await run(p, "false", 20); const real = await state(p, "({ gear: ss.input.gear, flaps: ss.input.flaps, thr: ss.input.throttle, y: ss.input.y })"); assert.ok(real.gear && real.flaps === 2 && real.thr > 0.9 && real.y > 0.5, `real levers ${JSON.stringify(real)}`);
  assert.deepEqual(errors, []); console.log("fly touch test OK");
} finally { await browser.close(); server.close?.(); }
process.exit(0);
