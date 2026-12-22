/* The screens and the HUD (DOM only; main.js owns the game). Plain Luxembourgish, short words.
 *   resort picker -> piste map (+ weather, time of day, Grafik) -> HUD while skiing -> finish card / pause menu */
import { DIFF, DIFF_IDS } from './config.js';
import { showResorts } from './picker.js';
import { TIME_IDS, WEATHER_IDS, TIME_LABEL, WEATHER_LABEL, WEATHER_ICON, TIME_ICON } from './env.js';
import { formatTime, formatClock } from './progress.js';
import { gearSegHtml, markGear } from './modes/gear.js';
import { t, labels, localName } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (html) => { const tpl = document.createElement('template'); tpl.innerHTML = html.trim(); return tpl.content.firstElementChild; };
export const DIFF_LB = labels({ green: 'Gréng', blue: 'Blo', red: 'Rout', black: 'Schwaarz' });

/** The outfit choice: one swatch per colour set (jacket + accent), the name for screen readers. */
function outfitRow(outfits, id, isOpen, packId) {
  if (!outfits.length) return '';
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  // round 4A: outfits with a `stars` field open at that total of stars; locked ones show the number
  return `<div class="setrow"><span>${t('Kleedung')}</span><div class="seg outfit-pick"><div class="seg swatches" id="${id}">${outfits.map((o) => { const open = isOpen(o); return `<button type="button" data-v="${o.id}" ${open ? '' : 'disabled class="locked"'} aria-label="${esc(t(o.name))}${open ? '' : `: ${t('{n} Stären', { n: o.stars })}`}" title="${esc(t(o.name))}${open ? '' : `: ${o.stars} ★`}"><i style="background:linear-gradient(135deg, ${hex(o.jacket)} 0 58%, ${hex(o.accent)} 58% 70%, ${hex(o.trousers)} 70%)"></i>${open ? '' : `<em>${o.stars}★</em>`}</button>`; }).join('')}</div>
    ${packId ? `<button type="button" class="pack-toggle" id="${packId}">${t('Rucksak')}</button>` : ''}</div></div>`;
}
function bindOutfit(seg, outfit, onOutfit, setSeg) {
  if (!seg) return;
  setSeg(seg, outfit());
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; onOutfit(b.dataset.v); setSeg(seg, b.dataset.v); });
}
function bindPack(button, pack) {
  if (!button) return;
  const paint = () => {
    button.classList.toggle('on', pack.on());
    button.setAttribute('aria-pressed', String(pack.on()));
  };
  paint();
  button.addEventListener('click', () => { pack.set(!pack.on()); paint(); });
}

/** The map's zoom column and legend (the piste map and the map over a lift ride). */
const zoomHtml = () => `<div class="zoom"><button type="button" data-z="in" aria-label="${t('Méi no')}">+</button><button type="button" data-z="out" aria-label="${t('Méi wäit')}">−</button><button type="button" data-mz="me" id="mapMe" aria-label="${t('Bei mech')}" title="${t('Bei mech')}" hidden><i class="mzme"></i></button><button type="button" data-mz="fit" id="mapFit" aria-label="${t('Ganzt Skigebitt')}" title="${t('Ganzt Skigebitt')}">⤢</button><button type="button" data-mz="view" id="mapView" aria-label="${t('Vun uewen')}" title="${t('Vun uewen')}" hidden>2D</button></div>`;
const legendHtml = () => `<details class="legend" id="mapLegend"><summary>${DIFF_IDS.map((d) => `<span><i style="background:${DIFF[d].css}"></i>${DIFF_LB[d]}</span>`).join('')}<b>${t('Legend')}</b></summary>
            <div>${[['gondola', t('Gondel')], ['chair', t('Sesselbunn')], ['drag', t('Schlepplift')], ['cable', t('Seelbunn')], ['funicular', t('Standseelbunn')], ['train', t('Zuch')], ['park', t('Snowpark')], ['race', t('Course')], ['flag', t('Challenge')], ['view', t('Siicht')], ['peak', t('Spëtzt')]].map(([k, l]) => `<span><canvas data-sign="${k}" aria-hidden="true"></canvas>${l}</span>`).join('')}
            <span class="lg-yourow"><i class="lg-you"></i>${t('Du')}</span><span class="lg-fogrow"><i class="lg-fog"></i>${t('Nach net entdeckt')}</span></div></details>`;

export function createUi(root) {
  const api = {};

  /* ---------------- resort picker ---------------- */
  api.showResorts = (opts) => showResorts(root, opts);           // picker.js: cards with the game's own pictures of each resort

  /* ---------------- piste map ---------------- */
  api.showMap = function showMap({ resort, pistes, best, env, gfx, outfits = [], outfit = () => '', onOutfit = () => {}, outfitOpen = () => true, backpack = null, starsOf = null, lockedOf = () => false, onSelect, onStart, onBack, onResume = null }) {
    const groups = DIFF_IDS.map((d) => ({ d, list: pistes.list.filter((p) => p.diff === d).sort((a, b) => a.name.localeCompare(b.name, 'fr')) })).filter((g) => g.list.length);
    const s = el(`<section class="screen" id="mapScreen" aria-label="${t('Pistekaart')}">
      <header><button type="button" class="btn ghost" data-act="back" aria-label="${t('Zréck')}">←</button><h1>${esc(resort.name)}</h1><span class="sub">${t('Pistekaart')}</span>${onResume ? `<button type="button" class="btn primary" data-act="resume" id="mapResume">${t('Weiderfueren ✕')}</button>` : ''}<button type="button" class="btn ghost" data-act="credits" aria-label="${t('Quellen')}">ⓘ</button></header>
      <div class="mapwrap">
        <div class="mapbox"><canvas id="mapCanvas" aria-label="${t('Pistekaart: tipp op eng Pist')}"></canvas>
          ${zoomHtml()}
          ${legendHtml()}
        </div>
        <div class="side">
          <div class="list">${groups.map((g) => `<div class="grp">${DIFF_LB[g.d]} (${g.list.length})</div>${g.list.map((p) => `
            <button type="button" class="prow${lockedOf(p) ? ' locked' : ''}" data-id="${p.id}"><span class="chip ${p.diff}"></span><span class="n">${lockedOf(p) ? '🔒 ' : ''}${esc(localName(p.name))}</span><span class="m">${(p.length / 1000).toFixed(1)} km${p.src.slalom ? ' · S' : ''}${starsOf ? ` <b class="pst">${starsOf(p)}</b>` : best(p) ? ' · ★' : ''}</span></button>`).join('')}`).join('')}</div>
          <div class="pick">
            <h2><span class="chip" id="pkChip"></span><span id="pkName">–</span></h2>
            <div class="facts" id="pkFacts"></div>
            <div class="bestline" id="pkBest"></div>
            <div class="setrow"><span>${t('Wieder')}</span><div class="seg" id="segWeather">${['random', ...WEATHER_IDS].map((w) => `<button type="button" data-v="${w}">${w === 'random' ? '' : WEATHER_ICON[w] + ' '}${WEATHER_LABEL[w]}</button>`).join('')}</div></div>
            <div class="setrow"><span>${t('Zäit')}</span><div class="seg" id="segTime">${['random', ...TIME_IDS].map((tm) => `<button type="button" data-v="${tm}">${tm === 'random' ? '' : TIME_ICON[tm] + ' '}${TIME_LABEL[tm]}</button>`).join('')}</div></div>
            <div class="setrow"><span>${esc(t(gfx.LABELS.title))}</span><div class="seg" id="segGfx">${['auto', ...gfx.LEVELS].map((q) => `<button type="button" data-v="${q}">${esc(t(gfx.LABELS[q]))}</button>`).join('')}</div></div>
            ${outfitRow(outfits, 'segOutfit', outfitOpen, backpack && 'segPack')}
            <div class="status" id="pkStatus"></div>
          </div>
          <div class="startrow"><button type="button" class="btn primary big" id="startBtn" disabled>${t('Start')}</button><button type="button" class="btn big" id="navPiste" aria-label="${t('Hei hi navigéieren')}" title="${t('Hei hi navigéieren')}">🧭</button></div>
        </div>
      </div>
    </section>`);
    root.appendChild(s);
    const $ = (sel) => s.querySelector(sel);
    const setSeg = (seg, v) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    setSeg($('#segWeather'), env.state.weatherMode); setSeg($('#segTime'), env.state.timeMode); setSeg($('#segGfx'), gfx.choice());
    $('#segWeather').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; env.setWeather(b.dataset.v); setSeg($('#segWeather'), b.dataset.v); });
    $('#segTime').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; env.setTime(b.dataset.v); setSeg($('#segTime'), b.dataset.v); });
    $('#segGfx').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; gfx.set(b.dataset.v); setSeg($('#segGfx'), b.dataset.v); });
    bindOutfit($('#segOutfit'), outfit, onOutfit, setSeg);
    bindPack($('#segPack'), backpack);
    s.querySelectorAll('.prow').forEach((b) => b.addEventListener('click', () => onSelect(pistes.byId.get(b.dataset.id), true)));
    $('[data-act="back"]').addEventListener('click', onBack);
    if (onResume) $('[data-act="resume"]').addEventListener('click', onResume);
    $('[data-act="credits"]').addEventListener('click', () => {
      if (s.querySelector('#creditsCard')) return;
      const c = el(`<div class="card" id="creditsCard" role="dialog" aria-label="${t('Quellen')}"><h2>${t('Quellen')}</h2>
        <div class="credits">${resort.credits.map((cr) => `<p>${esc(t(cr))}</p>`).join('')}<p>${t('Toun a Musek: alles am Spill synthetiséiert (Web Audio, eegen Wierk, keng Opnamen).')}</p><p>${t("Alles ass gemoolt: kee Satellittebild, keng Fotoen. D'Form vum Terrain an d'Lag vun de Pisten, Liften an Haiser si richteg.")}</p></div>
        <div class="acts"><button type="button" class="btn primary" data-a="ok">OK</button></div></div>`);
      c.querySelector('[data-a="ok"]').addEventListener('click', () => c.remove());
      s.appendChild(c);
    });
    $('#startBtn').addEventListener('click', () => { if (!$('#startBtn').disabled) onStart(); });
    return {
      el: s,
      canvas: $('#mapCanvas'),
      zoomButtons: s.querySelectorAll('[data-z]'),
      show(p, bestMs) {
        $('.pick').scrollTop = 0;                       // the newly selected piste's name, even after scrolling to the outfit
        $('#pkChip').className = `chip ${p.diff}`;
        $('#pkName').textContent = localName(p.name);
        $('#pkFacts').textContent = `${DIFF_LB[p.diff]} · ${(p.length / 1000).toFixed(2)} km · ${t('{n} m Héichtenënnerscheed', { n: Math.round(p.src.drop) })} · ${p.src.top} → ${p.src.bottom} m${p.src.slalom ? ` · ${t('Slalom')}` : ''}`;
        $('#pkBest').innerHTML = bestMs ? t('Bescht Zäit: <b>{time}</b>', { time: formatTime(bestMs) }) : t('Nach keng Zäit op dëser Pist.');
        s.querySelectorAll('.prow').forEach((b) => { const on = b.dataset.id === p.id; b.classList.toggle('sel', on); if (on) b.scrollIntoView({ block: 'nearest' }); });
      },
      status(text, ready) { $('#pkStatus').textContent = text; $('#startBtn').disabled = !ready; },
      /** Round 4A: refresh the stars and locks in the piste list. */
      refreshList() {
        s.querySelectorAll('.prow[data-id]').forEach((b) => {
          const p = pistes.byId.get(b.dataset.id); if (!p) return;
          const locked = lockedOf(p);
          b.classList.toggle('locked', locked);
          b.querySelector('.n').textContent = `${locked ? '🔒 ' : ''}${localName(p.name)}`;
          const st = b.querySelector('.pst'); if (st && starsOf) st.textContent = starsOf(p);
        });
      },
      close() { $("#mapCanvas").dispatchEvent(new Event("ski-map-close")); s.remove(); },      // map clarity: map.js lets go of its observer / animation
    };
  };

  /** 28 Nov 2026: the piste map opened while riding a lift (the ride goes on underneath): the map only, no lists, no teleport. info =
   *  { name (the lift), onClose }. Returns { el, canvas, zoomButtons, setInfo(text, piste), close() }. */
  api.showRideMap = function showRideMap({ resort, name, onClose }) {
    const s = el(`<section class="screen ridemap" id="mapScreen" aria-label="${t('Pistekaart am Lift')}" data-mode="ride">
      <header><h1>${esc(resort.name)}</h1><span class="sub">${esc(t('Am Lift: {name}', { name: localName(name) }))}</span><button type="button" class="btn primary" data-act="resume" id="mapResume">${t('Weiderfueren ✕')}</button></header>
      <div class="mapwrap"><div class="mapbox"><canvas id="mapCanvas" aria-label="${t('Pistekaart: do bass du um Lift')}"></canvas>
        ${zoomHtml()}
        ${legendHtml()}
        <div class="ridecard" id="rideCard" role="status"><b id="rcTitle"></b><span id="rcText"></span></div>
      </div></div>
    </section>`);
    root.appendChild(s);
    s.querySelector('[data-act="resume"]').addEventListener('click', onClose);
    return {
      el: s,
      canvas: s.querySelector('#mapCanvas'),
      zoomButtons: s.querySelectorAll('[data-z]'),
      setInfo(title, text) { s.querySelector('#rcTitle').textContent = title; s.querySelector('#rcText').textContent = text || ''; },
      close() { s.querySelector('#mapCanvas').dispatchEvent(new Event('ski-map-close')); s.remove(); },
    };
  };

  /* ---------------- HUD ---------------- */
  api.createHud = function createHud({ onButton }) {
    const h = el(`<div class="hud" id="hud">
      <div class="tl"><div class="pname"><span class="chip" id="hChip"></span><span id="hName"></span></div><div class="clock" id="hClock"></div><div class="split" id="hSplit"></div><div class="gates" id="hGates"></div></div>
      <div class="tr"><div class="speed"><b id="hSpeed">0</b> <small>km/h</small></div></div>
      <div class="hbtns">
        <button type="button" class="hbtn" data-b="menu" aria-label="${t('Menü')}">☰</button>
        <button type="button" class="hbtn" data-b="weather" aria-label="${t('Wieder (G)')}" id="hWeather">☀️</button>
        <button type="button" class="hbtn" data-b="time" aria-label="${t('Zäit vum Dag (T)')}" id="hTime">🕛</button>
        <button type="button" class="hbtn" data-b="reset" aria-label="${t("Zréck op d'Pist (R)")}">↺</button>
      </div>
      <div class="toast" id="hToast" style="opacity:0"></div>
      <div class="count" id="hCount" hidden></div>
      <div class="hint" id="hHint" hidden></div>
    </div>`);
    root.appendChild(h);
    h.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', (e) => { e.currentTarget.blur(); onButton(b.dataset.b); }));
    const $ = (id) => h.querySelector('#' + id);
    let toastTimer = 0;
    return {
      el: h,
      setPiste(p, mode) { $('hChip').className = `chip ${p ? p.diff : ''}`; $('hChip').hidden = !p;      /* R8: no empty square */ $('hName').textContent = p ? localName(p.name) + (mode === 'free' ? ` · ${t('Fräi')}` : '') : ''; },
      setClock(ms, penalty) { const c = $('hClock'); c.textContent = ms === null ? '' : formatClock(ms); c.classList.toggle('pen', penalty > 0); },
      setSplit(text) { $('hSplit').textContent = text || ''; },
      setGates(text) { $('hGates').textContent = text || ''; },
      setSpeed(kmh) { $('hSpeed').textContent = Math.round(kmh); },
      setEnv(weather, time) { $('hWeather').textContent = WEATHER_ICON[weather] || '☀️'; $('hTime').textContent = TIME_ICON[time] || '🕛'; },
      toast(text, ms = 1600) { const tt = $('hToast'); tt.textContent = text; tt.style.opacity = '1'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { tt.style.opacity = '0'; }, ms); },
      count(text) { const c = $('hCount'); c.hidden = !text; c.textContent = text || ''; c.classList.toggle('go', text === 'Lass!' || text === t('Lass!')); },
      hint(text) { const hh = $('hHint'); hh.hidden = !text; hh.textContent = text || ''; },
      show(v) { h.hidden = !v; },
    };
  };

  /* ---------------- finish card ---------------- */
  api.showFinish = function showFinish({ piste, result, bestMs, improved, next, cont, extra = '', onAgain, onNext, onContinue, onMap, onFree = null, onReplay = null }) {
    const rows = [];
    if (result) {
      rows.push([t('Zäit'), formatTime(result.ms)]);
      if (result.penalty) rows.push([t('Strofzäit'), t('+{s} s ({n} Paarte verpasst)', { s: (result.penalty / 1000).toFixed(0), n: result.missedGates })]);
      rows.push([t('Bescht Zäit'), bestMs ? formatTime(bestMs) : '–']);
    }
    const c = el(`<div class="card" id="finishCard" role="dialog" aria-label="${t('Zil')}">
      <h2><span class="chip ${piste.diff}"></span>${esc(localName(piste.name))}</h2>
      ${result ? `<div class="time">${formatTime(result.ms)}</div>` : `<div class="time">${t('Ënn vun der Pist')}</div>`}
      ${result && improved && result.valid ? `<div class="new">${t('Nei Bestzäit!')}</div>` : ''}
      ${result && result.assisted ? `<div class="warn">${t('Automatesch gefuer: dës Zäit zielt net.')}</div>` : ''}
      ${result && !result.valid && !result.assisted ? `<div class="warn">${result.missedCheckpoints ? t('Du bass vun der Pist ofgefuer: dës Zäit zielt net.') : t('Dës Zäit ass ze séier fir richteg ze sinn: si zielt net.')}</div>` : ''}
      ${rows.length ? `<div class="rows">${rows.map(([a, b]) => `<span>${a}</span><span>${esc(b)}</span>`).join('')}</div>` : ''}
      ${extra}
      <div class="acts">
        ${onFree ? `<button type="button" class="btn primary" data-a="free">${t('Weider fräi fueren')}</button>` : ''}
        <button type="button" class="btn${onFree ? '' : ' primary'}" data-a="again">${t('Nach eng Kéier')}</button>
        ${next && !(cont && cont.id === next.id) ? `<button type="button" class="btn" data-a="next">${esc(t('Nächst Pist: {name}', { name: localName(next.name) }))}</button>` : ''}
        ${cont ? `<button type="button" class="btn" data-a="cont">${esc(t('Weiderfueren: {name}', { name: localName(cont.name) }))}</button>` : ''}
        ${onReplay ? `<button type="button" class="btn" data-r="replay" id="finishReplay">${t('Replay')}</button>` : ''}
        <button type="button" class="btn ghost" data-a="map">${t('Pistekaart')}</button>
      </div>
    </div>`);
    root.appendChild(c);
    const on = { again: onAgain, next: onNext, cont: onContinue, map: onMap, free: onFree };
    c.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { c.remove(); on[b.dataset.a](); }));
    const rb = c.querySelector('[data-r="replay"]');
    if (rb) rb.addEventListener('click', () => onReplay());      // the card stays (hidden by the replay's CSS) and is back when it closes
    return { el: c, close() { c.remove(); } };
  };

  /* ---------------- pause menu ---------------- */
  api.showMenu = function showMenu({ env, gfx, outfits = [], outfit = () => '', onOutfit = () => {}, outfitOpen = () => true, backpack = null, sound = null, npcs = null, daily = null, gear = null, againLabel = t('Nach eng Kéier'), onResume, onAgain, onMap, onReplay = null }) {
    const c = el(`<div class="card" id="menuCard" role="dialog" aria-label="${t('Menü')}">
      <h2>${t('Paus')}</h2>
      <div class="setrow"><span>${t('Wieder')}</span><div class="seg" id="mWeather">${['random', ...WEATHER_IDS].map((w) => `<button type="button" data-v="${w}">${WEATHER_LABEL[w]}</button>`).join('')}</div></div>
      <div class="setrow"><span>${t('Zäit')}</span><div class="seg" id="mTime">${['random', ...TIME_IDS].map((tm) => `<button type="button" data-v="${tm}">${TIME_LABEL[tm]}</button>`).join('')}</div></div>
      <div class="setrow"><span>${esc(t(gfx.LABELS.title))}</span><div class="seg" id="mGfx">${['auto', ...gfx.LEVELS].map((q) => `<button type="button" data-v="${q}">${esc(t(gfx.LABELS[q]))}</button>`).join('')}</div></div>
      ${gear ? `<div class="setrow gearrow"><span>${t('Ausrüstung')}</span>${gearSegHtml('mGear', gear.get())}</div><p class="m gearnote" id="mGearNote"${gear.allowed() ? ' hidden' : ''}>${t('Wiesselen nëmmen am Stoen oder beim Lift.')}</p>` : ''}
      ${outfitRow(outfits, 'mOutfit', outfitOpen, backpack && 'mPack')}
      ${sound ? `<div class="setrow"><span>${t('Toun')}</span><div class="seg" id="mSound"><button type="button" data-v="on">${t('Un')}</button><button type="button" data-v="off">${t('Aus')}</button></div></div>` : ''}
      ${sound && sound.setMusic ? `<div class="setrow"><span>${t('Musek')}</span><div class="seg" id="mMusic"><button type="button" data-v="on">${t('Un')}</button><button type="button" data-v="off">${t('Aus')}</button></div></div>` : ''}
      ${npcs ? `<div class="setrow"><span>${t('Aner Skifuerer')}</span><div class="seg" id="mNpcs"><button type="button" data-v="on">${t('Un')}</button><button type="button" data-v="off">${t('Aus')}</button></div></div>` : ''}
      ${daily ? `<div class="setrow"><span>${t('Dagesfuerderung uweisen')}</span><div class="seg" id="mDaily"><button type="button" data-v="on">${t('Un')}</button><button type="button" data-v="off">${t('Aus')}</button></div></div>` : ''}
      <div class="rows">${[[t('Steieren'), 'A D / ◀ ▶'], [t('Hocken'), t('Leerzeechen')], [t('Bremsen'), 'S / ▼'], [t('Schreiden'), 'W / ▲'], [t('Sprangen'), 'E'], [t('Trick (Park, fräi)'), t('F · F + W / S = Flip')], [t('Dréinen'), t('U / O (halen = méi)')], [t('Backflip'), 'B'], [t('Grabs'), '1 2 3 4'], [t('Ëmdréien (Twin-Tip, Board)'), t('U / O um Buedem')], [t('Ausrüstung'), 'H'], [t('Astegen / Iwwersprangen'), 'L / Enter'], [t('Vue am Lift'), 'V'], [t('Foto'), 'P'], [t('Wieder / Zäit'), 'G / T'], [t('Toun'), 'N']].map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div>
      <div class="acts"><button type="button" class="btn primary" data-a="resume">${t('Weider')}</button>${onReplay ? `<button type="button" class="btn" data-a="replay">${t('Lescht 30 s nach eemol kucken')}</button>` : ''}${againLabel ? `<button type="button" class="btn" data-a="again">${esc(againLabel)}</button>` : ''}<button type="button" class="btn ghost" data-a="map">${t('Pistekaart')}</button></div>
    </div>`);
    root.appendChild(c);
    const setSeg = (seg, v) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    const W = c.querySelector('#mWeather'), T = c.querySelector('#mTime'), G = c.querySelector('#mGfx');
    setSeg(W, env.state.weatherMode); setSeg(T, env.state.timeMode); setSeg(G, gfx.choice());
    W.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { env.setWeather(b.dataset.v); setSeg(W, b.dataset.v); } });
    T.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { env.setTime(b.dataset.v); setSeg(T, b.dataset.v); } });
    G.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { gfx.set(b.dataset.v); setSeg(G, b.dataset.v); } });
    bindOutfit(c.querySelector('#mOutfit'), outfit, onOutfit, setSeg);
    bindPack(c.querySelector('#mPack'), backpack);
    const S = c.querySelector('#mSound');
    if (S) { setSeg(S, sound.muted() ? 'off' : 'on'); S.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sound.set(b.dataset.v === 'off'); setSeg(S, b.dataset.v); } }); }
    const MU = c.querySelector('#mMusic');
    if (MU) { setSeg(MU, sound.music() ? 'on' : 'off'); MU.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sound.setMusic(b.dataset.v === 'on'); setSeg(MU, b.dataset.v); } }); }
    const P = c.querySelector('#mNpcs');
    if (P) { setSeg(P, npcs.on() ? 'on' : 'off'); P.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { npcs.set(b.dataset.v === 'on'); setSeg(P, b.dataset.v); } }); }
    const GR = c.querySelector('#mGear');
    if (GR) GR.addEventListener('click', (e) => { const b = e.target.closest('[data-gear]'); if (!b) return; gear.set(b.dataset.gear); markGear(GR, gear.get()); });
    const DL = c.querySelector('#mDaily');
    if (DL) { setSeg(DL, daily.on() ? 'on' : 'off'); DL.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { daily.set(b.dataset.v === 'on'); setSeg(DL, b.dataset.v); } }); }
    const on = { resume: onResume, again: onAgain, map: onMap, replay: onReplay };
    c.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { c.remove(); on[b.dataset.a](); }));
    return { el: c, close() { c.remove(); } };
  };

  return api;
}

export { formatTime, formatClock };
