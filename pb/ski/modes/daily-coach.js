/* The Dagesfuerderung coach (29 Nov 2026): the daily challenge as a PRODUCER for the reusable guidance display (pb/ski/guide.js: chip, arrow,
 * beam, map + minimap target, pause-menu toggle). This file only knows the challenge: what the next target is (modes/daily-guide.js), the
 * intro card ("Lass fueren") and the result block of the finish card (gemaach / nach eng Kéier / progress). */
import { dayOf, dailyFor, dailyDone, dailyText, dailyProgress, streakNow } from './daily.js';
import { createGuide as createDailyGuide, clockText } from './daily-guide.js';
import { dailyBoard } from './daily-board.js';
import { SERIE } from './goals-view.js';
import { t, locale, localName } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const preciseText = (ms) => { const tenth = Math.floor(ms / 100) / 10, m = Math.floor(tenth / 60); return `${m}:${(tenth % 60).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).padStart(4, '0')}`; };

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
  const name = (tg) => (tg.kind === 'lift' ? t('Lift {name}', { name: localName(tg.lift.name) }) : localName(tg.piste.name));
  const source = {
    progress: () => dg.progressText(store.get()),
    active: () => !!ch && !dailyDone(store.get(), day),
    next(pos) {
      lastPos = pos || lastPos;
      const tg = dg.here ? dg.next(store.get(), lastPos) : null;
      return tg ? { ...tg, name: name(tg) } : null;
    },
    highlight() {
      const pistesOf = ch.type === 'stars' ? (guide.target && guide.target.piste ? [guide.target.piste] : []) : dg.piste ? [dg.piste] : [];
      return { pistes: pistesOf, lifts: dg.lift ? [dg.lift.lift] : [] };
    },
  };
  const wrong = !ch ? null : {
    get show() { return !dg.here && !dailyDone(store.get(), day); },
    get text() { return t('Am Skigebitt {area}', { area: ctx.areaName(ch.rid) }); },
    get line() { return t('Dagesfuerderung: {text}', { text: ctx.areaName(ch.rid) }); },
    get short() { return t('Wiesselen'); },
    get button() { return t("An d'Skigebitt wiesselen"); },
    onSwitch: () => ctx.onSwitch(ch.rid),
  };
  const spec = ch ? { id: 'daily', title: () => dg.title(), get label() { return t('Dagesfuerderung'); }, source, wrong, onTitle: () => coach.showIntro() } : null;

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
      const head = info ? info.head : t('Dagesfuerderung: {text}', { text: dailyText(ch, ctx.areaName(ch.rid)) });
      const headPrefix = t('Dagesfuerderung: {text}', { text: '' });
      const lines = info ? info.lines : [t('Dës Dagesfuerderung ass zu <b>{area}</b>. Wiessel an dat Skigebitt, dann bréngen ech dech op de richtege Plaz.', { area: esc(ctx.areaName(ch.rid)) })];
      const c = document.createElement('div');
      c.className = 'card dgintro';
      c.id = 'dgIntro';
      c.setAttribute('role', 'dialog');
      c.setAttribute('aria-label', t('Dagesfuerderung'));
      c.innerHTML = `<div class="dgk">${t('Dagesfuerderung')}</div><h2>${esc(head.startsWith(headPrefix) ? head.slice(headPrefix.length) : head)}</h2>
        <ul class="dglines">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
        ${info ? `<div class="dgmeta"><span>${t('Fortschrëtt')}: <b>${esc(info.progress)}</b></span><span>${t('Serie')}: ${esc(SERIE(streakNow(store.get(), day)))}</span></div>` : ''}
        <div class="acts">${wrong ? `<button type="button" class="btn primary big" data-a="switch">${t("An d'Skigebitt wiesselen")}</button><button type="button" class="btn" data-a="go">${t('Zou')}</button>` : `<button type="button" class="btn primary big" data-a="go">${t('Lass!')}</button>`}</div>`;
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
        return `<div class="dgresult ok" id="dgResult"><b>${t('Dagesfuerderung gemaach!')}</b><span>${t('Serie')}: ${esc(SERIE(streakNow(progress, day)))}</span><span class="m" id="dgPlace"></span></div>`;
      }
      if (dailyDone(progress, day)) return '';
      if (ch.type === 'time' && dg.piste && piste && ctx.hash5(piste.id) === ch.pisteKey) {
        const mine = assisted ? t('Automatesch gefuer: dës Fuert zielt net.') : ev && ev.ms > 0 && ev.valid ? t('Deng Zäit: {time}.', { time: preciseText(ev.ms) }) : t('Dës Fuert zielt net.');
        return `<div class="dgresult fail" id="dgResult"><b>${t('Dagesfuerderung: ënner {time}', { time: clockText(ch.targetMs) })}</b><span>${mine} ${t('Nach net geschafft.')}</span><button type="button" class="btn primary big" data-a="again" id="dgAgain">${t('Nach eng Kéier?')}</button></div>`;
      }
      if (ch.type === 'combo' && dg.piste && piste && ctx.hash5(piste.id) === ch.pisteKey && dailyProgress(progress, ch).step < 1) {
        return `<div class="dgresult fail" id="dgResult"><b>${t('Dagesfuerderung')}</b><span>${t("Fuer fir d'éischt mam Lift {lift} erop, dann d'Pist {piste}.", { lift: esc(localName(ch.liftName)), piste: esc(localName(ch.pisteName)) })}</span></div>`;
      }
      return `<div class="dgresult step" id="dgResult"><b>${t('Dagesfuerderung')}</b><span>${esc(dg.progressText(progress))}</span></div>`;
    },
    /** The place on today's board under the result ("Klassement: du bass 3. vu 12"); a guest gets the hint. */
    async fillPlace(submit) {
      let el = null;
      try { await submit; } catch (error) { /* the board answers by itself */ }
      const b = await dailyBoard().board(day, ch.type);
      el = document.getElementById('dgPlace');
      if (!el) return;
      el.textContent = b.error === 'guest' ? t('Mell dech am Arcade un, dann stees du am Klassement.') : b.error ? '' : b.me ? t('Klassement: du bass {rank}. vu {total}', { rank: b.me.rank, total: b.total }) : '';
      el.dataset.state = b.error || (b.me ? 'ranked' : 'none');
    },
    dispose() { if (intro) intro.close(); },
  };
  return coach;
}
