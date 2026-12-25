// The shop between two days: next goal, tabs per kind of purchase, airline contracts. Everything it needs comes in one "shop" object
// built by shop.js from sim/career.js, so this file knows nothing about the career format.
import { esc, moneyText } from './dom.js';
import { icon } from './icons.js';
import { button, head } from './screens.js';

export const TABS = ['stand', 'vehicle', 'staff', 'building', 'look', 'airline'];
const TAB_ICON = { stand: 'stand', vehicle: 'bags', staff: 'staff', building: 'building', look: 'looks', airline: 'contract' };

/** The cheapest thing that can be bought next: what the player is saving for. */
export function nextGoal(items, money) {
  const buyable = items.filter(i => !i.owned && !i.locked && i.kind !== 'airline');
  // something that helps to play comes before decoration
  const useful = buyable.filter(i => i.kind !== 'look');
  const open = useful.length ? useful : buyable;
  const bigger = open.find(i => i.tierUp);      // the next size of airport is the goal once it is allowed
  if (!open.length) return null;
  const goal = bigger ?? open.reduce((best, i) => (i.price < best.price ? i : best));
  return { ...goal, missing: Math.max(0, goal.price - money), share: goal.price > 0 ? Math.min(1, money / goal.price) : 1 };
}

function lockText(t, item) {
  if (item.rep) return t('airline.rep', { n: item.rep });
  return item.tier ? t('airport.lockedTier', { n: item.tier }) : t('airport.locked');
}

function card(t, item, money) {
  const state = item.owned ? 'owned' : item.locked ? 'locked' : money >= item.price ? 'ready' : 'saving';
  const action = item.owned ? `<span class="fi-stamp">${icon('check')}${esc(t(item.kind === 'airline' ? 'airline.signed' : 'airport.owned'))}</span>`
    : item.locked ? `<span class="fi-locked">${icon('lock')}${esc(lockText(t, item))}</span>`
      : button('buy', item.kind === 'airline' ? `${t('airline.sign')} · ${moneyText(item.price)}` : moneyText(item.price),
        { cls: state === 'ready' ? 'primary' : '', ico: item.kind === 'airline' ? 'contract' : 'coin', data: `data-id="${esc(item.id)}" ${state === 'ready' ? '' : 'aria-disabled="true"'}` });
  return `<li class="fi-card" data-state="${state}" data-item="${esc(item.id)}"${item.airline ? ` data-airline="${esc(item.airline)}"` : ''}>
    <span class="fi-card-ico">${icon(item.icon)}</span>
    <div class="fi-card-text"><b>${esc(item.name)}</b>
      ${item.text ? `<small>${esc(item.text)}</small>` : ''}
      ${item.progress ? `<span class="fi-meter" role="img" aria-label="${esc(t('airline.progress', item.progress))}"><i style="transform:scaleX(${Math.min(1, item.progress.a / item.progress.b)})"></i><em>${item.progress.a}/${item.progress.b}</em></span>` : ''}
    </div>
    <div class="fi-card-act">${action}</div></li>`;
}

export function airport({ t, lang }, d = {}) {
  const { items = [], money = 0, rep = 0, tier = 1, day = 1 } = d.shop ?? {};
  const tabs = TABS.filter(kind => items.some(i => i.kind === kind));
  const tab = tabs.includes(d.tab) ? d.tab : tabs[0];
  const goal = nextGoal(items, money);
  const listed = items.filter(i => i.kind === tab);
  // what can be bought now comes first, what is already there goes last
  const rank = i => (i.owned ? 2 : i.locked ? 1 : 0);
  listed.sort((a, b) => rank(a) - rank(b) || Boolean(b.tierUp) - Boolean(a.tierUp) || a.price - b.price);
  const goalCard = goal ? `<div class="fi-goal" data-ready="${goal.missing === 0}">
      <span class="fi-card-ico">${icon(goal.icon)}</span>
      <div><small>${esc(t('airport.goal'))}</small><b>${esc(goal.name)}</b>${goal.text ? `<small>${esc(goal.text)}</small>` : ''}
        <span class="fi-meter"><i style="transform:scaleX(${goal.share})"></i></span>
        <small>${esc(goal.missing ? t('airport.goalNeed', { n: moneyText(goal.missing) }) : t('airport.goalReady'))}</small></div>
      ${goal.missing ? '' : button('buy', t('airport.buy'), { cls: 'primary', ico: 'coin', data: `data-id="${esc(goal.id)}"` })}</div>`
    : `<div class="fi-goal done">${icon('star')}<b>${esc(t('airport.goalDone'))}</b></div>`;
  return `<div class="fi-sheet fi-wide fi-airport">
    ${head(t, t('airport.title'), { back: false, kicker: t('airport.tier', { n: tier }) })}
    <div class="fi-wallet">
      <div>${icon('coin')}<small>${esc(t('airport.money'))}</small><b>${moneyText(money)}</b></div>
      <div>${icon('star')}<small>${esc(t('airport.rep'))}</small><b>${(Math.round(rep * 10) / 10).toLocaleString(lang === 'en' ? 'en-GB' : 'de-LU')} / 5</b></div>
    </div>
    ${goalCard}
    <div class="fi-tabs" role="tablist">${tabs.map(kind => `<button type="button" role="tab" data-a="tab" data-v="${kind}" aria-selected="${kind === tab}">${icon(TAB_ICON[kind])}<span>${esc(t(`tab.${kind}`))}</span>${items.some(i => i.kind === kind && !i.owned && !i.locked && money >= i.price) ? '<i class="fi-new"></i>' : ''}</button>`).join('')}</div>
    <ul class="fi-cards">${listed.map(i => card(t, i, money)).join('')}</ul>
    <div class="fi-actions sticky">${button('nextDay', t('airport.nextDay'), { cls: 'primary big', ico: 'takeoff', data: `data-day="${day}"` })}</div></div>`;
}
