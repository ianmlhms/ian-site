/* English (3 Dec 2026): Kart Lëtzebuerg + the duo games (Pong, Tank Wars, Platform Fighters, Air Hockey) + the shared duo-pad.
 * ?lang=en shows English (no Luxembourgish word left in the visible UI), ?lang=lb is unchanged, and a live switch
 * (the hub's {__pbLang} message) re-texts the page without a reload. Screenshots: FLOW_SHOTS_DIR or /Users/Ian/work/english-shots. */
import { runIfMain } from './lib.mjs';
import fs from 'node:fs';

const SHOTS = process.env.ENGLISH_SHOTS_DIR || '/Users/Ian/work/english-shots';
// words that only Luxembourgish text contains (not names: Uewerstad, Kierchbierg, Gronn, Lëtzebuerg stay)
const LB_WORDS = /\b(Spillen|spillen|Géint|Géigner|gewonnen|gewënnt|Zréck|Weider|Ronn|Ronnen|Streck|Wieder|Fuerer|Lass|Zu zweet|Bäitrieden|Spiller|Punkte|Revanche|Raumcode|Schwieregkeet|Nuecht|Reen|Niwwel|Schnéi|Ranglësch|Beschte|Plaz|huet|dëse|Apparat|Mauere|Panzer|Schläger)\b/;
const visibleText = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('[hidden],script,style,canvas,.arcade-overlay:not(.show),#arcade-kit-shell,[class^="arcade-bar"],[id^="arcade-"]')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.children.length === 0 && el.textContent.trim()) out.push(el.textContent.trim());
    for (const a of ['placeholder', 'aria-label', 'title']) if (el.getAttribute(a)) out.push(el.getAttribute(a));
  }
  return out.join(' | ');
});
const noLb = (h, text, what) => { const m = text.match(LB_WORDS); h.expect(!m, `${what}: no Luxembourgish word left${m ? ' («' + m[0] + '» in ' + text.slice(0, 300) + ')' : ''}`); };

const DUO = [
  { id: 'pong', title: /Pong/, en: { ai: 'Play the computer', local: 'Two players, one device', host: 'Host an online game', join: 'Join' }, lb: { ai: 'Géint de Computer spillen' } },
  { id: 'tank-wars', title: /Tank Wars/, en: { ai: 'Play the computer', local: 'Two players, one device', host: 'Host an online game', join: 'Join' }, lb: { ai: 'Géint de Computer spillen' }, pad: { en: 'Fire', lb: 'Schéiss' } },
  { id: 'fighters', title: /Platform Fighters/, en: { ai: 'Play the computer', local: 'Two players, one device', host: 'Host an online game', join: 'Join' }, lb: { ai: 'Géint de Computer spillen' }, pad: { en: 'Hit', lb: 'Schlag' } },
  { id: 'air-hockey', title: /Air Hockey/, en: { ai: 'Play the computer', local: 'Two players, one device', host: 'Host an online game', join: 'Join' }, lb: { ai: 'Géint de Computer spillen' } },
];

export const flow = {
  name: 'english-kart', touch: true, fullChromium: true,
  async run(h) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const errors = [];
    h.page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    h.page.on('pageerror', (e) => errors.push(String(e)));
    const shot = (name) => h.page.screenshot({ path: `${SHOTS}/${name}.png` });
    const swap = (lang) => h.page.evaluate((l) => window.postMessage({ __pbLang: l }, '*'), lang);

    h.step('Kart Lëtzebuerg in English: menu, tracks, online entry, a race, results');
    await h.goto('/pb/kart-letzebuerg.html?test=1&lang=en');
    await h.page.waitForSelector('#menu:not([hidden])', { timeout: 20000 });
    h.eq(await h.page.evaluate(() => document.documentElement.lang), 'en', 'html lang is en');
    let t = await visibleText(h.page);
    noLb(h, t, 'kart menu');
    h.expect(/Solo against 7 bots/.test(t) && /Weather/.test(t) && /Difficulty/.test(t) && /Go!/.test(t), 'menu is English');
    h.expect(/Uewerstad/.test(t) && /Kierchbierg/.test(t), 'Luxembourg track names kept');
    await shot('kart-menu');
    await h.page.locator('#modeOnline').tap();
    await h.page.waitForSelector('#onlineScreen:not([hidden])');
    t = await visibleText(h.page);
    noLb(h, t, 'kart online entry');
    h.expect(/Create lobby/.test(t) && /Quick match/.test(t) && /Join/.test(t), 'online entry is English');
    await shot('kart-online');
    await h.page.locator('#olBack').tap();
    await h.page.waitForSelector('#menu:not([hidden])');
    await h.page.locator('#btnStart').tap();
    await h.page.waitForFunction(() => window.__klTest && window.__klTest.state().phase === 'race', null, { timeout: 25000 });
    await h.page.waitForTimeout(1500);
    t = await visibleText(h.page);
    noLb(h, t, 'kart HUD');
    h.expect(/Lap/.test(t) && /Place/.test(t) && /Best/.test(t), 'HUD is English');
    await shot('kart-race');
    await h.page.evaluate(() => window.__klTest.sim(200, true));
    await h.page.waitForSelector('#endScreen:not([hidden]) #endList li', { timeout: 20000 });
    t = await visibleText(h.page);
    noLb(h, t, 'kart results');
    h.expect(/Results/.test(t) && /Race again/.test(t), 'results are English');
    await shot('kart-results');

    h.step('Kart: live switch lb <-> en without a reload, lb text unchanged');
    await h.goto('/pb/kart-letzebuerg.html?test=1');
    await h.page.waitForSelector('#menu:not([hidden])', { timeout: 20000 });
    h.eq(await h.page.locator('#btnStart').innerText(), 'Lass!', 'lb menu unchanged');
    await swap('en');
    await h.page.waitForFunction(() => document.documentElement.lang === 'en');
    h.expect(/Go!/.test(await h.page.locator('#btnStart').innerText()), 'switched to English live');
    noLb(h, await visibleText(h.page), 'kart after the switch');
    await swap('lb');
    await h.page.waitForFunction(() => document.documentElement.lang === 'lb');
    h.eq(await h.page.locator('#btnStart').innerText(), 'Lass!', 'and back to Luxembourgish');

    const real = errors.filter((e) => !/favicon|net::ERR|Failed to load resource|supabase|ERR_/.test(e));
    h.eq(real, [], 'no console errors');
  },
};

export const flowDuo = {
  name: 'english-duo', touch: true,
  async run(h) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const errors = [];
    h.page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    h.page.on('pageerror', (e) => errors.push(String(e)));
    const shot = (name) => h.page.screenshot({ path: `${SHOTS}/${name}.png` });
    let t;
    const swap = (lang) => h.page.evaluate((l) => SiteLang.set(l, { remember: false }), lang);

    for (const g of DUO) {
      h.step(`${g.id}: English menu, play vs computer, live switch, Luxembourgish unchanged`);
      await h.goto(`/pb/${g.id}.html?lang=en`);
      await h.page.waitForSelector('#menu.show');
      h.expect(g.title.test(await h.page.locator('#menuTitle').innerText()), 'English title');
      t = await visibleText(h.page);
      noLb(h, t, g.id + ' menu');
      for (const [id, key] of [['mAI', 'ai'], ['mLocal', 'local'], ['mHost', 'host'], ['mJoin', 'join']]) h.eq(await h.page.locator('#' + id).innerText(), g.en[key], `${id} reads «${g.en[key]}»`);
      await shot(`duo-${g.id}-menu`);
      if (g.pad) {
        await h.page.locator('#mLocal').tap();
        await h.page.waitForTimeout(400);
        const pads = await h.page.locator('.dp-btn.dp-primary').allInnerTexts();
        h.expect(pads.length === 2 && pads.every((x) => x === g.pad.en), `pad button reads «${g.pad.en}» on both sides (${pads.join(',')})`);
        noLb(h, await visibleText(h.page), g.id + ' local game');
        await shot(`duo-${g.id}-pad`);
        await swap('lb');
        await h.page.waitForTimeout(300);
        h.expect((await h.page.locator('.dp-btn.dp-primary').allInnerTexts()).every((x) => x === g.pad.lb), 'pad re-texted live to Luxembourgish');
        await swap('en');
        await h.page.waitForTimeout(300);
        await h.page.locator('#hudMenu').tap();
        await h.page.waitForSelector('#menu.show');
      }
      await h.page.locator('#mAI').tap();
      await h.page.waitForTimeout(800);
      t = await visibleText(h.page);
      noLb(h, t, g.id + ' playing');
      h.expect(/First to|You are|WASD/i.test(t), 'English hint while playing: ' + t.slice(0, 120));
      await shot(`duo-${g.id}-game`);
      await swap('lb');
      await h.page.waitForTimeout(300);
      h.expect(/Als éischt|Beweeg|WASD/.test(await visibleText(h.page)), 'live switch to Luxembourgish while playing');
      await h.goto(`/pb/${g.id}.html?lang=lb`);
      await h.page.waitForSelector('#menu.show');
      h.eq(await h.page.locator('#mAI').innerText(), g.lb.ai, 'Luxembourgish menu unchanged');
    }

    h.step('Pong result panel in English');
    await h.goto('/pb/pong.html?lang=en');
    await h.page.waitForSelector('#menu.show');
    await h.page.locator('#mLocal').tap();
    await h.page.evaluate(() => { p1.score = 10; });
    await h.page.waitForSelector('#overOv.show', { timeout: 5000 });
    h.eq(await h.page.locator('#overTitle').innerText(), 'P1 won', 'result title');
    noLb(h, await visibleText(h.page), 'pong result');
    await shot('duo-pong-result');

    const real = errors.filter((e) => !/favicon|net::ERR|Failed to load resource|supabase|ERR_/.test(e));
    h.eq(real, [], 'no console errors');
  },
};
runIfMain(import.meta.url, flow);
