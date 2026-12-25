// Pure logbook reducer and validator (no DOM, no three, deterministic).
// Reduces day reports and manual landing results into a compact record strictly under 2 KB.

import { GOALS } from '../sim/goals.js';

export const LOGBOOK_VERSION = 1;
export const MAX_LOGBOOK_BYTES = 2048;

export const KNOWN_TYPES = Object.freeze(['prop', 'regio', 'narrow', 'narrowL', 'wide', 'freighter', 'jumbo']);
export const SPECIAL_TYPES = Object.freeze(['heli', 'bizjet', 'oldie']);
export const KNOWN_AIRLINES = Object.freeze(['gutland', 'eislek', 'minett', 'sonn', 'musel', 'kueb', 'nordpol', 'grouss']);
export const PROPOSED_GOALS = Object.freeze(GOALS.map(g => g.id));

const HOME_CITIES = new Set(['Lëtzebuerg', 'Luxembourg', 'LUX']);
const TYPE_SET = new Set(KNOWN_TYPES);
const SPECIAL_SET = new Set(SPECIAL_TYPES);
const ALL_TYPE_SET = new Set([...KNOWN_TYPES, ...SPECIAL_TYPES]);
const AIRLINE_SET = new Set(KNOWN_AIRLINES);
const MAX_PLACES = 60, MAX_GOALS = 64, MAX_COUNT = 1e9;
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v, max = MAX_COUNT) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const round = (v, dp = 1) => {
  const m = 10 ** dp;
  return Number.isFinite(v) ? Math.round(Math.abs(v) * m) / m : 0;
};

export function emptyLogbook() {
  return {
    v: LOGBOOK_VERSION,
    types: [],
    specials: [],
    airlines: [],
    places: [],
    landings: { n: 0, perfect: 0, types: [], best: null },
    rec: { days: 0, perfectDays: 0, points: 0, money: 0, chain: 0, flights: 0, pax: 0, totalFlights: 0, totalPax: 0, totalTons: 0 },
    goals: [],
  };
}

export function logbookBytes(log) {
  const text = JSON.stringify(log);
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  return Buffer.byteLength(text, 'utf8');
}

function cleanList(list, { allow, maxLen, maxChars }) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const s = item.trim();
    if (!s || s.length > maxChars || seen.has(s)) continue;
    if (allow && !allow.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxLen) break;
  }
  return out;
}

function cleanBest(raw) {
  if (!isRecord(raw) || !Number.isFinite(raw.vs)) return null;
  const stars = whole(raw.stars, 3);
  const vs = Math.min(50, round(raw.vs, 2));
  const offset = Math.min(200, round(raw.offset ?? 0, 1));
  const dist = Math.min(5000, Math.round(Math.max(0, Number(raw.dist) || 0)));
  const type = typeof raw.type === 'string' && ALL_TYPE_SET.has(raw.type) ? raw.type : null;
  return { stars, vs, offset, dist, ...(type ? { type } : {}) };
}

export function isBetterTouchdown(cand, prev) {
  if (!cand) return false;
  if (!prev) return true;
  if (cand.stars !== prev.stars) return cand.stars > prev.stars;
  if (cand.vs !== prev.vs) return cand.vs < prev.vs;
  return cand.offset < prev.offset;
}

/** Enforce the strict 2 KB cap by trimming least-critical overflow lists if needed. */
function enforceCap(log) {
  while (logbookBytes(log) > MAX_LOGBOOK_BYTES && log.places.length > 0) log.places.pop();
  while (logbookBytes(log) > MAX_LOGBOOK_BYTES && log.goals.length > 0) log.goals.pop();
  return log;
}

/** Parse and validate any raw value (object, JSON string, null, corrupt) into a safe <= 2 KB logbook. */
export function validateLogbook(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return emptyLogbook(); }
  }
  if (!isRecord(data)) return emptyLogbook();
  if (data.v !== undefined && (!Number.isInteger(data.v) || data.v > LOGBOOK_VERSION)) return emptyLogbook();
  const base = emptyLogbook();
  const l = isRecord(data.landings) ? data.landings : {};
  const r = isRecord(data.rec) ? data.rec : {};
  const out = {
    v: LOGBOOK_VERSION,
    types: cleanList(data.types, { allow: TYPE_SET, maxLen: KNOWN_TYPES.length, maxChars: 16 }),
    specials: cleanList(data.specials, { allow: SPECIAL_SET, maxLen: SPECIAL_TYPES.length, maxChars: 16 }),
    airlines: cleanList(data.airlines, { allow: AIRLINE_SET, maxLen: KNOWN_AIRLINES.length, maxChars: 16 }),
    places: cleanList(data.places, { maxLen: MAX_PLACES, maxChars: 28 }).filter(p => !HOME_CITIES.has(p)),
    landings: {
      n: whole(l.n),
      perfect: whole(l.perfect),
      types: cleanList(l.types, { allow: ALL_TYPE_SET, maxLen: KNOWN_TYPES.length + SPECIAL_TYPES.length, maxChars: 16 }),
      best: cleanBest(l.best),
    },
    rec: {
      days: whole(r.days),
      perfectDays: whole(r.perfectDays),
      points: whole(r.points),
      money: whole(r.money),
      chain: whole(r.chain),
      flights: whole(r.flights),
      pax: whole(r.pax),
      totalFlights: whole(r.totalFlights),
      totalPax: whole(r.totalPax),
      totalTons: whole(r.totalTons),
    },
    goals: cleanList(data.goals, { maxLen: MAX_GOALS, maxChars: 36 }),
  };
  if (out.landings.perfect > out.landings.n) out.landings.perfect = out.landings.n;
  if (out.rec.perfectDays > out.rec.days) out.rec.perfectDays = out.rec.days;
  return enforceCap({ ...base, ...out });
}

const union = (a, b) => [...new Set([...a, ...b])];

function extractGoalIds(list) {
  if (!Array.isArray(list)) return [];
  return list.map(g => (typeof g === 'string' ? g : isRecord(g) && g.done !== false && g.unlocked !== false ? g.id : null)).filter(Boolean);
}

/** Add unlocked achievement ids (string array or objects with {id, unlocked?/done?}) into a logbook. */
export function mergeGoals(log, goals) {
  const cur = validateLogbook(log);
  const ids = extractGoalIds(goals);
  if (!ids.length) return cur;
  return validateLogbook({ ...cur, goals: union(cur.goals, ids) });
}

/**
 * Reduce a finished day's report into the logbook.
 * `extra` may include `{ schedule, planes, career, goals }` so seen aircraft types, destinations, and achievements are recorded.
 */
export function reduceDayReport(log, report, extra = {}) {
  const cur = validateLogbook(log);
  if (!isRecord(report)) return cur;

  const seenTypes = [...cur.types];
  const seenSpecials = [...cur.specials];
  const seenAirlines = [...cur.airlines];
  const seenPlaces = [...cur.places];
  const addType = v => {
    if (typeof v !== 'string') return;
    if (TYPE_SET.has(v)) seenTypes.push(v);
    else if (SPECIAL_SET.has(v)) seenSpecials.push(v);
  };
  const addAirline = v => { if (typeof v === 'string' && AIRLINE_SET.has(v)) seenAirlines.push(v); };
  const addPlace = v => { if (typeof v === 'string' && v.trim() && !HOME_CITIES.has(v.trim())) seenPlaces.push(v.trim()); };

  if (isRecord(report.airlines)) Object.keys(report.airlines).forEach(addAirline);
  if (Array.isArray(report.types)) report.types.forEach(addType);
  if (Array.isArray(report.places)) report.places.forEach(addPlace);
  if (Array.isArray(report.destinations)) report.destinations.forEach(addPlace);

  if (Array.isArray(extra.schedule)) {
    for (const f of extra.schedule) {
      if (!isRecord(f)) continue;
      addType(f.type);
      addAirline(f.airline);
      addPlace(f.from);
      addPlace(f.to);
    }
  }
  if (Array.isArray(extra.planes)) {
    for (const p of extra.planes) {
      if (!isRecord(p)) continue;
      addType(p.type);
      addAirline(p.airline);
      addPlace(p.from);
      addPlace(p.to);
    }
  }
  if (isRecord(extra.career?.contracts)) Object.keys(extra.career.contracts).forEach(addAirline);

  const flights = whole(report.flights);
  const pax = whole(report.pax);
  const tons = whole(report.tons);
  const stars = whole(report.stars, 3);
  const nextGoals = [
    ...cur.goals,
    ...extractGoalIds(report.goals),
    ...extractGoalIds(report.achievements),
    ...extractGoalIds(extra.goals),
    ...extractGoalIds(extra.career?.goals),
  ];

  return validateLogbook({
    ...cur,
    types: union(cur.types, seenTypes),
    specials: union(cur.specials, seenSpecials),
    airlines: union(cur.airlines, seenAirlines),
    places: union(cur.places, seenPlaces),
    rec: {
      days: cur.rec.days + 1,
      perfectDays: cur.rec.perfectDays + (stars >= 3 ? 1 : 0),
      points: Math.max(cur.rec.points, whole(report.points)),
      money: Math.max(cur.rec.money, whole(report.money)),
      chain: Math.max(cur.rec.chain, whole(report.bestChain)),
      flights: Math.max(cur.rec.flights, flights),
      pax: Math.max(cur.rec.pax, pax),
      totalFlights: cur.rec.totalFlights + flights,
      totalPax: cur.rec.totalPax + pax,
      totalTons: cur.rec.totalTons + tons,
    },
    goals: nextGoals,
  });
}

/**
 * Reduce a manual landing result (`{ landed, stars, vs, offset, dist, bounce }`) into the logbook.
 * `extra` may include `{ type, airline, goals }`.
 */
export function reduceLanding(log, result, extra = {}) {
  const cur = validateLogbook(log);
  if (!isRecord(result)) return cur;

  const rawType = typeof extra.type === 'string' ? extra.type : null;
  const type = rawType && ALL_TYPE_SET.has(rawType) ? rawType : null;
  const airline = typeof extra.airline === 'string' && AIRLINE_SET.has(extra.airline) ? extra.airline : null;
  const types = type && TYPE_SET.has(type) ? union(cur.types, [type]) : cur.types;
  const specials = type && SPECIAL_SET.has(type) ? union(cur.specials, [type]) : cur.specials;
  const airlines = airline ? union(cur.airlines, [airline]) : cur.airlines;
  const goals = union(cur.goals, extractGoalIds(extra.goals));

  if (result.landed === false) {
    return validateLogbook({ ...cur, types, specials, airlines, goals });
  }

  const cand = cleanBest({ stars: result.stars ?? 0, vs: result.vs, offset: result.offset ?? 0, dist: result.dist ?? 0, type });
  const best = isBetterTouchdown(cand, cur.landings.best) ? cand : cur.landings.best;
  const landedTypes = type ? union(cur.landings.types, [type]) : cur.landings.types;

  return validateLogbook({
    ...cur,
    types,
    specials,
    airlines,
    goals,
    landings: {
      n: cur.landings.n + 1,
      perfect: cur.landings.perfect + (whole(result.stars, 3) >= 3 ? 1 : 0),
      types: landedTypes,
      best,
    },
  });
}

/** Monotonic merge of two logbooks (for cloud save sync). */
export function mergeLogbooks(a, b) {
  const x = validateLogbook(a);
  const y = validateLogbook(b);
  const best = isBetterTouchdown(y.landings.best, x.landings.best) ? y.landings.best : x.landings.best;
  return validateLogbook({
    v: LOGBOOK_VERSION,
    types: union(x.types, y.types),
    specials: union(x.specials, y.specials),
    airlines: union(x.airlines, y.airlines),
    places: union(x.places, y.places),
    landings: {
      n: Math.max(x.landings.n, y.landings.n),
      perfect: Math.max(x.landings.perfect, y.landings.perfect),
      types: union(x.landings.types, y.landings.types),
      best,
    },
    rec: {
      days: Math.max(x.rec.days, y.rec.days),
      perfectDays: Math.max(x.rec.perfectDays, y.rec.perfectDays),
      points: Math.max(x.rec.points, y.rec.points),
      money: Math.max(x.rec.money, y.rec.money),
      chain: Math.max(x.rec.chain, y.rec.chain),
      flights: Math.max(x.rec.flights, y.rec.flights),
      pax: Math.max(x.rec.pax, y.rec.pax),
      totalFlights: Math.max(x.rec.totalFlights, y.rec.totalFlights),
      totalPax: Math.max(x.rec.totalPax, y.rec.totalPax),
      totalTons: Math.max(x.rec.totalTons, y.rec.totalTons),
    },
    goals: union(x.goals, y.goals),
  });
}
