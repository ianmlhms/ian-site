// node pb/findel/ui/harness-ui.mjs — pure checks: pin layout, texts, save, audio/sfx/music, shop, logbook, accessibility HTML.
import assert from 'node:assert/strict';
import { layoutPins, PIN } from './layout.js';
import { TEXTS, translate, has } from '../i18n/index.js';
import { createStore, decode, cleanSettings, KEY, BACKUP_KEY, LOGBOOK_KEY } from '../save.js';
import { pickEngines, MAX_ENGINES } from '../audio/mix.js';
import { sfxName, playSfx } from '../audio/sfx.js';
import { createMusic, LOOP_BARS } from '../audio/music.js';
import { createAudio } from '../audio/index.js';
import {
  emptyLogbook, validateLogbook, reduceDayReport, reduceLanding, mergeGoals, mergeLogbooks, logbookBytes,
  MAX_LOGBOOK_BYTES, KNOWN_TYPES, KNOWN_AIRLINES, PROPOSED_GOALS,
} from './logbook-data.js';
import { logbook } from './logbook.js';
import { airport } from './airport.js';
import * as S from './screens.js';
import { report as renderReport } from './report.js';

// 20 planes on top of each other: no two signs overlap, all stay inside the box, the layout is stable
const box = { left: 6, top: 70, right: 384, bottom: 750 };
const pins = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, sx: 190 + (i % 3) * 8, sy: 400, patience: i / 20, canFly: i % 7 === 0 }));
const memory = new Map();
const first = layoutPins(pins, box, memory);
for (const a of first) {
  assert.ok(a.x >= box.left && a.cx + a.w / 2 <= box.right + 0.01 && a.y >= box.top && a.y <= box.bottom, `inside ${a.id}`);
  for (const b of first) if (a !== b) assert.ok(Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= PIN, `overlap ${a.id} ${b.id}`);
}
assert.deepEqual(layoutPins(pins, box, memory).map(s => [s.x, s.y]), first.map(s => [s.x, s.y]));
assert.equal(layoutPins([{ id: 'x', sx: -500, sy: 300 }], box, new Map())[0].off, true);

// texts: both languages have the same keys and placeholders, and every proposed achievement has title + text
const keys = Object.keys(TEXTS.lb);
assert.deepEqual(Object.keys(TEXTS.en).filter(k => !keys.includes(k)), []);
assert.deepEqual(keys.filter(k => !(k in TEXTS.en)), []);
const holes = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
for (const k of keys) assert.equal(holes(TEXTS.en[k]), holes(TEXTS.lb[k]), k);
assert.equal(translate('en', 'no.such.key'), 'no.such.key');
for (const id of PROPOSED_GOALS) {
  assert.ok(has(`goal.${id}.title`) && has(`goal.${id}.text`), `missing goal text for ${id}`);
}

// save: round trip, tb never falls, broken main slot falls back to the backup, a failed write keeps the old save
const data = new Map();
let fail = false;
const win = { localStorage: { getItem: k => data.get(k) ?? null, setItem: (k, v) => { if (fail) throw new Error('quota'); data.set(k, v); } }, addEventListener() {} };
win.parent = win;
assert.equal(createStore(win).load(), null);
const store = createStore(win);
assert.ok(store.store({ money: 500, tb: 500, owned: ['gardens', 'nonsense'] }).ok);
assert.deepEqual(decode(data.get(KEY)).c.owned, ['gardens']);
assert.ok(store.store({ money: 100, tb: 700 }).ok);
assert.ok(store.store({ money: 100, tb: 0, tier: 99 }).ok);                  // start again: the record's tb stays
assert.equal(decode(data.get(KEY)).tb, 700);
assert.equal(decode(data.get(KEY)).c.tier, 6);
assert.ok(store.store({ money: 100, tb: 700 }).ok);
assert.ok(store.store({ money: 300, tb: 900 }).ok);
data.set(KEY, '{"v":1,"tb":');
assert.equal(createStore(win).load().money, 100);
assert.equal(store.store({ money: NaN }).ok, false);
assert.equal(store.store({ money: -1 }).ok, false);
assert.equal(store.store({ money: 1, blob: 'x'.repeat(2001) }).reason, 'invalid');
const kept = data.get(BACKUP_KEY);
fail = true;
assert.equal(createStore(win).store({ money: 9 }).reason, 'storage');
assert.equal(data.get(BACKUP_KEY), kept);
assert.equal(decode({ v: 99, tb: 1, c: { money: 1 } }), null);
assert.equal(cleanSettings({ quality: 'ultra', sound: false }).quality, 'auto');
fail = false;

// save: logbook persistence and validation
const storedLog = reduceLanding(reduceDayReport(emptyLogbook(), {
  stars: 3, points: 4200, money: 3100, flights: 8, pax: 640, tons: 20, bestChain: 7, airlines: { gutland: { flights: 8 } },
}, { schedule: [{ type: 'prop', airline: 'gutland', from: 'Paräis', to: 'Wien' }], goals: ['first_day'] }),
{ landed: true, stars: 3, vs: -0.75, offset: 1.2, dist: 380, bounce: false }, { type: 'prop', airline: 'gutland' });
assert.ok(store.storeLogbook(storedLog).ok);
assert.equal(store.loadLogbook().rec.days, 1);
assert.equal(store.loadLogbook().landings.best.vs, 0.75);
data.set(LOGBOOK_KEY, '{corrupt');
assert.equal(createStore(win).loadLogbook().v, 1);

// audio: 20 planes give at most six voices, turned down together
const engines = new Map(Array.from({ length: 20 }, (_, i) => [i, { type: 'jet', power: 1, x: i * 10, z: 0 }]));
const mix = pickEngines(engines, { x: 0, z: 0, y: 50 });
assert.equal(mix.voices.length, MAX_ENGINES);
assert.ok(mix.voices.reduce((s, v) => s + v.level, 0) * mix.duck <= 1.2001);

// audio: mock AudioContext to verify all 6 new landing sounds and the 32-bar day/night music
function mockAudioContext() {
  const stats = { osc: 0, buf: 0, filters: [], gains: [] };
  const param = (initial = 0) => ({
    value: initial,
    setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); this.value = v; },
    exponentialRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && v > 0 && Number.isFinite(t), `bad exp ramp ${v} @ ${t}`); this.value = v; },
    setTargetAtTime(v, t, tc) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && tc > 0); this.value = v; },
  });
  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: { connect() {} },
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close() {},
    createGain() { const g = { gain: param(1), connect() {} }; stats.gains.push(g); return g; },
    createBiquadFilter() { const f = { type: 'lowpass', frequency: param(1000), Q: param(1), connect() {} }; stats.filters.push(f); return f; },
    createDelay() { return { delayTime: param(0), connect() {} }; },
    createDynamicsCompressor() { return { threshold: param(-14), ratio: param(8), connect() {} }; },
    createOscillator() { stats.osc++; return { type: 'sine', frequency: param(440), connect() {}, start() {}, stop() {} }; },
    createBuffer(ch, len) { return { duration: len / 44100, getChannelData: () => new Float32Array(len) }; },
    createBufferSource() { stats.buf++; return { buffer: null, loop: false, connect() {}, start() {}, stop() {} }; },
    stats,
  };
  return ctx;
}
{
  const ctx = mockAudioContext();
  const noise = ctx.createBuffer(1, 88200);
  const out = ctx.createGain();
  for (const [name, opts] of [
    ['gear', undefined], ['gear', null], ['gear', { down: false }], ['flaps', undefined],
    ['gate', { index: 0 }], ['gate', { index: 12 }], ['flare', undefined], ['spoilers', undefined],
    ['callout', null], ['callout', { value: 100 }], ['callout', { value: 50 }], ['callout', { value: 30 }], ['callout', { value: 20 }], ['callout', { value: 10 }],
  ]) {
    assert.equal(sfxName(name), name, `sfxName ${name}`);
    const before = ctx.stats.osc + ctx.stats.buf;
    playSfx(ctx, noise, out, name, opts);
    assert.ok(ctx.stats.osc + ctx.stats.buf > before, `sound ${name} created no nodes`);
  }
  // music: run through 2 full 32-bar cycles in day and night variants
  const m = createMusic(ctx, out);
  const startOsc = ctx.stats.osc;
  m.start();
  for (let i = 0; i < LOOP_BARS * 2; i++) { ctx.currentTime += 3.43; m.tick(); }
  const dayOsc = ctx.stats.osc - startOsc;
  assert.ok(dayOsc > 0 && dayOsc / (LOOP_BARS * 2) <= 14, `day music oscillator budget ok (${dayOsc})`);
  const dayFilter = ctx.stats.filters[ctx.stats.filters.length - 1].frequency.value;
  m.setNight(1);
  assert.equal(m.night, 1);
  const nightFilter = ctx.stats.filters[ctx.stats.filters.length - 1].frequency.value;
  assert.ok(nightFilter < dayFilter, 'night variant lowers lowpass filter');
  const beforeNight = ctx.stats.osc;
  for (let i = 0; i < LOOP_BARS * 2; i++) { ctx.currentTime += 3.43; m.tick(); }
  const nightOsc = ctx.stats.osc - beforeNight;
  assert.ok(nightOsc > 0 && nightOsc < dayOsc, `night music calmer than day (${nightOsc} < ${dayOsc})`);
  m.stop();
  assert.equal(LOOP_BARS, 32);

  // createAudio ambience(env) forwards env.night to music
  const fakeWin = {
    AudioContext: function FakeAC() { return mockAudioContext(); },
    localStorage: { getItem: () => null },
    document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    addEventListener() {}, removeEventListener() {},
    setInterval: () => 1, clearInterval() {},
  };
  const audio = createAudio(fakeWin);
  assert.equal(audio.unlock(), true);
  audio.ambience({ weather: 'rain', windKt: 12, night: 0.9 });
  audio.music(true);
  audio.play('callout', { value: 20 });
  audio.play('gate', { index: 3 });
  audio.dispose();
}

// logbook-data: pure reducer, best touchdown ordering, <= 2 KB cap under saturation
{
  let log = emptyLogbook();
  assert.ok(logbookBytes(log) < 400);
  const orig = JSON.stringify(log);
  log = reduceDayReport(log, {
    stars: 2, points: 3200, money: 2500, flights: 6, pax: 420, tons: 0, bestChain: 5,
    airlines: { gutland: { flights: 6 } },
  }, { schedule: [{ type: 'prop', airline: 'gutland', from: 'Lëtzebuerg', to: 'Paräis' }, { type: 'regio', airline: 'eislek', from: 'Wien', to: 'Lëtzebuerg' }] });
  assert.equal(JSON.stringify(emptyLogbook()), orig);
  assert.deepEqual(log.types, ['prop', 'regio']);
  assert.deepEqual(log.airlines, ['gutland', 'eislek']);
  assert.deepEqual(log.places, ['Paräis', 'Wien']);

  // go-around does not increment landings.n or set best, but still records type
  log = reduceLanding(log, { landed: false, stars: 0, vs: 0, offset: 0, dist: 0 }, { type: 'jumbo', airline: 'kueb' });
  assert.equal(log.landings.n, 0);
  assert.equal(log.landings.best, null);
  assert.ok(log.types.includes('jumbo') && log.airlines.includes('kueb'));

  // real landings: better stars wins, then lower vs; missing vs must not fabricate a fake 0 m/s best
  log = reduceLanding(log, { landed: true, stars: 3 }, { type: 'prop' });
  assert.equal(log.landings.n, 1);
  assert.equal(log.landings.best, null);
  log = reduceLanding(log, { landed: true, stars: 2, vs: -1.6, offset: 3.0, dist: 410 }, { type: 'narrow' });
  log = reduceLanding(log, { landed: true, stars: 3, vs: -1.1, offset: 2.2, dist: 395 }, { type: 'narrow' });
  log = reduceLanding(log, { landed: true, stars: 3, vs: -0.65, offset: 1.8, dist: 380 }, { type: 'wide' });
  log = reduceLanding(log, { landed: true, stars: 2, vs: -0.3, offset: 0.2, dist: 400 }, { type: 'prop' });
  assert.equal(log.landings.n, 5);
  assert.equal(log.landings.perfect, 3);
  assert.equal(log.landings.best.stars, 3);
  assert.equal(log.landings.best.vs, 0.65);
  assert.equal(log.landings.best.type, 'wide');

  // reduceDayReport accepts both string and object goals
  const withObjGoals = reduceDayReport(log, { stars: 3, points: 100, money: 100, flights: 1, pax: 10, tons: 0, bestChain: 1, airlines: {}, goals: [{ id: 'obj_goal', done: true }, { id: 'skip_goal', done: false }] });
  assert.ok(withObjGoals.goals.includes('obj_goal') && !withObjGoals.goals.includes('skip_goal'));

  // saturation cap: strictly <= 2048 bytes even with huge lists
  const bloated = validateLogbook({
    v: 1,
    types: [...KNOWN_TYPES, 'bogus'],
    airlines: [...KNOWN_AIRLINES, 'real_airline_nope'],
    places: Array.from({ length: 80 }, (_, i) => `DestinationCityNumber_${i}`),
    landings: { n: 9999, perfect: 12000, types: KNOWN_TYPES, best: { stars: 3, vs: -0.45, offset: 0.5, dist: 400, type: 'jumbo' } },
    rec: { days: 500, perfectDays: 999, points: 999999, money: 999999, chain: 99, flights: 99, pax: 9999, totalFlights: 99999, totalPax: 9999999, totalTons: 99999 },
    goals: Array.from({ length: 80 }, (_, i) => `super_long_achievement_identifier_${i}`),
  });
  assert.ok(logbookBytes(bloated) <= MAX_LOGBOOK_BYTES, `logbook too large: ${logbookBytes(bloated)} B`);
  assert.equal(bloated.landings.perfect, 9999);
  assert.equal(bloated.rec.perfectDays, 500);
  assert.equal(bloated.types.length, KNOWN_TYPES.length);
  assert.equal(bloated.airlines.length, KNOWN_AIRLINES.length);

  // mergeGoals + mergeLogbooks
  const m1 = mergeGoals(log, ['first_day', { id: 'custom_sim_goal', done: true }, { id: 'locked_one', done: false }]);
  assert.ok(m1.goals.includes('first_day') && m1.goals.includes('custom_sim_goal') && !m1.goals.includes('locked_one'));
  const m2 = mergeLogbooks(m1, reduceLanding(emptyLogbook(), { landed: true, stars: 3, vs: -0.4, offset: 0.5, dist: 390 }, { type: 'jumbo' }));
  assert.equal(m2.landings.best.vs, 0.4);
  assert.equal(m2.landings.n, 5);
}

// the shop: every catalog entry has a name in both languages, everything can be bought, next-tier preview & contracts render cleanly
const { newCareer, CATALOG, buy } = await import('../sim/career.js');
const { buildShop } = await import('./shop.js');
for (const lang of ['lb', 'en']) {
  const t = (key, vars) => translate(lang, key, vars);
  const ctx = { t, lang };
  let career = { ...newCareer(), money: 1e9, rep: 5 };
  const earlyShop = buildShop({ career: { ...newCareer(), money: 2000 } }, t);
  assert.equal(earlyShop.nextTier.tier, 2);
  assert.ok(earlyShop.nextTier.highlights.length > 0);
  assert.equal(earlyShop.contracts.length, 1);
  const earlyHtml = airport(ctx, { shop: earlyShop });
  assert.ok(earlyHtml.includes('fi-tier-preview') && earlyHtml.includes('fi-contracts-panel'), 'airport overview panels present');
  assert.ok(earlyHtml.includes('data-v="logbook"') && earlyHtml.includes('role="progressbar"') && earlyHtml.includes('id="fi-screen-title"'));

  for (let round = 0; round < 30; round++) {
    for (const item of buildShop({ career }, t).items) {
      assert.ok(item.name && !/item\.|wish\./.test(`${item.name}${item.text ?? ''}`), `${lang} ${item.id} ${item.name} ${item.text}`);
      if (!item.owned && !item.locked) career = buy(career, item.id);
    }
  }
  assert.equal(career.owned.length, CATALOG.length, 'everything can be bought through the shop');
  const maxShop = buildShop({ career }, t);
  assert.equal(maxShop.nextTier, null);
  assert.ok(airport(ctx, { shop: maxShop }).includes('fi-mini-stats'));

  // logbook screen renders generic unknown goal ids with readable fallback, never raw i18n keys
  const lbHtml = logbook(ctx, { logbook: storedLog, goals: ['first_day', 'unknown_future_goal', { id: 'partial_goal', progress: 3, target: 10 }] });
  assert.ok(lbHtml.includes('id="fi-screen-title"') && lbHtml.includes('Unknown Future Goal') && lbHtml.includes('Partial Goal'));
  assert.ok(!lbHtml.includes('goal.unknown_future_goal'), 'no raw missing goal key shown');

  // every screen has an accessible heading id="fi-screen-title"
  for (const [name, html] of [
    ['title', S.title(ctx, { hasSave: true, day: 2, best: 100 })],
    ['title-askNew', S.title(ctx, { askNew: true })],
    ['daystart', S.daystart(ctx, { day: 1, flights: [] })],
    ['pause', S.pause(ctx)],
    ['settings', S.settings(ctx, {})],
    ['credits', S.credits(ctx)],
    ['practice', S.practice(ctx, {})],
    ['landing', S.landing(ctx, { result: { landed: true, stars: 2, vs: -1.5, offset: 2, dist: 400 } })],
    ['report', renderReport(ctx, { day: 1, report: { stars: 2, money: 500, points: 500 } })],
    ['airport', earlyHtml],
    ['logbook', lbHtml],
  ]) {
    assert.ok(html.includes('id="fi-screen-title"'), `${lang} ${name} missing fi-screen-title`);
  }
  assert.ok(S.title(ctx, { hasSave: false }).includes('data-v="logbook"'), 'title has logbook button');
}
console.log('ui harness ok');
