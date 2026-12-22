/* The DOM side: HUD (points and chain top left, the way to the peak / the wave status top centre, the heat clock, buttons top right),
 * move pop-ups, banners, the wave card, the start menu (mode, time of day, weather, graphics, sound), the help and the heat result.
 * Luxembourgish and English (lang.js); a language switch re-labels everything live. */
import { TIMES, WEATHERS } from './env.js';
import { judgeOf } from './scoring.js';
import { lang, dec, num, onLang } from './lang.js';

const TXT = {
  lb: {
  title: 'Surf Spot',
  sub: 'E Riff, eng Well, deng Linn.',
  heat: 'Heat · 4 Minutten', heatInfo: 'Déi zwou bescht Wellen zielen. Fir d\'Ranglëscht.',
  free: 'Fräi surfen', freeInfo: 'Keng Auer. Deng beschte Well kënnt op d\'Ranglëscht.',
  go: 'Lass', resume: 'Weider', tutorial: 'Wéi spillen?', menu: 'Menü', help: 'Hëllef', close: 'Zou', again: 'Nach eng Kéier', toMenu: 'Menü',
  time: 'Dageszäit', weather: 'Wieder', random: 'Zoufälleg', gfx: 'Grafik', sound: 'Toun', on: 'Un', off: 'Aus',
  peak: 'Op de Peak', wait: 'Waart op d\'Well', coming: 'D\'Well kënnt', next: 'Nächst Well: {s} s', paddle: 'Paddel!', turn: 'Dréi dech Richtung Strand a paddel!', popup: 'Opstoen!', rideIt: 'Fuer!',
  early: 'Ze fréi!', late: 'Ze spéit: iwwer d\'Lëps!', lip: 'D\'Lëps huet dech erwëscht!', whitewater: 'D\'wäisst Waasser huet dech!', landCrash: 'Schlecht gelant!', pushed: 'Ënnerdauchen (↓)!', foam: 'D\'Tube ass zougaangen!',
  tubeSafe: 'geséchert', faster: 'Méi séier!',
  duckNow: 'Wäisst Waasser: ënnerdauchen (↓)!', tube: 'Tube!', kickout: 'Kick-out', dropIn: 'Drop-in! Déi Well hat schonn een.', over: 'Well eriwwer', slow: 'Ze lues', shallow: 'Ze flaach',
  wave: 'Well {n}', chainLost: 'Kette verluer', points: 'Punkten', judge: 'Wäertung', heatTotal: 'Heat', back: 'Zréck op de Peak', bestWave: 'Beschte Well', record: 'Rekord!',
  heatOver: 'Heat eriwwer', twoBest: 'Déi zwou bescht Wellen', noWave: 'Keng Well gesurft', time0: 'Zäit',
  touchUp: { paddle: 'Paddelen', ride: 'Pompelen', air: 'Packen' }, touchDown: { paddle: 'Dauchen', ride: 'Hocken', air: 'Packen' }, touchJump: { paddle: 'Opstoen', ride: 'Sprangen', air: 'Salto' },
  helpBody: [
    ['Wéi et geet', [
      'Paddel bei de Peak: de Feil uewe weist de Wee.',
      'Dréi dech Richtung Strand a paddel, wann d\'Well kënnt. Wann „Opstoen!“ steet: Espace.',
      'Fuer virun der briechender Lëps laanscht d\'Well. Erop an erof op der Mauer gëtt Vitess.',
      'Uewen op der Well: dréi erëm erof, oder fuer séier erop an d\'Loft. Hannen eriwwer ass d\'Well fort (Kick-out).',
      'Bleif no un der Lëps a hock dech (↓): esou kënns de an d\'Tube.',
      'An der Tube: pompel, wann de Schaum hannendrun kënnt; hock dech, fiers de vir eraus. All 2 s sinn d\'Punkte geséchert.',
      'Verschidde Manöver no openeen: méi Punkten. E Wipeout kascht déi lescht Kette.',
      'An der Loft: ← → dréinen, ↑ ↓ d\'Briet packen, Espace e Salto. Gëtt automatesch fäerdeg, wann d\'Zäit duergeet.',
      'Wäisst Waasser kënnt op dech zou? Ënnerdauchen (↓).',
    ]],
    ['Tastatur', [
      '← → oder A D: lenken · an der Loft dréinen',
      '↑ oder W: paddelen · pompelen · an der Loft d\'Briet packen',
      '↓ oder S: ënnerdauchen · hocken · an der Loft d\'Briet packen',
      'Espace: opstoen · sprangen · an der Loft e Salto (mat ← → dobäi: Corked)',
      'R: zréck op de Peak · T: Dageszäit · G: Wieder · M: Toun · Esc: Menü · H: Hëllef',
    ]],
    ['Touch a Gamepad', [
      'Lénks: mam Daum lenken. Riets: ▲ paddelen / pompelen, ▼ dauchen / hocken, ⤒ opstoen / sprangen / an der Loft e Salto.',
      'Gamepad: lénke Stick lenken, A opstoen / sprangen, B dauchen / hocken, X oder RT paddelen / pompelen, Y zréck op de Peak, Start Menü.',
    ]],
  ],
},
  en: {
  title: 'Surf Spot',
  sub: 'A reef, a wave, your line.',
  heat: 'Heat · 4 minutes', heatInfo: 'Your two best waves count. For the leaderboard.',
  free: 'Free surf', freeInfo: 'No clock. Your best wave goes on the leaderboard.',
  go: 'Go', resume: 'Resume', tutorial: 'How to play?', menu: 'Menu', help: 'Help', close: 'Close', again: 'Again', toMenu: 'Menu',
  time: 'Time of day', weather: 'Weather', random: 'Random', gfx: 'Graphics', sound: 'Sound', on: 'On', off: 'Off',
  peak: 'To the peak', wait: 'Wait for the wave', coming: 'Wave coming', next: 'Next wave: {s} s', paddle: 'Paddle!', turn: 'Turn to the beach and paddle!', popup: 'Pop up!', rideIt: 'Ride!',
  early: 'Too early!', late: 'Too late: over the falls!', lip: 'The lip got you!', whitewater: 'The whitewater got you!', landCrash: 'Bad landing!', pushed: 'Duck dive (↓)!', foam: 'The tube closed!',
  tubeSafe: 'safe', faster: 'Faster!',
  duckNow: 'Whitewater: duck dive (↓)!', tube: 'Tube!', kickout: 'Kick-out', dropIn: 'Drop-in! That wave was taken.', over: 'Wave over', slow: 'Too slow', shallow: 'Too shallow',
  wave: 'Wave {n}', chainLost: 'Chain lost', points: 'Points', judge: 'Judges', heatTotal: 'Heat', back: 'Back to the peak', bestWave: 'Best wave', record: 'Record!',
  heatOver: 'Heat over', twoBest: 'Your two best waves', noWave: 'No wave surfed', time0: 'Time',
  waveOne: 'wave', waveMany: 'waves', wipeout: 'Wipeout!',
  touchUp: { paddle: 'Paddle', ride: 'Pump', air: 'Grab' }, touchDown: { paddle: 'Duck', ride: 'Crouch', air: 'Grab' }, touchJump: { paddle: 'Pop up', ride: 'Jump', air: 'Flip' },
  timeNames: { moien: 'Morning', mettes: 'Noon', nomettes: 'Afternoon', owes: 'Evening', nuecht: 'Night' },
  weatherNames: { klor: 'Clear', wollekeg: 'Cloudy', bedeckt: 'Overcast', reen: 'Rain', niwwel: 'Fog' },
  gfxNames: { auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', title: 'Graphics' },
  helpBody: [
    ['How it works', [
      'Paddle to the peak: the arrow at the top shows the way.',
      'Turn to the beach and paddle when the wave comes. When "Pop up!" shows: Space.',
      'Ride ahead of the breaking lip along the wave. Going up and down the wall gives speed.',
      'At the top of the wave: turn back down, or go up fast for an air. Over the back, the wave is gone (kick-out).',
      'Stay close to the lip and crouch (↓): that is how you get into the tube.',
      'In the tube: pump when the foam comes from behind; crouch and ride out the front. Every 2 s your points are safe.',
      'Several moves in a row: more points. A wipeout costs the last chain.',
      'In the air: ← → spin, ↑ ↓ grab the rail, Space a flip. It finishes by itself when the time runs out.',
      'Whitewater coming at you? Duck dive (↓).',
    ]],
    ['Keyboard', [
      '← → or A D: steer · spin in the air',
      '↑ or W: paddle · pump · grab the rail in the air',
      '↓ or S: duck dive · crouch · grab the rail in the air',
      'Space: pop up · jump · a flip in the air (with ← → too: Corked)',
      'R: back to the peak · T: time of day · G: weather · M: sound · Esc: menu · H: help',
    ]],
    ['Touch and gamepad', [
      'Left: steer with your thumb. Right: ▲ paddle / pump, ▼ duck / crouch, ⤒ pop up / jump / flip in the air.',
      'Gamepad: left stick steers, A pop up / jump, B duck / crouch, X or RT paddle / pump, Y back to the peak, Start menu.',
    ]],
  ],
},
};
TXT.lb.waveOne = 'Well'; TXT.lb.waveMany = 'Wellen'; TXT.lb.wipeout = 'Wipeout!';
TXT.lb.timeNames = { moien: 'Moien', mettes: 'Mëttes', nomettes: 'Nomëttes', owes: 'Owes', nuecht: 'Nuecht' };
TXT.lb.weatherNames = { klor: 'Klor', wollekeg: 'Wollekeg', bedeckt: 'Bedeckt', reen: 'Reen', niwwel: 'Niwwel' };
TXT.lb.gfxNames = { auto: 'Automatesch', low: 'Niddreg', medium: 'Mëttel', high: 'Héich', title: 'Grafik' };
/** The texts of the active language (Luxembourgish default); read live, so a language switch shows at once. */
export const T = new Proxy({}, { get: (_, k) => { const v = TXT[lang()][k]; return v !== undefined ? v : TXT.lb[k]; } });
const fmt = (n) => num(n);
export const labelOf = (kind, id) => (kind === 'time' ? T.timeNames : kind === 'weather' ? T.weatherNames : T.gfxNames)[id] || id;
const tr = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k]);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONS = {
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.6A3.3 3.3 0 0 0 7 18z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 9a3 3 0 1 1 4.3 2.7c-.9.5-1.5 1.1-1.5 2.1v.7M12 18.2v.3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  peak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l6 15-6-3.5L6 18z" fill="currentColor"/></svg>',
};

const helpHtml = () => T.helpBody.map(([h, lines]) => `<h3>${h}</h3><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('');

export function createUI({ root, onAction }) {
  const hud = el('div', 'shud');
  hud.innerHTML = `
    <div class="hud-tl"><div class="pts"><b id="hudPts">0</b><small data-t="points">${T.points}</small></div><div class="chain" id="hudChain"></div><div class="heatline" id="hudHeat"></div></div>
    <div class="hud-tc"><div class="nav" id="hudNav"><span class="arrow" id="hudArrow">${ICONS.peak}</span><span class="nav-txt"><b id="hudDist">0 m</b><small id="hudNavLbl">${T.peak}</small></span></div><div class="status" id="hudStatus"></div><div class="clock" id="hudClock"></div></div>
    <div class="hud-tr"><div class="hud-btns">
      <button type="button" class="hbtn" data-act="menu" data-ta="menu" aria-label="${T.menu}">${ICONS.menu}</button>
      <button type="button" class="hbtn" data-act="time" data-ta="time" aria-label="${T.time}">${ICONS.sun}</button>
      <button type="button" class="hbtn" data-act="weather" data-ta="weather" aria-label="${T.weather}">${ICONS.cloud}</button>
      <button type="button" class="hbtn" data-act="peak" data-ta="back" aria-label="${T.back}">${ICONS.peak}</button>
    </div></div>
    <div class="pop" id="hudPop"></div><div class="banner" id="hudBanner"></div><div class="toast" id="hudToast"></div>
    <div class="wcard" id="waveCard" hidden></div>`;
  root.appendChild(hud);
  hud.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); onAction(b.dataset.act); b.blur(); }));
  const $ = (id) => hud.querySelector('#' + id);
  const pts = $('hudPts'), chain = $('hudChain'), heatLine = $('hudHeat'), nav = $('hudNav'), arrow = $('hudArrow'), dist = $('hudDist'), navLbl = $('hudNavLbl'), status = $('hudStatus'), clock = $('hudClock');
  const pop = $('hudPop'), banner = $('hudBanner'), toastEl = $('hudToast'), waveCard = $('waveCard');
  let popTimer = 0, bannerTimer = 0, toastTimer = 0, cardTimer = 0;

  // ---- the menu (start screen and pause)
  const menu = el('div', 'smenu');
  menu.innerHTML = `<div class="menu-box" role="dialog" aria-modal="true" aria-labelledby="menuTitle">
    <div class="menu-head"><div><h1 id="menuTitle" data-t="title">${T.title}</h1><p data-t="sub">${T.sub}</p></div><button type="button" class="mclose" data-m="close" data-ta="close" aria-label="${T.close}">×</button></div>
    <div class="modes">
      <button type="button" class="mode" data-mode="heat"><b data-t="heat">${T.heat}</b><small data-t="heatInfo">${T.heatInfo}</small><span class="best" id="bestHeat"></span></button>
      <button type="button" class="mode" data-mode="free"><b data-t="free">${T.free}</b><small data-t="freeInfo">${T.freeInfo}</small><span class="best" id="bestWave"></span></button>
    </div>
    <div class="settings">
      <label><span data-t="time">${T.time}</span><select id="selTime"></select></label>
      <label><span data-t="weather">${T.weather}</span><select id="selWeather"></select></label>
      <label><span data-t="gfx">${T.gfx}</span><select id="selGfx"></select></label>
      <label><span data-t="sound">${T.sound}</span><select id="selSound"><option value="on" data-t="on">${T.on}</option><option value="off" data-t="off">${T.off}</option></select></label>
    </div>
    <div class="menu-foot"><span class="foot-l"><button type="button" class="link" data-m="tutorial" data-t="tutorial">${T.tutorial}</button><button type="button" class="link" data-m="help" data-t="help">${T.help}</button></span><button type="button" class="primary" data-m="resume" id="menuResume" data-t="resume">${T.resume}</button></div>
  </div>`;
  root.appendChild(menu);
  const helpBox = el('div', 'shelp');
  helpBox.innerHTML = `<div class="menu-box" role="dialog" aria-modal="true" aria-labelledby="helpTitle"><div class="menu-head"><h2 id="helpTitle" data-t="help">${T.help}</h2><button type="button" class="mclose" data-h="close" data-ta="close" aria-label="${T.close}">×</button></div>
    <div class="help-body">${helpHtml()}</div>
    <div class="menu-foot"><span></span><button type="button" class="primary" data-h="close" data-t="close">${T.close}</button></div></div>`;
  root.appendChild(helpBox);
  helpBox.hidden = true;
  helpBox.querySelectorAll('[data-h="close"]').forEach((b) => b.addEventListener('click', () => onAction('helpClose')));
  menu.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => onAction('start', b.dataset.mode)));
  menu.querySelector('[data-m="help"]').addEventListener('click', () => onAction('help'));
  menu.querySelector('[data-m="tutorial"]').addEventListener('click', () => onAction('tutorial'));
  menu.querySelectorAll('[data-m="close"], [data-m="resume"]').forEach((b) => b.addEventListener('click', () => onAction('resume')));
  const sel = { time: menu.querySelector('#selTime'), weather: menu.querySelector('#selWeather'), gfx: menu.querySelector('#selGfx'), sound: menu.querySelector('#selSound') };
  const G = window.ArcadeGfx;
  const fillSelects = () => {
    const keep = Object.fromEntries(Object.entries(sel).map(([k, e]) => [k, e.value]));
    const opts = (map) => `<option value="random">${T.random}</option>${Object.keys(map).map((k) => `<option value="${k}">${labelOf(map === TIMES ? 'time' : 'weather', k)}</option>`).join('')}`;
    sel.time.innerHTML = opts(TIMES);
    sel.weather.innerHTML = opts(WEATHERS);
    sel.gfx.innerHTML = ['auto', 'low', 'medium', 'high'].map((k) => `<option value="${k}">${labelOf('gfx', k)}</option>`).join('');
    for (const [k, v] of Object.entries(keep)) if (v) sel[k].value = v;
  };
  fillSelects();
  const setBests = () => {
    menu.querySelector('#bestHeat').textContent = bests.heat ? `${T.record.replace('!', '')}: ${fmt(bests.heat)}` : '';
    menu.querySelector('#bestWave').textContent = bests.wave ? `${T.bestWave}: ${fmt(bests.wave)}` : '';
  };
  /** Re-label everything that was built once (a language switch while the menu or the game is open). */
  const applyLang = () => {
    hud.querySelectorAll('[data-t], [data-ta]').forEach((e) => { if (e.dataset.t) e.textContent = T[e.dataset.t]; if (e.dataset.ta) e.setAttribute('aria-label', T[e.dataset.ta]); });
    [menu, helpBox].forEach((box) => box.querySelectorAll('[data-t], [data-ta]').forEach((e) => { if (e.dataset.t) e.textContent = T[e.dataset.t]; if (e.dataset.ta) e.setAttribute('aria-label', T[e.dataset.ta]); }));
    fillSelects();
    helpBox.querySelector('.help-body').innerHTML = helpHtml();
    document.documentElement.lang = lang();
    if (lastCard) ui.showWaveCard(lastCard, true);
    if (lastResult && !result.hidden) ui.showResult(lastResult, true);
    setBests();
  };
  for (const [k, s] of Object.entries(sel)) s.addEventListener('change', () => onAction('setting', { key: k, value: s.value }));

  // ---- heat result
  const result = el('div', 'sresult');
  result.hidden = true;
  root.appendChild(result);

  function show(e, ms, cls) { e.className = e.className.split(' ')[0] + ' show' + (cls ? ' ' + cls : ''); return setTimeout(() => { e.className = e.className.split(' ')[0]; }, ms); }

  let lastCard = null, lastResult = null, bests = { heat: 0, wave: 0 };
  /** the toast sits above the wave card when the card is open (its height changes: the "chain lost" line), else where the CSS puts it */
  function placeToast() {
    if (waveCard.hidden || document.body.classList.contains('touch')) { toastEl.style.bottom = ''; return; }     // (touch: at the left, clear of the card)
    const top = waveCard.getBoundingClientRect().top, rootBox = hud.getBoundingClientRect();
    toastEl.style.bottom = `${Math.round(rootBox.bottom - top + 12)}px`;
  }
  const ui = {
    hud, menu,
    isMenuOpen: () => !menu.hidden || !helpBox.hidden || !result.hidden,
    openMenu({ started, choice, gfx, muted, bestHeat, bestWave }) {
      menu.hidden = false;
      menu.classList.toggle('started', !!started);
      sel.time.value = choice.time; sel.weather.value = choice.weather; sel.gfx.value = gfx; sel.sound.value = muted ? 'off' : 'on';
      bests = { heat: bestHeat, wave: bestWave };
      setBests();
      const first = menu.querySelector(started ? '#menuResume' : '[data-mode="heat"]');
      setTimeout(() => first && first.focus({ preventScroll: true }), 30);
    },
    closeMenu() { menu.hidden = true; },
    openHelp() { helpBox.hidden = false; setTimeout(() => helpBox.querySelector('.primary').focus({ preventScroll: true }), 30); },
    closeHelp() { helpBox.hidden = true; },
    isHelpOpen: () => !helpBox.hidden,
    setPoints(n, live) { pts.textContent = fmt(n); pts.parentElement.classList.toggle('live', !!live); },
    /** the open chain: +its value (not safe yet), ×multiplier, the last moves */
    setChain(moves, mult, pending = 0) {
      if (!moves.length) { chain.textContent = ''; return; }
      chain.innerHTML = `${pending ? `<span class="pend">+${fmt(pending)}</span> ` : ''}<span class="mult">×${dec(mult)}</span> ${moves.slice(-3).map((m) => esc(m.name)).join(' · ')}`;
    },
    setHeat(text) { heatLine.textContent = text; },
    setClock(sec) { if (sec === null) { clock.textContent = ''; return; } const s = Math.max(0, Math.ceil(sec)); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; clock.classList.toggle('low', s <= 20); },
    /** the way to the peak: angle (rad, 0 = straight ahead), metres; null hides it */
    setNav(angle, metres, label) {
      if (angle === null) { nav.hidden = true; return; }
      nav.hidden = false;
      arrow.style.transform = `rotate(${angle.toFixed(3)}rad)`;
      dist.textContent = `${Math.round(metres)} m`;
      if (navLbl.textContent !== label) navLbl.textContent = label;
    },
    setStatus(text, cls = '') { if (status.textContent !== text) status.textContent = text; status.className = 'status' + (cls ? ' ' + cls : ''); },
    popMove(name, points) { clearTimeout(popTimer); pop.innerHTML = `<b>${esc(name)}</b><span>+${fmt(points)}</span>`; popTimer = show(pop, 1300); },
    bannerShow(text, bad = false, ms = 1600) { clearTimeout(bannerTimer); banner.textContent = text; bannerTimer = show(banner, ms, bad ? 'bad' : ''); },
    toast(text) { clearTimeout(toastTimer); toastEl.textContent = text; placeToast(); toastTimer = show(toastEl, 1800); },
    showWaveCard(args, again = false) {
      const { n, points, lost = 0, heat, best, record } = args;
      lastCard = args;
      if (!again) clearTimeout(cardTimer);
      waveCard.innerHTML = `<div class="wc-head">${tr(T.wave, { n })}${record ? ` <span class="tag">${T.record}</span>` : ''}</div>
        <div class="wc-row"><div><b>${fmt(points)}</b><small>${T.points}</small></div><div><b>${dec(judgeOf(points))}</b><small>${T.judge}</small></div>${heat !== null ? `<div><b>${fmt(heat)}</b><small>${T.heatTotal}</small></div>` : `<div><b>${fmt(best)}</b><small>${T.bestWave}</small></div>`}</div>
        ${lost > 0 ? `<div class="wc-lost">${T.chainLost}: −${fmt(lost)}</div>` : ''}
        <button type="button" class="primary" data-act="peak">${T.back} <kbd>R</kbd></button>`;
      waveCard.querySelector('[data-act="peak"]').addEventListener('click', (e) => { e.stopPropagation(); onAction('peak'); });
      waveCard.hidden = false; pop.classList.remove('show');       // the last move's pop-up gives way to the card and the banner
      placeToast();
      if (!again) cardTimer = setTimeout(() => { waveCard.hidden = true; lastCard = null; }, 6500);
    },
    hideWaveCard() { clearTimeout(cardTimer); waveCard.hidden = true; lastCard = null; },
    showResult(args, again = false) {
      const { waves, total, record } = args;
      lastResult = args;
      const top = waves.slice().sort((a, b) => b - a).slice(0, 2);
      result.innerHTML = `<div class="menu-box" role="dialog" aria-modal="true" aria-labelledby="resTitle"><h2 id="resTitle">${T.heatOver}${record ? ` <span class="tag">${T.record}</span>` : ''}</h2>
        <div class="res-total"><b>${fmt(total)}</b><small>${T.points}</small></div>
        <p class="res-line">${top.length ? `${T.twoBest}: ${top.map(fmt).join(' + ')}` : T.noWave}</p>
        <div class="res-waves">${waves.map((w, i) => `<span class="${top.includes(w) ? 'top' : ''}">${tr(T.wave, { n: i + 1 })}: ${fmt(w)}</span>`).join('')}</div>
        <div class="menu-foot"><button type="button" class="link" data-r="menu">${T.toMenu}</button><button type="button" class="primary" data-r="again">${T.again}</button></div></div>`;
      result.hidden = false;
      result.querySelector('[data-r="again"]').addEventListener('click', () => onAction('again'));
      result.querySelector('[data-r="menu"]').addEventListener('click', () => onAction('resultMenu'));
      if (!again) setTimeout(() => result.querySelector('[data-r="again"]').focus({ preventScroll: true }), 30);
    },
    hideResult() { result.hidden = true; },
    isResultOpen: () => !result.hidden,
    setMode(mode) { hud.dataset.mode = mode; },
  };
  onLang(() => applyLang());
  return ui;
}
