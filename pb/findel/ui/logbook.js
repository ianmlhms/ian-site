// Logbook screen ("Logbuch" / "Logbook"): records, hand landings with best touchdown, aircraft types seen,
// airlines, destinations flown to, and a generic achievement grid supporting any list of achievement ids.
import { esc, moneyText, numberText } from './dom.js';
import { icon } from './icons.js';
import { head, AIRLINE_NAMES, stars, ticket } from './screens.js';
import { cityName, has } from '../i18n/index.js';
import { GOALS } from '../sim/goals.js';
import { KNOWN_TYPES, SPECIAL_TYPES, KNOWN_AIRLINES, validateLogbook } from './logbook-data.js';

export const GOAL_ICON = Object.freeze({
  firstDay: 'clock', threeStars: 'star', onTime100: 'clock', noGoAround: 'plane', happyDay: 'smile',
  score4000: 'trophy', score6000: 'trophy',
  chain10: 'chain', chain25: 'chain', chain40: 'chain', events3: 'check', eventsClean: 'check',
  flyFirst: 'joystick', flyPerfect: 'joystick', flyThree: 'joystick', fly10: 'joystick',
  tier2: 'star', tier3: 'star', tier4: 'star', tier5: 'star', tier6: 'star', repMax: 'star',
  firstBuy: 'coin', staffAll: 'staff', airlinesAll: 'contract', looksAll: 'looks',
  flights50: 'plane', flights250: 'plane', pax10000: 'person', cargo200: 'bags', specialVisit: 'star',
});

function humanizeId(id) {
  return String(id).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export function goalIcon(id, custom) {
  if (custom) return custom;
  if (Object.hasOwn(GOAL_ICON, id)) return GOAL_ICON[id];
  const s = String(id).toLowerCase();
  if (s.includes('landing') || s.includes('touch') || s.includes('fly') || s.includes('butter')) return 'joystick';
  if (s.includes('tier') || s.includes('rep') || s.includes('perfect') || s.includes('star')) return 'star';
  if (s.includes('streak') || s.includes('chain')) return 'chain';
  if (s.includes('pax') || s.includes('happy')) return 'smile';
  if (s.includes('cargo') || s.includes('freight') || s.includes('tons')) return 'bags';
  if (s.includes('airline')) return 'contract';
  if (s.includes('dest') || s.includes('place') || s.includes('city') || s.includes('world')) return 'globe';
  if (s.includes('staff')) return 'staff';
  if (s.includes('time') || s.includes('day') || s.includes('week')) return 'clock';
  if (s.includes('flight') || s.includes('type') || s.includes('sky') || s.includes('goaround')) return 'plane';
  return 'trophy';
}

/** Normalize any goal list (strings or `{ id, icon?, progress?, target?, done? }` objects) plus any extra unlocked ids. */
function resolveGoals(goalList, unlockedSet) {
  const source = Array.isArray(goalList) && goalList.length ? goalList : GOALS;
  const entries = [];
  const seen = new Set();
  for (const item of source) {
    const id = typeof item === 'string' ? item : item?.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const done = unlockedSet.has(id) || (typeof item === 'object' && (item.done === true || item.unlocked === true));
    entries.push({
      id,
      done,
      icon: typeof item === 'object' ? item.icon : null,
      progress: typeof item === 'object' && Number.isFinite(item.progress) ? item.progress : null,
      target: typeof item === 'object' && Number.isFinite(item.target) && item.target > 0 ? item.target : null,
    });
  }
  for (const id of unlockedSet) {
    if (!seen.has(id)) {
      seen.add(id);
      entries.push({ id, done: true, icon: null, progress: null, target: null });
    }
  }
  return entries;
}

function goalCard(t, entry) {
  const titleKey = `goal.${entry.id}.title`;
  const textKey = `goal.${entry.id}.text`;
  const endlessKey = `endless.goal.${entry.id}`;
  const title = has(titleKey) ? t(titleKey) : has(endlessKey) ? t(endlessKey) : humanizeId(entry.id);
  const text = has(textKey) ? t(textKey) : '';
  const hasProgress = !entry.done && entry.progress !== null && entry.target !== null;
  const pct = hasProgress ? Math.max(0, Math.min(1, entry.progress / entry.target)) : 0;
  return `<li class="fi-goal-card" data-done="${entry.done}">
    <span class="fi-goal-badge">${icon(entry.done ? goalIcon(entry.id, entry.icon) : 'lock')}</span>
    <div class="fi-goal-body">
      <b>${esc(title)}</b>
      ${text ? `<small>${esc(text)}</small>` : ''}
      ${hasProgress ? `<span class="fi-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${Math.round(entry.target)}" aria-valuenow="${Math.round(Math.min(entry.target, entry.progress))}" aria-label="${esc(title)}"><i style="transform:scaleX(${pct})"></i><em>${Math.round(entry.progress)}/${Math.round(entry.target)}</em></span>` : ''}
    </div>
    ${entry.done ? `<span class="fi-goal-ok" aria-label="${esc(t('log.unlocked'))}">${icon('check')}</span>` : ''}
  </li>`;
}

export function logbook({ t, lang }, d = {}) {
  const log = validateLogbook(d.logbook);
  const rec = log.rec;
  const seenTypes = new Set(log.types);
  const seenSpecials = new Set(log.specials);
  const seenAirlines = new Set(log.airlines);
  const landedTypes = new Set(log.landings.types);
  const allLandedList = [...KNOWN_TYPES, ...SPECIAL_TYPES].filter(k => landedTypes.has(k));
  const unlocked = new Set(log.goals);
  const goals = resolveGoals(d.goals, unlocked);
  const doneCount = goals.filter(g => g.done).length;

  const stat = (ico, key, value) => `<div class="fi-log-stat">${icon(ico)}<small>${esc(t(key))}</small><b>${esc(value)}</b></div>`;

  const best = log.landings.best;
  const bestCard = best
    ? ticket(
        `<div class="fi-log-best-head"><b>${esc(t('log.bestTouch'))}</b>${best.type ? `<span class="fi-tag">${esc(t(`type.${best.type}`))}</span>` : ''}</div>
         <div class="fi-facts plain">
           <div><small>${esc(t('landing.vs'))}</small><b>${best.vs.toFixed(2)} m/s</b></div>
           <div><small>${esc(t('landing.offset'))}</small><b>${best.offset.toFixed(1)} m</b></div>
           <div><small>${esc(t('landing.dist'))}</small><b>${Math.round(best.dist)} m</b></div>
           <div><small>${esc(t('log.bestStars'))}</small><b>${best.stars} / 3</b></div>
         </div>`,
        icon('land'),
        'pass fi-log-ticket',
      )
    : `<p class="fi-log-empty">${esc(t('log.noLanding'))}</p>`;

  const places = [...log.places]
    .map(p => ({ raw: p, label: cityName(lang, p) }))
    .sort((a, b) => a.label.localeCompare(b.label, lang === 'en' ? 'en' : 'lb'));

  return `<div class="fi-sheet fi-wide fi-logbook">
    ${head(t, t('log.title'), { back: true, kicker: t('log.sub') })}

    <section class="fi-panel" aria-labelledby="fi-log-rec">
      <div class="fi-panel-head"><span class="fi-panel-ico">${icon('trophy')}</span><div><h3 id="fi-log-rec">${esc(t('log.records'))}</h3></div></div>
      <div class="fi-log-stats">
        ${stat('clock', 'log.days', numberText(rec.days))}
        ${stat('plane', 'log.totalFlights', numberText(rec.totalFlights))}
        ${stat('person', 'log.totalPax', numberText(rec.totalPax))}
        ${stat('bags', 'log.totalTons', `${numberText(rec.totalTons)} t`)}
        ${stat('star', 'log.bestPoints', numberText(rec.points))}
        ${stat('coin', 'log.bestMoney', moneyText(rec.money))}
        ${stat('chain', 'log.bestChain', `×${numberText(rec.chain)}`)}
        ${stat('smile', 'log.perfectDays', numberText(rec.perfectDays))}
      </div>
    </section>

    <section class="fi-panel" aria-labelledby="fi-log-fly">
      <div class="fi-panel-head">
        <span class="fi-panel-ico">${icon('joystick')}</span>
        <div><h3 id="fi-log-fly">${esc(t('log.landings'))}</h3><small>${esc(t('log.landingsSummary', { n: numberText(log.landings.n), p: numberText(log.landings.perfect) }))}</small></div>
        ${best ? `<div class="fi-log-stars">${stars(best.stars, t)}</div>` : ''}
      </div>
      ${bestCard}
      ${allLandedList.length ? `<div class="fi-log-landed-types"><small>${esc(t('log.landedTypes'))}</small><ul class="fi-pills">${allLandedList.map(k => `<li>${icon('land')}<span>${esc(t(`type.${k}`))}</span></li>`).join('')}</ul></div>` : ''}
    </section>

    <div class="fi-log-cols">
      <section class="fi-panel" aria-labelledby="fi-log-types">
        <div class="fi-panel-head"><span class="fi-panel-ico">${icon('plane')}</span><div><h3 id="fi-log-types">${esc(t('log.types'))}</h3><small>${seenTypes.size} / ${KNOWN_TYPES.length}</small></div></div>
        <ul class="fi-log-grid">${KNOWN_TYPES.map(id => `<li class="fi-log-item" data-seen="${seenTypes.has(id)}">${icon(seenTypes.has(id) ? 'plane' : 'lock')}<span>${esc(t(`type.${id}`))}</span></li>`).join('')}</ul>
        <p class="fi-panel-sub">${esc(t('log.specials'))} · ${seenSpecials.size} / ${SPECIAL_TYPES.length}</p>
        <ul class="fi-log-grid fi-log-specials">${SPECIAL_TYPES.map(id => `<li class="fi-log-item" data-seen="${seenSpecials.has(id)}" data-special="true">${icon(seenSpecials.has(id) ? 'star' : 'lock')}<span>${esc(t(`type.${id}`))}</span></li>`).join('')}</ul>
      </section>

      <section class="fi-panel" aria-labelledby="fi-log-airlines">
        <div class="fi-panel-head"><span class="fi-panel-ico">${icon('contract')}</span><div><h3 id="fi-log-airlines">${esc(t('log.airlines'))}</h3><small>${seenAirlines.size} / ${KNOWN_AIRLINES.length}</small></div></div>
        <ul class="fi-log-grid">${KNOWN_AIRLINES.map(id => `<li class="fi-log-item" data-seen="${seenAirlines.has(id)}"${seenAirlines.has(id) ? ` data-airline="${esc(id)}"` : ''}>${icon(seenAirlines.has(id) ? 'contract' : 'lock')}<span>${esc(AIRLINE_NAMES[id] ?? id)}</span></li>`).join('')}</ul>
      </section>
    </div>

    <section class="fi-panel" aria-labelledby="fi-log-places">
      <div class="fi-panel-head"><span class="fi-panel-ico">${icon('globe')}</span><div><h3 id="fi-log-places">${esc(t('log.places'))}</h3><small>${esc(t('log.placesCount', { n: places.length }))}</small></div></div>
      ${places.length ? `<ul class="fi-pills fi-places">${places.map(p => `<li>${icon('plane')}<span>${esc(p.label)}</span></li>`).join('')}</ul>` : `<p class="fi-log-empty">${esc(t('log.noPlaces'))}</p>`}
    </section>

    <section class="fi-panel" aria-labelledby="fi-log-goals">
      <div class="fi-panel-head"><span class="fi-panel-ico">${icon('trophy')}</span><div><h3 id="fi-log-goals">${esc(t('log.goals'))}</h3><small>${doneCount} / ${goals.length}</small></div></div>
      <ul class="fi-goals">${goals.map(g => goalCard(t, g)).join('')}</ul>
    </section>
  </div>`;
}
