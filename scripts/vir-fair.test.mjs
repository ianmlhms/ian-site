// node --test scripts/vir-fair.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { balance, counts, lastFront, reversed, suggest, tripDelta } from "../vir-fair.js";

const leg = (min, extra = {}) => ({ min, a: true, b: true, adult: false, front: null, ...extra });
const trip = (legs, extra = {}) => ({ legs, deleted_at: null, ...extra });

test("no stops: one brother gets all of it, the one behind", () => {
  assert.deepEqual(suggest([leg(20)], 5), { fronts: ["b"], after: -15, swaps: 0 });
  assert.deepEqual(suggest([leg(20)], -5), { fronts: ["a"], after: 15, swaps: 0 });
  assert.equal(suggest([leg(20)], 0, "a").fronts[0], "b");
});

test("several stops: closest to even", () => {
  const r = suggest([leg(10), leg(25), leg(15)], 0);
  assert.equal(r.after, 0);
  assert.deepEqual(r.fronts, ["a", "b", "a"]);
  assert.equal(suggest([leg(30), leg(10), leg(10)], -10).after, 0);
});

test("ties: fewer swaps wins", () => {
  const r = suggest([leg(10), leg(10), leg(10), leg(10)], 0);
  assert.equal(r.after, 0);
  assert.equal(r.swaps, 1);
});

test("large old imbalance: the one behind gets every leg", () => {
  assert.deepEqual(suggest([leg(10), leg(20)], 500), { fronts: ["b", "b"], after: 470, swaps: 0 });
});

test("legs that do not count", () => {
  const legs = [leg(60, { adult: true }), leg(30, { b: false }), leg(10), leg(5, { a: false, b: false })];
  assert.deepEqual(legs.map(counts), [false, false, true, false]);
  assert.deepEqual(suggest(legs, 0).fronts, [null, "a", "a", null]);
  assert.equal(suggest(legs, 0).after, 10);
  assert.equal(tripDelta([leg(60, { adult: true, front: "a" }), leg(30, { b: false, front: "a" })]), 0);
});

test("corrected and deleted trips change the balance", () => {
  const first = trip([leg(20, { front: "a" })]);
  const second = trip([leg(15, { front: "b" })]);
  assert.equal(balance([first, second]), 5);
  const corrected = trip([leg(20, { front: "b" })]);
  assert.equal(balance([corrected, second]), -35);
  assert.equal(balance([{ ...first, deleted_at: "2026-12-21" }, second]), -15);
  assert.equal(lastFront([first, trip(second.legs, { deleted_at: "x" })]), "a");
});

test("way back reverses the legs and does not touch the input", () => {
  const legs = [leg(10, { from: "h", to: "x", front: "a" }), leg(20, { from: "x", to: "y", front: "b" })];
  const copy = structuredClone(legs);
  assert.deepEqual(reversed(legs).map((l) => [l.from, l.to, l.min, l.front]), [["y", "x", 20, null], ["x", "h", 10, null]]);
  suggest(legs, 3);
  assert.deepEqual(legs, copy);
});
