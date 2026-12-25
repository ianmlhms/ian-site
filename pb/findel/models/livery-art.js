/* The eight invented airlines, plus seasonal special liveries ('special-1'..'special-3'). Everything is drawn in metres on the side view: X from the nose back, Y up from the fuselage centre line. */
import { lettering, emblemAt } from './livery.js';
import { SPECIAL_LIVERIES } from './livery-special.js';

const TAU = Math.PI * 2;
const full = (c, g, color) => { c.fillStyle = color; c.fillRect(-1, g.bot - 1, g.L + 3, 40); };
const poly = (c, pts, color) => { c.fillStyle = color; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const vgrad = (c, y0, y1, stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, col]) => g.addColorStop(t, col)); return g; };
const hgrad = (c, x0, x1, stops) => { const g = c.createLinearGradient(x0, 0, x1, 0); stops.forEach(([t, col]) => g.addColorStop(t, col)); return g; };
/* everything behind and below a line that starts at the belly at X0 and climbs over the crown at X1 */
const sweep = (c, g, X0, X1, color, bulge = .35) => { c.fillStyle = color; c.beginPath(); c.moveTo(X0, g.bot - .5); c.bezierCurveTo(X0 + (X1 - X0) * .55, g.bot + (g.main - g.bot) * bulge * .3, X1 - (X1 - X0) * .25, g.main * .2, X1, g.main + .4); c.lineTo(X1 + (g.fin.top - g.main) * .95, g.fin.top + 2); c.lineTo(g.L + 6, g.fin.top + 2); c.lineTo(g.L + 6, g.bot - .5); c.closePath(); c.fill(); };
const belly = (c, g, color, Y = -.62) => { c.fillStyle = color; c.beginPath(); c.moveTo(-1, g.bot - 1); c.lineTo(-1, g.main * -.9); c.quadraticCurveTo(g.L * .12, g.main * Y, g.L * .3, g.main * Y); c.lineTo(g.L + 2, g.main * Y); c.lineTo(g.L + 2, g.bot - 1); c.closePath(); c.fill(); };
/* passenger planes: titles above the window row; freighters have the whole side */
const titleBox = (g, extra = {}) => { const q = g.spec.doors.cargo, X = Math.max(g.spec.doors.front + g.spec.doors.w + g.L * .025, q && q.X1 < g.L / 2 ? q.X1 + .9 : 0), row = g.windowY + g.h * .07; return g.cargo ? { X, Y: g.main * (g.upper ? .1 : .2), cap: g.main * .6, max: g.L * .25, ...extra } : { X, Y: row + (g.main * .9 - row) * .5, cap: (g.main - row) * .56, max: g.L * .3, ...extra }; };
const finAt = (g, k) => { const Y = g.main + (g.fin.top - g.main) * k; return [g.fin.mid(Y), Y]; };
const ellipse = (c, x, y, rx, ry, a = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, TAU); c.fill(); };

/* emblems: unit circle, y down */
const EMBLEM = {
  leaf(c, col = '#fff', vein = '#146c3a') {
    c.fillStyle = col; c.beginPath(); c.moveTo(-.72, .72); c.bezierCurveTo(-1.05, -.2, -.35, -.95, .88, -.9); c.bezierCurveTo(.98, .3, .25, 1.02, -.72, .72); c.fill();
    c.strokeStyle = vein; c.lineCap = 'round'; c.lineWidth = .085; c.beginPath(); c.moveTo(-.95, .95); c.quadraticCurveTo(-.1, .15, .66, -.68); c.stroke(); c.lineWidth = .06;
    for (const [x, y, a, b, d, e] of [[-.42, .43, -.62, .1, -.6, -.12], [-.12, .1, -.22, -.3, -.14, -.52], [.2, -.22, .16, -.5, .3, -.72], [-.36, .38, -.02, .5, .16, .52], [-.04, .04, .32, .14, .5, .1], [.28, -.3, .52, -.24, .74, -.3]]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(a, b, d, e); c.stroke(); }
  },
  flake(c, col = '#fff') {
    c.strokeStyle = col; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) { c.save(); c.rotate(i * Math.PI / 3); c.lineWidth = .11; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -.95); c.stroke(); c.lineWidth = .085; for (const [y, l] of [[-.36, .24], [-.62, .27]]) { c.beginPath(); c.moveTo(-l, y - l * .75); c.lineTo(0, y); c.lineTo(l, y - l * .75); c.stroke(); } c.restore(); }
    c.fillStyle = col; c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(Math.sin(i * Math.PI / 3 + .52) * .2, Math.cos(i * Math.PI / 3 + .52) * .2); c.fill();
  },
  hammers(c, col = '#fff') {
    for (const s of [1, -1]) { c.save(); c.scale(s, 1); c.rotate(.72); c.fillStyle = col; c.beginPath(); c.roundRect(-.07, -.62, .14, 1.55, .06); c.fill(); c.beginPath(); if (s > 0) { c.roundRect(-.42, -.9, .84, .34, .05); } else { c.moveTo(-.46, -.6); c.quadraticCurveTo(-.2, -.95, .3, -.92); c.lineTo(.3, -.6); c.closePath(); } c.fill(); c.restore(); }
  },
  grapes(c, col = '#e4bb5a', dark = '#7b1e3a') {
    c.fillStyle = col; const rows = [4, 5, 4, 3, 2, 1]; rows.forEach((n, r) => { for (let i = 0; i < n; i++) { ellipse(c, (i - (n - 1) / 2) * .3, -.28 + r * .245, .158, .158); } });
    c.strokeStyle = col; c.lineWidth = .08; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -.42); c.quadraticCurveTo(.02, -.75, .22, -.98); c.stroke();
    c.beginPath(); c.moveTo(.02, -.5); c.bezierCurveTo(-.2, -1.02, -.72, -1.05, -.92, -.74); c.bezierCurveTo(-.78, -.7, -.74, -.6, -.78, -.48); c.bezierCurveTo(-.5, -.52, -.3, -.32, .02, -.5); c.fill();
    c.fillStyle = dark; c.globalAlpha = .28; rows.forEach((n, r) => { for (let i = 0; i < n; i++) ellipse(c, (i - (n - 1) / 2) * .3 + .04, -.24 + r * .245, .085, .085); }); c.globalAlpha = 1;
  },
  /* raven in flight, looking forward (left) */
  raven(c, col = '#15151a', eye = '#ffc914') {
    c.fillStyle = col; c.beginPath(); c.moveTo(-1, -.02); c.lineTo(-.7, -.2); c.bezierCurveTo(-.62, -.36, -.4, -.38, -.28, -.26); c.bezierCurveTo(-.12, -.62, .18, -.92, .72, -1);
    for (const [x, y] of [[.6, -.82], [.88, -.76], [.68, -.62], [.94, -.5], [.68, -.42], [.9, -.24], [.58, -.2]]) c.lineTo(x, y);
    c.bezierCurveTo(.5, -.08, .42, .02, .4, .08); for (const [x, y] of [[1, .34], [.84, .4], [.98, .55], [.74, .54], [.8, .7], [.5, .52]]) c.lineTo(x, y);
    c.bezierCurveTo(.1, .42, -.3, .3, -.52, .06); c.lineTo(-.72, -.02); c.closePath(); c.fill(); c.fillStyle = eye; ellipse(c, -.56, -.17, .045, .045);
  },
  star(c, col = '#fff', shade = '#bfe4f4') {
    for (const [r, n, off] of [[.52, 4, Math.PI / 4], [1, 4, 0]]) for (let i = 0; i < n; i++) { const a = off + i * TAU / n; for (const s of [1, -1]) { c.fillStyle = s > 0 ? col : shade; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); c.lineTo(Math.sin(a + s * Math.PI / 4) * .23, -Math.cos(a + s * Math.PI / 4) * .23); c.closePath(); c.fill(); } }
  },
  sun(c, col = '#ffd23e', ray = '#fff3c4') {
    c.fillStyle = ray; for (let i = 0; i < 12; i++) { c.save(); c.rotate(i * TAU / 12); c.beginPath(); c.moveTo(-.13, -.6); c.quadraticCurveTo(.02, -.8, .06, -1); c.quadraticCurveTo(.16, -.8, .15, -.6); c.fill(); c.restore(); } c.fillStyle = col; ellipse(c, 0, 0, .54, .54);
  },
  chevrons(c, col = '#fff', two = '#c8a6f0') { [[-.78, col], [-.14, two], [.5, '#8d5fd0']].forEach(([x, k]) => { c.fillStyle = k; c.beginPath(); c.moveTo(x + .5, -.9); c.lineTo(x + .92, -.9); c.lineTo(x + .22, 0); c.lineTo(x + .92, .9); c.lineTo(x + .5, .9); c.lineTo(x - .2, 0); c.closePath(); c.fill(); }); },
};
const winglet = (base, emblem, r = .3, y = .4) => (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.save(); c.translate(w * .5, h * y); c.scale(w * r, h * r * .8); emblem(c); c.restore(); };

function pine(c, x, y, h, col, snow) {
  const w = h * .42; for (let i = 0; i < 4; i++) { const b = y + h * i * .21, k = 1 - i * .22; poly(c, [[x - w * k * .5, b], [x + w * k * .5, b], [x, b + h * .4]], col); if (snow) poly(c, [[x - w * k * .17, b + h * .26], [x + w * k * .17, b + h * .26], [x, b + h * .4]], snow); }
}
function feather(c, x, y, len, wid, ang, col, edge) {
  c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-len * .3, wid, -len * .8, wid * .9, -len, 0); c.bezierCurveTo(-len * .75, -wid * .6, -len * .3, -wid * .7, 0, 0); c.fill();
  c.strokeStyle = edge; c.lineWidth = wid * .09; c.stroke(); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-len * .5, wid * .12, -len * .93, 0); c.stroke(); c.restore();
}

export const AIRLINE_ART = {
  gutland: {
    base: '#fbfbf7', reg: 'LX-GUT', regColor: '#fff', stab: '#146c3a', emblem: (c) => EMBLEM.leaf(c), engine: { color: '#146c3a', band: '#8cc63f' }, winglet: winglet('#146c3a', (c) => EMBLEM.leaf(c)),
    body(c, g) { full(c, g, '#fbfbf7'); belly(c, g, '#dfe4df', -.74); const a = g.L; for (const [p, q, col] of [[.4, .71, '#cfe39a'], [.46, .745, '#8cc63f'], [.52, .775, '#3fa34d'], [.585, .81, '#146c3a']]) sweep(c, g, a * p, a * q, col); },
    fin(c, g) { full(c, g, '#146c3a'); const f = g.fin, r = f.rise; for (const [k, col] of [[.34, '#3fa34d'], [.2, '#8cc63f'], [.08, '#cfe39a']]) { c.fillStyle = col; c.beginPath(); c.moveTo(f.X - 6, g.main - 1); c.lineTo(f.X - 6, g.main + r * k * .4); c.bezierCurveTo(f.X + 1, g.main + r * k * 1.5, f.X + f.chord * .7, g.main + r * k * .1, g.L + 3, g.main + r * k); c.lineTo(g.L + 3, g.main - 1); c.fill(); } const [X, Y] = finAt(g, .6); emblemAt(c, X, Y, r * .27, (k) => EMBLEM.leaf(k)); },
    titles(c, g, s) { lettering(c, s, 'Gutland Air', { ...titleBox(g), font: 'round', weight: 700, color: '#146c3a' }); },
  },
  eislek: {
    base: '#f8fbfe', reg: 'LX-OES', regColor: '#dce9f7', stab: '#17356e', emblem: (c) => EMBLEM.flake(c), engine: { color: '#17356e', band: '#f3f8fd' }, winglet: winglet('#17356e', (c) => EMBLEM.flake(c), .34),
    body(c, g) {
      full(c, g, '#f8fbfe'); belly(c, g, '#d5e0ec', -.76); const L = g.L, base = g.bot;
      c.fillStyle = '#b9cfe6'; for (let i = 0; i < 26; i++) { const t = i / 26, x = L * (.4 + t * .42); pine(c, x, base, (g.main - base) * (.35 + t * .95) * (.85 + (i * 7 % 5) * .06), '#a9c4e0'); }
      sweep(c, g, L * .6, L * .77, '#17356e', .1); for (let i = 0; i < 24; i++) { const t = i / 24, x = L * (.47 + t * .34); pine(c, x, base - .2, (g.main - base) * (.3 + t * 1.12) * (.82 + (i * 5 % 7) * .05), '#17356e', t > .1 ? '#f2f8ff' : null); }
      sweep(c, g, L * .66, L * .785, '#17356e', .1);
    },
    fin(c, g) { const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#17356e'], [1, '#0d2350']])); const [X, Y] = finAt(g, .56); emblemAt(c, X, Y, f.rise * .3, (k) => EMBLEM.flake(k)); for (const [a, b, r] of [[-.9, .3, .05], [.85, .2, .065], [.72, .84, .045], [-.35, .1, .04], [.2, .93, .05]]) { c.fillStyle = 'rgba(255,255,255,.85)'; const [x, y] = finAt(g, b); ellipse(c, x + a * f.chord * .36, y, f.rise * r * .32, f.rise * r * .32); } },
    titles(c, g, s) { lettering(c, s, 'Éislek Wings', { ...titleBox(g), font: 'clean', weight: 800, color: '#17356e' }); },
  },
  minett: {
    base: '#fbf5ee', reg: 'LX-MIN', regColor: '#fff0e2', stab: '#8c2f1e', emblem: (c) => EMBLEM.hammers(c, '#fff4e6'), engine: { color: '#b5482f', band: '#7d2a1c' }, winglet: winglet('#b5482f', (c) => EMBLEM.hammers(c, '#fff4e6'), .3),
    strata(c, g, X0) { const cols = ['#f3c39a', '#e58f5c', '#cf5f36', '#b5482f', '#94351f', '#74271a'], slope = 1.05, step = g.L * .052; cols.forEach((col, i) => { const X = X0 + i * step; c.fillStyle = col; c.beginPath(); c.moveTo(X, g.bot - .5); for (let j = 0; j <= 60; j++) { const y = g.bot + j * (g.fin.top + 1 - g.bot) / 60; c.lineTo(X + (y - g.bot) * slope + Math.sin(y * 1.7 / g.main + i * 1.9) * g.main * .13 + Math.sin(y * 4.1 / g.main + i) * g.main * .04, y); } c.lineTo(g.L + 30, g.fin.top + 1); c.lineTo(g.L + 30, g.bot - .5); c.fill(); c.strokeStyle = 'rgba(70,20,10,.22)'; c.lineWidth = g.main * .025; c.stroke(); }); },
    body(c, g) { full(c, g, '#fbf5ee'); belly(c, g, '#e3d6c9', -.74); this.strata(c, g, g.L * .47); },
    fin(c, g) { this.strata(c, g, g.L * .47); const [X, Y] = finAt(g, .58); emblemAt(c, X, Y, g.fin.rise * .29, (k) => EMBLEM.hammers(k, '#fff4e6')); },
    titles(c, g, s) { lettering(c, s, 'MINETT JET', { ...titleBox(g), font: 'heavy', weight: 900, italic: true, color: '#a63d26' }); },
  },
  musel: {
    base: '#fbf6ea', reg: 'LX-MUS', regColor: '#e4bb5a', stab: '#7b1e3a', emblem: (c) => EMBLEM.grapes(c), engine: { color: '#7b1e3a', band: '#e4bb5a' }, winglet: winglet('#7b1e3a', (c) => EMBLEM.grapes(c), .32, .46),
    body(c, g) {
      full(c, g, '#fbf6ea'); const m = g.main, L = g.L, wave = (d, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(-1, g.bot - 1); c.lineTo(-1, -m * .72 + d); c.bezierCurveTo(L * .2, -m * .2 + d, L * .3, -m * .95 + d, L * .5, -m * .62 + d); c.bezierCurveTo(L * .64, -m * .38 + d, L * .7, m * .1 + d, L * .8, m * 1.15 + d * 2); c.lineTo(L * .86, g.fin.top + 2); c.lineTo(L + 4, g.fin.top + 2); c.lineTo(L + 4, g.bot - 1); c.fill(); };
      wave(m * .2, '#f0dca6'); wave(m * .13, '#d9a93f'); wave(0, '#7b1e3a');
      c.strokeStyle = '#d9a93f'; c.lineCap = 'round'; c.lineWidth = m * .045; const x0 = L * .74, y0 = -m * .1; c.beginPath(); c.moveTo(L * .56, -m * .72); c.bezierCurveTo(L * .64, -m * .7, L * .68, -m * .1, x0, y0); c.bezierCurveTo(L * .79, m * .1, L * .8, m * .5, L * .85, m * .55); c.stroke();
      for (const [x, y, r, a] of [[.63, -.52, .28, .5], [.69, -.2, .3, -.6], [.745, -.02, .3, .7], [.79, .34, .26, -.4]]) { c.save(); c.translate(L * x, m * y); c.rotate(a); c.fillStyle = '#d9a93f'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(m * r * .6, m * r, m * r * 1.6, m * r * .1); c.quadraticCurveTo(m * r * .6, -m * r * .5, 0, 0); c.fill(); c.lineWidth = m * .025; c.beginPath(); c.arc(-m * r * .4, m * r * .45, m * r * .28, 0, 4.6); c.stroke(); c.restore(); }
    },
    fin(c, g) { const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#7b1e3a'], [1, '#5c122a']])); const lead = f.lead; c.strokeStyle = '#d9a93f'; c.lineWidth = f.rise * .045; c.beginPath(); c.moveTo(lead(g.main) + f.chord * .13, g.main); c.lineTo(lead(f.top) + f.chord * .12, f.top + 1); c.stroke(); const [X, Y] = finAt(g, .53); emblemAt(c, X + f.chord * .06, Y, f.rise * .32, (k) => EMBLEM.grapes(k)); },
    titles(c, g, s) { lettering(c, s, 'Musel Airways', { ...titleBox(g), font: 'serif', weight: 700, color: '#7b1e3a' }); },
  },
  kueb: {
    cargo: true, base: '#ffc914', reg: 'LX-KUB', regColor: '#ffc914', stab: '#17171c', emblem: (c) => EMBLEM.raven(c), engine: { color: '#ffc914', band: '#17171c' }, winglet: winglet('#17171c', (c) => EMBLEM.raven(c, '#ffc914', '#17171c'), .34),
    body(c, g) {
      full(c, g, '#ffc914'); belly(c, g, '#e2a800', -.78); const L = g.L, m = g.main; sweep(c, g, L * .62, L * .77, '#17171c', .1);
      for (let row = 3; row >= 0; row--) for (let i = 0; i < 9; i++) { const t = i / 8, y = g.bot + (m * 1.12 - g.bot) * t, x = L * (.665 + row * .045 + t * .1); feather(c, x + L * .07, y + m * .1, L * (.17 - t * .035), m * .3, .2 - t * .32, row % 2 ? '#24242b' : '#17171c', '#4b4b57'); }
    },
    fin(c, g) { const f = g.fin; full(c, g, '#17171c'); for (let i = 0; i < 7; i++) feather(c, f.X + f.chord * (.35 + i * .15), g.main + f.rise * (.02 + i * .02), f.chord * .55, f.rise * .1, -.5, i % 2 ? '#24242b' : '#1c1c22', '#4b4b57'); const [X, Y] = finAt(g, .58); c.fillStyle = '#ffc914'; ellipse(c, X, Y, f.rise * .3, f.rise * .3); emblemAt(c, X, Y, f.rise * .27, (k) => EMBLEM.raven(k, '#17171c')); },
    titles(c, g, s) { const b = titleBox(g); lettering(c, s, 'KUEB', { ...b, cap: g.main * .78, max: g.L * .2, font: 'heavy', weight: 900, color: '#17171c' }); lettering(c, s, 'CARGO', { ...b, X: b.X + g.L * .004, Y: b.Y - g.main * .66, cap: g.main * .26, font: 'clean', weight: 700, color: '#17171c' }); },
  },
  nordpol: {
    base: '#f5fbfe', reg: 'LX-NOR', regColor: '#0b4f74', stab: '#5db7de', emblem: (c) => EMBLEM.star(c), engine: { color: '#2f95c6', band: '#e9f7fd' }, winglet: winglet('#2f95c6', (c) => EMBLEM.star(c), .36),
    ice(c, g, X0, slope) { /* faceted ice: triangles from a jittered grid, denser blue towards the tail */
      const n = 26, s = (g.L - X0 + 4) / n, m = 14, sy = (g.fin.top + 2 - g.bot) / m, h = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return v - Math.floor(v); }, P = (i, j) => [X0 + (i + h(i, j) * .7) * s, g.bot - .6 + (j + h(j, i + 9) * .6) * sy], cols = ['#dff3fb', '#c3e8f7', '#a2daf0', '#7fcbe9', '#5db7de', '#3fa3d1', '#2f95c6', '#1f7fb0'];
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const k of [0, 1]) { const t = [P(i + k, j + k), P(i + 1, j), P(i, j + 1)], cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3, d = (cx - X0 - (cy - g.bot) * slope) / (g.L - X0) + (h(i + k, j * 3 + k) - .5) * .3; if (d < 0) continue; poly(c, t, cols[Math.min(7, Math.floor(d * 9))]); }
    },
    body(c, g) { full(c, g, '#f5fbfe'); belly(c, g, '#cfe6f1', -.74); this.ice(c, g, g.L * .46, .9); },
    fin(c, g) { const f = g.fin; full(c, g, '#2f95c6'); this.ice(c, g, g.L * .5, .3); c.fillStyle = vgrad(c, g.main, f.top, [[0, 'rgba(11,79,116,0)'], [1, 'rgba(11,79,116,.75)']]); c.fillRect(0, g.main, g.L + 3, 30); const [X, Y] = finAt(g, .57); emblemAt(c, X, Y, f.rise * .34, (k) => EMBLEM.star(k)); },
    titles(c, g, s) { lettering(c, s, 'nordpol', { ...titleBox(g), font: 'round', weight: 700, color: '#0f6c9c' }); },
  },
  sonn: {
    base: '#fffaf0', reg: 'LX-SON', regColor: '#fff', stab: '#f28a1e', emblem: (c) => EMBLEM.sun(c), engine: { color: '#f28a1e', band: '#ffd23e' }, winglet: winglet('#f2572b', (c) => EMBLEM.sun(c), .36),
    rays(c, g, dim) { const [sx, sy] = this.centre(g), R = g.L; for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, b = a + TAU / 72; poly(c, [[sx, sy], [sx + Math.cos(a) * R, sy + Math.sin(a) * R], [sx + Math.cos(b) * R, sy + Math.sin(b) * R]], dim); } },
    centre(g) { return [g.fin.mid(g.main + g.fin.rise * .42), g.main + g.fin.rise * .42]; },
    body(c, g) {
      full(c, g, '#fffaf0'); const L = g.L, m = g.main; for (const [p, q, col] of [[.42, .67, '#ffe48a'], [.48, .71, '#ffd23e'], [.54, .75, '#f9ac26'], [.61, .79, '#f28a1e']]) sweep(c, g, L * p, L * q, col, .8);
      c.save(); c.beginPath(); c.moveTo(L * .61, g.bot - 1); c.bezierCurveTo(L * .7, g.bot, L * .745, m * .2, L * .79, m + .4); c.lineTo(L + 4, m + .4); c.lineTo(L + 4, g.bot - 1); c.clip(); this.rays(c, g, 'rgba(242,87,43,.55)'); c.restore();
      c.fillStyle = '#18b3b8'; c.beginPath(); c.moveTo(-1, g.bot - 1); c.lineTo(-1, -m * .86); const n = 11; for (let i = 0; i < n; i++) { const x = L * i / n, w = L / n; c.quadraticCurveTo(x + w * .5, -m * (.86 - (i % 2 ? .22 : -.02)) + m * .1, x + w, -m * .8); } c.lineTo(L, g.bot - 1); c.fill();
    },
    fin(c, g) { full(c, g, hgrad(c, g.fin.X, g.L, [[0, '#f28a1e'], [1, '#ef5a2a']])); this.rays(c, g, 'rgba(226,58,40,.6)'); const [X, Y] = this.centre(g), r = g.fin.rise; for (const [k, col] of [[.37, '#f9ac26'], [.3, '#ffd23e'], [.22, '#fff3c4']]) { c.fillStyle = col; ellipse(c, X, Y, r * k, r * k); } },
    titles(c, g, s) { lettering(c, s, 'Sonnefligger', { ...titleBox(g), font: 'round', weight: 700, color: '#ef6a1f' }); },
  },
  grouss: {
    cargo: true, darkDoors: true, base: '#4b2391', reg: 'LX-GRO', regColor: '#fff', stab: '#4b2391', emblem: (c) => EMBLEM.chevrons(c), engine: { color: '#4b2391', band: '#c8a6f0' }, winglet: winglet('#8d5fd0', (c) => EMBLEM.chevrons(c, '#fff', '#e5d5fa'), .32),
    chev(c, g, X, w, col) { const m = (g.main + g.bot) / 2 + g.main * .1, r = g.main * 1.4; c.fillStyle = col; c.beginPath(); c.moveTo(X + r, m + r); c.lineTo(X + r + w, m + r); c.lineTo(X + w, m); c.lineTo(X + r + w, m - r); c.lineTo(X + r, m - r); c.lineTo(X, m); c.fill(); },
    body(c, g) { full(c, g, '#4b2391'); belly(c, g, '#371670', -.7); const L = g.L; for (const [x, w, col] of [[.47, .035, '#6d42b8'], [.53, .045, '#8d5fd0'], [.6, .055, '#c8a6f0'], [.685, .065, '#f1e8fc']]) this.chev(c, g, L * x, L * w, col); },
    fin(c, g) { const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#4b2391'], [1, '#33126b']])); const [X, Y] = finAt(g, .56); emblemAt(c, X, Y, f.rise * .33, (k) => EMBLEM.chevrons(k)); },
    titles(c, g, s) { const b = titleBox(g); lettering(c, s, 'GROUSS', { ...b, cap: g.main * .72, max: g.L * .24, font: 'heavy', weight: 900, color: '#fff' }); lettering(c, s, 'FRACHT', { ...b, X: b.X + g.L * .004, Y: b.Y - g.main * .64, cap: g.main * .28, font: 'clean', weight: 700, color: '#c8a6f0' }); },
  },
  ...SPECIAL_LIVERIES,
};
