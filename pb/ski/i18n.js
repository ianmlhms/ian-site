/* Ski Alpen texts (English release, 3 Dec 2026).
 * Luxembourgish is the SOURCE and the key: write `t('Zréck')` where the game shows text, and add `'Zréck': 'Back'` to the English table of the
 * area (pb/ski/i18n/<area>.js, all gathered by i18n/index.js). No English entry -> the Luxembourgish text shows (never blank).
 *   t('Noch {n} m', { n: 120 })      {name} placeholders are replaced in both languages; the key keeps them: 'Noch {n} m': '{n} m to go'
 *   labels({ sun: 'Sonn' })          an object whose values are read through t() each time (for exported label tables built at import time)
 *   onLang(fn)                       fn(lang) after every switch (the English tables are loaded before it is called)
 *   locale()                         'en-GB' | 'de-LU' for toLocaleString / Intl
 * The language comes from lang.js (window.SiteLang; inside the arcade the hub's window.__pbLang). English tables are only downloaded in English. */
const wanted = () => {
  const l = window.SiteLang ? window.SiteLang.get() : window.__pbLang;
  return l === 'en' ? 'en' : 'lb';
};
let current = wanted();
let EN = {};
const subs = new Set();
const loadEn = () => import('./i18n/index.js').then((m) => { EN = m.default; }, (error) => { console.warn('[ski] English texts failed to load', error); });
if (current === 'en') await loadEn();                 // top-level await: every module that imports this one starts with the table in place

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

/** The text for the active language. `lb` is the Luxembourgish original (also the key). */
export function t(lb, vars) {
  return fill(current === 'en' ? (EN[lb] ?? lb) : lb, vars);
}
export const lang = () => current;
export const locale = () => (current === 'en' ? 'en-GB' : 'de-LU');

/** An object whose properties read through t() every time: `export const NAMES = labels({ a: 'Moies' })`. */
export function labels(src) {
  const o = {};
  for (const k of Object.keys(src)) Object.defineProperty(o, k, { get: () => t(src[k]), enumerable: true });
  return o;
}

export function onLang(fn) { subs.add(fn); return () => subs.delete(fn); }

async function change(next) {
  next = next === 'en' ? 'en' : 'lb';
  if (next === current) return;
  if (next === 'en' && !Object.keys(EN).length) await loadEn();
  current = next;
  document.documentElement.lang = next;
  for (const fn of [...subs]) { try { fn(next); } catch (error) { console.warn('[ski] language listener failed', error); } }
}
if (window.SiteLang) window.SiteLang.onChange(change);
else window.addEventListener('message', (e) => { if (e.data && e.data.__pbLang) change(e.data.__pbLang); });
