/* Front seat fairness. Pure: no DOM, no storage, never mutates its input.
 * A leg is { min, a, b, adult, front }: who is in the car, is an adult in front, who sits in front.
 * The balance is front minutes of 'a' minus front minutes of 'b', over legs that count. */

/** Only a leg with both brothers and no adult in front counts. */
export const counts = (leg) => Boolean(leg.a && leg.b && !leg.adult);

const delta = (leg) => !counts(leg) ? 0 : leg.front === "a" ? leg.min : leg.front === "b" ? -leg.min : 0;

export const tripDelta = (legs) => legs.reduce((sum, leg) => sum + delta(leg), 0);

/** All-time balance, always from the history. Deleted trips do not count. */
export const balance = (trips) => trips.reduce((sum, t) => (t.deleted_at ? sum : sum + tripDelta(t.legs)), 0);

/** Who sat in front on the last counted leg; trips must be oldest first. */
export function lastFront(trips) {
  const legs = trips.filter((t) => !t.deleted_at).flatMap((t) => t.legs).filter((l) => counts(l) && l.front);
  return legs.length ? legs[legs.length - 1].front : null;
}

/* Legs that do not count: the only brother in the car may sit in front, unless an adult does. */
const fixedFront = (leg) => leg.adult ? null : leg.a === leg.b ? null : leg.a ? "a" : "b";

/** Fairest front seat per leg: smallest |balance| afterwards, then fewest swaps, then the brother
 *  who is behind starts (when even: the one who did not sit in front last).
 *  Tries every split; fine for the 12 legs the database allows. */
export function suggest(legs, before = 0, last = null) {
  const open = legs.map((leg, i) => (counts(leg) ? i : -1)).filter((i) => i >= 0);
  const preferred = before > 0 ? "b" : before < 0 ? "a" : last === "a" ? "b" : "a";
  let best = null;
  for (let mask = 0; mask < 1 << open.length; mask += 1) {
    const seats = open.map((_, bit) => ((mask >> bit) & 1 ? "b" : "a"));
    const after = before + open.reduce((sum, leg, k) => sum + (seats[k] === "a" ? legs[leg].min : -legs[leg].min), 0);
    const swaps = seats.filter((s, k) => k > 0 && s !== seats[k - 1]).length;
    const score = [Math.abs(after), swaps, seats[0] === preferred ? 0 : 1];
    const diff = best ? score.findIndex((v, k) => v !== best.score[k]) : 0;
    if (!best || (diff >= 0 && score[diff] < best.score[diff])) best = { score, seats, after, swaps };
  }
  const fronts = legs.map(fixedFront);
  open.forEach((leg, k) => { fronts[leg] = best.seats[k]; });
  return { fronts, after: best.after, swaps: best.swaps };
}

/** The same trip backwards, for the "way back" button. Seats are suggested anew. */
export const reversed = (legs) => [...legs].reverse().map((leg) => ({ ...leg, from: leg.to, to: leg.from, front: null }));
