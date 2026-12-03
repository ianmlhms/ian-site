/* «Weiderfueren» (29 Nov 2026): a small snapshot of the ski session, so closing the tab (or an iPad reloading it) does not lose where the
 * skier was. Pure helpers (no THREE, no DOM except localStorage): clean, store, age, describe, compact cloud copy. main.js captures and applies.
 *   snapshot  { v, rid, t (ms), x, z, h (heading), mode 'free' | 'lift' | 'queue', lift (index), down, share (ride progress 0..1),
 *               time / weather (ids now), timeMode / weatherMode ('random' or an id), hour (day clock), cam 'chase' | 'fp', ski, goofy,
 *               nav { k, id, x, z, n } (the navigation destination, generic), st { d, v, l, top, off, tm } (session counters),
 *               place, ln (names for the card), was 'run' (a timed run is never resumed as a run), mp (an online lobby was open) }
 *   storage   localStorage `pb_ski_resume_<rid>` per resort + `pb_ski_resume_last` = { rid, t } (the one to offer); older than 7 days = dropped
 *   cloud     progress.resume (memory) -> cloud record field `u` (packResume, ~200 bytes, the FIRST thing dropped when the record is too big)
 * Nothing here ever throws on bad storage: a broken or foreign value reads as "no snapshot". */
import { t, localName } from '../i18n.js';

const KEY = 'pb_ski_resume_';
export const LAST_KEY = 'pb_ski_resume_last';
export const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const MODES = Object.freeze(['free', 'lift', 'queue']);
const RID = /^[a-z0-9]{1,16}$/, ID = /^[a-z]{2,12}$/, SKI = /^[a-z]{2,16}$/;
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, n) : '');

/** A clean snapshot from anything, or null (unknown resort, no usable position, older than 7 days). */
export function cleanSnapshot(raw, now = Date.now()) {
  if (!isRecord(raw) || raw.v !== 1 || !RID.test(raw.rid || '')) return null;
  const t = num(raw.t, 1e12, 4e12), x = num(raw.x, 0, 1e6), z = num(raw.z, 0, 1e6), h = num(raw.h, -50, 50);
  if (t === null || x === null || z === null || h === null || now - t > MAX_AGE_MS) return null;
  const s = { v: 1, rid: raw.rid, t, x, z, h, mode: MODES.includes(raw.mode) ? raw.mode : 'free' };
  if (Number.isInteger(raw.lift) && raw.lift >= 0 && raw.lift < 1000) { s.lift = raw.lift; s.down = raw.down === true; s.share = num(raw.share, 0, 1) ?? 0; } else if (s.mode !== 'free') s.mode = 'free';
  for (const k of ['time', 'weather']) if (ID.test(raw[k] || '')) s[k] = raw[k];
  for (const k of ['timeMode', 'weatherMode']) if (ID.test(raw[k] || '')) s[k] = raw[k];
  const hour = num(raw.hour, 0, 24); if (hour !== null) s.hour = hour;
  if (raw.cam === 'fp') s.cam = 'fp';
  if (SKI.test(raw.ski || '')) s.ski = raw.ski;
  if (raw.goofy === true) s.goofy = true;
  const n = raw.nav;
  if (isRecord(n) && ID.test(n.k || '') && num(n.x, 0, 1e6) !== null && num(n.z, 0, 1e6) !== null) s.nav = { k: n.k, id: text(n.id, 24), x: n.x, z: n.z, n: text(n.n, 28) };
  const st = raw.st;
  if (isRecord(st)) s.st = { d: num(st.d, 0, 1e8) ?? 0, v: num(st.v, 0, 1e8) ?? 0, l: Math.floor(num(st.l, 0, 1e5) ?? 0), top: num(st.top, 0, 100) ?? 0, off: num(st.off, 0, 1e8) ?? 0, tm: num(st.tm, 0, 1e8) ?? 0 };
  if (raw.place) s.place = text(raw.place, 28);
  if (raw.ln) s.ln = text(raw.ln, 28);
  if (raw.was === 'run') s.was = 'run';
  if (raw.mp === true) s.mp = true;
  return s;
}

const store = () => { try { return window.localStorage; } catch (error) { return null; } };
const readJson = (key) => { const ls = store(); if (!ls) return null; try { return JSON.parse(ls.getItem(key) || 'null'); } catch (error) { return null; } };

/** The stored snapshot of a resort (a stale or broken one is removed). */
export function readSnapshot(rid, now = Date.now()) {
  if (!RID.test(rid || '')) return null;
  const s = cleanSnapshot(readJson(KEY + rid), now);
  if (!s || s.rid !== rid) { dropSnapshot(rid, true); return null; }
  return s;
}
/** Writes the snapshot of its resort and makes it the "last session" (when it is the newest). Cheap: two small strings. */
export function writeSnapshot(snap) {
  const s = cleanSnapshot(snap, snap && snap.t);
  const ls = store();
  if (!s || !ls) return false;
  try {
    ls.setItem(KEY + s.rid, JSON.stringify(s));
    const last = readJson(LAST_KEY);
    if (!last || !(last.t > s.t) || last.rid === s.rid) ls.setItem(LAST_KEY, JSON.stringify({ rid: s.rid, t: s.t }));
    return true;
  } catch (error) { console.warn('[ski] could not store the session snapshot', error.message); return false; }
}
/** Removes a resort's snapshot (and the pointer when it points there). `quiet` = it was only unreadable. */
export function dropSnapshot(rid, quiet = false) {
  const ls = store();
  if (!ls || !RID.test(rid || '')) return;
  try {
    ls.removeItem(KEY + rid);
    const last = readJson(LAST_KEY);
    if (last && last.rid === rid) ls.removeItem(LAST_KEY);
  } catch (error) { if (!quiet) console.warn('[ski] could not drop the session snapshot', error.message); }
}
/** The snapshot to offer: the "last session" one if it is fresh, else the newest fresh of any resort. */
export function latestSnapshot(now = Date.now()) {
  const last = readJson(LAST_KEY);
  const first = last && RID.test(last.rid || '') ? readSnapshot(last.rid, now) : null;
  if (first) return first;
  const ls = store();
  if (!ls) return null;
  let best = null;
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(KEY) || k === LAST_KEY) continue;
      const s = readSnapshot(k.slice(KEY.length), now);
      if (s && (!best || s.t > best.t)) best = s;
    }
  } catch (error) { /* storage unreadable */ }
  return best;
}
export const newerSnapshot = (a, b) => (a && b ? (b.t > a.t ? b : a) : a || b || null);
/** Every fresh snapshot on this device: { <rid>: snapshot } (one slot per resort, each with its own 7-day expiry). */
export function allSnapshots(now = Date.now()) {
  const out = {}, ls = store();
  if (!ls) return out;
  try {
    const keys = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(KEY) && k !== LAST_KEY) keys.push(k.slice(KEY.length)); }
    for (const rid of keys) { const s = readSnapshot(rid, now); if (s) out[rid] = s; }
  } catch (error) { /* storage unreadable */ }
  return out;
}
/** Snapshots that arrived from the cloud / the save ({ rid: snapshot }): each one newer than this device's slot of that resort is adopted. */
export function adoptSnapshots(incoming, now = Date.now()) {
  if (!isRecord(incoming)) return allSnapshots(now);
  for (const [rid, raw] of Object.entries(incoming).slice(0, 16)) {
    const inc = cleanSnapshot(raw, now);
    if (!inc || inc.rid !== rid) continue;
    const mine = readSnapshot(rid, now);
    if (!mine || inc.t > mine.t) writeSnapshot(inc);
  }
  return allSnapshots(now);
}
/** A clean { rid: snapshot } from anything (at most 16 resorts). */
export function cleanResumeMap(raw, now = Date.now()) {
  const out = {};
  if (!isRecord(raw)) return out;
  for (const [rid, v] of Object.entries(raw).slice(0, 16)) { const s = cleanSnapshot(v, now); if (s && s.rid === rid) out[rid] = s; }
  return out;
}
/** The union of two maps: per resort the newer snapshot. */
export function mergeResume(a, b) {
  const out = { ...cleanResumeMap(a) };
  for (const [rid, s] of Object.entries(cleanResumeMap(b))) out[rid] = newerSnapshot(out[rid], s);
  return out;
}
export const newestOf = (map) => Object.values(map || {}).reduce((best, s) => (!best || s.t > best.t ? s : best), null);
/** Where the skier was: "am Lift Cote Faure" / "beim Lift …" / "bei <place>" ('' when unknown). */
const whereText = (snap) => (snap.mode === 'lift' ? (snap.ln ? t('am Lift {name}', { name: localName(snap.ln) }) : t('op engem Lift')) : snap.mode === 'queue' ? (snap.ln ? t('beim Lift {name}', { name: localName(snap.ln) }) : t('bei engem Lift')) : snap.place ? t('bei {name}', { name: snap.place }) : '');
/** "bei Combe Saulire · viru 2 Std" for the badge on a resort's card. */
export function badgeText(snap, now = Date.now()) {
  const min = Math.max(0, Math.round((now - snap.t) / 60000)), h = Math.round(min / 60), d = Math.round(h / 24);
  const ago = min < 1 ? t('viru kuerzem') : min < 60 ? t('viru {n} Min', { n: min }) : h < 24 ? t('viru {n} Std', { n: h }) : d === 1 ? t('gëschter') : t('viru {n} Deeg', { n: d });
  const where = whereText(snap);
  return [where, ago].filter(Boolean).join(' · ');
}

/** "viru 5 Minutten" / "viru 2 Stonnen" / "gëschter" / "viru 3 Deeg" */
export function ageText(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return t('viru kuerzem');
  if (min < 60) return min === 1 ? t('viru {n} Minutt', { n: min }) : t('viru {n} Minutten', { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? t('viru {n} Stonn', { n: h }) : t('viru {n} Stonnen', { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t('gëschter') : t('viru {n} Deeg', { n: d });
}
/** The parts of the card's line: area, where, how long ago, the navigation, a hint. areaName(rid) = the card's title of the area. */
export function describe(snap, areaName = (r) => r, now = Date.now()) {
  const where = whereText(snap);
  const parts = [areaName(snap.rid), where, ageText(now - snap.t)];
  if (snap.nav && snap.nav.n) parts.push(t('Navigatioun op {name}', { name: snap.nav.n }));
  return { parts: parts.filter(Boolean), area: areaName(snap.rid), where, age: ageText(now - snap.t), nav: snap.nav && snap.nav.n ? t('Navigatioun op {name}', { name: snap.nav.n }) : '', note: snap.mp ? t("D'Online-Lobby gëtt net automatesch erëm opgemaach.") : snap.was === 'run' ? t('Du waars an enger Challenge: weider geet et als fräi Fahrt.') : '' };
}

/* ---------------- the compact cloud copy (record field `u`) ---------------- */
const T36 = (n) => Math.round(n);
/** The tiny cloud form of a snapshot (or null). Integer metres, 0.01 rad, minutes since 1970. */
export function packResume(snap) {
  const s = cleanSnapshot(snap, snap && snap.t);
  if (!s) return null;
  const u = { r: s.rid, t: Math.round(s.t / 60000), x: T36(s.x), z: T36(s.z), h: Math.round(s.h * 100), m: s.mode[0] };
  if (s.lift !== undefined) { u.i = s.lift; if (s.down) u.d = 1; if (s.share) u.o = Math.round(s.share * 100); }
  if (s.time) u.a = s.time;
  if (s.weather) u.b = s.weather;
  if (s.timeMode === 'random') u.tr = 1;
  if (s.weatherMode === 'random') u.wr = 1;
  if (s.hour !== undefined) u.q = Math.round(s.hour * 10);
  if (s.cam === 'fp') u.c = 1;
  if (s.goofy) u.f = 1;
  if (s.nav) u.n = [s.nav.k, s.nav.id, T36(s.nav.x), T36(s.nav.z), s.nav.n];
  if (s.st) u.s = [T36(s.st.d), T36(s.st.v), s.st.l, Math.round(s.st.top * 10), T36(s.st.off), T36(s.st.tm)];
  if (s.place) u.p = s.place.slice(0, 24);
  if (s.ln) u.e = s.ln.slice(0, 24);
  if (s.was) u.w = 1;
  if (s.mp) u.l = 1;
  return u;
}
/** A snapshot from a cloud `u` (bounded, checked like any other input), or null. The ski type comes from the record's own x.k. */
export function unpackResume(u, ski = null, now = Date.now()) {
  if (!isRecord(u)) return null;
  const mode = { f: 'free', l: 'lift', q: 'queue' }[u.m];
  const raw = { v: 1, rid: u.r, t: Number.isFinite(u.t) ? u.t * 60000 : NaN, x: u.x, z: u.z, h: Number.isFinite(u.h) ? u.h / 100 : NaN, mode: mode || 'free' };
  if (Number.isInteger(u.i)) { raw.lift = u.i; raw.down = u.d === 1; raw.share = Number.isFinite(u.o) ? u.o / 100 : 0; }
  if (typeof u.a === 'string') { raw.time = u.a; raw.timeMode = u.tr === 1 ? 'random' : u.a; }
  if (typeof u.b === 'string') { raw.weather = u.b; raw.weatherMode = u.wr === 1 ? 'random' : u.b; }
  if (Number.isFinite(u.q)) raw.hour = u.q / 10;
  if (u.c === 1) raw.cam = 'fp';
  if (u.f === 1) raw.goofy = true;
  if (ski) raw.ski = ski;
  if (Array.isArray(u.n)) raw.nav = { k: u.n[0], id: u.n[1], x: u.n[2], z: u.n[3], n: u.n[4] };
  if (Array.isArray(u.s)) raw.st = { d: u.s[0], v: u.s[1], l: u.s[2], top: Number.isFinite(u.s[3]) ? u.s[3] / 10 : 0, off: u.s[4], tm: u.s[5] };
  raw.place = u.p; raw.ln = u.e;
  if (u.w === 1) raw.was = 'run';
  if (u.l === 1) raw.mp = true;
  return cleanSnapshot(raw, now);
}

/** The cloud field `u`: { <rid>: packed } for every saved resort; when it is too big (budget = max bytes of JSON) the oldest slots go first. */
export function packResumeMap(map, budget = 4200) {
  const entries = Object.entries(cleanResumeMap(map)).sort((a, b) => b[1].t - a[1].t);
  const out = {};
  for (const [rid, s] of entries) {
    const u = packResume(s);
    if (!u) continue;
    delete u.r;
    out[rid] = u;
    if (JSON.stringify(out).length > budget) { delete out[rid]; break; }
  }
  return Object.keys(out).length ? out : null;
}
export function unpackResumeMap(u, skiType = null, now = Date.now()) {
  const out = {};
  if (!isRecord(u)) return out;
  for (const [rid, v] of Object.entries(u).slice(0, 16)) {
    if (!RID.test(rid) || !isRecord(v)) continue;
    const s = unpackResume({ ...v, r: rid }, skiType, now);
    if (s) out[rid] = s;
  }
  return out;
}
