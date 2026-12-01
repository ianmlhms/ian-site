/* The screens and the HUD (DOM only; main.js owns the game). Plain Luxembourgish, short words.
 *   resort picker -> piste map (+ weather, time of day, Grafik) -> HUD while skiing -> finish card / pause menu */
import { DIFF, DIFF_IDS } from './config.js';
import { showResorts } from './picker.js';
import { TIME_IDS, WEATHER_IDS, TIME_LABEL, WEATHER_LABEL, WEATHER_ICON, TIME_ICON } from './env.js';
import { formatTime, formatClock } from './progress.js';
import { gearSegHtml, markGear } from './modes/gear.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const DIFF_LB = { green: 'Gréng', blue: 'Blo', red: 'Rout', black: 'Schwaarz' };

/** The outfit choice: one swatch per colour set (jacket + accent), the name for screen readers. */
function outfitRow(outfits, id, isOpen = () => true) {
  if (!outfits.length) return '';
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  // round 4A: outfits with a `stars` field open at that total of stars; locked ones show the number
  return `<div class="setrow"><span>Kleedung</span><div class="seg swatches" id="${id}">${outfits.map((o) => { const open = isOpen(o); return `<button type="button" data-v="${o.id}" ${open ? '' : 'disabled class="locked"'} aria-label="${esc(o.name)}${open ? '' : `: ${o.stars} Stären`}" title="${esc(o.name)}${open ? '' : `: ${o.stars} ★`}"><i style="background:linear-gradient(135deg, ${hex(o.jacket)} 0 58%, ${hex(o.accent)} 58% 70%, ${hex(o.trousers)} 70%)"></i>${open ? '' : `<em>${o.stars}★</em>`}</button>`; }).join('')}</div></div>`;
}
function bindOutfit(seg, outfit, onOutfit, setSeg) {
  if (!seg) return;
  setSeg(seg, outfit());
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; onOutfit(b.dataset.v); setSeg(seg, b.dataset.v); });
}

/** The map's zoom column and legend (the piste map and the map over a lift ride). */
const ZOOM_HTML = `<div class="zoom"><button type="button" data-z="in" aria-label="Méi no">+</button><button type="button" data-z="out" aria-label="Méi wäit">−</button><button type="button" data-mz="me" id="mapMe" aria-label="Bei mech" title="Bei mech" hidden><i class="mzme"></i></button><button type="button" data-mz="fit" id="mapFit" aria-label="Ganzt Skigebitt" title="Ganzt Skigebitt">⤢</button><button type="button" data-mz="view" id="mapView" aria-label="Vun uewen" title="Vun uewen" hidden>2D</button></div>`;
const LEGEND_HTML = `<details class="legend" id="mapLegend"><summary>${DIFF_IDS.map((d) => `<span><i style="background:${DIFF[d].css}"></i>${DIFF_LB[d]}</span>`).join('')}<b>Legend</b></summary>
            <div>${[['gondola', 'Gondel'], ['chair', 'Sesselbunn'], ['drag', 'Schlepplift'], ['cable', 'Seelbunn'], ['funicular', 'Standseelbunn'], ['train', 'Zuch'], ['park', 'Snowpark'], ['race', 'Course'], ['flag', 'Challenge'], ['view', 'Siicht'], ['peak', 'Spëtzt']].map(([k, l]) => `<span><canvas data-sign="${k}" aria-hidden="true"></canvas>${l}</span>`).join('')}
            <span class="lg-yourow"><i class="lg-you"></i>Du</span><span class="lg-fogrow"><i class="lg-fog"></i>Nach net entdeckt</span></div></details>`;

export function createUi(root) {
  const api = {};

  /* ---------------- resort picker ---------------- */
  api.showResorts = (opts) => showResorts(root, opts);           // picker.js: cards with the game's own pictures of each resort

  /* ---------------- piste map ---------------- */
  api.showMap = function showMap({ resort, pistes, best, env, gfx, outfits = [], outfit = () => '', onOutfit = () => {}, outfitOpen = () => true, starsOf = null, lockedOf = () => false, onSelect, onStart, onBack, onResume = null }) {
    const groups = DIFF_IDS.map((d) => ({ d, list: pistes.list.filter((p) => p.diff === d).sort((a, b) => a.name.localeCompare(b.name, 'fr')) })).filter((g) => g.list.length);
    const s = el(`<section class="screen" id="mapScreen" aria-label="Pistekaart">
      <header><button type="button" class="btn ghost" data-act="back" aria-label="Zréck">←</button><h1>${esc(resort.name)}</h1><span class="sub">Pistekaart</span>${onResume ? '<button type="button" class="btn primary" data-act="resume" id="mapResume">Weiderfueren ✕</button>' : ''}<button type="button" class="btn ghost" data-act="credits" aria-label="Quellen">ⓘ</button></header>
      <div class="mapwrap">
        <div class="mapbox"><canvas id="mapCanvas" aria-label="Pistekaart: tipp op eng Pist"></canvas>
          ${ZOOM_HTML}
          ${LEGEND_HTML}
        </div>
        <div class="side">
          <div class="list">${groups.map((g) => `<div class="grp">${DIFF_LB[g.d]} (${g.list.length})</div>${g.list.map((p) => `
            <button type="button" class="prow${lockedOf(p) ? ' locked' : ''}" data-id="${p.id}"><span class="chip ${p.diff}"></span><span class="n">${lockedOf(p) ? '🔒 ' : ''}${esc(p.name)}</span><span class="m">${(p.length / 1000).toFixed(1)} km${p.src.slalom ? ' · S' : ''}${starsOf ? ` <b class="pst">${starsOf(p)}</b>` : best(p) ? ' · ★' : ''}</span></button>`).join('')}`).join('')}</div>
          <div class="pick">
            <h2><span class="chip" id="pkChip"></span><span id="pkName">–</span></h2>
            <div class="facts" id="pkFacts"></div>
            <div class="bestline" id="pkBest"></div>
            <div class="setrow"><span>Wieder</span><div class="seg" id="segWeather">${['random', ...WEATHER_IDS].map((w) => `<button type="button" data-v="${w}">${w === 'random' ? '' : WEATHER_ICON[w] + ' '}${WEATHER_LABEL[w]}</button>`).join('')}</div></div>
            <div class="setrow"><span>Zäit</span><div class="seg" id="segTime">${['random', ...TIME_IDS].map((t) => `<button type="button" data-v="${t}">${t === 'random' ? '' : TIME_ICON[t] + ' '}${TIME_LABEL[t]}</button>`).join('')}</div></div>
            <div class="setrow"><span>${esc(gfx.LABELS.title)}</span><div class="seg" id="segGfx">${['auto', ...gfx.LEVELS].map((q) => `<button type="button" data-v="${q}">${esc(gfx.LABELS[q])}</button>`).join('')}</div></div>
            ${outfitRow(outfits, 'segOutfit', outfitOpen)}
            <div class="status" id="pkStatus"></div>
            <div class="startrow"><button type="button" class="btn primary big" id="startBtn" disabled>Start</button><button type="button" class="btn big" id="navPiste" aria-label="Hei hi navigéieren" title="Hei hi navigéieren">🧭</button></div>
          </div>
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
    s.querySelectorAll('.prow').forEach((b) => b.addEventListener('click', () => onSelect(pistes.byId.get(b.dataset.id), true)));
    $('[data-act="back"]').addEventListener('click', onBack);
    if (onResume) $('[data-act="resume"]').addEventListener('click', onResume);
    $('[data-act="credits"]').addEventListener('click', () => {
      if (s.querySelector('#creditsCard')) return;
      const c = el(`<div class="card" id="creditsCard" role="dialog" aria-label="Quellen"><h2>Quellen</h2>
        <div class="credits">${resort.credits.map((t) => `<p>${esc(t)}</p>`).join('')}<p>Toun a Musek: alles am Spill synthetiséiert (Web Audio, eegen Wierk, keng Opnamen).</p><p>Alles ass gemoolt: kee Satellittebild, keng Fotoen. D'Form vum Terrain an d'Lag vun de Pisten, Liften an Haiser si richteg.</p></div>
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
        $('#pkChip').className = `chip ${p.diff}`;
        $('#pkName').textContent = p.name;
        $('#pkFacts').textContent = `${DIFF_LB[p.diff]} · ${(p.length / 1000).toFixed(2)} km · ${Math.round(p.src.drop)} m Héichtenënnerscheed · ${p.src.top} → ${p.src.bottom} m${p.src.slalom ? ' · Slalom' : ''}`;
        $('#pkBest').innerHTML = bestMs ? `Bescht Zäit: <b>${formatTime(bestMs)}</b>` : 'Nach keng Zäit op dëser Pist.';
        s.querySelectorAll('.prow').forEach((b) => { const on = b.dataset.id === p.id; b.classList.toggle('sel', on); if (on) b.scrollIntoView({ block: 'nearest' }); });
      },
      status(text, ready) { $('#pkStatus').textContent = text; $('#startBtn').disabled = !ready; },
      /** Round 4A: refresh the stars and locks in the piste list. */
      refreshList() {
        s.querySelectorAll('.prow[data-id]').forEach((b) => {
          const p = pistes.byId.get(b.dataset.id); if (!p) return;
          const locked = lockedOf(p);
          b.classList.toggle('locked', locked);
          b.querySelector('.n').textContent = `${locked ? '🔒 ' : ''}${p.name}`;
          const st = b.querySelector('.pst'); if (st && starsOf) st.textContent = starsOf(p);
        });
      },
      close() { $("#mapCanvas").dispatchEvent(new Event("ski-map-close")); s.remove(); },      // map clarity: map.js lets go of its observer / animation
    };
  };

  /** 28 Nov 2026: the piste map opened while riding a lift (the ride goes on underneath): the map only, no lists, no teleport. info =
   *  { name (the lift), onClose }. Returns { el, canvas, zoomButtons, setInfo(text, piste), close() }. */
  api.showRideMap = function showRideMap({ resort, name, onClose }) {
    const s = el(`<section class="screen ridemap" id="mapScreen" aria-label="Pistekaart am Lift" data-mode="ride">
      <header><h1>${esc(resort.name)}</h1><span class="sub">Am Lift: ${esc(name)}</span><button type="button" class="btn primary" data-act="resume" id="mapResume">Weiderfueren ✕</button></header>
      <div class="mapwrap"><div class="mapbox"><canvas id="mapCanvas" aria-label="Pistekaart: do bass du um Lift"></canvas>
        ${ZOOM_HTML}
        ${LEGEND_HTML}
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
        <button type="button" class="hbtn" data-b="menu" aria-label="Menü">☰</button>
        <button type="button" class="hbtn" data-b="weather" aria-label="Wieder (G)" id="hWeather">☀️</button>
        <button type="button" class="hbtn" data-b="time" aria-label="Zäit vum Dag (T)" id="hTime">🕛</button>
        <button type="button" class="hbtn" data-b="reset" aria-label="Zréck op d'Pist (R)">↺</button>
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
      setPiste(p, mode) { $('hChip').className = `chip ${p ? p.diff : ''}`; $('hChip').hidden = !p;      /* R8: no empty square */ $('hName').textContent = p ? p.name + (mode === 'free' ? ' · Fräi' : '') : ''; },
      setClock(ms, penalty) { const c = $('hClock'); c.textContent = ms === null ? '' : formatClock(ms); c.classList.toggle('pen', penalty > 0); },
      setSplit(text) { $('hSplit').textContent = text || ''; },
      setGates(text) { $('hGates').textContent = text || ''; },
      setSpeed(kmh) { $('hSpeed').textContent = Math.round(kmh); },
      setEnv(weather, time) { $('hWeather').textContent = WEATHER_ICON[weather] || '☀️'; $('hTime').textContent = TIME_ICON[time] || '🕛'; },
      toast(text, ms = 1600) { const t = $('hToast'); t.textContent = text; t.style.opacity = '1'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.opacity = '0'; }, ms); },
      count(text) { const c = $('hCount'); c.hidden = !text; c.textContent = text || ''; c.classList.toggle('go', text === 'Lass!'); },
      hint(text) { const t = $('hHint'); t.hidden = !text; t.textContent = text || ''; },
      show(v) { h.hidden = !v; },
    };
  };

  /* ---------------- finish card ---------------- */
  api.showFinish = function showFinish({ piste, result, bestMs, improved, next, cont, extra = '', onAgain, onNext, onContinue, onMap, onFree = null, onReplay = null }) {
    const rows = [];
    if (result) {
      rows.push(['Zäit', formatTime(result.ms)]);
      if (result.penalty) rows.push(['Strofzäit', `+${(result.penalty / 1000).toFixed(0)} s (${result.missedGates} Paarte verpasst)`]);
      rows.push(['Bescht Zäit', bestMs ? formatTime(bestMs) : '–']);
    }
    const c = el(`<div class="card" id="finishCard" role="dialog" aria-label="Zil">
      <h2><span class="chip ${piste.diff}"></span>${esc(piste.name)}</h2>
      ${result ? `<div class="time">${formatTime(result.ms)}</div>` : '<div class="time">Ënn vun der Pist</div>'}
      ${result && improved && result.valid ? '<div class="new">Nei Bestzäit!</div>' : ''}
      ${result && result.assisted ? '<div class="warn">Automatesch gefuer: dës Zäit zielt net.</div>' : ''}
      ${result && !result.valid && !result.assisted ? `<div class="warn">${result.missedCheckpoints ? 'Du bass vun der Pist ofgefuer: dës Zäit zielt net.' : 'Dës Zäit ass ze séier fir richteg ze sinn: si zielt net.'}</div>` : ''}
      ${rows.length ? `<div class="rows">${rows.map(([a, b]) => `<span>${a}</span><span>${esc(b)}</span>`).join('')}</div>` : ''}
      ${extra}
      <div class="acts">
        ${onFree ? '<button type="button" class="btn primary" data-a="free">Weider fräi fueren</button>' : ''}
        <button type="button" class="btn${onFree ? '' : ' primary'}" data-a="again">Nach eng Kéier</button>
        ${next && !(cont && cont.id === next.id) ? `<button type="button" class="btn" data-a="next">Nächst Pist: ${esc(next.name)}</button>` : ''}
        ${cont ? `<button type="button" class="btn" data-a="cont">Weiderfueren: ${esc(cont.name)}</button>` : ''}
        ${onReplay ? '<button type="button" class="btn" data-r="replay" id="finishReplay">Replay</button>' : ''}
        <button type="button" class="btn ghost" data-a="map">Pistekaart</button>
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
  api.showMenu = function showMenu({ env, gfx, outfits = [], outfit = () => '', onOutfit = () => {}, outfitOpen = () => true, sound = null, npcs = null, daily = null, gear = null, againLabel = 'Nach eng Kéier', onResume, onAgain, onMap, onReplay = null }) {
    const c = el(`<div class="card" id="menuCard" role="dialog" aria-label="Menü">
      <h2>Paus</h2>
      <div class="setrow"><span>Wieder</span><div class="seg" id="mWeather">${['random', ...WEATHER_IDS].map((w) => `<button type="button" data-v="${w}">${WEATHER_LABEL[w]}</button>`).join('')}</div></div>
      <div class="setrow"><span>Zäit</span><div class="seg" id="mTime">${['random', ...TIME_IDS].map((t) => `<button type="button" data-v="${t}">${TIME_LABEL[t]}</button>`).join('')}</div></div>
      <div class="setrow"><span>${esc(gfx.LABELS.title)}</span><div class="seg" id="mGfx">${['auto', ...gfx.LEVELS].map((q) => `<button type="button" data-v="${q}">${esc(gfx.LABELS[q])}</button>`).join('')}</div></div>
      ${gear ? `<div class="setrow gearrow"><span>Ausrüstung</span>${gearSegHtml('mGear', gear.get())}</div><p class="m gearnote" id="mGearNote"${gear.allowed() ? ' hidden' : ''}>Wiesselen nëmmen am Stoen oder beim Lift.</p>` : ''}
      ${outfitRow(outfits, 'mOutfit', outfitOpen)}
      ${sound ? '<div class="setrow"><span>Toun</span><div class="seg" id="mSound"><button type="button" data-v="on">Un</button><button type="button" data-v="off">Aus</button></div></div>' : ''}
      ${sound && sound.setMusic ? '<div class="setrow"><span>Musek</span><div class="seg" id="mMusic"><button type="button" data-v="on">Un</button><button type="button" data-v="off">Aus</button></div></div>' : ''}
      ${npcs ? '<div class="setrow"><span>Aner Skifuerer</span><div class="seg" id="mNpcs"><button type="button" data-v="on">Un</button><button type="button" data-v="off">Aus</button></div></div>' : ''}
      ${daily ? '<div class="setrow"><span>Dagesfuerderung uweisen</span><div class="seg" id="mDaily"><button type="button" data-v="on">Un</button><button type="button" data-v="off">Aus</button></div></div>' : ''}
      <div class="rows"><span>Steieren</span><span>A D / ◀ ▶</span><span>Hocken</span><span>Leerzeechen</span><span>Bremsen</span><span>S / ▼</span><span>Schreiden</span><span>W / ▲</span><span>Sprangen</span><span>E</span><span>Trick (Park, fräi)</span><span>F · F + W / S = Flip</span><span>Dréinen</span><span>U / O (halen = méi)</span><span>Backflip</span><span>B</span><span>Grabs</span><span>1 2 3 4</span><span>Ëmdréien (Twin-Tip, Board)</span><span>U / O um Buedem</span><span>Ausrüstung</span><span>H</span><span>Astegen / Iwwersprangen</span><span>L / Enter</span><span>Vue am Lift</span><span>V</span><span>Foto</span><span>P</span><span>Wieder / Zäit</span><span>G / T</span><span>Toun</span><span>N</span></div>
      <div class="acts"><button type="button" class="btn primary" data-a="resume">Weider</button>${onReplay ? '<button type="button" class="btn" data-a="replay">Lescht 30 s nach eemol kucken</button>' : ''}${againLabel ? `<button type="button" class="btn" data-a="again">${esc(againLabel)}</button>` : ''}<button type="button" class="btn ghost" data-a="map">Pistekaart</button></div>
    </div>`);
    root.appendChild(c);
    const setSeg = (seg, v) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    const W = c.querySelector('#mWeather'), T = c.querySelector('#mTime'), G = c.querySelector('#mGfx');
    setSeg(W, env.state.weatherMode); setSeg(T, env.state.timeMode); setSeg(G, gfx.choice());
    W.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { env.setWeather(b.dataset.v); setSeg(W, b.dataset.v); } });
    T.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { env.setTime(b.dataset.v); setSeg(T, b.dataset.v); } });
    G.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { gfx.set(b.dataset.v); setSeg(G, b.dataset.v); } });
    bindOutfit(c.querySelector('#mOutfit'), outfit, onOutfit, setSeg);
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
