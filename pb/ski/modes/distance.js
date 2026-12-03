/* «Wäitste Skifuerer» (28 Nov 2026): the lifetime DISTANCE a player has skied / boarded downhill, in total and per resort, and its board.
 * What counts: the horizontal metres of every physics step of the player's own skiing (free ride, timed runs, snow park, online races: any
 * step while the phase is `running`), measured between the state before and after the step. NOT: lifts and the walk to a lift (other
 * phases), teleports / respawns / fast travel (the state is replaced, the next step starts from the new state), crashes (crash > 0),
 * replays, the scripted skier (bot / flows' override) and a step longer than STEP_MAX_M. Spectators never reach a running phase.
 * Saved: progress.dist = { <resort>: metres } (integers, normalize), cloud `k` (same shape, ~100 bytes for 11 resorts, merged by max).
 * Old saves start at 0: the older counters (session stats) were never stored, so there is nothing honest to derive a total from.
 * Server: scripts/ski-distance-v1.sql (table ski_distance, ski_distance_submit / ski_distance_board); the game reaches it through the arcade's
 * RPC bridge (daily-board.js createRpc), only signed-in players submit (a guest keeps the km local), at most every SUBMIT_EVERY_MS and when the
 * page is hidden. The server clamps the growth (150 km/h of wall time, 300 km a day), so a forged save gains almost nothing. */
import { createRpc } from './daily-board.js';
import { t as tr, locale } from '../i18n.js';

export const STEP_MAX_M = 5;                 // a longer jump between two physics steps is a move, not skiing
export const DIST_MAX_M = 1e8;               // per resort (the server's limit too)
export const SUBMIT_EVERY_MS = 3 * 60 * 1000;
const RID = /^[a-z0-9]{1,16}$/;
const CACHE_MS = 45000;

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** A clean { resort: metres } from anything (at most 16 resorts, integer metres 1..DIST_MAX_M). */
export function cleanDist(raw) {
  const out = {};
  if (!isRecord(raw)) return out;
  for (const [rid, m] of Object.entries(raw).slice(0, 16)) if (RID.test(rid) && Number.isFinite(m) && m >= 1) out[rid] = Math.min(DIST_MAX_M, Math.floor(m));
  return out;
}
export const distTotal = (progress) => Object.values((progress && progress.dist) || {}).reduce((a, b) => a + b, 0);
export const distOf = (progress, rid) => ((progress && progress.dist) || {})[rid] || 0;
/** A NEW progress with `metres` more skied in `rid` (progress itself is never changed). */
export function addDistance(progress, rid, metres) {
  const m = Math.floor(metres);
  if (!RID.test(rid) || !(m >= 1)) return progress;
  const dist = { ...(progress.dist || {}) };
  dist[rid] = Math.min(DIST_MAX_M, (dist[rid] || 0) + m);
  return { ...progress, dist };
}
/** The metres of one physics step: both states on the snow and upright, no lift ride, a plausible step. */
export function stepMetres(prev, next) {
  if (!prev || !next || prev.crash > 0 || next.crash > 0 || prev.ride || next.ride) return 0;
  const d = Math.hypot(next.x - prev.x, next.z - prev.z);
  return Number.isFinite(d) && d < STEP_MAX_M ? d : 0;
}
/** "12,3 km" (one decimal, Luxembourg style thousands). */
export const fmtKm = (m) => `${(Math.max(0, m) / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;

/** The union of two { resort: metres } (the larger value per resort): cloud merge. */
export function mergeDist(a, b) {
  const out = { ...cleanDist(a) };
  for (const [rid, m] of Object.entries(cleanDist(b))) out[rid] = Math.max(out[rid] || 0, m);
  return out;
}

/** A board answer (rows of ski_distance_board) as { rows: [{ rank, name, metres, me }], total, me } or null when it is not one. */
export function readDistBoard(data) {
  if (!Array.isArray(data)) return null;
  const rows = [];
  let total = 0;
  for (const r of data.slice(0, 22)) {
    if (!r || typeof r !== 'object' || !Number.isInteger(r.rank) || r.rank < 1 || !Number.isFinite(r.metres) || r.metres < 0) continue;
    rows.push({ rank: r.rank, name: String(r.username || '?').slice(0, 18), metres: r.metres, me: r.is_self === true });
    if (Number.isInteger(r.total) && r.total > total) total = r.total;
  }
  return { rows, total, me: rows.find((r) => r.me) || null };
}

/** The client over the arcade's RPC bridge. env is injectable for tests. */
export function createDistanceBoard(env = {}) {
  const bridge = createRpc({ ...env, prefix: 'skidist' });
  const now = env.now || (() => Date.now());
  const cache = new Map();
  return {
    get available() { return !bridge.standalone; },
    /** The board (resort null = all areas): { rows, total, me } or { error: 'guest' | 'offline' } (cached for a short while). */
    async board(resort = null) {
      if (bridge.standalone) return { error: 'guest' };
      const key = resort || '*', hit = cache.get(key);
      if (hit && now() - hit.at < CACHE_MS) return hit.value;
      try {
        const out = readDistBoard(await bridge.rpc('ski_distance_board', resort ? { p_resort: resort } : {})) || { error: 'offline' };
        if (!out.error) cache.set(key, { at: now(), value: out });
        return out;
      } catch (error) { return { error: /signed-out/i.test(error.message) ? 'guest' : 'offline' }; }
    },
    /** The player's lifetime metres per resort; true when the server took it (it may clamp: the stored row is what counts there). */
    async submit(by) {
      const dist = cleanDist(by);
      if (bridge.standalone || bridge.testMode() || !Object.keys(dist).length) return false;
      try {
        const res = await bridge.rpc('ski_distance_submit', { p_by: dist });
        cache.clear();
        return !!res && typeof res === 'object';
      } catch (error) {
        if (!/not signed in|signed-out|forbidden|test-mode/i.test(error.message)) console.warn('[ski] distance board: not sent', error.message);
        return false;
      }
    },
    destroy() { bridge.destroy(); },
  };
}
let shared = null;
export const distanceBoard = () => shared || (shared = createDistanceBoard());

/** The session's distance counter: add(prevState, nextState) per physics step, tick(scripted) every few seconds (saves, submits), flush() when the page hides. */
export function createDistanceTracker({ store, getRid, board = distanceBoard(), onSaved = () => {}, now = () => Date.now(), win = typeof window !== 'undefined' ? window : null }) {
  let pending = 0, lastAt = 0, lastSentTotal = -1, session = 0, busy = false;
  const rid = () => getRid();
  function save() {
    const m = Math.floor(pending);
    if (m < 1) return false;
    pending -= m;
    const before = store.get(), after = addDistance(before, rid(), m);
    if (after === before) return false;
    store.set(after);
    session += m;
    onSaved(after);
    return true;
  }
  async function submit(force) {
    const progress = store.get(), total = distTotal(progress);
    if (busy || !board.available || total < 1 || total === lastSentTotal) return false;
    if (!force && lastAt && now() - lastAt < SUBMIT_EVERY_MS) return false;
    busy = true; lastAt = now();
    try { if (await board.submit(progress.dist)) lastSentTotal = total; } finally { busy = false; }
    return true;
  }
  const hide = () => { save(); void submit(true); };
  const onVis = () => { if (win && win.document && win.document.visibilityState === 'hidden') hide(); };
  if (win) { win.addEventListener('pagehide', hide); win.addEventListener('visibilitychange', onVis); }
  return {
    /** One physics step of the player's own skiing. */
    add(prev, next) { pending += stepMetres(prev, next); },
    /** Every few seconds: `scripted` (bot / flow input) drops what was counted. */
    tick(scripted = false) { if (scripted) { pending = 0; return; } save(); void submit(false); },
    flush: hide,
    get session() { return session + Math.floor(pending); },
    destroy() { if (win) { win.removeEventListener('pagehide', hide); win.removeEventListener('visibilitychange', onVis); } },
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The own-km header line of the Ziler tab. */
export function distanceMineHtml(progress, rid, areaName) {
  const here = distOf(progress, rid), all = distTotal(progress);
  return `<div class="dkm" id="distMine">${tr('<b data-km-all>{all}</b> gefuer <span class="m">· {here} hei ({area})</span>', { all: esc(fmtKm(all)), here: esc(fmtKm(here)), area: esc(areaName) })}</div>`;
}
/** The board as HTML: the top 20 and your place (a gap row when you are outside them). */
export function distBoardHtml(b, mine = 0) {
  if (!b) return `<p class="m">${tr('Klassement gëtt gelueden …')}</p>`;
  if (b.error === 'guest') return `<p class="m">${tr('Mell dech am Arcade un, dann zielen deng km am Klassement mat. Ouni Kont bleiwen se nëmmen op dësem Apparat')}${mine >= 100 ? ` (${esc(fmtKm(mine))})` : ''}.</p>`;
  if (b.error) return `<p class="m">${tr('D\'Klassement ass grad net erreechbar.')}</p>`;
  if (!b.rows.length) return `<p class="m">${tr('Nach keen gefuer. Sief deen éischten!')}</p>`;
  const rows = [];
  let prev = 0;
  for (const r of b.rows) {
    if (prev && r.rank > prev + 1) rows.push('<li class="gap">…</li>');
    rows.push(`<li class="${r.me ? 'me' : ''}" data-rank="${r.rank}"><span class="rk">${r.rank}</span><span class="nm">${esc(r.name)}${r.me ? ` ${tr('(du)')}` : ''}</span><span class="vl">${esc(fmtKm(r.metres))}</span></li>`);
    prev = r.rank;
  }
  return `<ol class="dbrows" data-distrows>${rows.join('')}</ol><p class="m dbfoot">${tr('{n} Skifuerer am Klassement', { n: b.total })}${b.me ? ` · ${tr('Du bass {rank}. mat {km}', { rank: b.me.rank, km: esc(fmtKm(b.me.metres)) })}` : ''}</p>`;
}

/** Fills `box` with the «Wäitste Skifuerer» board: two tabs (all areas / this area), top 20 + your place. */
export async function mountDistanceBoard(box, { rid, areaName, progress }, client = distanceBoard()) {
  if (!box) return;
  const mine = distTotal(progress);
  box.innerHTML = `<div class="dtabs" role="tablist"><button type="button" class="dtab on" data-dtab="" role="tab" aria-selected="true">${tr('Insgesamt')}</button><button type="button" class="dtab" data-dtab="${esc(rid)}" role="tab" aria-selected="false">${esc(areaName)}</button></div><div class="dbbody" data-distbody>${distBoardHtml(null)}</div>`;
  const body = box.querySelector('[data-distbody]');
  let seq = 0;
  const load = async (resort) => {
    const my = ++seq;
    body.innerHTML = distBoardHtml(null);
    const b = await client.board(resort || null);
    if (!box.isConnected || my !== seq) return;
    body.innerHTML = distBoardHtml(b, resort ? distOf(progress, resort) : mine);
    box.dataset.state = b.error ? b.error : 'ready';
    box.dataset.scope = resort || 'all';
  };
  for (const tab of box.querySelectorAll('.dtab')) {
    tab.addEventListener('click', () => {
      for (const t of box.querySelectorAll('.dtab')) { const on = t === tab; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
      void load(tab.dataset.dtab);
    });
  }
  await load('');
}
