// node pb/findel/ui/harness-ui.mjs — pure checks: pin layout, texts, save, engine mix.
import assert from 'node:assert/strict';
import { layoutPins, PIN } from './layout.js';
import { TEXTS, translate } from '../i18n/index.js';
import { createStore, decode, cleanSettings, KEY, BACKUP_KEY } from '../save.js';
import { pickEngines, MAX_ENGINES } from '../audio/mix.js';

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

// texts: both languages have the same keys and placeholders
const keys = Object.keys(TEXTS.lb);
assert.deepEqual(Object.keys(TEXTS.en).filter(k => !keys.includes(k)), []);
assert.deepEqual(keys.filter(k => !(k in TEXTS.en)), []);
const holes = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
for (const k of keys) assert.equal(holes(TEXTS.en[k]), holes(TEXTS.lb[k]), k);
assert.equal(translate('en', 'no.such.key'), 'no.such.key');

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

// audio: 20 planes give at most six voices, turned down together
const engines = new Map(Array.from({ length: 20 }, (_, i) => [i, { type: 'jet', power: 1, x: i * 10, z: 0 }]));
const mix = pickEngines(engines, { x: 0, z: 0, y: 50 });
assert.equal(mix.voices.length, MAX_ENGINES);
assert.ok(mix.voices.reduce((s, v) => s + v.level, 0) * mix.duck <= 1.2001);
// the shop: every catalog entry has a name in both languages and everything can be bought through it
const { newCareer, CATALOG, buy } = await import('../sim/career.js');
const { buildShop } = await import('./shop.js');
for (const lang of ['lb', 'en']) {
  const t = (key, vars) => translate(lang, key, vars);
  let career = { ...newCareer(), money: 1e9, rep: 5 };
  for (let round = 0; round < 30; round++) {
    for (const item of buildShop({ career }, t).items) {
      assert.ok(item.name && !/item\.|wish\./.test(`${item.name}${item.text ?? ''}`), `${lang} ${item.id} ${item.name} ${item.text}`);
      if (!item.owned && !item.locked) career = buy(career, item.id);
    }
  }
  assert.equal(career.owned.length, CATALOG.length, 'everything can be bought through the shop');
}
console.log('ui harness ok');
