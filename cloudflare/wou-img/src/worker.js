// Wou ass dat? image proxy (Cloudflare Worker "wou-img"). The game never sees a Panoramax id, URL or coordinate during a
// round: it holds opaque tokens from the Supabase RPC wou_round() (scripts/wou-v1.sql) and asks this Worker for
//   GET /i/<token>/sd            the picture (Panoramax "sd", 2048 px wide), EXIF/XMP/trailing data stripped
//   GET /i/<token>/t/<col>_<row> one 720 px tile of the full-resolution 360 picture (sharper view once you linger)
//   GET /n/<token>               where you can walk: heading of this frame + tokens of the neighbouring frames (Move mode)
// Token = base64url( iv(16) | AES-256-CBC(json) | HMAC-SHA256(iv|ct)[0:16] ), json = {i,c,h,a,o,m,p,e}: image id, collection
// id, instance URL, origin lat/lon (the round's start: walking is capped around it), move allowed, 360, expiry (epoch s).
// Two sources: Panoramax (default) and Mapillary (s: 'm', i = Mapillary image id, c = sequence id, no h). A Mapillary picture
// is looked up fresh through the Graph API (its CDN link is signed and expires), fetched, cleaned and returned.
// Secrets (wrangler secret put): WOU_TOKEN_KEY, WOU_MAC_KEY (64 hex chars each, the same values as in Supabase Vault),
// MLY_TOKEN (the Mapillary client token: only this Worker uses it, the browser never sees it).
// Plain Node 20+ can import this file (WebCrypto + fetch are globals): test/worker.test.mjs.

const META_API = 'https://api.panoramax.xyz/api';
const MAX_WALK_M = 3000;         // a frame further than this from the round's start gets no token
const JUNCTION_M = 15;           // another sequence this close offers its own arrows
const SAME_DIR_DEG = 28;         // a junction arrow this close in direction to an existing arrow is left out
const MAX_EXTRA = 4;
const UA = 'ian.lu wou-img (image proxy for a location game)';
const TILE_RE = /^(\d{1,2})_(\d{1,2})$/;
const ALLOWED_HOST_RE = /^(panoramax\.[a-z0-9.-]+|[a-z0-9.-]*panoramax[a-z0-9.-]*|api\.panoramax\.xyz)$/;
const IMG_CACHE = 'private, max-age=10800';
const GRAPH = 'https://graph.mapillary.com';
const MLY_ID_RE = /^\d{5,20}$/;
const MLY_SEQ_RE = /^[A-Za-z0-9_-]{5,64}$/;
const MLY_CDN_RE = /^https:\/\/[a-z0-9.-]+\.(fbcdn\.net|mapillary\.com)\//;
const MLY_STEP_M = 6;            // walking skips frames closer than this (a 360 camera can shoot every metre)
const MLY_LOOK = 8;              // frames looked at on each side for the next step
const MLY_JUNCTION_M = 25;       // frames of other sequences this far away become junction arrows
const MAX_BYTES = 1_450_000;     // school iPad filter: keep every picture well under 1.5 MB
const seqCache = new Map();      // sequence id -> ordered image ids (per isolate, small)

const te = new TextEncoder();
const td = new TextDecoder();
const keyCache = new Map();

function hexBytes(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-f]{64}$/i.test(hex)) throw new Error('bad key');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function keys(env) {
  const id = env.WOU_TOKEN_KEY + env.WOU_MAC_KEY;
  if (keyCache.has(id)) return keyCache.get(id);
  const aes = await crypto.subtle.importKey('raw', hexBytes(env.WOU_TOKEN_KEY), { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
  const mac = await crypto.subtle.importKey('raw', hexBytes(env.WOU_MAC_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const k = { aes, mac };
  keyCache.clear();
  keyCache.set(id, k);
  return k;
}

function b64urlDecode(s) {
  if (!/^[A-Za-z0-9_-]{40,400}$/.test(s)) return null;
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function openToken(token, env, now = Date.now()) {
  const raw = b64urlDecode(token);
  if (!raw || raw.length < 16 + 16 + 16 || (raw.length - 32) % 16 !== 0) return null;
  const iv = raw.subarray(0, 16);
  const ct = raw.subarray(16, raw.length - 16);
  const tag = raw.subarray(raw.length - 16);
  const k = await keys(env);
  const full = new Uint8Array(await crypto.subtle.sign('HMAC', k.mac, raw.subarray(0, raw.length - 16)));
  if (!sameBytes(full.subarray(0, 16), tag)) return null;
  let payload;
  try {
    payload = JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k.aes, ct)));
  } catch {
    return null;
  }
  if (!payload || typeof payload.i !== 'string' || typeof payload.c !== 'string') return null;
  if (!(payload.e * 1000 > now)) return null;
  if (payload.s === 'm') return MLY_ID_RE.test(payload.i) && MLY_SEQ_RE.test(payload.c) ? payload : null;
  if (payload.s !== undefined || typeof payload.h !== 'string' || !okInstance(payload.h)) return null;
  return payload;
}

export async function sealToken(payload, env) {
  const k = await keys(env);
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, k.aes, te.encode(JSON.stringify(payload))));
  const body = new Uint8Array(16 + ct.length);
  body.set(iv, 0);
  body.set(ct, 16);
  const tag = new Uint8Array(await crypto.subtle.sign('HMAC', k.mac, body)).subarray(0, 16);
  const out = new Uint8Array(body.length + 16);
  out.set(body, 0);
  out.set(tag, body.length);
  return b64urlEncode(out);
}

function okInstance(url) {
  const m = /^https:\/\/([a-z0-9.-]+)$/.exec(url || '');
  return !!m && ALLOWED_HOST_RE.test(m[1]);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---------- JPEG cleaning: drop APP1 (EXIF, XMP), APP13 (IPTC), COM, APP2 except ICC, APP3..APP15 except APP14, and
// everything after the first EOI (some cameras append a second picture with its own EXIF). ----------
export function stripJpeg(src) {
  const b = src instanceof Uint8Array ? src : new Uint8Array(src);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts = [b.subarray(0, 2)];
  let i = 2;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }                 // fill byte
    if (marker === 0xd9) { parts.push(b.subarray(i, i + 2)); return join(parts); }
    if (i + 4 > b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    if (marker === 0xda) {                                     // start of scan: copy entropy data up to the next real marker
      let j = i + 2 + len;
      while (j + 1 < b.length) {
        if (b[j] === 0xff) {
          const n = b[j + 1];
          if (n !== 0x00 && !(n >= 0xd0 && n <= 0xd7) && n !== 0xff) break;
        }
        j++;
      }
      parts.push(b.subarray(i, j));
      i = j;
      continue;
    }
    if (keepSegment(marker, seg)) parts.push(seg);
    i += 2 + len;
  }
  return null;
}

function keepSegment(marker, seg) {
  if (marker === 0xe0) return true;                                        // APP0 JFIF
  if (marker === 0xe2) return td.decode(seg.subarray(4, 16)) === 'ICC_PROFILE\0'; // APP2: only a colour profile
  if (marker === 0xee) return true;                                        // APP14 Adobe (colour transform)
  if (marker >= 0xe1 && marker <= 0xef) return false;                      // APP1 EXIF/XMP, APP13 IPTC, the rest
  if (marker === 0xfe) return false;                                       // comments
  return true;                                                             // DQT, SOF, DHT, DRI, ...
}

function join(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---------- geometry ----------
const rad = (d) => (d * Math.PI) / 180;
export function distM(lat1, lon1, lat2, lon2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(a));
}
export function bearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
/** the compass direction along the sequence (towards the next frame, else away from the previous one), or null */
function viewAlong(lat, lon, next, prev) {
  const far = (p) => p && distM(lat, lon, p.lat, p.lon) >= 0.5;
  if (far(next)) return Math.round(bearing(lat, lon, next.lat, next.lon) * 10) / 10;
  if (far(prev)) return Math.round(((bearing(lat, lon, prev.lat, prev.lon) + 180) % 360) * 10) / 10;
  return null;
}

// ---------- HTTP ----------
function corsHeaders(request, env) {
  const origin = request.headers.get('origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = { 'vary': 'Origin', 'x-content-type-options': 'nosniff' };
  if (allowed.includes(origin)) h['access-control-allow-origin'] = origin;
  return h;
}

function json(request, env, status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(request, env), 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
}

async function upstream(url) {
  return fetch(url, { headers: { 'user-agent': UA, 'accept': 'image/jpeg,application/json' }, redirect: 'follow' });
}

async function serveImage(request, env, tok, kind) {
  let path;
  if (kind === 'sd') path = 'sd.jpg';
  else {
    const m = TILE_RE.exec(kind);
    if (!m || !tok.p) return json(request, env, 404, { error: 'no such tile' });
    path = `tiled/${Number(m[1])}_${Number(m[2])}.jpg`;
  }
  if (!UUID_RE.test(tok.i)) return json(request, env, 400, { error: 'bad token' });
  const res = await upstream(`${tok.h}/api/pictures/${tok.i}/${path}`);
  if (!res.ok) return json(request, env, res.status === 404 ? 404 : 502, { error: 'upstream ' + res.status });
  const clean = stripJpeg(new Uint8Array(await res.arrayBuffer()));
  if (!clean) return json(request, env, 502, { error: 'not a jpeg' });
  return new Response(clean, { status: 200, headers: { ...corsHeaders(request, env), 'content-type': 'image/jpeg', 'cache-control': IMG_CACHE } });
}

async function getJson(url) {
  const res = await upstream(url);
  if (!res.ok) throw new Error('upstream ' + res.status);
  return res.json();
}

function linkOf(item, rel) {
  const l = (item.links || []).find((x) => x.rel === rel);
  if (!l || !UUID_RE.test(l.id || '') || !l.geometry || !Array.isArray(l.geometry.coordinates)) return null;
  return { id: l.id, lon: l.geometry.coordinates[0], lat: l.geometry.coordinates[1] };
}

function viaOf(item, fallback) {
  const l = (item.links || []).find((x) => x.rel === 'via');
  const h = l && typeof l.href === 'string' ? l.href.replace(/\/+$/, '') : '';
  return okInstance(h) ? h : fallback;
}

function tilesOf(item) {
  const sets = item.properties && item.properties['tiles:tile_matrix_sets'];
  const set = sets && Object.values(sets)[0];
  const m = set && Array.isArray(set.tileMatrix) && set.tileMatrix[0];
  if (!m || !(m.matrixWidth > 0 && m.matrixHeight > 0 && m.matrixWidth <= 16 && m.matrixHeight <= 8)) return null;
  return { cols: m.matrixWidth, rows: m.matrixHeight, size: m.tileWidth || 720 };
}

async function serveNav(request, env, tok) {
  if (!UUID_RE.test(tok.i) || !UUID_RE.test(tok.c)) return json(request, env, 400, { error: 'bad token' });
  const item = await getJson(`${META_API}/collections/${tok.c}/items/${tok.i}`);
  const props = item.properties || {};
  const io = props['pers:interior_orientation'] || {};
  const [lon, lat] = item.geometry.coordinates;
  const pano = io.field_of_view === 360;
  const out = {
    heading: Number(props['view:azimuth']) || 0,
    pano,
    fov: pano ? 360 : (Number(io.field_of_view) || 70),
    dims: Array.isArray(io.sensor_array_dimensions) ? io.sensor_array_dimensions.slice(0, 2) : null,
    tiles: pano ? tilesOf(item) : null,
    links: [],
  };
  out.view = viewAlong(lat, lon, linkOf(item, 'next'), linkOf(item, 'prev'));
  if (!tok.m) return json(request, env, 200, out, { 'cache-control': 'private, max-age=600' });

  const base = { a: tok.a, o: tok.o, m: 1, e: tok.e };
  const inReach = (p) => distM(tok.a, tok.o, p.lat, p.lon) <= MAX_WALK_M;
  const add = async (p, collection, instance, kind) => {
    const d = distM(lat, lon, p.lat, p.lon);
    if (d < 0.5 || d > 60 || !inReach(p)) return;
    const b = bearing(lat, lon, p.lat, p.lon);
    if (kind === 'x' && out.links.some((l) => angleDiff(l.bearing, b) < SAME_DIR_DEG)) return;
    const t = await sealToken({ ...base, i: p.id, c: collection, h: instance, p: pano ? 1 : 0 }, env);
    out.links.push({ token: t, bearing: Math.round(b * 10) / 10, dist: Math.round(d * 10) / 10, kind });
  };
  for (const rel of ['next', 'prev']) {
    const p = linkOf(item, rel);
    if (p) await add(p, tok.c, tok.h, rel);
  }
  if (pano) {
    try {
      const dLat = JUNCTION_M / 110540, dLon = JUNCTION_M / (111320 * Math.cos(rad(lat)));
      const q = new URLSearchParams({ bbox: `${lon - dLon},${lat - dLat},${lon + dLon},${lat + dLat}`, limit: '40', filter: 'field_of_view=360' });
      const found = await getJson(`${META_API}/search?${q}`);
      const others = (found.features || [])
        .filter((f) => f.collection !== tok.c && UUID_RE.test(f.collection || ''))
        .map((f) => ({ f, d: distM(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) }))
        .filter((x) => x.d <= JUNCTION_M)
        .sort((x, y) => x.d - y.d);
      const usedCols = new Set();
      for (const { f } of others) {
        if (usedCols.has(f.collection) || out.links.length >= 2 + MAX_EXTRA) continue;
        usedCols.add(f.collection);
        const inst = viaOf(f, null);
        if (!inst) continue;
        for (const rel of ['next', 'prev']) {
          const p = linkOf(f, rel);
          if (p && out.links.length < 2 + MAX_EXTRA) await add(p, f.collection, inst, 'x');
        }
      }
    } catch { /* junctions are a bonus: the own sequence still works */ }
  }
  return json(request, env, 200, out, { 'cache-control': 'private, max-age=600' });
}

// ---------- Mapillary ----------
async function graph(env, path, params) {
  if (!env.MLY_TOKEN) throw new Error('MLY_TOKEN missing');
  const q = new URLSearchParams({ ...params, access_token: env.MLY_TOKEN });
  const res = await fetch(`${GRAPH}/${path}?${q}`, { headers: { 'user-agent': UA, 'accept': 'application/json' } });
  if (!res.ok) throw new Error('graph ' + res.status);   // never log the URL: it carries the token
  return res.json();
}

const mlyPoint = (f) => {
  const g = (f && (f.computed_geometry || f.geometry)) || null;
  const c = g && Array.isArray(g.coordinates) ? g.coordinates : null;
  return c && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? { lon: c[0], lat: c[1] } : null;
};
const mlyHeading = (f) => {
  const a = Number.isFinite(f.computed_compass_angle) ? f.computed_compass_angle : Number(f.compass_angle);
  return Number.isFinite(a) ? Math.round(norm360(a) * 10) / 10 : 0;
};
const norm360 = (a) => ((a % 360) + 360) % 360;
// a flat (perspective) picture: Mapillary's focal length is relative to the longer side -> horizontal field of view
const flatFov = (f) => {
  const focal = Array.isArray(f.camera_parameters) ? Number(f.camera_parameters[0]) : NaN;
  const wide = !(f.height > f.width);
  const fov = focal > 0.2 && focal < 3 ? (2 * Math.atan(0.5 / focal) * 180) / Math.PI : 70;
  return Math.round(Math.max(40, Math.min(120, wide ? fov : fov * (f.width / f.height || 1))));
};

async function sequenceIds(env, seq) {
  if (seqCache.has(seq)) return seqCache.get(seq);
  const d = await graph(env, 'image_ids', { sequence_id: seq });
  const ids = (d.data || []).map((x) => String(x.id)).filter((id) => MLY_ID_RE.test(id));
  if (seqCache.size >= 40) seqCache.delete(seqCache.keys().next().value);
  seqCache.set(seq, ids);
  return ids;
}

async function serveMlyImage(request, env, tok, kind) {
  if (kind !== 'sd') return json(request, env, 404, { error: 'no such tile' });
  const meta = await graph(env, tok.i, { fields: 'thumb_2048_url,thumb_1024_url' });
  for (const key of ['thumb_2048_url', 'thumb_1024_url']) {
    const url = meta[key];
    if (typeof url !== 'string' || !MLY_CDN_RE.test(url)) continue;
    const res = await upstream(url);
    if (!res.ok) continue;
    const clean = stripJpeg(new Uint8Array(await res.arrayBuffer()));
    if (!clean || clean.length > MAX_BYTES) continue;          // too big for the school filter: take the smaller one
    return new Response(clean, { status: 200, headers: { ...corsHeaders(request, env), 'content-type': 'image/jpeg', 'cache-control': IMG_CACHE } });
  }
  return json(request, env, 502, { error: 'no picture' });
}

async function serveMlyNav(request, env, tok) {
  const me = await graph(env, tok.i, { fields: 'id,computed_geometry,geometry,computed_compass_angle,compass_angle,is_pano,width,height,sequence,camera_parameters' });
  const here = mlyPoint(me);
  if (!here) return json(request, env, 502, { error: 'upstream' });
  const pano = me.is_pano !== false;
  const out = {
    heading: mlyHeading(me),
    pano,
    fov: pano ? 360 : flatFov(me),
    dims: Number.isFinite(me.width) && Number.isFinite(me.height) ? [me.width, me.height] : null,
    tiles: null,
    links: [],
  };
  const base = { s: 'm', a: tok.a, o: tok.o, m: 1, p: pano ? 1 : 0, e: tok.e };
  const add = async (p, id, seq, kind) => {
    const d = distM(here.lat, here.lon, p.lat, p.lon);
    if (d < 0.5 || d > 60 || distM(tok.a, tok.o, p.lat, p.lon) > MAX_WALK_M) return false;
    const b = bearing(here.lat, here.lon, p.lat, p.lon);
    if (out.links.some((l) => angleDiff(l.bearing, b) < SAME_DIR_DEG)) return false;
    const t = await sealToken({ ...base, i: id, c: seq }, env);
    out.links.push({ token: t, bearing: Math.round(b * 10) / 10, dist: Math.round(d * 10) / 10, kind });
    return true;
  };

  // own sequence: the first frame at least MLY_STEP_M away on each side (else the furthest of the few looked at).
  // Also without walking: the direction along the road is where the view starts (a camera can be mounted sideways).
  const steps = {};
  try {
    const ids = await sequenceIds(env, tok.c);
    const k = ids.indexOf(tok.i);
    if (k >= 0) {
      const around = ids.slice(Math.max(0, k - MLY_LOOK), k).concat(ids.slice(k + 1, k + 1 + MLY_LOOK));
      const pts = around.length ? await graph(env, '', { ids: around.join(','), fields: 'id,computed_geometry,geometry' }) : {};
      for (const [rel, list] of [['next', ids.slice(k + 1, k + 1 + MLY_LOOK)], ['prev', ids.slice(Math.max(0, k - MLY_LOOK), k).reverse()]]) {
        let pick = null, far = null;
        for (const id of list) {
          const p = mlyPoint(pts[id]);
          if (!p) continue;
          const d = distM(here.lat, here.lon, p.lat, p.lon);
          if (d > 60) break;                                        // a gap: the sequence jumps, stop here
          if (!far || d > far.d) far = { id, p, d };
          if (d >= MLY_STEP_M) { pick = { id, p }; break; }
        }
        const take = pick || (far && far.d >= 0.5 ? far : null);
        if (take) steps[rel] = take;
      }
    }
  } catch (error) { console.warn('own sequence failed', error.message); }
  out.view = viewAlong(here.lat, here.lon, steps.next && steps.next.p, steps.prev && steps.prev.p);
  if (!tok.m) return json(request, env, 200, out, { 'cache-control': 'private, max-age=600' });
  for (const rel of ['next', 'prev']) if (steps[rel]) await add(steps[rel].p, steps[rel].id, tok.c, rel);

  // junctions: frames of other (360) sequences around here, up to two directions each, newest sequences first
  if (pano) {
    try {
      const dLat = MLY_JUNCTION_M / 110540, dLon = MLY_JUNCTION_M / (111320 * Math.cos(rad(here.lat)));
      const found = await graph(env, 'images', {
        bbox: `${(here.lon - dLon).toFixed(6)},${(here.lat - dLat).toFixed(6)},${(here.lon + dLon).toFixed(6)},${(here.lat + dLat).toFixed(6)}`,
        is_pano: 'true', limit: '200', fields: 'id,computed_geometry,geometry,sequence,captured_at',
      });
      const bySeq = new Map();
      for (const f of found.data || []) {
        const id = String(f.id || ''), seq = String(f.sequence || '');
        if (seq === tok.c || !MLY_ID_RE.test(id) || !MLY_SEQ_RE.test(seq)) continue;
        const p = mlyPoint(f);
        if (!p) continue;
        const d = distM(here.lat, here.lon, p.lat, p.lon);
        if (d < 4 || d > MLY_JUNCTION_M) continue;
        if (!bySeq.has(seq)) bySeq.set(seq, { t: 0, frames: [] });
        const s = bySeq.get(seq);
        s.t = Math.max(s.t, Number(f.captured_at) || 0);
        s.frames.push({ id, p, d, b: bearing(here.lat, here.lon, p.lat, p.lon) });
      }
      const seqs = [...bySeq.entries()].sort((x, y) => y[1].t - x[1].t);
      let extra = 0;
      for (const [seq, s] of seqs) {
        // a frame ~12 m away is the nicest step; a second one only in a clearly different direction
        s.frames.sort((x, y) => Math.abs(x.d - 12) - Math.abs(y.d - 12));
        const taken = [];
        for (const f of s.frames) {
          if (extra >= MAX_EXTRA || taken.length >= 2) break;
          if (taken.some((x) => angleDiff(x.b, f.b) < 60)) continue;
          if (await add(f.p, f.id, seq, 'x')) { taken.push(f); extra++; }
        }
        if (extra >= MAX_EXTRA) break;
      }
    } catch (error) { console.warn('junctions failed', error.message); }
  }
  return json(request, env, 200, out, { 'cache-control': 'private, max-age=600' });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...corsHeaders(request, env), 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' } });
    if (request.method !== 'GET') return json(request, env, 405, { error: 'GET only' });
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length === 1 && parts[0] === 'health') return json(request, env, 200, { ok: true });
    if (parts.length < 2 || (parts[0] !== 'i' && parts[0] !== 'n')) return json(request, env, 404, { error: 'not found' });
    let tok;
    try { tok = await openToken(parts[1], env); }
    catch (error) { console.error('token check failed', error); return json(request, env, 500, { error: 'server' }); }
    if (!tok) return json(request, env, 403, { error: 'bad or expired token' });
    try {
      if (tok.s === 'm') {
        if (parts[0] === 'n' && parts.length === 2) return await serveMlyNav(request, env, tok);
        if (parts[0] === 'i' && parts.length === 3 && parts[2] === 'sd') return await serveMlyImage(request, env, tok, 'sd');
        if (parts[0] === 'i' && parts.length === 4 && parts[2] === 't') return json(request, env, 404, { error: 'no such tile' });
        return json(request, env, 404, { error: 'not found' });
      }
      if (parts[0] === 'n' && parts.length === 2) return await serveNav(request, env, tok);
      if (parts[0] === 'i' && parts.length === 3 && parts[2] === 'sd') return await serveImage(request, env, tok, 'sd');
      if (parts[0] === 'i' && parts.length === 4 && parts[2] === 't') return await serveImage(request, env, tok, parts[3]);
    } catch (error) {
      console.error('upstream failed', error);
      return json(request, env, 502, { error: 'upstream' });
    }
    return json(request, env, 404, { error: 'not found' });
  },
};
