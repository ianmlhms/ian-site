/* Small things that make the airport believable, and what can be bought besides stands: signs, fence, building sites, tram stop, gardens, terrace, shops,
 * bigger terminal, second tower. Everything bought sits on an `item:<catalogue id>` slot (sim/career.js) and grows out of the ground. */
import { STANDS } from '../airport.js';
import { patch } from './core.js';
import { PAT } from './solid.js';

const LAND = 10;      // m, level of the forecourt in front of the terminal

function signs(chunk, site) {
  const board = (x, z, h, text, back, fore) => {      // h = where the reader looks along; the board faces them
    const s = chunk(x, z), w = text.length * 1.25 + 1; s.seed = 1; s.box(x, z, 0.45, w, 0.35, 2.1, back, 0, { h }); for (const k of [-w / 3, w / 3]) s.box(x - Math.sin(h) * k, z + Math.cos(h) * k, 0.2, 0.2, 0, 0.4, 0x3a3f42);
    s.word(text, x, 1.25, z, h + Math.PI / 2, 1.25, fore, { depth: 0.26, weight: 0.2 });
  };
  const done = [];
  for (const hold of site.aero.holding_position) { const [x, z] = hold.p[0]; if (Math.abs(z) > 200 || done.some((d) => Math.hypot(d[0] - x, d[1] - z) < 40)) continue; done.push([x, z]); const h = z < 0 ? Math.PI / 2 : -Math.PI / 2; for (const s of [-1, 1]) board(x + s * 19, z, h, x > 1200 ? '24' : x < -1200 ? '06' : '24 06', 0xb3201b, 0xf6f5ee); }
  for (const [x, z, h, text] of [[860, -190, Math.PI / 2, 'C'], [-460, -130, Math.PI / 2, 'F'], [150, -110, Math.PI / 2, 'D'], [1940, -165, Math.PI / 2, 'A1'], [700, -262, Math.PI, 'L2'], [805, -262, Math.PI, 'L1'], [590, -275, Math.PI, 'L3'], [1512, -225, Math.PI, 'K1']]) board(x, z, h, text, 0x1b1c1f, 0xf2c11c);
}

/** boards around a stand that is for sale, a digger and a heap: it reads as "here something can come" */
function buildingSites(chunk) {
  for (const s of STANDS) {
    if (s.price === 0) continue; const q = chunk(s.x, s.z), c = Math.cos(s.h), n = Math.sin(s.h), at = (u, v) => [s.x + c * u - n * v, s.z + n * u + c * v], half = { S: 12, M: 16, L: 28, XL: 32 }[s.size];
    q.within(`site:${s.id}`, () => {
      q.seed = 1; for (const [u, v, l, turn] of [[14, 0, half * 1.7, 1], [-16, 0, half * 1.7, 1], [-1, half * 0.9, 27, 0], [-1, -half * 0.9, 27, 0]]) { const [x, z] = at(u, v); q.box(x, z, l, 0.16, 0.15, 1.35, 0xd8472f, PAT.stripes, { h: s.h + turn * Math.PI / 2 }); }
      const [x, z] = at(2, 3), a = s.h + 0.7, C = Math.cos(a), N = Math.sin(a), arm = (u, y) => [x + C * u, y, z + N * u];
      for (const v of [-1.1, 1.1]) q.box(x - N * v, z + C * v, 3.6, 0.6, 0, 0.9, 0x2b2d2f, 0, { h: a }); q.box(x, z, 3.2, 2.3, 0.9, 2, 0xf0ac1a, 0, { h: a }); q.box(x + C * 0.6 - N * 0.6, z + N * 0.6 + C * 0.6, 1.4, 1.1, 2, 3.1, 0x33424c, 0, { h: a, roof: 0xf0ac1a }); q.beam(arm(1, 1.8), arm(4, 4.6), 0.45, 0xf0ac1a); q.beam(arm(4, 4.6), arm(6, 1.6), 0.35, 0xf0ac1a); q.box(...[arm(6, 0)[0], arm(6, 0)[2]], 0.9, 1.1, 0.7, 1.7, 0x3a3d40, 0, { h: a });
      const [hx, hz] = at(-7, -4); q.tube(hx, hz, 4.2, 0.6, 0, 2.6, 0x9a7a52, { seg: 7, cap: 0x9a7a52 });
    });
  }
}

function tramStop(s, groundY) {
  const x0 = 872, x1 = 938, z = -655, y = Math.max(groundY(880, z), groundY(930, z)) + 0.1; s.seed = 1;
  s.box((x0 + x1) / 2, z, x1 - x0, 5, y - 4, y + 0.35, 0xb7b0a3, PAT.stone, { roof: 0xc2bbae, roofPat: PAT.stone }); s.box((x0 + x1) / 2, z, 34, 4.4, y + 3.6, y + 3.85, 0x3a3f42, 0, { bottom: true }); for (const u of [-14, 0, 14]) { s.box(905 + u, z, 0.3, 0.3, y, y + 3.6, 0x3a3f42); s.box(905 + u + 4, z, 6, 0.12, y + 0.4, y + 2.6, 0x9cc0c4, PAT.glass); }
  for (const u of [-28, 0, 28]) { s.tube(905 + u, z + 0.01, 0.16, 0.12, y, y + 7.4, 0x2f3437, { seg: 6 }); s.box(905 + u, z, 0.16, 9.6, y + 6.6, y + 6.75, 0x2f3437); }
  // The live articulated tram is built in life.js and stops right alongside this platform
  for (const tz of [-650, -659]) {        // the line ends here: a buffer stop on each track, not rails running out into the grass
    const e = groundY(827, tz); s.box(826.4, tz, 0.9, 2.8, e + 0.55, e + 1.25, 0xd8432c, PAT.stripes); for (const k of [-0.9, 0.9]) { s.box(826.2, tz + k, 0.35, 0.35, e, e + 0.6, 0x2f3437); s.box(827.2, tz + k, 2.2, 0.18, e + 0.25, e + 0.5, 0x2f3437); }
  }
}

/** the road starts under this roof: cars and taxis come out of the garage and go into it, nothing pops up in the open */
function garageMouth(s, groundY) {
  const x = 463, z = -665.6, y = groundY(x, z); s.seed = 1;
  s.box(x, z, 20, 8, y + 3.7, y + 4.6, 0xd9d3c6, PAT.stone, { bottom: true, roof: 0x4f7d36 });
  for (const side of [-3.8, 3.8]) s.box(x, z + side, 20, 0.5, y, y + 3.7, 0xb7b0a3, PAT.stone);
  s.box(x - 9.8, z, 0.5, 8, y, y + 3.7, 0x23282b, 0); s.box(x + 10.1, z, 0.3, 8, y + 3.7, y + 4.3, 0xf2b81e, 0);
}

function bought(home, chunk) {
  const s = home;
  s.within('item:gardens', () => {
    s.seed = 1; const flowers = [0xd6455a, 0xf0b52c, 0xe9e6ee, 0x8d5fc0, 0xee7fa3];
    for (let k = 0; k < 11; k++) { const x = 690 + k * 14.4; s.box(x, -680.6, 10.5, 3, LAND, LAND + 0.7, 0x8d4f34, 0, { roof: 0x4f7d36 }); for (let i = 0; i < 5; i++) s.box(x - 4 + i * 2, -680.6 + (i % 2 ? 0.6 : -0.6), 1.3, 1.1, LAND + 0.7, LAND + 1.25, flowers[(k + i) % 5]); }
    for (let k = 0; k < 6; k++) { const x = 697 + k * 26; s.tube(x, -674.6, 0.16, 0.13, LAND, LAND + 2.4, 0x5a4030, { seg: 5 }); s.dome(x, LAND + 4, -674.6, 2, 0x4c7f34, { rows: 3, seg: 7, from: -1.1 }); }
  });
  s.within('item:terrace', () => {      // on the roof of the gate wing, with parasols, right above the planes
    s.seed = 1; const y = 10.8; s.box(706, -536, 44, 11, y, y + 0.35, 0xb98a5a, PAT.wood, { roof: 0xb98a5a, roofPat: PAT.wood }); for (const [x, z, w, d] of [[706, -530.6, 44, 0.1], [684, -536, 0.1, 11], [728, -536, 0.1, 11]]) s.box(x, z, w, d, y + 0.3, y + 1.5, 0x9cc0c4, PAT.glass);
    for (let k = 0; k < 6; k++) { const x = 689 + k * 7, z = -533.5 - (k % 2) * 4; s.tube(x, z, 0.08, 0.08, y, y + 2.6, 0xe8e8e4, { seg: 4 }); s.tube(x, z, 2, 0.1, y + 2.4, y + 3.2, [0xd6455a, 0xf0b52c, 0x2f8fb3][k % 3], { seg: 8 }); s.tube(x, z, 0.8, 0.8, y + 0.9, y + 1, 0xf2f2ee, { seg: 6, cap: 0xf2f2ee }); }
  });
  /* the terminal grows eastwards along the avenue and gets a glass lounge on the wing */
  [[818, -628, 24, 30, 16], [748, -545, 30, 11, 14], [818, -594, 24, 30, 16], [786, -545, 30, 11, 14]].forEach(([x, z, w, d, top], i) => s.within(`item:terminal:${i + 1}`, () => { s.seed = 7 + i; const y0 = i % 2 ? 10.7 : 0; s.box(x, z, w, d, y0, top, 0x6f9a98, PAT.hall); s.box(x, z, w + 3, d + 3, top, top + 1.1, 0x667071, PAT.panels, { roof: 0x74797a, roofPat: PAT.louvre, bottom: true }); }));
  [0, 1, 2].forEach((i) => s.within(`item:shops:${i + 1}`, () => { s.seed = 1; const x = 716 + i * 34, z = -652; s.box(x, z, 12, 5, LAND, LAND + 3.3, 0xf1ede4, PAT.glass, { roof: 0x8b8e8b }); s.box(x, z - 3.3, 12.6, 1.8, LAND + 2.7, LAND + 2.95, [0xd6455a, 0x2f8fb3, 0xf0b52c][i], 0, { bottom: true }); s.word(['CAFE', 'SHOP', 'KIOSK'][i], x, LAND + 3.9, z - 2.4, Math.PI, 1.3, 0xf4f7ee); }));
  /* the second tower: slim, higher than the old one, with a slanted cap */
  const t = chunk(330, -585); t.within('item:tower2', () => {
    const x = 262, z = -585; t.seed = 33; t.tube(x, z, 6.5, 3.6, 0, 40, 0xe6e8e6, { seg: 12, pat: PAT.panels }); t.tube(x, z, 3.6, 8.2, 40, 45, 0xc9ced0, { seg: 12 }); t.tube(x, z, 8.6, 8.6, 45, 46, 0xf0f1ee, { seg: 16, cap: 0xb9bcb8 }); t.tube(x, z, 6.6, 7.8, 46, 50.5, 0x5fb0ac, { seg: 12, pat: PAT.hall }); t.tube(x, z, 8.4, 7.2, 50.5, 52, 0xf0f1ee, { seg: 16, cap: 0xdfe2de }); t.tube(x, z, 0.16, 0.08, 52, 60, 0xd23b33, { seg: 5 });
  });
}

export function buildExtras({ chunk, site, groundY }) {
  { const q = chunk(1224, -1325), y = groundY(1224, -1325); q.seed = 1; q.box(1225, -1323.5, 6, 0.9, y + 0.5, y + 1.3, 0xd8432c, PAT.stripes, { h: -0.5 }); }      // end of the siding up the hill
  signs(chunk, site); buildingSites(chunk); tramStop(chunk(900, -655), groundY); garageMouth(chunk(463, -665), groundY); bought(chunk(750, -600), chunk); }

/** the airport fence: posts and wire in the shader, one draw */
export function buildFence(THREE, { data, groundY }) {
  const pos = [], nor = [], at = [], index = [], TOP = 2.6;
  for (const [ring] of data.fence) { let u = 0; for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length, ax = ring[i] / 10, az = ring[i + 1] / 10, bx = ring[j] / 10, bz = ring[j + 1] / 10, l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 60); if (!l) continue;
    for (let k = 0; k < n; k++) { const v = pos.length / 3; for (const f of [k / n, (k + 1) / n]) { const x = ax + (bx - ax) * f, z = az + (bz - az) * f, y = groundY(x, z); pos.push(x, y - 0.1, z, x, y + TOP, z); nor.push(0, 1, 0, 0, 1, 0); at.push(u + l * f, 0, u + l * f, TOP); } index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); } u += l;
  } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(index);
  const m = patch(new THREE.MeshLambertMaterial({ color: 0x59635f, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {}, { vertexPars: 'attribute vec2 aAt; varying vec2 vAt;', vertex: 'vAt = aAt;', fragmentPars: 'varying vec2 vAt;',
    colour: 'float w = fwidth(vAt.x), post = smoothstep(0.06 + w, 0.05, abs(fract(vAt.x / 3.0) - 0.5) * 3.0) * min(1.0, 0.12 / max(w, 0.02)), wire = 0.20 + 0.35 * step(2.35, vAt.y); diffuseColor.a = max(post, wire) * (1.0 - smoothstep(0.5, 1.6, w) * 0.75);' }, 'findel-fence');
  const mesh = new THREE.Mesh(g, m); mesh.name = 'fence'; mesh.renderOrder = 3; mesh.matrixAutoUpdate = false;
  return { meshes: [mesh], dispose() { g.dispose(); m.dispose(); } };
}
