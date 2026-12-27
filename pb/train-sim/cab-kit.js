/* Lokféierer: shared helpers of the driver's cabs (TS.cabKit): small maths, merged geometry, canvas drawings of screens and dials.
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
  const PAL_RETRO = { bg: '#040b06', panel: '#0a1c0f', fg: '#9bff9b', dim: '#3f9a45', ok: '#9bff9b', warn: '#ffd24a', bad: '#ff7050', blue: '#9bff9b', line: '#1f5a27' };

  const PALS = { modern: PAL_MODERN, retro: PAL_RETRO, amber: PAL_AMBER, light: PAL_LIGHT, tgv: PAL_TGV };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatDelay(sec) {
    const s = Math.round(Math.abs(sec));
    return (sec < 0 ? '-' : '+') + pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
  }

  function formatDistance(m) {
    if (!(m >= 0)) return '-- m';
    if (m >= 1000) return (m / 1000).toFixed(1) + ' km';
    if (m < 200) return Math.round(m) + ' m';
    return Math.round(m / 10) * 10 + ' m';
  }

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

  function drawDoorIcon(ctx, x, y, w, h, phase, side, pal) {
    const col = phase === 'open' ? pal.warn : phase === 'released' ? pal.warn : pal.ok;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 4;
    roundRect(ctx, x, y, w, h, 5); ctx.stroke();
    const gap = phase === 'open' ? w * 0.34 : phase === 'released' ? w * 0.12 : 0;
    const pw = (w - 8 - gap) / 2;
    ctx.fillRect(x + 4, y + 4, pw, h - 8);
    ctx.fillRect(x + 4 + pw + gap, y + 4, pw, h - 8);
    if (side === 'left' || side === 'right') {
      const dir = side === 'left' ? -1 : 1;
      const ax = x + w / 2 + dir * (w / 2 + 16);
      ctx.beginPath();
      ctx.moveTo(ax + dir * 10, y + h / 2); ctx.lineTo(ax - dir * 8, y + h / 2 - 11); ctx.lineTo(ax - dir * 8, y + h / 2 + 11);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawPowerBar(ctx, x, y, w, h, brake01, power01, pal) {
    ctx.fillStyle = '#0d1424'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    const mid = x + w / 2;
    ctx.fillStyle = pal.bad; ctx.fillRect(mid - (w / 2 - 4) * brake01, y + 4, (w / 2 - 4) * brake01, h - 8);
    ctx.fillStyle = pal.ok; ctx.fillRect(mid, y + 4, (w / 2 - 4) * power01, h - 8);
    ctx.fillStyle = pal.fg; ctx.fillRect(mid - 1.5, y - 3, 3, h + 6);
  }

  function drawMain(ctx, v, pal) {
    ctx.clearRect(0, 0, 512, 320);
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = pal.panel; ctx.fillRect(0, 0, 512, 48);
    ctx.textBaseline = 'alphabetic';
    // clock + delay
    ctx.textAlign = 'left'; ctx.fillStyle = pal.fg; ctx.font = '700 36px ' + FONT;
    ctx.fillText(v.clock, 16, 36);
    ctx.textAlign = 'right';
    const late = v.delay;
    ctx.fillStyle = Math.abs(late) < 60 ? pal.ok : Math.abs(late) < 180 ? pal.warn : pal.bad;
    ctx.font = '700 36px ' + FONT;
    ctx.fillText(formatDelay(late), 496, 36);
    // speed
    ctx.textAlign = 'left'; ctx.fillStyle = v.over ? pal.bad : pal.fg; ctx.font = '700 132px ' + FONT;
    ctx.fillText(String(v.speed), 16, 178);
    ctx.fillStyle = pal.dim; ctx.font = '600 26px ' + FONT; ctx.fillText('km/h', 20, 210);
    // limit sign
    ctx.beginPath(); ctx.arc(320, 118, 54, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = 12; ctx.strokeStyle = '#e0261f'; ctx.stroke();
    ctx.fillStyle = '#10131a'; ctx.textAlign = 'center'; ctx.font = '700 ' + (v.limit >= 100 ? 46 : 54) + 'px ' + FONT;
    ctx.fillText(v.limit > 0 ? String(v.limit) : '--', 320, 136);
    // target
    ctx.beginPath(); ctx.arc(320, 204, 24, 0, Math.PI * 2); ctx.fillStyle = pal.panel; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = pal.blue; ctx.stroke();
    ctx.fillStyle = pal.fg; ctx.font = '700 ' + (v.target >= 100 ? 21 : 25) + 'px ' + FONT;
    ctx.fillText(v.target > 0 ? String(v.target) : '--', 320, 213);
    // signal repeater
    drawSignal(ctx, 448, 62, v.aspect, pal, 19);
    // door icon
    drawDoorIcon(ctx, 396, 206, 58, 34, v.doorPhase, v.doorSide, pal);
    // power / brake
    drawPowerBar(ctx, 16, 232, 330, 22, v.brake01, v.power01, pal);
    // station + distance
    ctx.fillStyle = pal.panel; ctx.fillRect(0, 266, 512, 54);
    ctx.textAlign = 'left'; ctx.fillStyle = pal.fg;
    fitText(ctx, v.station || '--', 290, 36, '700');
    ctx.fillText(v.station || '--', 16, 304);
    ctx.textAlign = 'right'; ctx.fillStyle = pal.warn; ctx.font = '700 40px ' + FONT;
    ctx.fillText(formatDistance(v.dist), 498, 304);
  }

  function drawAux(ctx, v, pal) {
    ctx.clearRect(0, 0, 512, 320);
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 512, 320);
    ctx.textAlign = 'center'; ctx.fillStyle = pal.fg; ctx.font = '700 120px ' + FONT;
    ctx.fillText(v.clock, 256, 120);
    const late = v.delay;
    ctx.fillStyle = Math.abs(late) < 60 ? pal.ok : Math.abs(late) < 180 ? pal.warn : pal.bad;
    ctx.font = '700 72px ' + FONT; ctx.fillText(formatDelay(late), 256, 205);
    drawSignal(ctx, 62, 100, v.aspect, pal, 17);
    drawDoorIcon(ctx, 400, 118, 70, 42, v.doorPhase, v.doorSide, pal);
    ctx.textAlign = 'left'; ctx.fillStyle = pal.fg; fitText(ctx, v.station || '--', 300, 34, '700');
    ctx.fillText(v.station || '--', 16, 302);
    ctx.textAlign = 'right'; ctx.fillStyle = pal.warn; ctx.font = '700 36px ' + FONT;
    ctx.fillText(formatDistance(v.dist), 498, 302);
    drawPowerBar(ctx, 16, 238, 480, 20, v.brake01, v.power01, pal);
  }

  /* A static diagnostics screen (list of subsystems with status lamps): the extra displays of the real desks, drawn once. */
  function drawDiag(ctx, pal, seed) {
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = pal.panel; ctx.fillRect(0, 0, 512, 44);
    ctx.fillStyle = pal.fg; ctx.font = '700 28px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(['TRAIN', 'DIAG', 'ETCS', 'AUX'][seed % 4], 14, 32);
    const rows = 7, rowH = 38;
    for (let i = 0; i < rows; i++) {
      const y = 62 + i * rowH, ok = (i * 5 + seed * 3) % 7 !== 3;
      ctx.fillStyle = pal.line; ctx.fillRect(14, y + 22, 484, 2);
      ctx.fillStyle = pal.dim; ctx.fillRect(14, y + 4, 90 + ((i * 53 + seed * 29) % 170), 14);
      ctx.beginPath(); ctx.arc(470, y + 11, 10, 0, Math.PI * 2); ctx.fillStyle = ok ? pal.ok : pal.warn; ctx.fill();
    }
  }

  /* ---------------------------------------------------------------- speedometer face */
  function dialScale(maxKmh) {
    const major = maxKmh <= 100 ? 10 : maxKmh <= 200 ? 20 : 40;
    const minor = major / 2;
    const scaleMax = Math.ceil(maxKmh / major) * major;
    return { major, minor, scaleMax };
  }

  function dialAngle(scale, kmh) { return (-135 + 270 * clamp(kmh / scale.scaleMax, 0, 1.04)) * DEG; }

  function drawDialFace(canvas, scale, old) {
    const s = canvas.width, c = s / 2, R = c * 0.97, ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fillStyle = old ? '#e9e2c9' : '#0b0d11'; ctx.fill();
    const ink = old ? '#1d1a14' : '#f4f6f8';
    const at = (ang, r) => [c + r * Math.sin(ang), c - r * Math.cos(ang)];
    /* numbers: every major tick that has room; the labels sit on a circle, so on a dense scale (0..360 in steps of 40) neighbours would run together ("160200"):
       take every k-th major until the chord between two labels is wider than the widest label (+ margin) */
    const labelFont = Math.round(s * (scale.scaleMax >= 300 ? 0.095 : 0.11)), labelR = R * 0.6;
    ctx.font = '700 ' + labelFont + 'px ' + FONT;
    const widest = ctx.measureText(String(Math.round(scale.scaleMax))).width;
    const majorAngle = 270 * scale.major / scale.scaleMax * DEG;
    let labelEvery = 1;
    while (labelEvery < 6 && 2 * labelR * Math.sin(majorAngle * labelEvery / 2) < widest * 1.35) labelEvery++;
    for (let v = 0; v <= scale.scaleMax + 0.01; v += scale.minor) {
      const ang = (-135 + 270 * v / scale.scaleMax) * DEG;
      const majorIdx = v / scale.major;
      const isMajor = Math.abs(majorIdx - Math.round(majorIdx)) < 0.01;
      const a = at(ang, R * 0.94), b = at(ang, R * (isMajor ? 0.78 : 0.86));
      ctx.strokeStyle = ink; ctx.lineWidth = s * (isMajor ? 0.018 : 0.01);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      if (isMajor && Math.round(majorIdx) % labelEvery === 0) {
        const p = at(ang, labelR);
        ctx.fillStyle = ink; ctx.font = '700 ' + labelFont + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(Math.round(v)), p[0], p[1]);
      }
    }
    ctx.fillStyle = old ? '#4a3d26' : '#9aa5b3'; ctx.font = '700 ' + Math.round(s * 0.075) + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('km/h', c, c + R * 0.42);
  }

  function drawGaugeAtlas(canvas, old) {
    const ctx = canvas.getContext('2d'), s = canvas.height;
    ctx.clearRect(0, 0, canvas.width, s);
    const faces = [{ max: 10, major: 2, red: 8, unit: 'bar' }, { max: 120, major: 20, red: 100, unit: '°C' }, { max: 30, major: 5, red: 27, unit: 'kV' }, { max: 1000, major: 200, red: 850, unit: 'A' }];
    faces.forEach((f, i) => {
      const c = s / 2, R = c * 0.96, ox = i * s;
      ctx.beginPath(); ctx.arc(ox + c, c, R, 0, Math.PI * 2); ctx.fillStyle = old ? '#e9e2c9' : '#0b0d11'; ctx.fill();
      const ink = old ? '#1d1a14' : '#f4f6f8';
      for (let v = 0; v <= f.max + 0.01; v += f.major / 2) {
        const ang = (-135 + 270 * v / f.max) * DEG, isMajor = Math.abs(v / f.major - Math.round(v / f.major)) < 0.01;
        const a = [ox + c + R * 0.94 * Math.sin(ang), c - R * 0.94 * Math.cos(ang)];
        const b = [ox + c + R * (isMajor ? 0.76 : 0.84) * Math.sin(ang), c - R * (isMajor ? 0.76 : 0.84) * Math.cos(ang)];
        ctx.strokeStyle = v >= f.red ? '#c0281f' : ink; ctx.lineWidth = s * 0.02;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        if (isMajor) {
          ctx.fillStyle = ink; ctx.font = '700 ' + Math.round(s * 0.1) + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round(v)), ox + c + R * 0.58 * Math.sin(ang), c - R * 0.58 * Math.cos(ang));
        }
      }
      ctx.fillStyle = ink; ctx.font = '700 ' + Math.round(s * 0.09) + 'px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText(f.unit, ox + c, c + R * 0.42);
    });
  }

  /* ---------------------------------------------------------------- gate plate (notch labels) */
  function notchLabel(n) { return n === NOTCH_EB ? 'EB' : n < 0 ? 'B' + (-n) : n === 0 ? '0' : 'P' + n; }

  TS.cabKit = {
    DEG, LEVER_MIN, LEVER_MAX, NOTCH_EB, FONT, HOVER_TINT, HOVER_EMISSIVE, SIGNAL_ORDER, PALS,
    clamp, num, pick, colorize, colorizeV, mergeGeos, roundRect, makeCanvas, canvasTexture,
    pad2, formatDelay, formatDistance, fitText, drawSignal, drawDoorIcon, drawPowerBar, drawMain, drawAux, drawDiag,
    dialScale, dialAngle, drawDialFace, drawGaugeAtlas, notchLabel,
  };
})();
