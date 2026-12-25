/* Shared pieces of the ground vehicles: decal sheet, wheels, cabs, lamps. Vehicles drive towards +x, origin on the ground in the middle. */
import { rgb, add, sub, cross, norm, mix } from './geo.js';

export const C = { yellow: rgb(0xffc61a), white: rgb(0xf4f5f3), red: rgb(0xd62a1e), blue: rgb(0x1f6fc4), green: rgb(0x2b9c5c), orange: rgb(0xf47a1c), dark: rgb(0x26282c), black: rgb(0x141517), grey: rgb(0x8d949a), light: rgb(0xc9ced2), glass: rgb(0x16222e), rubber: rgb(0x1c1d1f), steel: rgb(0xa9b0b6), lamp: rgb(0xfff6dc), amber: rgb(0xff9a1a), tail: rgb(0xc01818), skin: rgb(0xe0a987) };

/* decal sheet, 1024 x 512: name -> [x, y, w, h] */
const SHEET = { white: [2, 2, 60, 60], hazard: [72, 4, 440, 56], checker: [520, 4, 500, 56], follow: [4, 72, 500, 110], jet: [512, 72, 508, 110], fire: [4, 190, 300, 110], food: [312, 190, 300, 110], ice: [620, 190, 398, 110], grille: [4, 308, 180, 90], bus: [192, 308, 500, 90], arrows: [700, 308, 320, 90], tread: [4, 406, 500, 100], snow: [512, 406, 508, 100] };
export function decalSheet(THREE) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 1024, 512);
  const cell = (name, bg, fn) => { const [x, y, w, h] = SHEET[name]; c.save(); c.beginPath(); c.rect(x - 2, y - 2, w + 4, h + 4); c.clip(); c.translate(x, y); c.fillStyle = bg; c.fillRect(-2, -2, w + 4, h + 4); fn(w, h); c.restore(); };
  const word = (t, x, y, size, col, font = '900') => { c.fillStyle = col; c.font = `${font} ${size}px "Avenir Next","Arial Black",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y); };
  cell('hazard', '#ffc61a', (w, h) => { c.fillStyle = '#17181b'; for (let x = -h; x < w + h; x += 56) { c.beginPath(); c.moveTo(x, h + 2); c.lineTo(x + 28, h + 2); c.lineTo(x + 28 + h, -2); c.lineTo(x + h, -2); c.fill(); } });
  cell('checker', '#ffc61a', (w, h) => { c.fillStyle = '#17181b'; for (let i = 0; i < 18; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) c.fillRect(i * h / 2, j * h / 2, h / 2, h / 2); });
  cell('follow', '#17181b', (w, h) => { word('FOLLOW ME', w / 2, h * .54, 78, '#ffd21f'); });
  cell('jet', '#1f6fc4', (w, h) => { word('JET A-1', w * .57, h * .54, 86, '#fff'); c.fillStyle = '#ffc61a'; c.beginPath(); c.moveTo(64, 14); c.quadraticCurveTo(104, 60, 64, 98); c.quadraticCurveTo(24, 60, 64, 14); c.fill(); });
  cell('fire', '#d62a1e', (w, h) => { word('112', w / 2, h * .54, 100, '#fff'); });
  cell('food', '#ffffff', (w, h) => { c.strokeStyle = c.fillStyle = '#e06a2c'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.arc(w / 2, h / 2, 40, 0, 7); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 22, 0, 7); c.fill(); for (const x of [-92, -78, -64]) { c.beginPath(); c.moveTo(w / 2 + x, 14); c.lineTo(w / 2 + x, 38); c.stroke(); } c.beginPath(); c.moveTo(w / 2 - 78, 40); c.lineTo(w / 2 - 78, 96); c.stroke(); c.beginPath(); c.ellipse(w / 2 + 78, 34, 13, 22, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(w / 2 + 78, 50); c.lineTo(w / 2 + 78, 96); c.stroke(); });
  cell('ice', '#e9f6fd', (w, h) => { word('EIS FORT!', w / 2, h * .54, 68, '#1a78b8'); });
  cell('grille', '#1b1d20', (w, h) => { c.fillStyle = '#6d747b'; for (let i = 0; i < 5; i++) c.fillRect(10, 10 + i * 16, w - 20, 6); });
  cell('bus', '#2b9c5c', (w, h) => { c.fillStyle = '#8fd46a'; c.beginPath(); c.moveTo(0, h); c.bezierCurveTo(w * .3, h * .2, w * .6, h * 1.1, w, h * .1); c.lineTo(w, h); c.fill(); c.fillStyle = '#d9efb0'; c.beginPath(); c.moveTo(0, h); c.bezierCurveTo(w * .35, h * .6, w * .6, h * 1.3, w, h * .55); c.lineTo(w, h); c.fill(); });
  cell('arrows', '#ffc61a', (w, h) => { c.fillStyle = '#17181b'; for (let i = 0; i < 4; i++) { const x = 20 + i * 76; c.beginPath(); c.moveTo(x, 8); c.lineTo(x + 28, 8); c.lineTo(x + 62, h / 2); c.lineTo(x + 28, h - 8); c.lineTo(x, h - 8); c.lineTo(x + 34, h / 2); c.fill(); } });
  cell('tread', '#2a2c30', (w, h) => { c.fillStyle = '#3d4046'; for (let i = 0; i < 25; i++) c.fillRect(i * 20, 0, 8, h); });
  cell('snow', '#ffffff', (w, h) => { c.fillStyle = '#d62a1e'; for (let i = 0; i < 12; i++) if (i % 2) { c.beginPath(); c.moveTo(i * 44, 0); c.lineTo(i * 44 + 44, 0); c.lineTo(i * 44 + 14, h); c.lineTo(i * 44 - 30, h); c.fill(); } });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const uvOf = (name, u, v) => { const [x, y, w, h] = SHEET[name]; return [(x + 1 + u * (w - 2)) / 1024, 1 - (y + 1 + (1 - v) * (h - 2)) / 512]; };
export const WHITE_UV = uvOf('white', .5, .5);

/* picture on a flat quad: a = lower left as you read it, b = lower right, c = upper right, d = upper left; lifted a little off its panel */
export function decal(b, name, [p0, p1, p2, p3], opt = {}) {
  const n = norm(cross(sub(p1, p0), sub(p3, p0))), up = (p) => add(p, n, opt.lift ?? .012);
  b.poly([p0, p1, p2, p3].map(up), { ...opt, uvs: [uvOf(name, 0, 0), uvOf(name, 1, 0), uvOf(name, 1, 1), uvOf(name, 0, 1)] });
}
/* the same picture on both long sides of a body: x from rear to front, z = half width */
export function sideDecals(b, name, x0, x1, y0, y1, z, opt) {
  decal(b, name, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], opt); decal(b, name, [[x1, y0, -z], [x0, y0, -z], [x0, y1, -z], [x1, y1, -z]], opt);
}
export function pane(b, pts, opt = {}) { const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))); b.poly(pts.map((p) => add(p, n, .014)), { color: C.glass, glow: 1, ...opt }); }
export function sidePanes(b, pts, z, opt) { pane(b, pts.map(([x, y]) => [x, y, z]), opt); pane(b, [...pts].reverse().map(([x, y]) => [x, y, -z]), opt); }

export function axle(b, parts, x, r, track, w, { twin = false, parent = 0, hub = C.light } = {}) {
  const part = parts.add('axle' + parts.list.length, [x, r, 0], [0, 0, 1], parent), small = r < .3;
  for (const s of [1, -1]) {
    const z = s * (track / 2 - w / 2), W = twin ? w * 1.7 : w;
    b.lathe([x, r, z], [0, 0, 1], [[-W / 2, r * .62], [-W / 2, r * .9], [-W * .34, r], [W * .34, r], [W / 2, r * .9], [W / 2, r * .62]].slice(small ? 1 : 0, small ? 5 : 6), small ? 9 : 12, { part, color: C.rubber });
    b.lathe([x, r, z + s * W * .5], [0, 0, s], [[-.03, r * .64], [-.05, r * (small ? .8 : .3)], [.01, r * .22], [.012, .005]].slice(small ? 1 : 0), 6, { part, color: hub, out: [0, 0, s] });
  }
  return { part, r };
}

/* lorry cab: x = rear edge, l long, slanted windscreen in front */
export function cab(b, { x, l, w, y0, h, color, rake = .28, low = .42, part = 0, trim = C.dark }) {
  const X = x + l, belt = y0 + h * low, top = y0 + h, z = w / 2;
  b.extrude([[x, y0], [X - .04, y0], [X, y0 + .3], [X, belt], [X - rake, top - .08], [X - rake - .16, top], [x + .06, top], [x, top - .06]], w, { color, bevel: .09, taper: .04, part });
  const wx = (y) => X - rake * (y - belt) / (top - .08 - belt), y1 = belt + .06, y2 = top - .2;
  pane(b, [[wx(y1), y1, z - .14], [wx(y1), y1, -z + .14], [wx(y2), y2, -z + .2], [wx(y2), y2, z - .2]], { part });
  sidePanes(b, [[x + l * .3, y1], [wx(y1) - .16, y1], [wx(y2) - .16, y2], [x + l * .3, y2]], z - .035, { part });
  b.box([.14, .26, w * .98], { at: [X + .02, y0 + .12, 0], bevel: .04, color: trim, part }); decal(b, 'grille', [[X, y0 + .32, w * .3], [X, y0 + .32, -w * .3], [X, belt - .1, -w * .3], [X, belt - .1, w * .3]], { part });
  for (const s of [1, -1]) { b.box([.06, .16, .3], { at: [X + .01, y0 + .42, s * w * .4], bevel: .02, color: C.lamp, glow: .6, part }); b.box([.08, .34, .16], { at: [X - rake * .4, belt + .32, s * (z + .16)], bevel: .03, color: trim, part }); }
}

/* rotating beacon on a roof: amber or blue dome */
export function dome(b, at, color = C.amber, part = 0) { b.lathe(at, [0, 1, 0], [[0, .11], [.1, .11], [.17, .07], [.19, .004]], 7, { color, glow: .8, part }); }

export function railing(b, pts, h, opt = {}) {
  const top = pts.map((p) => add(p, [0, 1, 0], h)), o = { color: C.yellow, ...opt };
  for (let i = 0; i < pts.length; i++) { b.tube(pts[i], top[i], .025, .025, 4, o); if (i) { b.tube(top[i - 1], top[i], .028, .028, 4, o); b.tube(mix(pts[i - 1], top[i - 1], .5), mix(pts[i], top[i], .5), .018, .018, 4, o); } }
}

const BAG_COLOURS = [0xc0392b, 0x2f5fa8, 0x2d2f36, 0x7a4fa3, 0x2f8f6b, 0xd98a2b, 0x55606c, 0xb03a72, 0x8a5a34].map(rgb);
export function bag(b, at, i, part = 0, size = 1) {
  const s = [[.72, .48, .3], [.62, .42, .26], [.8, .52, .32], [.55, .34, .4]][i % 4].map((v) => v * size), color = BAG_COLOURS[(i * 5 + 2) % 9];
  b.box(s, { at: add(at, [0, s[1] / 2, 0]), bevel: .06, color, part }); b.box([s[0] * .34, .05, .05], { at: add(at, [0, s[1] + .03, 0]), bevel: 0, color: C.dark, part });
  return s[1];
}
export function person(b, x, y, z, { vest = C.yellow, hat = C.white, part = 0, sit = false } = {}) {
  const leg = sit ? .1 : .8; if (!sit) b.box([.2, .8, .34], { at: [x, y + .4, z], bevel: .05, color: rgb(0x2c3550), part });
  b.box([.26, .62, .46], { at: [x, y + leg + .3, z], bevel: .09, color: vest, part }); b.lathe([x, y + leg + .62, z], [0, 1, 0], [[0, .06], [.05, .13], [.16, .15], [.26, .1], [.3, .01]], 7, { color: C.skin, part }); b.lathe([x, y + leg + .78, z], [0, 1, 0], [[0, .165], [.08, .15], [.16, .06], [.17, .004]], 7, { color: hat, part });
}
