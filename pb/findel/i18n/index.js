import lb from './lb.js';
import en from './en.js';

export const TEXTS = { lb, en };
export const LANGS = ['lb', 'en'];

/** Missing en -> lb; an unknown key returns the key (visible, never blank). */
export function translate(lang, key, vars) {
  const text = TEXTS[lang]?.[key] ?? lb[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m)) : text;
}
export const has = key => key in lb;
