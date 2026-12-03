/* Flow: the Dagesfuerderung guide (29 Nov 2026). The owner: "once you are in the ski area it is NOT clear where you have to go". All three
 * kinds (time, stars, combo) are played from the resort picker: "Lass fueren" on the daily card opens the right area and puts the skier
 * where the challenge starts (the piste's start gate / the bottom of the lift / the nearest piste with a missing star) with the intro card;
 * then the HUD chip (headline, live progress, arrow, distance, Start at the gate), the beam in the world, the minimap and the big map point
 * to the target; the run completes it (result block "Dagesfuerderung gemaach!" with the streak); a time run that fails says "Nach eng Kéier?";
 * in another ski area the chip offers "An d'Skigebitt wiesselen"; the pause menu hides it all. The exact case of the owner's screenshot
 * (Via Lattea, 29 Nov 2026: Lift Chamonier, then Blo 13) is checked on the big map in the painted style at the overview zoom: the lift
 * and the piste are outlined in the daily colour with their badges, and a tap on the Ziler tab's card goes to the target ("Bei de Lift").
 * iPad landscape, touch. Chromium (WebKit untested while Playwright WebKit is broken here). Zero page errors. */
import { runIfMain, REPO } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EN = /^en/.test(process.env.FLOW_LOCALE || "");   // English run: FLOW_LOCALE=en-US
const L = (lb, en) => (EN ? en : lb);
const DN = (n) => (EN ? String(n).replace(/\b(Gréng|Blo|Rout|Schwaarz)\b/g, (w) => ({ "Gréng": "Green", Blo: "Blue", Rout: "Red", Schwaarz: "Black" })[w]) : n);   // localName() of the game
const imp = (p) => import(pathToFileURL(path.join(REPO, "pb/ski", p)).href);

export const flow = {
  name: "ski-daily-guide",
  fullChromium: true,
  touch: true,
  viewport: { width: 1180, height: 820 },
  async run(h) {
    const { page } = h;
    const D = await imp("modes/daily.js");
    const { hash5 } = await imp("modes/challenges.js");
    const { areaTitle } = await imp("picker.js").catch(() => ({ areaTitle: (r) => r }));
    const pisteLen = (rid) => new Map(JSON.parse(fs.readFileSync(path.join(REPO, `pb/ski/data/${rid}/resort.json`), "utf8")).pistes.map((p) => [hash5(p.id), p.len]));
    const pick = (type) => {
      for (let i = 0; i < 200; i++) {
        const day = D.dayAfter("2026-12-01", i), ch = D.dailyFor(day);
        if (ch.type !== type) continue;
        if (type !== "stars" && !(pisteLen(ch.rid).get(ch.pisteKey) <= 1700)) continue;
        return ch;
      }
      return null;
    };
    await page.addInitScript(() => {
      window.__skiAllowBotScore = true;
      try {
        localStorage.setItem("pb_ski_weather", "sun"); localStorage.setItem("pb_ski_time", "midday");
        const iso = localStorage.getItem("flow_now");
        if (iso) {
          const RD = Date, base = RD.parse(iso), t0 = RD.now(), now = () => base + (RD.now() - t0);
          window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
        }
      } catch (error) { /* ignore */ }
    });
    const errors = [];
    page.on("pageerror", (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const html = (k) => page.evaluate((key) => document.documentElement.dataset[key] || "", k);
    const toMap = () => page.waitForFunction(() => document.documentElement.dataset.skiScreen === "map", null, { timeout: 90000 });
    const atPicker = () => page.waitForFunction(() => document.documentElement.dataset.skiScreen === "picker" || document.documentElement.dataset.bootError, null, { timeout: 90000 });
    const setClock = async (day, daily) => {
      await page.evaluate(([d, dl]) => {
        localStorage.setItem("flow_now", `${d}T11:00:00Z`);
        localStorage.setItem("pb_ski_save", JSON.stringify({ v: 1, best: {}, ghosts: {}, runs: {}, stars: {}, park: {}, bestHash: {}, last: null, ghostOrder: [], stats: { off: 0, top: 0 }, ski: "allmountain", disc: {}, lawin: {}, goals: {}, lifts: {}, daily: dl }));
      }, [day, daily]);
    };
    const chipOf = () => page.evaluate(() => {
      const c = document.getElementById("dgChip");
      if (!c || c.hidden) return null;
      const t = (id) => (document.getElementById(id) || {}).textContent || "";
      const vis = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
      return { title: t("dgTitle"), prog: t("dgProg"), dist: t("dgDist"), arrow: vis("dgArrow"), rot: (document.getElementById("dgArrow") || {}).style?.transform || "", start: vis("dgStart"), sw: vis("dgSwitch"), rect: c.getBoundingClientRect().toJSON() };
    });
    const waitChip = () => page.waitForFunction(() => { const c = document.getElementById("dgChip"); return c && !c.hidden && document.getElementById("dgProg").textContent; }, null, { timeout: 60000 });
    const openGuided = async (ch, from) => {                       // the picker of another (or this) area: tap "Lass fueren" on the daily card
      const yesterday = D.dayNumber(ch.day) - 1;
      await h.goto(`/pb/ski.html?resort=${from}&debug=1&q=low`);
      await setClock(ch.day, { d: "", n: 0, s: 0, last: yesterday, streak: 2, best: 2 });
      await h.goto(`/pb/ski.html?resort=${from}&debug=1&q=low&bot=1&timescale=8`);
      await atPicker();
      await page.waitForSelector("#rpDailyGo .rp-dgo");
      h.expect(L(/Lass fueren/, /Let's go/).test(await page.textContent("#rpDailyGo .rp-dgo")), "the daily card has a visible «Lass fueren»");
      const box = await page.locator("#rpDailyGo .rp-dgo").boundingBox();
      h.expect(box && box.height >= 44 && box.width >= 88, `big tap target: ${box && Math.round(box.width)}x${box && Math.round(box.height)}`);
      await h.shot(`${ch.type}-1-picker`);
      await page.click("#rpDailyGo");
      await page.waitForSelector("#dgIntro", { timeout: 120000 });
    };
    const checkIntro = async (ch, kind) => {
      const t = await page.textContent("#dgIntro");
      h.expect(L(/Dagesfuerderung/, /Daily challenge/).test(t) && t.includes(areaTitle(ch.rid)), `intro card names the challenge: "${t.replace(/\s+/g, " ").slice(0, 140)}"`);
      if (ch.type === "time") h.expect(t.includes(DN(ch.pisteName)) && /(ënner|under) \d:\d\d/.test(t), "intro: the piste and the target time");
      if (ch.type === "combo") h.expect(t.includes(ch.liftName) && t.includes(DN(ch.pisteName)), "intro: the lift and the piste");
      if (ch.type === "stars") h.expect(t.includes(L(`${ch.n} nei Stären`, `${ch.n} new stars`)), "intro: the star count");
      h.eq(await html("skiDailyStart"), kind, `put at the ${kind === "lift" ? "bottom of the lift" : "start gate"}`);
      await h.shot(`${ch.type}-2-intro`);
      await page.click('#dgIntro [data-a="go"]');
      await page.waitForFunction(() => !document.getElementById("dgIntro"));
      await h.pause(1500);
    };
    const finishRunOf = async (pisteHash) => {
      await page.evaluate(() => window.__ski.showMap());
      await toMap();
      await page.click('.modetabs [data-mode="piste"]');
      await page.evaluate(async (hsh) => {
        const { hash5: h5 } = await import("/pb/ski/modes/challenges.js");
        window.__ski.select(window.__ski.pistes.list.find((q) => h5(q.id) === hsh).id);
      }, pisteHash);
      await page.waitForFunction(() => document.documentElement.dataset.skiStartReady === "1", null, { timeout: 90000 });
      await page.click("#startBtn");
      await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "finish", null, { timeout: 240000 });
    };
    const distNow = () => page.evaluate(() => Number(document.documentElement.dataset.skiDailyDist || 1e9));

    // ============ the owner's case first: Via Lattea, Chamonier + Blo 13 (the combo of 29 Nov 2026) ============
    const today = D.dailyFor("2026-11-29");
    h.expect(today.rid === "vialattea" && today.type === "combo" && today.liftName === "Chamonier" && today.pisteName === "Blo 13", `29 Nov 2026 is the Chamonier + Blo 13 combo: ${today.liftName} + ${today.pisteName}`);
    h.step("combo (Via Lattea, Chamonier -> Blo 13): picker of the same area, no reload");
    await openGuided(today, "vialattea");
    await checkIntro(today, "lift");
    await waitChip();
    const c1 = await chipOf();
    h.expect(L(/Dagesfuerderung: Lift Chamonier \+ Pist Blo 13/, /Daily challenge: lift Chamonier \+ piste Blue 13/).test(c1.title) && L(/Lift 0\/1 · Pist 0\/1/, /Lift 0\/1 · Piste 0\/1/).test(c1.prog), `chip: "${c1.title}" · "${c1.prog}"`);
    h.expect(c1.rect.left >= 0 && c1.rect.top >= 0 && c1.rect.right < 1180 / 2 && c1.rect.bottom < 820 / 2, `the chip sits top left, away from the controls: ${JSON.stringify(c1.rect)}`);
    h.expect(await page.evaluate(() => window.__ski.coach.beamOn), "the beam / flag stands in the world");
    h.expect((await distNow()) < 120, `standing at the lift's bottom: ${await distNow()} m`);
    await h.shot("combo-3-hud-lift");
    // the big map at the overview zoom (painted style): the lift and the piste outlined, the badges forced
    await page.evaluate(() => window.__ski.showMap());
    await toMap();
    await page.waitForFunction(() => window.__ski.pisteMap && window.__ski.pisteMap.target, null, { timeout: 30000 });
    const tg = await page.evaluate(() => { const t = window.__ski.pisteMap.target; return { lift: t.lifts.map((l) => l.name), piste: t.pistes.map((p) => p.name), sub: t.sub, style: window.__ski.pisteMap.style }; });
    h.expect(tg.lift[0] === "Chamonier" && tg.piste[0] === "Blo 13" && /Hei hin|Go here/.test(tg.sub), `map target: ${JSON.stringify(tg)}`);
    await page.evaluate(() => { window.__ski.pisteMap.fit(); });
    await h.pause(900);
    await h.shot("combo-4-map-overview");
    const spots = await page.evaluate(() => {
      const t = window.__ski.pisteMap.target, m = window.__ski.pisteMap, c = document.querySelector("canvas#mapCanvas") || document.querySelector(".mapbox canvas");
      const k = c.width / c.getBoundingClientRect().width, g = c.getContext("2d");
      const accent = (x, y) => { const d = g.getImageData(Math.max(0, Math.round((x - 22) * k)), Math.max(0, Math.round((y - 22) * k)), Math.round(44 * k), Math.round(44 * k)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] > 140 && d[i + 1] < 190 && d[i + 2] < 60) n++; return n; };
      const p = t.pistes[0], l = t.lifts[0], mid = (a, b) => [(a.x + b.x) / 2, (a.z + b.z) / 2];
      const [px, py] = m.screenXY(...mid(p.top, p.bottom)), [lx, ly] = m.screenXY(...mid(l.top, l.bottom)), [tx, ty] = m.screenXY(t.x, t.z);
      return { zoom: m.zoom, piste: accent(px, py), lift: accent(lx, ly), next: accent(tx, ty), ring: !!document.querySelector(".mapdaily") };
    });
    h.expect(spots.piste > 20 && spots.lift > 20 && spots.ring, `the daily colour is drawn at the piste, the lift and the next target at zoom ${spots.zoom.toFixed(2)}: ${JSON.stringify(spots)}`);
    // the Ziler tab's card: a tap goes to the target and selects the lift ("Bei de Lift")
    await page.click('.modetabs [data-mode="goals"]');
    await page.waitForSelector(".dailycard.tappable");
    await h.shot("combo-5-ziler");
    await page.click(".dailycard.tappable");
    await page.waitForFunction(() => document.documentElement.dataset.skiDailyMap === "lift", null, { timeout: 10000 });
    await h.pause(1200);
    h.expect(L(/Bei de Lift/, /To the lift/).test(await page.textContent("#modePane")) && (await page.textContent("#modePane")).includes("Chamonier"), "the lift's card with «Bei de Lift» is selected");
    h.expect((await page.locator("#freeStart").count()) === 1, "the Bei de Lift button is there (the lift counts as open for the daily challenge)");
    await h.shot("combo-6-map-lift-selected");
    await page.evaluate(() => window.__ski.resumeFree && window.__ski.resumeFree());
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski", null, { timeout: 20000 });
    await page.waitForFunction(() => window.__ski.game.phase === "running" && !document.getElementById("liftBtn").hidden, null, { timeout: 60000 });
    h.eq((await chipOf()).prog, /^en/.test(process.env.FLOW_LOCALE || "") ? "Lift 0/1 · Piste 0/1" : "Lift 0/1 · Pist 0/1", "progress before the lift");
    await page.keyboard.press("l");
    await page.waitForFunction(() => window.__ski.game.phase === "lift", null, { timeout: 10000 });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__ski.game.phase === "running", null, { timeout: 30000 });
    await h.pause(1400);
    const c2 = await chipOf();
    h.expect(L(/Lift ✓ · Pist 0\/1/, /Lift ✓ · Piste 0\/1/).test(c2.prog) && c2.arrow && /Start · |Do bass du|You are here/.test(c2.dist), `after the lift: "${c2.prog}", "${c2.dist}", arrow ${c2.arrow}`);
    await h.shot("combo-7-hud-piste");
    await finishRunOf(today.pisteKey);
    await page.waitForFunction((day) => document.documentElement.dataset.skiDailyDone === day, today.day, { timeout: 8000 });
    h.expect(L(/Dagesfuerderung gemaach!/, /Daily challenge done!/).test(await page.textContent("#dgResult")) && L(/Serie: 3 Deeg/, /Streak: 3/).test(await page.textContent("#dgResult")), "result block: gemaach + streak 3");
    await page.waitForFunction(() => document.getElementById("dgPlace") && document.getElementById("dgPlace").dataset.state, null, { timeout: 15000 });
    h.expect(true, `board place line: ${await page.textContent("#dgPlace")}`);
    await h.shot("combo-8-done");

    // ============ time: a piste's start gate, a failed run, again, success (up to four days: the scripted skier misses a target by a hair now and then) ============
    const tdays = [];
    for (let i = 0; i < 200 && tdays.length < 4; i++) {
      const day = D.dayAfter("2026-12-01", i), c = D.dailyFor(day);
      if (c.type === "time" && pisteLen(c.rid).get(c.pisteKey) <= 1700) tdays.push(c);
    }
    let timeDone = false;
    for (let ti = 0; ti < tdays.length && !timeDone; ti++) {
      const tch = tdays[ti];
      h.step(`time (${tch.rid}: ${tch.pisteName} under ${tch.targetMs} ms): from another area`);
      await openGuided(tch, tch.rid === "killy" ? "laax" : "killy");
      await checkIntro(tch, "gate");
      await waitChip();
      const t1 = await chipOf();
      h.expect(L(/Dagesfuerderung: .* ënner \d:\d\d · \d,\d km/, /Daily challenge: .* in under \d:\d\d · \d\.\d km/).test(t1.title), `chip: "${t1.title}"`);
      h.expect(t1.start && /Do bass du|You are here/.test(t1.dist), `at the start gate: the Start button, "${t1.dist}"`);
      const sb = await page.locator("#dgStart").boundingBox();
      h.expect(sb && sb.height >= 44, `Start is a big tap target (${sb && Math.round(sb.height)} px)`);
      if (ti === 0) {
        await h.shot("time-3-hud-gate");
        // a run that does not count (scripted, __skiAllowBotScore off), then «Nach eng Kéier?» -> the start again
        await page.evaluate(() => { window.__skiAllowBotScore = false; });
        await page.click("#dgStart");
        await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "finish", null, { timeout: 240000 });
        const fail = await page.textContent("#dgResult");
        h.expect(L(/Nach eng Kéier\?/, /Try again\?/).test(fail) && /(ënner|under) \d:\d\d/.test(fail) && !(await html("skiDailyDone")), `a run that does not count: "${fail.replace(/\s+/g, " ")}"`);
        await h.shot("time-4-fail");
        await page.click("#dgAgain");
        await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "ski" && window.__ski.game.mode === "run", null, { timeout: 30000 });
        h.expect(true, "«Nach eng Kéier?» is back at the start (a new run, countdown)");
        await page.waitForFunction(() => window.__ski.game.phase === "finished", null, { timeout: 240000 });
        await page.evaluate(() => { window.__skiAllowBotScore = true; });
        await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "finish", null, { timeout: 30000 });
        await finishRunOf(tch.pisteKey);
      } else {
        await page.click("#dgStart");
        await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "finish", null, { timeout: 240000 });
      }
      const ms = Number(await html("skiLast"));
      console.log(`      run ${ms} ms, target ${tch.targetMs} ms`);
      if (ms <= tch.targetMs) {
        await page.waitForFunction((day) => document.documentElement.dataset.skiDailyDone === day, tch.day, { timeout: 8000 });
        h.expect(L(/Dagesfuerderung gemaach!/, /Daily challenge done!/).test(await page.textContent("#dgResult")), "time: result block gemaach");
        await h.shot("time-5-done");
        timeDone = true;
      } else {
        h.expect(L(/Nach eng Kéier\?/, /Try again\?/).test(await page.textContent("#dgResult")), `too slow (${ms} > ${tch.targetMs}): «Nach eng Kéier?»`);
        if (ti > 0) await h.shot(`time-4-fail-${ti}`);
      }
    }
    h.expect(timeDone, "one of the time days was made");

    // ============ stars: the nearest piste with a missing star ============
    const sch = pick("stars");
    h.step(`stars (${sch.rid}: ${sch.n} new stars)`);
    await openGuided(sch, sch.rid === "killy" ? "laax" : "killy");
    await checkIntro(sch, "gate");
    await waitChip();
    const s1 = await chipOf();
    h.expect(new RegExp(L(`${sch.n} nei Stären`, `${sch.n} new stars`)).test(s1.title) && new RegExp(L(`Stäre 0/${sch.n}`, `Stars 0/${sch.n}`)).test(s1.prog), `chip: "${s1.title}" · "${s1.prog}"`);
    h.expect(await page.evaluate(() => window.__ski.coach.beamOn), "beam at the star piste's gate");
    await h.shot("stars-3-hud");
    await page.click("#dgStart");
    await page.waitForFunction(() => document.documentElement.dataset.skiScreen === "finish", null, { timeout: 240000 });
    const s2 = await page.evaluate(() => window.__ski.progress().daily.n);
    const rtext = (await page.textContent("#dgResult")).replace(/\s+/g, " ");
    h.expect(/Stäre \d+\/\d+|gemaach|Stars \d+\/\d+|done/.test(rtext), `result block after a star run: "${rtext}" (${s2} counted)`);
    await h.shot("stars-4-after-run");

    // ============ the wrong area, the pause menu toggle ============
    h.step("wrong area: the chip offers the switch; the pause menu hides the chip");
    await setClock(today.day, { d: "", n: 0, s: 0, last: D.dayNumber(today.day) - 1, streak: 2, best: 2 });
    await h.goto("/pb/ski.html?resort=killy&go=1&debug=1&q=low");
    await page.waitForFunction(() => document.documentElement.dataset.skiRunning === "1", null, { timeout: 120000 });
    await waitChip();
    const w = await chipOf();
    h.expect(w.sw && !w.start && /Via Lattea/.test(w.dist + w.title), `wrong area: switch button, "${w.dist}"`);
    await h.shot("wrong-area");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#mDaily");
    await page.click('#mDaily [data-v="off"]');
    await h.shot("menu-toggle");
    await page.click('#menuCard [data-a="resume"]');
    await h.pause(600);
    h.eq(await chipOf(), null, "toggled off: no chip");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#mDaily");
    await page.click('#mDaily [data-v="on"]');
    await page.click('#menuCard [data-a="resume"]');
    await h.pause(600);
    h.expect(!!(await chipOf()), "toggled on again: the chip is back");
    await page.click("#dgSwitch");
    await page.waitForSelector("#dgIntro", { timeout: 120000 });
    h.expect(true, "the switch button opens the right area with the intro card");
    h.eq(await page.evaluate(() => new URL(location.href).searchParams.get("resort")), "vialattea", "now in Via Lattea");
    h.eq(errors, [], "zero page errors");
  },
};

runIfMain(import.meta.url, flow);
