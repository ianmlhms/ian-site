/* Flow: «Weiderfueren» (29 Nov 2026). A ski session survives closing the tab: a small snapshot per resort (localStorage pb_ski_resume_<rid>,
 * 7 days, + the compact cloud copy `u`). Reloading a resort with a fresh saved run shows the card «Weiderfueren» / «Nei ufänken»; Weiderfueren
 * puts the skier on the same spot (on snow, same heading, time, weather, ski type, camera, counters), a lift ride goes on at the top, a
 * navigation destination comes back, «Nei ufänken» keeps the snapshot until the new ride replaces it, a snapshot older than 7 days is dropped,
 * two resorts keep a run each (badges in the picker, switching resumes the other), and a run saved on another device arrives through the
 * cloud record. iPad landscape, touch. Chromium. Zero page errors. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "ski-resume",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => { window.__skiAllowBotScore = true; });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const URL = (rid) => `/pb/ski.html?resort=${rid}&go=1&debug=1&q=low&res=fixed&timescale=8&resume=ask`;
    const running = () => page.waitForFunction(() => window.__ski && window.__ski.game.mode === "freeride" && window.__ski.game.phase === "running" && document.documentElement.dataset.skiScreen === "ski", null, { timeout: 90000 });
    const atPicker = () => page.waitForFunction(() => document.documentElement.dataset.skiScreen === "picker" || document.documentElement.dataset.bootError, null, { timeout: 90000 });
    const where = () => page.evaluate(() => { const k = window.__ski, s = k.state; return { x: s.x, z: s.z, y: s.y, ground: k.surface.height(s.x, s.z), heading: s.heading, grounded: s.grounded, phase: k.game.phase, rid: location.search.match(/resort=([a-z0-9]+)/)[1], weather: k.env.state.weatherId, time: k.env.state.timeId, ski: k.skiType, cam: k.camMode, lifts: k.modes.sessionStats.lifts, dist: k.modes.sessionStats.distance, hour: k.modes.clock ? k.modes.clock.hour : null }; });
    const dh = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const stored = (rid) => page.evaluate((r) => { try { return JSON.parse(localStorage.getItem(`pb_ski_resume_${r}`)); } catch (e) { return null; } }, rid);
    /** A free ride far from the start: a point 35% down the farthest piste from the spawn, then the look of the session. */
    async function ride(rid, o) {
      await h.goto(URL(rid));
      await running();
      const t = await page.evaluate(({ o }) => {
        const k = window.__ski, sp = k.spawn.bottom;
        let best = null, bd = -1;
        for (const p of k.pistes.list) { const q = p.at(p.length * (o.idx || 0.35), {}); const d = Math.hypot(q.x - sp.x, q.z - sp.z); if (d > bd && d < 6000 && p.length > 600) { bd = d; best = { x: q.x, z: q.z, heading: Math.atan2(q.dz, q.dx) }; } }
        return best;
      }, { o });
      await page.evaluate((spot) => window.__ski.teleportTo({ ...spot, kind: "piste" }), t);
      await page.waitForFunction((spot) => { const s = window.__ski.state; return !!s && window.__ski.game.phase === "running" && Math.hypot(s.x - spot.x, s.z - spot.z) < 40; }, t, { timeout: 60000 });
      await h.pause(1500);
      const look = await page.evaluate((o) => { const k = window.__ski; k.env.setWeather(o.weather, false); k.env.setTime(o.time, false); const okSki = k.setSki(o.ski, false); k.setCamMode(o.cam, true); k.modes.sessionStats.lifts = o.lifts; return { okSki }; }, o);
      await h.pause(2500);
      await page.evaluate(() => window.__ski.saveSnapshot(true));
      return { target: t, look };
    }

    h.step("killy: a free ride far from the start, fog + evening, powder skis, first person; the snapshot is saved");
    await h.goto("/pb/ski.html?resort=killy&debug=1");                    // (clean slate: nothing saved yet)
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("pb_ski_resume")) localStorage.removeItem(k); });
    const r1 = await ride("killy", { weather: "fog", time: "evening", ski: "powder", cam: "fp", lifts: 3 });
    const before = await where();
    const snap1 = await stored("killy");
    h.expect(!!snap1 && snap1.rid === "killy" && snap1.mode === "free" && snap1.weather === "fog" && snap1.time === "evening" && snap1.cam === "fp" && snap1.place, `the snapshot is stored per resort (${snap1 && snap1.place}, ${snap1 && snap1.weather}/${snap1 && snap1.time}, ${snap1 && snap1.cam})`);
    h.expect(Math.hypot(snap1.x - before.x, snap1.z - before.z) < 80, "it is where the skier is");
    h.expect(before.ski === "powder" || !r1.look.okSki, `ski type: ${before.ski}`);

    h.step("reload: the picker shows the card «Weiderfueren · Espace Killy · bei … · viru …»");
    await page.reload();
    await atPicker();
    await page.waitForFunction(() => document.documentElement.dataset.skiResumeCard === "shown", null, { timeout: 20000 });
    const card = await page.evaluate(() => document.querySelector("#resumeCard").innerText);
    h.expect(/Weiderfueren/.test(card) && /Espace Killy/.test(card) && /viru/.test(card) && /Nei ufänken/.test(card), `card text: ${card.replace(/\n+/g, " | ")}`);
    await h.pause(2200);
    await h.shot("1-card");

    h.step("Weiderfueren: the same spot (a few metres), on snow, same heading, time, weather, ski type, camera, counters");
    await page.locator("#resumeGo").tap();
    await running();
    await page.waitForFunction(() => document.documentElement.dataset.skiResumed === "1", null, { timeout: 30000 });
    await h.pause(1500);
    const after = await where();
    const gap = Math.hypot(after.x - snap1.x, after.z - snap1.z);
    h.expect(gap < 8, `lands ${gap.toFixed(1)} m from the saved spot`);
    h.expect(Math.abs(after.y - after.ground) < 1.5, `on the snow (${(after.y - after.ground).toFixed(2)} m above the ground), no fall`);
    h.expect(dh(after.heading, snap1.h) < 0.5, `heading ${after.heading.toFixed(2)} vs ${snap1.h.toFixed(2)}`);
    h.expect(after.weather === "fog" && after.time === "evening" && after.cam === "fp" && after.ski === before.ski && after.lifts === 3, `fog/evening/${after.cam}/${after.ski}/${after.lifts} lifts`);
    const blocked = await page.evaluate(() => { const k = window.__ski, s = k.state; return k.explore.obs.blocked(s.x, s.z, 1, { trees: false, lift: false }); });
    h.expect(!blocked, "not in a building, station, rock or water");
    await h.shot("2-resumed");

    h.step("navigation: the destination comes back and the route is computed again");
    const dest = await page.evaluate(() => { const k = window.__ski, l = k.modes.lifts.list.find((q) => /Boisses/.test(q.name)) || k.modes.lifts.list[5]; const r = k.navCoach.begin({ type: "lift", lift: l }); return { ok: !!(r && r.ok), name: l.name }; });
    h.expect(dest.ok, `a route to ${dest.name} is guided`);
    await h.pause(1200);
    await page.evaluate(() => window.__ski.saveSnapshot(true));
    const snapN = await stored("killy");
    h.expect(snapN && snapN.nav && snapN.nav.k === "lift" && snapN.nav.n === dest.name, "the destination is in the snapshot");
    await page.reload();
    await atPicker();
    const cardN = await page.evaluate(() => document.querySelector("#resumeCard").innerText);
    h.expect(cardN.includes(`Navigatioun op ${dest.name}`), "the card names it");
    await page.locator("#resumeGo").tap();
    await running();
    await h.pause(2500);
    const chip = await page.evaluate(() => ({ on: window.__ski.navCoach.active, name: window.__ski.navCoach.target && window.__ski.navCoach.target.lift && window.__ski.navCoach.target.lift.name, shown: !document.querySelector("#dgChip").hidden, text: document.querySelector("#dgChip").innerText }));
    h.expect(chip.on && chip.name === dest.name && chip.shown && chip.text.includes(dest.name), `the chip is back: ${chip.text.replace(/\n+/g, " ")}`);
    await h.shot("3-nav-resumed");

    h.step("on a lift: resumes at the top of the lift");
    const L = await page.evaluate(async () => {
      const k = window.__ski;
      await k.goFree(k.modes.lifts.list.find((l) => l.kind === "chair" || l.kind === "gondola").id);
      return true;
    });
    await running();
    await h.pause(1500);
    await page.evaluate(() => window.__ski.boardLift());
    await h.pause(1500);
    if (false) console.log("  [debug] after boardLift", JSON.stringify(await page.evaluate(() => { const k = window.__ski, r = k.ride; return { phase: k.game.phase, ride: r ? [r.phase, r.share] : null, hold: k.game.hold, liftAt: !!k.modes.liftAt, approach: document.documentElement.dataset.skiApproach, paused: k.game.paused }; })));
    await page.waitForFunction(() => { const r = window.__ski.ride; return !!r && r.share > 0.4 && r.share < 0.95; }, null, { timeout: 120000 });
    await page.evaluate(() => window.__ski.saveSnapshot(true));
    const snapL = await stored("killy");
    h.expect(snapL && snapL.mode === "lift" && snapL.share > 0.3 && Number.isInteger(snapL.lift), `a lift snapshot (${snapL && snapL.ln}, ${snapL && snapL.share.toFixed(2)})`);
    await h.shot("4-on-lift");
    await page.reload();
    await atPicker();
    const cardL = await page.evaluate(() => document.querySelector("#resumeCard").innerText);
    h.expect(/Lift/.test(cardL), `card: ${cardL.replace(/\n+/g, " | ")}`);
    await page.locator("#resumeGo").tap();
    await running();
    await h.pause(1500);
    const top = await page.evaluate((i) => { const k = window.__ski, l = k.modes.lifts.byIndex.get(i), s = k.state, e = k.modes.lifts.startAt(l, (x, z) => k.surface.height(x, z)); return { d: Math.hypot(e.x - s.x, e.z - s.z), ride: !!k.ride, phase: k.game.phase, s: [s.x | 0, s.z | 0], e: [e.x | 0, e.z | 0], top: [l.top.x | 0, l.top.z | 0], hold: k.game.hold }; }, snapL.lift);
    h.expect(top.d < 30 && !top.ride && top.phase === "running", `at the lift's top (${top.d.toFixed(1)} m, ${JSON.stringify(top)}), riding free`);
    await h.shot("5-lift-top");

    h.step("«Nei ufänken» keeps the snapshot until the new ride replaces it");
    await page.reload();
    await atPicker();
    const keep0 = await stored("killy");
    await page.locator("#resumeNew").tap();
    h.expect((await page.evaluate(() => document.querySelector("#resumeCard"))) === null, "the card goes");
    h.expect(JSON.stringify(await stored("killy")) === JSON.stringify(keep0), "the snapshot is still there (undo-safe)");
    await page.locator('.resort.ready[data-id="killy"]').first().tap();
    await running();
    await h.pause(4500);
    const keep1 = await stored("killy");
    h.expect(keep1 && keep1.t > keep0.t && Math.hypot(keep1.x - keep0.x, keep1.z - keep0.z) > 30, "the new ride replaced it");

    h.step("a snapshot older than 7 days is dropped");
    await page.reload();
    await atPicker();                                                       // (the page that was playing saved on its way out; the picker saves nothing)
    await page.evaluate(() => { const k = "pb_ski_resume_killy", s = JSON.parse(localStorage.getItem(k)); s.t -= 8 * 864e5; localStorage.setItem(k, JSON.stringify(s)); });
    await page.reload();
    await running();                                                       // (nothing saved any more: straight into a fresh free ride, no card)
    h.expect((await page.evaluate(() => document.documentElement.dataset.skiResumeCard || "")) === "" && (await page.evaluate(() => { const v = localStorage.getItem("pb_ski_resume_killy"); return !v || JSON.parse(v).t > Date.now() - 120000; })), "no card, the 8-day-old snapshot is gone");

    h.step("two resorts: killy + livigno each keep a run; badges in the picker; switching resumes the other");
    await h.pause(1500);
    await page.evaluate(() => window.__ski.saveSnapshot(true));
    const killySnap = await stored("killy");
    const rl = await ride("livigno", { weather: "sun", time: "midday", ski: "allmountain", cam: "chase", lifts: 1 });
    const livSnap = await stored("livigno");
    const k2 = await stored("killy");
    h.expect(livSnap && livSnap.rid === "livigno" && k2 && k2.rid === "killy" && Math.hypot(k2.x - killySnap.x, k2.z - killySnap.z) < 15, "livigno saved its own slot, killy's slot is still there");
    await h.goto("/pb/ski.html?resort=killy&go=1&debug=1&q=low&res=fixed&resume=ask");
    await atPicker();
    await page.waitForFunction(() => document.documentElement.dataset.skiResumeBadges === "2", null, { timeout: 20000 });
    const badges = await page.evaluate(() => [...document.querySelectorAll(".rp-saved")].map((b) => `${b.dataset.resume}: ${b.innerText.replace(/\n+/g, " ")}`));
    h.expect(badges.length === 2, `two badges: ${badges.join(" || ")}`);
    const topCard = await page.evaluate(() => document.querySelector("#resumeCard").innerText);
    h.expect(/Espace Killy/.test(topCard) || /Livigno/.test(topCard), `top card: ${topCard.replace(/\n+/g, " | ")}`);
    await h.pause(2200);
    await page.evaluate(() => { const b = document.querySelector(".rp-saved[data-resume=livigno]"); if (b) b.scrollIntoView({ block: "center" }); });
    await h.shot("6-badges");
    await page.locator('.rp-saved[data-resume="livigno"]').tap();
    await page.waitForFunction(() => /resort=livigno/.test(location.search) || document.documentElement.dataset.skiResumed === "1", null, { timeout: 60000 });
    await running();
    await page.waitForFunction(() => document.documentElement.dataset.skiResumed === "1", null, { timeout: 40000 });
    const liv = await where();
    h.expect(liv.rid === "livigno" && Math.hypot(liv.x - livSnap.x, liv.z - livSnap.z) < 8 && liv.weather === "sun", `livigno resumed (${Math.hypot(liv.x - livSnap.x, liv.z - livSnap.z).toFixed(1)} m)`);
    await h.shot("7-livigno-resumed");
    await h.goto("/pb/ski.html?resort=killy&debug=1&q=low&res=fixed&timescale=8&resume=ask");
    await atPicker();
    await page.locator('.rp-saved[data-resume="killy"]').tap();
    await running();
    await page.waitForFunction(() => document.documentElement.dataset.skiResumed === "1", null, { timeout: 40000 });
    const ki = await where();
    h.expect(ki.rid === "killy" && Math.hypot(ki.x - killySnap.x, ki.z - killySnap.z) < 8, `killy resumed again (${Math.hypot(ki.x - killySnap.x, ki.z - killySnap.z).toFixed(1)} m)`);

    h.step("cloud: a run saved on another device arrives through the cloud record");
    await h.goto("/__ski_parent_frame__");
    const cloud = await page.evaluate(async () => {
      document.body.innerHTML = "";
      const saves = [];
      const until = (fn, ms) => new Promise((res) => { const t0 = Date.now(); const tick = () => { const v = fn(); if (v || Date.now() - t0 > ms) res(v); else setTimeout(tick, 200); }; tick(); });
      let reply = null;
      window.addEventListener("message", (e) => { if (e.data && e.data.__pbSave === 1) saves.push(e.data.data); if (e.data && e.data.__pbWantSave === 1 && reply) e.source.postMessage({ __pbLoadSave: 1, data: reply }, "*"); });
      const mk = (src) => { const f = document.createElement("iframe"); f.style.cssText = "width:1100px;height:700px;border:0"; f.src = src; document.body.appendChild(f); return f; };
      // device A: plays, posts its record
      for (const k of Object.keys(localStorage)) if (k.startsWith("pb_ski_resume")) localStorage.removeItem(k);
      const a = mk("/pb/ski.html?resort=killy&go=1&debug=1&q=low&res=fixed&resume=ask");
      await until(() => { try { return a.contentWindow.__ski.game.phase === "running"; } catch (e) { return false; } }, 90000);
      await new Promise((r) => setTimeout(r, 2500));
      a.contentWindow.__ski.saveSnapshot(true);
      await until(() => saves.some((s) => s.u && s.u.killy), 8000);
      const rec = saves.filter((s) => s.u && s.u.killy).pop() || null;
      a.remove();
      // device B: nothing saved locally, the cloud answers
      for (const k of Object.keys(localStorage)) if (k.startsWith("pb_ski_resume")) localStorage.removeItem(k);
      reply = rec;
      const b = mk("/pb/ski.html?resort=killy&debug=1&q=low&res=fixed");
      const shown = await until(() => { try { return b.contentDocument.documentElement.dataset.skiResumeCard === "shown" ? b.contentDocument.querySelector("#resumeCard").innerText : null; } catch (e) { return null; } }, 60000);
      return { rec: rec && { keys: Object.keys(rec.u), bytes: JSON.stringify(rec.u).length, mode: rec.u.killy.m }, shown };
    });
    h.expect(cloud.rec && cloud.rec.keys.includes("killy") && cloud.rec.bytes < 400, `the record carries the run (${cloud.rec && cloud.rec.bytes} bytes)`);
    h.expect(cloud.shown && /Weiderfueren/.test(cloud.shown) && /Espace Killy/.test(cloud.shown), `device B shows the card from the cloud: ${(cloud.shown || "").replace(/\n+/g, " | ")}`);
    await h.shot("8-cloud-card");
    h.eq(errors, [], "zero page errors");
  },
};

runIfMain(import.meta.url, flow);
