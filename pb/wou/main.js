/* Wou ass dat? -- the Luxembourg location game (PixelBreak Arcade). Game flow + screens.
 * Server: scripts/wou-v1.sql (rounds, scores, boards). Pictures: cloudflare/wou-img (opaque tokens). See pb/wou/HANDOFF.md. */
import { api, nav, imgUrl, loadImage } from './api.js';
import { createViewer } from './viewer.js';
import { createGuessMap, createResultMap } from './map.js';
import { t, num, dist, regionName, onLang, isEn } from './lang.js';
import { sound } from './sound.js';

const ROUNDS = 5;
const MAX_ROUND = 5000;
const MIN_GUESS_MS = 1700;          // the server refuses a guess under 1.5 s
const SAVE_KEY = 'wou_game';
const PREFS_KEY = 'wou_prefs';
const MODES = ['move', 'nomove', 'nmpz'];
const TIMERS = [0, 30, 60, 120, 180];
const BOARDS = { move: { id: 'wou', name: 'Wou ass dat?' }, nomove: { id: 'wou-nomove', name: 'Wou ass dat? (Kucken)' }, nmpz: { id: 'wou-nmpz', name: 'Wou ass dat? (Foto)' } };
const PHONE_QUERY = '(max-width: 699px), (max-height: 520px)';
const MLY_LOGO = new URL('./mapillary.webp', import.meta.url).href;
const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';

const $ = (sel) => document.querySelector(sel);
const root = document.documentElement;
const el = {
  shell: $('#wou'), canvas: $('#pano'), hud: $('#hud'), hudRound: $('#hudRound'), hudScore: $('#hudScore'), hudTimer: $('#hudTimer'),
  compass: $('#compass'), needle: $('#compassNeedle'), credit: $('#credit'), mask: $('#mask'), maskText: $('#maskText'), maskRetry: $('#maskRetry'),
  tools: $('#tools'), btnBackStart: $('#btnBackStart'), btnFwd: $('#btnFwd'), btnBack: $('#btnBack'),
  dock: $('#dock'), dockMap: $('#guessMap'), btnGuess: $('#btnGuess'), btnDockSize: $('#btnDockSize'), btnDockClose: $('#btnDockClose'), fab: $('#btnMap'),
  result: $('#result'), resultMap: $('#resultMap'), resScore: $('#resScore'), resBar: $('#resBar'), resDist: $('#resDist'), resPlace: $('#resPlace'), resCredit: $('#resCredit'), btnNext: $('#btnNext'), resRound: $('#resRound'),
  final: $('#final'), finalMap: $('#finalMap'), finTotal: $('#finTotal'), finRounds: $('#finRounds'), finBoard: $('#finBoard'), finNote: $('#finNote'), btnAgain: $('#btnAgain'), btnMenu: $('#btnMenu'), btnShare: $('#btnShare'), finTitle: $('#finTitle'),
  menu: $('#menu'), dailyCard: $('#dailyCard'), dailyState: $('#dailyState'), btnDaily: $('#btnDaily'), dailyBoard: $('#dailyBoard'), modeBtns: [...document.querySelectorAll('[data-mode]')], timerSel: $('#timerSel'), btnStart: $('#btnStart'), menuMsg: $('#menuMsg'),
  toast: $('#toast'),
};

const game = {
  phase: 'menu', id: null, daily: null, mode: 'move', timer: 0, n: 0, total: 0,
  round: null, startToken: null, token: null, roundStartedAt: 0, timerEnd: 0, pin: null, guessing: false,
  results: [], walked: false, otherRoad: false, stepBusy: false, frameCache: new Map(),
};
window.__wou = { game, get viewer() { return viewer; } };

// ---------- prefs ----------
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (MODES.includes(p.mode)) game.mode = p.mode;
    if (TIMERS.includes(p.timer)) game.timer = p.timer;
  } catch { /* defaults */ }
}
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ mode: game.mode, timer: game.timer })); } catch { /* private mode */ } }

// ---------- viewer + maps ----------
const viewer = createViewer(el.canvas, { onStep: (link) => step(link), onView: (s) => paintCompass(s.yaw) });
const guessMap = createGuessMap(el.dockMap, { onPin: (p) => { game.pin = p; sound.pin(); paintGuessButton(); } });
let resultMap = null, finalMap = null;

function paintCompass(yaw) {
  el.needle.style.transform = `rotate(${-yaw}deg)`;
}
el.compass.addEventListener('click', () => { viewer.state.yaw = viewer.state.pano ? 0 : viewer.state.yaw; viewer.state.dirty = true; });

// ---------- phase + layout ----------
function setPhase(p) {
  game.phase = p;
  root.dataset.wouPhase = p;
  el.menu.hidden = p !== 'menu';
  el.result.hidden = p !== 'result';
  el.final.hidden = p !== 'final';
  const playing = p === 'play' || p === 'loading';
  el.hud.hidden = !playing;
  el.dock.hidden = !playing;
  el.fab.hidden = !playing || !isPhone();
  el.tools.hidden = p !== 'play';
  el.compass.hidden = !playing;
  el.credit.hidden = !playing;
  if (!playing) closeSheet();
}

const phoneMq = window.matchMedia(PHONE_QUERY);
const isPhone = () => phoneMq.matches;
function onLayout() {
  root.classList.toggle('wou-phone', isPhone());
  el.fab.hidden = !(game.phase === 'play' || game.phase === 'loading') || !isPhone();
  if (!isPhone()) closeSheet();
  guessMap.refit();
  if (resultMap) resultMap.invalidate();
  if (finalMap) finalMap.invalidate();
}
phoneMq.addEventListener ? phoneMq.addEventListener('change', onLayout) : phoneMq.addListener(onLayout);
window.addEventListener('resize', () => requestAnimationFrame(onLayout));

function openSheet() {
  el.dock.classList.add('open');
  el.fab.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => guessMap.refit());
}
function closeSheet() {
  el.dock.classList.remove('open');
  el.fab.setAttribute('aria-expanded', 'false');
}
el.fab.addEventListener('click', () => (el.dock.classList.contains('open') ? closeSheet() : openSheet()));
el.btnDockClose.addEventListener('click', closeSheet);
// desktop: the corner map grows while the mouse is on it; the ⤢ button keeps it big (touch tablets use the button)
let dockPinned = false;
el.dock.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !isPhone()) { el.dock.classList.add('big'); setTimeout(() => guessMap.invalidate(), 220); } });
el.dock.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !dockPinned && !isPhone()) { el.dock.classList.remove('big'); setTimeout(() => guessMap.invalidate(), 220); } });
el.btnDockSize.addEventListener('click', () => {
  dockPinned = !el.dock.classList.contains('big') || !dockPinned;
  el.dock.classList.toggle('big', dockPinned);
  el.btnDockSize.setAttribute('aria-pressed', String(dockPinned));
  setTimeout(() => guessMap.invalidate(), 220);
});

function paintGuessButton() {
  const ready = !!game.pin && game.phase === 'play' && !game.guessing;
  el.btnGuess.disabled = !ready;
  el.btnGuess.textContent = game.pin ? t('guess') : t('placePin');
  el.fab.classList.toggle('has-pin', !!game.pin);
}

// ---------- HUD ----------
function paintHud() {
  el.hudRound.innerHTML = `${t('round')} <b>${game.n || 1}</b><span>/${ROUNDS}</span>`;
  el.hudScore.innerHTML = `<b>${num(game.total)}</b> ${t('pts')}`;
}

let timerRaf = 0, lastTickSecond = -1;
function runTimer() {
  cancelAnimationFrame(timerRaf);
  if (!game.timer || game.phase !== 'play') { el.hudTimer.hidden = true; return; }
  el.hudTimer.hidden = false;
  const tick = () => {
    if (game.phase !== 'play') return;
    const left = Math.max(0, game.timerEnd - performance.now());
    const s = Math.ceil(left / 1000);
    el.hudTimer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.hudTimer.classList.toggle('low', s <= 10);
    if (s <= 10 && s !== lastTickSecond && s > 0) { lastTickSecond = s; sound.tick(); }
    if (left <= 0) { submitGuess(true); return; }
    timerRaf = requestAnimationFrame(tick);
  };
  tick();
}

function toast(text, ms = 2600) {
  el.toast.textContent = text;
  el.toast.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.toast.hidden = true; }, ms);
}

function showMask(text, retry) {
  el.mask.hidden = false;
  el.maskText.textContent = text;
  el.maskRetry.hidden = !retry;
  el.maskRetry.textContent = t('retry');
  el.maskRetry.onclick = retry || null;
}
const hideMask = () => { el.mask.hidden = true; };

function errorText(error) {
  const m = String(error && error.message || error || '');
  if (/rate-limit/.test(m)) return t('errRate');
  if (/fetch|network|timeout|offline|Failed/i.test(m)) return t('errNet');
  return t('errGeneric');
}

// ---------- frames (Worker nav + picture), cached by token so a pre-loaded step is instant ----------
function frame(token) {
  let f = game.frameCache.get(token);
  if (!f) {
    f = Promise.all([nav(token), loadImage(imgUrl(token))]).then(([n, img]) => ({ nav: n, img }));
    f.catch(() => game.frameCache.delete(token));
    game.frameCache.set(token, f);
    if (game.frameCache.size > 24) game.frameCache.delete(game.frameCache.keys().next().value);
  }
  return f;
}

function preloadNeighbours(links) {
  for (const l of links || []) if (l.kind !== 'x') frame(l.token).catch(() => {});
}

function modeFlags() {
  const r = game.round || {};
  return { move: !!r.move, pan: r.pan !== false, zoom: r.zoom !== false };
}

async function step(link) {
  if (game.phase !== 'play' || game.stepBusy || !game.round || !game.round.move) return;
  game.stepBusy = true;
  el.shell.classList.add('stepping');
  try {
    const f = await frame(link.token);
    if (game.phase !== 'play') return;
    viewer.show(link.token, f.nav, f.img, { keepView: true, mode: modeFlags() });
    viewer.pulse();
    sound.step();
    game.token = link.token;
    game.walked = true;
    if (link.kind === 'x') game.otherRoad = true;
    el.btnBackStart.disabled = false;
    preloadNeighbours(f.nav.links);
    paintMoveButtons();
  } catch (error) {
    console.warn('[wou] step failed', error);
    toast(t('errImg'));
  } finally {
    game.stepBusy = false;
    el.shell.classList.remove('stepping');
  }
}

function paintMoveButtons() {
  const canMove = !!(game.round && game.round.move);
  el.btnFwd.hidden = el.btnBack.hidden = !canMove;
  el.btnBackStart.hidden = !canMove;
  el.btnBackStart.disabled = !game.walked;
}
el.btnFwd.addEventListener('click', () => viewer.stepDir(0));
el.btnBack.addEventListener('click', () => viewer.stepDir(180));
el.btnBackStart.addEventListener('click', async () => {
  if (!game.startToken || game.stepBusy) return;
  game.stepBusy = true;
  try {
    const f = await frame(game.startToken);
    viewer.show(game.startToken, f.nav, f.img, { keepView: false, mode: modeFlags() });
    game.token = game.startToken;
    game.walked = false;
    preloadNeighbours(f.nav.links);
    paintMoveButtons();
  } catch (error) { toast(t('errImg')); } finally { game.stepBusy = false; }
});

// ---------- game flow ----------
function saveGame() { try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ id: game.id, daily: game.daily, mode: game.mode, timer: game.timer })); } catch { /* private mode */ } }
function forgetGame() { try { sessionStorage.removeItem(SAVE_KEY); } catch { /* private mode */ } }

async function startGame(daily) {
  el.menuMsg.textContent = '';
  el.btnStart.disabled = true; el.btnDaily.disabled = true;
  try {
    const res = await api.start(game.mode, game.timer || null, daily);
    if (!res || res.error) {
      if (res && res.error === 'daily-done') { el.menuMsg.textContent = t('dailyAlready'); refreshDaily(); return; }
      throw new Error(res ? res.error : 'no answer');
    }
    game.id = res.game; game.daily = res.daily || null; game.mode = res.mode; game.timer = res.timer || 0;
    game.total = 0; game.n = 0; game.results = [];
    el.resCredit.innerHTML = ''; el.finNote.innerHTML = '';   // the last game's photo links (a place can come up again)
    setBoard();
    window.Arcade?.startRun?.();
    saveGame();
    if (res.resume) await loadSummary();
    await nextRound();
  } catch (error) {
    console.warn('[wou] start failed', error);
    el.menuMsg.textContent = errorText(error);
  } finally {
    el.btnStart.disabled = false; el.btnDaily.disabled = false;
  }
}

async function loadSummary() {
  const s = await api.summary(game.id);
  game.results = (s.rounds || []).map((r) => ({ ...r }));
  game.total = s.total || 0;
  return s;
}

async function nextRound() {
  setPhase('loading');
  game.pin = null; game.walked = false; game.otherRoad = false; game.guessing = false;
  guessMap.reset();
  viewer.clear();
  paintGuessButton();
  showMask(t('loading'));
  let r;
  try {
    r = await api.round(game.id);
    if (!r || r.error) {
      if (r && r.error === 'finished') { forgetGame(); return showFinal(); }
      throw new Error(r ? r.error : 'no round');
    }
  } catch (error) {
    console.warn('[wou] round failed', error);
    showMask(errorText(error), () => nextRound());
    return;
  }
  game.round = r; game.n = r.n; game.total = r.total || game.total;
  game.startToken = r.token; game.token = r.token;
  game.frameCache.clear();
  paintHud();
  try {
    const f = await frame(r.token);
    viewer.show(r.token, f.nav, f.img, { keepView: false, mode: modeFlags() });
    preloadNeighbours(f.nav.links);
  } catch (error) {
    console.warn('[wou] picture failed', error);
    showMask(t('errImg'), () => { game.frameCache.clear(); loadFrameAgain(); });
    return;
  }
  beginPlay();
}

async function loadFrameAgain() {
  showMask(t('loading'));
  try {
    const f = await frame(game.startToken);
    viewer.show(game.startToken, f.nav, f.img, { keepView: false, mode: modeFlags() });
    preloadNeighbours(f.nav.links);
    beginPlay();
  } catch { showMask(t('errImg'), () => { game.frameCache.clear(); loadFrameAgain(); }); }
}

function beginPlay() {
  hideMask();
  const r = game.round;
  // the server's clock started when it handed out the round (a reload keeps it running)
  game.roundStartedAt = performance.now() - (Number(r.elapsed_ms) || 0);
  game.timerEnd = game.roundStartedAt + (game.timer || 0) * 1000;
  setPhase('play');
  requestAnimationFrame(() => guessMap.refit());
  paintMoveButtons();
  paintGuessButton();
  paintCredit();
  lastTickSecond = -1;
  runTimer();
  el.canvas.focus({ preventScroll: true });
}

async function submitGuess(fromTimer = false) {
  if (game.phase !== 'play' || game.guessing) return;
  if (!game.pin && !fromTimer) return;
  const wait = MIN_GUESS_MS - (performance.now() - game.roundStartedAt);
  if (wait > 0) await new Promise((res) => setTimeout(res, wait));
  game.guessing = true;
  paintGuessButton();
  cancelAnimationFrame(timerRaf);
  const pin = game.pin;
  let res;
  try {
    res = await api.guess(game.id, game.n, pin ? pin[0] : null, pin ? pin[1] : null);
    if (res && res.error === 'too-fast') { await new Promise((r) => setTimeout(r, 800)); res = await api.guess(game.id, game.n, pin ? pin[0] : null, pin ? pin[1] : null); }
    if (!res || res.error) throw new Error(res ? res.error : 'no answer');
  } catch (error) {
    console.warn('[wou] guess failed', error);
    game.guessing = false;
    paintGuessButton();
    toast(errorText(error));
    if (game.timer) runTimer();
    return;
  }
  game.total = res.total;
  game.results = game.results.filter((x) => x.n !== res.n).concat([{ ...res, walked: game.walked, otherRoad: game.otherRoad }]);
  if (res.finished) forgetGame();
  showResult(res, fromTimer && !pin);
}
el.btnGuess.addEventListener('click', () => submitGuess(false));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && game.phase === 'play' && game.pin && !(e.target instanceof Element && e.target.closest('button,input,select'))) submitGuess(false);
  if ((e.key === ' ' || e.key === 'Enter') && game.phase === 'result' && !(e.target instanceof Element && e.target.closest('button'))) { e.preventDefault(); el.btnNext.click(); }
});

// ---------- result ----------
function countUp(node, to, ms = 900, fmt = num) {
  const t0 = performance.now();
  let lastTick = 0;
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    node.textContent = fmt(to * e);
    if (performance.now() - lastTick > 70 && k < 1 && to > 0) { lastTick = performance.now(); sound.tick(); }
    if (k < 1) requestAnimationFrame(tick);
  };
  tick();
}

// Credits. Mapillary asks for its logo + a link back; during a round only the neutral source line (never the picture's own
// page or the creator: both would give the place away), after the guess the creator and the picture's page.
function sourceLink(source, href) {
  if (source === 'mapillary') {
    return `<a class="src-mly" href="${esc(href || 'https://www.mapillary.com')}" target="_blank" rel="noopener"><img src="${MLY_LOGO}" alt="" width="12" height="12">Mapillary</a>`;
  }
  return '<a href="https://panoramax.fr" target="_blank" rel="noopener">Panoramax</a>';
}
const ccLink = () => `<a href="${CC_BY_SA}deed.${isEn() ? 'en' : 'de'}" target="_blank" rel="noopener">CC BY-SA 4.0</a>`;

function paintCredit() {
  const source = game.round && game.round.source === 'mapillary' ? 'mapillary' : 'panoramax';
  el.credit.innerHTML = `${t('photos')}: ${sourceLink(source)} · CC BY-SA 4.0`;
}

function creditLine(r, walked) {
  const source = r.source === 'mapillary' ? 'mapillary' : 'panoramax';
  const who = r.author ? r.author : (source === 'mapillary' ? 'Mapillary' : 'Panoramax');
  const date = r.captured ? ` · ${r.captured.slice(0, 7)}` : '';
  const others = walked ? ` + ${t('andOthers')}` : '';
  return `${t('photos')}: ${esc(who)}${others}${date} · ${sourceLink(source, r.link)}, ${ccLink()}`;
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function showResult(res, timedOut) {
  setPhase('result');
  if (!resultMap) resultMap = createResultMap(el.resultMap);
  requestAnimationFrame(() => resultMap.show([res]));
  el.resRound.textContent = `${t('round')} ${res.n}/${ROUNDS}`;
  el.resScore.textContent = '0';
  countUp(el.resScore, res.score);
  el.resBar.style.setProperty('--k', String(res.score / MAX_ROUND));
  el.resDist.textContent = res.guess ? `${dist(res.distance_m)} ${t('away')}` : (timedOut || res.late ? t('timeUp') : t('noGuess'));
  el.resPlace.innerHTML = `${t('itWas')} <b>${esc(res.commune)}</b> <span class="tag">${esc(regionName(res.region))}</span>`;
  el.resCredit.innerHTML = creditLine(res, game.otherRoad);
  el.btnNext.textContent = res.finished ? t('results') : t('next');
  setTimeout(() => sound.result(res.score), 120);
  setTimeout(() => el.btnNext.focus({ preventScroll: true }), 50);
}
el.btnNext.addEventListener('click', () => {
  if (game.n >= ROUNDS) showFinal(); else nextRound();
});

// ---------- final ----------
async function showFinal() {
  setPhase('final');
  try { const s = await loadSummary(); game.total = s.total; game.ranked = !!s.ranked; } catch (error) { console.warn('[wou] summary failed', error); }
  if (!finalMap) finalMap = createResultMap(el.finalMap);
  requestAnimationFrame(() => finalMap.show(game.results, { numbered: true }));
  el.finTitle.textContent = game.daily ? `${t('daily')} · ${fmtDay(game.daily)}` : t('final');
  el.finTotal.textContent = '0';
  countUp(el.finTotal, game.total, 1300);
  el.finRounds.innerHTML = game.results.map((r) => `<li><span class="n">${r.n}</span><span class="pl">${esc(r.commune)}<small>${esc(regionName(r.region))} · ${r.guess ? dist(r.distance_m) : t('noGuess')}</small></span><b>${num(r.score)}</b></li>`).join('');
  const authors = [...new Set(game.results.map((r) => r.author).filter(Boolean))];
  const sources = [...new Set(game.results.map((r) => (r.source === 'mapillary' ? 'mapillary' : 'panoramax')))];
  el.finNote.innerHTML = `${t('photos')}: ${esc(authors.join(', ') || sources.join(', '))}${game.results.some((r) => r.otherRoad) ? ' + ' + t('andOthers') : ''} · ${sources.map((src) => sourceLink(src)).join(', ')}, ${ccLink()}`;
  setTimeout(() => sound.final(), 200);
  window.Arcade?.gameOver?.(game.total);
  el.finBoard.innerHTML = '';
  if (game.daily) renderDailyBoard(el.finBoard, true).then(() => { if (!game.ranked) el.finBoard.insertAdjacentHTML('beforeend', `<p class="hint">${t('dailyGuest')}</p>`); });
  else el.finBoard.innerHTML = `<p class="hint">${t(game.ranked ? 'boardHint' : 'guestHint')}</p>`;
}
el.btnAgain.addEventListener('click', () => startGame(false));
el.btnMenu.addEventListener('click', () => openMenu());
el.btnShare.addEventListener('click', async () => {
  const blocks = game.results.map((r) => (r.score >= 4500 ? '🟩' : r.score >= 3000 ? '🟨' : r.score >= 1000 ? '🟧' : '⬛')).join('');
  const text = `Wou ass dat? ${game.daily ? fmtDay(game.daily) : ''}\n${blocks} ${num(game.total)} / 25${isEn() ? ',' : ' '}000\nhttps://ian.lu/pixelbreak.html?g=wou`;
  try {
    if (navigator.share && isTouch()) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast(t('shareCopied')); }
  } catch { /* cancelled */ }
});
const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

function fmtDay(day) {
  const d = new Date(String(day) + 'T12:00:00');
  return d.toLocaleDateString(isEn() ? 'en-GB' : 'de-LU', { day: 'numeric', month: 'long' });
}

// ---------- daily + menu ----------
async function renderDailyBoard(host, withTitle) {
  host.innerHTML = `<div class="board"><h3>${withTitle ? t('dailyBoard') : ''}</h3><p class="muted">…</p></div>`;
  try {
    const rows = await api.dailyBoard();
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) { host.innerHTML = `<div class="board">${withTitle ? `<h3>${t('dailyBoard')}</h3>` : ''}<p class="muted">${t('dailyNobody')}</p></div>`; return; }
    let prev = 0;
    const lines = list.map((r) => {
      const gap = prev && r.rank > prev + 1 ? '<li class="gap">…</li>' : '';
      prev = r.rank;
      return `${gap}<li class="${r.is_self ? 'me' : ''}" data-rank="${r.rank}"><span class="n">${r.rank}.</span><span class="pl">${esc(r.username)}</span><b>${num(r.total)}</b></li>`;
    }).join('');
    host.innerHTML = `<div class="board">${withTitle ? `<h3>${t('dailyBoard')} <small>${list[0].players} ${isEn() ? 'players' : 'Spiller'}</small></h3>` : ''}<ol>${lines}</ol></div>`;
  } catch (error) {
    console.warn('[wou] daily board failed', error);
    host.innerHTML = '';
  }
}

async function refreshDaily() {
  el.dailyState.textContent = '';
  el.btnDaily.textContent = t('dailyPlay');
  el.btnDaily.disabled = false;
  el.dailyCard.classList.remove('done');
  try {
    const s = await api.dailyStatus();
    if (s && s.state === 'done') {
      el.dailyCard.classList.add('done');
      el.dailyState.innerHTML = `${t('dailyDone')}: <b>${num(s.total)}</b> ${t('pts')}`;
      el.btnDaily.disabled = true;
      el.btnDaily.textContent = t('dailyDone');
    } else if (s && s.state === 'running') {
      el.btnDaily.textContent = t('dailyResume');
    }
  } catch (error) { console.warn('[wou] daily status failed', error); }
  renderDailyBoard(el.dailyBoard, true);
}

function paintMenu() {
  for (const b of el.modeBtns) {
    const on = b.dataset.mode === game.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  el.timerSel.value = String(game.timer || 0);
}

function openMenu() {
  setPhase('menu');
  viewer.clear();
  paintMenu();
  refreshDaily();
}

for (const b of el.modeBtns) b.addEventListener('click', () => { game.mode = b.dataset.mode; savePrefs(); paintMenu(); setBoard(); });
el.timerSel.addEventListener('change', () => { game.timer = Number(el.timerSel.value) || 0; savePrefs(); });
el.btnStart.addEventListener('click', () => startGame(false));
el.btnDaily.addEventListener('click', () => startGame(true));

function setBoard() {
  const b = BOARDS[game.mode] || BOARDS.move;
  window.Arcade?.setBoard?.({ id: b.id, name: b.name });
}

// ---------- language ----------
function paintStatic() {
  document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = t(n.dataset.t); });
  document.querySelectorAll('[data-t-label]').forEach((n) => { const v = t(n.dataset.tLabel); n.setAttribute('aria-label', v); n.title = v; });
  el.timerSel.querySelectorAll('option').forEach((o) => { o.textContent = o.value === '0' ? t('timerOff') : (Number(o.value) >= 120 ? `${Number(o.value) / 60} min` : `${o.value} s`); });
  paintHud();
  paintGuessButton();
  if (game.phase === 'play') paintCredit();
  if (game.phase === 'menu') refreshDaily();
}
onLang(paintStatic);

// ---------- mute ----------
window.Arcade?.onMute?.((m) => sound.setMuted(m));

// ---------- boot ----------
async function boot() {
  loadPrefs();
  paintStatic();
  onLayout();
  setBoard();
  let resumed = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVE_KEY) || 'null');
    if (saved && saved.id) {
      game.id = saved.id; game.daily = saved.daily; game.mode = saved.mode || game.mode; game.timer = saved.timer || 0;
      await loadSummary();
      resumed = true;
      setBoard();
      await nextRound();
    }
  } catch (error) {
    console.warn('[wou] could not resume', error);
    forgetGame();
    resumed = false;
  }
  if (!resumed) openMenu();
  root.dataset.wouReady = '1';
  window.__wouLoad?.done?.();
}
boot();
