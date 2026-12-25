/* Findel, fly part: pure recorder & player for a best-landing ghost path. No DOM, no three, no Math.random.
 * Encodes up to ~200 keyframes in at most 3 KB (UTF-8 JSON with delta-coded binary payload), validates strictly on load,
 * and interpolates (s, y, c, psi, theta, phi) into a caller-supplied object (zero per-frame allocations). */
import { FLY_TYPES, clamp } from "./config.js";

export const GHOST_VERSION = 2;
export const GHOST_MAX_BYTES = 3072;

const STRIDE = 11;              // per step: dt(u8, 0.01s), ds/dy/dc(i16, 0.1m), psi(i16, 0.001rad), theta(i8, 0.004rad), phi(i8, 0.01rad)
const MAX_POINTS = 210;         // 209 * 11 = 2299 raw bytes -> ~3068 base64 chars; decimation guarantees total JSON <= GHOST_MAX_BYTES
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_MAP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64.length; i++) B64_MAP[B64.charCodeAt(i)] = i;

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpAngle = (a, b, k) => wrapAngle(a + wrapAngle(b - a) * k);
const finite = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return out;
}

function fromBase64(str) {
  if (typeof str !== "string" || str.length === 0 || str.length % 4 !== 0) return null;
  const pad = str.endsWith("==") ? 2 : str.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((str.length / 4) * 3 - pad);
  let p = 0;
  for (let i = 0; i < str.length; i += 4) {
    const c0 = str.charCodeAt(i), c1 = str.charCodeAt(i + 1), c2 = str.charCodeAt(i + 2), c3 = str.charCodeAt(i + 3);
    if (c0 > 127 || c1 > 127 || c2 > 127 || c3 > 127) return null;
    if (c2 === 61 && c3 !== 61) return null;
    const v0 = B64_MAP[c0], v1 = B64_MAP[c1];
    const v2 = c2 === 61 && i + 4 === str.length ? 0 : B64_MAP[c2];
    const v3 = c3 === 61 && i + 4 === str.length ? 0 : B64_MAP[c3];
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null;
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[p++] = (n >> 16) & 255;
    if (p < out.length) out[p++] = (n >> 8) & 255;
    if (p < out.length) out[p++] = n & 255;
  }
  return out;
}

function utf8Bytes(str) {
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? (i++, 4) : 3;
  }
  return n;
}

/** Downsample an array of keyframes to at most `limit` points, keeping endpoints and denser coverage near the ground. */
function decimate(pts, limit) {
  if (pts.length <= limit) return pts;
  const out = [pts[0]];
  const keep = limit - 2;
  // allocate slightly higher weight to low-altitude flare/touchdown segments (y < 30 m)
  const w = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    const low = pts[i].y < 30 || pts[i - 1].y < 30 ? 2.2 : 1;
    w[i] = w[i - 1] + Math.max(0.05, pts[i].t - pts[i - 1].t) * low;
  }
  const total = w[pts.length - 1];
  let cursor = 1;
  for (let k = 1; k <= keep; k++) {
    const target = (total * k) / (keep + 1);
    while (cursor < pts.length - 2 && w[cursor] < target) cursor++;
    if (pts[cursor] !== out[out.length - 1]) out.push(pts[cursor]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Pack keyframes into the compact JSON string. Reduces point count if needed so output is always <= GHOST_MAX_BYTES. */
function pack(meta, rawPts) {
  if (!rawPts || rawPts.length < 2) return null;
  let limit = Math.min(rawPts.length, MAX_POINTS);
  while (limit >= 2) {
    const pts = decimate(rawPts, limit);
    // insert intermediate points if any single dt gap exceeds 2.55 s (u8 centisecond limit)
    const dense = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = dense[dense.length - 1], b = pts[i], dt = b.t - a.t;
      if (dt > 2.5) {
        const steps = Math.ceil(dt / 2.4);
        for (let k = 1; k < steps; k++) {
          const u = k / steps;
          dense.push({
            t: a.t + dt * u, s: a.s + (b.s - a.s) * u, y: a.y + (b.y - a.y) * u, c: a.c + (b.c - a.c) * u,
            psi: lerpAngle(a.psi, b.psi, u), theta: a.theta + (b.theta - a.theta) * u, phi: a.phi + (b.phi - a.phi) * u,
          });
        }
      }
      dense.push(b);
    }
    const p0 = dense[0];
    let qt = Math.round(p0.t * 100), qs = Math.round(p0.s * 10), qy = Math.round(p0.y * 10), qc = Math.round(p0.c * 10);
    const origin = [qt / 100, qs / 10, qy / 10, qc / 10, Math.round(wrapAngle(p0.psi) * 1000) / 1000, Math.round(p0.theta * 250) / 250, Math.round(p0.phi * 100) / 100];
    const buf = new Uint8Array((dense.length - 1) * STRIDE);
    const dv = new DataView(buf.buffer);
    let ok = true;
    for (let i = 1; i < dense.length; i++) {
      const p = dense[i], off = (i - 1) * STRIDE;
      const nt = Math.max(qt, Math.round(p.t * 100)), ns = Math.round(p.s * 10), ny = Math.round(p.y * 10), nc = Math.round(p.c * 10);
      const ddt = nt - qt, ds = ns - qs, dy = ny - qy, dc = nc - qc;
      if (ddt > 255 || Math.abs(ds) > 32767 || Math.abs(dy) > 32767 || Math.abs(dc) > 32767) { ok = false; break; }
      dv.setUint8(off, ddt);
      dv.setInt16(off + 1, ds, true);
      dv.setInt16(off + 3, dy, true);
      dv.setInt16(off + 5, dc, true);
      dv.setInt16(off + 7, clamp(Math.round(wrapAngle(p.psi) * 1000), -3142, 3142), true);
      dv.setInt8(off + 9, clamp(Math.round(p.theta * 250), -127, 127));
      dv.setInt8(off + 10, clamp(Math.round(p.phi * 100), -127, 127));
      qt = nt; qs = ns; qy = ny; qc = nc;
    }
    if (ok) {
      const payload = {
        v: GHOST_VERSION,
        type: meta.type,
        dir: meta.dir,
        ...(meta.challenge ? { ch: meta.challenge } : {}),
        stars: meta.stars,
        vs: Math.round(meta.vs * 100) / 100,
        off: Math.round(meta.offset * 10) / 10,
        o: origin,
        n: dense.length,
        d: toBase64(buf),
      };
      const json = JSON.stringify(payload);
      if (utf8Bytes(json) <= GHOST_MAX_BYTES) return json;
    }
    limit = Math.floor(limit * 0.85);
  }
  return null;
}

/** Build a playable ghost object from typed arrays (no per-frame allocation in sample()). */
function makeTrack(meta, tArr, sArr, yArr, cArr, psiArr, thetaArr, phiArr, cachedJson) {
  const count = tArr.length;
  const t0 = tArr[0], tEnd = tArr[count - 1];
  let hint = 0;

  function sample(t, out = {}) {
    if (!Number.isFinite(t) || t <= t0) {
      out.t = t0; out.s = sArr[0]; out.y = yArr[0]; out.c = cArr[0];
      out.psi = psiArr[0]; out.theta = thetaArr[0]; out.phi = phiArr[0]; out.done = false;
      hint = 0;
      return out;
    }
    if (t >= tEnd) {
      const last = count - 1;
      out.t = tEnd; out.s = sArr[last]; out.y = yArr[last]; out.c = cArr[last];
      out.psi = psiArr[last]; out.theta = thetaArr[last]; out.phi = phiArr[last]; out.done = true;
      hint = Math.max(0, last - 1);
      return out;
    }
    // fast path for monotonic forward playback, binary search fallback for random seeks
    let i = hint;
    if (i >= count - 1 || t < tArr[i] || t > tArr[i + 1]) {
      if (i + 1 < count - 1 && t >= tArr[i + 1] && t <= tArr[i + 2]) {
        i = i + 1;
      } else {
        let lo = 0, hi = count - 2, found = false;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (t < tArr[mid]) hi = mid - 1;
          else if (t > tArr[mid + 1]) lo = mid + 1;
          else { i = mid; found = true; break; }
        }
        if (!found) i = clamp(lo, 0, count - 2);
      }
    }
    hint = i;
    const dt = tArr[i + 1] - tArr[i];
    const k = dt > 1e-6 ? clamp((t - tArr[i]) / dt, 0, 1) : 0;
    out.t = t;
    out.s = sArr[i] + (sArr[i + 1] - sArr[i]) * k;
    out.y = yArr[i] + (yArr[i + 1] - yArr[i]) * k;
    out.c = cArr[i] + (cArr[i + 1] - cArr[i]) * k;
    out.psi = lerpAngle(psiArr[i], psiArr[i + 1], k);
    out.theta = thetaArr[i] + (thetaArr[i + 1] - thetaArr[i]) * k;
    out.phi = phiArr[i] + (phiArr[i + 1] - phiArr[i]) * k;
    out.done = false;
    return out;
  }

  return Object.freeze({
    v: GHOST_VERSION,
    type: meta.type,
    dir: meta.dir,
    challenge: meta.challenge || null,
    stars: meta.stars,
    vs: meta.vs,
    offset: meta.offset,
    duration: tEnd - t0,
    t0,
    tEnd,
    count,
    sample,
    serialize: () => cachedJson,
  });
}

/** Strictly validate and decode a serialized ghost string (or plain object). Returns null on any invalid or oversized input. */
export function loadGhost(raw) {
  let obj = raw;
  let jsonStr = null;
  if (typeof raw === "string") {
    if (raw.length === 0 || utf8Bytes(raw) > GHOST_MAX_BYTES) return null;
    try { obj = JSON.parse(raw); } catch { return null; }
    jsonStr = raw;
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    try { jsonStr = JSON.stringify(raw); } catch { return null; }
    if (utf8Bytes(jsonStr) > GHOST_MAX_BYTES) return null;
  } else {
    return null;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  if (obj.v !== GHOST_VERSION) return null;
  if (typeof obj.type !== "string" || !Object.hasOwn(FLY_TYPES, obj.type)) return null;
  if (obj.dir !== "24" && obj.dir !== "06") return null;
  if (obj.ch !== undefined && (typeof obj.ch !== "string" || obj.ch.length > 32)) return null;
  const stars = obj.stars === undefined ? 0 : obj.stars;
  const vs = obj.vs === undefined ? 0 : obj.vs;
  const offset = obj.off === undefined ? 0 : obj.off;
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) return null;
  if (!finite(vs, 0, 30) || !finite(offset, -500, 500)) return null;
  if (!Array.isArray(obj.o) || obj.o.length !== 7) return null;
  const [t0, s0, y0, c0, psi0, th0, ph0] = obj.o;
  if (!finite(t0, 0, 1000) || !finite(s0, -20000, 10000) || !finite(y0, -5, 5000) || !finite(c0, -5000, 5000)) return null;
  if (!finite(psi0, -3.2, 3.2) || !finite(th0, -1.6, 1.6) || !finite(ph0, -1.6, 1.6)) return null;
  const n = obj.n;
  if (!Number.isInteger(n) || n < 2 || n > MAX_POINTS + 16) return null;
  const bytes = fromBase64(obj.d);
  if (!bytes || bytes.length !== (n - 1) * STRIDE) return null;

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tArr = new Float32Array(n), sArr = new Float32Array(n), yArr = new Float32Array(n), cArr = new Float32Array(n);
  const psiArr = new Float32Array(n), thetaArr = new Float32Array(n), phiArr = new Float32Array(n);
  let qt = Math.round(t0 * 100), qs = Math.round(s0 * 10), qy = Math.round(y0 * 10), qc = Math.round(c0 * 10);
  tArr[0] = qt / 100; sArr[0] = qs / 10; yArr[0] = qy / 10; cArr[0] = qc / 10;
  psiArr[0] = psi0; thetaArr[0] = th0; phiArr[0] = ph0;

  for (let i = 1; i < n; i++) {
    const off = (i - 1) * STRIDE;
    qt += dv.getUint8(off);
    qs += dv.getInt16(off + 1, true);
    qy += dv.getInt16(off + 3, true);
    qc += dv.getInt16(off + 5, true);
    const t = qt / 100, s = qs / 10, y = qy / 10, c = qc / 10;
    if (!finite(t, 0, 2000) || !finite(s, -20000, 10000) || !finite(y, -5, 5000) || !finite(c, -5000, 5000)) return null;
    const psi = dv.getInt16(off + 7, true) / 1000;
    if (!finite(psi, -3.2, 3.2)) return null;
    tArr[i] = t; sArr[i] = s; yArr[i] = y; cArr[i] = c;
    psiArr[i] = psi;
    thetaArr[i] = dv.getInt8(off + 9) / 250;
    phiArr[i] = dv.getInt8(off + 10) / 100;
  }
  const cleanJson = JSON.stringify({ v: GHOST_VERSION, type: obj.type, dir: obj.dir, ...(obj.ch ? { ch: obj.ch } : {}), stars, vs, off: offset, o: obj.o, n, d: obj.d });
  if (utf8Bytes(cleanJson) > GHOST_MAX_BYTES) return null;
  return makeTrack({ type: obj.type, dir: obj.dir, challenge: obj.ch || null, stars, vs, offset }, tArr, sArr, yArr, cArr, psiArr, thetaArr, phiArr, cleanJson);
}

/** Pure recorder: call push(t, body) during a landing, then finish(result) to obtain a <= 3 KB validated ghost track. */
export function createGhostRecorder({ type = "narrow", dir = "24", challenge = null } = {}) {
  let meta = { type: Object.hasOwn(FLY_TYPES, type) ? type : "narrow", dir: dir === "06" ? "06" : "24", challenge };
  const pts = [];
  let lastT = -Infinity, lastGround = false;

  function reset(next = {}) {
    meta = {
      type: Object.hasOwn(FLY_TYPES, next.type) ? next.type : meta.type,
      dir: next.dir === "06" ? "06" : next.dir === "24" ? "24" : meta.dir,
      challenge: next.challenge !== undefined ? next.challenge : meta.challenge,
    };
    pts.length = 0;
    lastT = -Infinity;
    lastGround = false;
  }

  function push(t, body, force = false) {
    if (!body || !finite(t, 0, 2000)) return false;
    if (!Number.isFinite(body.s) || !Number.isFinite(body.y) || !Number.isFinite(body.c) || !Number.isFinite(body.psi) || !Number.isFinite(body.theta) || !Number.isFinite(body.phi)) return false;
    const grounded = Boolean(body.ground) || body.y <= 0.05;
    const step = body.y < 30 ? 0.22 : 0.48;
    if (!force && pts.length > 0 && grounded === lastGround && t - lastT < step) return false;
    if (pts.length > 0 && t < lastT) return false;
    pts.push({ t, s: body.s, y: body.y, c: body.c, psi: body.psi, theta: body.theta, phi: body.phi });
    lastT = t;
    lastGround = grounded;
    return true;
  }

  function finish(result = null) {
    if (pts.length < 2) return null;
    const fullMeta = {
      ...meta,
      stars: Number.isInteger(result?.stars) ? clamp(result.stars, 0, 3) : 0,
      vs: finite(result?.vs, 0, 30) ? result.vs : 0,
      offset: finite(result?.offset, -500, 500) ? result.offset : 0,
    };
    const json = pack(fullMeta, pts);
    return json ? loadGhost(json) : null;
  }

  return { reset, push, finish, get length() { return pts.length; } };
}

/** Pure comparator: true when `candidate` is a better landing than `current` (higher stars, then softer vs, then closer to centre). */
export function isBetterGhost(candidate, current) {
  if (!candidate || candidate.landed === false) return false;
  if (!current) return true;
  const sA = candidate.stars || 0, sB = current.stars || 0;
  if (sA !== sB) return sA > sB;
  const vsA = Number.isFinite(candidate.vs) ? candidate.vs : 99, vsB = Number.isFinite(current.vs) ? current.vs : 99;
  if (Math.abs(vsA - vsB) > 0.05) return vsA < vsB;
  const offA = Math.abs(candidate.offset || 0), offB = Math.abs(current.offset || 0);
  return offA < offB;
}
