/* Trees (where the track has them: they are solid) and soft plants near the road. Models and leaves from Lux Roam. */
import { createRng } from '../../lux-roam/noise.js';
import { createFoliage } from '../../lux-roam/foliage.js';
import { buildBare, buildBush, buildRound, buildSpruce } from '../../lux-roam/tree-models.js';

const T = window.THREE;
const geometry = (m) => { const g = new T.BufferGeometry(); for (const [name, from] of [['position', m.pos], ['normal', m.nor], ['color', m.col], ['aLeaf', m.leaf]]) g.setAttribute(name, new T.Float32BufferAttribute(from, 3)); g.setIndex(m.idx); g.computeBoundingSphere(); return g; };

/** Leaf cards standing crosswise: a tuft of grass or fern, or a stretch of vines. */
function cards(list, tone) {
  const m = { pos: [], nor: [], col: [], leaf: [], idx: [] };
  for (const [x, y, z, w, h, turn, lean] of list) {
    const c = Math.cos(turn), s = Math.sin(turn), b = m.pos.length / 3;
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { m.pos.push(x + c * u * w + lean * v * s, y + v * h, z + s * u * w - lean * v * c); m.nor.push(-s * 0.3, 0.9, c * 0.3); const k = tone * (0.75 + 0.45 * v); m.col.push(0.27 * k, 0.42 * k, 0.16 * k); m.leaf.push(u * 0.5 + 0.5, v, 2); }
    m.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return m;
}
const tuft = () => cards([[0, -0.15, 0, 0.55, 0.85, 0.2, 0.25], [0, -0.15, 0, 0.55, 0.8, 1.3, -0.2], [0, -0.15, 0, 0.5, 0.75, 2.3, 0.22]], 1.05);
const vine = () => cards([[-0.45, 0.1, 0, 0.62, 1, 0, 0.1], [0.45, 0.15, 0, 0.62, 1, 0.1, -0.1], [-0.3, 0.1, 0, 0.42, 0.95, 1.4, 0], [0.45, 0.1, 0, 0.42, 0.98, 1.8, 0]], 1);

/* Which trees: [model, share, height factor, slimness]. */
const SPECIES = {
  musel: [['round', 1, 0.8, 1]], minett: [['tall', 0.75, 0.85, 0.72], ['round', 0.25, 0.55, 1]], mellerdall: [['tall', 0.62, 1.55, 0.95], ['spruce', 0.38, 1.6, 1]],
  schmelz: [['bare', 0.5, 0.8, 1], ['round', 0.5, 0.7, 0.9]], wanter: [['spruce', 0.88, 1.3, 1.15], ['bare', 0.12, 0.9, 1]], stad: [['round', 1, 0.95, 1]],
};
const TUFTS = { musel: 1100, minett: 500, mellerdall: 1900, schmelz: 260, wanter: 200, stad: 420 };
const BUSHES = { musel: 120, minett: 150, mellerdall: 260, schmelz: 90, wanter: 110, stad: 150 };

export function createPlants(track, renderer, env, look, rows, share) {
  const foliage = createFoliage(renderer, env), rng = createRng(track.seed ^ 77), { surface: S, near, main } = track, out = [], o = new T.Object3D(), tint = new T.Color();
  foliage.material.userData.casts = true;
  const soft = foliage.material;
  const models = { round: () => buildRound(4, false, true), tall: () => buildRound(9, false, true, true), spruce: () => buildSpruce(2), bare: () => buildBare(4), bush: () => buildBush(3), tuft, vine };
  /** Instances in squares of the map, so that only those in view are drawn. */
  const plant = (model, list) => {
    const cells = new Map(), g = geometry(models[model]());
    for (const q of list) { const k = `${Math.floor(q.x / 190)},${Math.floor(q.z / 190)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); }
    for (const cell of cells.values()) {
      const mesh = new T.InstancedMesh(g, soft, cell.length);
      cell.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.a, 0); o.scale.set(q.h * q.slim, q.h * (q.up || 1), q.h * (q.deep || q.slim)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, tint.setRGB(...q.tint)); });
      mesh.computeBoundingSphere(); out.push(mesh);
    }
  };
  const mix = (v) => look.trees[0].map((c, i) => (c + (look.trees[1][i] - c) * v) * (0.9 + 0.2 * rng()));
  const low = (v) => mix(v).map((c) => c * 0.78);                    // what stands low is darker than the crowns
  // ---- the trees of the track
  const byModel = {};
  for (const t of track.trees) { let v = t.v, k = 0; const list = SPECIES[track.worldId]; while (k < list.length - 1 && v > list[k][1]) { v -= list[k][1]; k++; } const [model, , tall, slim] = list[k]; (byModel[model] = byModel[model] || []).push({ x: t.x, y: t.y - 0.25, z: t.z, h: t.h * tall, slim, a: t.v * 40, tint: mix(rng()) }); }
  for (const [model, list] of Object.entries(byModel)) plant(model, list);
  // ---- soft plants: near the edge of the road, thinner further out
  const scatter = (count, from, reach, make) => { const list = []; for (let n = 0; n < count * share; n++) { const i = Math.floor(rng() * main.n), q = rng(), d = (rng() < 0.5 ? -1 : 1) * (main.hw[i] + from + reach * q * q), x = main.x[i] - main.tz[i] * d + rng() * 3, z = main.z[i] + main.tx[i] * d + rng() * 3; if (near.free(x, z, 9) < from * 0.8 || S.waterAt(x, z) > S.land(x, z) - 0.2) continue; S.land(x, z); if (S.ny < 0.8) continue; const y = S.h; list.push(make(x, y, z)); } return list; };
  plant('tuft', scatter(TUFTS[track.worldId], 0.9, 14, (x, y, z) => ({ x, y, z, h: (track.worldId === 'mellerdall' ? 0.9 : 0.6) * (0.7 + 0.7 * rng()), slim: 1.1, a: rng() * 6.3, tint: low(rng()) })));
  plant('bush', scatter(BUSHES[track.worldId], 3.5, 30, (x, y, z) => ({ x, y: y - 0.1, z, h: 1.1 + 1.3 * rng(), slim: 1.1, a: rng() * 6.3, tint: low(rng()) })));
  // ---- vineyards: fields of rows beside the road
  if (rows) {
    const list = [], [nx, nz] = rows;
    for (let n = 0; n < 26; n++) {
      const i = Math.floor(rng() * main.n), side = rng() < 0.5 ? -1 : 1, d = side * (main.hw[i] + 24), cx = main.x[i] - main.tz[i] * d, cz = main.z[i] + main.tx[i] * d;
      const p0 = Math.round((cx * nx + cz * nz) / 3.2) * 3.2;
      for (let r = -4; r <= 4; r++) for (let u = -11; u <= 11; u++) {
        const q = p0 + r * 3.2, along = -cx * nz + cz * nx + u * 1.75, x = q * nx - along * nz, z = q * nz + along * nx;
        if (near.free(x, z, 9) < 2.6 || list.some((e) => e.key === `${Math.round(q)}/${Math.round(along / 1.75)}`) || S.waterAt(x, z) > S.land(x, z) - 0.5) continue;
        const y = S.land(x, z); if (track.props.some((p) => Math.abs(p.x - x) < p.l / 2 + 3 && Math.abs(p.z - z) < p.l / 2 + 3)) continue;
        list.push({ key: `${Math.round(q)}/${Math.round(along / 1.75)}`, x, y, z, h: 1.45, slim: 0.72, a: Math.atan2(-nx, -nz) + Math.PI, tint: mix(rng()) });
      }
      if (list.length > 2600 * share) break;
    }
    plant('vine', list);
  }
  return { meshes: out, material: foliage.material };
}
