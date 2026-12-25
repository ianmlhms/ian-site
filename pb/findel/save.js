// Career save: localStorage `findel_save_v1` (+ a backup slot) and the arcade's cloud save through the hub's postMessage.
// Record { v:1, tb, t, c:career, l?:logbook }. `tb` only grows: the hub and the game_saves table both refuse a lower one.
import { newCareer, CATALOG_BY_ID, AIRLINES, MAX_TIER } from './sim/career.js';
import { validateLogbook, emptyLogbook, mergeLogbooks, logbookBytes, MAX_LOGBOOK_BYTES } from './ui/logbook-data.js';

export const SAVE_VERSION = 1;
export const KEY = 'findel_save_v1';
export const BACKUP_KEY = 'findel_save_v1_bak';
export const SETTINGS_KEY = 'findel_settings_v1';
export const LOGBOOK_KEY = 'findel_logbook_v1';
export const MAX_CHARS = 5500;              // the table refuses jsonb over 8192 bytes, and jsonb is bigger than the JSON text
const MONEY_CAP = 1e12, MAX_DEPTH = 8;
export const DEFAULT_SETTINGS = Object.freeze({ sound: true, music: true, quality: 'auto', weather: 'random', time: 'random' });
const CHOICES = { quality: ['auto', 'low', 'medium', 'high'], weather: ['random', 'sun', 'clouds', 'rain', 'fog', 'snow', 'storm'],
  time: ['random', 'morning', 'noon', 'evening', 'night'] };

/** version n -> n+1. Add an entry when SAVE_VERSION goes up. */
const MIGRATIONS = {};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const amount = value => Number.isFinite(value) && value >= 0 && value <= MONEY_CAP;

/** A copy of plain JSON data with only finite numbers, or null when anything else is in it. */
function clean(value, depth = 0) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.length <= 2000 ? value : undefined;
  if (depth >= MAX_DEPTH || typeof value !== 'object') return undefined;
  const out = Array.isArray(value) ? [] : {};
  for (const [key, child] of Object.entries(value)) {
    if (key === '__proto__') return undefined;
    if (child === undefined) continue;
    const next = clean(child, depth + 1);
    if (next === undefined) return undefined;
    out[key] = next;
  }
  return out;
}

export function validCareer(career) {
  return isRecord(career) && amount(career.money);
}

const whole = (value, fallback, min, max) => (Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback);

/** Every field of sim/career.js brought into range; unknown purchases and airlines are dropped, money is never touched. */
export function repair(career) {
  const fresh = newCareer();
  const count = key => whole(career[key], fresh[key], 0, MONEY_CAP);
  const contracts = Object.fromEntries(Object.entries(isRecord(career.contracts) ? career.contracts : {})
    .filter(([id]) => Object.hasOwn(AIRLINES, id))
    .map(([id, c]) => [id, { level: whole(c?.level, 1, 1, 3), n: whole(c?.n, 0, 0, MONEY_CAP) }]));
  return { ...fresh, money: career.money, tb: count('tb'), best: count('best'), landings: count('landings'), flights: count('flights'), pax: count('pax'),
    seed: whole(career.seed, fresh.seed, 0, MONEY_CAP), day: whole(career.day, 1, 1, 1e6), tier: whole(career.tier, 1, 1, MAX_TIER),
    rep: Number.isFinite(career.rep) ? Math.max(1, Math.min(5, career.rep)) : fresh.rep,
    owned: [...new Set(Array.isArray(career.owned) ? career.owned : [])].filter(id => Object.hasOwn(CATALOG_BY_ID, id)),
    contracts: { ...fresh.contracts, ...contracts } };
}

/** Stored text or object -> a checked record, or null. */
export function decode(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch (error) { console.warn('[findel] save is not valid JSON', error.message); return null; }
  }
  if (!isRecord(data) || !Number.isInteger(data.v) || data.v > SAVE_VERSION || !amount(data.tb)) return null;
  for (let v = data.v; v < SAVE_VERSION; v++) {
    if (!MIGRATIONS[v]) return null;
    data = MIGRATIONS[v](data);
  }
  const career = clean(data.c);
  if (!validCareer(career)) return null;
  const out = { v: SAVE_VERSION, tb: data.tb, t: Number.isFinite(data.t) ? data.t : 0, c: repair(career) };
  if (data.l !== undefined) out.l = validateLogbook(data.l);
  return out;
}

/** Further wins (tb), a tie goes to the later save. */
export const newest = records => records.filter(Boolean).reduce((best, r) =>
  (!best || r.tb > best.tb || (r.tb === best.tb && r.t > best.t) ? r : best), null);

export function createStore(win = globalThis.window) {
  let storage = null;
  try { storage = win?.localStorage ?? null; } catch (error) { console.warn('[findel] localStorage is unavailable', error.message); }
  const parent = win?.parent;
  const listeners = new Set();
  let current = null, lastSent = '';

  const read = key => {
    try { return storage?.getItem(key) ?? null; } catch (error) { console.warn('[findel] could not read', key, error.message); return null; }
  };
  const write = (key, text) => {
    try { storage.setItem(key, text); return true; } catch (error) { console.warn('[findel] could not write', key, error.message); return false; }
  };
  const readAll = () => newest([current, decode(read(KEY)), decode(read(BACKUP_KEY)), decode(win?.__pbSave ?? null)]);

  function send(record) {
    const content = JSON.stringify({ c: record.c, l: record.l ?? null });
    if (content === lastSent || win.__pbTestMode === true) return;
    if (win.__pbSaveNow) win.__pbSaveNow(record);              // also arrives while the page closes
    else if (parent && parent !== win) parent.postMessage({ __pbSave: 1, data: record }, '*');
    lastSent = content;
  }

  function readLocalLogbook() {
    const raw = read(LOGBOOK_KEY);
    return raw ? validateLogbook(raw) : emptyLogbook();
  }

  function onMessage(event) {
    if (event.source !== parent || event.data?.__pbLoadSave !== 1 || win.__pbTestMode === true) return;
    const incoming = decode(event.data.data);
    if (!incoming) { console.warn('[findel] ignored an unreadable cloud save'); return; }
    if (incoming.l) {
      const merged = mergeLogbooks(readLocalLogbook(), incoming.l);
      write(LOGBOOK_KEY, JSON.stringify(merged));
    }
    const mine = readAll();
    if (newest([mine, incoming]) !== incoming) return;
    current = incoming;
    write(KEY, JSON.stringify(incoming));
    for (const fn of listeners) fn(incoming.c);
  }

  if (win) {
    win.addEventListener('message', onMessage);
    if (parent && parent !== win) parent.postMessage({ __pbWantSave: 1 }, '*');
  }

  return {
    load() {
      current = readAll();
      return current ? current.c : null;
    },
    /** Never throws. ok:false means the old save is untouched and the caller should tell the player. */
    store(career) {
      const copy = clean(career);
      if (!validCareer(copy)) return { ok: false, reason: 'invalid' };
      const before = readAll();
      // career.tb is all money ever earned; the record's tb never falls, also after "start again".
      const fixed = repair(copy);
      const record = { v: SAVE_VERSION, tb: Math.max(before?.tb ?? 0, fixed.tb), t: Math.max(Date.now(), (before?.t ?? 0) + 1), c: fixed };
      const hasLocalLog = read(LOGBOOK_KEY) !== null;
      const mergedLog = hasLocalLog && before?.l ? mergeLogbooks(readLocalLogbook(), before.l)
        : hasLocalLog ? readLocalLogbook() : before?.l ?? null;
      if (mergedLog) {
        const withLog = { ...record, l: validateLogbook(mergedLog) };
        if (JSON.stringify(withLog).length <= MAX_CHARS) record.l = withLog.l;
      }
      const text = JSON.stringify(record);
      if (text.length > MAX_CHARS) return { ok: false, reason: 'tooBig' };
      // the last good save goes to the backup first, so a write cut off half way loses nothing
      if (before) write(BACKUP_KEY, JSON.stringify(before));
      const written = write(KEY, text);
      current = record;
      send(record);
      return written ? { ok: true } : { ok: false, reason: 'storage' };
    },
    /** fn(career) when the cloud has a better save than this device. Returns an unsubscribe function. */
    onCloud(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    loadLogbook() {
      const local = readLocalLogbook();
      const cloud = readAll()?.l;
      return cloud ? mergeLogbooks(local, cloud) : local;
    },
    storeLogbook(log) {
      const valid = validateLogbook(log);
      if (logbookBytes(valid) > MAX_LOGBOOK_BYTES) return { ok: false, reason: 'tooBig' };
      const written = write(LOGBOOK_KEY, JSON.stringify(valid));
      const before = readAll();
      if (written && before) {
        const next = { ...before, t: Math.max(Date.now(), (before.t ?? 0) + 1), l: valid };
        const text = JSON.stringify(next);
        if (text.length <= MAX_CHARS) {
          write(BACKUP_KEY, JSON.stringify(before));
          write(KEY, text);
          current = next;
          send(next);
        }
      }
      return written ? { ok: true, logbook: valid } : { ok: false, reason: 'storage', logbook: valid };
    },
    settings() {
      let saved = null;
      try { saved = JSON.parse(read(SETTINGS_KEY) ?? 'null'); } catch (error) { console.warn('[findel] settings unreadable', error.message); }
      return cleanSettings(saved);
    },
    storeSettings(patch) {
      const next = cleanSettings({ ...this.settings(), ...patch });
      write(SETTINGS_KEY, JSON.stringify(next));
      return next;
    },
  };
}

export function cleanSettings(raw) {
  const data = isRecord(raw) ? raw : {};
  return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([key, fallback]) => {
    const value = data[key];
    const ok = CHOICES[key] ? CHOICES[key].includes(value) : typeof value === 'boolean';
    return [key, ok ? value : fallback];
  }));
}

let shared = null;
const store_ = () => (shared ??= createStore());
export const load = () => store_().load();
export const store = career => store_().store(career);
export const onCloud = fn => store_().onCloud(fn);
export const loadLogbook = () => store_().loadLogbook();
export const storeLogbook = log => store_().storeLogbook(log);
export const loadSettings = () => store_().settings();
export const storeSettings = patch => store_().storeSettings(patch);
