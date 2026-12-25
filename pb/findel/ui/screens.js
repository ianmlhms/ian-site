// Title, day start, pause, settings, credits, practice and landing result. Each returns HTML; buttons carry data-a (handled in index.js).
import { esc, clockText, flaps, numberText, moneyText } from './dom.js';
import { icon } from './icons.js';
import { cityName, has } from '../i18n/index.js';
import { CHALLENGES, CHALLENGE_BY_ID, isUnlocked } from '../fly/challenges.js';
import { activitiesPanel } from './extras.js';
import { jobRows, deviceWay, JOB_ICON } from './day.js';

export const AIRLINE_NAMES = {
  gutland: 'Gutland Air', eislek: 'Éislek Wings', minett: 'Minett Jet', musel: 'Musel Airways',
  kueb: 'Kueb Cargo', nordpol: 'Nordpol', sonn: 'Sonnefligger', grouss: 'Grouss Fracht',
};
export const WEATHER_ICON = { random: 'dice', sun: 'sun', clouds: 'clouds', rain: 'rain', fog: 'fog', snow: 'snowing', storm: 'storm' };
export const TIME_ICON = { random: 'dice', morning: 'sun', noon: 'sun', evening: 'sun', night: 'moon' };
export const PRACTICE = { type: ['prop', 'narrow', 'wide', 'jumbo'], difficulty: ['easy', 'real'], view: ['cockpit', 'chase'] };
const OSM = 'Map data © OpenStreetMap contributors';

export const button = (action, label, { cls = '', ico, icoCls = '', data = '', pressed } = {}) =>
  `<button type="button" class="fi-b ${cls}" data-a="${action}" ${data}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${ico ? icon(ico, icoCls) : ''}<span>${esc(label)}</span></button>`;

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
      ${button('newNo', t('title.newNo'), { cls: 'primary', ico: 'arrow', icoCls: 'flip' })}${button('newYes', t('title.newYes'), { cls: 'danger' })}</div></div>`;
  }
  const best = d.best > 0 ? t('title.best', { n: numberText(d.best) }) : '';
  return `<div class="fi-title">
    <div class="fi-board">
      <div class="fi-board-head">${icon('takeoff')}<span>${esc(t('title.boards'))}</span><span>LUX</span><span>${esc(t('title.gate'))}</span></div>
      <h1 id="fi-screen-title" aria-label="Findel">${flaps('FINDEL', 'big')}</h1>
      <p>${esc(t('app.sub'))}</p>
    </div>
    <div class="fi-menu">
      ${ticketButton('start', '', t(d.hasSave ? 'title.continue' : 'title.start'), [d.hasSave ? t('title.day', { n: d.day ?? 1 }) : '', best].filter(Boolean).join(' · '), 'takeoff', 'primary')}
      ${ticketButton('week', '', t('title.week'), t('title.weekInfo'), 'star', '')}
      ${ticketButton('practiceMenu', '', t('title.practice'), '', 'joystick', '')}
    </div>
    <div class="fi-foot">
      ${button('open', t('log.title'), { cls: 'quiet', ico: 'book', data: 'data-v="logbook"' })}
      ${button('open', t('common.settings'), { cls: 'quiet', ico: 'gear', data: 'data-v="settings"' })}
      ${button('open', t('common.credits'), { cls: 'quiet', ico: 'plane', data: 'data-v="credits"' })}
      ${d.hasSave ? button('newAsk', t('title.new'), { cls: 'quiet' }) : ''}
    </div>
  </div>`;
}

const flightRow = (t, lang, { f, way, at }) => `<li data-airline="${esc(f.airline)}" data-way="${way}"${f.special ? ' data-special="true"' : ''}><time>${clockText(at)}</time><i>${icon(way === 'arr' ? 'land' : 'takeoff')}<span>${esc(t(`day.${way}`))}</span></i><b>${f.special ? `<span class="fi-sp">${icon('star')}</span>` : ''}${esc(f.flight)}</b>
  <span>${esc(cityName(lang, way === 'arr' ? f.from : f.to))}</span><small>${esc(AIRLINE_NAMES[f.airline] ?? '')}</small></li>`;

export function formatThemeTitle(t, theme) {
  if (!theme?.id) return '';
  const vars = theme.params?.airline ? { ...theme.params, airline: AIRLINE_NAMES[theme.params.airline] ?? theme.params.airline } : theme.params;
  return has(`theme.${theme.id}`) ? t(`theme.${theme.id}`, vars) : theme.id;
}

export function formatThemeBonus(t, bonus) {
  if (!bonus?.kind) return '';
  const vars = bonus.airline ? { ...bonus, airline: AIRLINE_NAMES[bonus.airline] ?? bonus.airline } : bonus;
  return has(`theme.bonus.${bonus.kind}`) ? t(`theme.bonus.${bonus.kind}`, vars) : bonus.kind;
}

export function daystart({ t, lang }, d = {}) {
  // One row per landing and per take-off, so the list and the two numbers above it are the same thing.
  const moves = (d.flights ?? []).flatMap(f => ['arr', 'dep'].filter(way => f[way] != null).map(way => ({ f, way, at: f[way] }))).sort((a, b) => a.at - b.at);
  const dayName = d.week ? t('title.week') : t('day.head', { n: d.day ?? 1 });
  const arrivals = moves.filter(m => m.way === 'arr').length, departures = moves.length - arrivals;
  const weather = d.forecast?.weather ?? 'sun', time = TIME_ICON[d.forecast?.time] && d.forecast.time !== 'random' ? d.forecast.time : 'morning';      // every day opens in the morning
  const airline = d.newAirline;
  const weekInfo = d.week && d.weekInfo ? d.weekInfo : null;
  const weekBanner = weekInfo
    ? `<div class="fi-day-banner fi-day-week">${icon('star')}<div><small>${esc(t('title.week'))} · ${esc(t('week.runway', { dir: weekInfo.dir }))}</small><b>${esc(has(`week.${weekInfo.id}`) ? t(`week.${weekInfo.id}`) : weekInfo.id)}</b></div></div>`
    : '';
  const themeBanner = d.theme
    ? `<div class="fi-day-banner fi-day-theme">${icon('lights')}<div><small>${esc(t('theme.label'))}</small><b>${esc(formatThemeTitle(t, d.theme))}</b><span>${esc(t('theme.bonusLine', { goal: formatThemeBonus(t, d.theme.bonus), money: moneyText(d.theme.bonus?.money ?? 0), points: numberText(d.theme.bonus?.points ?? 0) }))}</span></div></div>`
    : '';
  const endlessBanner = d.endless
    ? `<div class="fi-day-banner fi-day-endless">${icon('trophy')}<div><small>${esc(t('endless.title', { level: d.endless.level }))}</small><b>${esc(t(`endless.target.${d.endless.kind}`, d.endless.params))}</b><span>${esc(t('theme.reward', { money: moneyText(d.endless.money ?? 0), points: numberText(d.endless.points ?? 0) }))}</span></div></div>`
    : '';
  const main = `<div class="fi-pass-head"><span>LUX</span>${icon('plane')}<span>${esc(dayName)}</span></div>
    <div class="fi-facts">
      <div>${icon(WEATHER_ICON[weather] ?? 'sun')}<small>${esc(t('day.weather'))}</small><b>${esc(t(`weather.${weather}`))}</b></div>
      <div>${icon(TIME_ICON[time] ?? 'sun')}<small>${esc(t('day.time'))}</small><b>${esc(t(`time.${time}`))}</b></div>
      <div>${icon('land')}<small>${esc(t('day.arrivals'))}</small><b>${arrivals}</b></div>
      <div>${icon('takeoff')}<small>${esc(t('day.departures'))}</small><b>${departures}</b></div>
    </div>`;
  return `<div class="fi-sheet fi-narrow fi-day">
    <button type="button" class="fi-btn fi-day-back" data-a="back" aria-label="${esc(t('common.back'))}">${icon('arrow', 'flip')}</button>
    <h2 id="fi-screen-title" class="fi-sr">${esc(dayName)}</h2>
    ${ticket(main, '<span class="fi-barcode"></span>', 'pass')}
    ${weekBanner}${themeBanner}${endlessBanner}
    ${airline ? `<div class="fi-newair" data-airline="${esc(airline)}">${icon('contract')}<div><small>${esc(t('day.new'))}</small><b>${esc(AIRLINE_NAMES[airline] ?? airline)}</b></div></div>` : ''}
    ${moves.length ? `<div class="fi-board small"><div class="fi-board-head">${icon('clock')}<span>${esc(t('day.flights'))}</span></div><ol class="fi-moves" tabindex="0">${moves.map(m => flightRow(t, lang, m)).join('')}</ol>${moves.length > 4 ? `<small class="fi-moves-more">${esc(t('day.scroll', { n: moves.length }))} ↓</small>` : ''}</div>` : ''}
    <div class="fi-actions">${button('go', t('day.go'), { cls: 'primary big', ico: 'takeoff' })}</div>
  </div>`;
}

export function pause({ t }, d = {}) {
  return `<div class="fi-sheet fi-narrow"><h2 id="fi-screen-title" class="fi-big">${esc(t('pause.title'))}</h2><div class="fi-actions column">
    ${button('resume', t('pause.resume'), { cls: 'primary big', ico: 'play' })}
    ${button('open', t('common.settings'), { ico: 'gear', data: 'data-v="settings"' })}
    ${toggle(t, 'skip', d.skip !== false)}
    ${button('menu', t('pause.quit'), { cls: 'quiet', ico: 'arrow', icoCls: 'flip' })}
    <small class="fi-hint">${esc(t('pause.quitHint'))}</small></div>
    <p class="fi-hint fi-keys">${esc(t('pause.keys'))}</p><p class="fi-hint fi-fingers">${esc(t('pause.touch'))}</p>
    ${Object.keys(JOB_ICON).map(job => `<details class="fi-how"><summary>${icon(JOB_ICON[job])}<span>${esc(t(`hand.${job}`))}</span></summary><ul>${jobRows(t, job, deviceWay())}</ul></details>`).join('')}</div>`;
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
    ${toggle(t, 'sound', d.sound !== false)}${toggle(t, 'music', d.music !== false)}${toggle(t, 'hints', d.hints !== false)}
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

export const medalsRow = (n, t, cls = '') => `<div class="fi-medals${cls ? ` ${cls}` : ''}" role="img" aria-label="${esc(t('challenge.medals', { n }))}">${[0, 1, 2].map(i =>
  `<span class="${i < n ? 'on' : ''}" data-tier="${i + 1}" style="--i:${i}">${icon('medal')}</span>`).join('')}</div>`;

export function practice({ t }, d = {}) {
  const tab = d.tab === 'activities' ? 'activities' : 'landings';
  const pick = { type: 'narrow', difficulty: 'easy', view: 'chase', ghost: false, ...d };
  const medals = d.medals && typeof d.medals === 'object' ? d.medals : {};
  const totalMedals = CHALLENGES.reduce((sum, ch) => sum + Math.max(0, Math.min(3, Math.floor(Number(medals[ch.id]) || 0))), 0);
  const group = (key, labelKey, label) => `<div class="fi-seg" role="group" aria-label="${esc(t(labelKey))}"><h3>${esc(t(labelKey))}</h3><div>${PRACTICE[key].map(v =>
    button('pick', t(label(v)), { cls: 'seg', data: `data-k="${key}" data-v="${v}"`, pressed: pick[key] === v })).join('')}</div></div>`;

  const cards = CHALLENGES.map(ch => {
    const open = isUnlocked(ch, medals);
    const got = Math.max(0, Math.min(3, Math.floor(Number(medals[ch.id]) || 0)));
    const reqName = ch.requires ? t(CHALLENGE_BY_ID[ch.requires].titleKey) : '';
    const num = String(ch.order).padStart(2, '0');
    const meta = `<div class="fi-ch-tags"><span class="fi-ch-tag">${esc(t(`type.${ch.start.type}`))}</span><span class="fi-ch-tag">${esc(t(`practice.${ch.start.difficulty}`))}</span>${ch.runs > 1 ? `<span class="fi-ch-tag">${esc(t('challenge.runs', { n: ch.runs }))}</span>` : ''}</div>`;
    const body = `<div class="fi-ch-top"><span class="fi-ch-num">${num}</span><b>${esc(t(ch.titleKey))}</b>${medalsRow(got, t)}</div>
      <p class="fi-ch-text">${esc(t(ch.textKey))}</p>${meta}`;
    if (!open) {
      return `<li class="fi-ch-item"><div class="fi-ch-card" data-locked="true" aria-disabled="true">${body}<div class="fi-ch-lock">${icon('lock')}<span>${esc(t('challenge.locked', { name: reqName }))}</span></div></div></li>`;
    }
    return `<li class="fi-ch-item"><button type="button" class="fi-ch-card" data-a="challenge" data-id="${esc(ch.id)}" data-medals="${got}">${body}</button></li>`;
  }).join('');

  const tabsHtml = `<div class="fi-tabs fi-pr-tabs" role="tablist" aria-label="${esc(t('practice.title'))}">
    <button type="button" role="tab" data-a="practiceTab" data-v="landings" aria-selected="${tab === 'landings'}" tabindex="${tab === 'landings' ? '0' : '-1'}">${icon('joystick')}<span>${esc(t('practice.tab.landings'))}</span></button>
    <button type="button" role="tab" data-a="practiceTab" data-v="activities" aria-selected="${tab === 'activities'}" tabindex="${tab === 'activities' ? '0' : '-1'}">${icon('star')}<span>${esc(t('practice.tab.activities'))}</span></button>
  </div>`;

  const landingsBody = `<section class="fi-panel" aria-labelledby="fi-pr-free">
      <div class="fi-panel-head"><span class="fi-panel-ico">${icon('joystick')}</span><div><h3 id="fi-pr-free">${esc(t('practice.free'))}</h3></div></div>
      ${group('type', 'practice.plane', v => `type.${v}`)}${group('difficulty', 'practice.level', v => `practice.${v}`)}${group('view', 'practice.view', v => `practice.${v}`)}
      <div class="fi-ghost-row">
        <div><span class="fi-ghost-title">${icon('ghost')}<b>${esc(t('practice.ghost'))}</b></span><small>${esc(t('practice.ghostHint'))}</small></div>
        ${button('toggleGhost', t(pick.ghost ? 'set.on' : 'set.off'), { cls: 'seg fi-ghost-btn', pressed: Boolean(pick.ghost) })}
      </div>
      <div class="fi-actions">${button('practiceGo', t('practice.go'), { cls: 'primary big', ico: 'joystick' })}</div>
    </section>
    <section class="fi-panel fi-ch-panel" aria-labelledby="fi-pr-ch">
      <div class="fi-panel-head">
        <span class="fi-panel-ico">${icon('medal')}</span>
        <div><h3 id="fi-pr-ch">${esc(t('practice.challenges'))}</h3><small>${esc(t('practice.challengesSub', { n: totalMedals, max: CHALLENGES.length * 3 }))}</small></div>
      </div>
      <ol class="fi-challenges">${cards}</ol>
    </section>`;

  return `<div class="fi-sheet fi-wide fi-practice">
    ${head(t, t('practice.title'))}
    ${tabsHtml}
    ${tab === 'activities' ? activitiesPanel({ t }, d) : landingsBody}
  </div>`;
}

export function challengeResult({ t }, d = {}) {
  const ch = d.challenge ?? CHALLENGES[0];
  const ev = d.evaluation ?? { passed: false, medals: 0 };
  const r = d.result ?? {};
  const passed = Boolean(ev.passed && ev.medals > 0);
  const around = r.landed === false;
  const fact = (key, value) => `<div><small>${esc(t(key))}</small><b>${esc(value)}</b></div>`;
  const legs = ch.runs > 1 && Array.isArray(d.results) && d.results.length
    ? `<ul class="fi-ch-legs">${d.results.map((leg, i) => `<li><span>${esc(t('challenge.leg', { a: i + 1, b: ch.runs }))}</span><b>${leg.landed === false ? esc(t('landing.around')) : `${leg.stars ?? 0} / 3 ★`}</b></li>`).join('')}</ul>`
    : '';
  const main = around
    ? `${legs}<p>${esc(t('landing.aroundText'))}</p>`
    : `${legs}<div class="fi-facts plain">
        ${fact('landing.vs', `${Math.abs(r.vs ?? 0).toFixed(1)} m/s`)}${fact('landing.offset', `${Math.abs(r.offset ?? 0).toFixed(1)} m`)}
        ${fact('landing.dist', `${Math.round(r.dist ?? 0)} m`)}${fact('landing.bounce', t(r.bounce ? 'landing.yes' : 'landing.no'))}
      </div>`;
  const medalLabel = ev.medals >= 1 && ev.medals <= 3 ? t(`challenge.medal${ev.medals}`) : '';
  return `<div class="fi-sheet fi-narrow fi-result fi-ch-result">
    <header class="fi-head">
      <button type="button" class="fi-btn" data-a="challengeBack" aria-label="${esc(t('common.back'))}">${icon('arrow', 'flip')}</button>
      <div><small>${esc(t('practice.challenges'))}</small><h2 id="fi-screen-title">${esc(t(ch.titleKey))}</h2></div>
    </header>
    <p class="fi-praise">${esc(t(passed ? 'challenge.pass' : 'challenge.fail'))}</p>
    ${medalsRow(ev.medals, t, 'big')}
    ${medalLabel ? `<p class="fi-medal-tag" data-tier="${ev.medals}">${icon('medal')}<span>${esc(medalLabel)}</span>${d.newBest ? ` · ${esc(t('challenge.newBest'))}` : ''}</p>` : ''}
    ${ticket(main, icon(passed ? 'medal' : around ? 'takeoff' : 'land'), 'pass')}
    ${!around && !passed ? `<p class="fi-hint">${esc(t('challenge.failText'))}</p>` : ''}
    <div class="fi-actions">
      ${d.nextChallenge ? button('challenge', t('challenge.next'), { cls: 'primary big', ico: 'takeoff', data: `data-id="${esc(d.nextChallenge.id)}"` }) : ''}
      ${button('challenge', t('challenge.again'), { cls: d.nextChallenge ? '' : 'primary big', ico: 'joystick', data: `data-id="${esc(ch.id)}"` })}
      ${button('challengeBack', t('challenge.list'), { cls: 'quiet', ico: 'arrow', icoCls: 'flip' })}
    </div>
  </div>`;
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
