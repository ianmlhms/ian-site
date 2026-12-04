/* Surf Spot language helper: Luxembourgish (default) or English, from /lang.js (window.SiteLang) or the hub's window.__pbLang. */
export const lang = () => {
  // no window in the headless tools (scripts/surf/sim.mjs, tube-test.mjs import scoring.js): Luxembourgish
  if (typeof window === 'undefined') return 'lb';
  const l = window.SiteLang ? window.SiteLang.get() : window.__pbLang;
  return l === 'en' ? 'en' : 'lb';
};
export const isEn = () => lang() === 'en';
export const pick = (lb, en) => (isEn() ? en : lb);
/** a decimal number in the active language (comma in Luxembourgish, point in English) */
export const dec = (n, digits = 1) => (isEn() ? n.toFixed(digits) : n.toFixed(digits).replace('.', ','));
/** a whole number with thousands separators */
export const num = (n) => Math.round(n).toLocaleString(isEn() ? 'en-US' : 'de-LU');
export const onLang = (fn) => {
  if (window.SiteLang) return window.SiteLang.onChange(fn);
  window.addEventListener('message', (e) => { if (e.data && e.data.__pbLang !== undefined) fn(lang()); });
  return () => {};
};
