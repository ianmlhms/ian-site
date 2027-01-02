import { fairSeason, loadFair } from './fair.js';
import { tileReader } from './tiles.js';
import { insidePoly } from './landmark-util.js';
import { createSolidMaterial } from './solid-material.js';
import { GLASS, WINDOW } from './campus-material.js';

const clamp = (t) => Math.max(0, Math.min(1, t));
const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const mix = (a, b, t) => a + (b - a) * t;
const decks = {
  'Pont Adolphe': 'pont-adolphe',
  'Pont Grande-Duchesse Charlotte': 'pont-rouge',
  'Pont Viaduc': 'passerelle',
};

export function cityHeights(bytes, meta, nodes, edges) {
  const { width: w, height: h, x: X, z: Z, step } = meta.grid;
  const grid = new Int16Array(bytes, 0, w * h);
  for (let i = 1; i < grid.length; i++) if (i % w) grid[i] += grid[i - 1];
  function weight(x, z) {
    return clamp(Math.min(x - X, z - Z, X + step * (w - 1) - x, Z + step * (h - 1) - z) / 320);
  }
  function elevation(x, z, y) {
    const k = weight(x, z);
    if (!k) return y;
    const u = (x - X) / step,
      v = (z - Z) / step,
      i = Math.floor(u) + Math.floor(v) * w;
    return mix(
      y,
      mix(mix(grid[i], grid[i + 1], u % 1), mix(grid[i + w], grid[i + w + 1], u % 1), v % 1) / 10,
      k,
    );
  }
  const dv = new DataView(bytes);
  for (let i = w * h * 2; i < bytes.byteLength; i += 6) {
    const n = nodes[dv.getUint32(i, true)];
    n.y = mix(n.y, dv.getInt16(i + 4, true) / 10, weight(n.x, n.z));
  }
  const fixed = new Set(),
    local = [];
  for (const e of edges) {
    if (!weight(e.a.x, e.a.z) && !weight(e.b.x, e.b.z)) continue;
    local.push(e);
    if (!e.bridge || !decks[e.name]) continue;
    const m = meta.models.find((m) => m.id === decks[e.name]);
    if (!m.profile || Math.hypot(m.x - e.a.x, m.z - e.a.z) > m.radius + 40) continue;
    const [x, z, X, Z, ys] = m.profile,
      dx = X - x,
      dz = Z - z;
    e.landmark = m.id;
    for (const n of [e.a, e.b]) {
      const f = clamp(((n.x - x) * dx + (n.z - z) * dz) / (dx * dx + dz * dz)) * (ys.length - 1);
      const i = Math.min(ys.length - 2, Math.floor(f));
      n.y = mix(ys[i], ys[i + 1], f - i);
      fixed.add(n);
    }
  }
  // Spread corrections out along the approaches without moving the hand-built decks.
  for (let it = 0; it < 55; it++)
    for (const { a, b, len } of local) {
      const d = b.y - a.y,
        excess = d - Math.sign(d) * Math.min(Math.abs(d), len * 0.135);
      if (!excess) continue;
      if (!fixed.has(a)) a.y += excess * (fixed.has(b) ? 1 : 0.5);
      if (!fixed.has(b)) b.y -= excess * (fixed.has(a) ? 1 : 0.5);
    }
  return elevation;
}

// Lux Drive's ground model paints the areas, paths and field markings in
// order. Project them onto this game's road-carved terrain. Drawing them as
// separate meshes on a coarser DEM hid the lines and caused z-fighting.
function campusPaint(d, m) {
  const tile = document.createElement('canvas');
  tile.width = 2048;
  tile.height = Math.ceil((tile.width * m.step[2]) / m.step[0]);
  const g = tile.getContext('2d');
  const sx = tile.width / 65535,
    sz = tile.height / 65535;
  g.lineJoin = 'round';
  g.lineWidth = 0.85;
  for (let off = 0; off < m.triangles * 21; off += 21) {
    const colour =
      'rgb(' + d.getUint8(off + 18) + ',' + d.getUint8(off + 19) + ',' + d.getUint8(off + 20) + ')';
    g.fillStyle = g.strokeStyle = colour;
    g.beginPath();
    for (let i = off; i < off + 18; i += 6)
      g.lineTo(d.getUint16(i, true) * sx, d.getUint16(i + 4, true) * sz);
    g.closePath();
    g.fill();
    g.stroke();
  }
  const mesh = new THREE.Group(),
    paint = new THREE.CanvasTexture(tile);
  paint.flipY = false;
  mesh.name = m.id;
  mesh.userData.paint = paint;
  mesh.userData.bounds = new THREE.Vector4(m.low[0], m.low[2], m.step[0] * 65535, m.step[2] * 65535);
  return mesh;
}

// The old tower on the Bock and the rock under it reach into the Montée de Clausen: the tower moves a few
// metres aside and goes down to the rock, and the rock stays below the road.
const TOWER = { x: 37684.3, z: 74782.8, radius: 6.5, foot: 285.3, aside: [2.2, 6.2], rock: 1182, road: 'Montée de Clausen' };
function clearTower(pos, world) {
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i],
      y = pos[i + 1],
      z = pos[i + 2],
      far = Math.hypot(x - TOWER.x, z - TOWER.z);
    if (i < TOWER.rock * 9) {
      const q = world.near(x, z, 284);
      if (q?.e.name === TOWER.road && q.dist < q.e.w + 2.4 && y < q.h + 12) pos[i + 1] = Math.min(y, q.h - 0.5);
    } else if (far < TOWER.radius && y > TOWER.foot - 0.2) {
      pos[i] = x + TOWER.aside[0];
      pos[i + 2] = z + TOWER.aside[1];
      if (y < TOWER.foot + 0.1) pos[i + 1] = y - 6;
    }
  }
}

// After the triangles: five bytes for each. The kind of surface and its number, then the open sky at the three
// corners, or for a pane of glass how far it is down to the floor and up to the ceiling behind it.
function surfaces(d, n, pos) {
  const out = new Uint8Array(n * 12);
  for (let i = 0, off = n * 21; i < n; i++, off += 5) {
    const kind = d.getUint8(off),
      y = pos[9 * i + 1];
    for (let k = 0; k < 3; k++) {
      const o = 12 * i + 4 * k,
        up = (pos[9 * i + 3 * k + 1] - y) * 20;
      out[o] = kind;
      out[o + 1] = d.getUint8(off + 1);
      out[o + 2] = kind === GLASS ? clampByte(d.getUint8(off + 2) + up) : d.getUint8(off + 2 + k);
      out[o + 3] = kind === GLASS ? clampByte(d.getUint8(off + 3) - up) : 255;
      if (kind === WINDOW) for (const bit of [0, 1]) out[o + 2 + bit] = (d.getUint8(off + 2 + k) >> bit) & 1 ? 255 : 0;
    }
  }
  return out;
}

function decode(bytes, m, world, day) {
  const T = THREE;
  const d = new DataView(bytes),
    n = m.triangles;
  if (bytes.byteLength !== n * (m.surfaced ? 26 : 21)) throw Error('Incorrect landmark stream ' + m.id);
  if (m.id === 'campus-ground') return campusPaint(d, m);
  const pos = new Float32Array(n * 9),
    colors = new Uint8Array(n * 9);
  const outside = m.id === 'oberanven-kierch';
  const dy = outside ? world.height(m.x, m.z) - m.anchor : 0;
  for (let i = 0, off = 0; i < n; i++, off += 21) {
    for (let j = 0; j < 9; j++) {
      const a = j % 3;
      pos[9 * i + j] = m.low[a] + d.getUint16(off + 2 * j, true) * m.step[a] + (a === 1 ? dy : 0);
      colors[9 * i + j] = d.getUint8(off + 18 + a);
    }
  }
  if (m.id === 'bock') clearTower(pos, world);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(colors, 3, true));
  if (m.surfaced) g.setAttribute('surface', new T.BufferAttribute(surfaces(d, n, pos), 4));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  // The red bridge is made of steel plates; the profile of a bridge runs from one end to the other.
  const [x, z, X, Z] = m.profile || [];
  const mesh = new T.Mesh(g, m.id === 'pont-rouge' ? createSolidMaterial(day.env, false, [X - x, Z - z]) : m.surfaced ? day.campus : day.solid);
  mesh.name = m.id;
  return mesh;
}

export function capital(scene, world, day) {
  const meta = world.capital;
  const read = tileReader({
    bundles: Array.from({ length: meta.parts }, (_, i) => 'capital' + i + '.bin'),
    tiles: Object.fromEntries(meta.models.map((m) => [m.id, m.range])),
  });
  for (const e of world.area(64408.6, 63299.3, 36)) {
    if (e.bridge && e.name === 'N 1') e.landmark = 'wasserbillig';
  }
  const models = [...meta.models, ...world.sites];
  models.push({ id: 'fouer', x: 36793, z: 74204, radius: 157 });
  // The fair belongs to the summer. "Like today" keeps to its real dates.
  const fairOpen = ({ seasonId, seasonMode }) => (seasonMode === 'today' ? fairSeason() : seasonId === 'summer');
  // ACT 2023 includes the train station and museum, absent in the older survey.
  const extra = [
    [37976, 74192, 23],
    [37546, 76060, 28],
  ];
  const masks = [...meta.hide, ...world.sites.flatMap((m) => m.hide)].map((poly) => ({
    poly,
    x0: Math.min(...poly.map((p) => p[0])),
    x1: Math.max(...poly.map((p) => p[0])),
    z0: Math.min(...poly.map((p) => p[1])),
    z1: Math.max(...poly.map((p) => p[1])),
  }));
  const hidden = (x, z) =>
    extra.some(([u, v, r]) => (x - u) ** 2 + (z - v) ** 2 < r * r) ||
    masks.some((m) => x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1 && insidePoly(m.poly, x, z));
  const active = new Map(),
    wanted = new Set(),
    pending = new Set();
  const retry = new Map();
  async function request(m) {
    pending.add(m.id);
    try {
      if (m.id === 'fouer') {
        const mesh = await loadFair(decode, world, day);
        if (wanted.has(m.id)) {
          active.set(m.id, mesh);
          scene.add(mesh);
        } else mesh.geometry.dispose();
        return;
      }
      const bytes = m.range ? await read(m.id) : null;
      const site = bytes ? null : await import('./regional.js');
      if (wanted.has(m.id)) {
        const mesh = bytes ? decode(bytes, m, world, day) : await site.buildSite(m, world, day);
        active.set(m.id, mesh);
        scene.add(mesh);
      }
    } catch (e) {
      console.error(e);
      retry.set(m.id, performance.now() + 4000);
    } finally {
      pending.delete(m.id);
    }
  }
  function update(s) {
    for (const m of models) {
      const dist = m.id === 'fouer' && !fairOpen(day.env.state) ? Infinity : Math.hypot(s.x - m.x, s.z - m.z) - m.radius;
      const mesh = active.get(m.id);
      if (dist < (m.bridge ? 730 : 560)) {
        wanted.add(m.id);
        if (!mesh && !pending.has(m.id) && !(retry.get(m.id) > performance.now())) request(m);
        if (mesh) mesh.visible = dist < 490 || m.bridge;
      } else if (dist > 685) {
        wanted.delete(m.id);
        if (mesh) {
          scene.remove(mesh);
          mesh.traverse((child) => {
            if (child.isInstancedMesh) child.dispose();
            else {
              child.geometry?.dispose();
              if (child.material !== day.solid && child.material !== day.campus) child.material?.dispose();
            }
            child.userData.foam?.dispose();
            child.userData.paint?.dispose();
          });
          active.delete(m.id);
        }
      }
    }
  }
  return { update, active, pending, hidden, pits: meta.pits };
}
