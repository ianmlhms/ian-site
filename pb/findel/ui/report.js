// The evening report card: stars light up one by one, the numbers count up, then the tips.
import { esc, moneyText, numberText, reducedMotion } from './dom.js';
import { icon } from './icons.js';
import { button, stars, ticket, formatThemeTitle, formatThemeBonus, AIRLINE_NAMES } from './screens.js';
import { goalIcon } from './logbook.js';
import { GOAL_BY_ID } from '../sim/goals.js';
import { ENDLESS_GOAL_BY_ID } from '../sim/endless.js';
import { has } from '../i18n/index.js';

/** Evenings that show only three big things: the player is new. */
export const SIMPLE_EVENINGS = 3;
const COUNT_MS = 1100, STAR_GAP_MS = 420, STAR_FIRST_MS = 350;
export const MAX_REPORT_GOALS = 5;
const percent = v => Math.round(Math.max(0, Math.min(100, v <= 1 ? v * 100 : v)));
export const goalTitle = (t, id) => (has(`goal.${id}.title`) ? t(`goal.${id}.title`) : has(`endless.goal.${id}`) ? t(`endless.goal.${id}`) : id);

/** What today brought, one line per source; the lines add up to `total`. */
export function moneyParts(d, goals) {
  const r = d.report ?? {}, part = r.parts ?? { flights: r.money ?? 0 }, bonus = r.bonusParts ?? {};
  const stars = Math.max(0, Math.min(3, r.stars ?? 1));
  const parts = [
    { key: 'sum.flights', money: part.flights ?? 0 },
    { key: 'sum.hands', money: part.hands ?? 0 },
    { key: 'sum.events', money: part.events ?? 0 },
    { key: stars > 1 ? 'sum.bonusStars' : 'sum.bonus', vars: { n: stars }, money: bonus.stars ?? 0 },
    { key: 'sum.yourWork', money: bonus.yourWork ?? 0 },
    { key: !d.week && d.day === 1 ? 'sum.firstDay' : 'sum.topUp', money: bonus.topUp ?? 0 },
    { key: 'sum.theme', money: part.theme ?? 0 },
    { key: 'sum.endless', money: part.endless ?? 0 },
    // many goals, or the full card (it lists them below), get one line together
    ...(goals.length <= 3 && !d.week && (d.day ?? 1) <= SIMPLE_EVENINGS ? goals.map(g => ({ key: 'sum.goal', goal: g.id, money: g.money }))
      : [{ key: 'sum.goals', vars: { n: goals.length }, money: goals.reduce((sum, g) => sum + g.money, 0) }]),
    ...(d.contractRewards ?? []).map(c => ({ key: 'sum.wish', vars: { name: AIRLINE_NAMES[c.id] ?? c.id }, money: c.money ?? 0 })),
  ].filter(p => p.money);
  return { parts, total: parts.reduce((sum, p) => sum + p.money, 0) };
}

/** "Earned today" as a sum, then the till before and after. The day of the week pays nothing into the till. */
function moneySum(t, d, { parts, total }) {
  const line = p => `<li><span>${esc(t(p.key, p.goal ? { name: goalTitle(t, p.goal) } : p.vars))}</span><b>${p.money < 0 ? '−' : '+'}${moneyText(Math.abs(p.money))}</b></li>`;
  const after = d.career?.money;
  const till = d.week ? `<p class="fi-till">${esc(t('sum.week'))}</p>`
    : Number.isFinite(after) ? `<p class="fi-till">${icon('coin')}<span>${esc(t('airport.money'))}</span><b>${moneyText(after - total)} → ${moneyText(after)}</b></p>` : '';
  return `<section class="fi-sum"><ul>${parts.map(line).join('')}<li class="fi-sum-total"><span>${esc(t('sum.total'))}</span><b>${moneyText(total)}</b></li></ul>${till}</section>`;
}

export function report({ t }, d = {}) {
  const r = d.report ?? {};
  const count = (value, format) => `<b data-count="${Math.round(value)}" data-format="${format}">${format === 'money' ? moneyText(0) : format === 'pct' ? '0 %' : '0'}</b>`;
  const stat = (ico, key, value, format = 'n') => `<div>${icon(ico)}<small>${esc(t(key))}</small>${count(value, format)}</div>`;
  const tips = (r.tips ?? []).map(k => `tip.${k}`).filter(has).slice(0, 3);
  const unlocked = (d.goals ?? []).map(item => {
    const id = typeof item === 'string' ? item : item?.id;
    const def = id ? (GOAL_BY_ID[id] ?? ENDLESS_GOAL_BY_ID[id]) : null;
    if (!id) return null;
    const money = typeof item === 'object' && Number.isFinite(item.money) ? item.money : def?.reward?.money ?? 0;
    return { id, money };
  }).filter(Boolean);
  const shownGoals = unlocked.slice(0, MAX_REPORT_GOALS);
  const extraGoals = unlocked.slice(MAX_REPORT_GOALS);
  const extraMoney = extraGoals.reduce((sum, g) => sum + g.money, 0);
  const n = Math.max(0, Math.min(3, r.stars ?? 1));
  const money = moneyParts(d, unlocked), sum = moneySum(t, d, money);
  const toShop = d.week ? button('menu', t('pause.quit'), { cls: 'primary big', ico: 'arrow', icoCls: 'flip' }) : button('toAirport', t('report.toAirport'), { cls: 'primary big', ico: 'building' });
  // what was missing for the next star
  const why = r.why ? `<p class="fi-why">${esc(r.firstBad && (r.stars ?? 1) === 2 ? t('why.firstJob') : t(`stars.${r.why}`, { n: percent(r.share ?? 0) }))}</p>` : '';
  if (!d.week && (d.day ?? 1) <= SIMPLE_EVENINGS) {
    const well = r.goArounds === 0 ? 'noGoAround' : percent(r.onTime ?? 0) >= 80 ? 'onTime' : percent(r.happy ?? 0) >= 80 ? 'happy' : 'done';
    return `<div class="fi-sheet fi-narrow fi-result fi-simple">
      <h2 id="fi-screen-title">${esc(t('report.title', { n: d.day ?? 1 }))}</h2>
      ${stars(n, t)}${why}
      <div class="fi-big3">
        <div>${icon('plane')}${count(Math.max(r.landed ?? 0, r.flights ?? 0), 'n')}<small>${esc(t('report.planes'))}</small></div>
        <div>${icon('smile')}${count(percent(r.happy ?? 0), 'pct')}<small>${esc(t('report.happy'))}</small></div>
        <div>${icon('coin')}${count(money.total, 'money')}<small>${esc(t('report.money'))}</small></div>
      </div>
      ${sum}
      <p class="fi-well">${icon('check')}<span><b>${esc(t('report.well'))}</b> ${esc(t(`well.${well}`))}</span></p>
      <p class="fi-try">${icon('lights')}<span><b>${esc(t('report.try'))}</b> ${esc(t(tips.find(k => k !== 'tip.perfect') ?? ((r.share ?? 0) > 0.95 ? 'report.tryAll' : 'report.tryMore')))}</span></p>
      <div class="fi-actions">${toShop}</div></div>`;
  }
  const main = `<div class="fi-facts">
    ${stat('clock', 'report.onTime', percent(r.onTime ?? 0), 'pct')}${stat('smile', 'report.happy', percent(r.happy ?? 0), 'pct')}
    ${stat('coin', 'report.money', money.total, 'money')}${stat('plane', 'report.flights', r.flights ?? 0)}
    ${stat('person', 'report.pax', r.pax ?? 0)}${stat('star', 'report.points', r.points ?? 0)}</div>`;
  const bonusLines = [];
  if (r.week?.id) {
    bonusLines.push(`<li class="fi-rep-line" data-kind="week">${icon('star')}<span>${esc(has(`week.${r.week.id}`) ? t(`week.${r.week.id}`) : r.week.id)} · ${esc(t('week.runway', { dir: r.week.dir }))}</span></li>`);
  }
  if (r.theme?.id) {
    const bonusText = formatThemeBonus(t, { ...r.theme.params, kind: r.theme.kind });
    const right = r.theme.met
      ? `<b>${esc(t('endless.reward', { money: moneyText(r.theme.money), points: numberText(r.theme.points) }))}</b>`
      : `<em>${esc(t('theme.missed'))}</em>`;
    bonusLines.push(`<li class="fi-rep-line" data-kind="theme" data-met="${Boolean(r.theme.met)}">${icon('lights')}<span>${esc(formatThemeTitle(t, r.theme))}: ${esc(bonusText)} (${numberText(r.theme.done ?? 0)}/${numberText(r.theme.target ?? 0)})</span>${right}</li>`);
  }
  if (r.endless?.kind) {
    const targetText = t(`endless.target.${r.endless.kind}`, r.endless.params);
    const right = r.endless.met
      ? `<b>${esc(t('endless.reward', { money: moneyText(r.endless.money), points: numberText(r.endless.points) }))}</b>`
      : `<em>${esc(t('endless.targetMissed'))}</em>`;
    bonusLines.push(`<li class="fi-rep-line" data-kind="endless" data-met="${Boolean(r.endless.met)}">${icon('trophy')}<span>${esc(targetText)} (${numberText(r.endless.done ?? 0)}/${numberText(r.endless.target ?? 0)})</span>${right}</li>`);
  }
  for (const cr of d.contractRewards ?? []) {
    const pct = Math.round((cr.feeBonus ?? 0) * 100);
    bonusLines.push(`<li class="fi-rep-line" data-kind="contract" data-met="true">${icon('contract')}<span>${esc(AIRLINE_NAMES[cr.id] ?? cr.id)} · ${esc(cr.mastered ? t('contract.mastered') : t('contract.level', { n: cr.level + 1 }))}</span><b>${esc(t('contract.rewardShort', { money: moneyText(cr.money ?? 0), pct }))}</b></li>`);
  }
  const bonusesHtml = bonusLines.length ? `<ul class="fi-report-bonuses">${bonusLines.join('')}</ul>` : '';
  const goalsHtml = shownGoals.length
    ? `<div class="fi-report-goals"><h3>${esc(t('report.goals'))}</h3><ul>${shownGoals.map(g => `<li>${icon(goalIcon(g.id))}<span>${esc(goalTitle(t, g.id))}</span>${g.money > 0 ? `<b>+${moneyText(g.money)}</b>` : ''}</li>`).join('')}${extraGoals.length ? `<li class="fi-report-more"><span>${esc(t('report.goalsMore', { n: extraGoals.length }))}</span>${extraMoney > 0 ? `<b>+${moneyText(extraMoney)}</b>` : ''}</li>` : ''}</ul></div>`
    : '';
  return `<div class="fi-sheet fi-narrow fi-result">
    <h2 id="fi-screen-title">${esc(d.week ? t('title.week') : t('report.title', { n: d.day ?? 1 }))}</h2>
    ${stars(n, t)}<p class="fi-praise">${esc(t(`report.good${n}`))}</p>${why}
    ${d.record ? `<p class="fi-record">${icon('star')}${esc(t('report.record'))}</p>` : ''}
    ${ticket(main, '<span class="fi-barcode"></span>', 'pass')}
    ${sum}
    ${bonusesHtml}
    ${goalsHtml}
    ${tips.length ? `<div class="fi-tips"><h3>${esc(t('report.tips'))}</h3><ul>${tips.slice(0, 2).map(k => `<li>${icon('lights')}<span>${esc(t(k))}</span></li>`).join('')}</ul></div>` : ''}
    <div class="fi-actions">${toShop}</div></div>`;
}

const show = (node, value) => {
  node.textContent = node.dataset.format === 'money' ? moneyText(value) : node.dataset.format === 'pct' ? `${value} %` : numberText(value);
};

/** Start the count-up and the star chimes. Returns a function that cancels both. */
export function animateReport(screen, sound) {
  const counters = [...screen.querySelectorAll('[data-count]')];
  const lit = [...screen.querySelectorAll('.fi-stars .on')];
  if (reducedMotion()) { counters.forEach(c => show(c, Number(c.dataset.count))); return () => {}; }
  const timers = lit.map((star, index) => setTimeout(() => sound('star', { index }), STAR_FIRST_MS + index * STAR_GAP_MS));
  let frame = 0, start = 0;
  const step = now => {
    start ||= now;
    const k = Math.min(1, (now - start) / COUNT_MS);
    const eased = 1 - (1 - k) ** 3;
    for (const c of counters) show(c, Math.round(Number(c.dataset.count) * eased));
    if (k < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(frame); timers.forEach(clearTimeout); };
}
