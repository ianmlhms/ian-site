// Money, points, mood, chain and the report card.
import { STAND_BY_ID } from "../airport.js";
import { TYPES, isSpecial } from "./types.js";
import { patienceOf, isNear } from "./plane.js";
import { evaluateThemeBonus } from "./themes.js";
import { evaluateEndlessTarget } from "./endless.js";
import { introOf } from "./guide.js";
import { CATALOG_BY_ID } from "./career.js";

/** Money for one complete turnaround on time; a third comes with the landing. */
export const FEE = { prop: 850, regio: 1250, narrow: 2300, narrowL: 3000, wide: 6200, freighter: 6000, jumbo: 9500, heli: 1400, bizjet: 2200, oldie: 1800 };
const SIZE_POINTS = { S: 1, M: 1.45, L: 2.3, XL: 3.0 };
const NEAR_PAY = 1.12, BRIDGE_MOOD = 0.04;
const GUEST_PAY = 0.7;               // a visitor without a contract
// Watching is poor on purpose; a job is worth about a fifth of an ordinary day and shows as one round number.
const FLIGHT_SHARE = 0.55;          // of a flight's fee that comes in on its own
const JOB_SHARE = 0.185, JOB_TIER = 70;   // a well done job: this much of the day's fees, plus a little per tier
const JOBS_FULL = 4, LATER = 1 / 4; // shortcut: later jobs of a day pay a quarter, so doing everything stays in the same economy
const ONE_STAR = 1 / 3, BOTCH = 1 / 4;   // of the job's value: one star earns it, a botched job costs it
const round = (value, step) => Math.round(value / step) * step;
const SHARE_2 = 0.2;              // share of the offered jobs and choices taken that also earns two stars
const JOBS_2 = 2, JOBS_3 = 3;     // well done jobs (2 or 3 stars) for two and for three stars
const CHAIN_CAP = 20;
const STAR_LINES = [0.55, 0.82];

export function createScore(S, career) {
  const { state, kit } = S;
  const stats = state.stats = { flights: 0, landed: 0, departed: 0, onTime: 0, late: 0, goArounds: 0, pax: 0, tons: 0, heavy: 0, bestChain: 0, flown: 0, bestLanding: 0, hands: 0, handStars: 0, handMoney: 0, expired: 0, eventsSolved: 0, eventsMissed: 0, specials: 0 };
  const airlines = {};
  const paid = { flights: 0, hands: 0, events: 0 };
  let chances = 0, taken = 0, ignored = 0, botched = 0;
  let moodSum = 0, moodCount = 0;
  const lineOf = c => airlines[c.pub.airline] ??= { onTime: 0, happy: 0, superHappy: 0, early: 0, firstTry: 0, cleanDay: 0, flights: 0, departures: 0, goArounds: 0, pax: 0, tons: 0 };
  const airlinePay = c => c.row.guest ? GUEST_PAY : 1 + (kit.airlinePay?.[c.pub.airline] ?? 0);
  const points = amount => { state.points += Math.round(amount); };
  const upset = (c, amount) => { c.mood = Math.max(0, Math.min(1, c.mood - amount)); };
  let well = 0, firstDone = null, jobBase = 0;
  /** What a well done job pays today: from the fees of the day's flights, so it grows with the airport. */
  function jobValue() {
    jobBase ||= round(S.rows.reduce((sum, row) => sum + FEE[row.type] * (row.guest ? GUEST_PAY : 1) * (row.depAt === null ? 0.33 : 1), 0) * kit.pay * JOB_SHARE + JOB_TIER * kit.tier, 50);
    return well < JOBS_FULL ? jobBase : round(jobBase * LATER, 50);
  }
  function money(c, amount, kind = "flights") {
    const rounded = Math.round(amount);
    paid[kind] += rounded;
    state.dayMoney += rounded; state.money = career.money + state.dayMoney;
    S.emit("money", c, { amount: rounded });
  }
  function chain(n) {
    if (n === 0) { state.chain = 0; return; }
    state.chain += n;
    stats.bestChain = Math.max(stats.bestChain, state.chain);
    points(Math.min(state.chain, CHAIN_CAP) * 2);
    if (state.chain % 5 === 0) S.emit("chain", null, { amount: state.chain });
  }
  const seats = c => Math.round(TYPES[c.type].pax * 0.85);

  return {
    /** A question was answered by the player. Must be called before it is closed. */
    answered(c, p = patienceOf(S, c)) {
      taken++;
      points(30 + 30 * p);
      chain(1);
    },
    /** Something the player may do came up (an offer, a question, an event) / the airport took it back again. */
    chance() { chances++; S.offeredAt = S.t; },
    unchance() { chances--; },
    /** An offer was left to the airport: it waits and grumbles. */
    neglected(c) { ignored++; firstDone ??= false; upset(c, 0.05); },
    /** Answered by hired staff: modest credit without breaking the player's chain. */
    assisted() { chances--; points(6); },
    /** Nobody answered and the airport chose: no penalty, but the report may suggest staff. */
    defaulted() { stats.expired++; },
    /** A job done by hand (0 to 3 stars): extra pay and points. */
    hand(c, result) {
      const stars = Math.max(0, Math.min(3, Math.round(Number(result) || 0))), before = state.dayMoney;
      stats.hands++; stats.handStars += stars;
      firstDone ??= stars > 0;
      if (!stars) {                                            // botched: it costs, no points, no chain
        botched++;
        upset(c, 0.15);
        money(c, -round(jobValue() * BOTCH, 10), "hands");
      } else {
        taken++;
        points((20 + 40 * stars) * 2 * SIZE_POINTS[c.size]);      // jobs are few, so each counts double
        chain(2 * Math.max(1, stars - 1));
        money(c, stars > 1 ? jobValue() : round(jobValue() * ONE_STAR, 10), "hands");
        if (stars > 1) well++;
      }
      stats.handMoney += state.dayMoney - before;
    },
    wentAround(c) { stats.goArounds++; lineOf(c).goArounds++; upset(c, kit.calm ? 0.14 : 0.28); chain(0); },
    waited(c, dt) { upset(c, 0.006 * dt); },
    solved(c, p, reward = null) {
      stats.eventsSolved++;
      taken++;
      points(reward ? reward.points * (0.6 + 0.4 * p) : 20 + 20 * p);
      if (reward?.money) money(c, reward.money, "events");
      if (reward?.happy) {
        if (c) upset(c, -reward.happy);
        else for (const q of S.planes) if (!q.climbing && !q.done) upset(q, -reward.happy * 0.4);
      }
      if (p > 0) chain(1);
    },
    missedEvent(c, optional = false) {
      if (optional) return;
      stats.eventsMissed++;
      if (c) upset(c, 0.15);
      chain(0);
    },
    landed(c) {
      stats.landed++;
      if (isSpecial(c.type)) stats.specials++;
      if (c.attempts === 0) lineOf(c).firstTry++;
      points(30 * SIZE_POINTS[c.size]);
      money(c, FEE[c.type] * 0.33 * FLIGHT_SHARE * kit.pay * airlinePay(c));
    },
    flown(c, stars) {
      stats.flown++; stats.bestLanding = Math.max(stats.bestLanding, stars);
      upset(c, -0.08 * stars);
      this.hand(c, stars);
    },
    /** Off the stand: this is where on time or late is decided. */
    pushed(c) {
      c.onTime = S.t <= c.row.depAt + S.slack;
      c.early = S.t <= c.row.depAt;
      stats[c.onTime ? "onTime" : "late"]++;
      if (!c.onTime) { upset(c, 0.12); chain(0); S.emit("late", c); }
    },
    departed(c) {
      stats.departed++; stats.flights++;
      const paxCount = seats(c), tonCount = TYPES[c.type].tons;
      stats.pax += paxCount; stats.tons += tonCount;
      if (c.size === "L" || c.size === "XL") stats.heavy++;
      const near = !!c.stand && isNear(c.stand);
      if (c.stand && STAND_BY_ID[c.stand]?.bridge) upset(c, -BRIDGE_MOOD);
      const line = lineOf(c);
      line.flights++; line.departures++; line.pax += paxCount; line.tons += tonCount;
      if (c.onTime) line.onTime++;
      if (c.early) line.early++;
      if (c.mood >= 0.7) line.happy++;
      if (c.mood >= 0.9) line.superHappy++;
      moodSum += c.mood; moodCount++;
      points((c.onTime ? 80 : 30) * SIZE_POINTS[c.size] * (0.6 + 0.4 * c.mood));
      money(c, FEE[c.type] * 0.67 * FLIGHT_SHARE * kit.pay * airlinePay(c) * (near ? NEAR_PAY : 1) * (c.onTime ? 1 : 0.65) * (0.55 + 0.45 * c.mood));
    },
    /** Stays over night: counts for people and mood, not for departures. */
    nightStop(c) {
      const paxCount = seats(c), tonCount = TYPES[c.type].tons;
      stats.pax += paxCount;
      if (c.size === "L" || c.size === "XL") stats.heavy++;
      const line = lineOf(c);
      line.flights++; line.pax += paxCount; line.tons += tonCount;
      moodSum += c.mood; moodCount++; points(25 * SIZE_POINTS[c.size]);
    },
    step() {
      if (S.step % 15) return;
      let sum = moodSum, count = moodCount;
      for (const c of S.planes) if (!c.climbing && !c.done) { sum += c.mood; count++; }
      state.happy = count ? Math.min(1, sum / count + kit.happy) : 1;
    },
    report() {
      const planned = S.rows.filter(row => row.depAt !== null).length;
      const onTime = planned ? stats.onTime / planned : 1, happy = moodCount ? Math.min(1, moodSum / moodCount + kit.happy) : 0;
      const grade = 0.5 * onTime + 0.5 * happy, earned = grade >= STAR_LINES[1] ? 3 : grade >= STAR_LINES[0] ? 2 : 1;
      const share = chances > 0 ? Math.min(1, taken / chances) : 0;
      // Three: enough jobs done well (all of them if fewer came up) and most planes on time. A botched or ignored first job rules it out.
      const firstBad = firstDone === false, enough = well >= Math.max(1, Math.min(JOBS_3, stats.hands + ignored));
      // Two: two good jobs and nothing botched, always; otherwise a decent day in which the player joined in. Day one: who tried never drops below two.
      const two = (well >= JOBS_2 && !botched) || (earned >= 2 && share >= SHARE_2) || (S.day === 1 && stats.hands > 0);
      const stars = enough && !firstBad && onTime > 0.5 ? 3 : two ? 2 : 1;
      // The one thing that was missing for the next star.
      const why = stars === 3 ? "perfect" : stars === 2 ? (firstBad || !enough ? "yourWork" : "late")
        : share < SHARE_2 || botched ? "yourWork" : onTime <= happy ? "late" : "happy";
      const bonusParts = { stars: round((100 + 0.05 * Math.max(0, state.dayMoney)) * (stars - 1) + 200 * kit.tier, 50), topUp: 0 };
      let bonus = bonusParts.stars;
      // The very first purchase is always affordable, also for somebody who only watched.
      const want = S.mode === "career" && S.day === 1 ? introOf({ ...career, day: S.day + 1 }).buyFirst : null;
      if (want) bonus += bonusParts.topUp = Math.max(0, CATALOG_BY_ID[want].price - career.money - (state.dayMoney - paid.hands) - bonus);
      const tips = [];
      if (stats.goArounds >= 2) tips.push("goArounds");
      if (stats.late > planned * 0.3) tips.push(kit.staff.dispatch ? "late" : "service");
      if (stats.expired >= 4) tips.push(kit.tier >= 2 ? "staff" : "waiting");
      if (!stats.hands) tips.push("fly");
      if (stars === 3 && !tips.length) tips.push("perfect");
      for (const line of Object.values(airlines)) {
        line.cleanDay = share >= SHARE_2 && line.departures >= 1 && line.goArounds === 0 && line.onTime >= Math.ceil(line.departures * 0.85) ? 1 : 0;
      }
      const basePoints = state.points + (stars - 1) * 100 + Math.round((onTime * 350 + (stats.goArounds === 0 && stats.flights >= 4 ? 200 : 0)) * Math.min(1, stats.flights / 10));
      const themeResult = evaluateThemeBonus(S.theme, stats, basePoints, onTime, happy, airlines);
      const endlessResult = evaluateEndlessTarget(S.endless, stats, basePoints, onTime);
      const themeMoney = themeResult?.money ?? 0, themePoints = themeResult?.points ?? 0;
      const endlessMoney = endlessResult?.money ?? 0, endlessPoints = endlessResult?.points ?? 0;
      const parts = { flights: paid.flights, hands: paid.hands, events: paid.events, bonus, theme: themeMoney, endless: endlessMoney };
      return { stars, why, firstBad, share, parts, bonusParts, points: basePoints + themePoints + endlessPoints, money: state.dayMoney + bonus + themeMoney + endlessMoney, bonus, onTime, happy, flights: stats.flights, landed: stats.landed, pax: stats.pax, tons: stats.tons,
        goArounds: stats.goArounds, bestChain: stats.bestChain, flown: stats.flown, bestLanding: stats.bestLanding, eventsSolved: stats.eventsSolved, eventsMissed: stats.eventsMissed, specials: stats.specials,
        hands: { count: stats.hands, stars: stats.handStars, money: stats.handMoney }, lessons: [...(S.hands?.given ?? [])], theme: themeResult, endless: endlessResult, week: S.week ? { id: S.week.id, index: S.week.index, seed: S.week.seed, dir: S.dir } : null, airlines, tips };
    },
  };
}
