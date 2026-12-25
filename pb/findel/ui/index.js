// createUI: the one door for the shell. Screens are re-rendered from (name, data), so a language switch is just another render.
import { el, esc, moneyText, reducedMotion } from './dom.js';
import { icon } from './icons.js';
import { translate, has } from '../i18n/index.js';
import { createHud } from './hud.js';
import { createPins, EVENT_ICON } from './pins.js';
import * as S from './screens.js';
import { report, animateReport } from './report.js';
import { airport } from './airport.js';
import { buildShop } from './shop.js';
import { logbook, goalIcon } from './logbook.js';
import { extraResult } from './extras.js';
import { createHintStore, HINT_ICON } from './hints.js';
import { createControlsCard } from './controls.js';
import { createGuide } from './guide.js';
import { loadSettings, storeSettings, loadLogbook, loadChallenges } from '../save.js';

const VIEWS = { title: S.title, daystart: S.daystart, pause: S.pause, settings: S.settings, credits: S.credits, practice: S.practice, landing: S.landing, challengeResult: S.challengeResult, extraResult, report, airport, logbook };
const SUB = new Set(['settings', 'credits', 'practice', 'logbook']);          // opened from another screen, "back" returns there
const TOAST_MS = 2600, TOASTS = 2;
const TOAST_ICON = { landed: 'land', departed: 'takeoff', parked: 'stand', serviceDone: 'check', goAround: 'land', late: 'clock', chain: 'chain', unlock: 'star', eventStart: 'fix', eventEnd: 'check', money: 'coin', saveFail: 'fix', goal: 'trophy', challengeLeg: 'medal' };
const TOAST_SOUND = { unlock: 'unlock', saveFail: 'error', noStand: 'error', noVehicle: 'error', busy: 'error', noMoney: 'error', no: 'error' };
const SKIP_KEY = 'findel_guide_skip';       // the player waved the guide of the first evenings away
const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Build a tiny selector for an action element so focus survives screen re-renders. */
function focusSelector(target) {
  if (!target?.dataset?.a) return null;
  const q = v => String(v).replace(/["\\]/g, '\\$&');
  let sel = `[data-a="${q(target.dataset.a)}"]`;
  if (target.dataset.k) sel += `[data-k="${q(target.dataset.k)}"]`;
  if (target.dataset.v) sel += `[data-v="${q(target.dataset.v)}"]`;
  if (target.dataset.id) sel += `[data-id="${q(target.dataset.id)}"]`;
  return sel;
}

export function createUI({ root, lang, audio, on }) {
  const site = typeof lang === 'object' && lang ? lang : typeof lang === 'string' ? null : window.SiteLang;
  const pickLang = value => (value === 'en' ? 'en' : 'lb');
  let language = pickLang(typeof lang === 'string' ? lang : site?.get?.());
  const t = (key, vars) => translate(language, key, vars);
  const ctx = { t, get lang() { return language; } };
  const emit = (action, data) => on?.(action, data);
  const sound = (name, opts) => audio?.play(name, opts);

  const node = el('div', 'fi');
  node.lang = language;
  node.innerHTML = '<div class="fi-pins"></div><div class="fi-hudhost"></div><div class="fi-evhost" hidden></div><div class="fi-toasts" role="status" aria-live="polite"></div><div class="fi-coach" role="status" aria-live="polite" hidden></div><div class="fi-screen" tabindex="-1" aria-modal="true" hidden></div><div class="fi-intro" role="status" aria-live="polite" hidden></div>';
  root.appendChild(node);
  const [pinHost, hudHost, evHost, toastHost, coach, screen, introHost] = node.children;

  const hints = createHintStore(window);
  const hud = createHud({ host: hudHost, t, emit, sound, lang: () => language });
  const controlsCard = createControlsCard({ root: hud.node, t });
  const guide = createGuide({ root: node, t });
  const guideSkipped = () => { try { return localStorage.getItem(SKIP_KEY) === '1'; } catch { return false; } };
  const skipGuide = on => { try { if (on) localStorage.setItem(SKIP_KEY, '1'); else localStorage.removeItem(SKIP_KEY); } catch { /* it guides again next time */ } };
  const pins = createPins({ host: pinHost, t, emit, insets });
  let current = null, stack = [], stopAnimation = null, coachStep = null, career = null, shopTab = null;
  let cachedLogbook = null, cachedGoals = null, cachedChallenges = null, activeEvent = null, activeHint = null;
  const toasts = [];
  let byKeyboard = false;

  /** Where the want signs may sit: inside the screen, below the HUD bar, clear of the notch. */
  let box = null;
  function measure() {
    const style = getComputedStyle(node);
    const px = name => parseFloat(style.getPropertyValue(name)) || 0;
    const bar = hud.node.firstElementChild.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    const avoid = [hud.node.querySelector('.fi-list'), coach, evHost.firstElementChild, introHost.hidden ? null : introHost].filter(Boolean).map(e => e.getBoundingClientRect()).filter(r => r.width)      // zero size while folded or hidden
      .map(r => ({ left: r.left - rect.left, top: r.top - rect.top, right: r.right - rect.left, bottom: r.bottom - rect.top }));
    box = { left: 6 + px('--fi-safe-l'), right: rect.width - 6 - px('--fi-safe-r'), top: (bar.height ? bar.bottom - rect.top : 70) + 6, bottom: rect.height - 10 - px('--fi-safe-b'), avoid };
  }
  function insets() { if (!box) measure(); return box; }
  const resized = new ResizeObserver(() => { box = null; });
  resized.observe(node);
  resized.observe(hud.node.querySelector('.fi-list'));

  function focusables() {
    const inside = [...screen.querySelectorAll(FOCUSABLE)];
    if (!introHost.hidden) inside.push(...introHost.querySelectorAll(FOCUSABLE));
    return inside.filter(e => !e.closest('[hidden]') && e.getAttribute('tabindex') !== '-1');
  }

  function setBackgroundInert(isModal) {
    for (const host of [pinHost, hudHost, evHost]) {
      if (isModal) { host.setAttribute('aria-hidden', 'true'); if ('inert' in host) host.inert = true; }
      else { host.removeAttribute('aria-hidden'); if ('inert' in host) host.inert = false; }
    }
  }

  function render(animate, restoreSel = null) {
    stopAnimation?.(); stopAnimation = null;
    const activeSel = !animate && screen.contains(document.activeElement) ? focusSelector(document.activeElement) : null;
    const scroll = screen.scrollTop;
    const isOpen = Boolean(current);
    screen.hidden = !isOpen;
    node.classList.toggle('fi-open', isOpen);
    setBackgroundInert(isOpen);
    if (!current) {
      screen.innerHTML = '';
      screen.removeAttribute('role');
      screen.removeAttribute('aria-labelledby');
      return;
    }
    const data = current.name === 'airport'
      ? { ...current.data, tab: shopTab, skip: guideSkipped(), shop: buildShop(current.data, t) }
      : current.name === 'logbook'
        ? { ...current.data, logbook: current.data.logbook ?? cachedLogbook ?? loadLogbook(), goals: current.data.goals ?? cachedGoals }
        : current.name === 'practice'
          ? { tier: career?.tier ?? 1, extras: career?.extras ?? {}, ...current.data, medals: current.data.medals ?? cachedChallenges ?? loadChallenges(), ghost: current.data.ghost ?? (loadSettings().ghost === true) }
          : current.data;
    screen.dataset.screen = current.name;
    screen.dataset.still = animate ? 'no' : 'yes';
    screen.setAttribute('role', current.name === 'title' && current.data?.askNew ? 'alertdialog' : 'dialog');
    screen.innerHTML = VIEWS[current.name](ctx, data);
    screen.toggleAttribute('data-reveal', Boolean(data.shop?.reveal));
    if (screen.querySelector('#fi-screen-title')) screen.setAttribute('aria-labelledby', 'fi-screen-title');
    else screen.removeAttribute('aria-labelledby');
    screen.scrollTop = animate || data.shop?.reveal ? 0 : scroll;
    if (current.name === 'report') stopAnimation = animateReport(screen, sound);
    if (current.name === 'landing') current.data?.result?.landed !== false && sound('star', { index: (current.data?.result?.stars ?? 1) - 1 });
    if (current.name === 'challengeResult' && animate && (current.data?.evaluation?.medals ?? 0) > 0) sound('star', { index: Math.min(2, current.data.evaluation.medals - 1) });
    if (current.name === 'daystart' && animate) sound('gong');

    const wantedSel = restoreSel ?? activeSel;
    if (wantedSel && byKeyboard) {
      const target = screen.querySelector(wantedSel);
      if (target) { target.focus({ preventScroll: true }); return; }
    }
    if ((animate || data.shop?.reveal) && (byKeyboard || node.contains(document.activeElement))) {
      (screen.querySelector('.primary, button, a[href]') ?? screen).focus({ preventScroll: true });
    }
  }

  function hideHint() {
    if (!activeHint) return;
    activeHint = null;
    introHost.hidden = true;
    introHost.innerHTML = '';
    box = null;
  }

  function renderHint() {
    if (!activeHint) return;
    const { id, place } = activeHint;
    if (!has(`hint.${id}`)) { hideHint(); return; }
    introHost.dataset.place = place;
    introHost.dataset.hint = id;
    introHost.innerHTML = `<span class="fi-intro-ico">${icon(HINT_ICON[id] ?? 'lights')}</span><p>${esc(t(`hint.${id}`))}</p><button type="button" class="fi-b primary fi-intro-ok" data-hint-ok="1">${esc(t('hint.ok'))}</button>`;
    introHost.hidden = false;
    box = null;
  }

  function maybeHint(id, place = 'hud') {
    if (activeHint || !hints.due(id) || !has(`hint.${id}`)) return false;
    hints.markSeen(id);
    activeHint = { id, place };
    renderHint();
    return true;
  }

  introHost.addEventListener('click', event => {
    if (!event.target.closest('[data-hint-ok]')) return;
    sound('tap');
    hideHint();
  });

  function open(name, data = {}) {
    const merged = name === 'settings' ? { ...loadSettings(), hints: hints.isEnabled(), ...data } : data;
    const fresh = current?.name !== name;              // the shop is shown again after every purchase: no jump, no re-animation
    if (fresh) hideHint();
    if (fresh && name === 'airport') shopTab = null;       // every evening opens on what is new
    current = { name, data: merged };
    render(fresh);
    if (name === 'airport') {
      const { evening } = buildShop(merged, t).intro;
      if (evening && !guideSkipped()) return;              // the guide does the explaining, no second bubble
      if (fresh && maybeHint('shop', 'shop')) return;
      if (!activeHint && hints.due('staff')) {
        const shop = buildShop(merged, t);
        if (shop.items.some(i => i.kind === 'staff' && !i.locked && !i.owned)) maybeHint('staff', 'shop');
      }
    } else if (fresh && name === 'practice') maybeHint('challenges', 'bottom');
    else if (fresh && name === 'logbook') maybeHint('logbook', 'bottom');
  }

  function clearToasts() {
    while (toasts.length) {
      const item = toasts.pop();
      clearTimeout(item.timer);
      item.node.remove();
    }
  }

  function screenApi(name, data) {
    if (name && name !== 'hud' && name !== 'none' && !VIEWS[name]) { console.warn('[findel] unknown screen', name); return; }
    stack = [];
    if (data?.logbook) cachedLogbook = data.logbook;
    if (data?.goals) cachedGoals = data.goals;
    if (data?.medals) cachedChallenges = data.medals;
    if (name !== 'hud') renderEventSheet(null);
    if (name === 'report') { clearToasts(); if (data?.day === 1) skipGuide(false); }      // a new career is guided again
    if (name !== current?.name) hideHint();
    if (data?.career) career = data.career;
    if (name === 'hud' || name === 'report' || name === 'airport') { career = data?.career ?? career; }
    if (!name || name === 'hud' || name === 'none') {
      current = null; render();
      hud.node.hidden = name !== 'hud';
      pinHost.hidden = name !== 'hud';
      box = null;
      return;
    }
    hud.node.hidden = name !== 'pause';
    pinHost.hidden = true;
    open(name, data ?? {});
  }

  const patch = (changes, restoreSel = null) => { current = { ...current, data: { ...current.data, ...changes } }; render(false, restoreSel); };
  function set(key, value) {
    if (key === 'lang') { setLanguage(value); site?.set?.(value); emit('lang', value); return; }
    if (key === 'hints') {
      const on = value === 'on';
      hints.setEnabled(on);
      if (!on) hideHint();
      patch({ hints: on });
      emit('settings', { ...loadSettings(), hints: on });
      return;
    }
    const settings = storeSettings({ [key]: key === 'sound' || key === 'music' ? value === 'on' : value });
    patch(settings);
    if (key === 'sound' || key === 'music') { audio?.set({ [key]: settings[key] }); emit('settings', settings); } else emit(key, value);
  }

  const ACTIONS = {
    start: () => emit('play', { mode: 'career' }),
    newAsk: () => patch({ askNew: true }, '[data-a="newNo"]'),
    newNo: () => patch({ askNew: false }, '[data-a="newAsk"]'),
    newYes: () => { patch({ askNew: false }); emit('play', { mode: 'new' }); },
    week: () => emit('week', {}),
    practiceMenu: b => { stack.push({ screen: current, focus: focusSelector(b) }); open('practice', { ...(current.data.practice ?? {}), tab: 'landings', tier: current.data?.tier ?? career?.tier ?? 1, extras: current.data?.extras ?? career?.extras ?? {}, medals: cachedChallenges ?? loadChallenges(), ghost: loadSettings().ghost === true }); },
    practiceTab: b => {
      const nextTab = b.dataset.v === 'activities' ? 'activities' : 'landings';
      patch({ tab: nextTab }, `[role="tab"][data-v="${nextTab}"]`);
      if (nextTab === 'activities') emit('extraPreload', {});
    },
    extraStart: b => emit('extraStart', { id: b.dataset.id, preset: b.dataset.preset }),
    extraAgain: b => emit('extraStart', { id: b.dataset.id, preset: b.dataset.preset }),
    extraNext: b => emit('extraStart', { id: b.dataset.id, preset: b.dataset.preset }),
    extraBack: () => emit('extraBack', {}),
    practiceGo: () => emit('practice', { type: 'narrow', difficulty: 'easy', view: 'chase', ...current.data }),
    toggleGhost: () => {
      const next = storeSettings({ ghost: !(current.data?.ghost === true) });
      patch({ ghost: next.ghost }, '[data-a="toggleGhost"]');
      emit('ghost', next.ghost);
    },
    challenge: b => emit('challenge', { id: b.dataset.id }),
    challengeBack: () => {
      hideHint();
      if (stack.length) {
        const prev = stack.pop();
        if (prev?.screen) { current = prev.screen; render(true, byKeyboard ? prev.focus : null); return; }
      }
      emit('challengeBack', {});
    },
    pick: b => patch({ [b.dataset.k]: b.dataset.v }),
    open: b => { stack.push({ screen: current, focus: focusSelector(b) }); open(b.dataset.v); },
    back: () => {
      hideHint();
      const prev = stack.pop();
      if (prev?.screen) { current = prev.screen; render(true, byKeyboard ? prev.focus : null); }
      else if (current && SUB.has(current.name)) emit('play', { mode: 'menu' });
      else screenApi('hud');
    },
    set: b => set(b.dataset.k, b.dataset.v),
    go: () => emit('play', { mode: 'day' }),
    resume: () => {
      screenApi('hud'); emit('pause', false);
      if (byKeyboard) hud.node.querySelector('[data-h="pause"]')?.focus({ preventScroll: true });
    },
    menu: () => emit('play', { mode: 'menu' }),
    landed: () => emit('play', { mode: 'resume' }),
    toAirport: () => emit('play', { mode: 'airport' }),
    tab: b => {
      const fromShortcut = b.getAttribute('role') !== 'tab';
      shopTab = b.dataset.v;
      render(false, `[role="tab"][data-v="${b.dataset.v}"]`);
      if (shopTab === 'staff' && !screen.querySelector('.fi-guided-shop')) maybeHint('staff', 'shop');
      if (fromShortcut) screen.querySelector('.fi-tabs')?.scrollIntoView?.({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    },
    buy: b => {
      if (b.getAttribute('aria-disabled') === 'true') { toast('noMoney'); return; }
      sound('buy'); emit('buy', { id: b.dataset.id });
    },
    buyProject: b => {
      if (b.getAttribute('aria-disabled') === 'true') { toast('noMoney'); return; }
      sound('buy'); emit('buyProject', { id: b.dataset.id });
    },
    nextDay: b => emit('nextDay', { day: Number(b.dataset.day) }),
    skipGuide: () => { skipGuide(true); shopTab = null; render(false); screen.scrollTop = 0; },
    revealClose: () => { patch({ reveal: null }); if (byKeyboard) screen.querySelector('.primary')?.focus({ preventScroll: true }); },
  };

  function renderEventSheet(ev) {
    activeEvent = ev ?? null;
    if (!activeEvent) {
      evHost.hidden = true;
      evHost.innerHTML = '';
      box = null;
      return;
    }
    const kind = activeEvent.kind;
    const title = has(`event.${kind}.title`) ? t(`event.${kind}.title`) : kind;
    const text = has(`event.${kind}.text`) ? t(`event.${kind}.text`) : '';
    const choices = Array.isArray(activeEvent.choices) ? activeEvent.choices : [];
    const ico = EVENT_ICON[kind] ?? 'fix';
    const buttons = choices.map((ch, idx) => {
      const label = has(`event.${kind}.${ch}`) ? t(`event.${kind}.${ch}`) : ch;
      return `<button type="button" class="fi-b${idx === 0 ? ' primary' : ''}" data-ev="pick" data-id="${esc(activeEvent.id)}" data-choice="${esc(ch)}"><span>${esc(label)}</span></button>`;
    }).join('');
    evHost.hidden = false;
    evHost.innerHTML = `<div class="fi-ev-sheet" role="dialog" aria-label="${esc(title)}" data-optional="${Boolean(activeEvent.optional)}">
      <div class="fi-ev-top">
        <span class="fi-ev-ico">${icon(ico)}</span>
        <div class="fi-ev-copy">
          <b>${esc(title)}${activeEvent.flight ? ` <small>${esc(activeEvent.flight)}</small>` : ''}</b>
          ${text ? `<p>${esc(text)}</p>` : ''}
        </div>
        <button type="button" class="fi-btn fi-ev-close" data-ev="close" aria-label="${esc(t('common.close'))}">${icon('close')}</button>
      </div>
      <div class="fi-ev-actions">${buttons}</div>
    </div>`;
    box = null;
    if (!coachStep) maybeHint('events', 'top');
  }

  evHost.addEventListener('click', event => {
    const b = event.target.closest('[data-ev]');
    if (!b || !evHost.contains(b)) return;
    if (b.dataset.ev === 'close') { sound('back'); renderEventSheet(null); emit('eventClose', {}); return; }
    if (b.dataset.ev === 'pick') {
      const id = Number(b.dataset.id), choice = b.dataset.choice;
      sound('tap'); renderEventSheet(null); emit('eventChoice', { id, choice });
    }
  });

  screen.addEventListener('click', event => {
    const b = event.target.closest('[data-a]');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.a !== 'buy') sound(b.dataset.a === 'back' || b.dataset.a === 'challengeBack' ? 'back' : 'tap');
    ACTIONS[b.dataset.a]?.(b);
  });
  const unlock = () => { byKeyboard = false; audio?.unlock(); };
  window.addEventListener('pointerdown', unlock, true);      // iOS: sound may only start from a tap, wherever it lands

  function onKey(event) {
    if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ' || event.key.startsWith('Arrow') || event.key === 'Escape') {
      byKeyboard = true;
    }

    // Focus trap inside any open modal dialog/screen
    if (event.key === 'Tab' && current && !screen.hidden) {
      const list = focusables();
      if (!list.length) { event.preventDefault(); screen.focus({ preventScroll: true }); return; }
      const first = list[0], last = list[list.length - 1], active = document.activeElement;
      if (!screen.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === screen)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    // Arrow key navigation for ARIA tablists (airport shop)
    if (current && document.activeElement?.getAttribute('role') === 'tab' && screen.contains(document.activeElement)) {
      const tabs = [...screen.querySelectorAll('[role="tab"]')];
      const idx = tabs.indexOf(document.activeElement);
      if (idx >= 0 && ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const nextIdx = event.key === 'ArrowRight' ? (idx + 1) % tabs.length
          : event.key === 'ArrowLeft' ? (idx - 1 + tabs.length) % tabs.length
            : event.key === 'Home' ? 0 : tabs.length - 1;
        sound('tap');
        ACTIONS.tab(tabs[nextIdx]);
        return;
      }
    }

    if (event.key !== 'Escape') return;
    if (activeEvent) { sound('back'); renderEventSheet(null); emit('eventClose', {}); return; }
    if (activeHint) { sound('back'); hideHint(); return; }
    if (current?.name === 'title' && current.data?.askNew) { sound('back'); ACTIONS.newNo(); }
    else if (current?.name === 'challengeResult') { sound('back'); ACTIONS.challengeBack(); }
    else if (current?.name === 'extraResult') { sound('back'); ACTIONS.extraBack(); }
    else if (current && SUB.has(current.name)) { sound('back'); ACTIONS.back(); }
    else if (current?.name === 'pause') { sound('back'); ACTIONS.resume(); }
    else if (!current && !hud.node.hidden) { sound('tap'); emit('pause', true); }
  }
  window.addEventListener('keydown', onKey);

  function toast(key, vars = {}) {
    if (!has(`toast.${key}`)) return;           // sim events without a message (dayEnd ...) stay silent
    if (current?.name === 'report' && key === 'goal') return;   // goals are already listed on the report card
    const shown = 'amount' in vars ? { ...vars, amount: moneyText(vars.amount) } : { ...vars };
    let text, ico = TOAST_ICON[key] ?? 'plane';
    if (key === 'goal' && vars.id) {
      shown.name = has(`goal.${vars.id}.title`) ? t(`goal.${vars.id}.title`) : has(`endless.goal.${vars.id}`) ? t(`endless.goal.${vars.id}`) : vars.id;
      ico = goalIcon(vars.id);
      text = t('toast.goal', shown);
    } else if (key === 'eventStart' && vars.kind && has(`event.${vars.kind}.title`)) {
      ico = EVENT_ICON[vars.kind] ?? 'fix';
      text = t(`event.${vars.kind}.title`);
    } else {
      text = t(`toast.${key}`, shown);
    }
    if (toasts.some(x => x.node.textContent === text)) return;
    const item = toasts.length >= TOASTS ? toasts.shift() : { node: el('div', 'fi-toast'), timer: 0 };
    clearTimeout(item.timer);
    item.node.innerHTML = `${icon(ico)}<span>${esc(text)}</span>`;
    item.node.dataset.kind = key;
    toastHost.appendChild(item.node);
    toasts.push(item);
    item.timer = setTimeout(() => { item.node.remove(); toasts.splice(toasts.indexOf(item), 1); }, TOAST_MS);
    if (TOAST_SOUND[key]) sound(TOAST_SOUND[key]);
  }

  function tutorial(step) {
    coachStep = step == null || step === false ? null : String(step);
    const known = coachStep !== null && has(`tut.${coachStep}`);
    if (known && activeHint?.place === 'hud') hideHint();
    coach.hidden = !known; box = null;
    if (known) coach.innerHTML = `${icon('staff')}<p>${esc(t(`tut.${coachStep}`))}</p>`;
  }

  function setLanguage(next) {
    const value = pickLang(next);
    if (value === language) return;
    language = value;
    node.lang = value;
    hud.relabel(); pins.relabel(); controlsCard.relabel(); tutorial(coachStep);
    if (activeEvent) renderEventSheet(activeEvent);
    if (activeHint) renderHint();
    if (current) render(false);
  }
  const unsubscribe = site?.onChange?.(setLanguage);

  return {
    node,
    guide,
    screen: screenApi,
    hud(state, nextCareer) {
      career = nextCareer ?? career;
      hud.update(state);
      if (!current && !coachStep && !activeEvent && !activeHint && hints.due('special') && state?.planes) {
        for (let i = 0; i < state.planes.length; i++) {
          if (state.planes[i].special) { maybeHint('special', 'hud'); break; }
        }
      }
    },
    setLogbook(log, goals) { if (log) cachedLogbook = log; if (goals) cachedGoals = goals; if (current?.name === 'logbook') render(false); },
    setChallenges(medals) { if (medals) cachedChallenges = medals; if (current?.name === 'practice') render(false); },
    eventSheet: renderEventSheet,
    get activeEventId() { return activeEvent?.id ?? null; },
    hint(id, place) { return id ? maybeHint(id, place ?? (current ? 'top' : 'hud')) : (hideHint(), false); },
    toast,
    wantIcons(list) {
      pins.update(list);
      if (current || coachStep || activeEvent || activeHint || !list?.length) return;
      const wantEv = hints.due('events'), wantFly = hints.due('fly');
      if (!wantEv && !wantFly) return;
      let sawFly = false;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (wantEv && p.want === 'fix') { maybeHint('events', 'hud'); return; }
        if (wantFly && p.canFly) sawFly = true;
      }
      if (sawFly) maybeHint('fly', 'hud');
    },
    tutorial,
    /** the card with the camera controls (shows only until the player knows them) and what the player just did */
    controls(on) { if (on) controlsCard.show(); else controlsCard.hide(); },
    cameraUsed(kind, amount) { controlsCard.did(kind, amount); },
    setLang: setLanguage,
    get speed() { return hud.speed; },
    get current() { return current?.name ?? null; },
    dispose() {
      stopAnimation?.(); guide.clear(); resized.disconnect(); unsubscribe?.();
      window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', unlock, true);
      toasts.forEach(x => clearTimeout(x.timer));
      node.remove();
    },
  };
}
export default createUI;
