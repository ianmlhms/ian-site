// The shop between two days, one calm page: what you have, one good next step, everything else by group, the way to the next level.
// The first five evenings are guided: one new group each, one sentence, one purchase.
// Everything it needs comes in one "shop" object built by shop.js from sim/career.js, so this file knows nothing about the career format.
import { esc, moneyText, numberText } from './dom.js';
import { icon } from './icons.js';
import { button } from './screens.js';
import { guideHTML } from './guide.js';
import { GROUPS } from './shop.js';
import { goalTitle } from './report.js';
import { GOAL_BY_ID } from '../sim/goals.js';
import { ENDLESS_GOAL_BY_ID } from '../sim/endless.js';

const GROUP_ICON = { vehicles: 'bags', stands: 'stand', staff: 'staff', airlines: 'contract', buildings: 'building' };
const GROUP_KEY = { vehicles: 'tab.vehicle', stands: 'tab.stand', staff: 'tab.staff', airlines: 'tab.airline', buildings: 'tab.building' };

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

/** A small painted plane in the airline's colours (--al, --al2 come from data-airline). One markup per shape, reused by the browser. */
const pictures = new Map();
export function planePicture(type = 'narrow') {
  const prop = type === 'prop', cargo = type === 'freighter' || type === 'jumbo', key = `${prop}${cargo}`;
  if (!pictures.has(key)) {
    const windows = cargo ? '' : [30, 37, 44, 51, 58].map(x => `<circle cx="${x}" cy="23" r="1.7" fill="#fff"/>`).join('');
    const engine = prop ? '<ellipse cx="58" cy="31" rx="8" ry="3.6" fill="#15171c"/><rect x="66.5" y="21" width="2" height="20" rx="1" fill="#15171c" opacity=".55"/>'
      : '<rect x="47" y="31" width="17" height="8" rx="4" fill="var(--al2,#ddd)" stroke="#15171c" stroke-width="1"/>';
    pictures.set(key, `<svg class="fi-plane-pic" viewBox="0 0 96 48" aria-hidden="true"><rect width="96" height="48" rx="8" fill="#bfe0f7"/><path d="M9 6h9l13 15H12z" fill="var(--al,#444)"/><path d="M10 9h8l5 6H12z" fill="var(--al2,#ddd)"/><path d="M12 19h64q13 1 15 8-4 6-18 6H26q-12-2-14-14z" fill="var(--al,#444)"/><path d="M15 27h72" stroke="var(--al2,#ddd)" stroke-width="2.4"/><path d="M79 21h5q5 2 6 5H79z" fill="#15171c"/>${windows}<path d="M40 29h16l-14 13h-8z" fill="#e9ebee" stroke="#15171c" stroke-width="1"/>${engine}</svg>`);
  }
  return pictures.get(key);
}

function daysText(t, item) {
  return !item.owned && !item.locked && item.days > 0 ? t(item.days === 1 ? 'airport.day1' : 'airport.days', { n: item.days }) : '';
}

function card(t, item, money, { next = null, more = 0 } = {}) {
  const airline = item.group === 'airlines';
  const state = item.owned ? 'owned' : item.locked ? 'locked' : money >= item.price ? 'ready' : 'saving';
  const price = airline ? `${t('airline.sign')} · ${moneyText(item.price)}` : moneyText(item.price);
  const action = item.owned ? `<span class="fi-stamp">${icon('check')}${esc(t('airport.owned'))}</span>`
    : item.locked ? `<span class="fi-locked">${icon('lock')}${esc(item.needs && airline ? t('airport.needCargo') : lockText(t, item))}</span>`
      : button('buy', price, { cls: state === 'ready' ? 'primary' : '', ico: airline ? 'contract' : 'coin', data: `data-id="${esc(item.id)}" ${state === 'ready' ? '' : 'aria-disabled="true"'}` });
  const days = daysText(t, item);
  return `<li class="fi-card${next ? ' fi-next' : ''}" data-state="${state}" data-item="${esc(item.id)}"${item.airline ? ` data-airline="${esc(item.airline)}"` : ''}>
    ${next ? `<p class="fi-next-tag">${icon('star')}<b>${esc(t('airport.next'))}</b><span>${esc(t(`why.${next}`))}</span></p>` : ''}
    ${airline ? planePicture(item.plane) : `<span class="fi-card-ico">${icon(item.icon)}</span>`}
    <div class="fi-card-text"><b>${esc(item.name)}</b>
      <small class="fi-does">${esc(item.does?.text ?? item.text ?? '')}</small>
      ${airline ? `<small>${esc(t('airport.wants', { wish: item.wish }))} · ${esc(t('airport.takes', { planes: item.planes }))}</small>` : ''}
      ${airline && item.guest ? `<small class="fi-guest">${icon('plane')}${esc(t('airport.guest'))}</small>` : ''}
      ${days ? `<small class="fi-days">${icon('clock')}${esc(days)}</small>` : ''}
      ${more ? `<small>${esc(t('airport.likeThis', { n: more }))}</small>` : ''}
    </div>
    <div class="fi-card-act">${action}</div></li>`;
}

/** The cards of one group: what can be had first (stands of the same size only once), owned ones last, locked ones as one line. */
function groupCards(t, items, group, money, skipId) {
  const listed = items.filter(i => i.group === group && i.id !== skipId && !(i.owned && group === 'airlines'));
  const open = listed.filter(i => !i.owned && !i.locked).sort((a, b) => a.price - b.price);
  const owned = listed.filter(i => i.owned);
  const locked = listed.filter(i => !i.owned && i.locked);
  const alike = new Map();
  for (const item of open) {
    const key = group === 'stands' ? `${item.name.replace(/ \S+$/, '')}|${item.text}` : item.id;
    if (alike.has(key)) alike.get(key).more++; else alike.set(key, { item, more: 0 });
  }
  const shownLocked = group === 'airlines' ? locked : [];
  const later = group === 'airlines' ? 0 : locked.length;
  const have = group === 'stands' && owned.length ? `<li class="fi-have-line">${icon('check')}${esc(t('airport.haveStands', { n: owned.length }))}</li>` : '';
  const html = [...[...alike.values()].map(({ item, more }) => card(t, item, money, { more })), ...shownLocked.map(i => card(t, i, money)),
    ...(group === 'stands' ? [] : owned.map(i => card(t, i, money))), have,
    later ? `<li class="fi-have-line">${icon('lock')}${esc(t('airport.later', { n: later }))}</li>` : ''].join('');
  return html || `<li class="fi-have-line">${icon('check')}${esc(t('airport.groupDone'))}</li>`;
}

function contractRow(t, c) {
  const planeLabel = types => (types ?? []).map(id => t(`type.${id}`)).join(', ');
  const added = (c.next ?? []).filter(id => !(c.now ?? []).includes(id));
  const levels = (c.wishes ?? []).map(w => `<li class="fi-wish-lv" data-state="${w.done ? 'done' : w.current ? 'current' : 'next'}">
      <span>${esc(t('contract.level', { n: w.level }))} · ${esc(w.wishText)}</span><b>${esc(t('contract.rewardShort', { money: moneyText(w.money), pct: w.pct }))}</b></li>`).join('');
  return `<li class="fi-contract" data-airline="${esc(c.id)}">
    <div class="fi-contract-top">${planePicture(c.now?.[0])}
      <div class="fi-contract-who"><b>${esc(c.name)}</b>
        <span class="fi-stamp">${icon('check')}${esc(t('airline.signed'))}</span>
        ${c.character ? `<span class="fi-char-tag">${esc(c.character)}</span>` : ''}
        ${c.mastered ? `<span class="fi-master-tag">${icon('star')}${esc(t('contract.mastered'))}</span>` : ''}
        ${c.activeBonus > 0 ? `<span class="fi-bonus-tag">${esc(t('contract.bonus', { pct: c.activeBonus }))}</span>` : ''}</div>
    </div>
    ${c.day > 0 ? `<small class="fi-does">${esc(t('does.euros', { n: moneyText(c.day) }))}</small>` : ''}
    <small>${esc(t('airport.wants', { wish: c.wishText }))} · ${esc(t('airport.takes', { planes: planeLabel(c.now) }))}${added.length ? ` → +${esc(planeLabel(added))}` : ''}</small>
    ${c.progress ? meter(c.progress.a, c.progress.b, t('airline.progress', c.progress), `${c.progress.a}/${c.progress.b}`) : `<span class="fi-contract-max">${icon('check')}${esc(t('wish.top'))}</span>`}
    ${levels ? `<details><summary>${esc(t('airport.rewards'))}</summary><ol class="fi-wish-levels">${levels}</ol></details>` : ''}
  </li>`;
}

function tierPanel(t, lang, nextTier, money, rep, isNext = false) {
  const fmtRep = v => (Math.round(v * 10) / 10).toLocaleString(lang === 'en' ? 'en-GB' : 'de-LU');
  if (!nextTier) return '';
  const pics = (nextTier.pictures ?? []).map(p =>
    `<li class="fi-tier-pic"><span class="fi-tier-art">${icon(p.icon)}</span><span>${esc(p.label)}</span></li>`).join('');
  return `<section class="fi-panel fi-tier-preview${isNext ? ' fi-next' : ''}" aria-labelledby="fi-tier-head">
    ${isNext ? `<p class="fi-next-tag">${icon('star')}<b>${esc(t('airport.next'))}</b><span>${esc(t('why.level'))}</span></p>` : ''}
    <div class="fi-panel-head">
      <span class="fi-panel-ico">${icon('star')}</span>
      <div><small>${esc(t('airport.way', { n: nextTier.tier }))}</small><h3 id="fi-tier-head">${esc(nextTier.text)}</h3></div>
      ${nextTier.canBuy ? button('buy', `${t('airport.unlock')} · ${moneyText(nextTier.price)}`, { cls: 'primary', ico: 'star', data: `data-id="${esc(nextTier.id)}"` }) : ''}
    </div>
    <div class="fi-tier-new"><p class="fi-tier-line">${esc(nextTier.whatsNew)}</p>${pics ? `<ul class="fi-tier-pics">${pics}</ul>` : ''}</div>
    <div class="fi-reqs">
      <div class="fi-req">
        <div class="fi-req-row"><span>${icon('coin')}${esc(t('airport.price'))}</span><b>${moneyText(Math.min(money, nextTier.price))} / ${moneyText(nextTier.price)}</b></div>
        ${meter(money, nextTier.price, `${t('airport.price')}: ${moneyText(money)} / ${moneyText(nextTier.price)}`)}
      </div>
      <div class="fi-req">
        <div class="fi-req-row"><span>${icon('star')}${esc(t('airport.rep'))}</span><b>${fmtRep(Math.min(rep, nextTier.rep))} / ${fmtRep(nextTier.rep)}</b></div>
        ${meter(rep * 10, nextTier.rep * 10, `${t('airport.rep')}: ${fmtRep(rep)} / ${fmtRep(nextTier.rep)}`)}${rep < nextTier.rep - 1e-9 ? `<small class="fi-rep-how">${esc(t('airport.repHow'))}</small>` : ''}
      </div>
    </div>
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

/** The moment after a purchase: the airport is behind it, the camera is on the new thing. */
function revealCard(t, reveal, guided, day) {
  const pics = (reveal.pictures ?? []).map(p => `<li class="fi-tier-pic"><span class="fi-tier-art">${icon(p.icon)}</span><span>${esc(p.label)}</span></li>`).join('');
  const next = button('nextDay', t('airport.nextDay'), { cls: 'primary big', ico: 'takeoff', data: `data-day="${day}"` });
  return `<div class="fi-sheet fi-narrow fi-reveal">
    <div class="fi-reveal-head">${icon(reveal.tier ? 'star' : 'check')}<div><small>${esc(t(reveal.tier ? 'airport.levelUp' : 'airport.new'))}</small><h2 id="fi-screen-title">${esc(reveal.name)}</h2></div></div>
    <p class="fi-reveal-line">${esc(reveal.line)}</p>
    ${pics ? `<ul class="fi-tier-pics">${pics}</ul>` : ''}
    <div class="fi-actions">${guided ? `${next}${button('revealClose', t('airport.backShop'), { cls: 'quiet' })}` : button('revealClose', t('common.next'), { cls: 'primary big', ico: 'arrow' })}</div></div>`;
}

export function airport({ t, lang }, d = {}) {
  const { items = [], money = 0, rep = 0, tier = 1, day = 1, nextTier = null, contracts = [], summary = null, endless = null, intro = { evening: 0, show: GROUPS }, next = null, reveal = null } = d.shop ?? {};
  const guided = intro.evening > 0 && !d.skip;
  if (reveal) return revealCard(t, reveal, guided, day);
  const groups = d.skip || !intro.evening ? GROUPS : intro.show;
  const nextDay = `<div class="fi-actions sticky">${button('nextDay', t('airport.nextDay'), { cls: 'primary big', ico: 'takeoff', data: `data-day="${day}"` })}</div>`;
  const wallet = `<div class="fi-wallet">
      <div>${icon('coin')}<small>${esc(t('airport.money'))}</small><b>${moneyText(money)}</b></div>
      ${d.gained?.length ? `<p class="fi-gained">${[t('airport.paid', { money: moneyText(d.paid ?? 0) }), ...d.gained.map(id => t('airport.gained', { money: moneyText(GOAL_BY_ID[id]?.reward.money ?? ENDLESS_GOAL_BY_ID[id]?.reward.money ?? 0), name: goalTitle(t, id) }))].map(esc).join(' · ')}</p>` : ''}
      ${guided ? '' : `<div>${icon('star')}<small>${esc(t('airport.rep'))}</small><b>${(Math.round(rep * 10) / 10).toLocaleString(lang === 'en' ? 'en-GB' : 'de-LU')} / 5</b></div>`}
    </div>`;
  const nextCard = next && next.item.group !== 'tier' ? `<ul class="fi-cards fi-next-list">${card(t, next.item, money, { next: next.why })}</ul>` : '';

  // the tabs of the groups the player has met; evening 1 has none, its one card is the whole shop
  let shelf = '';
  if (!guided || intro.evening > 1) {
    const newest = guided ? groups.at(-1) : null;
    const offers = group => items.some(i => i.group === group && !i.owned && !i.locked && i.id !== next?.item.id && money >= i.price);
    const tab = groups.includes(d.tab) ? d.tab : newest ?? (groups.includes(next?.item.group) ? next.item.group : groups.find(offers) ?? groups[0]);
    const tabs = groups.map(group => `<button type="button" role="tab" id="fi-tab-${group}" aria-controls="fi-shop-panel" data-a="tab" data-v="${group}" aria-selected="${group === tab}" tabindex="${group === tab ? '0' : '-1'}">${icon(GROUP_ICON[group])}<span>${esc(t(GROUP_KEY[group]))}</span>${items.some(i => i.group === group && !i.owned && !i.locked && money >= i.price) ? '<i class="fi-new" aria-hidden="true"></i>' : ''}</button>`).join('');
    const signed = tab === 'airlines' && contracts.length ? `<ul class="fi-contract-list">${contracts.map(c => contractRow(t, c)).join('')}</ul>` : '';
    shelf = `<section class="fi-shelf" aria-labelledby="fi-shelf-head"><h3 class="fi-sec" id="fi-shelf-head">${esc(t('airport.rest'))}</h3>
      <div class="fi-tabs" role="tablist" aria-label="${esc(t('airport.title'))}">${tabs}</div>
      <div id="fi-shop-panel" role="tabpanel" aria-labelledby="fi-tab-${tab}">${signed}<ul class="fi-cards">${groupCards(t, items, tab, money, next?.item.id)}</ul></div></section>`;
  }
  if (guided) {
    // bought something tonight: no second push, only "next day"
    const sentence = d.bought ? t('guide.bought') : !next ? t('guide.done') : next.item.days > 0 ? t('guide.wait', { n: next.item.days }) : t(`guide.${next.why}`, { money: moneyText(money) });
    return `<div class="fi-sheet fi-wide fi-airport fi-guided-shop" data-evening="${intro.evening}">
      <header class="fi-head fi-airport-head"><div><h2 id="fi-screen-title">${esc(t('airport.title'))}</h2></div></header>
      ${wallet}
      ${guideHTML(t, sentence, { skip: true })}
      ${d.bought ? '' : next?.item.group === 'tier' ? tierPanel(t, lang, nextTier, money, rep, true) : nextCard}
      ${intro.evening >= 5 && (d.bought || next?.item.group !== 'tier') ? tierPanel(t, lang, nextTier, money, rep) : ''}
      ${shelf}
      ${nextDay}</div>`;
  }
  const have = summary ? `<div class="fi-mini-stats">
      <div>${icon('stand')}<b>${summary.stands}</b><small>${esc(t('tab.stand'))}</small></div>
      <div>${icon('bags')}<b>${summary.vehicles}</b><small>${esc(t('tab.vehicle'))}</small></div>
      <div>${icon('staff')}<b>${summary.staff}</b><small>${esc(t('tab.staff'))}</small></div>
      <div>${icon('contract')}<b>${summary.airlines}</b><small>${esc(t('tab.airline'))}</small></div>
    </div>` : '';
  return `<div class="fi-sheet fi-wide fi-airport">
    <header class="fi-head fi-airport-head">
      <div><small>${esc(t('airport.tier', { n: tier }))}</small><h2 id="fi-screen-title">${esc(t('airport.title'))}</h2></div>
      ${button('open', t('log.title'), { cls: 'fi-log-btn', ico: 'book', data: 'data-v="logbook"' })}
    </header>
    ${wallet}
    ${have}
    ${next?.item.group === 'tier' ? tierPanel(t, lang, nextTier, money, rep, true) : nextCard}
    ${shelf}
    ${next?.item.group === 'tier' ? '' : tierPanel(t, lang, nextTier, money, rep)}
    ${endlessPanel(t, endless, money)}
    ${nextDay}</div>`;
}
