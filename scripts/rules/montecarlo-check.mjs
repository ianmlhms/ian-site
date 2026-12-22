/* Self-check of montecarlo-rules.js (invented players). Run: node scripts/rules/montecarlo-check.mjs */
import assert from "node:assert/strict";
import * as R from "../../montecarlo-rules.js";

const game = (players, rows, played_at = "2026-01-01") => ({ id: "x", played_at, players, scores: Object.fromEntries(R.ROUNDS.map((r, i) => [r.key, rows[i] || players.map(() => null)])) });
const abc = ["Anna", "Ben", "Cleo"];
const full = game(abc, [[3, 3, 2], [1, 5, 0], [6, 0, 2], [0, 8, 0], [8, 0, 0], [-8, 0, 8]]);

assert.deepEqual(R.totals(full), [10, 16, 12]);
assert.deepEqual(R.leaders(full), [true, false, false]);
assert.equal(R.isComplete(full), true);
assert.equal(R.nextRound(game(abc, [[3, 3, 2]])).key, "haerz");
assert.equal(R.isComplete(game(abc, [[3, 3, null]])), false);
assert.deepEqual(R.orderPoints(3, [2, 0, 1]), [0, 8, -8]);
assert.deepEqual(R.orderFrom([0, 8, -8]), [2, 0, 1]);
assert.equal(R.orderFrom([0, 8, 16]), null);
for (const [n, points] of Object.entries(R.ORDER_POINTS)) assert.equal(new Set(points).size, Number(n));
assert.deepEqual(R.pickPoints(4, 2), [0, 0, 8, 0]);
const [tricks, hearts, queens, king] = R.ROUNDS;
assert.equal(R.fitsQuickEntry(hearts, [6, 0, 0]), true);
assert.equal(R.fitsQuickEntry(hearts, [6, 2, 0]), false);
assert.equal(R.fitsQuickEntry(queens, [3, 5, 0]), false);
assert.equal(R.fitsQuickEntry(king, [10, 0, 0]), false);
assert.equal(R.sumWarning(tricks, [4, 4, 0]), "");
assert.match(R.sumWarning(tricks, [4, 3, 0]), /7.*8/);
assert.deepEqual(["-8", "−8", "+4", "0", "", "x", "123", "1.5"].map(R.parsePoints), [-8, -8, 4, 0, null, null, null, null]);

// two phones: the server's finished round wins, a round only we have is kept
const merged = R.mergeGames({ ...game(abc, [[8, 0, 0]]), rev: 4 }, { ...game(abc, [[0, 8, 0], [6, 0, 0]]), rev: 2 });
assert.deepEqual([merged.rev, merged.scores.streech, merged.scores.haerz], [4, [8, 0, 0], [6, 0, 0]]);

const second = game(abc, [[0, 0, 8], [0, 0, 6], [0, 0, 8], [0, 0, 8], [0, 0, 8], [-8, 0, 8]], "2026-02-01");
const s = R.statistics([second, full, game(abc, [[8, 0, 0]])]);
assert.equal(s.count, 2);
assert.deepEqual([s.players[0].name, s.players[0].wins, s.players[0].rate, s.players[0].streak, s.players[0].average], ["Anna", 2, 100, 2, 1]);
assert.deepEqual([s.best.total, s.worst.total, s.worst.name], [-8, 46, "Cleo"]);
assert.equal(R.statistics([]).best, null);
console.log("montecarlo rules: ok");
