/* Translator helper for Findel extra activities. Default language is Luxembourgish ('lb'). */
import lb from './lb.js';
import en from './en.js';

export const EXTRA_TEXTS = { lb, en };

export function makeExtraT(lang = 'lb') {
  const dict = lang === 'en' ? en : lb;
  return (key, vars) => {
    let out = dict[key] ?? lb[key] ?? en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
    }
    return out;
  };
}

export function resolveT(t, lang = 'lb') {
  const fallback = makeExtraT(lang);
  if (typeof t !== 'function') return fallback;
  return (key, vars) => {
    const res = t(key, vars);
    return res && res !== key ? res : fallback(key, vars);
  };
}
