// Extra activities tab cards (Practice screen) and result screen ("again", "next", "back").
import { esc, moneyText, numberText } from './dom.js';
import { icon } from './icons.js';
import { EXTRA_ACTIVITIES, EXTRA_ACTIVITY_BY_ID } from '../extra/catalog.js';

const button = (action, label, { cls = '', ico, icoCls = '', data = '' } = {}) =>
  `<button type="button" class="fi-b ${cls}" data-a="${action}" ${data}>${ico ? icon(ico, icoCls) : ''}<span>${esc(label)}</span></button>`;
const ticket = (main, stub, cls = '') =>
  `<div class="fi-ticket ${cls}"><div class="fi-t-main">${main}</div><div class="fi-t-stub" aria-hidden="true">${stub}</div></div>`;
const stars = (n, t) => `<div class="fi-stars" role="img" aria-label="${esc(t('extra.starsCount', { n }))}">${[0, 1, 2].map(i =>
  `<span class="${i < n ? 'on' : ''}" style="--i:${i}">${icon('star')}</span>`).join('')}</div>`;

const starIcons = (n, t) => `<div class="fi-ex-stars" role="img" aria-label="${esc(t('extra.starsCount', { n }))}">${[0, 1, 2].map(i =>
  `<span class="${i < n ? 'on' : ''}">${icon('star')}</span>`).join('')}</div>`;

export function activitiesPanel({ t }, d = {}) {
  const tier = Math.max(1, Math.floor(Number(d.tier) || 1));
  const extras = d.extras && typeof d.extras === 'object' ? d.extras : {};
  const cards = EXTRA_ACTIVITIES.map(a => {
    const open = tier >= a.unlockTier;
    const saved = extras[a.id] && typeof extras[a.id] === 'object' ? extras[a.id] : {};
    const best = Math.max(0, ...Object.values(saved).map(v => Math.max(0, Math.min(3, Math.floor(Number(v) || 0)))));
    const dur = t('extra.duration', { a: a.durationSec[0], b: a.durationSec[1] });
    const presetsHtml = a.presets.length
      ? `<div class="fi-ex-presets">${a.presets.map(p => {
        const ps = Math.max(0, Math.min(3, Math.floor(Number(saved[p.id]) || 0)));
        const badge = ps > 0 ? `<em class="fi-ex-pstars" aria-label="${esc(t('extra.starsCount', { n: ps }))}">${'★'.repeat(ps)}</em>` : '';
        if (!open) return `<span class="fi-ex-chip">${esc(t(p.titleKey))}</span>`;
        return `<button type="button" class="fi-b fi-ex-preset" data-a="extraStart" data-id="${esc(a.id)}" data-preset="${esc(p.id)}"><span>${esc(t(p.titleKey))}</span>${badge}</button>`;
      }).join('')}</div>`
      : (open ? `<div class="fi-ex-presets">${button('extraStart', t('extra.play'), { cls: 'primary fi-ex-play', ico: 'play', data: `data-id="${esc(a.id)}" data-preset="default"` })}</div>` : '');
    const lockHtml = open ? '' : `<div class="fi-ch-lock">${icon('lock')}<span>${esc(t('extra.lockedTier', { n: a.unlockTier }))}</span></div>`;
    return `<li class="fi-ex-item"><div class="fi-ex-card" data-activity="${esc(a.id)}" data-locked="${!open}"${open ? '' : ' aria-disabled="true"'}>
      <div class="fi-ex-head">
        <span class="fi-card-ico">${icon(a.icon)}</span>
        <div class="fi-ex-title"><b>${esc(t(a.titleKey))}</b><small>${esc(dur)}</small></div>
        ${starIcons(best, t)}
      </div>
      <p class="fi-ex-intro">${esc(t(a.introKey))}</p>
      ${presetsHtml}
      ${lockHtml}
    </div></li>`;
  }).join('');

  return `<section class="fi-panel fi-ex-panel" aria-labelledby="fi-pr-ex">
    <div class="fi-panel-head">
      <span class="fi-panel-ico">${icon('star')}</span>
      <div><h3 id="fi-pr-ex">${esc(t('practice.tab.activities'))}</h3></div>
    </div>
    <ol class="fi-ex-grid">${cards}</ol>
  </section>`;
}

export function extraResult({ t }, d = {}) {
  const activity = d.activity ?? EXTRA_ACTIVITY_BY_ID[d.id] ?? EXTRA_ACTIVITIES[0];
  const presetId = d.presetId ?? d.preset?.id ?? 'default';
  const preset = d.preset ?? activity.presets.find(p => p.id === presetId) ?? null;
  const starCount = Math.max(0, Math.min(3, Math.floor(Number(d.stars ?? d.result?.stars) || 0)));
  const points = Math.round(Number(d.points ?? d.result?.points) || 0);
  const earnedPoints = Math.round(Number(d.earnedPoints) || 0);
  const earnedMoney = Math.round(Number(d.earnedMoney) || 0);
  const showReward = earnedPoints > 0 || earnedMoney > 0;
  const canFarmNote = activity.reward.points[3] > 0 && starCount > 0 && !showReward;
  const nextOption = d.nextOption ?? null;

  const main = `<div class="fi-facts plain">
      <div><small>${esc(t('report.points'))}</small><b>${esc(t('extra.pointsCount', { n: numberText(points) }))}</b></div>
      <div><small>${esc(t('extra.bestStars', { n: Math.max(starCount, Number(d.bestStars) || 0) }))}</small><b>${starCount} / 3 ★</b></div>
    </div>
    ${showReward ? `<p class="fi-ex-reward">${icon('coin')}<span>${esc(t('extra.rewardEarned', { points: numberText(earnedPoints), money: moneyText(earnedMoney) }))}</span></p>` : ''}
    ${canFarmNote ? `<p class="fi-hint">${esc(t('extra.alreadyBest'))}</p>` : ''}`;

  return `<div class="fi-sheet fi-narrow fi-result fi-ex-result">
    <header class="fi-head">
      <button type="button" class="fi-btn" data-a="extraBack" aria-label="${esc(t('extra.back'))}">${icon('arrow', 'flip')}</button>
      <div>${preset ? `<small>${esc(t(preset.titleKey))}</small>` : ''}<h2 id="fi-screen-title">${esc(t(activity.titleKey))}</h2></div>
    </header>
    ${stars(starCount, t)}
    <p class="fi-praise">${esc(t(`extra.good${starCount}`))}</p>
    ${ticket(main, icon(activity.icon), 'pass')}
    <div class="fi-actions">
      ${nextOption ? button('extraNext', t('extra.next'), { cls: 'primary big', ico: 'takeoff', data: `data-id="${esc(nextOption.id)}" data-preset="${esc(nextOption.preset)}"` }) : ''}
      ${button('extraAgain', t('extra.again'), { cls: nextOption ? '' : 'primary big', ico: 'joystick', data: `data-id="${esc(activity.id)}" data-preset="${esc(presetId)}"` })}
      ${button('extraBack', t('extra.back'), { cls: 'quiet', ico: 'arrow', icoCls: 'flip' })}
    </div>
  </div>`;
}
