// The one place that knows sim/career.js: turns a career into the plain list the airport screen draws.
import { CATALOG, CATALOG_BY_ID, AIRLINES, MAX_TIER, blockedBy, contracts, kitOf } from '../sim/career.js';
import { STAND_BY_ID } from '../airport.js';

const TAB_OF = { stand: 'stand', vehicle: 'vehicle', staff: 'staff', tech: 'building', terminal: 'building', tier: 'building', look: 'look', airline: 'airline' };
const ICONS = { bags: 'bags', fuel: 'fuel', cargoFuel: 'fuel', stairs: 'stairs', bus: 'bus', catering: 'catering', tug: 'vehicle', belt: 'vehicle',
  apron: 'staff', dispatch: 'staff', tower: 'tower', crew: 'person', lights: 'lights', ils: 'runway', snow: 'snow', terminal: 'building', shops: 'building',
  gardens: 'looks', floodlights: 'lights', terrace: 'looks', tower2: 'tower' };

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
    return { icon: 'contract', airline, name: AIRLINES[airline].name, text: AIRLINES[airline].routes.slice(0, 3).join(', ') };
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

export function buildShop({ career }, t) {
  if (!career) return { items: [], money: 0, contracts: [], nextTier: null, unsignedAirlines: 0, summary: null };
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
    items.push({ id: entry.id, kind: TAB_OF[entry.kind], price: entry.price, tier: entry.tier, ...describe(t, entry),
      owned: owned.has(entry.id), locked, rep: reason === 'rep' ? entry.rep : 0 });
  }
  const contractList = [];
  for (const contract of contracts(career)) {
    const airline = AIRLINES[contract.id];
    const wishText = contract.wish ? t(`wish.${contract.wish}`, { n: contract.need }) : t('wish.top');
    const progress = contract.wish ? { a: contract.done, b: contract.need } : null;
    items.push({ id: `airline:${contract.id}`, kind: 'airline', airline: contract.id, icon: 'contract', name: airline.name, price: 0, owned: true, locked: false,
      text: wishText, progress });
    contractList.push({
      id: contract.id,
      name: airline.name,
      level: contract.level,
      now: contract.now,
      next: contract.next,
      wishText,
      progress,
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
  return {
    items,
    money: career.money,
    rep: career.rep,
    tier: career.tier,
    day: career.day,
    nextTier: buildTierPreview(career, t),
    contracts: contractList,
    unsignedAirlines,
    summary,
  };
}
