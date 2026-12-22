/* montecarlo-rules.js — the card game Montecarlo as plain functions (no DOM, no network), used by montecarlo.js.
 * Six rounds, everybody holds 8 cards: 8 tricks, 2 hearts per player, 4 queens. Points are bad: the lowest total wins.
 * A game: { id, played_at, players: [name], scores: { round: [points per player | null] }, note, rev }. */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const PENALTY = 8;
const MAX_POINTS = 99;

/* kind: count = points are shared out; pick = one player takes all 8; order = who gets rid of the cards first */
export const ROUNDS = [
  { key: "streech", name: "Kee Streech", kind: "count", step: 1, sum: () => 8, hint: "1 Punkt pro Streech" },
  { key: "haerz", name: "Keen Häerz", kind: "count", step: 1, sum: (n) => 2 * n, hint: "1 Punkt pro Häerz" },
  { key: "damm", name: "Keng Damm", kind: "count", step: 2, sum: () => 8, hint: "2 Punkte pro Damm" },
  { key: "kinnek", name: "Keen Häerzkinnek", kind: "pick", sum: () => PENALTY, hint: "Wien huet den Häerzkinnek kritt?" },
  { key: "leschte", name: "Leschte Streech", kind: "pick", sum: () => PENALTY, hint: "Wien huet de leschte Streech gemaach?" },
  { key: "uleeen", name: "Uleeën", kind: "order", hint: "Tipp d'Spiller an der Reiefolleg un, wéi se fäerdeg ginn." },
];
/* first out … last out, by number of players (from the old score sheets) */
export const ORDER_POINTS = { 3: [-8, 0, 8], 4: [-16, -8, 0, 8], 5: [-16, -8, 0, 8, 16], 6: [-8, -4, 0, 4, 8, 12] };

const total = (list) => list.reduce((a, b) => a + (b ?? 0), 0);
const roundOf = (game, key) => game.scores[key] || game.players.map(() => null);
export const roundDone = (game, key) => roundOf(game, key).every((v) => Number.isInteger(v));
export const nextRound = (game) => ROUNDS.find((r) => !roundDone(game, r.key)) || null;
export const isComplete = (game) => !nextRound(game);
export const totals = (game) => game.players.map((_, i) => total(ROUNDS.map((r) => roundOf(game, r.key)[i])));
export const leaders = (game) => { const t = totals(game); const low = Math.min(...t); return t.map((v) => v === low); };
export const withRound = (game, key, values) => ({ ...game, scores: { ...game.scores, [key]: [...values] } });

export const pickPoints = (n, who) => Array.from({ length: n }, (_, i) => (i === who ? PENALTY : 0));
export const orderPoints = (n, order) => Array.from({ length: n }, (_, i) => (order.includes(i) ? ORDER_POINTS[n][order.indexOf(i)] : null));

/* The finishing order behind saved values, or null when they are not the usual ones. */
export function orderFrom(values) {
  const points = ORDER_POINTS[values.length];
  const order = points.map((p) => values.indexOf(p));
  return order.includes(-1) ? null : order;
}
/* Can the quick entry show these values, or do they need the typed one? */
export function fitsQuickEntry(round, values) {
  if (values.some((v) => v === null)) return values.every((v) => v === null);
  if (round.kind === "order") return orderFrom(values) !== null;
  if (round.kind === "pick") return total(values) === PENALTY && values.every((v) => v === 0 || v === PENALTY);
  return total(values) === round.sum(values.length) && values.every((v) => v >= 0 && v % round.step === 0);
}
/* A warning for typed values that do not add up; "" = fine. */
export function sumWarning(round, values) {
  if (round.kind === "order") return "";
  const want = round.sum(values.length);
  return total(values) === want ? "" : `D'Zomm ass ${total(values)}, normal sinn et ${want}.`;
}
export function parsePoints(text) {
  const clean = String(text).trim().replace("−", "-");
  if (!/^[+-]?\d{1,2}$/.test(clean)) return null;
  const value = Number(clean);
  return Math.abs(value) <= MAX_POINTS ? value + 0 : null;
}

/* Two phones changed the same game: a round the server already has stays, a round only we have is added. */
export function mergeGames(server, mine) {
  const scores = Object.fromEntries(ROUNDS.map((r) => [r.key, roundDone(server, r.key) ? roundOf(server, r.key) : roundOf(mine, r.key)]));
  return { ...server, scores };
}

/* ---------- statistics over finished games ---------- */
const byDate = (a, b) => String(a.played_at || "").localeCompare(String(b.played_at || ""));
const round1 = (n) => Math.round(n * 10) / 10;

export function statistics(games) {
  const done = games.filter(isComplete).sort(byDate);
  const entries = done.flatMap((game) => {
    const t = totals(game);
    const won = leaders(game);
    return game.players.map((name, i) => ({ name, game, total: t[i], won: won[i], points: ROUNDS.map((r) => roundOf(game, r.key)[i]) }));
  });
  const names = [...new Set(entries.map((e) => e.name))];
  const players = names.map((name) => {
    const own = entries.filter((e) => e.name === name);
    const wins = own.filter((e) => e.won).length;
    let run = 0;
    const streak = own.reduce((best, e) => { run = e.won ? run + 1 : 0; return Math.max(best, run); }, 0);
    return {
      name, games: own.length, wins, rate: Math.round((100 * wins) / own.length), average: round1(total(own.map((e) => e.total)) / own.length),
      rounds: ROUNDS.map((_, k) => round1(total(own.map((e) => e.points[k])) / own.length)),
      streak, kings: own.filter((e) => e.points[3] > 0).length, lastTricks: own.filter((e) => e.points[4] > 0).length,
    };
  }).sort((a, b) => b.wins - a.wins || a.average - b.average);
  const sorted = [...entries].sort((a, b) => a.total - b.total);
  return { count: done.length, players, best: sorted[0] || null, worst: sorted[sorted.length - 1] || null };
}
