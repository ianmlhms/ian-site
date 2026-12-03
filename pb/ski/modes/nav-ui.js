/* Navigatioun (29 Nov 2026): the map side. A «🧭 Navigatioun» button on the big map opens a search (type a lift, a piste or a place, tap a match);
 * a tap on a lift / a piste / a place / a long press on any point gives «Hei hi navigéieren» (explore.js card, the piste card, map.js long press);
 * all of them end in showFor(target): the card with the route summary (lifts, pistes, time, km, the steps), the options «Séier» / «Liicht Pisten» /
 * «Ouni Skirouten», the route drawn on the map, and «Lass fueren». Unreachable: «Vun hei net erreechbar» + the nearest reachable point.
 * While a navigation runs the strip «Navigatioun → <where> · Stoppen» shows. iPad touch: every control is >= 44 px. Luxembourgish. */
import { NAV_ACCENT } from './nav-coach.js';
import { diffLabel, dispName, NEAREST_POINT } from './nav-run.js';
import { t, labels, locale, localName } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KIND_LB = labels({ village: 'Duerf', town: 'Stad', hamlet: 'Weiler', peak: 'Bierg', locality: 'Plaz', farm: 'Bauerenhaff', hut: 'Hütt' });
const MAX_RESULTS = 7;

/** ctx = { mapEl (the .mapbox), pisteMap, coach, startNote() -> text or '', onGo(target, route), onStop(), onSearchOpen? } */
export function createNavUi(ctx) {
  const { mapEl, pisteMap, coach } = ctx;
  const ui = document.createElement('div');
  ui.className = 'navui';
  ui.innerHTML = `<button type="button" class="btn navbtn" id="navOpen" aria-label="${t('Navigatioun: wuer wëlls du hin?')}">🧭 ${t('Navigatioun')}</button>
    <div class="navsearch" id="navSearch" hidden>
      <input id="navQ" type="search" placeholder="${t('Lift, Pist oder Uertschaft …')}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="${t('Zil sichen')}">
      <div class="navres" id="navRes" role="listbox" aria-label="${t('Treffer')}"></div>
    </div>
    <div class="navstrip" id="navStrip" hidden><span class="navs" id="navStripText"></span><button type="button" class="btn" id="navStripStop">${t('Stoppen')}</button></div>
    <div class="navcard" id="navCard" role="dialog" aria-label="${t('Navigatioun')}" hidden>
      <button type="button" class="mcclose" id="navClose" aria-label="${t('Zoumaachen')}">✕</button>
      <h3><span class="navic" aria-hidden="true">🧭</span><span id="navDest"></span></h3>
      <div class="navsum" id="navSum"></div>
      <div class="navtext" id="navText"></div>
      <div class="navwarn" id="navWarn" hidden></div>
      <div class="navopts" id="navOpts" role="group" aria-label="${t('Optiounen')}"><button type="button" data-o="fast">${t('Séier')}</button><button type="button" data-o="light">${t('Liicht Pisten')}</button><button type="button" data-o="routes">${t('Ouni Routen')}</button></div>
      <div class="acts"><button type="button" class="btn primary big" id="navGo">${t('Lass fueren')}</button><button type="button" class="btn" id="navAlt" hidden>${t('Bis dohin')}</button></div>
    </div>`;
  mapEl.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  let target = null, route = null, result = null, open = false, resultTimer = 0;

  const setOpen = (v) => {
    open = v;
    $('#navSearch').hidden = !v;
    $('#navOpen').classList.toggle('on', v);
    document.documentElement.dataset.skiNavSearch = v ? '1' : '';
    if (v) { coach.warm(); const q = $('#navQ'); q.value = ''; renderResults([]); setTimeout(() => q.focus({ preventScroll: true }), 30); }
  };
  const restoreMap = () => { pisteMap.setTarget(ctx.guideTarget ? ctx.guideTarget() : null); };

  function renderResults(list) {
    const box = $('#navRes');
    box.innerHTML = list.map((r, i) => {
      const sub = r.type === 'lift' ? t('Lift · {m} m', { m: Math.round(r.lift.top.y) }) : r.type === 'piste' ? t('{diff} Pist · {km} km', { diff: diffLabel(r.piste.diff), km: (r.piste.length / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : `${KIND_LB[r.place.kind] || t('Plaz')}${r.place.ele ? ` · ${r.place.ele} m` : ''}`;
      const chip = r.type === 'piste' ? `<span class="chip ${r.piste.diff}"></span>` : r.type === 'lift' ? '<span class="navi">🚡</span>' : '<span class="navi">📍</span>';
      return `<button type="button" class="navrow" role="option" data-i="${i}">${chip}<span class="n">${esc(localName(r.name))}</span><span class="m">${esc(sub)}</span></button>`;
    }).join('') || ($('#navQ').value.trim() ? `<div class="navnone">${t('Näischt fonnt')}</div>` : `<div class="navnone">${t('Tipp den Numm vun engem Lift, enger Pist oder enger Uertschaft.')}</div>`);
    box._list = list;
  }
  $('#navOpen').addEventListener('click', () => setOpen(!open));
  $('#navQ').addEventListener('input', () => { clearTimeout(resultTimer); resultTimer = setTimeout(() => renderResults(coach.search($('#navQ').value, MAX_RESULTS)), 60); });
  $('#navQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const l = coach.search($('#navQ').value, MAX_RESULTS); if (l[0]) { e.preventDefault(); choose(l[0]); } } else if (e.key === 'Escape') setOpen(false); });
  $('#navRes').addEventListener('click', (e) => { const b = e.target.closest('.navrow'); if (b) { const r = $('#navRes')._list[Number(b.dataset.i)]; if (r) choose(r); } });

  /** A match of the search -> the target of the engine. */
  function choose(r) {
    setOpen(false);
    $('#navQ').blur();
    if (r.type === 'lift') showFor({ type: 'lift', lift: r.lift });
    else if (r.type === 'piste') showFor({ type: 'piste', piste: r.piste });
    else showFor({ type: 'place', x: r.x, z: r.z, name: r.name, kind: r.place.kind });
  }

  const optsOn = () => coach.opts;
  function paintOpts() {
    const o = optsOn();
    $('#navOpts [data-o="fast"]').classList.toggle('on', !o.light);
    $('#navOpts [data-o="light"]').classList.toggle('on', o.light);
    $('#navOpts [data-o="routes"]').classList.toggle('on', o.noRoutes);
    $('#navOpts [data-o="routes"]').setAttribute('aria-pressed', o.noRoutes ? 'true' : 'false');
  }
  $('#navOpts').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const o = optsOn();
    if (b.dataset.o === 'fast') o.light = false; else if (b.dataset.o === 'light') o.light = true; else o.noRoutes = !o.noRoutes;
    coach.setOpts(o); paintOpts();
    if (target) compute();
  });

  const targetName = (tg) => (tg.type === 'lift' ? localName(tg.lift.name) : tg.type === 'piste' ? localName(tg.piste.name) : dispName(tg.name) || t('Punkt'));
  function compute() {
    if (!target) return;
    result = coach.plan(target);
    const card = $('#navCard');
    card.hidden = false;
    document.documentElement.dataset.skiNavCard = result.ok ? 'route' : result.reason || 'fail';
    $('#navDest').textContent = targetName(target);
    const warn = $('#navWarn'), note = ctx.startNote ? ctx.startNote() : '';
    $('#navAlt').hidden = true;
    if (result.ok) {
      route = result;
      const sm = coach.summary(result);
      $('#navSum').innerHTML = `<span><b>${sm.time}</b> ${t('Zäit')}</span><span><b>${sm.lifts}</b> ${sm.lifts === 1 ? t('Lift') : t('Lifte')}</span><span><b>${sm.pistes}</b> ${sm.pistes === 1 ? t('Pist') : t('Pisten')}</span><span><b>${sm.km}</b></span>`;
      $('#navText').textContent = sm.text;
      warn.hidden = !note; warn.textContent = note;
      $('#navGo').disabled = false;
      pisteMap.setTarget(previewTarget(result));
      fitRoute(result);
    } else {
      route = null;
      $('#navSum').innerHTML = '';
      $('#navText').textContent = '';
      warn.hidden = false;
      const n = result.nearest;
      warn.innerHTML = `<b>${t('Vun hei net erreechbar.')}</b>${n ? ` ${t('Deen nooste erreechbare Punkt ass {m} m vum Zil ewech.', { m: Math.round(n.dist / 10) * 10 })}` : ''}`;
      $('#navGo').disabled = true;
      if (result.alt) {
        $('#navAlt').hidden = false;
        const sm = coach.summary(result.alt);
        $('#navText').textContent = t('Bis dohin: {text} ({time})', { text: sm.text, time: sm.time });
        pisteMap.setTarget(previewTarget(result.alt));
        fitRoute(result.alt);
      } else restoreMap();
    }
    paintOpts();
  }
  function previewTarget(r) {
    const d = { x: r.target.x, z: r.target.z, name: r.target.name };
    return { x: d.x, z: d.z, kind: 'point', label: t('Navigatioun'), sub: d.name || '', pistes: [], lifts: [], focus: null, route: r.steps.map((s) => ({ kind: s.type, pts: s.pts })), dest: d, accent: NAV_ACCENT };
  }
  function fitRoute(r) {
    const pts = []; for (const s of r.steps) for (let i = 0; i + 1 < s.pts.length; i += 4) pts.push([s.pts[i], s.pts[i + 1]]);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    pisteMap.focusBox(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), 700);
  }

  /** Show the card for a target ({ type: 'lift', lift } | { type: 'piste', piste } | { type: 'place' | 'point', x, z, name }). */
  function showFor(t) {
    target = t;
    setOpen(false);
    compute();
  }
  function close() { target = null; route = null; result = null; $('#navCard').hidden = true; document.documentElement.dataset.skiNavCard = ''; restoreMap(); }
  $('#navClose').addEventListener('click', close);
  $('#navGo').addEventListener('click', () => { if (!route || !target) return; const t = target, r = route; $('#navCard').hidden = true; document.documentElement.dataset.skiNavCard = ''; ctx.onGo(t, r); });
  $('#navAlt').addEventListener('click', () => {
    if (!result || !result.alt) return;
    const t = { type: 'point', x: result.nearest.x, z: result.nearest.z, name: NEAREST_POINT }, r = result.alt;
    $('#navCard').hidden = true; document.documentElement.dataset.skiNavCard = ''; ctx.onGo(t, r);
  });
  $('#navStripStop').addEventListener('click', () => { ctx.onStop(); refreshStrip(); });

  function refreshStrip() {
    const on = coach.active, s = $('#navStrip');
    s.hidden = !on;
    if (on) $('#navStripText').textContent = `🧭 ${t('Navigatioun')} → ${coach.route ? dispName(coach.route.target.name) : ''}`;
  }
  refreshStrip();
  paintOpts();
  return {
    showFor, close, refreshStrip, setOpen,
    get open() { return open; },
    get cardOpen() { return !$('#navCard').hidden; },
    dispose() { ui.remove(); },
  };
}
