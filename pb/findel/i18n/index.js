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

// the sim writes city names in Luxembourgish
const CITY_EN = { 'Lëtzebuerg': 'Luxembourg', 'Paräis': 'Paris', 'München': 'Munich', 'Genf': 'Geneva', 'Zürich': 'Zurich', 'Wien': 'Vienna', 'Kopenhagen': 'Copenhagen',
  'Prag': 'Prague', 'Lissabon': 'Lisbon', 'Mailand': 'Milan', 'Teneriffa': 'Tenerife', 'Kreta': 'Crete', 'Roum': 'Rome', 'Athen': 'Athens',
  'Warschau': 'Warsaw', 'Venedeg': 'Venice', 'Zypern': 'Cyprus', 'Neapel': 'Naples', 'Florenz': 'Florence', 'Rhodos': 'Rhodes', 'Göteborg': 'Gothenburg', 'Sevilla': 'Seville' };
export const cityName = (lang, city) => (lang === 'en' ? CITY_EN[city] ?? city : city);
