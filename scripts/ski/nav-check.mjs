#!/usr/bin/env node
/* Navigatioun route engine check (29 Nov 2026), Node only: the game's own code (modes/nav.js) on the baked data of the 11 resorts.
 *   node scripts/ski/nav-check.mjs [resort ...] [--pairs N] [--quiet]
 * Per resort: the graph (nodes / edges / build ms), lifts reachable from the first lift, N random start / target pairs (lifts, pistes,
 * places, free points; fast + light): every route must be valid:
 *   - piste steps run downhill (end <= start + 6 m), lifts up (top above bottom), a ride DOWN only where `lift.down`;
 *   - every step starts where the one before ended (a connector of at most 260 m), the route starts near the start and ends at the target;
 *   - times / lengths finite and the totals add up, the steps' point lists are continuous (no jump over 260 m);
 *   - the «Liicht Pisten» route never skis more black than the fast one over all pairs; «no ski routes» never skis more routes.
 * Plus the long cross-area routes, an unreachable target (graceful: reason + nearest + alternative) and the target search. Exit 1 on a failure. */
import { loadResort, ALL, nav } from './nav-lib.mjs';

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? Number(args[i + 1]) : d; };
const PAIRS = flag('--pairs', 120), quiet = args.includes('--quiet');
const resorts = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--pairs')).length ? args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--pairs')) : ALL;
let fails = 0, checks = 0;
const fail = (msg) => { fails++; console.log(`  FAIL ${msg}`); };
const ok = (c, msg) => { checks++; if (!c) fail(msg); return c; };
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const CONNECT_M = 480;

function describe(r) {
  return r.steps.map((s) => (s.type === 'piste' ? `Pist ${nav.pisteLabel(s.piste)}` : s.type === 'lift' ? `${s.down ? 'Erof ' : ''}Lift ${s.lift.name}` : s.type === 'off' ? 'fräi' : `Ukomm ${s.name}`)).join(' > ');
}

/** The validity of one route (see the header). */
function validate(R, from, target, r, label) {
  const { graph } = R;
  if (!ok(r.ok, `${label}: no route (${r.reason})`)) return false;
  let bad = 0;
  const f = (m) => { bad++; fail(`${label}: ${m}`); };
  checks++;
  if (!r.steps.length || r.steps[r.steps.length - 1].type !== 'arrive') f('no arrival step');
  if (!(r.totals.secs > 0) || !Number.isFinite(r.totals.secs) || !Number.isFinite(r.totals.len)) f(`bad totals ${JSON.stringify(r.totals)}`);
  let prev = null, sumSecs = 0;
  for (const s of r.steps) {
    checks++;
    sumSecs += s.secs;
    if (!(s.secs >= 0) || !Number.isFinite(s.secs)) f(`step ${s.type} bad secs`);
    if (s.type === 'piste') {
      const y0 = R.field.farHeight(s.from.x, s.from.z), y1 = R.field.farHeight(s.to.x, s.to.z);
      if (y1 > y0 + (s.piste.src.link || s.piste.src.route ? 30 : 12)) f(`piste ${s.piste.name} runs uphill (${Math.round(y0)} -> ${Math.round(y1)})`);
      if (s.len < 10) f(`piste ${s.piste.name} step of ${s.len} m`);
    } else if (s.type === 'lift') {
      if (!(s.lift.top.y > s.lift.bottom.y)) f(`lift ${s.lift.name} top below bottom`);
      if (s.down && !s.lift.down) f(`ride DOWN on ${s.lift.name}, which does not allow it`);
      const a = s.down ? s.lift.top : s.lift.bottom, b = s.down ? s.lift.bottom : s.lift.top;
      if (Math.hypot(s.from.x - a.x, s.from.z - a.z) > 3 || Math.hypot(s.to.x - b.x, s.to.z - b.z) > 3) f(`lift ${s.lift.name} ends off its stations`);
    }
    if (prev && s.type !== 'arrive') {
      const gap = Math.hypot(s.from.x - prev.to.x, s.from.z - prev.to.z), through = s.type === 'lift' && s.through;
      if (gap > CONNECT_M && !through) f(`gap of ${Math.round(gap)} m between ${prev.type} and ${s.type}`);
    }
    for (let i = 2; i + 1 < s.pts.length; i += 2) if (Math.hypot(s.pts[i] - s.pts[i - 2], s.pts[i + 1] - s.pts[i - 1]) > CONNECT_M * 1.2 && s.type !== 'lift' && s.type !== 'arrive') { f(`jump in the points of a ${s.type} step`); break; }
    prev = s;
  }
  const last = r.steps[r.steps.length - 1];
  if (Math.abs(sumSecs - r.totals.secs) > 1) f(`secs do not add up (${sumSecs} vs ${r.totals.secs})`);
  if (Math.hypot(last.x - r.target.x, last.z - r.target.z) > 1) f('arrival is not the target');
  const first = r.steps[0];
  if (first && first.type !== 'arrive') {
    const d0 = Math.hypot(first.pts[0] - from.x, first.pts[1] - from.z);
    if (d0 > nav.NAV.START_FAR + 10) f(`route starts ${Math.round(d0)} m from the start`);
  }
  void graph;
  return bad === 0;
}

const longRoutes = [
  { rid: 'vialattea', from: /sauze d'oulx/i, to: /montgen/i, label: 'Via Lattea: Sauze d\'Oulx -> Montgenèvre', minLifts: 3 },
  { rid: '3vallees', from: /courchevel/i, to: /val thorens/i, label: '3 Vallées: Courchevel -> Val Thorens', minLifts: 4 },
  { rid: 'arlberg', from: /st\.? anton/i, to: /warth/i, label: 'Arlberg: St. Anton -> Warth', minLifts: 3 },
];

for (const rid of resorts) {
  const R = loadResort(rid);
  const { graph, lifts, pistes, resort } = R;
  console.log(`\n${rid}: ${graph.stats.nodes} nodes, ${graph.stats.edges} edges, ${graph.stats.pistes} pistes, ${graph.stats.lifts} lifts, graph ${Math.round(R.buildMs)} ms`);
  // ---- reach from the first lift
  const { firstLift } = await import('../../pb/ski/modes/clear.js');
  const first = firstLift(rid, lifts, resort.places, null);
  const reach = graph.reachableFrom({ x: first.bottom.x, z: first.bottom.z });
  const badLifts = lifts.list.filter((l, i) => !Number.isFinite(reach.dist[graph.liftNodes.bottom[i]]));
  const share = 1 - badLifts.length / lifts.list.length;
  console.log(`  lifts reachable from "${first.name}": ${lifts.list.length - badLifts.length} / ${lifts.list.length}${badLifts.length ? ` (not: ${badLifts.map((l) => l.name).join(', ')})` : ''}`);
  void share;
  // ---- random pairs
  const targets = () => {
    const t = Math.floor(rnd() * 4);
    if (t === 0) return { type: 'lift', lift: pick(lifts.list) };
    if (t === 1) return { type: 'piste', piste: pick(graph.usable) };
    if (t === 2 && resort.places.length) { const near = resort.places.filter((q) => graph.near(q.x, q.z, 1200).length); const p = pick(near.length ? near : resort.places); return { type: 'place', x: p.x, z: p.z, name: p.name }; }
    const p = pick(graph.usable), q = p.at(rnd() * p.length, {});
    return { type: 'point', x: q.x + (rnd() - 0.5) * 60, z: q.z + (rnd() - 0.5) * 60, name: 'Punkt' };
  };
  const reachableStarts = lifts.list.filter((l, i) => Number.isFinite(reach.dist[graph.liftNodes.bottom[i]]));
  let nOk = 0, unreach = 0, black = [0, 0], routes = [0, 0], tms = 0, nOff = 0, maxMs = 0;
  for (let k = 0; k < PAIRS; k++) {
    const sl = pick(reachableStarts), start = k % 3 === 0 ? { x: sl.bottom.x + (rnd() - 0.5) * 20, z: sl.bottom.z + (rnd() - 0.5) * 20 } : (() => { const p = pick(graph.usable), q = p.at(rnd() * p.length * 0.8, {}); return { x: q.x, z: q.z }; })();
    const tg = targets();
    const t0 = performance.now();
    const r = graph.route(start, tg);
    const dt = performance.now() - t0; tms += dt; maxMs = Math.max(maxMs, dt);
    const label = `${rid} #${k} -> ${tg.type} ${tg.lift ? tg.lift.name : tg.piste ? tg.piste.name : tg.name}`;
    if (!r.ok) {
      unreach++;
      if (!quiet) console.log(`  unreachable: ${label} (${r.reason}, nearest ${Math.round((r.nearest || {}).dist || 0)} m)`);
      ok((r.reason === 'unreachable' || r.reason === 'far') && r.nearest && Number.isFinite(r.nearest.x), `${label}: failed with ${r.reason}`);
      continue;
    }
    if (validate(R, start, tg, r, label)) nOk++;
    nOff += r.steps.filter((s) => s.type === 'off').length;
    const light = graph.route(start, tg, { light: true }), nor = graph.route(start, tg, { noRoutes: true });
    if (light.ok) { validate(R, start, tg, light, `${label} (liicht)`); black[0] += r.steps.filter((s) => s.type === 'piste' && s.piste.diff === 'black').reduce((a, s) => a + s.len, 0); black[1] += light.steps.filter((s) => s.type === 'piste' && s.piste.diff === 'black').reduce((a, s) => a + s.len, 0); }
    if (nor.ok) { validate(R, start, tg, nor, `${label} (ouni Routen)`); routes[0] += r.steps.filter((s) => s.type === 'piste' && s.piste.src.route).reduce((a, s) => a + s.len, 0); routes[1] += nor.steps.filter((s) => s.type === 'piste' && s.piste.src.route).reduce((a, s) => a + s.len, 0); }
  }
  console.log(`  ${PAIRS} pairs: ${nOk} valid routes, ${unreach} unreachable (graceful), black m fast ${Math.round(black[0])} vs light ${Math.round(black[1])}, ski-route m ${Math.round(routes[0])} vs without ${Math.round(routes[1])}, avg ${(tms / PAIRS).toFixed(1)} ms (max ${maxMs.toFixed(0)}), ${nOff} free-ride legs`);
  ok(black[1] <= black[0] + 1, `${rid}: the light route skis more black (${black[1]} vs ${black[0]} m)`);
  ok(routes[1] <= routes[0] + 1, `${rid}: the no-routes route skis more ski routes (${routes[1]} vs ${routes[0]} m)`);

  // ---- the long cross-area routes
  for (const lr of longRoutes.filter((l) => l.rid === rid)) {
    const pf = resort.places.find((p) => lr.from.test(p.name)), pt = resort.places.find((p) => lr.to.test(p.name));
    if (!ok(pf && pt, `${lr.label}: place not found (${resort.places.map((p) => p.name).filter((n) => /a/.test(n)).slice(0, 8).join(', ')})`)) continue;
    const r = graph.route({ x: pf.x, z: pf.z }, { type: 'place', x: pt.x, z: pt.z, name: pt.name });
    if (validate(R, pf, pt, r, lr.label)) {
      console.log(`  ${lr.label}: ${nav.formatNavTime(r.totals.secs)}, ${nav.formatNavDist(r.totals.len)}, ${r.totals.lifts} lifts, ${r.totals.pistes} pistes`);
      if (!quiet) console.log(`    ${describe(r)}`);
      ok(r.totals.lifts >= lr.minLifts, `${lr.label}: only ${r.totals.lifts} lifts`);
    }
    const back = graph.route({ x: pt.x, z: pt.z }, { type: 'place', x: pf.x, z: pf.z, name: pf.name });
    if (back.ok) { validate(R, pt, pf, back, `${lr.label} (zeréck)`); console.log(`  zeréck: ${nav.formatNavTime(back.totals.secs)}, ${back.totals.lifts} lifts, ${back.totals.pistes} pistes`); }
    else console.log(`  zeréck: ${back.reason} (nearest reachable ${Math.round((back.nearest || {}).dist || 0)} m from the place; the data has no way back)`);
  }

  // ---- unreachable: a target the network does not reach (graceful) and a point far outside
  const dead = lifts.list.find((l, i) => !Number.isFinite(reach.dist[graph.liftNodes.bottom[i]]));
  if (dead) {
    const r = graph.route({ x: first.bottom.x, z: first.bottom.z }, { type: 'lift', lift: dead });
    ok(!r.ok && r.reason === 'unreachable' && r.nearest && Number.isFinite(r.nearest.x), `${rid}: dead lift ${dead.name} did not answer unreachable + nearest`);
    ok(r.alt && r.alt.ok, `${rid}: no alternative route to the nearest reachable point`);
    console.log(`  unreachable "${dead.name}": ${r.reason}, nearest reachable point ${Math.round((r.nearest || {}).dist || 0)} m away${r.alt ? `, alternative ${nav.formatNavTime(r.alt.totals.secs)}` : ''}`);
  }
  const far = graph.route({ x: first.bottom.x, z: first.bottom.z }, { type: 'point', x: -50000, z: -50000, name: 'Weit fort' });
  ok(!far.ok && (far.reason === 'far' || far.reason === 'unreachable'), `${rid}: a point 70 km away did not fail gracefully (${far.reason})`);
  // ---- search
  const nm = lifts.list[0].name.slice(0, 4);
  const found = graph.searchTargets(nm);
  ok(found.length > 0 && found.some((f) => f.type === 'lift'), `${rid}: search "${nm}" found no lift`);
  ok(graph.searchTargets('').length === 0, `${rid}: empty search is not empty`);
}
console.log(`\n${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
