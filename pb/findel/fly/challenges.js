/* Findel, fly part: 12 data-driven landing challenges in rising difficulty for the practice menu. Pure, no DOM, no three.
 * Each entry has: id, order, requires (unlock chain), titleKey / textKey (i18n keys only), runs (1 or 3),
 * env ({ weather, time } for env.set), start (options for createFly().start), and goal(result) -> 0..3 medals.
 * goal() only reads contract 4.6 fields ({ landed, stars, vs, offset, dist, bounce }) so it works directly with fly.onDone(). */
import { APPROACH, DEG, SCORE } from "./config.js";

const softLanding = (r) => Boolean(r && r.landed && Number.isFinite(r.vs) && r.vs <= SCORE.hardVs);
const inZone = (r, range = APPROACH.zone) => r.dist >= range[0] && r.dist <= range[1];
const absOff = (r) => Math.abs(r.offset);

/** Pure medal scorer for a single landing from three ordered predicates [bronze, silver, gold]. */
function tiered(bronze, silver, gold) {
  return (r) => {
    if (!softLanding(r)) return 0;
    if (gold(r)) return 3;
    if (silver(r)) return 2;
    if (bronze(r)) return 1;
    return 0;
  };
}

/** Pure medal scorer for N consecutive landings (array of results, or { streak: [...] }). */
function streakGoal(count) {
  return (res) => {
    const list = Array.isArray(res) ? res : Array.isArray(res?.streak) ? res.streak : null;
    if (!list || list.length < count) return 0;
    const tail = list.slice(-count);
    let minStars = 3;
    for (const r of tail) {
      if (!softLanding(r) || r.stars < 1) return 0;
      if (r.stars < minStars) minStars = r.stars;
    }
    return minStars;
  };
}

const SHORT_ZONE = Object.freeze([250, 460]);

/* Wind direction is radians the air blows TOWARDS in the airport frame (0 = +x = headwind on 24, PI = -x = headwind on 06). */
const RAW = [
  {
    id: "calm",
    env: { weather: "sun", time: 10 },
    start: { type: "prop", airline: "gutland", dir: "24", difficulty: "easy", view: "cockpit", wind: { dir: 0, kt: 3, gust: 0 }, seed: 101, practice: true },
    goal: tiered(
      (r) => r.stars >= 1 && absOff(r) <= 10,
      (r) => r.stars >= 2,
      (r) => r.stars === 3,
    ),
  },
  {
    id: "otherEnd",
    env: { weather: "clouds", time: 15 },
    start: { type: "regio", airline: "eislek", dir: "06", difficulty: "easy", view: "cockpit", wind: { dir: 165 * DEG, kt: 8, gust: 0.2 }, seed: 202, practice: true },
    goal: tiered(
      (r) => r.stars >= 1 && absOff(r) <= 10 && r.dist <= 700,
      (r) => r.stars >= 2,
      (r) => r.stars === 3 && absOff(r) <= 3,
    ),
  },
  {
    id: "crosswind",
    env: { weather: "clouds", time: 14 },
    start: { type: "narrow", airline: "minett", dir: "24", difficulty: "easy", view: "cockpit", wind: { dir: -68 * DEG, kt: 14, gust: 0.45 }, seed: 303, practice: true },
    goal: tiered(
      (r) => r.stars >= 1 && r.vs <= 2.8 && absOff(r) <= 8,
      (r) => r.stars >= 2 && absOff(r) <= 4.5,
      (r) => r.stars === 3 && absOff(r) <= 2.5,
    ),
  },
  {
    id: "night",
    env: { weather: "clouds", time: 22 },
    start: { type: "narrow", airline: "musel", dir: "24", difficulty: "easy", view: "cockpit", wind: { dir: 25 * DEG, kt: 9, gust: 0.25 }, seed: 404, practice: true },
    goal: tiered(
      (r) => r.stars >= 1 && r.vs <= 2.6 && absOff(r) <= 8,
      (r) => r.stars >= 2,
      (r) => r.stars === 3 && r.vs <= 1.65,
    ),
  },
  {
    id: "fog",
    env: { weather: "fog", time: 7.5 },
    start: { type: "narrowL", airline: "nordpol", dir: "24", difficulty: "easy", view: "cockpit", wind: { dir: -15 * DEG, kt: 6, gust: 0.08 }, seed: 505, practice: true },
    goal: tiered(
      (r) => r.stars >= 1 && r.vs <= 2.5 && absOff(r) <= 7,
      (r) => r.stars >= 2 && absOff(r) <= 4,
      (r) => r.stars === 3 && absOff(r) <= 2.5,
    ),
  },
  {
    id: "noGates",
    env: { weather: "sun", time: 17.5 },
    start: { type: "narrow", airline: "sonn", dir: "24", difficulty: "easy", view: "cockpit", wind: { dir: 35 * DEG, kt: 10, gust: 0.3 }, frames: false, seed: 606, practice: true },
    goal: tiered(
      (r) => r.stars >= 2,
      (r) => r.stars === 3,
      (r) => r.stars === 3 && r.vs <= 1.55 && absOff(r) <= 2.5,
    ),
  },
  {
    id: "shortZone",
    env: { weather: "sun", time: 11 },
    start: { type: "narrow", airline: "eislek", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: -25 * DEG, kt: 11, gust: 0.35 }, zone: SHORT_ZONE, seed: 707, practice: true },
    goal: tiered(
      (r) => r.dist >= 230 && r.dist <= 500 && r.vs <= 2.6,
      (r) => inZone(r, SHORT_ZONE) && r.vs <= 2.1 && absOff(r) <= 4.5,
      (r) => r.dist >= 290 && r.dist <= 430 && r.vs <= 1.75 && absOff(r) <= 2.5,
    ),
  },
  {
    id: "precision",
    env: { weather: "clouds", time: 16 },
    start: { type: "narrow", airline: "minett", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: -62 * DEG, kt: 16, gust: 0.5 }, seed: 808, practice: true },
    goal: tiered(
      (r) => absOff(r) <= 3.5 && r.vs <= 2.6 && inZone(r),
      (r) => absOff(r) <= 1.8 && r.vs <= 2.1 && inZone(r),
      (r) => absOff(r) <= 0.8 && r.vs <= 1.75 && inZone(r),
    ),
  },
  {
    id: "jumbo",
    env: { weather: "clouds", time: 13 },
    start: { type: "jumbo", airline: "grouss", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: 35 * DEG, kt: 12, gust: 0.4 }, seed: 909, practice: true },
    goal: tiered(
      (r) => r.stars >= 1,
      (r) => r.stars >= 2 && r.vs <= 2.3,
      (r) => r.stars === 3 && r.vs <= 1.7,
    ),
  },
  {
    id: "idle",
    env: { weather: "sun", time: 9.5 },
    start: { type: "narrow", airline: "gutland", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: 0, kt: 4, gust: 0.05 }, idle: true, offset: { c: 70, y: 145 }, seed: 1010, practice: true },
    goal: tiered(
      (r) => r.dist >= 160 && r.dist <= 720 && r.vs <= 3.0 && absOff(r) <= 8,
      (r) => inZone(r) && r.vs <= 2.2 && absOff(r) <= 4,
      (r) => r.stars === 3 && r.vs <= 1.75 && absOff(r) <= 2,
    ),
  },
  {
    id: "storm",
    env: { weather: "storm", time: 18.5 },
    start: { type: "wide", airline: "kueb", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: -64 * DEG, kt: 22, gust: 1 }, seed: 1111, practice: true },
    goal: tiered(
      (r) => r.stars >= 1,
      (r) => r.stars >= 2 && r.vs <= 2.4,
      (r) => r.stars === 3 && absOff(r) <= 3,
    ),
  },
  {
    id: "streak",
    runs: 3,
    env: { weather: "clouds", time: 19 },
    start: { type: "freighter", airline: "musel", dir: "24", difficulty: "real", view: "cockpit", wind: { dir: -55 * DEG, kt: 15, gust: 0.55 }, seed: 1201, practice: true },
    goal: streakGoal(3),
  },
];

export const CHALLENGES = Object.freeze(
  RAW.map((c, i) =>
    Object.freeze({
      id: c.id,
      order: i + 1,
      requires: i === 0 ? null : RAW[i - 1].id,
      titleKey: `challenge.${c.id}.title`,
      textKey: `challenge.${c.id}.text`,
      runs: c.runs || 1,
      env: Object.freeze({ ...c.env }),
      start: Object.freeze({
        ...c.start,
        ...(c.start.difficulty === "real" ? { lead: 82 } : {}),      // the medals of the hard ones are tuned on the long approach
        wind: Object.freeze({ ...c.start.wind }),
        ...(c.start.offset ? { offset: Object.freeze({ ...c.start.offset }) } : {}),
        ...(c.start.zone ? { zone: Object.freeze([...c.start.zone]) } : {}),
      }),
      goal: c.goal,
    }),
  ),
);

export const CHALLENGE_BY_ID = Object.freeze(Object.fromEntries(CHALLENGES.map((c) => [c.id, c])));

const resolve = (idOrCh) => (typeof idOrCh === "string" ? CHALLENGE_BY_ID[idOrCh] : idOrCh) || null;

/** Fresh options object for createFly().start(); runIndex > 0 varies seed deterministically for multi-run challenges. */
export function challengeStart(idOrCh, runIndex = 0) {
  const ch = resolve(idOrCh);
  if (!ch) return null;
  const k = Math.max(0, Math.floor(runIndex));
  const out = { ...ch.start, wind: { ...ch.start.wind }, seed: ch.start.seed + k * 37 };
  if (ch.start.offset) out.offset = { ...ch.start.offset };
  if (ch.start.zone) out.zone = [...ch.start.zone];
  return out;
}

/** True when the prerequisite challenge has at least 1 medal (or there is none). */
export function isUnlocked(idOrCh, medalsById = {}) {
  const ch = resolve(idOrCh);
  if (!ch) return false;
  return ch.requires === null || (Number(medalsById?.[ch.requires]) || 0) >= 1;
}

export const unlockedChallenges = (medalsById = {}) => CHALLENGES.filter((c) => isUnlocked(c, medalsById));

export function evaluateChallenge(idOrCh, result) {
  const ch = resolve(idOrCh);
  if (!ch) return { id: null, passed: false, medals: 0 };
  const medals = ch.goal(result);
  return { id: ch.id, passed: medals >= 1, medals };
}

/** Pure immutable update of saved challenge medals ({ [id]: 1..3 }). */
export function bestMedals(prev = {}, id, medals) {
  const clamped = CHALLENGE_BY_ID[id] ? Math.max(0, Math.min(3, Math.floor(Number(medals) || 0))) : 0;
  const next = {};
  for (const ch of CHALLENGES) {
    const before = Math.max(0, Math.min(3, Math.floor(Number(prev?.[ch.id]) || 0)));
    const v = ch.id === id ? Math.max(before, clamped) : before;
    if (v > 0) next[ch.id] = v;
  }
  return next;
}
