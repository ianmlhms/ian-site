/* Seasonal special liveries (football, Christmas, space), selectable via airline id 'special-1' .. 'special-3'.
 * Drawn in metres on the same side-view coordinate system as livery-art.js. */
import { lettering, emblemAt } from './livery.js';

const TAU = Math.PI * 2;
const full = (c, g, color) => { c.fillStyle = color; c.fillRect(-1, g.bot - 1, g.L + 3, 40); };
const vgrad = (c, y0, y1, stops) => { const gr = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, col]) => gr.addColorStop(t, col)); return gr; };
const hgrad = (c, x0, x1, stops) => { const gr = c.createLinearGradient(x0, 0, x1, 0); stops.forEach(([t, col]) => gr.addColorStop(t, col)); return gr; };
const sweep = (c, g, X0, X1, color, bulge = .35) => {
  c.fillStyle = color; c.beginPath(); c.moveTo(X0, g.bot - .5);
  c.bezierCurveTo(X0 + (X1 - X0) * .55, g.bot + (g.main - g.bot) * bulge * .3, X1 - (X1 - X0) * .25, g.main * .2, X1, g.main + .4);
  c.lineTo(X1 + (g.fin.top - g.main) * .95, g.fin.top + 2); c.lineTo(g.L + 6, g.fin.top + 2); c.lineTo(g.L + 6, g.bot - .5); c.closePath(); c.fill();
};
const finAt = (g, k) => { const Y = g.main + (g.fin.top - g.main) * k; return [g.fin.mid(Y), Y]; };
const titleBox = (g, extra = {}) => {
  if (g.spec.heli) return { X: 6.1, Y: .24, cap: .36, max: 3.4, ...extra };
  const q = g.spec.doors.cargo, X = Math.max(g.spec.doors.front + g.spec.doors.w + g.L * .025, q && q.X1 < g.L / 2 ? q.X1 + .9 : 0);
  const arch = g.spec.body.arch ? g.spec.body.arch * .45 : 0, row = g.windowY + arch + g.h * .07;
  return g.cargo ? { X, Y: g.main * (g.upper ? .1 : .2), cap: g.main * .56, max: g.L * .26, ...extra } : { X, Y: row + (g.main * .9 + arch - row) * .5, cap: (g.main + arch - row) * .56, max: g.L * .3, ...extra };
};
const winglet = (base, emblem, r = .34, y = .45) => (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h); c.save(); c.translate(w * .5, h * y); c.scale(w * r, h * r * .85); emblem(c); c.restore();
};

/* Classic black-and-white football in a unit circle */
function drawBall(c) {
  c.fillStyle = '#f8faf8'; c.beginPath(); c.arc(0, 0, .95, 0, TAU); c.fill();
  c.strokeStyle = '#1d2228'; c.lineWidth = .06; c.stroke();
  const pent = (cx, cy, r, rot = 0) => {
    c.beginPath(); for (let i = 0; i < 5; i++) { const a = rot + i * TAU / 5 - Math.PI / 2; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.closePath(); c.fill();
  };
  c.fillStyle = '#1b2026'; pent(0, 0, .34);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 - Math.PI / 2, x = Math.cos(a) * .8, y = Math.sin(a) * .8;
    c.beginPath(); c.moveTo(Math.cos(a) * .32, Math.sin(a) * .32); c.lineTo(x, y); c.stroke();
    pent(Math.cos(a) * .96, Math.sin(a) * .96, .3, a + Math.PI / 5);
  }
}

/* Festive Christmas tree with golden star and ornaments in a unit circle */
function drawTree(c) {
  c.fillStyle = '#784824'; c.fillRect(-.14, .62, .28, .3);
  c.fillStyle = '#1a7a3f';
  for (const [y0, y1, w] of [[.66, .1, .78], [.24, -.28, .62], [-.14, -.68, .44]]) {
    c.beginPath(); c.moveTo(-w, y0); c.lineTo(w, y0); c.lineTo(0, y1); c.closePath(); c.fill();
  }
  drawStar(c, 0, -.76, .24, '#ffd747');
  for (const [x, y, col] of [[-.26, .42, '#e6332a'], [.22, .34, '#ffd747'], [-.14, .04, '#5ec8ff'], [.2, -.02, '#e6332a'], [0, -.32, '#ffd747'], [.38, .52, '#ffffff']]) {
    c.fillStyle = col; c.beginPath(); c.arc(x, y, .085, 0, TAU); c.fill();
  }
}

function drawStar(c, x, y, r, col = '#ffe985') {
  c.fillStyle = col; c.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * .42 : r; const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; if (i) c.lineTo(px, py); else c.moveTo(px, py); }
  c.closePath(); c.fill();
}

/* Ringed planet + little rocket emblem in a unit circle */
function drawSpaceEmblem(c) {
  c.strokeStyle = '#ffd15c'; c.lineWidth = .11; c.beginPath(); c.ellipse(0, 0, .96, .3, -.32, 0, TAU); c.stroke();
  c.fillStyle = '#3dc8e8'; c.beginPath(); c.arc(0, 0, .5, 0, TAU); c.fill();
  c.fillStyle = '#2489b8'; c.beginPath(); c.arc(.12, .1, .42, 0, TAU); c.fill();
  /* front arc of ring over the planet */
  c.strokeStyle = '#ffe58f'; c.lineWidth = .11; c.beginPath(); c.ellipse(0, 0, .96, .3, -.32, 0, Math.PI); c.stroke();
  drawStar(c, -.68, -.58, .18, '#fff7cc'); drawStar(c, .62, -.64, .12, '#9cecff');
}

/* Cute flying rocket in a unit circle (pointing up-right) */
function drawRocket(c) {
  c.save(); c.rotate(.55);
  c.fillStyle = '#ff922b'; c.beginPath(); c.moveTo(-.14, .44); c.lineTo(.14, .44); c.lineTo(0, .94); c.closePath(); c.fill();
  c.fillStyle = '#ffe066'; c.beginPath(); c.moveTo(-.07, .44); c.lineTo(.07, .44); c.lineTo(0, .74); c.closePath(); c.fill();
  c.fillStyle = '#e03131';
  for (const s of [1, -1]) { c.beginPath(); c.moveTo(s * .22, .12); c.lineTo(s * .48, .52); c.lineTo(s * .2, .44); c.closePath(); c.fill(); }
  c.fillStyle = '#f8f9fa'; c.beginPath(); c.moveTo(0, -.88); c.bezierCurveTo(.32, -.45, .3, .1, .22, .46); c.lineTo(-.22, .46); c.bezierCurveTo(-.3, .1, -.32, -.45, 0, -.88); c.closePath(); c.fill();
  c.fillStyle = '#e03131'; c.beginPath(); c.moveTo(0, -.88); c.bezierCurveTo(.16, -.65, .21, -.45, .21, -.36); c.lineTo(-.21, -.36); c.bezierCurveTo(-.21, -.45, -.16, -.65, 0, -.88); c.closePath(); c.fill();
  c.fillStyle = '#3dc8e8'; c.beginPath(); c.arc(0, -.06, .14, 0, TAU); c.fill();
  c.strokeStyle = '#adb5bd'; c.lineWidth = .04; c.stroke();
  c.restore();
}

export const SPECIAL_LIVERIES = {
  /* special-1: Football */
  'special-1': {
    base: '#fbfdf9', reg: 'LX-GOL', regColor: '#ffffff', stab: '#1d8a3e',
    emblem: (c) => drawBall(c),
    engine: { color: '#1d8a3e', band: '#ffd22b' },
    winglet: winglet('#1d8a3e', (c) => drawBall(c), .36),
    body(c, g) {
      full(c, g, '#fbfdf9');
      const L = g.L, m = g.main;
      /* golden speed ribbon leading the green stadium pitch sweep */
      sweep(c, g, L * .42, L * .7, '#ffd22b', .34);
      sweep(c, g, L * .45, L * .73, '#1d8a3e', .32);
      /* mowed stadium pitch stripes & white pitch markings clipped inside the green sweep */
      c.save();
      c.beginPath(); c.moveTo(L * .45, g.bot - .5); c.bezierCurveTo(L * .6, g.bot + (m - g.bot) * .1, L * .66, m * .2, L * .73, m + .4);
      c.lineTo(L + 4, m + .4); c.lineTo(L + 4, g.bot - .5); c.closePath(); c.clip();
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 2 ? '#1d8a3e' : '#2ea64c';
        c.fillRect(L * .44 + i * L * .045, g.bot - 1, L * .045, m * 2.6);
      }
      c.strokeStyle = 'rgba(255,255,255,.88)'; c.lineWidth = Math.max(.08, m * .045);
      c.beginPath(); c.moveTo(L * .48, -m * .58); c.lineTo(L, -m * .58); c.stroke();
      c.beginPath(); c.arc(L * .72, -m * .05, m * .54, 0, TAU); c.stroke();
      c.restore();
      /* lower pitch-green belly */
      c.fillStyle = '#166e30'; c.fillRect(-1, g.bot - 1, L + 3, (m * -.74) - (g.bot - 1));
      /* big football motif on aft fuselage */
      emblemAt(c, L * .72, -m * .05, m * .46, drawBall, -.2);
    },
    fin(c, g) {
      const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#166e30'], [1, '#26a347']]));
      c.strokeStyle = '#ffd22b'; c.lineWidth = f.rise * .06;
      c.beginPath(); c.moveTo(f.lead(g.main) + f.chord * .12, g.main); c.lineTo(f.lead(f.top) + f.chord * .14, f.top + 1); c.stroke();
      const [X, Y] = finAt(g, .56); emblemAt(c, X, Y, f.rise * .33, drawBall, .18);
    },
    titles(c, g, s) { lettering(c, s, 'FUSSBALL', { ...titleBox(g), font: 'heavy', weight: 900, italic: true, color: '#166e30' }); },
  },

  /* special-2: Christmas */
  'special-2': {
    base: '#fffaf5', reg: 'LX-XMS', regColor: '#ffe79e', stab: '#b81d24',
    emblem: (c) => drawTree(c),
    engine: { color: '#b81d24', band: '#ffd452' },
    winglet: winglet('#b81d24', (c) => drawTree(c), .36),
    body(c, g) {
      full(c, g, '#fffaf5');
      const L = g.L, m = g.main;
      /* snowy blue-white belly hills and festive red sweep */
      c.fillStyle = '#d9ecf7'; c.beginPath(); c.moveTo(-1, g.bot - 1); c.lineTo(-1, -m * .68);
      for (let i = 0; i <= 8; i++) c.quadraticCurveTo(L * (i + .5) / 8, -m * (i % 2 ? .52 : .76), L * (i + 1) / 8, -m * .66);
      c.lineTo(L + 2, g.bot - 1); c.closePath(); c.fill();
      sweep(c, g, L * .45, L * .71, '#ffd452', .38);
      sweep(c, g, L * .48, L * .74, '#b81d24', .38);
      /* golden gift ribbon running along the fuselage */
      c.fillStyle = '#ffd452'; c.fillRect(L * .1, -m * .42, L * .9, m * .14);
      c.fillStyle = '#e5a920'; c.fillRect(L * .1, -m * .42, L * .9, m * .035);
      /* twinkling stars and snowflakes across the red rear section */
      for (let i = 0; i < 16; i++) {
        const sx = L * (.54 + ((i * 37) % 100) / 100 * .4), sy = g.bot + .25 + ((i * 53) % 100) / 100 * (m * 1.4);
        drawStar(c, sx, sy, m * (.06 + (i % 3) * .03), i % 2 ? '#ffe999' : '#ffffff');
      }
      /* pine silhouette along the lower tail */
      for (let i = 0; i < 6; i++) emblemAt(c, L * (.56 + i * .065), -m * .48, m * (.22 + (i % 2) * .06), drawTree);
    },
    fin(c, g) {
      const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#b81d24'], [1, '#7e1018']]));
      for (let i = 0; i < 8; i++) {
        const [x, y] = finAt(g, .15 + (i * 29 % 75) / 100);
        drawStar(c, x + ((i % 3) - 1) * f.chord * .28, y, f.rise * .05, '#ffe899');
      }
      const [X, Y] = finAt(g, .56);
      c.fillStyle = 'rgba(255,250,240,.92)'; c.beginPath(); c.arc(X, Y, f.rise * .31, 0, TAU); c.fill();
      emblemAt(c, X, Y, f.rise * .28, drawTree);
    },
    titles(c, g, s) { lettering(c, s, 'CHRËSCHTDAG', { ...titleBox(g), font: 'round', weight: 800, color: '#b81d24' }); },
  },

  /* special-3: Space */
  'special-3': {
    darkDoors: true, base: '#0d1533', reg: 'LX-SPC', regColor: '#9cecff', stab: '#162452',
    emblem: (c) => drawSpaceEmblem(c),
    engine: { color: '#14224d', band: '#3dc8e8' },
    winglet: winglet('#14224d', (c) => drawSpaceEmblem(c), .36),
    body(c, g) {
      const L = g.L, m = g.main;
      full(c, g, hgrad(c, 0, L, [[0, '#101c42'], [.55, '#191b54'], [1, '#2d185c']]));
      /* glowing cosmic nebula bands */
      c.fillStyle = 'rgba(61,200,232,.22)'; c.beginPath(); c.ellipse(L * .62, m * .12, L * .26, m * .65, -.14, 0, TAU); c.fill();
      c.fillStyle = 'rgba(220,90,210,.18)'; c.beginPath(); c.ellipse(L * .78, -m * .22, L * .2, m * .55, .18, 0, TAU); c.fill();
      /* bright cyan orbital swoosh along the side */
      c.strokeStyle = '#3dc8e8'; c.lineWidth = Math.max(.09, m * .06);
      c.beginPath(); c.moveTo(L * .06, -m * .55); c.bezierCurveTo(L * .35, -m * .82, L * .65, -m * .2, L * .96, m * .82); c.stroke();
      c.strokeStyle = '#ffd15c'; c.lineWidth = Math.max(.04, m * .025);
      c.beginPath(); c.moveTo(L * .14, -m * .64); c.bezierCurveTo(L * .42, -m * .88, L * .7, -m * .3, L * .98, m * .64); c.stroke();
      /* deterministic starfield */
      for (let i = 0; i < 42; i++) {
        const sx = L * (((i * 23 + 7) % 97) / 97), sy = g.bot + .15 + (((i * 41 + 13) % 89) / 89) * (g.top - g.bot - .3);
        if (i % 5 === 0) drawStar(c, sx, sy, m * .055, i % 10 === 0 ? '#ffe994' : '#b8f0ff');
        else { c.fillStyle = i % 3 ? 'rgba(255,255,255,.85)' : 'rgba(156,236,255,.8)'; c.beginPath(); c.arc(sx, sy, m * .022, 0, TAU); c.fill(); }
      }
      /* ringed planet and blasting rocket on aft fuselage */
      emblemAt(c, L * .74, -m * .14, m * .46, drawSpaceEmblem);
      emblemAt(c, L * .56, -m * .34, m * .28, drawRocket);
    },
    fin(c, g) {
      const f = g.fin; full(c, g, vgrad(c, g.main, f.top, [[0, '#241757'], [.55, '#131d4a'], [1, '#090e26']]));
      for (let i = 0; i < 14; i++) {
        const [x, y] = finAt(g, .1 + ((i * 19) % 84) / 100);
        c.fillStyle = i % 2 ? '#ffffff' : '#9cecff'; c.beginPath(); c.arc(x + (((i * 7) % 11) - 5) * f.chord * .07, y, f.rise * .018, 0, TAU); c.fill();
      }
      const [X, Y] = finAt(g, .56); emblemAt(c, X, Y, f.rise * .34, drawSpaceEmblem);
    },
    titles(c, g, s) { lettering(c, s, 'WELTRAUM', { ...titleBox(g), font: 'clean', weight: 800, color: '#9cecff' }); },
  },
};

export const SPECIAL_IDS = Object.keys(SPECIAL_LIVERIES);
