/* Flight deck seen from the left seat. The eye is the origin, looking along +x; put the group on the plane's cockpit anchor. The middle of the aircraft is at z = MID. */
import { Builder, rgb, mix, range, add, sub, norm, cross, clamp } from './geo.js';
import { PartList, createRig, riggedMesh } from './rig.js';
import { patchGloss } from './materials.js';
import { createScreens, screenUv } from './cockpit-screens.js';
import { TYPES } from './types.js';

const MID = .53, mir = ([x, y, z]) => [x, y, 2 * MID - z];
const LOOK = { prop: { wall: 0x8f979c, panel: 0x4a525a, shield: 0x26292d, trim: 0x6d757c }, small: { wall: 0x9aa3a8, panel: 0x56616b, shield: 0x2a2d31, trim: 0x727c85 }, big: { wall: 0xa39a8c, panel: 0x6e6a62, shield: 0x2c2b2a, trim: 0x837c70 } };
const PANEL = { white: [2, 2, 28, 28], over: [0, 40, 512, 300], fcu: [0, 344, 512, 72], ped: [0, 420, 250, 92], side: [256, 420, 250, 92] };

function panelSheet(THREE, look) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'), css = '#' + look.panel.toString(16).padStart(6, '0'); c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512);
  const cell = ([x, y, w, h], fn) => { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); c.fillStyle = css; c.fillRect(0, 0, w, h); fn(w, h); c.restore(); }, box = (x, y, w, h, col, r = 3) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }, knob = (x, y, r) => { c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(x + 1.5, y + 2, r, 0, 7); c.fill(); c.fillStyle = '#1b1e22'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = '#eef3f6'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - r + 1); c.stroke(); };
  const frame = (x, y, w, h) => { c.strokeStyle = 'rgba(240,245,250,.32)'; c.lineWidth = 1.5; c.strokeRect(x, y, w, h); };
  cell(PANEL.over, () => { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = 8 + i * 126, y = 8 + j * 97; frame(x, y, 118, 88); for (let k = 0; k < 4; k++) { const on = (i * 5 + j * 3 + k) % 7; if ((i + j) % 2) box(x + 8 + k * 27, y + 14, 21, 21, on === 1 ? '#7fe39b' : on === 3 ? '#8fd6f5' : '#20252b'); else knob(x + 19 + k * 27, y + 26, 9); box(x + 8 + k * 27, y + 52, 21, 14, on === 2 ? '#ffc45a' : '#262c33'); } } });
  cell(PANEL.fcu, () => { ['142', '240', '3000', '-700'].forEach((t, i) => { const x = 58 + i * 116; box(x, 10, 74, 28, '#0a0d10'); c.fillStyle = '#ffce6b'; c.font = '700 21px Menlo,monospace'; c.textAlign = 'center'; c.fillText(t, x + 37, 32); knob(x + 37, 55, 10); }); box(8, 14, 34, 20, '#7fe39b'); box(8, 42, 34, 20, '#20252b'); });
  cell(PANEL.ped, () => { frame(5, 5, 240, 82); for (let i = 0; i < 6; i++) box(12 + i * 39, 12, 32, 18, i % 2 ? '#0a0d10' : '#262c33'); for (let i = 0; i < 5; i++) knob(28 + i * 48, 58, 11); });
  cell(PANEL.side, () => { frame(5, 5, 240, 82); for (let i = 0; i < 4; i++) { box(14 + i * 58, 16, 44, 26, '#262c33'); knob(36 + i * 58, 64, 9); } });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const puv = (name) => { const [x, y, w, h] = PANEL[name]; return [[x, y + h], [x + w, y + h], [x + w, y], [x, y]].map(([u, v]) => [u / 512, 1 - v / 512]); };

/* square beam between two points: window posts */
function beam(b, a, e, w, d, opt) {
  const dir = norm(sub(e, a)), side = norm(cross(dir, [1, 0, 0])), out = cross(side, dir);
  b.surf((u, v) => { const c = Math.cos(v), s = Math.sin(v), k = 1 / Math.max(Math.abs(c), Math.abs(s)) ** .72; return add(add(mix(a, e, u), side, c * k * w / 2), out, s * k * d / 2); }, [0, 1], range(12, 0, Math.PI * 2), { out: (p) => sub(p, add(a, dir, (p[0] - a[0]) * dir[0] + (p[1] - a[1]) * dir[1] + (p[2] - a[2]) * dir[2])), ...opt });
}

export function createCockpit(THREE, { type = 'narrow' } = {}) {
  const spec = TYPES[type] || TYPES.narrow, prop = !!spec.engines[0].prop, big = spec.length > 50, look = prop ? LOOK.prop : big ? LOOK.big : LOOK.small, engines = spec.engines.reduce((n, e) => n + (e.z ? 2 : 1), 0);
  const b = new Builder([16 / 512, 1 - 16 / 512]), parts = new PartList(), s = new Builder(), WALL = rgb(look.wall), SHIELD = rgb(look.shield), TRIM = rgb(look.trim), PNL = rgb(look.panel), BLACK = rgb(0x17191c), GRIP = rgb(0x2a2d31);
  /* window corners, left side: a centre post foot, b pillar foot, c pillar head, d centre head, e/f rear side window */
  const P = { a: [1.36, -.2, MID], b: [1.14, -.215, -.44], c: [.84, .37, -.38], d: [1.02, .42, MID], e: [.36, -.215, -.8], f: [.26, .34, -.64], g: [-.35, -.215, -.86], h: [-.35, .32, -.68] };
  for (const m of [(p) => p, mir]) {
    const q = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, m(v)])), dark = { color: WALL.map((v) => v * .62) }, wall = { color: WALL }, flat = (pts, o) => b.poly(pts, { ...o, both: true });
    beam(b, q.b, q.c, .085, .07, wall); beam(b, q.e, q.f, .075, .06, wall); beam(b, q.c, q.d, .06, .07, wall); beam(b, q.f, q.c, .055, .06, wall); beam(b, q.b, q.a, .05, .06, dark); beam(b, q.e, q.b, .05, .06, wall); beam(b, q.h, q.f, .055, .06, wall); beam(b, q.g, q.e, .05, .06, wall);
    /* ceiling, side walls under and over the glass */
    const roof = (p, k) => [p[0] - .12, p[1] + .2, MID + (p[2] - MID) * k]; flat([q.d, q.c, roof(q.c, .72), roof(q.d, .72)], wall); flat([q.c, q.f, roof(q.f, .72), roof(q.c, .72)], wall); flat([q.f, q.h, roof(q.h, .72), roof(q.f, .72)], wall);
    const floor = (p) => [p[0] - .05, -1.15, p[2]]; flat([q.b, q.e, floor(q.e), floor(q.b)], dark); flat([q.e, q.g, floor(q.g), floor(q.e)], dark);
    b.poly((m === mir ? (r) => r.reverse() : (r) => r)([[.92, -.44, m([0, 0, -.74])[2]], [.3, -.44, m([0, 0, -.74])[2]], [.3, -.44, m([0, 0, -.52])[2]], [.92, -.44, m([0, 0, -.52])[2]]]), { color: TRIM, both: true });
  }
  beam(b, P.a, P.d, .07, .07, { color: WALL }); b.poly([[.9, .62, -.2], [.9, .62, 1.26], [-.6, .62, 1.26], [-.6, .62, -.2]], { color: WALL.map((v) => v * .8), both: true });
  const over = [[.02, .565, MID - .3], [.02, .565, MID + .3], [.72, .47, MID + .3], [.72, .47, MID - .3]]; b.poly(over.slice().reverse(), { color: [1, 1, 1], uvs: puv('over').reverse(), glow: 1, both: true });
  /* glareshield: soft hood over the panel, then the deck to the window foot */
  const zs = [-.72, -.5, -.2, .2, MID, .86, 1.26, 1.56, 1.78], hood = [[1.42, -.22], [1.05, -.195], [.8, -.195], [.66, -.208], [.62, -.224], [.63, -.246], [.72, -.255]];
  b.surf((u, z) => { const i = Math.min(hood.length - 2, Math.floor(u)), t = u - i, sag = .035 * Math.pow(Math.abs(z - MID) / 1.25, 3); return [hood[i][0] + (hood[i + 1][0] - hood[i][0]) * t - .1 * Math.pow(Math.abs(z - MID) / 1.25, 2), hood[i][1] + (hood[i + 1][1] - hood[i][1]) * t - sag, z]; }, range(12, 0, 6), zs, { out: (p) => [-.3, p[1] > -.24 ? 1 : -1, 0], color: (p) => SHIELD.map((v) => v * (p[0] < .68 ? 1.25 : 1)) });
  const at = (y, z) => [.74 + (-.31 - y) * -.18, y, z]; b.poly([[1.1, -1.15, -.85], [1.1, -1.15, 1.92], [-.6, -1.15, 1.92], [-.6, -1.15, -.85]], { color: rgb(0x2b2f33), both: true }); b.poly([at(-1.15, -.8), at(-1.15, 1.86), at(-.24, 1.8), at(-.24, -.74)], { color: PNL, both: true });
  const quad = (z, y, w, h, off = .012) => [at(y - h / 2, z - w / 2), at(y - h / 2, z + w / 2), at(y + h / 2, z + w / 2), at(y + h / 2, z - w / 2)].map((p) => add(p, [-off, -off * .18, 0]));
  const face = (name, z, y, w, h) => { b.poly(quad(z, y, w + .03, h + .03), { color: BLACK, both: true }); s.poly(quad(z, y, w, h, .022), { uvs: screenUv(name) }); };
  const Y = -.418, size = .262; for (const m of [(z) => z, (z) => 2 * MID - z]) { face('pfd', m(-.12), Y, size, size); face('map', m(.165), Y, size * .92, size); } face('eng', MID - (big ? .1 : .0), Y - .04, .142, size); if (big) face('eng', MID + .1, Y - .04, .142, size);
  b.box([.1, .08, .58], { at: [.655, -.228, MID], bevel: .015, color: PNL }); b.poly([[.603, -.264, MID - .28], [.603, -.264, MID + .28], [.603, -.192, MID + .28], [.603, -.192, MID - .28]], { uvs: puv('fcu'), glow: 1 });
  /* standby dials, gear lever */
  const gx = MID + .15; b.box([.02, .16, .1], { at: add(at(-.68, gx), [-.01, 0, 0]), bevel: .008, color: BLACK }); const gear = parts.add('gear', add(at(-.68, gx), [0, 0, 0]), [0, 0, 1]); b.tube(at(-.68, gx), [.64, -.68, gx], .008, .008, 6, { color: TRIM, part: gear }); b.lathe([.64, -.68, gx - .014], [0, 0, 1], [[0, .004], [.001, .026], [.028, .026], [.029, .004]], 12, { color: rgb(0xf2f4f5), part: gear });
  /* pedestal, throttles, flap lever */
  b.extrude([[-.35, -1.15], [.68, -1.15], [.68, -.78], [.52, -.7], [.22, -.68], [-.35, -.72]], .42, { z: MID, color: PNL, bevel: .025 }); b.poly([[-.3, -.712, MID - .18], [-.3, -.712, MID + .18], [.12, -.68, MID + .18], [.12, -.68, MID - .18]].map((p) => add(p, [0, .012, 0])), { uvs: puv('ped'), glow: 1, both: true });
  const pivot = [.36, -.76, MID], thr = parts.add('throttle', pivot, [0, 0, 1]), n = Math.max(2, engines), step = n > 2 ? .046 : .062; for (let i = 0; i < n; i++) { const z = MID + (i - (n - 1) / 2) * step - (prop ? .05 : 0); b.box([.022, .2, .014], { at: [.36, -.66, z], bevel: .004, color: rgb(0xb9c0c6), part: thr }); b.box([.05, .034, step * .84], { at: [.36, -.55, z], bevel: .012, color: GRIP, part: thr }); }
  if (prop) for (const i of [0, 1]) { b.box([.02, .15, .012], { at: [.39, -.67, MID + .05 + i * .05], bevel: .004, color: TRIM }); b.box([.035, .03, .036], { at: [.39, -.59, MID + .05 + i * .05], bevel: .012, color: rgb(0xb3271e) }); }
  const flap = parts.add('flap', [.3, -.75, MID + .155], [0, 0, 1]); b.box([.016, .15, .012], { at: [.3, -.67, MID + .155], bevel: .003, color: TRIM, part: flap }); b.box([.03, .022, .05], { at: [.3, -.59, MID + .155], bevel: .008, color: rgb(0xf2f4f5), part: flap });
  /* yokes: the left one is yours, both move */
  for (const [k, z] of [['L', 0], ['R', 2 * MID]]) {
    const col = parts.add('column' + k, [.62, -1.2, z], [0, 0, 1]), wheel = parts.add('yoke' + k, [.52, -.66, z], [1, .16, 0], col), o = { part: wheel, color: GRIP };
    b.tube([.62, -1.2, z], [.56, -.665, z], .032, .026, 10, { part: col, color: TRIM }); b.box([.05, .075, .11], { at: [.515, -.66, z], bevel: .015, ...o }); b.box([.004, .03, .05], { at: [.488, -.655, z], bevel: 0, part: wheel, color: rgb(0xdfe5e8) });
    for (const d of [1, -1]) { const pts = [[.515, -.665, z + d * .04], [.51, -.675, z + d * .1], [.505, -.65, z + d * .145], [.5, -.6, z + d * .162], [.498, -.558, z + d * .15]]; for (let i = 0; i < 4; i++) b.tube(pts[i], pts[i + 1], i < 2 ? .015 : .018, i < 1 ? .015 : .018, 8, o); b.lathe(pts[4], [0, 1, 0], [[0, .018], [.008, .014], [.011, .002]], 8, o); }
  }
  b.glow = b.glow.map((g) => g || .06);   // a breath of light on everything at night
  const sheet = panelSheet(THREE, look), interior = patchGloss(new THREE.MeshStandardMaterial({ map: sheet, emissiveMap: sheet, emissive: 0xffffff, emissiveIntensity: .1, vertexColors: true, roughness: .82, metalness: 0 }), .02, .1, true), screens = createScreens(THREE, engines), glow = new THREE.MeshBasicMaterial({ map: screens.texture, toneMapped: false });
  const rig = createRig(THREE, parts), mesh = riggedMesh(THREE, b.geometry(THREE, { glow: true }), interior, rig), display = new THREE.Mesh(s.geometry(THREE, { skin: false }), glow), root = new THREE.Group(), by = parts.byName; mesh.castShadow = mesh.receiveShadow = false; mesh.frustumCulled = display.frustumCulled = false; root.add(mesh, display); display.geometry.deleteAttribute('color');
  root.userData = {
    eye: new THREE.Vector3(0, 0, 0), stats: { tris: b.tris + s.tris },
    anim: {
      /* -1..1 like the plane's own surfaces: elevator + = pull, aileron + = right */
      yoke(elevator = 0, aileron = 0) { for (const k of ['L', 'R']) { rig.set(by['column' + k], clamp(elevator, -1, 1) * .17); rig.set(by['yoke' + k], clamp(aileron, -1, 1) * 1.05); } },
      throttle(v) { rig.set(by.throttle, .5 - clamp(v) * 1.0); },
      /* { speed kt, bug kt, alt ft, vs ft/min, pitch deg, roll deg, heading deg, loc -1..1 (+ = runway is to the right), gs -1..1 (+ = beam is above), dist m, track deg off the runway, radio ft, n1 0..1, flaps, gear, runway, wind } */
      needles(d) { screens.draw(d); rig.set(by.flap, .35 - (1 - (d.flaps ?? 0)) * .7); rig.set(by.gear, (d.gear ?? 1) > .5 ? .5 : -.5); },
      lights(night = 0) { interior.emissiveIntensity = .08 + night * .42; glow.color.setScalar(1 - night * .28); },
      dispose() { for (const o of [mesh.geometry, display.geometry, interior, glow, sheet, screens, rig]) o.dispose(); },
    },
  };
  root.userData.anim.throttle(.3); screens.draw({}, true); return root;
}
