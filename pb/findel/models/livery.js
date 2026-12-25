/* One painted atlas per aircraft type and airline (2048 x 1024 units). The aircraft is painted the way a livery designer draws it: as a side view
 * in metres (fuselage and fin in one picture), once for the left side and once more for the right so the titles read correctly on both. */
import { Fuselage, doorSpans, cockpitPanes } from './plane-body.js';
import { AIRLINE_ART } from './livery-art.js';
import { TYPES } from './types.js';

export const W = 2048, H = 1024;
const NAC = [2, 2, 516, 246], WING_LET = [540, 2, 196, 196], LET_IN = [744, 2, 196, 196], STAB = [2, 256, 516, 124], WHITE = [960, 16, 64, 64], WU = [0, 890, 1020, 130], WL = [1028, 890, 1018, 130];

export function makeAtlas(spec) {
  const f = new Fuselage(spec), L = f.L, S = Math.min(2036 / (L + .4), 234 / (f.top - f.bottom), 384 / (spec.fin.top - f.top + .3));
  const yl = 638 + f.bottom * S, yr = 880 + f.bottom * S, uv = (px, py) => [px / W, 1 - py / H], into = ([x, y, w, h]) => (u, v) => uv(x + 1.5 + u * (w - 3), y + 1.5 + v * (h - 3));
  return {
    f, S, yl, yr, white: uv(WHITE[0] + 32, WHITE[1] + 32),
    side: (X, Y, side) => (side < 0 || Y > f.top + .02 ? uv(4 + (X + .2) * S, yl - Y * S) : uv(2044 - (X + .2) * S, yr - Y * S)),
    nacelle: into(NAC), wingUp: into(WU), wingLow: into(WL), letOut: into(WING_LET), letIn: into(LET_IN), stab: into(STAB),
  };
}

export const FONTS = { round: '"Avenir Next Rounded","Arial Rounded MT Bold","Avenir Next","Trebuchet MS",sans-serif', clean: '"Avenir Next","Futura","Century Gothic","Trebuchet MS",sans-serif', heavy: '"Avenir Next Heavy","Arial Black","Avenir Next",Impact,sans-serif', serif: '"Didot","Bodoni 72","Playfair Display",Georgia,serif', script: '"Snell Roundhand","Brush Script MT","Segoe Script",cursive' };

/* Text in metres, cap height cap, first letter at X on the left side; reads correctly on both sides. */
export function lettering(c, side, text, { X, Y, cap, font = 'clean', weight = 700, color, max, italic = false, alpha = 1, stroke }) {
  c.save(); c.font = `${italic ? 'italic ' : ''}${weight} 100px ${FONTS[font]}`; c.textBaseline = 'alphabetic';
  const raw = c.measureText(text).width, k = Math.min(cap / 71, max ? max / raw : 9), width = raw * k;
  c.translate(side < 0 ? X : X + width, Y - k * 35); c.scale(side < 0 ? k : -k, -k); c.globalAlpha = alpha;
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 9; c.lineJoin = 'round'; c.strokeText(text, 0, 0); }
  c.fillStyle = color; c.fillText(text, 0, 0); c.restore(); return width;
}

/* fn draws in a unit circle with y down, like any canvas drawing */
export function emblemAt(c, X, Y, r, fn, tilt = 0) { c.save(); c.translate(X, Y); c.rotate(tilt); c.scale(r, -r); fn(c); c.restore(); }

/* Yellow-red rescue helicopter livery (used by default on heli unless a special seasonal livery is requested) */
function paintHeliRescue(c, g, side) {
  const L = g.L, m = g.main;
  c.fillStyle = '#ffd21a'; c.fillRect(-1, g.bot - 1, L + 3, 24);
  /* bold red lower belly and swept rescue stripe along the tail boom */
  c.fillStyle = '#d9261c';
  c.beginPath(); c.moveTo(-1, g.bot - 1); c.lineTo(-1, -m * .24); c.quadraticCurveTo(L * .22, -m * .34, L * .52, -m * .32);
  c.quadraticCurveTo(L * .64, -m * .24, L * .78, m * .04); c.lineTo(L + 2, m * .08); c.lineTo(L + 2, g.bot - 1); c.closePath(); c.fill();
  /* crisp white accent pinstripe above the red belly */
  c.strokeStyle = '#ffffff'; c.lineWidth = .09;
  c.beginPath(); c.moveTo(0, -m * .24); c.quadraticCurveTo(L * .22, -m * .34, L * .52, -m * .32); c.quadraticCurveTo(L * .64, -m * .24, L * .78, m * .04); c.lineTo(L + 1, m * .08); c.stroke();
  /* high-visibility red chevrons along the tail boom */
  c.fillStyle = '#d9261c';
  for (let i = 0; i < 3; i++) { const x = L * (.66 + i * .075); c.beginPath(); c.moveTo(x, m * .04); c.lineTo(x + .42, m * .04); c.lineTo(x + .75, m * .65); c.lineTo(x + .33, m * .65); c.closePath(); c.fill(); }
  /* white disc with a red heart (never a red cross: that emblem is protected by law) and universal 112 */
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(4.7, -.34, .32, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#d9261c'; c.beginPath(); c.moveTo(4.7, -.54); c.bezierCurveTo(4.36, -.33, 4.46, -.12, 4.6, -.14); c.quadraticCurveTo(4.67, -.15, 4.7, -.23); c.quadraticCurveTo(4.73, -.15, 4.8, -.14); c.bezierCurveTo(4.94, -.12, 5.04, -.33, 4.7, -.54); c.fill();
  lettering(c, side, '112', { X: 6.15, Y: .12, cap: .52, font: 'heavy', weight: 900, color: '#d9261c', stroke: '#ffffff' });
  lettering(c, side, 'LX-H12', { X: 9.2, Y: .18, cap: .26, font: 'clean', weight: 700, color: '#1b1f26' });
}
function paintHeliFin(c, g) {
  const f = g.fin; c.fillStyle = '#d9261c'; c.fillRect(-1, g.bot - 1, g.L + 4, 24);
  c.fillStyle = '#ffd21a'; c.beginPath(); c.moveTo(f.X - 1, g.main * .6); c.lineTo(g.L + 3, g.main * .6); c.lineTo(g.L + 3, g.main + f.rise * .44); c.lineTo(f.X - 1, g.main + f.rise * .18); c.closePath(); c.fill();
  c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(f.X - 1, g.main + f.rise * .44); c.lineTo(g.L + 3, g.main + f.rise * .72); c.lineTo(g.L + 3, g.main + f.rise * .58); c.lineTo(f.X - 1, g.main + f.rise * .32); c.closePath(); c.fill();
}

/* Historic polished-metal bare-aluminum livery for oldie, keeping the airline's accent cheatline and emblem */
function paintOldieMetal(c, g, side, art) {
  const L = g.L, m = g.main, arch = g.spec.body.arch || 0, cyAt = (X) => (arch ? Math.sin(Math.PI * Math.max(0, Math.min(1, X / L))) ** 1.3 * arch - arch * .28 : 0);
  const grad = c.createLinearGradient(0, g.bot, 0, g.top);
  grad.addColorStop(0, '#78828c'); grad.addColorStop(.26, '#a5aeb8'); grad.addColorStop(.44, '#6d7885');
  grad.addColorStop(.52, '#dfe6ec'); grad.addColorStop(.72, '#c8d2dc'); grad.addColorStop(1, '#f2f6fa');
  c.fillStyle = grad; c.fillRect(-1, g.bot - 1, L + 3, 24);
  /* subtle brushed aluminum panel bands */
  c.fillStyle = 'rgba(255,255,255,.1)';
  for (let X = 4; X < L - 3; X += 2.8) if (Math.round(X) % 2) c.fillRect(X, g.bot, 1.35, g.top - g.bot);
  /* matte anti-glare strip ahead of windscreen */
  c.fillStyle = '#252b27'; c.beginPath(); c.moveTo(0, -.12 + cyAt(0)); c.lineTo(1.75, .72 + cyAt(1.75)); c.lineTo(1.75, 1.08 + cyAt(1.75)); c.lineTo(0, .35 + cyAt(0)); c.closePath(); c.fill();
  /* classic 1950s spear cheatline along the window belt in the airline's colour */
  const accent = art.engine?.color || '#146c3a', trim = art.engine?.band || '#d9a93f';
  const belt = (dy, h, col) => {
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i <= 28; i++) { const X = lerp(.4, L - .6, i / 28), y = g.windowY + cyAt(X) + dy + h / 2 * (i < 2 ? .25 : 1); if (i) c.lineTo(X, y); else c.moveTo(X, y); }
    for (let i = 28; i >= 0; i--) { const X = lerp(.4, L - .6, i / 28), y = g.windowY + cyAt(X) + dy - h / 2 * (i < 2 ? .25 : 1); c.lineTo(X, y); }
    c.closePath(); c.fill();
  };
  belt(0, .62, accent); belt(.37, .1, trim); belt(-.37, .1, trim);
  /* vintage airline title above the cheatline */
  lettering(c, side, art.reg, { X: L * .73, Y: cyAt(L * .73) + .38, cap: .38, font: 'clean', weight: 700, color: '#1b222c' });
  const titleMap = { gutland: 'GUTLAND AIR', eislek: 'EISLEK WINGS', minett: 'MINETT AIR', musel: 'MUSEL AIRWAYS', kueb: 'KUEB AIR', nordpol: 'NORDPOL', sonn: 'SONNEFLIGGER', grouss: 'GROUSS AIR' };
  const label = Object.entries(AIRLINE_ART).find(([, v]) => v === art)?.[0];
  lettering(c, side, titleMap[label] || 'CLASSIC AIR', { X: 8.6, Y: g.windowY + cyAt(12) + .84, cap: .46, max: L * .34, font: 'serif', weight: 700, color: accent });
}
function paintOldieFin(c, g, art) {
  const f = g.fin, grad = c.createLinearGradient(0, g.main, 0, f.top);
  grad.addColorStop(0, '#c8d2dc'); grad.addColorStop(.5, '#e8eef3'); grad.addColorStop(1, '#bcc7d2');
  c.fillStyle = grad; c.fillRect(-1, g.main - 2, g.L + 4, 20);
  const accent = art.engine?.color || '#146c3a', trim = art.engine?.band || '#d9a93f';
  c.fillStyle = accent; c.fillRect(f.X - 4, g.main + f.rise * .62, g.L - f.X + 8, f.rise * .22);
  c.fillStyle = trim; c.fillRect(f.X - 4, g.main + f.rise * .54, g.L - f.X + 8, f.rise * .06);
  const Y = g.main + f.rise * .38; emblemAt(c, f.mid(Y), Y, f.rise * .22, (k) => art.emblem(k));
}
const lerp = (a, b, t) => a + (b - a) * t;

export function paintLivery(canvas, type, airline, scale) {
  const spec = TYPES[type], a = makeAtlas(spec), isSpecial = typeof airline === 'string' && airline.startsWith('special-');
  const art = AIRLINE_ART[airline] || AIRLINE_ART.gutland, { f, S } = a, c = canvas.getContext('2d');
  const heliRescue = !!(spec.heli && !isSpecial), oldieMetal = !!(spec.metal && !isSpecial);
  canvas.width = W * scale; canvas.height = H * scale;
  c.setTransform(scale, 0, 0, scale, 0, 0); c.fillStyle = heliRescue ? '#ffd21a' : oldieMetal ? '#cfd7df' : art.base; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fff'; c.fillRect(WHITE[0] - 12, WHITE[1] - 12, 88, 88);
  const fin = spec.fin, y0 = spec.heli ? spec.body.h * .12 : spec.body.h * .3, lead = (Y) => fin.X + fin.sweep * (Y - y0), chordAt = (Y) => fin.chord + (fin.tip - fin.chord) * (Y - y0) / (fin.top - y0);
  const g = { spec, L: f.L, h: spec.body.h, top: f.top, bot: f.bottom, main: spec.body.h / 2, cargo: !!(spec.cargo || art.cargo), big: f.L > 50, fin: { ...fin, y0, lead, chordAt, mid: (Y) => lead(Y) + chordAt(Y) * .52, rise: fin.top - f.half(Math.min(f.L, fin.X + 2)).top }, tail: f.L - f.tailLen, windowY: spec.windows?.y ?? spec.body.h * .1, upper: !!spec.upperDeck };
  for (const side of [-1, 1]) {
    c.save(); c.beginPath();
    if (side < 0) { c.rect(0, 402, W, 240); c.rect(1200, 0, W - 1200, 402); } else c.rect(0, 644, W, 240);
    c.clip();
    if (side < 0) c.transform(S, 0, 0, -S, 4 + .2 * S, a.yl); else c.transform(-S, 0, 0, -S, 2044 - .2 * S, a.yr);
    if (heliRescue) { paintHeliRescue(c, g, side); if (side < 0) { c.save(); finClip(c, g); paintHeliFin(c, g); c.restore(); } }
    else if (oldieMetal) { paintOldieMetal(c, g, side, art); if (side < 0) { c.save(); finClip(c, g); paintOldieFin(c, g, art); c.restore(); } }
    else { art.body(c, g, side); if (side < 0) { c.save(); finClip(c, g); art.fin(c, g); c.restore(); } art.titles(c, g, side); }
    details(c, g, f, side, art, heliRescue || oldieMetal); c.restore();
  }
  const nacArt = oldieMetal ? { ...art, engine: { color: '#ced6de', band: art.engine.color } } : heliRescue ? { ...art, engine: { color: '#ffd21a', band: '#d9261c' } } : art;
  rect(c, NAC, (w, h) => nacellePaint(c, w, h, nacArt)); rect(c, WING_LET, (w, h) => art.winglet(c, w, h)); rect(c, LET_IN, (w, h) => art.winglet(c, w, h));
  rect(c, WU, (w, h) => wingPaint(c, w, h, spec, true, oldieMetal)); rect(c, WL, (w, h) => wingPaint(c, w, h, spec, false, oldieMetal)); rect(c, STAB, (w, h) => stabPaint(c, w, h, oldieMetal ? { stab: '#cfd7df' } : heliRescue ? { stab: '#d9261c' } : art));
}

function finClip(c, g) { const { top, lead, chordAt, dorsal } = g.fin, y0 = g.main + .06; c.beginPath(); c.moveTo(lead(y0) - dorsal - 6, y0); c.lineTo(lead(top) - 3.5, top + 1); c.lineTo(lead(top) + chordAt(top) + 3, top + 1); c.lineTo(g.L + 3, y0); c.closePath(); c.clip(); }
function rect(c, [x, y, w, h], fn) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); fn(w, h); c.restore(); }

function nacellePaint(c, w, h, art) {
  const e = art.engine; c.fillStyle = e.color; c.fillRect(0, 0, w, h);
  if (e.band) { c.fillStyle = e.band; c.fillRect(0, h * .74, w, h * .26); }
  const metal = c.createLinearGradient(0, 0, 0, h * .09); metal.addColorStop(0, '#c3c8cc'); metal.addColorStop(1, '#a4abb1'); c.fillStyle = metal; c.fillRect(0, 0, w, h * .075);
  c.strokeStyle = 'rgba(20,25,35,.35)'; c.lineWidth = 1.4;
  for (const y of [.075, .42, .7]) line(c, 0, h * y, w, h * y); for (const x of [.03, .5, .97]) line(c, w * x, h * .08, w * x, h);
  for (const [u, s] of [[.25, -1], [.75, 1]]) { c.save(); c.translate(w * u, h * .3); c.transform(0, s, s, 0, 0, 0); c.scale(h * .15, h * .15 * w / h * .62); art.emblem(c, e.emblem); c.restore(); }
}
function line(c, x0, y0, x1, y1) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }

function wingPaint(c, w, h, spec, up, metal = false) {
  const base = c.createLinearGradient(0, 0, 0, h);
  if (metal) { base.addColorStop(0, '#e3e8ed'); base.addColorStop(.5, '#cdd5dd'); base.addColorStop(1, '#b5c0ca'); }
  else { base.addColorStop(0, up ? '#c5cbd0' : '#c0c6cb'); base.addColorStop(.5, up ? '#d3d8dc' : '#cbd0d4'); base.addColorStop(1, up ? '#c2c8cd' : '#b9bfc4'); }
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  c.fillStyle = metal ? '#f5f8fa' : '#eceff1'; c.fillRect(0, 0, w, h * .055); c.fillStyle = 'rgba(60,70,80,.4)'; c.fillRect(0, h * .125, w, 1.2);
  const tip = spec.wing.stations.at(-1)[0], end = tip + (spec.winglet ? spec.winglet.h * 1.32 : 0), at = (z) => z / end * w;
  c.strokeStyle = 'rgba(50,60,72,.3)'; c.lineWidth = 1.1;
  for (let i = 1; i < 15; i++) line(c, w * i / 15, h * .13, w * i / 15, h * .7); line(c, 0, h * .4, w, h * .4); line(c, 0, h * .56, w, h * .56);
  const surfaces = [...spec.wing.flap, ...(spec.wing.aileron ? [spec.wing.aileron] : [])];
  for (const [a, b, k] of surfaces) { c.strokeStyle = 'rgba(30,38,48,.62)'; c.lineWidth = 1.7; c.strokeRect(at(a), h * k, at(b) - at(a), h * (1 - k) + 4); }
  if (up && spec.wing.flap.length > 1) { /* spoiler panels and the walkway outline */
    c.lineWidth = 1.1; c.strokeStyle = 'rgba(40,48,58,.5)'; const [a, , k] = spec.wing.flap[1], b = spec.wing.flap[1][1]; for (let i = 0; i < 5; i++) c.strokeRect(at(a + (b - a) * i / 5) + 2, h * (k - .13), at((b - a) / 5) - 4, h * .12);
    c.setLineDash([7, 5]); c.strokeStyle = 'rgba(25,30,38,.55)'; c.lineWidth = 1.5; line(c, at(spec.body.w * .6), h * .2, w * .9, h * .2); line(c, at(spec.body.w * .6), h * .58, w * .9, h * .58); c.setLineDash([]);
  } else if (!up) for (let i = 1; i < 13; i++) { c.fillStyle = 'rgba(45,52,60,.32)'; c.beginPath(); c.ellipse(w * (.16 + i * .062), h * .3, 5, 6, 0, 0, 7); c.fill(); }
}

function stabPaint(c, w, h, art) {
  c.fillStyle = art.stab || '#e3e6e8'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(240,243,245,.85)'; c.fillRect(0, 0, w, h * .07);
  c.strokeStyle = 'rgba(30,38,48,.4)'; c.lineWidth = 1.2; line(c, 0, h * .69, w, h * .69); for (let i = 1; i < 6; i++) line(c, w * i / 6, h * .08, w * i / 6, h * .69);
}

/* Everything that is the same on every airline: joints, doors, window row, cockpit frame, registration */
function details(c, g, f, side, art, skipReg = false) {
  const { spec } = g, d = spec.doors, px = 1 / makeScale(spec, f), ink = 'rgba(28,34,46,.34)', m = g.main;
  c.lineWidth = 1.1 * px; c.strokeStyle = 'rgba(40,48,60,.16)';
  for (let X = f.noseLen * .9; X < g.tail + f.tailLen * .75; X += g.big ? 5.4 : 3.1) line(c, X, g.bot, X, g.top); for (const Y of [m * .62, -m * .34]) line(c, f.noseLen * .8, Y, g.tail, Y);
  c.lineWidth = 1.6 * px; c.strokeStyle = 'rgba(40,48,60,.3)'; c.beginPath(); c.ellipse(spec.body.h * .1, -spec.body.h * .12, spec.body.h * .2, spec.body.h * .46, 0, -1.3, 1.3); c.stroke();
  const door = (X, Y, w, h, line2 = ink) => { const r = Math.min(w, h) * .2; c.strokeStyle = line2; c.lineWidth = 2 * px; c.beginPath(); c.roundRect(X - w / 2, Y, w, h, r); c.stroke(); };
  const ring = art.darkDoors ? 'rgba(255,255,255,.65)' : 'rgba(28,34,46,.5)';
  for (const X of [d.front, d.rear]) if (X != null && !(X === d.rear && g.cargo)) {
    door(X, d.sill, d.w, d.h, ring);
    c.fillStyle = 'rgba(20,26,36,.84)'; c.beginPath();
    if (spec.heli) c.roundRect(X - .44, .18 - .25, .88, .5, .1); else c.ellipse(X, d.sill + d.h * .66, .09, .13, 0, 0, 7);
    c.fill();
  }
  if (spec.size === 'S') { if (d.hold) door(d.hold, spec.heli ? -.55 : d.sill, spec.heli ? .75 : 1.1, spec.heli ? .85 : 1.35, ring); } else if (side > 0) for (const X of [d.hold, d.holdRear]) door(X, -m * .86, g.big ? 2.7 : 1.8, m * .58);
  if (d.cargo && side < 0) { const q = d.cargo; door((q.X0 + q.X1) / 2, q.y0, q.X1 - q.X0, q.y1 - q.y0, ring); }
  if (d.noseX) { c.lineWidth = 2.4 * px; c.strokeStyle = ink; line(c, 4.2, g.bot, 4.2, 3.6); }
  const w = spec.windows, gaps = doorSpans(spec), rows = !w ? [] : g.cargo ? (w.upper ? [{ ...w, ...w.upper }] : []) : [w, ...(w.upper ? [{ ...w, ...w.upper }] : [])];
  c.fillStyle = 'rgba(30,38,52,.86)';
  for (const r of rows) for (let X = r.from; X <= r.to; X += r.pitch) if (!(r === w && gaps.some(([a, b]) => X > a && X < b))) {
    const dy = f.arch ? Math.sin(Math.PI * Math.max(0, Math.min(1, X / f.L))) ** 1.3 * f.arch - f.arch * .28 : 0;
    c.beginPath(); if (r.round) c.arc(X, r.y + dy, w.w / 2, 0, Math.PI * 2); else c.roundRect(X - w.w / 2, r.y + dy - w.h / 2, w.w, w.h, w.w * .42); c.fill();
  }
  c.fillStyle = art.mask || 'rgba(26,30,38,.9)';
  const panes = cockpitPanes(spec); c.lineJoin = 'round'; c.lineWidth = .05 * spec.body.h ** .5; c.strokeStyle = c.fillStyle;
  for (const p of panes) { c.beginPath(); p.forEach(([X, Y], i) => { const y = Y === 'top' ? f.crownY(X) - .01 : Y; if (i) c.lineTo(X, y); else c.moveTo(X, y); }); c.closePath(); c.fill(); c.stroke(); }
  if (!skipReg) lettering(c, side, art.reg, { X: g.tail + f.tailLen * .1, Y: g.big ? .35 : .1, cap: g.big ? .5 : .32, color: art.regColor || '#1d2430', weight: 600 });
  c.fillStyle = 'rgba(40,46,56,.5)'; for (const X of [spec.body.h * .62, spec.body.h * .8]) { c.beginPath(); c.arc(X, -m * .32, .06, 0, 7); c.fill(); }
}
const makeScale = (spec, f) => Math.min(2036 / (f.L + .4), 234 / (f.top - f.bottom), 384 / (spec.fin.top - f.top + .3));

/* Cabin windows at night: a small glow map per type, shared by all airlines */
export function paintGlow(canvas, type, cargo) {
  const spec = TYPES[type], a = makeAtlas(spec), c = canvas.getContext('2d'), k = .5; canvas.width = W * k; canvas.height = H * k;
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H); const w = spec.windows; if (!w) return;
  for (const r of [...(cargo ? [] : [w]), ...(w.upper ? [{ ...w, ...w.upper }] : [])]) for (let X = r.from, i = 0; X <= r.to; X += r.pitch, i++) for (const side of [-1, 1]) {
    const dy = a.f.arch ? Math.sin(Math.PI * Math.max(0, Math.min(1, X / a.f.L))) ** 1.3 * a.f.arch - a.f.arch * .28 : 0;
    const [u, v] = a.side(X, r.y + dy, side), q = (i * 7 + side) % 9; c.fillStyle = q === 3 ? '#2a1d0c' : q === 5 ? '#7a5a2c' : '#ffd994'; c.fillRect((u * W - w.w * a.S / 2) * k, ((1 - v) * H - w.h * a.S / 2) * k, w.w * a.S * k, w.h * a.S * k);
  }
  if (spec.heli) for (const side of [-1, 1]) {
    const [u, v] = a.side(spec.doors.front, .18, side); c.fillStyle = '#ffd994';
    c.fillRect((u * W - .44 * a.S) * k, ((1 - v) * H - .25 * a.S) * k, .88 * a.S * k, .5 * a.S * k);
  }
}
