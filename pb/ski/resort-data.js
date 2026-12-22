/* Loads one resort: resort.json + far.bin + classes.bin at once (small, about 1.3 MB), then the 5 m height tiles streamed nearest-first
 * around a point of interest (the start gate of the chosen piste, then the skier). Only the chosen resort is ever loaded.
 * The page may have started the first files already (window.__skiPre, see ski.html): they are taken from there. */
import { DATA } from './config.js';
import { decodeGrid, decodeRle } from './codec.js';
import { unpackResort } from './linepack.js';

export const RESORTS = Object.freeze([
  { id: 'killy', name: "Val d'Isère · Tignes", short: 'Espace Killy', country: 'FR', ready: true },
  { id: '3vallees', name: 'Les 3 Vallées', short: 'Courchevel · Méribel · Val Thorens', country: 'FR', ready: true },
  { id: 'zermatt', name: 'Zermatt · Cervinia', short: 'Matterhorn', country: 'CH', ready: true, hasTransfers: true },
  { id: 'arlberg', name: 'St. Anton · Arlberg', short: 'Ski Arlberg', country: 'AT', ready: true, hasTransfers: true },
  { id: 'kronplatz', name: 'Kronplatz', short: 'Plan de Corones', country: 'IT', ready: true, hasTransfers: true },
  { id: 'vialattea', name: 'Via Lattea', short: "Sestriere · Sauze d'Oulx · Montgenèvre", country: 'IT', ready: true },
  { id: 'obertauern', name: 'Obertauern', short: 'Tauernrunde', country: 'AT', ready: true },
  { id: 'livigno', name: 'Livigno', short: 'Mottolino · Carosello 3000', country: 'IT', ready: true, hasTransfers: true },
  { id: 'davos', name: 'Davos Klosters', short: 'Parsenn · Jakobshorn · Madrisa', country: 'CH', ready: true, hasTransfers: true },
  { id: 'laax', name: 'Laax', short: 'Flims · Laax · Falera', country: 'CH', ready: true },
  { id: 'soelden', name: 'Sölden', short: 'Gaislachkogl · Giggijoch · Gletscher', country: 'AT', ready: true, hasTransfers: true },
]);

const base = (rid) => new URL(`./data/${rid}/`, import.meta.url).href;

async function fetchBytes(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url.split('/').slice(-2).join('/')}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function preloaded(rid, name) {
  const pre = window.__skiPre;
  if (!pre || pre.resort !== rid || !pre.files || !pre.files[name]) return null;
  const p = pre.files[name];
  delete pre.files[name];
  return p;
}

/* classes.z = classes.bin deflated (zlib): about half the bytes on the first play (the server sends .bin files uncompressed). Browsers
 * without DecompressionStream, or data baked without classes.z, take classes.bin. */
export const CLASSES_Z = typeof DecompressionStream === 'function';

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** decode(bytes) -> a height tile's grid, worked out in tile-worker.js; on this thread without
 *  workers, when it breaks, and until it has loaded (the first tiles never wait for it). */
function tileDecoder() {
  const jobs = new Map();
  let worker = null, ready = false, next = 0;
  const here = (bytes) => decodeGrid(bytes, 0, true);
  const stop = () => { if (worker) worker.terminate(); worker = null; };
  try {
    worker = new Worker(import.meta.resolve('./tile-worker.js'), { type: 'module' });
    worker.onmessage = ({ data }) => { if (data.ready) { ready = true; return; } const job = jobs.get(data.id); jobs.delete(data.id); if (data.error) job.reject(new Error(data.error)); else job.resolve(data.grid); };
    worker.onerror = (event) => {
      console.warn('[ski] tile worker unusable, decoding on the page', event.message);
      stop();
      for (const [id, job] of jobs) { jobs.delete(id); try { job.resolve(here(job.bytes)); } catch (error) { job.reject(error); } }
    };
  } catch (error) { console.warn('[ski] no tile worker, decoding on the page', error.message); }
  const decode = (bytes) => (worker && ready ? new Promise((resolve, reject) => { jobs.set(next, { bytes, resolve, reject }); worker.postMessage({ id: next++, bytes }); }) : Promise.resolve(here(bytes)));
  return { decode, stop };
}

/** { resort, far, classes } (decoded) for one resort. */
export async function loadResortCore(rid, onProgress = () => {}) {
  const root = base(rid);
  const get = (name) => preloaded(rid, name) || fetchBytes(root + name);
  const getClasses = async () => {
    if (CLASSES_Z) {
      try { return await inflate(await get('classes.z')); } catch (error) { console.warn('[ski] classes.z unusable, taking classes.bin', error.message); }
    }
    return get('classes.bin');
  };
  // Skip the extra round trip and 404 on first play where there are no bus or train links.
  const transfers = RESORTS.some((r) => r.id === rid && r.hasTransfers) ? get('transfers.json').catch(() => null) : null;
  const [jsonBytes, farBytes, classBytes, transfersBytes] = await Promise.all([get('resort.json'), get('far.bin'), getClasses(), transfers]);
  onProgress(0.5);
  const resort = unpackResort(JSON.parse(new TextDecoder().decode(jsonBytes)));          // R7-D: packed piste lines (linepack.js)
  const far = decodeGrid(farBytes);
  if (far.nx !== resort.far.nx || far.nz !== resort.far.nz) throw new Error(`far.bin does not match resort.json (${far.nx}x${far.nz})`);
  const classes = decodeRle(classBytes);
  try { resort.transfers = transfersBytes ? JSON.parse(new TextDecoder().decode(transfersBytes)) : null; } catch (error) { console.warn('[ski] transfers.json unusable', error.message); resort.transfers = null; }       // 29 Nov: bus / train stops + links (modes/busstop.js, the Navigatioun)
  onProgress(1);
  return { resort, far, classes, root };
}

/**
 * Streams the height tiles of a resort into the field.
 *   focus(x, z)       sets the point the queue is sorted around (nearest tiles first)
 *   hold(r)           until release(): only tiles within r m of the focus (or of a ready() waiter) load, so the first play fetches
 *                     just the tiles around the start and the CPU is not busy decoding / meshing the rest (start <= 10 s on an iPad)
 *   want(x, z, r)     while held, the tiles within r m of (x, z) load too (the free ride's lift top, the snow park)
 *   release()         the rest of the resort streams in the background, nearest the focus first (the focus follows the player)
 *   ready(x, z, r)    resolves when every shipped tile within r m of (x, z) is in
 *   onTile(fn)        fn(rect) after a tile was added (the caller invalidates its terrain caches)
 */
export function createTileStreamer({ resort, field, root }) {
  const list = resort.tiles.list.map(([tx, tz, bytes]) => ({ tx, tz, bytes, state: 'wait' }));
  const size = DATA.tileSize;
  let fx = resort.width / 2, fz = resort.depth / 2;
  let active = 0;
  let reach = Infinity;                                              // m around the focus that may load (hold / release)
  let wanted = null;                                                 // { x, z, r }: one more circle that loads while held (want)
  const listeners = new Set();
  const waiters = [];
  const stats = { loaded: 0, bytes: 0, failed: 0, total: list.length };
  let stopped = false;                                               // R8f: stop() when the page goes away

  const dist = (t) => {
    const dx = Math.max(t.tx * size - fx, 0, fx - (t.tx + 1) * size), dz = Math.max(t.tz * size - fz, 0, fz - (t.tz + 1) * size);
    return Math.hypot(dx, dz);
  };
  const decoder = tileDecoder();
  function pump() {
    while (!stopped && active < DATA.fetchConcurrency) {
      let best = null, bd = Infinity;
      for (const t of list) {
        if (t.state !== 'wait') continue;
        const d = dist(t);
        if (d < bd && (d <= reach || (wanted && within(t, wanted.x, wanted.z, wanted.r)) || waiters.some((w) => within(t, w.x, w.z, w.r)))) { bd = d; best = t; }
      }
      if (!best) return;
      best.state = 'load';
      active++;
      fetchBytes(`${root}t/${best.tx}_${best.tz}.bin`).then(async (bytes) => {
        if (stopped) return;
        const grid = await decoder.decode(bytes);                        // R8f: 16-bit heights (half the memory, same numbers)
        if (stopped) return;
        if (grid.nx !== DATA.tileCells + 1 || grid.nz !== DATA.tileCells + 1) throw new Error(`tile ${best.tx}_${best.tz}: ${grid.nx}x${grid.nz}`);
        const rect = field.addTile(best.tx, best.tz, grid);
        best.state = 'done';
        stats.loaded++; stats.bytes += bytes.length;
        if (list.every((t) => t.state === 'done' || t.state === 'dead')) decoder.stop();
        for (const fn of listeners) { try { fn(rect); } catch (error) { console.error('[ski] tile listener failed', error); } }
      }).catch((error) => {
        if (stopped) return;
        console.warn('[ski] height tile failed, retrying later', best.tx, best.tz, error.message);
        stats.failed++;
        best.state = stats.failed > 40 ? 'dead' : 'wait';            // a dead tile: the far grid stays there (no hole, just coarser)
      }).finally(() => { active--; checkWaiters(); pump(); });
    }
  }
  function within(t, x, z, r) {
    const dx = Math.max(t.tx * size - x, 0, x - (t.tx + 1) * size), dz = Math.max(t.tz * size - z, 0, z - (t.tz + 1) * size);
    return Math.hypot(dx, dz) <= r;
  }
  function checkWaiters() {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (list.every((t) => !within(t, w.x, w.z, w.r) || t.state === 'done' || t.state === 'dead')) { waiters.splice(i, 1); w.resolve(); }
    }
  }
  return {
    stats,
    focus(x, z) { fx = x; fz = z; pump(); },
    /** R8f: the page goes away (a resort switch): no new tile load starts and the ones in flight are ignored (an AbortController made
     *  WebKit log even more "access control checks" errors for the loads the navigation cuts, so they are left to the browser). */
    stop() { stopped = true; decoder.stop(); },
    hold(r) { reach = r; },
    want(x, z, r) { if (!wanted || wanted.x !== x || wanted.z !== z || wanted.r !== r) { wanted = { x, z, r }; pump(); } },
    release() { if (reach !== Infinity) { reach = Infinity; pump(); } },
    get held() { return reach !== Infinity; },
    ready(x, z, r = DATA.startRadius) {
      return new Promise((resolve) => { waiters.push({ x, z, r, resolve }); checkWaiters(); pump(); });
    },
    pendingNear(x, z, r) { return list.filter((t) => within(t, x, z, r) && t.state !== 'done' && t.state !== 'dead').length; },
    onTile(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    done: () => list.every((t) => t.state === 'done' || t.state === 'dead'),
  };
}

/** Buildings and the painted map come after the start (not needed for the first run). */
export async function loadExtras(root) {
  const [res, streets] = await Promise.all([fetch(root + 'buildings.json'), fetch(root + 'roads.json').catch(() => null)]);
  if (!res.ok) throw new Error(`buildings.json: HTTP ${res.status}`);
  let roads = null;
  try { if (streets && streets.ok) roads = await streets.json(); } catch (error) { console.warn('[ski] roads.json unreadable', error.message); }
  return { buildings: await res.json(), roads };            // roads.json is optional (data baked before round 3 has none)
}
