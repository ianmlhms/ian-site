// The shop between two days: next goal, tabs per kind of purchase, next-tier preview, airline contracts.
// Everything it needs comes in one "shop" object built by shop.js from sim/career.js, so this file knows nothing about the career format.
import { esc, moneyText, numberText } from './dom.js';
import { icon } from './icons.js';
import { button } from './screens.js';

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

function meter(value, max, label, showText = '') {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 1;
  return `<span class="fi-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${Math.round(max)}" aria-valuenow="${Math.round(Math.min(max, value))}" aria-label="${esc(label)}"><i style="transform:scaleX(${pct})"></i>${showText ? `<em>${esc(showText)}</em>` : ''}</span>`;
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
      ${item.progress ? meter(item.progress.a, item.progress.b, t('airline.progress', item.progress), `${item.progress.a}/${item.progress.b}`) : ''}
    </div>
    <div class="fi-card-act">${action}</div></li>`;
}

function tierPanel(t, lang, nextTier, money, rep, summary) {
  const fmtRep = v => (Math.round(v * 10) / 10).toLocaleString(lang === 'en' ? 'en-GB' : 'de-LU');
  if (!nextTier) {
    if (!summary) return '';
    return `<section class="fi-panel fi-tier-preview done" aria-labelledby="fi-tier-head">
      <div class="fi-panel-head">${icon('star')}<div><small>${esc(t('airport.maxTier'))}</small><h3 id="fi-tier-head">${esc(t('item.tier.6'))}</h3></div></div>
      <div class="fi-mini-stats">
        <div>${icon('stand')}<b>${summary.stands}</b><small>${esc(t('tab.stand'))}</small></div>
        <div>${icon('bags')}<b>${summary.vehicles}</b><small>${esc(t('tab.vehicle'))}</small></div>
        <div>${icon('staff')}<b>${summary.staff}</b><small>${esc(t('tab.staff'))}</small></div>
        <div>${icon('contract')}<b>${summary.airlines}</b><small>${esc(t('tab.airline'))}</small></div>
      </div>
    </section>`;
  }
  const pills = nextTier.highlights.map(h =>
    `<li${h.airline ? ` data-airline="${esc(h.airline)}"` : ''}>${icon(h.icon)}<span>${esc(h.label)}</span></li>`).join('');
  const pics = (nextTier.pictures ?? []).map(p =>
    `<li class="fi-tier-pic"><span class="fi-tier-art">${icon(p.icon)}</span><span>${esc(p.label)}</span></li>`).join('');
  const whatsNew = nextTier.whatsNew || pics
    ? `<div class="fi-tier-new"><p class="fi-panel-sub">${esc(t('airport.whatsNew'))}</p>${nextTier.whatsNew ? `<p class="fi-tier-line">${esc(nextTier.whatsNew)}</p>` : ''}${pics ? `<ul class="fi-tier-pics">${pics}</ul>` : ''}</div>`
    : '';
  return `<section class="fi-panel fi-tier-preview" aria-labelledby="fi-tier-head">
    <div class="fi-panel-head">
      <span class="fi-panel-ico">${icon('star')}</span>
      <div><small>${esc(t('airport.nextTierHead', { n: nextTier.tier }))}</small><h3 id="fi-tier-head">${esc(nextTier.text)}</h3></div>
      ${nextTier.canBuy ? button('buy', t('airport.unlock'), { cls: 'primary', ico: 'star', data: `data-id="${esc(nextTier.id)}"` }) : ''}
    </div>
    ${whatsNew}
    <div class="fi-reqs">
      <div class="fi-req">
        <div class="fi-req-row"><span>${icon('coin')}${esc(t('airport.price'))}</span><b>${moneyText(Math.min(money, nextTier.price))} / ${moneyText(nextTier.price)}</b></div>
        ${meter(money, nextTier.price, `${t('airport.price')}: ${moneyText(money)} / ${moneyText(nextTier.price)}`)}
      </div>
      <div class="fi-req">
        <div class="fi-req-row"><span>${icon('star')}${esc(t('airport.rep'))}</span><b>${fmtRep(Math.min(rep, nextTier.rep))} / ${fmtRep(nextTier.rep)}</b></div>
        ${meter(rep * 10, nextTier.rep * 10, `${t('airport.rep')}: ${fmtRep(rep)} / ${fmtRep(nextTier.rep)}`)}
      </div>
    </div>
    ${pills ? `<p class="fi-panel-sub">${esc(t('airport.tierBrings', { n: nextTier.tier }))}</p><ul class="fi-pills">${pills}</ul>` : ''}
  </section>`;
}

function contractsPanel(t, list, unsignedAirlines) {
  if (!list.length && !unsignedAirlines) return '';
  const planeLabel = types => (types ?? []).map(id => t(`type.${id}`)).join(', ');
  const upgradeLabel = (now, next) => {
    if (!next?.length) return '';
    const added = next.filter(id => !(now ?? []).includes(id));
    return added.length ? ` → <em>+${esc(planeLabel(added))}</em>` : ` → <em>${esc(planeLabel(next))}</em>`;
  };
  const rows = list.map(c => {
    const levelsHtml = (c.wishes ?? []).length
      ? `<ol class="fi-wish-levels">${c.wishes.map(w => `<li class="fi-wish-lv" data-state="${w.done ? 'done' : w.current ? 'current' : 'next'}">
          <span>${esc(t('contract.level', { n: w.level }))} · ${esc(w.wishText)}</span>
          <b>${esc(t('contract.rewardShort', { money: moneyText(w.money), pct: w.pct }))}</b>
        </li>`).join('')}</ol>`
      : '';
    return `<li class="fi-contract" data-airline="${esc(c.id)}">
      <div class="fi-contract-top">
        <div class="fi-contract-who">
          <b>${esc(c.name)}</b>
          ${c.character ? `<span class="fi-char-tag">${esc(c.character)}</span>` : ''}
          ${c.mastered ? `<span class="fi-master-tag">${icon('star')}${esc(t('contract.mastered'))}</span>` : ''}
          ${c.activeBonus > 0 ? `<span class="fi-bonus-tag">${esc(t('contract.bonus', { pct: c.activeBonus }))}</span>` : ''}
        </div>
        <span class="fi-contract-fleet">${esc(planeLabel(c.now))}${upgradeLabel(c.now, c.next)}</span>
      </div>
      <small>${esc(c.wishText)}</small>
      ${c.progress ? meter(c.progress.a, c.progress.b, t('airline.progress', c.progress), `${c.progress.a}/${c.progress.b}`) : `<span class="fi-contract-max">${icon('check')}${esc(t('wish.top'))}</span>`}
      ${levelsHtml}
    </li>`;
  }).join('');
  return `<section class="fi-panel fi-contracts-panel" aria-labelledby="fi-contracts-head">
    <div class="fi-panel-head">
      <span class="fi-panel-ico">${icon('contract')}</span>
      <div><small>${esc(t('airport.contractsSub'))}</small><h3 id="fi-contracts-head">${esc(t('airport.contracts'))}</h3></div>
    </div>
    <ul class="fi-contract-list">${rows}</ul>
    ${unsignedAirlines > 0 ? `<button type="button" class="fi-b fi-contract-more" data-a="tab" data-v="airline">${icon('contract')}<span>${esc(t('airport.moreAirlines', { n: unsignedAirlines }))}</span></button>` : ''}
  </section>`;
}

function endlessPanel(t, endless, money) {
  if (!endless) return '';
  const tgt = endless.target;
  const targetCard = tgt
    ? `<div class="fi-endless-target">
        <span class="fi-panel-ico">${icon('trophy')}</span>
        <div>
          <small>${esc(t('endless.title', { level: endless.level }))} · ${esc(t('endless.cleared', { n: endless.cleared }))}</small>
          <b>${esc(t(`endless.target.${tgt.kind}`, tgt.params))}</b>
          <small>${esc(t('endless.reward', { money: moneyText(tgt.money), points: numberText(tgt.points) }))}</small>
        </div>
      </div>`
    : '';
  const projRows = (endless.projects ?? []).map(p => {
    const state = p.maxed ? 'owned' : money >= p.price ? 'ready' : 'saving';
    const act = p.maxed
      ? `<span class="fi-stamp">${icon('check')}${esc(t('endless.maxed'))}</span>`
      : button('buyProject', moneyText(p.price), { cls: state === 'ready' ? 'primary' : '', ico: 'coin', data: `data-id="${esc(p.id)}" ${state === 'ready' ? '' : 'aria-disabled="true"'}` });
    return `<li class="fi-card fi-proj-card" data-state="${state}" data-project="${esc(p.id)}">
      <span class="fi-card-ico">${icon(p.icon)}</span>
      <div class="fi-card-text">
        <b>${esc(p.name)}</b>
        <small>${esc(p.text)} · ${esc(t('endless.rank', { a: p.rank, b: p.maxRank }))}</small>
        ${meter(p.rank, p.maxRank, `${p.name}: ${p.rank}/${p.maxRank}`, `${p.rank}/${p.maxRank}`)}
      </div>
      <div class="fi-card-act">${act}</div>
    </li>`;
  }).join('');
  return `<section class="fi-panel fi-endless-panel" aria-labelledby="fi-endless-head">
    <div class="fi-panel-head">
      <span class="fi-panel-ico">${icon('trophy')}</span>
      <div><small>${esc(t('endless.projectsSub'))}</small><h3 id="fi-endless-head">${esc(t('endless.projects'))}</h3></div>
    </div>
    ${targetCard}
    <ul class="fi-cards fi-projects">${projRows}</ul>
  </section>`;
}

export function airport({ t, lang }, d = {}) {
  const { items = [], money = 0, rep = 0, tier = 1, day = 1, nextTier = null, contracts = [], unsignedAirlines = 0, summary = null, endless = null } = d.shop ?? {};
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
        ${meter(money, goal.price, `${goal.name}: ${moneyText(Math.min(money, goal.price))} / ${moneyText(goal.price)}`)}
        <small>${esc(goal.missing ? `${moneyText(money)} / ${moneyText(goal.price)} · ${t('airport.goalNeed', { n: moneyText(goal.missing) })}` : t('airport.goalReady'))}</small></div>
      ${goal.missing ? '' : button('buy', t('airport.buy'), { cls: 'primary', ico: 'coin', data: `data-id="${esc(goal.id)}"` })}</div>`
    : `<div class="fi-goal done">${icon('star')}<b>${esc(t('airport.goalDone'))}</b></div>`;
  const overview = (nextTier || summary || contracts.length || unsignedAirlines)
    ? `<div class="fi-overview">${tierPanel(t, lang, nextTier, money, rep, summary)}${contractsPanel(t, contracts, unsignedAirlines)}</div>` : '';
  return `<div class="fi-sheet fi-wide fi-airport">
    <header class="fi-head fi-airport-head">
      <div><small>${esc(t('airport.tier', { n: tier }))}</small><h2 id="fi-screen-title">${esc(t('airport.title'))}</h2></div>
      ${button('open', t('log.title'), { cls: 'fi-log-btn', ico: 'book', data: 'data-v="logbook"' })}
    </header>
    <div class="fi-wallet">
      <div>${icon('coin')}<small>${esc(t('airport.money'))}</small><b>${moneyText(money)}</b></div>
      <div>${icon('star')}<small>${esc(t('airport.rep'))}</small><b>${(Math.round(rep * 10) / 10).toLocaleString(lang === 'en' ? 'en-GB' : 'de-LU')} / 5</b></div>
    </div>
    ${goalCard}
    <div class="fi-tabs" role="tablist" aria-label="${esc(t('airport.title'))}">${tabs.map(kind => `<button type="button" role="tab" id="fi-tab-${kind}" aria-controls="fi-shop-panel" data-a="tab" data-v="${kind}" aria-selected="${kind === tab}" tabindex="${kind === tab ? '0' : '-1'}">${icon(TAB_ICON[kind])}<span>${esc(t(`tab.${kind}`))}</span>${items.some(i => i.kind === kind && !i.owned && !i.locked && money >= i.price) ? '<i class="fi-new" aria-hidden="true"></i>' : ''}</button>`).join('')}</div>
    <ul class="fi-cards" id="fi-shop-panel" role="tabpanel"${tab ? ` aria-labelledby="fi-tab-${tab}"` : ''}>${listed.map(i => card(t, i, money)).join('')}</ul>
    ${overview}
    ${endlessPanel(t, endless, money)}
    <div class="fi-actions sticky">${button('nextDay', t('airport.nextDay'), { cls: 'primary big', ico: 'takeoff', data: `data-day="${day}"` })}</div></div>`;
}
