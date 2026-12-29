/* Lokféierer: shared helpers of the driver's cabs (TS.cabKit): small maths, merged geometry, the display all cabs share.
   Used by cab.js (runtime + the Luxtram cab), cab-parts.js and cab-train.js. Loaded before them. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;

  const DEG = Math.PI / 180;
  const LEVER_MIN = -8;
  const LEVER_MAX = 5;
  const NOTCH_EB = -8;
  const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const HOVER_TINT = '#ffd27a';          // emissive tint of a hovered control
  const HOVER_EMISSIVE = 0.75;           // emissive floor of a hovered control
  const SIGNAL_ORDER = ['red', 'yellow', 'green'];

  /* ---------------------------------------------------------------- small helpers */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback);
  const pick = (obj, keys, fallback) => {
    if (!obj) return fallback;
    for (const k of keys) if (typeof obj[k] === 'number' && isFinite(obj[k])) return obj[k];
    return fallback;
  };

  function colorize(g, hex) {
    const c = new T.Color(hex);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3));
    return g;
  }

  /* vertex colours from a top and a bottom colour by height (after the geometry sits in its final place): a cheap painted-plastic shading */
  function colorizeV(g, topHex, botHex) {
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y, top = new T.Color(topHex), bot = new T.Color(botHex || topHex), c = new T.Color();
    const pos = g.attributes.position, n = pos.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = y1 - y0 > 1e-5 ? (pos.getY(i) - y0) / (y1 - y0) : 1;
      c.copy(bot).lerp(top, k);
      a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new T.BufferAttribute(a, 3));
    return g;
  }

  /* Tiny stand-in for BufferGeometryUtils.mergeGeometries (not in the three core build). */
  function mergeGeos(list) {
    const gs = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let total = 0;
    for (const g of gs) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
    let o = 0;
    for (const g of gs) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      col.set(g.attributes.color.array, o * 3);
      o += n;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    for (const g of gs) g.dispose();
    for (const g of list) g.dispose();
    return out;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function canvasTexture(canvas, anisotropy) {
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = anisotropy;
    t.generateMipmaps = true;
    t.minFilter = T.LinearMipmapLinearFilter;
    return t;
  }

  /* ---------------------------------------------------------------- MFD drawing */
  const PAL_MODERN = { bg: '#0a111e', panel: '#14203a', fg: '#f2f5fa', dim: '#7f8da6', ok: '#35e08a', warn: '#ffc233', bad: '#ff4b4b', blue: '#4fa3ff', line: '#2a3a5c' };
  /* more screen looks: amber monochrome (Z 2 / BB 36000 era), light LCD (Alstom 2200 / TRAXX displays are white-grounded), TGV DMI (black, blue-white) */
  const PAL_AMBER = { bg: '#0b0905', panel: '#1d1608', fg: '#ffd27a', dim: '#a07c36', ok: '#ffcf5a', warn: '#ffb02e', bad: '#ff6a3d', blue: '#ffcf5a', line: '#5a4310' };
  const PAL_LIGHT = { bg: '#e9ecef', panel: '#c9d0d7', fg: '#10151b', dim: '#5c6772', ok: '#168a47', warn: '#b87500', bad: '#c9261c', blue: '#1c5fb8', line: '#9aa6b0' };
  const PAL_TGV = { bg: '#04070c', panel: '#0b1a2c', fg: '#e8f1ff', dim: '#6f87a8', ok: '#3df08f', warn: '#ffc233', bad: '#ff4b4b', blue: '#4fd0ff', line: '#1f3a5c' };

  const PALS = { modern: PAL_MODERN, amber: PAL_AMBER, light: PAL_LIGHT, tgv: PAL_TGV };

  function fitText(ctx, text, maxW, size, weight) {
    let s = size;
    ctx.font = weight + ' ' + s + 'px ' + FONT;
    while (ctx.measureText(text).width > maxW && s > 12) { s -= 2; ctx.font = weight + ' ' + s + 'px ' + FONT; }
  }

  function drawSignal(ctx, cx, top, aspect, pal, lampR) {
    const gap = lampR * 2.5;
    roundRect(ctx, cx - lampR * 1.4, top - lampR * 0.7, lampR * 2.8, gap * 3 - lampR * 0.2, lampR * 0.8);
    ctx.fillStyle = '#05080e'; ctx.fill();
    ctx.strokeStyle = pal.line; ctx.lineWidth = 3; ctx.stroke();
    const cols = { red: '#ff3b3b', yellow: '#ffc933', green: '#35e08a' };
    SIGNAL_ORDER.forEach((name, i) => {
      const cy = top + lampR + i * gap;
      ctx.beginPath(); ctx.arc(cx, cy, lampR, 0, Math.PI * 2);
      const lit = name === aspect;
      ctx.fillStyle = lit ? cols[name] : '#1a2030';
      if (lit) { ctx.shadowColor = cols[name]; ctx.shadowBlur = 18; }
      ctx.fill(); ctx.shadowBlur = 0;
    });
  }

  function drawPowerBar(ctx, x, y, w, h, brake01, power01, pal) {
    ctx.fillStyle = '#0d1424'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    const mid = x + w / 2;
    ctx.fillStyle = pal.bad; ctx.fillRect(mid - (w / 2 - 4) * brake01, y + 4, (w / 2 - 4) * brake01, h - 8);
    ctx.fillStyle = pal.ok; ctx.fillRect(mid, y + 4, (w / 2 - 4) * power01, h - 8);
    ctx.fillStyle = pal.fg; ctx.fillRect(mid - 1.5, y - 3, 3, h + 6);
  }

  /* The two displays of every cab. Nothing is shown twice: the speed, the limit and the signal are only on the first one. */
  const CAM_H = 276;
  function drawDrive(ctx, v, pal) {   // round speedometer, limit, signal
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 460, 320);
    const cx = 158, cy = 166, R = 144, step = v.maxKmh > 200 ? 50 : v.maxKmh > 80 ? 20 : 10, top = Math.ceil(v.maxKmh / step) * step;
    const at = (kmh) => (-225 + 270 * clamp(kmh / top, 0, 1)) * DEG, ring = (from, to, color) => { ctx.beginPath(); ctx.arc(cx, cy, R - 6, at(from), at(to)); ctx.strokeStyle = color; ctx.stroke(); };
    const tick = (kmh, r0, r1, w, color) => { const a = at(kmh); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke(); };
    ctx.lineCap = 'butt'; ctx.lineWidth = 12; ring(0, top, pal.panel); if (v.limit > 0) ring(0, v.limit, pal.line);
    if (v.speed > 0) ring(0, v.speed, v.over ? pal.bad : pal.ok);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = pal.dim; ctx.font = '600 20px ' + FONT;
    for (let k = 0; k <= top; k += step / 2) {
      const major = k % step === 0; tick(k, R - 16, R - (major ? 32 : 24), major ? 4 : 2, pal.fg);
      if (major && (top / step < 9 || k % (step * 2) === 0)) ctx.fillText(String(k), cx + Math.cos(at(k)) * (R - 49), cy + Math.sin(at(k)) * (R - 49));
    }
    if (v.limit > 0) tick(v.limit, R + 2, R - 24, 8, pal.bad);
    tick(v.speed, 66, R - 20, 7, pal.fg);
    ctx.beginPath(); ctx.arc(cx, cy, 68, 0, Math.PI * 2); ctx.fillStyle = pal.panel; ctx.fill();
    ctx.fillStyle = v.over ? pal.bad : pal.fg; ctx.font = '700 ' + (v.speed >= 100 ? 74 : 94) + 'px ' + FONT; ctx.fillText(String(v.speed), cx, cy + 3);
    ctx.fillStyle = pal.dim; ctx.font = '600 24px ' + FONT; ctx.fillText('km/h', cx, cy + 110);
    ctx.beginPath(); ctx.arc(388, 78, 52, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 12; ctx.strokeStyle = '#e0261f'; ctx.stroke();
    ctx.fillStyle = '#10131a'; ctx.font = '700 ' + (v.limit >= 100 ? 46 : 56) + 'px ' + FONT; ctx.fillText(v.limit > 0 ? String(v.limit) : '--', 388, 81);
    drawSignal(ctx, 388, 168, v.aspect, pal, 20);
  }
  function drawTrain(ctx, v, pal) {   // the door cameras while the doors are open, else the train with its doors and the pull / brake bar
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 640, 320);
    if (v.cams) {
      ctx.drawImage(v.cams.canvas, 0, 0, 640, CAM_H);
      ctx.fillStyle = pal.bg; ctx.fillRect(317, 0, 6, CAM_H);
      if (v.cams.tile >= 0) { ctx.lineWidth = 10; ctx.strokeStyle = '#ffb02e'; ctx.strokeRect(v.cams.tile * 320 + 5, 5, 310, CAM_H - 10); }
      ctx.fillStyle = v.cams.alert ? pal.warn : pal.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      fitText(ctx, v.cams.text, 604, 34, '700'); ctx.fillText(v.cams.text, 18, 300);
      return;
    }
    const door = v.doorPhase === 'closed' ? pal.dim : pal.warn;
    ctx.strokeStyle = pal.fg; ctx.lineWidth = 4; roundRect(ctx, 40, 62, 560, 100, 18); ctx.stroke();
    ctx.fillStyle = pal.line; for (let i = 0; i < 4; i++) ctx.fillRect(66 + i * 132 + 66, 82, 46, 32);
    ctx.fillStyle = door; for (let i = 0; i < 4; i++) for (const d of [0, 23]) ctx.fillRect(68 + i * 132 + d, 78, 20, 80);
    if (v.doorPhase !== 'closed' && v.doorSide) { const s = v.doorSide === 'left' ? -1 : 1, x = 320 + s * 306; ctx.beginPath(); ctx.moveTo(x + s * 10, 112); ctx.lineTo(x - s * 8, 98); ctx.lineTo(x - s * 8, 126); ctx.closePath(); ctx.fill(); }
    drawPowerBar(ctx, 40, 232, 440, 34, v.brake01, v.power01, pal);
    ctx.fillStyle = v.notch < 0 ? pal.warn : v.notch > 0 ? pal.ok : pal.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 54px ' + FONT; ctx.fillText(notchLabel(v.notch), 546, 251);
  }
  const DISPLAYS = { drive: { w: 460, h: 320, draw: drawDrive, limit: [388, 78], signal: [388, 218] }, train: { w: 640, h: 320, draw: drawTrain } };

  /* ---------------------------------------------------------------- gate plate (notch labels) */
  function notchLabel(n) { return n === NOTCH_EB ? 'EB' : n < 0 ? 'B' + (-n) : n === 0 ? '0' : 'P' + n; }

  TS.cabKit = {
    DEG, LEVER_MIN, LEVER_MAX, NOTCH_EB, FONT, HOVER_TINT, HOVER_EMISSIVE, SIGNAL_ORDER, PALS,
    clamp, num, pick, colorize, colorizeV, mergeGeos, roundRect, makeCanvas, canvasTexture,
    DISPLAYS, CAM_ASPECT: DISPLAYS.train.w / CAM_H, notchLabel,
  };
})();
