/* Navigatioun (29 Nov 2026): the route navigation as a PRODUCER for the reusable guidance display (pb/ski/guide.js). This glues the pure parts
 * (modes/nav.js the engine, modes/nav-run.js the tracker + texts) to the game: it builds the graph on first use, computes a preview for the
 * map card, starts the guidance (chip: "Elo: Pist Rout 34", "Dono: Lift Cote Faure → Pist Schwaarz 36", an arrow + the distance to the next
 * junction, the route on the minimap and the big map, the next lift highlighted), re-routes when the skier leaves the route or takes another
 * lift, says «Ukomm!». Local only (nothing goes on the wire). ctx = {
 *   guide, resort, pistes (createPisteSet), lifts (createLiftNet), height(x, z), getStart() -> { x, z, y? } | { atTop: liftId } | { atBottom: liftId },
 *   toast(text, ms), restore() (put the other producer back on the guide: the daily challenge), onChange(active) } */
import { createNavGraph, formatNavTime, formatNavDist } from './nav.js';
import { createNavTracker, stepText, routeText, turnText, onLine, dispName, NEAREST_POINT } from './nav-run.js';
import { t } from '../i18n.js';

export const NAV_ACCENT = '#e0188c';
const OPT_KEY = 'pb_ski_nav_opts';
const REROUTE_GAP_S = 4;              // s between two automatic re-routes (a flapping position must not hammer the search)
const ARRIVED_HOLD_S = 4;             // s the chip says «Ukomm!» before it goes

const readOpts = () => { try { const o = JSON.parse(localStorage.getItem(OPT_KEY) || '{}'); return { light: !!o.light, noRoutes: !!o.noRoutes }; } catch (error) { return { light: false, noRoutes: false }; } };
const writeOpts = (o) => { try { localStorage.setItem(OPT_KEY, JSON.stringify(o)); } catch (error) { /* this visit only */ } };

export function createNavCoach(ctx) {
  const { guide, resort, pistes, lifts } = ctx;
  let graph = null, opts = readOpts();
  let active = null;               // { target, route, tracker, spec, rerouteT, arrivedT }
  let clock = 0, lastReroute = -99;

  const places = () => [...(resort.places || []), ...(resort.peaks || []).map((p) => ({ ...p, kind: 'peak' }))];
  function getGraph() {
    if (!graph) graph = createNavGraph({ pistes, lifts, places: places(), heightAt: ctx.height, transfers: resort.transfers || null });
    return graph;
  }
  /** Build the graph now (map opened: in the idle time, so the first route does not wait). */
  function warm() { try { getGraph(); } catch (error) { console.warn('[ski] nav graph failed', error); } }

  /** A route from where the skier is to a target: { type: 'lift' | 'piste' | 'place' | 'point', ... }, or the failure (reason, nearest, alt). */
  function plan(target, o = opts, from = null) {
    const g = getGraph();
    return g.route(from || ctx.getStart(), target, { light: o.light, noRoutes: o.noRoutes });
  }

  /** The numbers for the card: lifts, pistes, time, km. */
  function summary(route) {
    const t = route.totals;
    return { lifts: t.lifts, pistes: t.pistes, secs: t.secs, time: formatNavTime(t.secs), len: t.len, km: formatNavDist(t.len), text: routeText(route.steps, 0, 4), steps: route.steps.length };
  }

  const stepName = (s) => (s.type === 'piste' ? s.piste.name : s.type === 'lift' ? s.lift.name : '');
  function makeSpec(a) {
    const tr = () => a.tracker, st = () => a.tracker.state;
    const dest = { x: a.route.target.x, z: a.route.target.z, name: a.route.target.name };
    const hereText = () => st().hint || (st().step && st().step.type === 'arrive' ? t('Do bass du!') : t('Do bass du'));
    const source = {
      progress: () => (st().arrived ? t('Ukomm!') : st().riding ? t('Um Lift') : t('Elo: {step}', { step: stepText(st().step) })),
      active: () => !!active && active === a,
      next: () => {
        const tg = st().target;
        return tg ? { ...tg, label: tg.kind === 'lift' ? t('Lift') : '', hereText: hereText() } : null;
      },
      detail: () => {
        const s = st();
        if (s.arrived) return '';
        const rest = a.route.steps.slice(tr().index + 1, tr().index + 3);
        const hint = s.hint ? `${s.hint}` : '';
        const more = rest.length ? t('Dono: {steps}', { steps: rest.map(stepText).join(' → ') }) : '';
        return [hint, more].filter(Boolean).join(' · ');
      },
      highlight: () => {
        const steps = a.route.steps, i = tr().index;
        const cur = steps[i], pist = cur && cur.type === 'piste' ? [cur.piste] : [];
        const nextLift = steps.slice(i).find((s) => s.type === 'lift');
        return { pistes: pist, lifts: nextLift ? [nextLift.lift] : [] };
      },
      route: () => tr().remaining(),
      dest: () => dest,
      focus: () => { const pts = []; for (const s of tr().steps) for (let i = 0; i + 1 < s.pts.length; i += 6) pts.push([s.pts[i], s.pts[i + 1]]); return pts; },
    };
    return {
      id: 'nav', title: () => t('Navigatioun · {dest} · {time}', { dest: dispName(dest.name) || t('Ziel'), time: formatNavTime(Math.max(30, a.route.totals.secs)) }), label: t('Navigatioun'), source, accent: NAV_ACCENT,
      onStop: () => coach.stop(true), stopText: t('Navigatioun stoppen'), onTitle: () => (ctx.onTitle ? ctx.onTitle() : null),
    };
  }

  function install(route, target) {
    const tracker = createNavTracker(route);
    const a = { target, route, tracker, spec: null, arrivedT: -1 };
    a.spec = makeSpec(a);
    active = a;
    guide.set(a.spec);
    lastReroute = clock;
    document.documentElement.dataset.skiNav = 'on';
    document.documentElement.dataset.skiNavDest = route.target.name || '';
    if (ctx.onChange) ctx.onChange(true);
    return a;
  }

  const coach = {
    warm, plan, summary,
    get opts() { return { ...opts }; },
    setOpts(next) { opts = { light: !!next.light, noRoutes: !!next.noRoutes }; writeOpts(opts); },
    get active() { return !!active; },
    get target() { return active ? active.target : null; },
    get route() { return active ? active.route : null; },
    get tracker() { return active ? active.tracker : null; },
    graph: () => getGraph(),
    search: (q, max) => getGraph().searchTargets(q, max),
    /** Start the guidance on a route made by plan() (or compute it now from `target`). Returns the route or the failure. */
    begin(target, route = null) {
      const r = route || plan(target);
      if (!r || !r.ok) return r;
      install(r, target);
      return r;
    },
    /** Stop: the chip goes, the daily challenge (or nothing) comes back. */
    stop(toast = false) {
      if (!active) return;
      active = null;
      guide.clear();
      document.documentElement.dataset.skiNav = '';
      document.documentElement.dataset.skiNavDest = '';
      if (ctx.restore) ctx.restore();
      if (toast && ctx.toast) ctx.toast(t('Navigatioun gestoppt'), 1800);
      if (ctx.onChange) ctx.onChange(false);
    },
    /** New route to the same target from where he is (opts: the same). Returns the result; false = no route (the guidance stops). */
    reroute(why = 'off', fromOverride = null) {
      if (!active) return null;
      const target = active.target;
      const r = plan(target, opts, fromOverride);
      if (!r.ok) {
        const alt = r.alt && r.alt.ok ? r.alt : null;
        if (alt) { install(alt, { type: 'point', x: r.nearest.x, z: r.nearest.z, name: NEAREST_POINT }); if (ctx.toast) ctx.toast(t('Vun hei net erreechbar: ech féieren dech bis zum nooste Punkt'), 3200); return alt; }
        coach.stop(false);
        if (ctx.toast) ctx.toast(t('Vun hei net erreechbar: Navigatioun gestoppt'), 3200);
        return r;
      }
      install(r, target);
      if (ctx.toast) ctx.toast(why === 'lift' ? t('Aneren Lift: nei Rout gerechent') : why === 'teleport' ? t('Nei Rout gerechent') : t('Vum Wee ofkomm: nei Rout gerechent'), 2600);
      document.documentElement.dataset.skiNavReroutes = String(Number(document.documentElement.dataset.skiNavReroutes || 0) + 1);
      return r;
    },
    /** The skier was put somewhere else (map teleport, «Bei de Lift»): a new route from there, at once. */
    relocated() {
      if (!active) return;
      const st = ctx.getStart();
      if (st && st.x !== undefined && active.route.steps.some((q) => onLine(q.pts, st.x, st.z).d < 60)) return;         // still on the route (the free ride starts at its first lift)
      coach.reroute('teleport');
    },
    /** HUD rate (0.1 s) in the free ride: st = the skier's state, ride = { lift, down } | null. */
    tick(st, dt, ride = null) {
      clock += dt;
      if (!active || !st) return;
      const a = active;
      if (a.arrivedT >= 0) { if (clock - a.arrivedT > ARRIVED_HOLD_S) coach.stop(false); return; }
      const s = a.tracker.update({ x: st.x, z: st.z, ride, dt });
      document.documentElement.dataset.skiNavStep = String(s.index);
      if (s.arrived) {
        a.arrivedT = clock;
        if (ctx.toast) ctx.toast(t('Ukomm!'), 3000);
        document.documentElement.dataset.skiNavArrived = '1';
        return;
      }
      if (s.reroute && clock - lastReroute >= REROUTE_GAP_S) {
        lastReroute = clock;
        if (s.reroute.reason === 'lift') coach.reroute('lift', s.reroute.down ? { atBottom: s.reroute.lift.id } : { atTop: s.reroute.lift.id });
        else coach.reroute('off');
      }
    },
    stepText, turnText, routeText,
  };
  return coach;
}
