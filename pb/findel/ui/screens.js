// Title, day start, pause, settings, credits, practice and landing result. Each returns HTML; buttons carry data-a (handled in index.js).
import { esc, clockText, flaps, numberText } from './dom.js';
import { icon } from './icons.js';
import { cityName } from '../i18n/index.js';

export const AIRLINE_NAMES = {
  gutland: 'Gutland Air', eislek: 'Éislek Wings', minett: 'Minett Jet', musel: 'Musel Airways',
  kueb: 'Kueb Cargo', nordpol: 'Nordpol', sonn: 'Sonnefligger', grouss: 'Grouss Fracht',
};
export const WEATHER_ICON = { random: 'dice', sun: 'sun', clouds: 'clouds', rain: 'rain', fog: 'fog', snow: 'snowing', storm: 'storm' };
export const TIME_ICON = { random: 'dice', morning: 'sun', noon: 'sun', evening: 'sun', night: 'moon' };
export const PRACTICE = { type: ['prop', 'narrow', 'wide', 'jumbo'], difficulty: ['easy', 'real'], view: ['cockpit', 'chase'] };
const OSM = 'Map data © OpenStreetMap contributors';

export const button = (action, label, { cls = '', ico, data = '', pressed } = {}) =>
  `<button type="button" class="fi-b ${cls}" data-a="${action}" ${data}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${ico ? icon(ico) : ''}<span>${esc(label)}</span></button>`;

/** A boarding pass: main part, perforation, stub. */
export const ticket = (main, stub, cls = '', attrs = '') =>
  `<div class="fi-ticket ${cls}" ${attrs}><div class="fi-t-main">${main}</div><div class="fi-t-stub" aria-hidden="true">${stub}</div></div>`;

export const head = (t, title, { back = true, kicker = '' } = {}) => `<header class="fi-head">
  ${back ? `<button type="button" class="fi-btn" data-a="back" aria-label="${esc(t('common.back'))}">${icon('arrow', 'flip')}</button>` : ''}
  <div>${kicker ? `<small>${esc(kicker)}</small>` : ''}<h2 id="fi-screen-title">${esc(title)}</h2></div></header>`;

function ticketButton(action, data, title, sub, ico, cls) {
  return `<button type="button" class="fi-ticket fi-t-btn ${cls}" data-a="${action}" ${data}>
    <span class="fi-t-main"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    <span class="fi-t-stub">${icon(ico)}</span></button>`;
}

export function title({ t }, d = {}) {
  if (d.askNew) {
    return `<div class="fi-sheet fi-narrow"><h2 id="fi-screen-title">${esc(t('title.newAsk'))}</h2><div class="fi-actions">
      ${button('newNo', t('title.newNo'), { cls: 'primary', ico: 'arrow' })}${button('newYes', t('title.newYes'), { cls: 'danger' })}</div></div>`;
  }
  const best = d.best > 0 ? t('title.best', { n: numberText(d.best) }) : '';
  return `<div class="fi-title">
    <div class="fi-board">
      <div class="fi-board-head">${icon('takeoff')}<span>${esc(t('title.boards'))}</span><span>LUX</span><span>${esc(t('title.gate'))}</span></div>
      <h1 id="fi-screen-title" aria-label="Findel">${flaps('FINDEL', 'big')}</h1>
      <p>${esc(t('app.sub'))}</p>
    </div>
    <div class="fi-menu">
      ${ticketButton('start', '', t(d.hasSave ? 'title.continue' : 'title.start'), d.hasSave ? t('title.day', { n: d.day ?? 1 }) : '', 'takeoff', 'primary')}
      ${ticketButton('week', '', t('title.week'), t('title.weekInfo'), 'star', '')}
      ${ticketButton('practiceMenu', '', t('title.practice'), best, 'joystick', '')}
    </div>
    <div class="fi-foot">
      ${button('open', t('log.title'), { cls: 'quiet', ico: 'book', data: 'data-v="logbook"' })}
      ${button('open', t('common.settings'), { cls: 'quiet', ico: 'gear', data: 'data-v="settings"' })}
      ${button('open', t('common.credits'), { cls: 'quiet', ico: 'plane', data: 'data-v="credits"' })}
      ${d.hasSave ? button('newAsk', t('title.new'), { cls: 'quiet' }) : ''}
    </div>
  </div>`;
}

const flightRow = (lang, f) => `<li data-airline="${esc(f.airline)}"><time>${clockText(f.arr ?? f.dep)}</time><b>${esc(f.flight)}</b>
  <span>${esc(cityName(lang, f.arr != null ? f.from : f.to))}</span><small>${esc(AIRLINE_NAMES[f.airline] ?? '')}</small></li>`;

export function daystart({ t, lang }, d = {}) {
  const flights = [...(d.flights ?? [])].sort((a, b) => (a.arr ?? a.dep) - (b.arr ?? b.dep));
  const dayName = d.week ? t('title.week') : t('day.head', { n: d.day ?? 1 });
  const arrivals = flights.filter(f => f.arr != null), departures = flights.filter(f => f.dep != null);
  const weather = d.forecast?.weather ?? 'sun', time = TIME_ICON[d.forecast?.time] && d.forecast.time !== 'random' ? d.forecast.time : 'morning';      // every day opens in the morning
  const airline = d.newAirline;
  const main = `<div class="fi-pass-head"><span>LUX</span>${icon('plane')}<span>${esc(dayName)}</span></div>
    <div class="fi-facts">
      <div>${icon(WEATHER_ICON[weather] ?? 'sun')}<small>${esc(t('day.weather'))}</small><b>${esc(t(`weather.${weather}`))}</b></div>
      <div>${icon(TIME_ICON[time] ?? 'sun')}<small>${esc(t('day.time'))}</small><b>${esc(t(`time.${time}`))}</b></div>
      <div>${icon('land')}<small>${esc(t('day.arrivals'))}</small><b>${arrivals.length}</b></div>
      <div>${icon('takeoff')}<small>${esc(t('day.departures'))}</small><b>${departures.length}</b></div>
    </div>`;
  return `<div class="fi-sheet fi-narrow fi-day">
    <h2 id="fi-screen-title" class="fi-sr">${esc(dayName)}</h2>
    ${ticket(main, '<span class="fi-barcode"></span>', 'pass')}
    ${airline ? `<div class="fi-newair" data-airline="${esc(airline)}">${icon('contract')}<div><small>${esc(t('day.new'))}</small><b>${esc(AIRLINE_NAMES[airline] ?? airline)}</b></div></div>` : ''}
    ${flights.length ? `<div class="fi-board small"><div class="fi-board-head">${icon('clock')}<span>${esc(t('day.flights'))}</span></div><ol>${flights.slice(0, 5).map(f => flightRow(lang, f)).join('')}</ol></div>` : ''}
    <div class="fi-actions">${button('go', t('day.go'), { cls: 'primary big', ico: 'takeoff' })}</div>
  </div>`;
}

export function pause({ t }) {
  return `<div class="fi-sheet fi-narrow"><h2 id="fi-screen-title" class="fi-big">${esc(t('pause.title'))}</h2><div class="fi-actions column">
    ${button('resume', t('pause.resume'), { cls: 'primary big', ico: 'play' })}
    ${button('open', t('common.settings'), { ico: 'gear', data: 'data-v="settings"' })}
    ${button('menu', t('pause.quit'), { cls: 'quiet', ico: 'arrow' })}
    <small class="fi-hint">${esc(t('pause.quitHint'))}</small></div></div>`;
}

/** a row of choices for one setting */
function segment(t, key, values, current, labelKey, iconFor) {
  return `<div class="fi-seg" role="group" aria-label="${esc(t(`set.${key}`))}"><h3>${esc(t(`set.${key}`))}</h3><div>${values.map(v =>
    button('set', labelKey(v), { cls: 'seg', ico: iconFor?.(v), data: `data-k="${key}" data-v="${v}"`, pressed: current === v })).join('')}</div></div>`;
}
const toggle = (t, key, on) => segment(t, key, ['on', 'off'], on ? 'on' : 'off', v => t(`set.${v}`));

export function settings({ t, lang }, d = {}) {
  return `<div class="fi-sheet">${head(t, t('common.settings'))}
    ${segment(t, 'lang', ['lb', 'en'], lang, v => (v === 'lb' ? 'Lëtzebuergesch' : 'English'))}
    ${toggle(t, 'sound', d.sound !== false)}${toggle(t, 'music', d.music !== false)}
    ${segment(t, 'quality', ['auto', 'low', 'medium', 'high'], d.quality ?? 'auto', v => t(`quality.${v}`))}
    ${segment(t, 'weather', Object.keys(WEATHER_ICON), d.weather ?? 'random', v => t(`weather.${v}`), v => WEATHER_ICON[v])}
    ${segment(t, 'time', Object.keys(TIME_ICON), d.time ?? 'random', v => t(`time.${v}`), v => TIME_ICON[v])}
    <p class="fi-hint">${esc(t('set.free'))}</p></div>`;
}

export function credits({ t }) {
  return `<div class="fi-sheet fi-narrow">${head(t, t('common.credits'))}
    <p>${esc(t('credits.text'))}</p><p>${esc(t('credits.sound'))}</p>
    <p class="fi-osm">${esc(t('credits.map'))} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${OSM}</a></p></div>`;
}

export function practice({ t }, d = {}) {
  const pick = { type: 'narrow', difficulty: 'easy', view: 'chase', ...d };
  const group = (key, labelKey, label) => `<div class="fi-seg" role="group" aria-label="${esc(t(labelKey))}"><h3>${esc(t(labelKey))}</h3><div>${PRACTICE[key].map(v =>
    button('pick', t(label(v)), { cls: 'seg', data: `data-k="${key}" data-v="${v}"`, pressed: pick[key] === v })).join('')}</div></div>`;
  return `<div class="fi-sheet fi-narrow">${head(t, t('practice.title'))}
    ${group('type', 'practice.plane', v => `type.${v}`)}${group('difficulty', 'practice.level', v => `practice.${v}`)}${group('view', 'practice.view', v => `practice.${v}`)}
    <div class="fi-actions">${button('practiceGo', t('practice.go'), { cls: 'primary big', ico: 'joystick' })}</div></div>`;
}

export const stars = (n, t) => `<div class="fi-stars" role="img" aria-label="${esc(t('report.stars', { n }))}">${[0, 1, 2].map(i =>
  `<span class="${i < n ? 'on' : ''}" style="--i:${i}">${icon('star')}</span>`).join('')}</div>`;

const HARD_VS = 3;      // m/s: above this the touchdown reads as hard
export function landing({ t }, d = {}) {
  const r = d.result ?? {};
  const around = r.landed === false;
  const heading = around ? 'landing.around' : r.stars >= 3 ? 'landing.perfect' : Math.abs(r.vs ?? 0) > HARD_VS || r.stars === 0 ? 'landing.hard' : 'landing.good';
  const fact = (key, value) => `<div><small>${esc(t(key))}</small><b>${esc(value)}</b></div>`;
  const main = around ? `<p>${esc(t('landing.aroundText'))}</p>` : `<div class="fi-facts plain">
    ${fact('landing.vs', `${Math.abs(r.vs ?? 0).toFixed(1)} m/s`)}${fact('landing.offset', `${Math.abs(r.offset ?? 0).toFixed(1)} m`)}
    ${fact('landing.dist', `${Math.round(r.dist ?? 0)} m`)}${fact('landing.bounce', t(r.bounce ? 'landing.yes' : 'landing.no'))}</div>`;
  return `<div class="fi-sheet fi-narrow fi-result"><h2 id="fi-screen-title" class="fi-big">${esc(t(heading))}</h2>${around ? '' : stars(r.stars ?? 0, t)}
    ${ticket(main, icon(around ? 'takeoff' : 'land'), 'pass')}
    <div class="fi-actions">${button('landed', t('landing.ok'), { cls: 'primary big', ico: 'play' })}</div></div>`;
}
