/* The Dagesfuerderung coach (29 Nov 2026): the daily challenge as a PRODUCER for the reusable guidance display (pb/ski/guide.js: chip, arrow,
 * beam, map + minimap target, pause-menu toggle). This file only knows the challenge: what the next target is (modes/daily-guide.js), the
 * intro card ("Lass fueren") and the result block of the finish card (gemaach / nach eng Kéier / progress). */
import { dayOf, dailyFor, dailyDone, dailyText, dailyProgress, streakNow } from './daily.js';
import { createGuide as createDailyGuide, clockText } from './daily-guide.js';
import { dailyBoard } from './daily-board.js';
import { SERIE } from './goals-view.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const preciseText = (ms) => { const t = Math.floor(ms / 100) / 10, m = Math.floor(t / 60); return `${m}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`; };

/** ctx = { guide (pb/ski/guide.js), rid, resort, pistes, store, uiRoot, gateAt(p) -> {x,z,heading}, hash5, liftKeyOf(src), areaName(rid), isOpen(p),
 *          maskOf(p), liftByIndex(i), boardSpot(lift), onSwitch(rid), onPause(on) } */
export function createDailyCoach(ctx) {
  const { rid, resort, pistes, store, uiRoot, guide } = ctx;
  const day = dayOf(), ch = dailyFor(day);
  let intro = null;

  const liftOf = (key) => {
    const i = resort.lifts.findIndex((l) => ctx.liftKeyOf(l) === key);
    const lift = i >= 0 ? ctx.liftByIndex(i) : null;
    return lift ? { lift, spot: ctx.boardSpot(lift) } : null;
  };
  const dg = createDailyGuide(ch, {
    rid, pistes: pistes.list, hash5: ctx.hash5, gateOf: ctx.gateAt, liftOf, maskOf: ctx.maskOf, isOpen: ctx.isOpen, areaName: ctx.areaName,
  });
  let lastPos = { x: 0, z: 0 };
  const name = (t) => (t.kind === 'lift' ? `Lift ${t.lift.name}` : t.piste.name);
  const source = {
    progress: () => dg.progressText(store.get()),
    active: () => !!ch && !dailyDone(store.get(), day),
    next(pos) {
      lastPos = pos || lastPos;
      const t = dg.here ? dg.next(store.get(), lastPos) : null;
      return t ? { ...t, name: name(t) } : null;
    },
    highlight() {
      const pistesOf = ch.type === 'stars' ? (guide.target && guide.target.piste ? [guide.target.piste] : []) : dg.piste ? [dg.piste] : [];
      return { pistes: pistesOf, lifts: dg.lift ? [dg.lift.lift] : [] };
    },
  };
  const wrong = !ch ? null : {
    get show() { return !dg.here && !dailyDone(store.get(), day); },
    get text() { return `Am Skigebitt ${ctx.areaName(ch.rid)}`; },
    line: `Dagesfuerderung: ${ctx.areaName(ch.rid)}`,
    short: 'Wiesselen',
    button: "An d'Skigebitt wiesselen",
    onSwitch: () => ctx.onSwitch(ch.rid),
  };
  const spec = ch ? { id: 'daily', title: () => dg.title(), label: 'Dagesfuerderung', source, wrong, onTitle: () => coach.showIntro() } : null;

  const coach = {
    ch, guide: dg, day,
    /** Show the daily challenge on the guidance display (again after another route was shown). */
    activate() { if (spec) guide.set(spec); },
    get enabled() { return guide.enabled; },
    setEnabled(v) { guide.setEnabled(v); },
    get active() { return !!ch && !dailyDone(store.get(), day); },
    get hasTarget() { return !!guide.target; },
    get target() { return guide.target; },
    get beamOn() { return guide.beamOn; },
    /** The first target (where "Lass fueren" puts the player): { kind: 'gate' | 'lift', x, z, heading, piste, lift } or null. */
    startTarget(pos) { lastPos = pos || lastPos; dg.refresh(); return dg.here ? dg.next(store.get(), lastPos) : null; },
    /** After a run / a teleport: the star piste is picked again from where he stands. */
    refresh() { dg.refresh(); },
    mapTarget() { return guide.mapTarget(); },
    miniTarget() { return guide.miniTarget(); },
    tick(st, camYaw, mode) { guide.tick(st, camYaw, mode); },
    frame(time) { guide.frame(time); },

    /** The intro card: what to do, the target, how it counts. onClose runs when it closes (the game was paused behind it). */
    showIntro(onClose = null) {
      if (intro || !ch) { if (onClose) onClose(); return; }
      const info = dg.here ? dg.intro(store.get()) : null;
      const wrong = !dg.here;
      const head = info ? info.head : `Dagesfuerderung: ${dailyText(ch, ctx.areaName(ch.rid))}`;
      const lines = info ? info.lines : [`Dës Dagesfuerderung ass zu <b>${esc(ctx.areaName(ch.rid))}</b>. Wiessel an dat Skigebitt, dann bréngen ech dech op de richtege Plaz.`];
      const c = document.createElement('div');
      c.className = 'card dgintro';
      c.id = 'dgIntro';
      c.setAttribute('role', 'dialog');
      c.setAttribute('aria-label', 'Dagesfuerderung');
      c.innerHTML = `<div class="dgk">Dagesfuerderung</div><h2>${esc(head.replace(/^Dagesfuerderung: /, ''))}</h2>
        <ul class="dglines">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
        ${info ? `<div class="dgmeta"><span>Fortschrëtt: <b>${esc(info.progress)}</b></span><span>Serie: ${esc(SERIE(streakNow(store.get(), day)))}</span></div>` : ''}
        <div class="acts">${wrong ? '<button type="button" class="btn primary big" data-a="switch">An d\'Skigebitt wiesselen</button><button type="button" class="btn" data-a="go">Zou</button>' : '<button type="button" class="btn primary big" data-a="go">Lass!</button>'}</div>`;
      uiRoot.appendChild(c);
      if (ctx.onPause) ctx.onPause(true);
      const close = () => { c.remove(); intro = null; if (ctx.onPause) ctx.onPause(false); if (onClose) onClose(); };
      c.querySelector('[data-a="go"]').addEventListener('click', close);
      const sw = c.querySelector('[data-a="switch"]');
      if (sw) sw.addEventListener('click', () => { c.remove(); intro = null; ctx.onSwitch(ch.rid); });
      c.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      intro = { close };
      (c.querySelector('.primary') || c).focus();
      document.documentElement.dataset.skiDailyIntro = '1';
    },
    closeIntro() { if (intro) { intro.close(); document.documentElement.dataset.skiDailyIntro = '0'; } },
    get introOpen() { return !!intro; },

    /** The block for the finish card of a run: done (gemaach + streak + place), too slow (nach eng Kéier?), a step of the combo / the stars. */
    resultHtml({ done, ev, piste, submit, assisted = false }) {
      if (!ch || !dg.here) return '';
      const progress = store.get();
      if (done) {
        if (submit) void coach.fillPlace(submit);
        return `<div class="dgresult ok" id="dgResult"><b>Dagesfuerderung gemaach!</b><span>Serie: ${esc(SERIE(streakNow(progress, day)))}</span><span class="m" id="dgPlace"></span></div>`;
      }
      if (dailyDone(progress, day)) return '';
      if (ch.type === 'time' && dg.piste && piste && ctx.hash5(piste.id) === ch.pisteKey) {
        const mine = assisted ? 'Automatesch gefuer: dës Fuert zielt net.' : ev && ev.ms > 0 && ev.valid ? `Deng Zäit: ${preciseText(ev.ms)}.` : 'Dës Fuert zielt net.';
        return `<div class="dgresult fail" id="dgResult"><b>Dagesfuerderung: ënner ${clockText(ch.targetMs)}</b><span>${mine} Nach net geschafft.</span><button type="button" class="btn primary big" data-a="again" id="dgAgain">Nach eng Kéier?</button></div>`;
      }
      if (ch.type === 'combo' && dg.piste && piste && ctx.hash5(piste.id) === ch.pisteKey && dailyProgress(progress, ch).step < 1) {
        return `<div class="dgresult fail" id="dgResult"><b>Dagesfuerderung</b><span>Fuer fir d'éischt mam Lift ${esc(ch.liftName)} erop, dann d'Pist ${esc(ch.pisteName)}.</span></div>`;
      }
      return `<div class="dgresult step" id="dgResult"><b>Dagesfuerderung</b><span>${esc(dg.progressText(progress))}</span></div>`;
    },
    /** The place on today's board under the result ("Klassement: du bass 3. vu 12"); a guest gets the hint. */
    async fillPlace(submit) {
      let el = null;
      try { await submit; } catch (error) { /* the board answers by itself */ }
      const b = await dailyBoard().board(day, ch.type);
      el = document.getElementById('dgPlace');
      if (!el) return;
      el.textContent = b.error === 'guest' ? "Mell dech am Arcade un, dann stees du am Klassement." : b.error ? '' : b.me ? `Klassement: du bass ${b.me.rank}. vu ${b.total}` : '';
      el.dataset.state = b.error || (b.me ? 'ranked' : 'none');
    },
    dispose() { if (intro) intro.close(); },
  };
  return coach;
}
