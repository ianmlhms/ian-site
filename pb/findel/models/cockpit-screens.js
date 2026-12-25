/* The living displays: attitude with speed and height tapes, a map with the runway ahead, engines. One canvas, redrawn at most 20 times a second. */
const W = 1024, H = 512;
export const SCREEN = { pfd: [0, 0, 420, 420], map: [424, 0, 380, 420], eng: [808, 0, 216, 420], fma: [0, 424, 804, 88] };
const SKY = '#2f86d6', EARTH = '#8a5a2f', LINE = '#f4f7fa', GREEN = '#46e07c', PINK = '#ff63d8', AMBER = '#ffb52e', CYAN = '#4fd8f0', BACK = '#0b0f14';
const FONT = '"SF Mono","Menlo","Roboto Mono",monospace';

export function createScreens(THREE, engines) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const text = (t, x, y, size, col, align = 'center') => { c.fillStyle = col; c.font = `700 ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y + 1); };
  const line = (x0, y0, x1, y1, col = LINE, w = 3) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  const area = ([x, y, w, h], fn) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.fillStyle = BACK; c.fillRect(0, 0, w, h); fn(w, h); c.restore(); };

  function tape(x, y, w, h, value, step, px, digits, left, bug) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = 'rgba(20,28,38,.82)'; c.fillRect(x, y, w, h); const mid = y + h / 2;
    for (let v = Math.ceil((value - h / 2 / px) / step) * step; v <= value + h / 2 / px; v += step) { if (v < 0) continue; const Y = mid - (v - value) * px; line(left ? x + w - 12 : x, Y, left ? x + w : x + 12, Y, LINE, 2); text(String(v), left ? x + w - 17 : x + 17, Y, 18, LINE, left ? 'right' : 'left'); }
    if (bug !== undefined) { const Y = Math.max(y + 6, Math.min(y + h - 6, mid - (bug - value) * px)); c.fillStyle = PINK; c.beginPath(); const X = left ? x + w : x; const d = left ? -1 : 1; c.moveTo(X, Y); c.lineTo(X + d * 14, Y - 10); c.lineTo(X + d * 14, Y + 10); c.fill(); }
    c.fillStyle = '#000'; c.fillRect(x, mid - 19, w, 38); c.strokeStyle = LINE; c.lineWidth = 2; c.strokeRect(x + 1, mid - 19, w - 2, 38); text(String(Math.max(0, Math.round(value / digits) * digits)), x + w / 2, mid, 25, GREEN); c.restore();
  }

  function pfd(w, h, d) {
    const cx = 206, cy = 206, R = 128, k = 7.2, roll = (d.roll || 0) * Math.PI / 180, pitch = d.pitch || 0;
    c.save(); c.beginPath(); c.roundRect(cx - R, cy - R - 12, R * 2, R * 2 + 24, 26); c.clip(); c.translate(cx, cy); c.rotate(-roll); c.translate(0, pitch * k);
    c.fillStyle = SKY; c.fillRect(-400, -900, 800, 900); c.fillStyle = EARTH; c.fillRect(-400, 0, 800, 900); line(-400, 0, 400, 0, LINE, 3);
    for (let p = -30; p <= 30; p += 2.5) if (p) { const l = p % 10 === 0 ? 48 : p % 5 === 0 ? 28 : 13; line(-l, -p * k, l, -p * k, LINE, 2); if (p % 10 === 0) { text(Math.abs(p), -l - 17, -p * k, 17, LINE); text(Math.abs(p), l + 17, -p * k, 17, LINE); } }
    c.restore(); c.save(); c.translate(cx, cy); for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { c.save(); c.rotate(a * Math.PI / 180); line(0, -R - 2, 0, -R + (a % 30 ? 8 : 14), LINE, 2.5); c.restore(); }
    c.rotate(-roll); c.fillStyle = AMBER; c.beginPath(); c.moveTo(0, -R + 15); c.lineTo(-10, -R + 32); c.lineTo(10, -R + 32); c.fill(); c.restore();
    for (const s of [-1, 1]) { c.fillStyle = '#000'; c.strokeStyle = AMBER; c.lineWidth = 3; c.beginPath(); c.moveTo(cx + s * 38, cy - 4); c.lineTo(cx + s * 96, cy - 4); c.lineTo(cx + s * 96, cy + 5); c.lineTo(cx + s * 47, cy + 5); c.lineTo(cx + s * 47, cy + 18); c.lineTo(cx + s * 38, cy + 18); c.closePath(); c.fill(); c.stroke(); } c.fillStyle = AMBER; c.fillRect(cx - 4, cy - 4, 8, 8);
    tape(2, 56, 72, 300, d.speed || 0, 10, 3.4, 1, true, d.bug ?? 140); tape(340, 56, 78, 300, d.alt || 0, 100, .42, 10, false);
    /* runway guidance: diamonds show where the beam is */
    const dot4 = (vertical) => [-1, -.5, .5, 1].forEach((q) => { c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); c.arc(vertical ? 322 : cx + q * 74, vertical ? cy + q * 74 : 368, 4, 0, 7); c.stroke(); });
    const diamond = (x, y) => { c.fillStyle = PINK; c.beginPath(); c.moveTo(x, y - 11); c.lineTo(x + 9, y); c.lineTo(x, y + 11); c.lineTo(x - 9, y); c.fill(); }, lim = (v) => Math.max(-1.12, Math.min(1.12, v));
    if (d.loc !== undefined) { dot4(false); line(cx, 358, cx, 378, AMBER, 3); diamond(cx + lim(d.loc) * 74, 368); } if (d.gs !== undefined) { dot4(true); line(313, cy, 331, cy, AMBER, 3); diamond(322, cy - lim(d.gs) * 74); }
    const vs = Math.max(-2000, Math.min(2000, d.vs || 0)); text((vs < 0 ? '↓' : '↑') + Math.round(Math.abs(vs) / 50) * 50, 379, 384, 20, vs < -1100 ? AMBER : GREEN); text(String(Math.round(((d.heading || 0) % 360 + 360) % 360)).padStart(3, '0') + '°', cx, 403, 22, LINE); text('KT', 38, 384, 17, CYAN); text('FT', 379, 36, 17, CYAN); if (d.radio !== undefined && d.radio < 760) text(String(Math.max(0, Math.round(d.radio))), cx, 318, 28, d.radio < 60 ? AMBER : GREEN);
  }

  function map(w, h, d) {
    const px = w / 2, py = h - 74, range = Math.max(1500, d.dist ?? 6000), k = (py - 66) / range; c.strokeStyle = 'rgba(200,220,240,.35)'; c.lineWidth = 2; for (const r of [.33, .66, 1]) { c.beginPath(); c.arc(px, py, (py - 50) * r, -Math.PI * .82, -Math.PI * .18); c.stroke(); }
    const off = (d.loc ?? 0) * 70 * Math.min(1, range / 5000), rot = (d.track ?? 0) * Math.PI / 180, end = py - (d.dist ?? 6000) * k; c.save(); c.translate(px, py); c.rotate(-rot); c.translate(-px, -py); c.setLineDash([12, 9]); line(px + off, end, px + off, h + 40, PINK, 3); c.setLineDash([]); c.fillStyle = '#dfe6ec'; const L = Math.max(34, 4000 * k * .4); c.fillRect(px + off - 7, end - L, 14, L); line(px + off, end - L + 5, px + off, end - 4, '#39424c', 2); c.restore();
    c.strokeStyle = AMBER; c.lineWidth = 4; c.beginPath(); c.moveTo(px, py - 20); c.lineTo(px, py + 20); c.moveTo(px - 19, py); c.lineTo(px + 19, py); c.moveTo(px - 8, py + 18); c.lineTo(px + 8, py + 18); c.stroke(); text('RWY ' + (d.runway ?? '24'), 14, 24, 23, GREEN, 'left'); if (d.dist !== undefined) text((Math.max(0, d.dist) / 1000).toFixed(1) + ' km', w - 14, 24, 23, LINE, 'right'); if (d.wind) text(d.wind, 14, h - 22, 19, CYAN, 'left');
  }

  function eng(w, h, d) {
    const n = engines, r = n > 2 ? 34 : 44; text('N1 %', w / 2, 16, 17, CYAN);
    for (let i = 0; i < n; i++) { const x = w * (n === 3 ? [.26, .74, .5][i] : i % 2 ? .74 : .26), y = n > 2 ? (i < 2 ? 62 : 150) : 84, v = Math.max(0, Math.min(1.05, d.n1 ?? .3)), a0 = Math.PI * .75; c.strokeStyle = '#59636e'; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, a0, a0 + Math.PI * 1.35); c.stroke(); c.strokeStyle = v > .97 ? AMBER : GREEN; c.beginPath(); c.arc(x, y, r, a0, a0 + Math.PI * 1.35 * v); c.stroke(); const a = a0 + Math.PI * 1.35 * v; line(x, y, x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4), LINE, 3); text(String(Math.round(v * 100)), x + r * .32, y + r * .72, 21, GREEN); }
    const y0 = 208; line(12, y0, w - 12, y0, '#39424c', 2); text('FLAPS', 14, y0 + 26, 18, CYAN, 'left'); const f = d.flaps ?? 0; c.fillStyle = '#26303a'; c.fillRect(14, y0 + 42, w - 28, 14); c.fillStyle = GREEN; c.fillRect(14, y0 + 42, (w - 28) * f, 14); text('GEAR', 14, y0 + 82, 18, CYAN, 'left'); const g = d.gear ?? 1;
    for (const [x, y] of [[w / 2, y0 + 108], [w * .27, y0 + 146], [w * .73, y0 + 146]]) { c.strokeStyle = g > .98 ? GREEN : g < .02 ? '#59636e' : AMBER; c.fillStyle = g > .98 ? '#154a2a' : '#141a20'; c.lineWidth = 3; c.beginPath(); c.roundRect(x - 34, y - 15, 68, 30, 6); c.fill(); c.stroke(); text(g > .98 ? 'DOWN' : g < .02 ? 'UP' : '···', x, y, 17, c.strokeStyle); }
  }

  let last = -1; const stamp = () => performance.now();
  return { texture: tex, draw(d, force) { const now = stamp(); if (!force && now - last < 50) return; last = now; area(SCREEN.pfd, (w, h) => pfd(w, h, d)); area(SCREEN.map, (w, h) => map(w, h, d)); area(SCREEN.eng, (w, h) => eng(w, h, d)); area(SCREEN.fma, (w, h) => { ['SPD', 'LOC', 'G/S'].forEach((t, i) => { text(t, w * (.17 + i * .33), h * .28, 21, CYAN); text(i === 0 ? String(d.bug ?? 140) : i === 1 ? (Math.abs(d.loc ?? 0) < .25 ? 'OK' : d.loc > 0 ? '→' : '←') : (Math.abs(d.gs ?? 0) < .25 ? 'OK' : d.gs > 0 ? '↑' : '↓'), w * (.17 + i * .33), h * .68, 36, i && Math.abs((i === 1 ? d.loc : d.gs) ?? 0) >= .25 ? AMBER : GREEN); }); }); tex.needsUpdate = true; }, dispose() { tex.dispose(); } };
}
export const screenUv = (name) => { const [x, y, w, h] = SCREEN[name]; return [[x, y + h], [x + w, y + h], [x + w, y], [x, y]].map(([u, v]) => [u / W, 1 - v / H]); };
