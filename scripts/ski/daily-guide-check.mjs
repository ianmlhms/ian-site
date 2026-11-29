/* Node check of the daily guide logic (pb/ski/modes/daily-guide.js, 29 Nov 2026): next target per kind, the progress texts, the distance
 * and arrow maths. Run: node scripts/ski/daily-guide-check.mjs */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../pb/ski");
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const G = await imp("modes/daily-guide.js"), D = await imp("modes/daily.js"), { hash5 } = await imp("modes/challenges.js");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };

ok(G.distText(340) === "340 m" && G.distText(1234) === "1,2 km" && G.distText(4) === "0 m", "distText");
ok(G.clockText(91000) === "1:31", "clockText");
ok(G.relativeDeg(0, 0, 0, 100, 0) === 0, "straight ahead");
ok(G.relativeDeg(0, 0, 0, 0, 100) === 90, "target clockwise (z south) = right");
ok(Math.abs(G.relativeDeg(0, 0, 0, -100, 0)) === 180, "behind");

const mk = (id, x, len = 900) => ({ id, name: id, diff: "blue", length: len, top: { x, z: 0 }, bottom: { x, z: 500 } });
const pistes = [mk("a", 0), mk("b", 1000), mk("c", 3000)];
const masks = new Map([["a", 7], ["b", 1], ["c", 0]]);
const deps = (rid) => ({
  rid, pistes, hash5, gateOf: (p) => ({ x: p.top.x, z: 0, heading: 0 }), liftOf: () => ({ lift: { name: "L" }, spot: { x: 5, z: 5, heading: 0 } }),
  maskOf: (p) => masks.get(p.id) || 0, isOpen: () => true, areaName: (r) => r,
});
const day = "2026-12-01";
const stars = { day, type: "stars", rid: "killy", n: 5 };
const gs = G.createGuide(stars, deps("killy"));
const t1 = gs.next({}, { x: 900, z: 0 });
ok(t1 && t1.piste.id === "b", "stars: the nearest piste with a missing star (a is full)");
masks.set("b", 7);
const t2 = gs.next({}, { x: 900, z: 0 });
ok(t2 && t2.piste.id === "c", "stars: moves on when the remembered piste is full");
ok(gs.progressText({}) === "Stäre 0/5", "stars progress");
ok(G.createGuide({ ...stars, rid: "laax" }, deps("killy")).next({}, { x: 0, z: 0 }) === null, "another area: no target");

const combo = { day, type: "combo", rid: "killy", liftKey: "k", liftName: "L", pisteKey: hash5("b"), pisteName: "b" };
const gc = G.createGuide(combo, deps("killy"));
ok(gc.next({}, { x: 0, z: 0 }).kind === "lift", "combo: the lift first");
const after = { daily: { d: day, n: 0, s: 1, last: 0, streak: 0, best: 0 } };
ok(gc.next(after, { x: 0, z: 0 }).kind === "gate" && gc.progressText(after) === "Lift ✓ · Pist 0/1", "combo: then the piste, progress");
ok(gc.next({ daily: { last: D.dayNumber(day), streak: 1, best: 1, d: day, n: 0, s: 1 } }, { x: 0, z: 0 }) === null, "done: nothing to go to");

const time = { day, type: "time", rid: "killy", pisteKey: hash5("a"), pisteName: "a", targetMs: 91000 };
const gt = G.createGuide(time, deps("killy"));
ok(gt.next({}, { x: 0, z: 0 }).piste.id === "a" && /ënner 1:31 · 0,9 km/.test(gt.title()), `time: gate + title "${gt.title()}"`);
ok(gt.intro({}).lines.length >= 3, "intro lines");
console.log(fails ? `${fails} FAILED` : "daily-guide-check: all ok");
process.exit(fails ? 1 : 0);
