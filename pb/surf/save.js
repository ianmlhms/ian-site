/* Surf Spot progress (tiny: bests, counts, settings) and the arcade score boards.
 *  - local copy pb_surf_save, plus the hub's cloud save over postMessage (__pbSave out, __pbWantSave asks, __pbLoadSave in); the
 *    injected window.__pbSave is merged at start. Merging keeps the best of everything, so no device ever loses a best.
 *  - boards: "surf" = a heat (the two best waves of four minutes), "surf-well" = the best single wave (free surf and heats). */

export const LOCAL_KEY = 'pb_surf_save';
const SAVE_DELAY_MS = 1200;
const MAX_NUM = 1e9;

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < MAX_NUM ? Math.round(v) : 0);
const TIME_IDS = ['random', 'moien', 'mettes', 'nomettes', 'owes', 'nuecht'];
const WEATHER_IDS = ['random', 'klor', 'wollekeg', 'bedeckt', 'reen', 'niwwel'];

export function emptyProgress() { return { v: 1, heat: 0, wave: 0, waves: 0, heats: 0, tube: 0, airs: 0, tut: 0, set: { time: 'random', weather: 'random' }, t: 0 }; }

/** Validates anything (a cloud save, local storage) into a progress record; null when unusable. */
export function normalizeProgress(raw) {
  let r = raw;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (error) { return null; } }
  if (!isRecord(r)) return null;
  const set = isRecord(r.set) ? r.set : {};
  return {
    v: 1, heat: num(r.heat), wave: num(r.wave), waves: num(r.waves), heats: num(r.heats), tube: num(r.tube), airs: num(r.airs), tut: r.tut ? 1 : 0,
    set: { time: TIME_IDS.includes(set.time) ? set.time : 'random', weather: WEATHER_IDS.includes(set.weather) ? set.weather : 'random' },
    t: num(r.t),
  };
}

export function mergeProgress(a, b) {
  if (!a) return b; if (!b) return a;
  const newer = b.t > a.t ? b : a;
  return { v: 1, heat: Math.max(a.heat, b.heat), wave: Math.max(a.wave, b.wave), waves: Math.max(a.waves, b.waves), heats: Math.max(a.heats, b.heats), tube: Math.max(a.tube, b.tube), airs: Math.max(a.airs, b.airs), tut: Math.max(a.tut || 0, b.tut || 0), set: { ...newer.set }, t: Math.max(a.t, b.t) };
}

function readLocal() { try { return localStorage.getItem(LOCAL_KEY); } catch (error) { console.warn('[surf] could not read the save', error); return null; } }

export function loadInitialProgress() {
  if (window.__pbTestMode === true) return normalizeProgress(window.__pbSave) || emptyProgress();
  return mergeProgress(normalizeProgress(window.__pbSave), normalizeProgress(readLocal())) || emptyProgress();
}

export function createPersistence({ getState, onState }) {
  const parent = window.parent, standalone = !parent || parent === window;
  const testMode = () => window.__pbTestMode === true;
  let timer = 0, lastJson = '';
  function push() {
    clearTimeout(timer); timer = 0;
    const record = { ...getState(), t: Math.floor(Date.now() / 1000) };
    const json = JSON.stringify(record);
    const key = JSON.stringify({ ...record, t: 0 });
    if (key === lastJson) return;
    lastJson = key;
    if (testMode()) return;
    try { localStorage.setItem(LOCAL_KEY, json); } catch (error) { console.warn('[surf] could not write the save', error); }
    // (the arcade's own way in also arrives while the page closes)
    if (!standalone) { try { if (window.__pbSaveNow) window.__pbSaveNow(record); else parent.postMessage({ __pbSave: 1, data: record }, '*'); } catch (error) { console.warn('[surf] could not send the save', error); } }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(push, SAVE_DELAY_MS); }
  window.addEventListener('message', (event) => {
    if (standalone || event.source !== parent || !isRecord(event.data) || event.data.__pbLoadSave !== 1 || testMode()) return;
    const incoming = normalizeProgress(event.data.data);
    if (!incoming) return;
    const merged = mergeProgress(getState(), incoming);
    if (JSON.stringify({ ...merged, t: 0 }) !== JSON.stringify({ ...getState(), t: 0 })) { onState(merged); schedule(); }
  });
  window.addEventListener('pagehide', push);
  document.addEventListener('visibilitychange', () => { if (document.hidden) push(); });      // (an app put away on an iPad may never come back)
  try { if (!standalone && !testMode()) parent.postMessage({ __pbWantSave: 1 }, '*'); } catch (error) { console.warn('[surf] could not ask for the cloud save', error); }
  return { schedule, push };
}

/** The arcade boards. Without the kit (a page that did not load it) every call is a harmless no-op. */
export function createReporter() {
  const A = () => (window.Arcade && typeof window.Arcade.score === 'function' ? window.Arcade : null);
  const safe = (fn) => { try { const a = A(); if (a) fn(a); } catch (error) { console.warn('[surf] score report failed', error); } };
  const WAVE_BOARD = { id: 'surf-well', name: 'Surf Spot · Beschte Well' };
  return {
    heatStart() { safe((a) => { a.setBoard(null); a.startRun(); }); },
    /** a wave is over: the best wave board, then (heat) the running heat total */
    wave(points, heatTotal) {
      safe((a) => {
        if (points > 0) { a.setBoard(WAVE_BOARD); a.score(points); }
        if (heatTotal === null) return;                    // free surf stays on the best-wave board
        a.setBoard(null);
        if (heatTotal > 0) a.score(heatTotal);
      });
    },
    heatEnd(total) { safe((a) => { a.setBoard(null); a.gameOver(total); }); },
    freeStart() { safe((a) => { a.setBoard(WAVE_BOARD); }); },
  };
}
