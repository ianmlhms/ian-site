// node pb/findel/ui/harness-ui.mjs — pure checks: pin layout, texts, save, audio/sfx/music, shop, logbook, accessibility HTML.
import assert from 'node:assert/strict';
import { moneyText } from './dom.js';
import { layoutPins, PIN } from './layout.js';
import { TEXTS, translate, has } from '../i18n/index.js';
import { createStore, decode, repair, cleanSettings, validateChallenges, KEY, BACKUP_KEY, LOGBOOK_KEY, CHALLENGES_KEY } from '../save.js';
import { pickEngines, engineGain, MAX_ENGINES } from '../audio/mix.js';
import { noiseBuffer } from '../audio/synth.js';
import { sfxName, playSfx } from '../audio/sfx.js';
import { createMusic, LOOP_BARS } from '../audio/music.js';
import { createAudio } from '../audio/index.js';
import {
  emptyLogbook, validateLogbook, reduceDayReport, reduceLanding, mergeGoals, mergeLogbooks, logbookBytes,
  MAX_LOGBOOK_BYTES, KNOWN_TYPES, SPECIAL_TYPES, KNOWN_AIRLINES, PROPOSED_GOALS,
} from './logbook-data.js';
import { logbook, goalIcon } from './logbook.js';
import { airport } from './airport.js';
import * as S from './screens.js';
import { report as renderReport } from './report.js';
import { ICON_NAMES } from './icons.js';
import { EVENT_ICON } from './pins.js';
import { HINT_IDS, HINT_ICON, HINTS_KEY, validateHints, createHintStore } from './hints.js';
import { GOALS, GOAL_BY_ID, applyGoals } from '../sim/goals.js';
import { EVENTS } from '../sim/events.js';
import { AIRLINES, WISHES } from '../sim/career.js';
import { THEMES } from '../sim/themes.js';
import { ENDLESS_PROJECTS, ENDLESS_GOALS, ENDLESS_TARGET_KINDS, buyProject, applyEndlessGoals } from '../sim/endless.js';
import { EXTRA_ACTIVITIES } from '../extra/catalog.js';
import { extraResult } from './extras.js';
import { WEEKS } from '../sim/weeks.js';
import { CHALLENGES, evaluateChallenge, bestMedals } from '../fly/challenges.js';
import { liveryOf } from '../render/planes.js';
import { SPECIAL_IDS } from '../models/index.js';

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

// goals: sim/goals.js is the single source of truth; every id has lb+en texts and a valid icon, zero orphaned goal texts
const iconSet = new Set(ICON_NAMES);
assert.deepEqual(PROPOSED_GOALS, GOALS.map(g => g.id), 'logbook-data PROPOSED_GOALS matches sim/goals.js');
for (const g of GOALS) {
  assert.ok(has(`goal.${g.id}.title`) && has(`goal.${g.id}.text`), `missing goal text for ${g.id}`);
  assert.ok(iconSet.has(goalIcon(g.id)), `missing icon for goal ${g.id}: ${goalIcon(g.id)}`);
}
for (const k of keys) {
  const m = k.match(/^goal\.([^.]+)\.(title|text)$/);
  if (m) assert.ok(Object.hasOwn(GOAL_BY_ID, m[1]), `orphaned goal text key: ${k}`);
}

// events: all 10 sim events have lb+en title, text, all choice labels, and a valid SVG icon
assert.equal(EVENTS.length, 10);
for (const ev of EVENTS) {
  assert.ok(has(`event.${ev.id}.title`) && has(`event.${ev.id}.text`), `missing event text for ${ev.id}`);
  for (const ch of ev.choices) assert.ok(has(`event.${ev.id}.${ch.id}`), `missing event choice text ${ev.id}.${ch.id}`);
  assert.ok(iconSet.has(EVENT_ICON[ev.id]), `missing event icon for ${ev.id}`);
}

// challenges: all 12 landing challenges have lb+en texts
assert.equal(CHALLENGES.length, 12);
for (const ch of CHALLENGES) {
  assert.ok(has(ch.titleKey) && has(ch.textKey), `missing challenge text for ${ch.id}`);
}
for (const sp of SPECIAL_TYPES) assert.ok(has(`type.${sp}`), `missing type text for special ${sp}`);

// sim IDs: every wish, airline character, theme, theme bonus, endless target/project/goal and week has lb+en texts and never shows its raw key
{
  const checkKey = (key, vars = { n: 3, pct: 10, level: 2, target: 5, airline: 'Gutland Air' }) => {
    assert.ok(has(key), `missing i18n key: ${key}`);
    for (const lang of ['lb', 'en']) {
      const txt = translate(lang, key, vars);
      assert.ok(txt && txt !== key && !txt.includes(key), `${lang} key ${key} rendered raw: ${txt}`);
    }
  };
  for (const [aid, a] of Object.entries(AIRLINES)) {
    checkKey(`airline.char.${a.character}`);
    for (const w of WISHES[aid]) checkKey(`wish.${w.kind}`);
  }
  checkKey('contract.bonus');
  checkKey('contract.mastered');
  const fullKit = {
    tier: 6, stands: ['V10', 'A8', 'G05', 'Z4'],
    airlines: Object.keys(AIRLINES).map(id => ({ id, level: 3 })),
  };
  const fakeRng = { pick: a => a[0], next: () => 0.1 };
  for (const th of THEMES) {
    checkKey(`theme.${th.id}`);
    const built = th.build(fullKit, fakeRng);
    checkKey(`theme.bonus.${built.bonus.kind}`);
  }
  checkKey('endless.title');
  for (const k of ENDLESS_TARGET_KINDS) checkKey(`endless.target.${k}`);
  for (const p of ENDLESS_PROJECTS) checkKey(`endless.project.${p.id}`);
  for (const g of ENDLESS_GOALS) checkKey(`endless.goal.${g.id}`);
  for (const w of WEEKS) checkKey(`week.${w.id}`);
}

// gentle intro hints: all 7 features have texts, icons, one-time persistence, and settings toggle
assert.equal(HINT_IDS.length, 7);
for (const id of HINT_IDS) {
  assert.ok(has(`hint.${id}`), `missing hint text for ${id}`);
  assert.ok(iconSet.has(HINT_ICON[id]), `missing hint icon for ${id}`);
}
assert.ok(has('hint.ok') && has('set.hints'));
{
  const hMap = new Map();
  const hWin = { localStorage: { getItem: k => hMap.get(k) ?? null, setItem: (k, v) => hMap.set(k, v) } };
  const hs = createHintStore(hWin);
  assert.equal(hs.isEnabled(), true);
  assert.equal(hs.due('shop'), true);
  assert.equal(hs.markSeen('shop'), true);
  assert.equal(hs.due('shop'), false, 'hint is shown one time only');
  assert.equal(hs.markSeen('shop'), false);
  // reload from storage preserves seen list
  const hs2 = createHintStore(hWin);
  assert.equal(hs2.hasSeen('shop'), true);
  assert.equal(hs2.due('shop'), false);
  assert.equal(hs2.due('events'), true);
  // switching off in settings disables all remaining hints and persists
  hs2.setEnabled(false);
  assert.equal(hs2.due('events'), false);
  const hs3 = createHintStore(hWin);
  assert.equal(hs3.isEnabled(), false);
  assert.equal(hs3.due('events'), false);
  // corrupt storage falls back cleanly
  hMap.set(HINTS_KEY, '{bad');
  assert.deepEqual(validateHints(hMap.get(HINTS_KEY)), { on: true, seen: [] });
  assert.deepEqual(validateHints({ on: false, seen: ['fly', 'bogus', 'fly'] }), { on: false, seen: ['fly'] });
  // settings screen renders the hints toggle
  const setHtml = S.settings({ t: (k, v) => translate('lb', k, v), lang: 'lb' }, { hints: true });
  assert.ok(setHtml.includes('data-k="hints"'), 'settings includes hints toggle');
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
assert.equal(cleanSettings({}).ghost, false, 'ghost is off by default');
assert.equal(cleanSettings({ ghost: true }).ghost, true);
fail = false;

// save: career.goals preserved and validated; reward added once across save/load round-trip
{
  const g0 = applyGoals({ money: 100, tb: 100, owned: [], contracts: {}, goals: [] }, { flights: 2, stars: 3, bestLanding: 3, flown: 1 });
  assert.ok(g0.unlocked.includes('firstDay') && g0.unlocked.includes('threeStars') && g0.unlocked.includes('flyFirst') && g0.unlocked.includes('flyPerfect'));
  assert.ok(store.store({ ...g0.career, goals: [...g0.career.goals, 'bogus_goal_id'] }).ok);
  const loaded = createStore(win).load();
  assert.ok(loaded.goals.includes('firstDay') && !loaded.goals.includes('bogus_goal_id'));
  const g1 = applyGoals(loaded, { flights: 2, stars: 3, bestLanding: 3, flown: 1 });
  assert.equal(g1.unlocked.length, 0, 'goals never rewarded twice after reload');
}

// save: career.endless, career.lastTheme, career.extras preserved and validated; old saves load unchanged
{
  const oldSave = {
    v: 1, tb: 2500, day: 4, tier: 2, money: 1200, rep: 1.5,
    owned: ['tier:2', 'stand:V27'], contracts: { gutland: { level: 2, n: 3 } },
    best: 2800, landings: 2, flights: 18, pax: 900, seed: 2412, goals: ['firstDay'],
  };
  const oldRepaired = repair(oldSave);
  assert.equal('endless' in oldRepaired, false, 'old save must not gain endless');
  assert.equal('lastTheme' in oldRepaired, false, 'old save must not gain lastTheme');
  assert.equal('extras' in oldRepaired, false, 'old save must not gain extras');
  assert.deepEqual(oldRepaired, { ...oldSave, ...(oldRepaired.lessons && { lessons: oldRepaired.lessons }) }, 'old save loads unchanged (only the lessons it knows are added)');

  const rich = {
    ...oldSave,
    tier: 6,
    lastTheme: 'holidayRush',
    endless: { level: 4, cleared: 3, projects: { solarRoof: 5, academy: 9, bogusProj: 2, museum: 0 }, goals: ['endlessDay60', 'bogusGoal', 'endlessDay60'] },
    extras: { takeoff: { propCalm: 3, jumboNight: 9, bogusPreset: 2, regioBreeze: 0 }, pushback: { wide: 2 }, bogusExtra: { a: 3 } },
  };
  assert.ok(store.store(rich).ok);
  const loadedRich = createStore(win).load();
  assert.equal(loadedRich.lastTheme, 'holidayRush');
  assert.deepEqual(loadedRich.endless, { level: 4, cleared: 3, projects: { solarRoof: 5, academy: 5 }, goals: ['endlessDay60'] });
  assert.deepEqual(loadedRich.extras, { takeoff: { propCalm: 3, jumboNight: 3 }, pushback: { wide: 2 } });

  const badTheme = decode({ v: 1, tb: 100, c: { money: 100, lastTheme: 'bogusTheme', endless: 'bad', extras: { takeoff: { bad: 3 } } } }).c;
  assert.equal('lastTheme' in badTheme, false, 'unknown lastTheme dropped');
  assert.equal('endless' in badTheme, false, 'invalid endless dropped');
  assert.equal('extras' in badTheme, false, 'empty/invalid extras dropped');
}

// save: challenge medals validation and persistence
{
  assert.deepEqual(validateChallenges('{corrupt'), {});
  assert.deepEqual(validateChallenges({ calm: 2, bogus: 3, night: 9, fog: -1, storm: 'x' }), { calm: 2, night: 3 });
  const m = bestMedals(bestMedals({}, 'calm', 2), 'otherEnd', 3);
  assert.ok(store.storeChallenges(m).ok);
  assert.deepEqual(store.loadChallenges(), { calm: 2, otherEnd: 3 });
  data.set(CHALLENGES_KEY, 'not-json');
  assert.deepEqual(createStore(win).loadChallenges(), { calm: 2, otherEnd: 3 }, 'falls back cleanly to cloud/backup medals');
}

// save: logbook persistence and validation
const storedLog = reduceLanding(reduceDayReport(emptyLogbook(), {
  stars: 3, points: 4200, money: 3100, flights: 8, pax: 640, tons: 20, bestChain: 7, airlines: { gutland: { flights: 8 } },
}, { schedule: [{ type: 'prop', airline: 'gutland', from: 'Paräis', to: 'Wien' }, { type: 'heli', airline: 'gutland', from: 'Wien', to: 'Lëtzebuerg', special: true }], goals: ['firstDay'] }),
{ landed: true, stars: 3, vs: -0.75, offset: 1.2, dist: 380, bounce: false }, { type: 'prop', airline: 'gutland' });
assert.ok(store.storeLogbook(storedLog).ok);
assert.equal(store.loadLogbook().rec.days, 1);
assert.equal(store.loadLogbook().landings.best.vs, 0.75);
assert.deepEqual(store.loadLogbook().types, ['prop'], 'special visitors do not pollute the 7 normal types');
assert.deepEqual(store.loadLogbook().specials, ['heli'], 'special visitors tracked separately');
data.set(LOGBOOK_KEY, '{corrupt');
assert.equal(createStore(win).loadLogbook().v, 1);

// audio: 20 planes give at most six voices, turned down together, and engines are quiet in the far overview
const engines = new Map(Array.from({ length: 20 }, (_, i) => [i, { type: 'jet', power: 1, x: i * 10, z: 0 }]));
const mix = pickEngines(engines, { x: 0, z: 0, y: 50 });
assert.equal(mix.voices.length, MAX_ENGINES);
assert.ok(mix.voices.reduce((s, v) => s + v.level, 0) * mix.duck <= 1.2001);
const closeJet = engineGain({ type: 'jet', power: 0.9, x: 100, z: 0 }, { x: 0, z: 0, y: 65 });
const farJet = engineGain({ type: 'jet', power: 0.9, x: 600, z: 0 }, { x: 0, z: 0, y: 520 });
assert.ok(closeJet > 0.3 && farJet < 0.02 && farJet < closeJet * 0.05, `far engines must be quiet (close=${closeJet}, far=${farJet})`);

// audio: mock AudioContext to verify all 6 new landing sounds and the 32-bar day/night music
function mockAudioContext() {
  const stats = { osc: 0, buf: 0, filters: [], gains: [] };
  const param = (initial = 0) => ({
    value: initial,
    setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); this.value = v; },
    linearRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); this.value = v; },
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
    createBuffer(ch, len) { const arr = new Float32Array(len); return { duration: len / 44100, getChannelData: () => arr }; },
    createBufferSource() { stats.buf++; return { buffer: null, loop: false, connect() {}, start() {}, stop() {} }; },
    stats,
  };
  return ctx;
}
{
  const ctx = mockAudioContext();
  const noise = noiseBuffer(ctx, 2);
  const nd = noise.getChannelData(0);
  let nPeak = 0;
  for (let i = 0; i < nd.length; i++) if (Math.abs(nd[i]) > nPeak) nPeak = Math.abs(nd[i]);
  assert.ok(nPeak <= 0.95 && nPeak > 0.2, `noiseBuffer normalized cleanly (${nPeak})`);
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
  const m1 = mergeGoals(log, ['firstDay', { id: 'custom_sim_goal', done: true }, { id: 'locked_one', done: false }]);
  assert.ok(m1.goals.includes('firstDay') && m1.goals.includes('custom_sim_goal') && !m1.goals.includes('locked_one'));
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
  assert.ok(earlyShop.nextTier.whatsNew && earlyShop.nextTier.pictures.length === 3, `${lang} tier 2 whatsNew + 3 pictures`);
  assert.equal(earlyShop.contracts.length, 1);
  const earlyHtml = airport(ctx, { shop: earlyShop });
  assert.ok(earlyHtml.includes('fi-tier-preview') && earlyHtml.includes('fi-tier-new') && earlyHtml.includes('fi-tier-pics') && earlyHtml.includes('fi-next'), 'next level panel, its pictures and a good next step');
  assert.ok(airport(ctx, { shop: earlyShop, tab: 'airlines' }).includes('fi-contract-list'), 'signed contracts live in the airline group');
  assert.ok(earlyHtml.includes('data-v="logbook"') && earlyHtml.includes('role="progressbar"') && earlyHtml.includes('id="fi-screen-title"'));
  // the first five evenings: one new group each, one sentence, one purchase; a line with a number on every card
  for (let evening = 1; evening <= 5; evening++) {
    const s = buildShop({ career: { ...newCareer(), day: evening + 1, money: 4500 } }, t);
    const html = airport(ctx, { shop: s });
    assert.equal(s.intro.evening, evening);
    assert.ok(html.includes('fi-guide') && html.includes('data-a="skipGuide"') && html.includes('fi-next') && html.includes('data-a="nextDay"'), `${lang} evening ${evening} is guided`);
    assert.equal((html.match(/role="tab"/g) ?? []).length, evening > 1 ? evening : 0, `${lang} evening ${evening} shows only the groups met so far`);
    assert.ok(!html.includes('data-v="logbook"'), `${lang} evening ${evening} has no side doors`);
    assert.ok(!/(does|why|guide)\.\w/.test(html), `${lang} evening ${evening} has no raw keys`);
  }
  const first = airport(ctx, { shop: buildShop({ career: { ...newCareer(), day: 2, money: 4500 } }, t) });
  assert.equal((first.match(/data-a="buy"/g) ?? []).length, 1, `${lang} evening 1 is one card only`);
  assert.ok(airport(ctx, { shop: buildShop({ career: { ...newCareer(), day: 2 } }, t), skip: true }).includes('data-v="logbook"'), 'skipped: the whole page');
  for (const id of ['fuel:1', 'bags:1', 'tier:2', 'airline:eislek', 'gardens']) {
    const s = buildShop({ career: buy({ ...newCareer(), money: 1e6, rep: 5 }, id), reveal: id }, t);
    assert.ok(s.reveal.line && !s.reveal.line.startsWith('does.'), `${lang} ${id} says what changed`);
    assert.ok(airport(ctx, { shop: s }).includes('data-a="revealClose"'));
  }
  // the money lines add up to the total, and the till before and after matches it
  const sumHtml = renderReport(ctx, { day: 1, report: { stars: 3, why: 'perfect', money: 6000, parts: { flights: 2660, hands: 340, bonus: 3000 }, bonusParts: { stars: 500, yourWork: 700, topUp: 1800 }, flights: 3 }, goals: ['firstDay'], career: { money: 6500 } });
  assert.ok(sumHtml.includes(t('sum.firstDay')) && sumHtml.includes(moneyText(6500)) && sumHtml.includes(`${moneyText(0)} → ${moneyText(6500)}`), `${lang} money adds up`);
  assert.ok(sumHtml.includes(t('stars.perfect')) && sumHtml.includes('fi-stars'), `${lang} stars and why on evening 1`);
  const dsMoves = S.daystart(ctx, { day: 3, flights: [{ flight: 'GU 1', airline: 'gutland', from: 'Genf', to: 'Genf', arr: 400, dep: 500 }] });
  assert.equal((dsMoves.match(/data-way=/g) ?? []).length, 2, `${lang} one row per landing and take-off`);
  assert.ok(dsMoves.includes('data-a="back"'), `${lang} day card has a way back`);
  const simple = renderReport(ctx, { day: 2, report: { stars: 2, money: 500, flights: 4, happy: 0.9, hands: { count: 3, money: 420 }, parts: { flights: 80, hands: 420 }, goArounds: 0 } });
  assert.ok(simple.includes('fi-big3') && !simple.includes('fi-ticket') && simple.includes(t('sum.hands')) && simple.includes('420'), `${lang} simple report`);
  assert.ok(renderReport(ctx, { day: 4, report: { stars: 2 } }).includes('fi-ticket'), `${lang} full report from evening 4`);

  // Every next airport level (2..6) has a localized "what is new here" line and 3 valid SVG pictures
  for (let tier = 1; tier <= 5; tier++) {
    const s = buildShop({ career: { ...newCareer(), tier, rep: 5, money: 1e6 } }, t);
    assert.equal(s.nextTier.tier, tier + 1);
    assert.ok(s.nextTier.whatsNew && !s.nextTier.whatsNew.startsWith('tier.new.'), `${lang} tier ${tier + 1} whatsNew`);
    assert.equal(s.nextTier.pictures.length, 3, `${lang} tier ${tier + 1} has 3 pictures`);
    for (const pic of s.nextTier.pictures) {
      assert.ok(iconSet.has(pic.icon), `${lang} tier ${tier + 1} valid svg icon ${pic.icon}`);
      assert.ok(pic.label && !pic.label.includes('.'), `${lang} tier ${tier + 1} picture label ${pic.label}`);
    }
  }

  for (let round = 0; round < 30; round++) {
    for (const item of buildShop({ career }, t).items) {
      assert.ok(item.name && !/item\.|wish\./.test(`${item.name}${item.text ?? ''}`), `${lang} ${item.id} ${item.name} ${item.text}`);
      if (!item.owned && !item.locked) career = buy(career, item.id);
    }
  }
  assert.equal(career.owned.length, CATALOG.length, 'everything can be bought through the shop');
  const maxShop = buildShop({ career }, t);
  assert.equal(maxShop.nextTier, null);
  const maxAirportHtml = airport(ctx, { shop: maxShop }) + airport(ctx, { shop: maxShop, tab: 'airlines' });
  assert.ok(maxAirportHtml.includes('fi-mini-stats'));
  assert.ok(maxAirportHtml.includes('fi-char-tag') && maxAirportHtml.includes('fi-wish-levels'), `${lang} contract character and 3 levels`);
  assert.ok(maxAirportHtml.includes('fi-endless-target') && maxAirportHtml.includes('fi-projects'), `${lang} tier 6 endless target and projects`);
  assert.ok(maxAirportHtml.includes('data-a="buyProject"'), `${lang} projects have buyProject button`);

  // daystart & report: themes, bonus goal, week scenario, tier 6 daily target, contract rewards
  const themedDs = S.daystart(ctx, {
    day: 8,
    theme: { id: 'holidayRush', params: { target: 8, money: 2900, points: 350 }, bonus: { kind: 'onTimeCount', target: 8, money: 2900, points: 350 } },
    endless: { level: 2, kind: 'points', target: 4100, money: 17000, points: 470, params: { level: 2, target: 4100, money: 17000, points: 470 } },
    flights: [{ flight: 'SF 210', airline: 'sonn', type: 'narrow', from: 'Palma', arr: 410 }],
  });
  assert.ok(themedDs.includes('fi-day-theme') && themedDs.includes(t('theme.holidayRush')) && themedDs.includes('fi-day-endless'), `${lang} daystart shows theme and endless banners`);
  const weekDs = S.daystart(ctx, { week: true, weekInfo: { id: 'eastWindRunway', dir: '06' }, flights: [] });
  assert.ok(weekDs.includes('fi-day-week') && weekDs.includes(t('week.eastWindRunway')) && weekDs.includes(t('week.runway', { dir: '06' })), `${lang} week daystart`);
  const themedRep = renderReport(ctx, {
    day: 8,
    report: {
      stars: 3, money: 12000, points: 4500,
      theme: { id: 'holidayRush', kind: 'onTimeCount', done: 8, target: 8, met: true, money: 2900, points: 350, params: { target: 8 } },
      endless: { level: 2, kind: 'points', done: 4500, target: 4100, met: true, money: 17000, points: 470, params: { level: 2, target: 4100 } },
      week: { id: 'eastWindRunway', dir: '06' },
    },
    goals: ['endlessDay60'],
    contractRewards: [{ id: 'gutland', level: 1, mastered: false, money: 1500, feeBonus: 0.05 }],
  });
  assert.ok(themedRep.includes('fi-report-bonuses') && themedRep.includes(t('theme.holidayRush')) && themedRep.includes(t('week.eastWindRunway')) && themedRep.includes(t('endless.goal.endlessDay60')), `${lang} report shows theme, week, endless goal`);

  // practice activities tab + extraResult screen
  const actHtml = S.practice(ctx, { tab: 'activities', tier: 2, extras: { pushback: { prop: 3 } } });
  assert.equal((actHtml.match(/class="fi-ex-card"/g) ?? []).length, 7, `${lang} practice activities renders 7 cards`);
  assert.ok(actHtml.includes('data-a="practiceTab" data-v="activities"') && actHtml.includes('data-a="extraStart" data-id="takeoff"'), `${lang} activities tab has takeoff`);
  assert.ok(actHtml.includes('data-locked="true"') && actHtml.includes(t('extra.lockedTier', { n: 3 })), `${lang} tier 3 activity locked at tier 2`);
  const exResHtml = extraResult(ctx, {
    activity: EXTRA_ACTIVITIES[0], presetId: 'propCalm', stars: 3, points: 240, earnedPoints: 240, earnedMoney: 700,
    nextOption: { id: 'takeoff', preset: 'regioBreeze', label: 'takeoff.ch.regioBreeze' },
  });
  assert.ok(exResHtml.includes('id="fi-screen-title"') && exResHtml.includes('data-a="extraAgain"') && exResHtml.includes('data-a="extraNext"') && exResHtml.includes('data-a="extraBack"'), `${lang} extraResult has again/next/back`);

  // logbook screen renders generic unknown goal ids with readable fallback, never raw i18n keys
  const lbHtml = logbook(ctx, { logbook: storedLog, goals: ['firstDay', 'unknown_future_goal', { id: 'partial_goal', progress: 3, target: 10 }] });
  assert.ok(lbHtml.includes('id="fi-screen-title"') && lbHtml.includes('Unknown Future Goal') && lbHtml.includes('Partial Goal'));
  assert.ok(!lbHtml.includes('goal.unknown_future_goal'), 'no raw missing goal key shown');
  assert.ok(lbHtml.includes('fi-log-specials'), 'logbook shows special visitors separately');

  // practice screen shows all 12 challenges, locked reasons, and ghost toggle (off by default)
  const prHtml = S.practice(ctx, { medals: { calm: 2 }, ghost: false });
  assert.equal((prHtml.match(/class="fi-ch-card"/g) ?? []).length, 12, `${lang} practice renders 12 challenge cards`);
  assert.ok(prHtml.includes('data-a="challenge" data-id="calm"') && prHtml.includes('data-a="challenge" data-id="otherEnd"'));
  assert.ok(prHtml.includes('data-locked="true"') && prHtml.includes('data-a="toggleGhost"'));
  const chResHtml = S.challengeResult(ctx, { challenge: CHALLENGES[0], evaluation: evaluateChallenge(CHALLENGES[0], { landed: true, stars: 3, vs: 1.1, offset: 1, dist: 380, bounce: false }), result: { landed: true, stars: 3, vs: 1.1, offset: 1, dist: 380, bounce: false }, nextChallenge: CHALLENGES[1], newBest: true });
  assert.ok(chResHtml.includes('id="fi-screen-title"') && chResHtml.includes('data-a="challengeBack"') && chResHtml.includes('data-id="otherEnd"'));
  const streakCh = CHALLENGES[CHALLENGES.length - 1];
  const streakLegs = [{ landed: true, stars: 3, vs: 1.2, offset: 1, dist: 380 }, { landed: true, stars: 2, vs: 2.0, offset: 2, dist: 420 }, { landed: true, stars: 3, vs: 1.1, offset: 0.8, dist: 360 }];
  const streakHtml = S.challengeResult(ctx, { challenge: streakCh, evaluation: evaluateChallenge(streakCh, streakLegs), result: streakLegs[2], results: streakLegs });
  assert.ok(streakHtml.includes('fi-ch-legs') && streakHtml.includes('2 / 3'), `${lang} streak result renders leg summary`);

  // report shows newly unlocked goal line and caps at 5 + "and n more"; daystart shows star for special visitors
  const repHtml = renderReport(ctx, { day: 8, report: { stars: 2, money: 500, points: 500 }, goals: ['firstDay'] });
  assert.ok(repHtml.includes('fi-report-goals') && repHtml.includes(t('goal.firstDay.title')) && !repHtml.includes('fi-report-more'));
  const manyIds = GOALS.slice(0, 12).map(g => g.id);
  const manyRepHtml = renderReport(ctx, { day: 9, report: { stars: 3, money: 9000, points: 5000 }, goals: manyIds });
  assert.equal((manyRepHtml.split('fi-report-goals')[1].split('</ul>')[0].match(/<li[ >]/g) ?? []).length, 6, `${lang} report shows 5 goals + 1 "and n more" row`);
  assert.ok(manyRepHtml.includes('fi-report-more') && manyRepHtml.includes(t('report.goalsMore', { n: 7 })));
  const dsHtml = S.daystart(ctx, { day: 2, flights: [{ flight: 'LX 42', airline: 'gutland', type: 'heli', special: true, from: 'Wien', arr: 420 }] });
  assert.ok(dsHtml.includes('data-special="true"') && dsHtml.includes('fi-sp'));

  // every screen has an accessible heading id="fi-screen-title"
  for (const [name, html] of [
    ['title', S.title(ctx, { hasSave: true, day: 2, best: 100 })],
    ['title-askNew', S.title(ctx, { askNew: true })],
    ['daystart', dsHtml],
    ['pause', S.pause(ctx)],
    ['settings', S.settings(ctx, {})],
    ['credits', S.credits(ctx)],
    ['practice', prHtml],
    ['extraResult', exResHtml],
    ['landing', S.landing(ctx, { result: { landed: true, stars: 2, vs: -1.5, offset: 2, dist: 400 } })],
    ['challengeResult', chResHtml],
    ['report', repHtml],
    ['airport', earlyHtml],
    ['logbook', lbHtml],
  ]) {
    assert.ok(html.includes('id="fi-screen-title"'), `${lang} ${name} missing fi-screen-title`);
  }
  assert.ok(S.title(ctx, { hasSave: false }).includes('data-v="logbook"'), 'title has logbook button');
}

// tier 6 big projects: buy, rank state, too expensive, and endless goal rewards added once
{
  let c6 = { ...newCareer(), tier: 6, day: 65, money: 200000, tb: 200000, endless: { level: 1, cleared: 0, projects: {}, goals: [] } };
  const cPoor = buyProject({ ...c6, money: 100 }, 'solarRoof');
  assert.equal(cPoor.endless.projects.solarRoof, undefined, 'cannot buy project when too expensive');
  const poorShop = buildShop({ career: { ...c6, money: 100 } }, k => translate('lb', k));
  assert.equal(poorShop.endless.projects[0].canBuy, false);
  c6 = buyProject(c6, 'solarRoof');
  assert.equal(c6.endless.projects.solarRoof, 1);
  assert.equal(c6.money, 40000);
  const gA = applyEndlessGoals(c6, {});
  assert.ok(gA.unlocked.includes('endlessDay60'));
  const gB = applyEndlessGoals(gA.career, {});
  assert.equal(gB.unlocked.length, 0, 'endless goals rewarded only once');
}

// seasonal paint special-1..3: ~1 in 25 normal arrivals, deterministic, never on special visitors
{
  const counts = { 'special-1': 0, 'special-2': 0, 'special-3': 0 };
  let hits = 0;
  for (let i = 100; i < 1100; i++) {
    const p = { flight: `GU ${i}`, airline: 'gutland', type: 'narrow', special: false };
    const a = liveryOf(p, SPECIAL_IDS);
    assert.equal(a, liveryOf(p, SPECIAL_IDS), 'seasonal livery must be deterministic');
    if (a !== 'gutland') { hits++; counts[a]++; }
  }
  assert.ok(hits >= 20 && hits <= 65, `seasonal paint rate ~1/25 (got ${hits}/1000)`);
  for (const id of SPECIAL_IDS) assert.ok(counts[id] > 0, `seasonal paint ${id} never appeared`);
  for (const type of SPECIAL_TYPES) {
    for (let i = 10; i < 100; i++) {
      assert.equal(liveryOf({ flight: `LX ${i}`, airline: 'gutland', type, special: true }, SPECIAL_IDS), 'gutland');
    }
  }
}
console.log('ui harness ok');
