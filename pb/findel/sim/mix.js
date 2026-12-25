// Who comes today: visiting airlines next to the contracts, never two planes that look the same side by side, and
// a different city for every flight. Works on a finished flight list with its own random numbers.
import { AIRLINES, TYPES, citiesFor, isCargo } from "./types.js";
import { SIZES } from "../airport.js";

export const HOME = "Lëtzebuerg";
const GUEST_TYPES = ["prop", "regio"];                      // every stand takes them
const GUEST_AIRLINES = Object.keys(AIRLINES).filter(id => !AIRLINES[id].ladder.some(step => step.some(isCargo)));
const AIRLINES_A_DAY = 4;
const APPROACH = 50, AFTER_DEPARTURE = 90;                  // how long a plane is to be seen before and after its times
const SAME_CITY = 0.7;                                      // share of planes that fly back where they came from

const span = row => [row.arrAt === null ? 0 : row.arrAt - APPROACH, row.depAt === null ? Infinity : row.depAt + AFTER_DEPARTURE];
const together = (a, b) => { const [a0, a1] = span(a), [b0, b1] = span(b); return a0 < b1 && b0 < a1; };
const isContract = (kit, id) => kit.airlines.some(a => a.id === id);
const isBusy = row => row.special || isCargo(row.type);     // these stay as planned

/** What else this row could be without needing a bigger stand: the contracts' own types, then the guests. */
function choices(kit, row, guests) {
  const rank = SIZES[TYPES[row.type].size].rank, out = [];
  for (const { id, level } of kit.airlines) {
    const own = AIRLINES[id].ladder[Math.min(level, AIRLINES[id].ladder.length) - 1];
    for (const type of own.some(isCargo) ? own : new Set([...GUEST_TYPES, ...own])) {          // a small one is always possible
      if (!isCargo(type) && SIZES[TYPES[type].size].rank <= rank) out.push({ airline: id, type, guest: false });
    }
  }
  if (guests) for (const airline of GUEST_AIRLINES) if (!isContract(kit, airline)) for (const type of GUEST_TYPES) out.push({ airline, type, guest: true });
  return out;
}
const become = (row, { airline, type, guest }) => Object.assign(row, { airline, type, size: TYPES[type].size, guest });
const clashes = (rows, row, as) => rows.some(o => o !== row && o.airline === as.airline && o.type === as.type && together(o, row));

/**
 * Turns some passenger flights into guest flights (fewer the more contracts there are; none when every airline is
 * signed) until at least four airlines come, then makes planes that would stand side by side look different.
 */
const count = (rows, id) => rows.reduce((n, row) => n + (row.airline === id ? 1 : 0), 0);
/** A contract keeps at least a third of its flights, whatever visitors would like. */
const spare = (kit, rows, least, row) => !isContract(kit, row.airline) || count(rows, row.airline) > least[row.airline];

function inviteGuests(rng, kit, rows, keep, least) {
  const free = GUEST_AIRLINES.filter(id => !isContract(kit, id));
  const open = rows.filter(row => !isBusy(row) && row.airline !== keep);
  let wanted = Math.min(free.length, Math.max(2, 5 - kit.airlines.length), Math.ceil(rows.length / 2));
  const seen = () => new Set(rows.map(row => row.airline)).size;
  for (let i = free.length - 1; i > 0; i--) { const j = rng.int(0, i); [free[i], free[j]] = [free[j], free[i]]; }
  // Small planes first: a guest in the place of a small plane costs the least.
  open.sort((a, b) => SIZES[a.size].rank - SIZES[b.size].rank || rng.next() - 0.5);
  for (const row of open) {
    if (!free.length || (wanted <= 0 && seen() >= AIRLINES_A_DAY)) break;
    if (!spare(kit, rows, least, row)) continue;
    const airline = free.shift();
    become(row, { airline, type: GUEST_TYPES[rng.int(0, 1)], guest: true });
    wanted--;
  }
}
function tellApart(rng, kit, rows, keep, least, guests) {
  for (const row of rows) {
    if (isBusy(row) || row.airline === keep || !clashes(rows, row, row)) continue;
    const fit = choices(kit, row, guests).filter(as => !clashes(rows, row, as));
    // Same airline with another type first: the contract keeps its flight.
    const same = fit.filter(as => as.airline === row.airline), others = same.length ? same : spare(kit, rows, least, row) ? fit : [];
    if (others.length) become(row, rng.pick(others));
  }
}

/** From and to for every row: no city twice a day while there are others left. `row.city` fixes one. */
export function giveCities(rng, rows) {
  const used = new Set(rows.map(row => row.city).filter(Boolean));
  const pick = (row, not) => {
    const all = citiesFor(row.airline, row.type), fresh = all.filter(city => !used.has(city));
    const city = rng.pick(fresh.length ? fresh : all.filter(c => c !== not));
    used.add(city);
    return city;
  };
  for (const row of rows) {
    const city = row.city ?? pick(row);
    row.from = row.arrAt === null ? HOME : city;
    row.to = row.depAt === null ? HOME : row.arrAt === null || rng.next() < SAME_CITY ? city : pick(row, city);
  }
}

export function mixDay(rng, kit, rows, { guests = true, theme = null } = {}) {
  const keep = theme?.schedule?.guaranteeAirline ?? null;
  const least = Object.fromEntries(kit.airlines.map(({ id }) => [id, Math.ceil(count(rows, id) / 3)]));
  if (guests) inviteGuests(rng, kit, rows, keep, least);
  tellApart(rng, kit, rows, keep, least, guests);
  giveCities(rng, rows);
  // A flight that changed hands gets its airline's number.
  const used = new Set(rows.map(row => row.flight));
  for (const row of rows) {
    const code = AIRLINES[row.airline].code;
    if (row.special || row.flight.startsWith(`${code} `)) continue;
    let n = Number(row.flight.split(" ")[1]);
    while (used.has(`${code} ${n}`)) n++;
    used.add(row.flight = `${code} ${n}`);
  }
  return rows;
}

/** Play may delay a plane: if its twin is still around when it arrives, it comes as the other small type. */
export function lookAgain(S, row) {
  if (!GUEST_TYPES.includes(row.type) || !S.planes.some(c => c.pub.airline === row.airline && c.type === row.type && !c.climbing)) return;
  const other = GUEST_TYPES.find(type => type !== row.type);
  if (!S.planes.some(c => c.pub.airline === row.airline && c.type === other && !c.climbing)) row.type = other;
}
