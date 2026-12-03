/* Navigatioun (29 Nov 2026): following a route. Pure (no DOM): the texts of the steps and the tracker that says, from where the skier is
 * and whether he rides a lift, which step he is on, what the next target is, whether he arrived and whether the route has to be
 * computed again (he left it for a few seconds / took another lift). Node-tested by scripts/ski/nav-check.mjs (a simulated skier). */
import { pisteLabel } from './nav.js';
import { t, labels, localName } from '../i18n.js';

export const RUN = Object.freeze({
  OFF_M: 60,            // m from the step's line: off the route ...
  OFF_S: 3,             // ... for this many seconds = a new route (far off: at once)
  FAR_M: 260,
  END_M: 30,            // m from a step's end = the step is done
  ARRIVE_M: 40,
  SKIP_M: 20,           // m from the NEXT step's line while off the current one = the corner was cut
  HINT_M: 160,          // m before a junction the turn is told
});

const DIFF_LB = labels({ green: 'Gréng', blue: 'Blo', red: 'Rout', black: 'Schwaarz' });
/** What a transfer is called in the guidance. */
const BUS_LB = labels({ bus: 'Bus', train: 'Zuch', shuttle: 'Shuttle' });
/** The automatic target name of the nearest reachable point (kept in Luxembourgish as data; shown through this). */
export const NEAREST_POINT = 'Nooste Punkt';
export const dispName = (name) => (name === NEAREST_POINT ? t(NEAREST_POINT) : localName(name));
export const diffLabel = (d) => DIFF_LB[d] || '';

/** "Pist Rout 34" / "Lift Cote Faure" / "Lift Cote Faure erof" / "Fräi fueren" / "Ukomm: Val Thorens". */
export function stepText(s) {
  if (!s) return '';
  if (s.type === 'piste') return t('Pist {name}', { name: localName(pisteLabel(s.piste)) });
  if (s.type === 'lift') return s.down ? t('Lift {name} erof', { name: localName(s.lift.name) }) : s.through ? t('Weider mam Lift {name}', { name: localName(s.lift.name) }) : t('Lift {name}', { name: localName(s.lift.name) });
  if (s.type === 'bus') return t('{kind}: {from} → {to}, ~{min} Min', { kind: BUS_LB[s.bus.kind] || t('Bus'), from: s.bus.from.name, to: s.bus.to.name, min: s.bus.min });
  if (s.type === 'off') return s.along ? t('Laanscht de Lift {name} erof', { name: localName(s.along.name) }) : t('Fräi fueren');
  return t('Ukomm: {name}', { name: dispName(s.name) || t('Ziel') });
}
/** "Lénks: Rout 41" for a step that starts with a turn ('' when there is none worth telling). */
export function turnText(s) {
  if (!s || !s.turn || s.type !== 'piste') return '';
  const w = s.turn.dir === 'straight' ? t('Riichtaus') : s.turn.dir === 'left' ? (s.turn.sharp ? t('Schaarf lénks') : t('Lénks')) : (s.turn.sharp ? t('Schaarf riets') : t('Riets'));
  return `${w}: ${pisteLabel(s.piste)}`;
}
/** "Pist Rout 34 → Lift Cote Faure → Pist Schwaarz 36" from step `from` on, `n` steps (the arrival counts as one, a "…" when more follow). */
export function routeText(steps, from = 0, n = 3) {
  const rest = steps.slice(from).filter((s) => s.type !== 'off' || s.along || true);
  const part = rest.slice(0, n).map(stepText);
  return part.join(' → ') + (rest.length > n ? ' …' : '');
}

/** Distance of (x, z) to a flat polyline: { d, along (m from its start to the foot point), len }. */
export function onLine(pts, x, z) {
  let best = Infinity, along = 0, acc = 0, at = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], az = pts[i + 1], dx = pts[i + 2] - ax, dz = pts[i + 3] - az, L2 = dx * dx + dz * dz, L = Math.sqrt(L2);
    const t = L2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; at = acc + t * L; }
    acc += L;
  }
  if (!Number.isFinite(best)) best = pts.length >= 2 ? Math.hypot(x - pts[0], z - pts[1]) : Infinity;
  return { d: best, along: at, len: acc };
}

/** Follow `route` (from nav.js route()): update({ x, z, ride: { lift, down } | null, dt }) at the HUD rate. */
export function createNavTracker(route, opts = {}) {
  const cfg = { ...RUN, ...opts };
  const steps = route.steps, n = steps.length;
  const originLift = route.from && route.from.lift ? route.from.lift : null;           // started on a lift: its ride is the way here, not a step
  let i = 0, offT = 0, ridingStep = -1, ended = false, rerouteAsked = null, arrived = false;
  const state = { index: 0, step: steps[0], target: null, dist: 0, off: 0, riding: false, arrived: false, reroute: null, hint: '' };

  const targetOf = (s, riding) => {
    if (s.type === 'lift') return riding ? { kind: 'point', x: s.to.x, z: s.to.z, name: t('Uewen: {name}', { name: localName(s.lift.name) }) } : { kind: 'lift', x: s.from.x, z: s.from.z, lift: s.lift, name: t('Lift {name}', { name: localName(s.lift.name) }) };
    if (s.type === 'arrive') return { kind: 'point', x: s.x, z: s.z, name: dispName(s.name) };
    if (s.type === 'bus') return { kind: 'bus', x: s.from.x, z: s.from.z, name: stepText(s) };                // walk / ski to the stop first
    const nxt = steps[steps.indexOf(s) + 1];
    return { kind: 'point', x: s.to.x, z: s.to.z, name: nxt ? stepText(nxt) : stepText(s) };
  };
  const findLift = (lift, down, from) => { for (let k = from; k < Math.min(n, from + 4); k++) if (steps[k].type === 'lift' && steps[k].lift.index === lift.index && !!steps[k].down === !!down) return k; return -1; };

  function update({ x, z, ride = null, dt = 0.1 }) {
    if (arrived) return state;
    state.reroute = null;
    if (ride && ride.lift) {
      const k = findLift(ride.lift, ride.down, i);
      if (k >= 0) { i = k; ridingStep = k; offT = 0; rerouteAsked = null; }
      else if (originLift && ride.lift.id === originLift && i === 0) { ridingStep = -2; offT = 0; }          // the ride we started on
      else if (rerouteAsked !== ride.lift.id) { rerouteAsked = ride.lift.id; state.reroute = { reason: 'lift', lift: ride.lift, down: !!ride.down }; }
      state.riding = true;
    } else {
      if (ridingStep >= 0) { i = Math.min(n - 1, ridingStep + 1); ridingStep = -1; offT = 0; }          // the ride ended: on to the next step
      else if (ridingStep === -2) { ridingStep = -1; offT = 0; }
      state.riding = false;
      // steps whose end he has reached (a lift step ends with its ride, the arrival with arriving)
      for (let guard = 0; guard < n && i < n - 1; guard++) {
        const s = steps[i];
        if (s.type === 'lift') break;
        if (Math.hypot(s.to.x - x, s.to.z - z) <= cfg.END_M) { i++; offT = 0; } else break;
      }
      // the corner was cut: he is on the next step's line and away from this one
      if (i < n - 1 && steps[i].type !== 'lift') {
        const here = onLine(steps[i].pts, x, z).d, next = steps[i + 1];
        if (here > cfg.OFF_M * 0.75 && next.type !== 'lift' && onLine(next.pts, x, z).d <= cfg.SKIP_M) { i++; offT = 0; }
      }
      const s = steps[i];
      if (s.type === 'arrive' && Math.hypot(s.x - x, s.z - z) <= cfg.ARRIVE_M) { arrived = true; }
      // off the route
      const d = onLine(s.pts, x, z).d;
      state.off = d;
      if (d > cfg.OFF_M) offT += dt; else offT = Math.max(0, offT - dt);
      if (!arrived && (offT >= cfg.OFF_S || d > cfg.FAR_M)) { state.reroute = { reason: 'off' }; offT = 0; }
    }
    const s = steps[Math.min(i, n - 1)];
    state.index = i; state.step = s; state.arrived = arrived;
    state.target = ridingStep === -2 ? { kind: 'point', x: s.pts[0], z: s.pts[1], name: t('Uewen') } : targetOf(s, state.riding && s.type === 'lift');
    state.dist = Math.hypot(state.target.x - x, state.target.z - z);
    if (s.type !== 'lift' && s.type !== 'arrive' && s.type !== 'bus' && !state.riding && ridingStep !== -2) {                            // the way left along the step's own line is the better distance
      const o = onLine(s.pts, x, z);
      if (o.d < cfg.OFF_M) state.dist = Math.max(0, o.len - o.along);
    }
    const next = steps[i + 1];
    state.hint = next && state.dist <= cfg.HINT_M && !state.riding && s.type === 'piste' ? turnText(next) : '';
    return state;
  }
  return {
    route, update, steps,
    get index() { return i; }, get arrived() { return arrived; }, get riding() { return ridingStep !== -1; }, get state() { return state; },
    /** The route from the current step on (flat point lists with the step type), for the map. */
    remaining() { return steps.slice(Math.min(i, n - 1)).map((s) => ({ kind: s.type, pts: s.pts })); },
  };
}
