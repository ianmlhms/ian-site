/* Wou ass dat? server calls. Every rule lives on the server (scripts/wou-v1.sql); this file only carries the calls.
 *  - Inside the arcade the game frame owns no credentials: calls go through the hub's whitelisted RPC bridge
 *    (pixelbreak-records.js, {__pbRpc} -> {__pbRpcRes}).
 *  - Opened on its own (pb/wou.html), the page's own Supabase client from /auth.js (the same session as the rest of ian.lu).
 * Pictures come from the image proxy (cloudflare/wou-img) by opaque token: never an id, a URL or a coordinate. */

export const IMG_BASE = 'https://wou-img.ianlu.workers.dev';
const GUEST_KEY = 'wou_guest';
const TIMEOUT_MS = 15000;

const inHub = (() => { try { return window.parent !== window; } catch { return true; } })();

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The guest id of this browser (a random uuid, never anything about the device). Guests play, they are not on a board. */
export function guestId() {
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!/^[0-9a-f-]{36}$/.test(id || '')) { id = uuid(); localStorage.setItem(GUEST_KEY, id); }
    return id;
  } catch {
    if (!window.__wouGuest) window.__wouGuest = uuid();
    return window.__wouGuest;
  }
}

// ---------- hub bridge ----------
const pending = new Map();
let seq = 0;
window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  const res = event.data && event.data.__pbRpcRes;
  const req = res && pending.get(res.id);
  if (!req) return;
  clearTimeout(req.timer);
  pending.delete(res.id);
  if (res.error) req.reject(new Error(res.error)); else req.resolve(res.data);
});

function hubRpc(fn, args) {
  return new Promise((resolve, reject) => {
    const id = 'wou-' + (++seq);
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('timeout')); }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    try { window.parent.postMessage({ __pbRpc: { id, fn, args } }, location.origin === 'null' ? '*' : location.origin); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
}

// ---------- standalone ----------
let clientPromise = null;
function standaloneClient() {
  if (!clientPromise) {
    clientPromise = import('/auth.js?v=51').then((auth) => auth.client()).catch((error) => { clientPromise = null; throw error; });
  }
  return clientPromise;
}

export async function signedIn() {
  if (inHub) return null;   // the hub knows; the game does not need to
  try {
    const sb = await standaloneClient();
    const { data } = await sb.auth.getSession();
    return !!data?.session;
  } catch { return false; }
}

async function directRpc(fn, args) {
  const sb = await standaloneClient();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message || 'rpc failed');
  return data;
}

export function rpc(fn, args = {}) {
  return inHub ? hubRpc(fn, args) : directRpc(fn, args);
}

const anon = () => ({ p_anon: guestId() });

export const api = {
  start: (mode, timer, daily) => rpc('wou_start', { p_mode: mode, p_timer: timer || null, p_daily: !!daily, ...anon() }),
  round: (game) => rpc('wou_round', { p_game: game, ...anon() }),
  guess: (game, n, lat, lon) => rpc('wou_guess', { p_game: game, p_n: n, p_lat: lat, p_lon: lon, ...anon() }),
  summary: (game) => rpc('wou_summary', { p_game: game, ...anon() }),
  dailyStatus: () => rpc('wou_daily_status', anon()),
  dailyBoard: () => rpc('wou_daily_board', {}),
};

// ---------- the image proxy ----------
export const imgUrl = (token, kind = 'sd') => `${IMG_BASE}/i/${token}/${kind}`;
export const tileUrl = (token, col, row) => `${IMG_BASE}/i/${token}/t/${col}_${row}`;

export async function nav(token) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${IMG_BASE}/n/${token}`, { signal: ctrl.signal, credentials: 'omit' });
    if (!res.ok) throw new Error('nav ' + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** An <img> for a proxied picture, decoded and ready for a texture (CORS: the Worker answers ian.lu). */
export function loadImage(url, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const timer = setTimeout(() => { img.src = ''; reject(new Error('image timeout')); }, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(img));
    };
    img.onerror = () => { clearTimeout(timer); reject(new Error('image failed')); };
    img.src = url;
  });
}
