// createUI: the one door for the shell. Screens are re-rendered from (name, data), so a language switch is just another render.
import { el, esc, moneyText } from './dom.js';
import { icon } from './icons.js';
import { translate, has } from '../i18n/index.js';
import { createHud } from './hud.js';
import { createPins } from './pins.js';
import * as S from './screens.js';
import { report, animateReport } from './report.js';
import { airport } from './airport.js';
import { buildShop } from './shop.js';
import { loadSettings, storeSettings } from '../save.js';

const VIEWS = { title: S.title, daystart: S.daystart, pause: S.pause, settings: S.settings, credits: S.credits, practice: S.practice, landing: S.landing, report, airport };
const SUB = new Set(['settings', 'credits', 'practice']);          // opened from another screen, "back" returns there
const TOAST_MS = 2400, TOASTS = 2;
const TOAST_ICON = { landed: 'land', departed: 'takeoff', parked: 'stand', serviceDone: 'check', goAround: 'land', late: 'clock', chain: 'chain', unlock: 'star', eventStart: 'fix', eventEnd: 'check', money: 'coin', saveFail: 'fix' };
const TOAST_SOUND = { unlock: 'unlock', saveFail: 'error', noStand: 'error', noVehicle: 'error', busy: 'error', noMoney: 'error', no: 'error' };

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
  node.innerHTML = '<div class="fi-pins"></div><div class="fi-hudhost"></div><div class="fi-toasts" role="status" aria-live="polite"></div><div class="fi-coach" hidden></div><div class="fi-screen" hidden></div>';
  root.appendChild(node);
  const [pinHost, hudHost, toastHost, coach, screen] = node.children;

  const hud = createHud({ host: hudHost, t, emit, sound, lang: () => language });
  const pins = createPins({ host: pinHost, t, emit, insets });
  let current = null, stack = [], stopAnimation = null, coachStep = null, career = null, shopTab = null;
  const toasts = [];
  let byKeyboard = false;

  /** Where the want signs may sit: inside the screen, below the HUD bar, clear of the notch. */
  let box = null;
  function measure() {
    const style = getComputedStyle(node);
    const px = name => parseFloat(style.getPropertyValue(name)) || 0;
    const bar = hud.node.firstElementChild.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    const avoid = [hud.node.querySelector('.fi-list'), coach].map(e => e.getBoundingClientRect()).filter(r => r.width)      // zero size while folded or hidden
      .map(r => ({ left: r.left - rect.left, top: r.top - rect.top, right: r.right - rect.left, bottom: r.bottom - rect.top }));
    box = { left: 6 + px('--fi-safe-l'), right: rect.width - 6 - px('--fi-safe-r'), top: (bar.height ? bar.bottom - rect.top : 70) + 6, bottom: rect.height - 10 - px('--fi-safe-b'), avoid };
  }
  function insets() { if (!box) measure(); return box; }
  const resized = new ResizeObserver(() => { box = null; });
  resized.observe(node);
  resized.observe(hud.node.querySelector('.fi-list'));

  function render(animate) {
    stopAnimation?.(); stopAnimation = null;
    const scroll = screen.scrollTop;
    screen.hidden = !current;
    node.classList.toggle('fi-open', Boolean(current));
    if (!current) { screen.innerHTML = ''; return; }
    const data = current.name === 'airport' ? { ...current.data, tab: shopTab, shop: buildShop(current.data, t) } : current.data;
    screen.dataset.screen = current.name;
    screen.dataset.still = animate ? 'no' : 'yes';
    screen.innerHTML = VIEWS[current.name](ctx, data);
    screen.scrollTop = animate ? 0 : scroll;
    if (current.name === 'report') stopAnimation = animateReport(screen, sound);
    if (current.name === 'landing') current.data?.result?.landed !== false && sound('star', { index: (current.data?.result?.stars ?? 1) - 1 });
    if (current.name === 'daystart' && animate) sound('gong');
    if (animate && byKeyboard) screen.querySelector('.primary, button')?.focus({ preventScroll: true });
  }

  function open(name, data = {}) {
    const merged = name === 'settings' ? { ...loadSettings(), ...data } : data;
    const fresh = current?.name !== name;              // the shop is shown again after every purchase: no jump, no re-animation
    current = { name, data: merged };
    render(fresh);
  }

  function screenApi(name, data) {
    if (name && name !== 'hud' && name !== 'none' && !VIEWS[name]) { console.warn('[findel] unknown screen', name); return; }
    stack = [];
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

  const patch = changes => { current = { ...current, data: { ...current.data, ...changes } }; render(false); };
  function set(key, value) {
    if (key === 'lang') { setLanguage(value); site?.set?.(value); emit('lang', value); return; }
    const settings = storeSettings({ [key]: key === 'sound' || key === 'music' ? value === 'on' : value });
    patch(settings);
    if (key === 'sound' || key === 'music') { audio?.set({ [key]: settings[key] }); emit('settings', settings); } else emit(key, value);
  }

  const ACTIONS = {
    start: () => emit('play', { mode: 'career' }),
    newAsk: () => patch({ askNew: true }),
    newNo: () => patch({ askNew: false }),
    newYes: () => { patch({ askNew: false }); emit('play', { mode: 'new' }); },
    week: () => emit('week', {}),
    practiceMenu: () => { stack.push(current); open('practice', current.data.practice ?? {}); },
    practiceGo: () => emit('practice', { type: 'narrow', difficulty: 'easy', view: 'chase', ...current.data }),
    pick: (b) => patch({ [b.dataset.k]: b.dataset.v }),
    open: (b) => { stack.push(current); open(b.dataset.v); },
    back: () => { current = stack.pop() ?? null; if (current) render(true); else screenApi('hud'); },
    set: b => set(b.dataset.k, b.dataset.v),
    go: () => emit('play', { mode: 'day' }),
    resume: () => { screenApi('hud'); emit('pause', false); },
    menu: () => emit('play', { mode: 'menu' }),
    landed: () => emit('play', { mode: 'resume' }),
    toAirport: () => emit('play', { mode: 'airport' }),
    tab: b => { shopTab = b.dataset.v; render(false); },
    buy: b => {
      if (b.getAttribute('aria-disabled') === 'true') { toast('noMoney'); return; }
      sound('buy'); emit('buy', { id: b.dataset.id });
    },
    nextDay: b => emit('nextDay', { day: Number(b.dataset.day) }),
  };

  screen.addEventListener('click', event => {
    const b = event.target.closest('[data-a]');
    if (!b || !screen.contains(b)) return;
    if (b.dataset.a !== 'buy') sound(b.dataset.a === 'back' ? 'back' : 'tap');
    ACTIONS[b.dataset.a]?.(b);
  });
  const unlock = () => { byKeyboard = false; audio?.unlock(); };
  window.addEventListener('pointerdown', unlock, true);      // iOS: sound may only start from a tap, wherever it lands
  const onKey = event => {
    if (event.key === 'Tab' || event.key === 'Enter') byKeyboard = true;
    if (event.key !== 'Escape') return;
    if (!current && !hud.node.hidden) emit('pause', true);
    else if (current && (SUB.has(current.name) && stack.length)) ACTIONS.back();
    else if (current?.name === 'pause') ACTIONS.resume();
  };
  window.addEventListener('keydown', onKey);

  function toast(key, vars = {}) {
    if (!has(`toast.${key}`)) return;           // sim events without a message (dayEnd ...) stay silent
    const shown = 'amount' in vars ? { ...vars, amount: moneyText(vars.amount) } : vars;
    const text = t(`toast.${key}`, shown);
    if (toasts.some(x => x.node.textContent === text)) return;
    const item = toasts.length >= TOASTS ? toasts.shift() : { node: el('div', 'fi-toast'), timer: 0 };
    clearTimeout(item.timer);
    item.node.innerHTML = `${icon(TOAST_ICON[key] ?? 'plane')}<span>${esc(text)}</span>`;
    item.node.dataset.kind = key;
    toastHost.appendChild(item.node);
    toasts.push(item);
    item.timer = setTimeout(() => { item.node.remove(); toasts.splice(toasts.indexOf(item), 1); }, TOAST_MS);
    if (TOAST_SOUND[key]) sound(TOAST_SOUND[key]);
  }

  function tutorial(step) {
    coachStep = step == null || step === false ? null : String(step);
    const known = coachStep !== null && has(`tut.${coachStep}`);
    coach.hidden = !known; box = null;
    if (known) coach.innerHTML = `${icon('staff')}<p>${esc(t(`tut.${coachStep}`))}</p>`;
  }

  function setLanguage(next) {
    const value = pickLang(next);
    if (value === language) return;
    language = value;
    node.lang = value;
    hud.relabel(); pins.relabel(); tutorial(coachStep);
    if (current) render(false);
  }
  const unsubscribe = site?.onChange?.(setLanguage);

  return {
    node,
    screen: screenApi,
    hud(state, nextCareer) { career = nextCareer ?? career; hud.update(state); },
    toast,
    wantIcons(list) { pins.update(list); },
    tutorial,
    setLang: setLanguage,
    get speed() { return hud.speed; },
    get current() { return current?.name ?? null; },
    dispose() {
      stopAnimation?.(); resized.disconnect(); unsubscribe?.();
      window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', unlock, true);
      toasts.forEach(x => clearTimeout(x.timer));
      node.remove();
    },
  };
}
export default createUI;
