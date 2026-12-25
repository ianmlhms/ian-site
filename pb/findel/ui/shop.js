// The one place that knows sim/career.js: turns a career into the plain list the airport screen draws.
import { CATALOG, CATALOG_BY_ID, AIRLINES, WISHES, MAX_TIER, blockedBy, contracts, kitOf } from '../sim/career.js';
import { ENDLESS_PROJECTS, endlessStateOf, projectNextPrice, pickEndlessTarget } from '../sim/endless.js';
import { STAND_BY_ID } from '../airport.js';
import { introOf, effectOf, daysUntil } from '../sim/guide.js';
import { moneyText } from './dom.js';

const TAB_OF = { stand: 'stand', vehicle: 'vehicle', staff: 'staff', tech: 'building', terminal: 'building', tier: 'building', look: 'look', airline: 'airline' };
const ICONS = { bags: 'bags', fuel: 'fuel', cargoFuel: 'fuel', stairs: 'stairs', bus: 'bus', catering: 'catering', tug: 'vehicle', belt: 'vehicle',
  apron: 'staff', dispatch: 'staff', tower: 'tower', crew: 'person', lights: 'lights', ils: 'runway', snow: 'snow', terminal: 'building', shops: 'building',
  gardens: 'looks', floodlights: 'lights', terrace: 'looks', tower2: 'tower' };
const PROJECT_ICONS = { solarRoof: 'lights', greenPark: 'looks', museum: 'building', railLink: 'bus', cargoHub: 'bags', academy: 'joystick' };

function formatEffects(t, effect) {
  return Object.entries(effect).map(([k, v]) => t(`endless.effect.${k}`, { pct: Math.round(v * 1000) / 10 })).join(' · ');
}

function describe(t, entry) {
  const [base, step] = entry.id.split(':');
  if (entry.kind === 'stand') {
    const stand = STAND_BY_ID[step];
    const type = stand.kind === 'cargo' ? 'cargo' : /^[AB]\d/.test(stand.id) ? 'gate' : 'pax';
    return { icon: 'stand', name: t(`item.stand.${type}`, { id: step }), text: t(`item.size.${stand.size}`) };
  }
  if (entry.kind === 'tier') return { icon: 'star', name: t('item.tier', { n: step }), text: t(`item.tier.${step}`), tierUp: true };
  if (entry.kind === 'airline') {
    const airline = entry.effect.airline;
    const charLabel = AIRLINES[airline].character ? `${t(`airline.char.${AIRLINES[airline].character}`)} · ` : '';
    return { icon: 'contract', airline, name: AIRLINES[airline].name, text: `${charLabel}${AIRLINES[airline].routes.slice(0, 3).join(', ')}` };
  }
  const text = entry.kind === 'vehicle' ? 'item.vehicle.text' : entry.kind === 'look' ? 'item.look.text' : `item.${base}.text`;
  return { icon: ICONS[base] ?? 'plane', name: `${t(`item.${base}`)}${step ? ` ${step}` : ''}`, text: t(text) };
}

const TIER_PICTURES = {
  2: [{ icon: 'pic_jet', labelKey: 'tier.pic.jets' }, { icon: 'staff', labelKey: 'tab.staff' }, { icon: 'pic_special', labelKey: 'log.specials' }],
  3: [{ icon: 'pic_bridge', labelKey: 'tier.pic.gatesA' }, { icon: 'snow', labelKey: 'item.snow' }, { icon: 'tower', labelKey: 'item.tower' }],
  4: [{ icon: 'pic_cargo', labelKey: 'type.freighter' }, { icon: 'stand', labelKey: 'tier.pic.cargoStands' }, { icon: 'vehicle', labelKey: 'item.belt' }],
  5: [{ icon: 'pic_wide', labelKey: 'type.wide' }, { icon: 'pic_bridge', labelKey: 'tier.pic.gatesB' }, { icon: 'tower', labelKey: 'item.tower2' }],
  6: [{ icon: 'pic_jumbo', labelKey: 'type.jumbo' }, { icon: 'pic_cargo', labelKey: 'tier.pic.bigCargo' }, { icon: 'building', labelKey: 'item.terminal' }],
};

// ---- what a card says, and what to buy next ----
/** The five groups of the shop page, in the order the first evenings open them. */
export const GROUPS = ['vehicles', 'stands', 'airlines', 'buildings', 'staff'];
const GROUP_OF = { vehicle: 'vehicles', stand: 'stands', staff: 'staff', airline: 'airlines', tier: 'tier' };
export const groupOfKind = kind => GROUP_OF[kind] ?? 'buildings';
const VEHICLE_OF = { cargoFuel: 'fuel' };
export const vehicleKindOf = id => { const base = id.split(':')[0]; return VEHICLE_OF[base] ?? base; };

/** One line with a number, from what the sim says the purchase changes. `why` is the short reason for "good next step". */
export function doesLine(t, career, id) {
  const entry = CATALOG_BY_ID[id], effect = effectOf(career, id);
  if (!entry || !effect) return null;
  const { before, after } = effect;
  const line = (key, vars, why, gain) => ({ text: t(`does.${key}`, vars), why, gain });
  const changed = key => before[key] !== after[key];
  const vars = key => ({ a: after[key], b: before[key] });
  const euros = after.euros - before.euros;
  if (entry.kind === 'stand') {
    const base = changed('planes') ? line('planes', vars('planes'), 'planes', euros) : line('stands', vars('stands'), 'planes', euros);
    return after.nearStands > before.nearStands ? { ...base, text: `${base.text} · ${t('does.near')}` } : base;
  }
  if (entry.kind === 'staff') return line(`staff.${id.split(':')[0]}`, vars('answerSeconds'), 'help', (before.answerSeconds - after.answerSeconds) * 100);
  if (changed('turnSeconds')) return line('ready', vars('turnSeconds'), 'faster', (before.turnSeconds - after.turnSeconds) * 150 + euros);
  if (entry.kind === 'vehicle') {
    const without = kitOf({ ...career, owned: career.owned.filter(o => o !== id) }), key = entry.effect.vehicle;
    const n = without.vehicles[key] ?? 0;
    return line(`vehicle.${vehicleKindOf(id)}`, { a: n + 1, b: n }, 'faster', 50);
  }
  if (euros > 0) return line('euros', { n: moneyText(euros) }, 'money', euros);
  return { text: t(entry.kind === 'look' ? 'item.look.text' : entry.kind === 'airline' ? 'does.airline' : `item.${id.split(':')[0]}.text`), why: 'money', gain: 1 };
}

/** The one card marked "good next step": the best gain for its price among what can be bought now, else the cheapest useful goal. */
function recommend(items, money) {
  const open = items.filter(i => !i.owned && !i.locked && i.group !== 'tier' && i.group !== 'airlines' && i.group !== 'staff' && i.does);
  const useful = open.filter(i => i.kind !== 'look');
  const now = (useful.length ? useful : open).filter(i => i.price <= money);
  if (now.length) return now.reduce((best, i) => (i.does.gain / i.price > best.does.gain / best.price ? i : best));
  const rest = useful.length ? useful : open;
  return rest.length ? rest.reduce((best, i) => (i.price < best.price ? i : best)) : null;
}

/** Preview highlights of what unlocking `tier` makes available in the catalog. */
function buildTierPreview(career, t) {
  const next = career.tier + 1;
  if (next > MAX_TIER) return null;
  const entry = CATALOG_BY_ID[`tier:${next}`];
  if (!entry) return null;
  const unlocked = CATALOG.filter(e => e.tier === next && e.kind !== 'tier');
  const highlights = [];
  const standCount = unlocked.filter(e => e.kind === 'stand').length;
  if (standCount > 0) highlights.push({ icon: 'stand', label: t('airport.previewStands', { n: standCount }) });
  for (const e of unlocked) {
    if (e.kind === 'airline') {
      const id = e.effect.airline;
      highlights.push({ icon: 'contract', airline: id, label: AIRLINES[id].name });
    }
  }
  const KIND_ORDER = { staff: 0, terminal: 1, tech: 2, vehicle: 3, look: 4 };
  const extras = unlocked.filter(e => e.kind !== 'stand' && e.kind !== 'airline')
    .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9));
  const seenBase = new Set();
  for (const e of extras) {
    const base = e.id.split(':')[0];
    if (seenBase.has(base)) continue;
    seenBase.add(base);
    highlights.push({ icon: ICONS[base] ?? 'plane', label: t(`item.${base}`) });
    if (highlights.length >= 6) break;
  }
  const pictures = (TIER_PICTURES[next] ?? []).map(p => ({ icon: p.icon, label: t(p.labelKey) }));
  const reason = blockedBy(career, entry.id);
  return {
    id: entry.id,
    tier: next,
    name: t('item.tier', { n: next }),
    text: t(`item.tier.${next}`),
    whatsNew: t(`tier.new.${next}`),
    pictures,
    price: entry.price,
    rep: entry.rep,
    canBuy: reason === null,
    moneyMissing: Math.max(0, entry.price - career.money),
    moneyShare: entry.price > 0 ? Math.min(1, career.money / entry.price) : 1,
    repShare: entry.rep > 0 ? Math.min(1, career.rep / entry.rep) : 1,
    repMet: career.rep >= entry.rep - 1e-9,
    highlights,
  };
}

/** What the screen after a purchase says about it. */
function revealOf(career, t, id) {
  const entry = CATALOG_BY_ID[id];
  if (!entry) return null;
  if (entry.kind === 'tier') {
    const tier = entry.effect.tier;
    return { id, tier, name: t('item.tier', { n: tier }), line: t(`tier.new.${tier}`), pictures: (TIER_PICTURES[tier] ?? []).map(p => ({ icon: p.icon, label: t(p.labelKey) })) };
  }
  return { id, name: describe(t, entry).name, line: doesLine(t, career, id).text };
}

/** What a signed contract brings on a good day: the day's pay with it against without it. */
const contractEuros = (career, airline) => {
  if (airline === 'gutland') return 0;
  const effect = effectOf(career, `airline:${airline}`);
  return effect ? Math.max(0, effect.after.euros - effect.before.euros) : 0;
};

export function buildShop({ career, logbook, reveal }, t) {
  if (!career) return { items: [], money: 0, contracts: [], nextTier: null, unsignedAirlines: 0, summary: null, intro: { evening: 0, show: [...GROUPS] }, next: null };
  const visited = new Set(logbook?.airlines ?? []);
  const owned = new Set(career.owned);
  const signed = new Set(Object.keys(career.contracts));
  const items = [];
  let unsignedAirlines = 0;
  for (const entry of CATALOG) {
    if (entry.kind === 'airline' && signed.has(entry.effect.airline)) continue;        // shown below with its wish
    // only what is near: one level ahead, and of a row of steps only the next one
    if (!owned.has(entry.id) && (entry.tier > career.tier + 1 || entry.requires.some(need => !owned.has(need)))) continue;
    if (owned.has(entry.id) && (entry.kind === 'tier' || CATALOG.some(next => next.requires.includes(entry.id)))) continue;
    const reason = blockedBy(career, entry.id);
    const locked = reason !== null && reason !== 'money' && reason !== 'owned';
    if (entry.kind === 'airline' && !owned.has(entry.id) && !locked) unsignedAirlines++;
    const item = { id: entry.id, kind: TAB_OF[entry.kind], group: groupOfKind(entry.kind), price: entry.price, tier: entry.tier, ...describe(t, entry),
      owned: owned.has(entry.id), locked, rep: reason === 'rep' ? entry.rep : 0, needs: reason === 'requires' };
    if (!item.owned) { item.does = doesLine(t, career, entry.id); item.days = daysUntil(career, entry.price); }
    if (entry.kind === 'airline') {
      const id = entry.effect.airline, ladder = AIRLINES[id].ladder[0];
      Object.assign(item, { plane: ladder[0], guest: visited.has(id), wish: t(`wish.${WISHES[id][0].kind}`, { n: WISHES[id][0].n }), planes: ladder.map(type => t(`type.${type}`)).join(', ') });
    }
    items.push(item);
  }
  const contractList = [];
  for (const contract of contracts(career)) {
    const airline = AIRLINES[contract.id];
    const wishText = contract.wish ? t(`wish.${contract.wish}`, { n: contract.need }) : t('contract.mastered');
    const progress = contract.wish ? { a: contract.done, b: contract.need } : null;
    const charLabel = contract.character ? t(`airline.char.${contract.character}`) : '';
    const activePct = Math.round((contract.activeBonus || 0) * 100);
    const wishes = (contract.wishes ?? []).map(w => ({
      level: w.level,
      done: w.done,
      current: !contract.mastered && contract.level === w.level,
      wishText: t(`wish.${w.kind}`, { n: w.n }),
      money: w.reward.money,
      pct: Math.round(w.reward.feeBonus * 100),
    }));
    items.push({ id: `airline:${contract.id}`, kind: 'airline', group: 'airlines', plane: contract.now[0], airline: contract.id, icon: 'contract', name: airline.name, price: 0, owned: true, locked: false,
      text: `${charLabel ? `${charLabel} · ` : ''}${wishText}`, progress });
    contractList.push({
      id: contract.id,
      name: airline.name,
      character: charLabel,
      level: contract.level,
      mastered: contract.mastered,
      activeBonus: activePct,
      now: contract.now,
      next: contract.next,
      day: contractEuros(career, contract.id),
      wishText,
      progress,
      wishes,
    });
  }
  const kit = kitOf(career);
  const vehicleCount = Object.values(kit.vehicles).reduce((sum, n) => sum + n, 0);
  const staffCount = kit.staff.apron + kit.staff.dispatch + kit.staff.tower;
  const summary = {
    stands: kit.stands.length,
    vehicles: vehicleCount,
    staff: staffCount,
    airlines: contractList.length,
    ownedCount: career.owned.length,
    totalCount: CATALOG.length,
  };
  let endless = null;
  if (career.tier >= MAX_TIER) {
    const es = endlessStateOf(career);
    const target = pickEndlessTarget(career.seed || 1, career.day || 1, es.level, kit);
    const projects = ENDLESS_PROJECTS.map(p => {
      const rank = Math.min(p.maxRank, Math.max(0, Math.floor(es.projects[p.id] ?? 0)));
      const price = projectNextPrice(p.id, rank);
      return {
        id: p.id,
        icon: PROJECT_ICONS[p.id] ?? 'building',
        name: t(`endless.project.${p.id}`),
        text: formatEffects(t, p.effect),
        rank,
        maxRank: p.maxRank,
        price,
        maxed: price === null,
        canBuy: price !== null && career.money >= price,
      };
    });
    endless = { level: es.level, cleared: es.cleared, target, projects };
  }
  const intro = introOf(career);
  const picked = intro.buyFirst ? items.find(i => i.id === intro.buyFirst) : null;
  const suggestion = picked ?? recommend(items, career.money);
  const tierCard = items.find(i => i.group === 'tier' && !i.owned && !i.locked && i.price <= career.money);
  const next = !intro.evening && tierCard ? { item: tierCard, why: 'level' }
    : suggestion ? { item: suggestion, why: picked ? intro.reason : suggestion.does?.why ?? 'money' } : null;
  return {
    intro,
    next,
    reveal: reveal ? revealOf(career, t, reveal) : null,
    items,
    money: career.money,
    rep: career.rep,
    tier: career.tier,
    day: career.day,
    nextTier: buildTierPreview(career, t),
    contracts: contractList,
    unsignedAirlines,
    summary,
    endless,
  };
}
