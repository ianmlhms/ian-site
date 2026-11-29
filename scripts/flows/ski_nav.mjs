/* Flow: Navigatioun (29 Nov 2026). The owner: tap a lift / a piste / a place (or long-press any point) on the big map, «Hei hi navigéieren»; the game
 * plans the best route (also across the area, over several lifts) and guides him while he free rides: HUD chip «Elo: Pist …» + «Dono: Lift … → Pist …»,
 * an arrow + the distance to the next junction, the route on the minimap and the big map, re-routing when he leaves the route / takes another lift,
 * «Ukomm!», «Navigatioun stoppen». Checked here (Via Lattea, painted map, iPad landscape, touch):
 *   - the engine in the page: the search finds lifts / pistes / places; plan() gives valid routes; Liicht Pisten skis less black; unreachable (a point far outside the resort)
 *   - the map UI: the button, the search + results, the card with the summary and the options, the route drawn, tap targets >= 44 px, long press, the piste / lift buttons
 *   - a guided cross-area route followed step by step (piste steps: the skier is put along the route; lift steps: the real boarding and ride), no re-route on the way,
 *     «Ukomm!» at the end, the chip goes
 *   - leaving the route (250 m aside) -> a new route; riding another lift -> a new route from its top; a map teleport to a lift keeps the navigation (new route from there)
 *   - «Navigatioun stoppen» in the chip; the daily challenge's guide comes back
 * Shots: ~/Library/Caches/ski-work/nav/ (LOOK at them). Chromium only (WebKit untested while Playwright WebKit is broken on this Mac). Zero page errors. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const OUT = process.env.SKI_NAV_SHOTS || path.join(os.homedir(), "Library/Caches/ski-work/nav");

export const flow = {
  name: "ski-nav",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    await page.addInitScript(() => {
      window.__skiAllowBotScore = true;
      try { localStorage.removeItem("pb_ski_nav_opts"); localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday"); } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    fs.mkdirSync(OUT, { recursive: true });
    const shot = async (label) => { await h.shot(label); await page.screenshot({ path: path.join(OUT, `${label}.png`) }); };
    const root = (k) => page.evaluate((key) => document.documentElement.dataset[key] || "", k);
    const boot = async (resort) => {
      await h.goto(`/pb/ski.html?resort=${resort}&go=1&debug=1&q=low&timescale=3`);
      await page.waitForFunction(() => (document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running") || document.documentElement.dataset.bootError, null, { timeout: 120000 });
      h.eq(await root("bootError"), "", `${resort} boots into the free ride`);
    };
    const openMap = async () => {
      await page.evaluate(() => window.__ski.showMap());
      await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map" && window.__ski.pisteMap, null, { timeout: 60000 });
      await h.pause(700);
    };
    const chip = () => page.evaluate(() => {
      const c = document.getElementById("dgChip");
      if (!c || c.hidden) return null;
      const t = (id) => (document.getElementById(id) || {}).textContent || "";
      const vis = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
      return { title: t("dgTitle"), prog: t("dgProg"), dist: t("dgDist"), detail: vis("dgDetail") ? t("dgDetail") : "", arrow: vis("dgArrow"), stop: vis("dgStop"), stopText: t("dgStop"), rect: c.getBoundingClientRect().toJSON() };
    });
    const waitChip = () => page.waitForFunction(() => { const c = document.getElementById("dgChip"); return c && !c.hidden && /^Elo:|^Um Lift|^Ukomm/.test(document.getElementById("dgProg").textContent); }, null, { timeout: 30000 });
    const nav = () => page.evaluate(() => {
      const n = window.__ski.navCoach, r = n.route;
      return { active: n.active, dest: r ? r.target.name : "", steps: r ? r.steps.length : 0, idx: n.tracker ? n.tracker.index : -1, arrived: n.tracker ? n.tracker.arrived : false,
        reroutes: Number(document.documentElement.dataset.skiNavReroutes || 0), lifts: r ? r.totals.lifts : 0, pistes: r ? r.totals.pistes : 0 };
    });
    const stepsOf = () => page.evaluate(() => window.__ski.navCoach.route.steps.map((s) => ({ type: s.type, lift: s.lift ? s.lift.id : null, down: !!s.down, name: s.piste ? s.piste.name : s.lift ? s.lift.name : s.name || "", to: s.to, from: s.from, pts: s.pts.length })));
    const heading = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);

    // ================= 1. Via Lattea: the engine in the page, the map UI =================
    h.step("Via Lattea: the map UI");
    await boot("vialattea");
    await openMap();
    h.expect(await page.evaluate(() => !!document.getElementById("navOpen") && !!document.getElementById("navPiste")), "the map has the Navigatioun button and the piste card's button");
    const box = await page.locator("#navOpen").boundingBox();
    h.expect(box && box.height >= 44 && box.width >= 100, `the Navigatioun button is a big target: ${box && Math.round(box.width)}x${box && Math.round(box.height)}`);
    await shot("01-map-button");
    // the search
    await page.click("#navOpen");
    await page.waitForSelector("#navQ", { state: "visible" });
    await page.fill("#navQ", "Montg");
    await page.waitForFunction(() => document.querySelectorAll(".navrow").length > 0, null, { timeout: 10000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll(".navrow")].map((r) => ({ t: r.textContent, h: r.getBoundingClientRect().height })));
    h.expect(rows.length > 0 && /Montgen/i.test(rows[0].t), `the search finds the place: ${JSON.stringify(rows.slice(0, 3).map((r) => r.t))}`);
    h.expect(rows.every((r) => r.h >= 44), `result rows are >= 44 px: ${rows.map((r) => Math.round(r.h)).join(",")}`);
    await shot("02-search");
    await page.fill("#navQ", "Colò");
    await page.waitForFunction(() => /Colò/i.test((document.querySelector(".navrow") || {}).textContent || ""), null, { timeout: 10000 });
    h.expect(await page.evaluate(() => /Lift/.test(document.querySelector(".navrow").textContent)), "a lift is found by name");
    await page.fill("#navQ", "Montg");
    await page.waitForFunction(() => /Montgen/i.test((document.querySelector(".navrow") || {}).textContent || ""), null, { timeout: 10000 });
    await page.click(".navrow");
    await page.waitForSelector("#navCard:not([hidden])", { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.dataset.skiNavCard === "route", null, { timeout: 20000 });
    const card = await page.evaluate(() => ({ dest: document.getElementById("navDest").textContent, sum: document.getElementById("navSum").textContent, text: document.getElementById("navText").textContent, go: document.getElementById("navGo").getBoundingClientRect().toJSON(), tgt: !!window.__ski.pisteMap.target && !!window.__ski.pisteMap.target.route }));
    h.expect(/Montgen/i.test(card.dest) && /Zäit/.test(card.sum) && /Lift/.test(card.sum) && /Pist/.test(card.text), `the card: ${card.dest} | ${card.sum} | ${card.text.slice(0, 120)}`);
    h.expect(card.go.height >= 44, `«Lass fueren» is a big target: ${Math.round(card.go.height)} px`);
    h.expect(card.tgt, "the route is drawn on the map (preview)");
    await h.pause(900);
    await shot("03-route-card");
    // options: Liicht Pisten (less black) / without ski routes
    const fast = await page.evaluate(() => { const r = window.__ski.navCoach.plan({ type: "place", x: window.__ski.resort.places.find((p) => /Montgen/i.test(p.name)).x, z: window.__ski.resort.places.find((p) => /Montgen/i.test(p.name)).z, name: "M" }, { light: false, noRoutes: false }); return { black: r.steps.filter((s) => s.type === "piste" && s.piste.diff === "black").reduce((a, s) => a + s.len, 0), routes: r.steps.filter((s) => s.type === "piste" && s.piste.src.route).reduce((a, s) => a + s.len, 0) }; });
    await page.click('#navOpts [data-o="light"]');
    await page.waitForFunction(() => document.querySelector('#navOpts [data-o="light"]').classList.contains("on"));
    const light = await page.evaluate(() => { const r = window.__ski.navCoach.route || null; return { cardOpen: !document.getElementById("navCard").hidden, opts: window.__ski.navCoach.opts }; });
    h.expect(light.cardOpen && light.opts.light === true, "«Liicht Pisten» is on and the card stays");
    const lightBlack = await page.evaluate(() => { const g = window.__ski.navCoach.graph(); const m = window.__ski.resort.places.find((p) => /Montgen/i.test(p.name)); const r = window.__ski.navCoach.plan({ type: "place", x: m.x, z: m.z, name: "M" }, { light: true, noRoutes: false }); return r.steps.filter((s) => s.type === "piste" && s.piste.diff === "black").reduce((a, s) => a + s.len, 0); });
    h.expect(lightBlack <= fast.black, `Liicht Pisten skis no more black (${Math.round(lightBlack)} m vs ${Math.round(fast.black)} m)`);
    await page.click('#navOpts [data-o="routes"]');
    await page.waitForFunction(() => document.querySelector('#navOpts [data-o="routes"]').classList.contains("on"));
    await page.click('#navOpts [data-o="fast"]');
    await page.click('#navOpts [data-o="routes"]');
    h.expect(await page.evaluate(() => !window.__ski.navCoach.opts.light && !window.__ski.navCoach.opts.noRoutes), "«Séier» is the default again");
    // the card's X, then the piste card's and the lift card's buttons
    await page.click("#navClose");
    h.expect(await page.evaluate(() => document.getElementById("navCard").hidden), "the card closes");
    await page.click('.modetabs [data-mode="piste"]');
    await page.evaluate(() => { const p = window.__ski.pistes.list.find((q) => q.length > 600); window.__ski.select(p.id); });
    await page.click("#navPiste");
    await page.waitForFunction(() => document.documentElement.dataset.skiNavCard === "route", null, { timeout: 20000 });
    h.expect(await page.evaluate(() => /Pist/.test(document.getElementById("navText").textContent) || /Lift/.test(document.getElementById("navText").textContent)), `the piste card's «Navigéieren» plans a route: ${await page.textContent("#navText")}`);
    await page.click("#navClose");
    // a long press on the ground (touch): the card with the point
    const lp = await page.evaluate(() => { const m = window.__ski.pisteMap, c = document.getElementById("mapCanvas"), r = c.getBoundingClientRect(); const p = window.__ski.pistes.list[3]; const o = p.at(p.length * 0.5, {}); const [x, y] = m.screenXY(o.x, o.z); return { x: r.left + x, y: r.top + y }; });
    await page.mouse.move(lp.x, lp.y);
    await page.mouse.down();
    await h.pause(1100);
    await page.mouse.up();
    await page.waitForFunction(() => document.documentElement.dataset.skiTeleport === "nav", null, { timeout: 10000 });
    h.expect(await page.evaluate(() => !!document.getElementById("tpNav") && !document.getElementById("tpNavRow").hidden), "a long press shows the card with «Hei hi navigéieren»");
    await shot("04-long-press");
    await page.click("#tpNav");
    await page.waitForFunction(() => !!document.documentElement.dataset.skiNavCard, null, { timeout: 20000 });
    h.expect(true, `the long-press target's card: ${await root("skiNavCard")} («${(await page.textContent("#navDest"))}»)`);
    await page.click("#navClose");
    // a tap on a lift (the card of the free ride)
    await page.evaluate(() => window.__ski.pisteMap.setMode && 0);
    await page.click('.modetabs [data-mode="freeride"]');
    await h.pause(400);
    const lt = await page.evaluate(() => { const m = window.__ski.pisteMap, c = document.getElementById("mapCanvas"), r = c.getBoundingClientRect(), l = window.__ski.lifts_net ? null : null; const net = window.__ski.modes.lifts.list.find((q) => q.kind === "gondola") || window.__ski.modes.lifts.list[0]; m.center(net.bottom.x, net.bottom.z, 6); const [x, y] = m.screenXY(net.bottom.x, net.bottom.z); return { x: r.left + x, y: r.top + y, name: net.name }; });
    await h.pause(500);
    await page.mouse.click(lt.x, lt.y);
    await page.waitForFunction(() => !document.getElementById("mapCard").hidden, null, { timeout: 10000 });
    h.expect(await page.evaluate(() => !document.getElementById("tpNavRow").hidden), `a tap on the lift ${lt.name}: the card has «Hei hi navigéieren»`);
    await shot("05-lift-card");
    await page.click("#tpNav");
    await page.waitForFunction(() => document.documentElement.dataset.skiNavCard === "route", null, { timeout: 20000 });
    await page.click("#navClose");

    // ================= 2. a guided cross-area route =================
    h.step("a guided cross-area route to Montgenèvre, followed step by step");
    await page.click("#navOpen");
    await page.fill("#navQ", "Montg");
    await page.waitForFunction(() => /Montgen/i.test((document.querySelector(".navrow") || {}).textContent || ""), null, { timeout: 10000 });
    await page.click(".navrow");
    await page.waitForFunction(() => document.documentElement.dataset.skiNavCard === "route", null, { timeout: 20000 });
    await page.click("#navGo");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.navCoach.active, null, { timeout: 60000 });
    await waitChip();
    const c0 = await chip();
    h.expect(/Navigatioun/.test(c0.title) && /^Elo: /.test(c0.prog), `chip: "${c0.title}" · "${c0.prog}"`);
    h.expect(/^Dono: /.test(c0.detail), `the next steps: "${c0.detail}"`);
    h.expect(/\d|Do bass du/.test(c0.dist) && c0.stop && /Navigatioun stoppen/.test(c0.stopText), `distance / «${c0.dist}» and the stop button`);
    h.expect(c0.rect.left >= 0 && c0.rect.top >= 0 && c0.rect.right < 1180 / 2, `the chip sits top left: ${JSON.stringify(c0.rect)}`);
    await h.pause(700);
    await shot("06-chip-start");
    const mini = await page.evaluate(() => { const t = window.__ski.guide.miniTarget(); return t ? { route: !!t.route && t.route.length, accent: t.accent } : null; });
    h.expect(mini && mini.route > 0, `the minimap gets the route: ${JSON.stringify(mini)}`);
    const nv0 = await nav();
    h.expect(nv0.lifts >= 3 && nv0.steps >= 6, `a real cross-area route: ${nv0.lifts} lifts, ${nv0.pistes} pistes, ${nv0.steps} steps`);
    // follow it
    const steps = await stepsOf();
    let lastIdx = 0, first = true;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const cur = await nav();
      if (cur.reroutes > nv0.reroutes) { h.expect(false, `re-routed on a followed route at step ${i}`); break; }
      if (s.type === "lift") {
        // the real boarding and ride (the tracker sees the ride)
        await page.evaluate((id) => window.__ski.goFree(id), s.lift);
        await page.waitForFunction((id) => window.__ski.game.phase === "running" && window.__ski.modes.liftAt && window.__ski.modes.liftAt.id === id, s.lift, { timeout: 60000 });
        await page.click("#liftBtn");
        await page.waitForFunction(() => window.__ski.ride && window.__ski.ride.phase === "ride", null, { timeout: 60000 });
        await h.pause(500);
        h.expect((await nav()).idx === i, `step ${i} (${s.name}): the tracker is on the lift step while riding (idx ${(await nav()).idx})`);
        if (first) { first = false; await shot("07-riding"); }
        await page.evaluate(() => window.__ski.skipRide());
        await page.waitForFunction(() => !window.__ski.ride && window.__ski.game.phase === "running", null, { timeout: 60000 });
        await h.pause(300);
      } else if (s.type === "arrive") {
        await page.evaluate(([x, z]) => window.__ski.place(x, z, 0), [s.to.x, s.to.z]);
        break;
      } else {
        // along the step: three stops (the start, the middle, the end), the HUD in between
        const pts = await page.evaluate((k) => window.__ski.navCoach.route.steps[k].pts, i);
        const at = (f) => { const n = Math.floor((pts.length / 2 - 1) * f); return [pts[2 * n], pts[2 * n + 1]]; };
        for (const f of [0.15, 0.5, 0.95]) {
          const [x, z] = at(f);
          await page.evaluate(([px, pz]) => window.__ski.place(px, pz, 0), [x, z]);
          await h.pause(260);
        }
        await page.evaluate(([x, z]) => window.__ski.place(x, z, 0), [s.to.x, s.to.z]);
        await h.pause(350);
      }
      const after = await nav();
      if (s.type !== "lift") h.expect(after.idx >= Math.min(i + 1, steps.length - 1) || after.arrived, `step ${i} (${s.type} ${s.name}) done -> the guidance moved on (idx ${after.idx})`);
      lastIdx = after.idx;
    }
    await page.waitForFunction(() => window.__ski.navCoach.tracker && window.__ski.navCoach.tracker.arrived, null, { timeout: 15000 });
    const fin = await nav();
    h.expect(fin.arrived && fin.reroutes === nv0.reroutes, `arrived at ${fin.dest}, no re-route on the way (${fin.reroutes})`);
    h.expect((await root("skiNavArrived")) === "1", "the arrival is announced");
    const cArr = await chip();
    h.expect(cArr && /Ukomm/.test(cArr.prog), `the chip says «${cArr && cArr.prog}»`);
    await shot("08-arrived");
    await page.waitForFunction(() => !window.__ski.navCoach.active, null, { timeout: 15000 });
    h.expect(await page.evaluate(() => { const c = document.getElementById("dgChip"); return !c || c.hidden || /Dagesfuerderung/.test(document.getElementById("dgTitle").textContent); }), "after the arrival the chip is gone (the daily challenge's guide may come back)");
    void lastIdx; void heading;

    // ================= 3. leaving the route, another lift, a map teleport, stop =================
    h.step("re-routing: off the route, another lift, a map teleport; stop");
    await openMap();
    await page.evaluate(() => { const m = window.__ski.resort.places.find((p) => /Montgen/i.test(p.name)); window.__ski.navUi.showFor({ type: "place", x: m.x, z: m.z, name: m.name }); });
    await page.waitForFunction(() => document.documentElement.dataset.skiNavCard === "route", null, { timeout: 20000 });
    await page.click("#navGo");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.navCoach.active, null, { timeout: 60000 });
    await waitChip();
    const r0 = await nav();
    // (a) 250 m off every step for > 3 s
    const aside = await page.evaluate(() => {
      const steps = window.__ski.navCoach.route.steps, s = steps.find((q, i) => i > 0 && q.type === "piste" && q.len > 200) || steps[0];
      const mi = Math.floor(s.pts.length / 4) * 2;
      const far = (x, z) => steps.every((w) => { for (let i = 0; i + 1 < w.pts.length; i += 2) if (Math.hypot(w.pts[i] - x, w.pts[i + 1] - z) < 110) return false; return true; });
      for (const [dx, dz] of [[260, 0], [-260, 0], [0, 260], [0, -260], [200, 200], [-200, -200]]) if (far(s.pts[mi] + dx, s.pts[mi + 1] + dz)) return { x: s.pts[mi] + dx, z: s.pts[mi + 1] + dz };
      return { x: s.pts[mi] + 260, z: s.pts[mi + 1] };
    });
    await page.evaluate(([x, z]) => window.__ski.place(x, z, 0), [aside.x, aside.z]);
    await page.waitForFunction((n) => Number(document.documentElement.dataset.skiNavReroutes || 0) > n, r0.reroutes, { timeout: 30000 });
    const r1 = await nav();
    h.expect(r1.active && r1.reroutes === r0.reroutes + 1, `off the route for 3 s: a new route (re-routes ${r1.reroutes})`);
    await shot("09-rerouted");
    // (b) another lift than planned: a new route from its top
    const other = await page.evaluate(() => { const planned = new Set(window.__ski.navCoach.route.steps.filter((s) => s.type === "lift").map((s) => s.lift.id)); const l = window.__ski.modes.lifts.list.find((q) => !planned.has(q.id) && (q.kind === "chair" || q.kind === "gondola") && q.len > 400); return l ? l.id : null; });
    h.expect(!!other, "another lift to take exists");
    await page.evaluate((id) => window.__ski.goFree(id), other);
    await page.waitForFunction((id) => window.__ski.game.phase === "running" && window.__ski.modes.liftAt && window.__ski.modes.liftAt.id === id, other, { timeout: 60000 });
    const before = await nav();
    await page.waitForFunction((n) => Number(document.documentElement.dataset.skiNavReroutes || 0) >= n, before.reroutes, { timeout: 5000 });
    await page.click("#liftBtn");
    await page.waitForFunction(() => window.__ski.ride && window.__ski.ride.phase === "ride", null, { timeout: 60000 });
    await page.waitForFunction((n) => Number(document.documentElement.dataset.skiNavReroutes || 0) > n, before.reroutes, { timeout: 30000 });
    h.expect((await nav()).active, "another lift: the navigation went on with a new route");
    const again = await nav();
    await h.pause(1800);
    h.expect((await nav()).reroutes === again.reroutes, "while he rides that lift the new route does not ask again");
    await page.evaluate(() => window.__ski.skipRide());
    await page.waitForFunction(() => !window.__ski.ride && window.__ski.game.phase === "running", null, { timeout: 60000 });
    // (c) a map teleport to a lift keeps the navigation
    const n0 = await nav();
    await openMap();
    h.expect(await page.evaluate(() => !document.getElementById("navStrip").hidden), "the map shows the strip «Navigatioun → …» while it runs");
    await shot("10-map-while-navigating");
    const far = await page.evaluate(() => { const t = window.__ski.navCoach.route.target; const l = window.__ski.modes.lifts.list.filter((q) => q.kind === "chair" || q.kind === "gondola").sort((a, b) => Math.hypot(b.bottom.x - t.x, b.bottom.z - t.z) - Math.hypot(a.bottom.x - t.x, a.bottom.z - t.z))[0]; return l.id; });
    await page.evaluate((id) => window.__ski.goFree(id), far);
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.phase === "running", null, { timeout: 60000 });
    await h.pause(800);
    const n1 = await nav();
    h.expect(n1.active && n1.dest === n0.dest, `after the map teleport the navigation goes on to ${n1.dest} (re-routes ${n0.reroutes} -> ${n1.reroutes})`);
    // stop from the chip
    await waitChip();
    await page.click("#dgStop");
    await page.waitForFunction(() => !window.__ski.navCoach.active, null, { timeout: 5000 });
    h.eq(await root("skiNav"), "", "stopped: no navigation flag");
    h.expect(await page.evaluate(() => { const c = document.getElementById("dgChip"); return !c || c.hidden || !/Navigatioun/.test(document.getElementById("dgTitle").textContent); }), "stopped: the navigation chip is gone");

    // ================= 4. unreachable: a point far outside =================
    h.step("unreachable target (Killy): «Vun hei net erreechbar» + the nearest reachable point");
    await boot("killy");
    await openMap();
    await page.evaluate(() => { window.__ski.navUi.showFor({ type: "point", x: -9000, z: -9000, name: "Wäit ewech" }); });     // 29 Nov: every lift is reachable now, so a point far outside the resort is the unreachable target
    await page.waitForFunction(() => /^(unreachable|far)$/.test(document.documentElement.dataset.skiNavCard || ""), null, { timeout: 20000 });
    const un = await page.evaluate(() => ({ warn: document.getElementById("navWarn").textContent, go: document.getElementById("navGo").disabled, alt: !document.getElementById("navAlt").hidden }));
    h.expect(/Vun hei net erreechbar/.test(un.warn) && un.go && un.alt, `unreachable: «${un.warn.slice(0, 120)}», Lass fueren off, «Bis dohin» offered`);
    await shot("11-unreachable");
    await page.click("#navAlt");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.navCoach.active, null, { timeout: 60000 });
    h.expect(/Nooste Punkt/.test((await nav()).dest), "«Bis dohin» navigates to the nearest reachable point");
    await page.evaluate(() => window.__ski.navCoach.stop(true));

    h.eq(errors, [], "no page errors");
  },
};
runIfMain(import.meta.url, flow);
