/* Bus Tycoon: passengers are the single currency. Balance: scripts/BUS-TYCOON.md. */
(function () {
  'use strict';
  const SAVE_VERSION = 1, SAVE_MS = 5000, TICK_MS = 250;
  const REBIRTH_THRESHOLD = 1e12, COST_GROWTH = 1.15, MAX_OWNED = 1000;
  const LIMIT = Number.MAX_SAFE_INTEGER, DRIVER_LIMIT = 18;
  // Arcade test mode: everything affordable, rebirth ready, nothing stored in the normal save slot.
  const TEST_MODE = window.__pbTestMode === true, TEST_PASSENGERS = 4e15;
  const MILESTONES = Object.freeze([10, 25, 50, 100, 200]);
  const tr = (lb, en) => window.L ? window.L(lb, en) : en;
  const LINES = Object.freeze([
    { id: 'school', get name() { return tr('Schoulbus','School bus'); }, icon: '🚌', cost: 15, rate: .5 },
    { id: 'city', get name() { return tr('City Bus Lëtzebuerg','City bus Luxembourg'); }, icon: '🏘️', cost: 180, rate: 2 },
    { id: 'gare', get name() { return tr('Linn op d\'Gare','Line to Gare'); }, icon: '🚉', cost: 2160, rate: 6 },
    { id: 'kirchberg', get name() { return tr('Linn op de Kierchbierg','Kirchberg line'); }, icon: '🏢', cost: 25920, rate: 15 },
    { id: 'belval', get name() { return tr('Linn op Belval','Belval line'); }, icon: '🏭', cost: 311040, rate: 40 },
    { id: 'night', get name() { return tr('Nuetsbus','Night bus'); }, icon: '🌙', cost: 3732480, rate: 100 },
    { id: 'electric', get name() { return tr('Elektresch Flott','Electric fleet'); }, icon: '🔋', cost: 44789760, rate: 250 },
    { id: 'tram', get name() { return tr('Tramslinn','Tram line'); }, icon: '🚋', cost: 537477120, rate: 600 },
    { id: 'border', get name() { return tr('Reesbus Tréier · Metz · Arel','Trier · Metz · Arlon coach'); }, icon: '🌍', cost: 6449725440, rate: 1500 },
    { id: 'findel', get name() { return tr('Fluchhafen-Express Findel','Airport express Findel'); }, icon: '✈️', cost: 77396705280, rate: 4000 },
    { id: 'hyperloop', get name() { return tr('Hyperloop (enges Daags …)','Hyperloop (one day…)'); }, icon: '🚀', cost: 928760463360, rate: 10000 },
  ].map(Object.freeze));
  const UPGRADES = Object.freeze([
    { id: 'lanes', get name() { return tr('Busspueren','Dedicated bus lanes'); }, get desc() { return tr('Laanscht de Stau. All Linne bréngen duebel.','Skip the traffic. Double all line production.'); }, cost: 500 },
    { id: 'free', get name() { return tr('Schwong duerch de gratis Transport','Free public transport boost'); }, get desc() { return tr('Keng Ticketen, méi Leit! All Linne bréngen duebel.','No fares, more riders! Double all line production.'); }, cost: 50000 },
    { id: 'dispatch', get name() { return tr('Clever Leitstell','Smart dispatch'); }, get desc() { return tr('Perfekt Uschlëss. All Linne bréngen duebel.','Perfect connections. Double all line production.'); }, cost: 5e6 },
    { id: 'charging', get name() { return tr('Gréng Luedstatiounen','Green charging depots'); }, get desc() { return tr('D\'Flott bleift ënnerwee. All Linne bréngen duebel.','Keep the fleet moving. Double all line production.'); }, cost: 5e8 },
    { id: 'network', get name() { return tr('E verbonnent Land','One connected country'); }, get desc() { return tr('All Duerf op der Kaart. All Linne bréngen duebel.','Every village on the map. Double all line production.'); }, cost: 5e10 },
  ].map(Object.freeze));
  const formatter = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const format = value => formatter.format(value);
  const $ = id => document.getElementById(id);
  const zeroOwned = () => Object.fromEntries(LINES.map(line => [line.id, 0]));
  const initial = () => ({ v: SAVE_VERSION, p: 0, tb: 0, rb: 0, st: 0, rbc: 0, gd: '', rs: Date.now(),
    savedAt: Date.now(), owned: zeroOwned(), upgrades: [], drivers: 0, giftIds: [] });
  /** Test mode only: a copy of the state with huge funds, rebirth ready and one of every line (drivers/upgrades stay buyable). */
  function testUnlockAll(save) {
    if (!TEST_MODE) return save;
    return { ...save, p: Math.max(save.p, TEST_PASSENGERS), rb: Math.max(save.rb, REBIRTH_THRESHOLD),
      owned: Object.fromEntries(LINES.map(line => [line.id, Math.max(1, save.owned[line.id])])) };
  }
  let state = initial(), loaded = false, rewards = null, lastTick = Date.now(), busCount = -1;
  const lineRefs = new Map(), upgradeRefs = new Map();

  function warn(context, error) { console.warn('[Bus Tycoon] ' + context, error); }
  function number(value, fallback = 0) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(LIMIT, value) : fallback;
  }
  function bounded(value) { return Math.min(LIMIT, Math.max(0, value)); }
  function multiplier(save = state) { return 2 ** save.upgrades.length * IdleExtras.multiplier(save.st); }
  function lineRate(line, save = state) {
    const count = save.owned[line.id];
    return bounded(line.rate * count * 2 ** MILESTONES.filter(n => count >= n).length * multiplier(save));
  }
  function production(save = state) { return bounded(LINES.reduce((sum, line) => sum + lineRate(line, save), 0)); }
  function cost(line) { return bounded(line.cost * COST_GROWTH ** state.owned[line.id]); }
  function driverCost() { return bounded(100 * 5 ** state.drivers); }
  function tapPower() { return bounded((1 + 2 * state.drivers ** 2) * IdleExtras.multiplier(state.st)); }
  function score() { window.score = Math.floor(state.tb); Arcade.score(window.score); }
  function earn(amount) {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    state = { ...state, p: bounded(state.p + amount), tb: bounded(state.tb + amount), rb: bounded(state.rb + amount) };
    score();
  }
  function settle(now = Date.now()) {
    if (TEST_MODE && state.p < TEST_PASSENGERS / 2) state = testUnlockAll(state);
    const elapsed = Math.max(0, (now - lastTick) / 1000);
    // A tab that was hidden or frozen for a while (iPad Safari) catches up with the same rule as a live tick: full rate while the
    // player was active in the last 15 minutes, the away rate after that, and never more than the away cap.
    const seconds = IdleExtras.catchUpSeconds(state.st, now - lastTick);
    if (elapsed > 10) rewards?.notice({ seconds, capHours: Math.round(IdleExtras.catchUpSeconds(state.st, Infinity) / 3600), credited: seconds * production() * IdleExtras.activityRate(state.st) });
    earn(seconds * production() * IdleExtras.activityRate(state.st));
    lastTick = Math.max(now, lastTick);
  }
  function snapshot() {
    return { ...state, owned: { ...state.owned }, upgrades: [...state.upgrades], giftIds: [...state.giftIds], savedAt: Date.now() };
  }
  function post(message) {
    try { parent.postMessage(message, '*'); }
    catch (error) { warn('Could not send save message', error); }
  }
  function pushSave() {
    settle();
    const save = snapshot();
    // Standalone play also persists; the Arcade parent owns cloud saves in an iframe.
    if (parent === window && !TEST_MODE) {
      try { localStorage.setItem('pb_save_bus-tycoon', JSON.stringify(save)); }
      catch (error) { warn('Could not store local progress', error); }
    }
    if (window.__pbSaveNow) window.__pbSaveNow(save); else post({ __pbSave: 1, data: save });
  }
  function normalize(raw) {
    if (!raw || raw.v !== SAVE_VERSION || !raw.owned || typeof raw.owned !== 'object' || Array.isArray(raw.owned)) return null;
    if (typeof raw.tb !== 'number' || !Number.isFinite(raw.tb) || raw.tb < 0) return null;
    return { v: SAVE_VERSION, p: number(raw.p), tb: number(raw.tb), rb: Math.min(number(raw.rb, raw.tb), number(raw.tb)),
      st: Math.floor(number(raw.st)), rbc: Math.floor(number(raw.rbc)), rs: number(raw.rs, 0),
      gd: typeof raw.gd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.gd) ? raw.gd : '',
      savedAt: number(raw.savedAt, Date.now()), drivers: Math.min(DRIVER_LIMIT, Math.floor(number(raw.drivers))),
      owned: Object.fromEntries(LINES.map(line => [line.id, Math.min(MAX_OWNED, Math.floor(number(raw.owned[line.id])))])),
      upgrades: UPGRADES.filter(up => Array.isArray(raw.upgrades) && raw.upgrades.includes(up.id)).map(up => up.id),
      giftIds: IdleExtras.cleanGiftIds(raw.giftIds) };
  }
  function applySave(raw) {
    const save = normalize(raw);
    if (!save) { if (raw != null) warn('Ignored invalid progress', 'Unknown version or malformed save'); return false; }
    settle();
    if (save.rbc < state.rbc) {
      if (save.tb > state.tb) { state = { ...state, tb: save.tb }; score(); refresh(); pushSave(); }
      return false;
    }
    if (save.rbc === state.rbc && (save.tb < state.tb || (loaded && save.tb === state.tb))) return false;
    loaded = true;
    const now = Date.now(), away = IdleExtras.offline(save.st, save.savedAt, production(save), now);
    state = { ...save, st: Math.max(state.st, save.st), tb: Math.max(state.tb, save.tb), gd: save.gd > state.gd ? save.gd : state.gd, savedAt: now };
    lastTick = now;
    earn(away.credited); rewards?.notice(away); score(); refresh(); pushSave();
    return true;
  }
  function buyLine(line) {
    settle();
    const price = cost(line), count = state.owned[line.id];
    if (state.p < price || count >= MAX_OWNED) return;
    state = { ...state, p: state.p - price, owned: { ...state.owned, [line.id]: count + 1 } };
    $('welcome').textContent = tr('Nächst Arrêt: ','Next stop: ') + line.name + '!';
    refresh(); pushSave();
  }
  function buyUpgrade(up) {
    settle();
    if (state.upgrades.includes(up.id) || state.p < up.cost) return;
    state = { ...state, p: state.p - up.cost, upgrades: [...state.upgrades, up.id] };
    refresh(); pushSave();
  }
  function buyDriver() {
    settle();
    const price = driverCost();
    if (state.drivers >= DRIVER_LIMIT || state.p < price) return;
    state = { ...state, p: state.p - price, drivers: state.drivers + 1 };
    refresh(); pushSave();
  }
  function rebirth() {
    settle();
    const stars = Math.floor(Math.sqrt(state.rb / REBIRTH_THRESHOLD));
    if (stars < 1) return;
    state = { ...initial(), tb: state.tb, st: state.st + stars, rbc: state.rbc + 1, gd: state.gd, giftIds: state.giftIds };
    lastTick = Date.now(); score(); refresh();
  }
  /* Exact pre-reset state for the 30 s Undo. Lifetime and the daily gift never go backwards; ud tells the server guard the
   * lower rebirth count is an Undo (it stays in the state for the session so the debounced cloud save still carries it). */
  function undoSnapshot() { settle(); return JSON.parse(JSON.stringify(state)); }
  function undoRestore(snap) {
    const now = Date.now();
    state = { ...snap, owned: { ...snap.owned }, upgrades: [...snap.upgrades], tb: Math.max(snap.tb, state.tb),
      gd: snap.gd > state.gd ? snap.gd : state.gd, giftIds: state.giftIds, savedAt: now, ud: now };
    lastTick = now; score(); refresh();
  }
  function buildShop() {
    for (const line of LINES) {
      const card = document.createElement('article'); card.className = 'line'; card.dataset.id = line.id;
      card.innerHTML = `<div class="line-head"><span class="line-icon" aria-hidden="true">${line.icon}</span><div><h3>${line.name}</h3><p class="rate"></p></div><span class="owned"></span></div><button type="button"></button><span class="milestone"></span>`;
      const refs = { owned: card.querySelector('.owned'), rate: card.querySelector('.rate'), buy: card.querySelector('button'), milestone: card.querySelector('.milestone') };
      refs.buy.addEventListener('click', () => buyLine(line)); lineRefs.set(line.id, refs); $('lines').append(card);
    }
    for (const up of UPGRADES) {
      const card = document.createElement('article'); card.className = 'upgrade'; card.dataset.id = up.id;
      card.innerHTML = `<h3>${up.name}</h3><p>${up.desc}</p><button type="button"></button>`;
      const button = card.querySelector('button'); button.addEventListener('click', () => buyUpgrade(up));
      upgradeRefs.set(up.id, button); $('upgrades').append(card);
    }
    const driver = document.createElement('article'); driver.className = 'upgrade';
    driver.innerHTML = '<h3>🧑‍✈️ ' + tr('Chauffeuren astellen','Hire drivers') + '</h3><p>' + tr('E frëndleche Wénk geet méi wäit. Méi Passagéier pro Tipp.','A friendly wave goes further. Improve passengers per tap.') + '</p><button id="drivers" type="button"></button>';
    $('upgrades').prepend(driver); $('drivers').addEventListener('click', buyDriver);
  }
  function refreshBuses() {
    const count = Math.min(3, LINES.filter(line => state.owned[line.id] > 0).length);
    if (count === busCount) return;
    busCount = count; $('road').replaceChildren();
    for (let i = 0; i < count; i++) {
      const bus = document.createElement('span'); bus.className = 'bus'; bus.textContent = '🚌'; $('road').append(bus);
    }
  }
  function refresh() {
    $('passengers').textContent = format(state.p) + ' 🧍'; $('income').textContent = format(production()); $('lifetime').textContent = format(state.tb);
    $('tap-power').textContent = '+' + format(tapPower()) + (tapPower() === 1 ? tr(' Passagéier', ' passenger') : tr(' Passagéier ', ' passengers'));
    for (const line of LINES) {
      const refs = lineRefs.get(line.id), count = state.owned[line.id], next = MILESTONES.find(n => n > count);
      refs.owned.textContent = '×' + count; refs.rate.textContent = format(lineRate(line)) + ' ' + tr('Passagéier / s','passengers / sec');
      refs.buy.textContent = tr('Linn opmaachen','Open line') + ' · ' + format(cost(line)) + ' 🧍'; refs.buy.disabled = state.p < cost(line) || count >= MAX_OWNED;
      refs.buy.setAttribute('aria-label', refs.buy.textContent + ': ' + line.name);
      refs.milestone.textContent = next ? `${tr('Bei','At')} ${next} ${tr('Linnen: dës Streck bréngt duebel','lines: double this route\'s production')}` : tr('All Etappen erreecht · Streck bréngt 32×','All milestones reached · 32× route production');
    }
    for (const up of UPGRADES) {
      const button = upgradeRefs.get(up.id), bought = state.upgrades.includes(up.id);
      button.textContent = bought ? tr('✓ Verbessert','✓ Upgraded') : tr('Verbesseren','Upgrade') + ' · ' + format(up.cost) + ' 🧍'; button.disabled = bought || state.p < up.cost;
    }
    $('drivers').textContent = state.drivers >= DRIVER_LIMIT ? tr('✓ All Chauffeuren agestallt','✓ All drivers hired') : `${tr('Astellen','Hire')} · ${format(driverCost())} 🧍 · ${tr('Tipp','tap')} +${format((1 + 2 * (state.drivers + 1) ** 2) * IdleExtras.multiplier(state.st))}`;
    $('drivers').disabled = state.drivers >= DRIVER_LIMIT || state.p < driverCost();
    refreshBuses(); rewards?.refresh();
  }
  function theme() {
    try { document.body.classList.toggle('bus-light', JSON.parse(localStorage.getItem('site_theme') || '{}').mode === 'light'); }
    catch (error) { warn('Could not read theme', error); }
  }
  buildShop(); theme();
  window.addEventListener('storage', theme);
  rewards = IdleExtras.mount({ host: $('rewards-host'), threshold: REBIRTH_THRESHOLD, read: () => state, format,
    resets: 'passengers to invest, all lines (including gifted lines), drivers and network upgrades.',
    undoKey: 'bus-tycoon', snapshot: undoSnapshot, restore: undoRestore, roundStart: () => state.rs,
    production, currency: '🧍', rebirth, save: pushSave, earn: amount => { earn(amount); refresh(); },
    gift: (day, amount) => { state = { ...state, gd: day }; earn(amount); refresh(); } });
  let local = window.__pbSave;
  if (parent === window && !local && !TEST_MODE) {
    try { local = JSON.parse(localStorage.getItem('pb_save_bus-tycoon') || 'null'); }
    catch (error) { warn('Could not restore progress', error); }
  }
  applySave(local); refresh(); score();
  // Live admin gifts add passengers only (not lifetime / round / stars). Announced after the cloud save was requested.
  const liveGifts = IdleExtras.liveGifts({ game: 'bus-tycoon', format, read: () => state.giftIds, save: pushSave, refresh,
    apply: (amount, giftIds) => { state = { ...state, p: bounded(state.p + amount), giftIds }; } });
  post({ __pbWantSave: 1 }); liveGifts.ready();
  $('wave').addEventListener('click', () => { settle(); earn(tapPower()); refresh(); pushSave(); });
  window.addEventListener('message', event => {
    if (event.source === parent && event.data?.__pbLoadSave === 1) applySave(event.data.data);
  });
  window.addEventListener('pagehide', pushSave);
  document.addEventListener('visibilitychange', () => { settle(); refresh(); pushSave(); });
  setInterval(() => { settle(); refresh(); }, TICK_MS); setInterval(pushSave, SAVE_MS);
})();
