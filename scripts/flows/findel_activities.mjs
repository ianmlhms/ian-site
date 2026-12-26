/* Findel: the six extra activities on screen: list, start, run, result card, leave; back button, thumb controls, hidden page.
 * FINDEL_ACT=takeoff,heli limits the run to some of them. FINDEL_PLAY=1 plays each one to its real end with a bot through mouse and keys
 * (about 8 minutes for all six) and then flies a practice landing and watches its replay (FINDEL_ACT=landing for that part alone). */
import { runIfMain } from "./lib.mjs";
const IDS = (process.env.FINDEL_ACT || "takeoff,pushback,snow,marshaller,heli,fuel,replay").split(",");
const PLAY = process.env.FINDEL_PLAY === "1";
const SIZES = [[390, 844], [844, 390], [820, 1180], [1180, 820]];
const MONEY = { takeoff: [0, 250, 450, 700], pushback: [0, 220, 400, 620], snow: [0, 220, 420, 640], marshaller: [0, 200, 380, 580], heli: [0, 240, 440, 680], fuel: [0, 200, 380, 580], replay: [0, 0, 0, 0] };

/* Runs in the page: everything that covers something it must not. */
function layoutProblems() {
  const bad = [], host = document.querySelector(".fi-extra-host");
  if (!host) return ["no activity overlay"];
  const rect = (e) => e.getBoundingClientRect(), shown = (e) => rect(e).width > 0;
  const onTop = (e) => { const r = rect(e), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit === e || e.contains(hit); };
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const back = host.querySelector(".fi-extra-back");
  if (!back || !onTop(back)) bad.push("back button hidden");
  else if (rect(back).height < 44 || rect(back).width < 44) bad.push("back button under 44 px");
  else if (rect(back).left > 60 || rect(back).top > 140) bad.push("back button not top left");
  const buttons = [...host.querySelectorAll(".fx-btn")].filter(shown);
  for (const b of buttons) { const r = rect(b); if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || !onTop(b)) bad.push(`button cut or covered: ${b.textContent}`); }
  const stick = host.querySelector(".fx-stick");
  if (stick) {
    const r = parseFloat(getComputedStyle(stick, "::before").width) / 2 + 3, at = rect(stick);
    const circle = { left: at.x - r, right: at.x + r, top: at.y - r, bottom: at.y + r };
    if (circle.left < 0 || circle.bottom > innerHeight) bad.push("stick cut off");
    if (circle.right > innerWidth / 2) bad.push("stick not on the left");
    for (const b of buttons) if (meet(circle, rect(b))) bad.push(`stick under button ${b.textContent}`);
  }
  const hint = host.querySelector(".fx-hint");
  if (hint && !hint.hidden) for (const b of buttons) if (meet(rect(hint), rect(b))) bad.push(`hint over ${b.textContent}`);
  return bad;
}

/* Runs in the page: visible words that are really text keys (word.word.word), a missing translation. */
const rawKeys = () => document.body.innerText.match(/\b[a-z][A-Za-z]*(\.[A-Za-z][A-Za-z0-9]*){2,}\b/gi) || [];

/* Runs in the page: what the bot of this activity wants right now. */
async function botWants(id) {
  const x = window.__findel.extras, ss = x.sim();
  if (!ss || ss.done) return null;
  const files = { takeoff: "takeoffBot", pushback: "pushbackBot", marshaller: "marshallerBot", heli: "heliBot" };
  if (id === "snow") {
    const mod = await import("/pb/findel/extra/snow-sim.js");
    if (window.botFor !== ss) { window.botFor = ss; window.bot = mod.createSnowBot(ss); }
    const t = window.bot(), p = x.project(t.targetX, 0, t.targetZ);
    return { at: { x: Math.max(8, Math.min(innerWidth - 8, p.x)), y: Math.max(150, Math.min(innerHeight - 8, p.y)) } };
  }
  if (id === "fuel") {
    const { fuelBot } = await import("/pb/findel/extra/fuel-sim.js"), b = fuelBot(ss), h = ss.plane.h;
    // the truck goes the way the stick points on the screen
    return b.aim ? { x: b.aim.z * Math.cos(h) - b.aim.x * Math.sin(h), y: b.aim.x * Math.cos(h) + b.aim.z * Math.sin(h) } : { x: 0, y: 0, fuel: b.fuel };
  }
  if (!files[id]) return {};
  const mod = await import(`/pb/findel/extra/${id}-sim.js`);
  return mod[files[id]](ss);
}

async function playToEnd({ page, id }) {
  const box = page.viewportSize(), radius = Math.max(54, Math.min(88, Math.min(box.width, box.height) * 0.14));
  const origin = { x: box.width * 0.5, y: box.height * 0.55 };
  let down = false, held = null, pushing = 0;
  const keys = new Set();
  const lift = async () => { if (down) { await page.mouse.up(); down = false; } };
  const stick = async (sx, sy) => {
    if (!down) { await page.mouse.move(origin.x, origin.y); await page.mouse.down(); down = true; }
    const d = Math.max(1, Math.hypot(sx, sy));
    await page.mouse.move(origin.x + (sx / d) * radius, origin.y - (sy / d) * radius);
  };
  const key = async (code, on) => { if (on === keys.has(code)) return; if (on) { keys.add(code); await page.keyboard.down(code); } else { keys.delete(code); await page.keyboard.up(code); } };
  const button = (text) => page.locator(".fi-extra-host .fx-actions .fx-btn", { hasText: text });
  if (id === "takeoff") await button(/Gas|Thrust/).click(); // one tap, the thrust stays on
  const until = Date.now() + 170000;
  while (Date.now() < until) {
    const want = await page.evaluate(botWants, id);
    if (!want) break;
    if (id === "snow") { if (!down) { await page.mouse.move(want.at.x, want.at.y); await page.mouse.down(); down = true; } await page.mouse.move(want.at.x, want.at.y); }
    else if (id === "fuel") {
      if (want.x || want.y) await stick(want.x, want.y);
      else if (Boolean(want.fuel) !== Boolean(held)) {
        await lift(); held = want.fuel;
        if (want.fuel) { const b = await button(/Tanken|Fuel/).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); down = true; }
      }
    } else if (id === "marshaller") {
      const signal = want.signal === "straight" ? null : want.signal;
      if (signal !== held) {
        await lift(); held = signal;
        if (signal) {
          const b = await button({ left: /Lénks|Left/, right: /Riets|Right/, slow: /Lues|Slow/, stop: /STOP/ }[signal]).boundingBox();
          await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); down = true;
          if (signal === "stop") await lift();
        }
      }
    } else if (id === "pushback") {
      const drive = want.y > 0.2 ? 1 : want.y < -0.2 ? -1 : 0;
      if (drive !== pushing) { await lift(); if (pushing) await button(pushing > 0 ? /Drécken|Push/ : /No vir|Forward/).click(); if (drive) await button(drive > 0 ? /Drécken|Push/ : /No vir|Forward/).click(); pushing = drive; }
      await stick(-want.x, 0);   // on screen right = tail right
    } else if (id !== "replay") {
      await stick(want.x, want.y);
      if (id === "heli") { await key("KeyR", want.up > 0.2); await key("KeyF", want.down > 0.2); }
    }
    await page.waitForTimeout(id === "replay" ? 1000 : 60);
  }
  await lift();
  for (const code of [...keys]) await key(code, false);
}

export const flow = {
  name: "findel_activities", fullChromium: true, touch: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg);
    const extras = () => game(() => window.__findel.extras.state());
    const money = () => game(() => window.__findel.career?.money ?? null);
    const noKeys = async (where) => { const found = await game(rawKeys); expect(!found.length, `${where}: no raw text keys: ${found.join(", ")}`); };
    const toList = async () => { await page.tap("[data-a=practiceMenu]"); await page.waitForTimeout(500); await page.getByText(/Aktivitéiten|Activities/).first().tap(); await page.waitForTimeout(900); };
    await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    const ids = IDS.filter((id) => id !== "landing");

    step("the list"); await toList(); await shot(`list-${IDS[0]}`);
    for (const lang of ["en", "lb"]) {
      await game((l) => window.SiteLang?.set(l), lang);
      for (const [width, height] of [[390, 844], [1180, 820]]) {
        await page.setViewportSize({ width, height }); await page.waitForTimeout(500);
        const spill = await game(() => [...document.querySelectorAll(".fi-ex-card")].flatMap((card) => {
          const out = [...card.querySelectorAll("b, p, button, .fi-ex-chip")].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > card.getBoundingClientRect().right + 1);
          const title = card.querySelector(".fi-ex-title b").getBoundingClientRect(), stars = card.querySelector(".fi-ex-stars").getBoundingClientRect();
          if (title.right > stars.left && stars.right > title.left && title.bottom > stars.top + 1 && stars.bottom > title.top + 1) out.push(card.querySelector("b"));
          return out.map((e) => e.textContent);
        }));
        expect(!spill.length, `card texts fit (${lang}, ${width}): ${spill.join(" | ")}`);
        await shot(`list-${lang}-${width}`);
        await noKeys(`list ${lang} ${width}`);
      }
    }

    for (const id of ids) {
      step(id); expect(await game((i) => window.__findel.extras.start(i, 0), id), `${id} starts`);
      await page.waitForTimeout(3500);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height }); await page.waitForTimeout(700);
        const bad = await game(layoutProblems);
        expect(!bad.length, `${id} at ${width}x${height}: ${bad.join(", ")}`);
        if (width < 1180) await shot(`${id}-${width}x${height}`);
      }
      await shot(`${id}-1`);
      const box = page.viewportSize(); await page.mouse.move(box.width * 0.5, box.height * 0.6); await page.mouse.down(); await page.mouse.move(box.width * 0.55, box.height * 0.5, { steps: 8 }); await page.waitForTimeout(6000); await page.mouse.up(); await shot(`${id}-2`);
      expect((await extras()).id === id, `${id} is still running`);
      await page.locator(".fi-extra-back").tap(); await page.waitForTimeout(700);
      expect(!(await extras()).active && await page.locator(".fi-ex-card").first().isVisible(), `${id}: the back button leads to the list`);

      if (id === "marshaller") {
        step("hidden page");
        await game(() => window.__findel.extras.start("marshaller", 0)); await page.waitForTimeout(1500);
        const hide = (on) => game((v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); }, on);
        const t = () => game(() => window.__findel.extras.sim().t);
        await hide(true); const a = await t(); await page.waitForTimeout(1200); expect((await t()) === a, "stands still while the page is hidden");
        await hide(false); await page.waitForTimeout(1200); expect((await t()) > a + 0.3, "goes on when the page is visible again");
        await game(() => window.__findel.extras.leave()); await page.waitForTimeout(500);
      }

      if (PLAY) {
        step(`${id}: played to the end`);
        const before = await money() ?? 0;
        await game((i) => window.__findel.extras.start(i, 0), id); await page.waitForTimeout(1500);
        await playToEnd({ page, id });
        await page.waitForSelector(".fi-ex-result", { timeout: 20000 }); await page.waitForTimeout(900); await shot(`${id}-result`);
        const result = (await extras()).result, stars = result.stars, after = await money() ?? 0;
        console.log(`  ${id}: ${stars} stars, ${result.points} points, facts ${JSON.stringify(result.facts)}`);
        expect(stars >= 1, `${id}: the bot gets at least one star`);
        expect(result.earnedMoney === MONEY[id][stars], `${id}: reward ${result.earnedMoney} for ${stars} stars`);
        if (before) expect(after - before === MONEY[id][stars], `${id}: money grew by the reward`);
        await noKeys(`${id} result after play`);
        expect((await page.locator(".fi-ex-result").textContent()).includes(`${stars} / 3`), `${id}: the card shows the stars`);
        await page.locator("[data-a=extraAgain]").tap(); await page.waitForTimeout(1500);
        const had = await money();
        if (stars === 3) await game(() => window.__findel.extras.finish()); // an equal result again, without playing it twice
        else await playToEnd({ page, id });
        await page.waitForSelector(".fi-ex-result", { timeout: 20000 });
        const second = (await extras()).result;
        if (second.stars <= stars) expect(second.earnedMoney === 0 && (await money()) === had && second.bestStars === stars, `${id}: no second reward, best stays ${stars}`);
        await page.locator(".fi-ex-result .fi-actions [data-a=extraBack]").tap(); await page.waitForTimeout(700);
        expect((await page.locator(`[data-activity=${id}] .fi-ex-stars span.on`).count()) === Math.max(stars, second.stars), `${id}: the list shows the best`);
      }

      for (const lang of ["en", "lb"]) {      // running screen and result card in both languages
        await game((l) => window.SiteLang?.set(l), lang);
        await game((i) => window.__findel.extras.start(i, 0), id); await page.waitForTimeout(800); await noKeys(`${id} running ${lang}`);
        await game(() => window.__findel.extras.finish()); await page.waitForTimeout(900); await noKeys(`${id} result ${lang}`); await shot(`${id}-result-${lang}`);
        await page.locator(".fi-ex-result .fi-actions [data-a=extraBack]").tap(); await page.waitForTimeout(700);
      }
    }
    await shot(`after-${IDS[0]}`);
    expect(!(await extras()).active, "nothing is left running");

    if (PLAY && (IDS.includes("landing") || IDS.includes("replay"))) {
      step("a practice landing and its replay");
      await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady, null, { timeout: 60000 });
      await page.tap("[data-a=practiceMenu]"); await page.waitForTimeout(700);
      await page.locator("[data-a=practiceGo]").first().tap(); await page.waitForTimeout(3000);
      const box = page.viewportSize(), radius = Math.max(58, Math.min(96, Math.min(box.width, box.height) * 0.15)), origin = { x: box.width * 0.5, y: box.height * 0.55 };
      await page.mouse.move(origin.x, origin.y); await page.mouse.down();
      let braking = false;
      const until = Date.now() + 200000;
      while (Date.now() < until && !(await page.locator("[data-f=watchAgain]").count())) {
        const want = await game(async () => {
          const { perfectBot } = await import("/pb/findel/fly/bots.js"), ss = window.__findel.fly.session;
          if (!ss) return null;
          if (window.botFor !== ss) { window.botFor = ss; window.bot = perfectBot(); }
          const i = window.bot(ss, 0.08);
          return { x: i.x, y: i.y, brake: i.brake };
        });
        if (want) {
          const raw = (v) => Math.sign(v) * Math.min(1, Math.abs(v)) ** (1 / 1.35);
          await page.mouse.move(origin.x + raw(want.x) * radius, origin.y - raw(want.y) * radius);
          if (Boolean(want.brake) !== braking) { braking = !braking; if (braking) await page.keyboard.down("Space"); else await page.keyboard.up("Space"); }
        }
        await page.waitForTimeout(50);
      }
      await page.mouse.up(); if (braking) await page.keyboard.up("Space");
      await shot("landing-card");
      const card = await page.locator(".ff-card").first().textContent();
      await page.locator("[data-f=watchAgain]").tap(); await page.waitForTimeout(2500); await shot("landing-replay-1");
      expect(await page.locator(".fi-extra-host .fi-extra-back").isVisible(), "the replay runs with a back button");
      await page.waitForTimeout(12000); await shot("landing-replay-2");
      await page.waitForFunction(() => !document.querySelector(".fi-extra-host"), null, { timeout: 60000 });
      await page.waitForTimeout(500); await shot("landing-card-again");
      expect((await page.locator(".ff-card").first().isVisible()) && (await page.locator(".ff-card").first().textContent()) === card, "back on the same result card");
    }
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
