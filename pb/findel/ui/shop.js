// The one place that knows sim/career.js: turns a career into the plain list the airport screen draws.
import { CATALOG, AIRLINES, blockedBy, contracts } from '../sim/career.js';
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

export function buildShop({ career }, t) {
  if (!career) return { items: [], money: 0 };
  const owned = new Set(career.owned);
  const signed = new Set(Object.keys(career.contracts));
  const items = [];
  for (const entry of CATALOG) {
    if (entry.kind === 'airline' && signed.has(entry.effect.airline)) continue;        // shown below with its wish
    // only what is near: one level ahead, and of a row of steps only the next one
    if (!owned.has(entry.id) && (entry.tier > career.tier + 1 || entry.requires.some(need => !owned.has(need)))) continue;
    if (owned.has(entry.id) && (entry.kind === 'tier' || CATALOG.some(next => next.requires.includes(entry.id)))) continue;
    const reason = blockedBy(career, entry.id);
    items.push({ id: entry.id, kind: TAB_OF[entry.kind], price: entry.price, tier: entry.tier, ...describe(t, entry),
      owned: owned.has(entry.id), locked: reason !== null && reason !== 'money' && reason !== 'owned',
      rep: reason === 'rep' ? entry.rep : 0 });
  }
  for (const contract of contracts(career)) {
    const airline = AIRLINES[contract.id];
    items.push({ id: `airline:${contract.id}`, kind: 'airline', airline: contract.id, icon: 'contract', name: airline.name, price: 0, owned: true, locked: false,
      text: contract.wish ? t(`wish.${contract.wish}`, { n: contract.need }) : t('wish.top'),
      progress: contract.wish ? { a: contract.done, b: contract.need } : null });
  }
  return { items, money: career.money, rep: career.rep, tier: career.tier, day: career.day };
}
