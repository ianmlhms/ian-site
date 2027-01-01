/* Ground, road, water, bridges, rails and the far hills: the picture of exactly what the physics uses (track.surface, track.ribbons). */
import { createRng, fbm } from '../../lux-roam/noise.js';
import { edgeOf } from '../track.js';
import { Frame, METAL, BOARDS, STONE, STROKES, mul } from './soup.js';
import { landMaterial, plainMaterial, roadMaterial, waterMaterial } from './materials.js';

const T = window.THREE;
const BLOCK = 28;                      // cells of ground in one mesh
/** How bright the street lamps are at a place (baked into the corners). */
export const lampsAt = (track, x, z) => track.lamps.reduce((sum, l) => { const c = Math.cos(l.a), s = Math.sin(l.a), d = (x - l.x - c * 1.6) ** 2 + (z - l.z - s * 1.6) ** 2; return d < 400 ? sum + 1.25 / (1 + d * d * 0.00035) - 0.008 : sum; }, 0);
const attr = (a, n) => new T.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n);

/** The land in square blocks (so that what is behind the camera is not drawn). */
export function groundMeshes(track, env, tex, look, rows) {
  const { surface: S, near } = track, { cols, rows: lines, cell, heights, x0, z0 } = S, N = cols * lines;
  const nor = new Float32Array(N * 3), info = new Float32Array(N * 3);
  const at = (i, k) => heights[Math.min(lines - 1, Math.max(0, k)) * cols + Math.min(cols - 1, Math.max(0, i))];
  for (let k = 0; k < lines; k++) for (let i = 0; i < cols; i++) {
    const o = k * cols + i, gx = (at(i + 1, k) - at(i - 1, k)) / (2 * cell), gz = (at(i, k + 1) - at(i, k - 1)) / (2 * cell), l = Math.hypot(gx, 1, gz), x = x0 + i * cell, z = z0 + k * cell;
    nor[o * 3] = -gx / l; nor[o * 3 + 1] = 1 / l; nor[o * 3 + 2] = -gz / l;
    info[o * 3] = near.free(x, z, 20); info[o * 3 + 2] = lampsAt(track, x, z);
    const water = S.waterAt(x, z); info[o * 3 + 1] = water > -1e8 ? Math.min(1, Math.max(0, (water + 1.6 - heights[o]) / 1.6)) : 0;
  }
  const material = landMaterial(env, tex, look, rows), out = [];
  material.userData.casts = true;
  for (let bk = 0; bk < lines - 1; bk += BLOCK) for (let bi = 0; bi < cols - 1; bi += BLOCK) {
    const w = Math.min(BLOCK, cols - 1 - bi), h = Math.min(BLOCK, lines - 1 - bk), n = (w + 1) * (h + 1), p = new Float32Array(n * 3), q = new Float32Array(n * 3), e = new Float32Array(n * 3), idx = [];
    for (let k = 0, v = 0; k <= h; k++) for (let i = 0; i <= w; i++, v++) {
      const o = (bk + k) * cols + bi + i;
      p[v * 3] = x0 + (bi + i) * cell; p[v * 3 + 1] = heights[o]; p[v * 3 + 2] = z0 + (bk + k) * cell;
      for (let c = 0; c < 3; c++) { q[v * 3 + c] = nor[o * 3 + c]; e[v * 3 + c] = info[o * 3 + c]; }
      if (i < w && k < h) { const a = v, b = v + 1, c = v + w + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', attr(p, 3)); g.setAttribute('normal', attr(q, 3)); g.setAttribute('near', attr(e, 3)); g.setIndex(idx); g.computeBoundingSphere();
    out.push(new T.Mesh(g, material));
  }
  return out;
}

/** The ribbons of the road and the sloping edge beside them. */
export function roadMeshes(track, env, tex, brush, look, sign, land) {
  const road = { p: [], n: [], lane: [], kerb: [], i: [] }, edge = { p: [], n: [], near: [], i: [] };
  for (const r of track.ribbons) {
    const main = r === track.main, up = (i) => { const a = edgeOf(r, Math.max(0, i - 1), 0), b = edgeOf(r, Math.min(r.n - 1, i + 1), 0), s = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[2] - a[2]) || 1), n = [-r.tx[i] * s + r.tz[i] * r.bank[i], 1, -r.tz[i] * s - r.tx[i] * r.bank[i]], l = Math.hypot(...n); return n.map((v) => v / l); };
    let along = 0;
    for (let i = 0; i < r.n - 1; i++) {
      const step = Math.hypot(r.x[i + 1] - r.x[i], r.z[i + 1] - r.z[i]);
      if (!r.gap[i]) {
        const base = road.p.length / 3, sharp = (k) => (main ? track.K[k] : 0);
        for (const [k, s] of [[i, along], [i + 1, along + step]]) for (const side of [-1, 0, 1]) {
          road.p.push(...edgeOf(r, k, side)); if (side === 0) { road.p[road.p.length - 2] = r.y[k]; }
          road.n.push(...up(k)); road.lane.push(side * r.hw[k], s, r.hw[k], r.mat[i]); road.kerb.push(r.mat[i] === 0 && Math.abs(sharp(k)) > 0.0125 ? 1 : 0, lampsAt(track, r.x[k], r.z[k]));
        }
        road.i.push(base, base + 1, base + 3, base + 1, base + 4, base + 3, base + 1, base + 2, base + 4, base + 2, base + 5, base + 4);
        if (!r.deck[i] && !r.deck[i + 1]) for (const s of [-1, 1]) {
          const b = edge.p.length / 3; edge.p.push(...edgeOf(r, i, s, -0.05, 0.02), ...edgeOf(r, i + 1, s, -0.05, 0.02), ...edgeOf(r, i + 1, s, 1.8, 0.42), ...edgeOf(r, i, s, 1.8, 0.42));
          for (let k = 0; k < 4; k++) { edge.n.push(...up(i)); edge.near.push(k < 2 ? 0 : 1.8, 0, lampsAt(track, r.x[i], r.z[i])); }
          edge.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      }
      along += step;
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', attr(road.p, 3)); g.setAttribute('normal', attr(road.n, 3)); g.setAttribute('lane', attr(road.lane, 4)); g.setAttribute('kerb', attr(road.kerb, 2)); g.setIndex(road.i);
  const e = new T.BufferGeometry(); e.setAttribute('position', attr(edge.p, 3)); e.setAttribute('normal', attr(edge.n, 3)); e.setAttribute('near', attr(edge.near, 3)); e.setIndex(edge.i);
  const verge = land.clone(); verge.uniforms = land.uniforms; verge.side = T.DoubleSide; verge.userData.casts = false;
  return [new T.Mesh(g, roadMaterial(env, tex, brush, look, sign)), new T.Mesh(e, verge)];
}

export function waterMeshes(track, env, tex, look) {
  const material = waterMaterial(env, tex, look), out = [];
  for (const p of track.ponds) {
    const g = new T.CircleGeometry(1, 40); g.rotateX(-Math.PI / 2); g.scale(p.along * 1.35, 1, p.across * 1.35);
    const m = new T.Mesh(g, material); m.position.set(p.x, p.level, p.z); m.rotation.y = -Math.atan2(p.s, p.c); m.updateMatrix(); g.applyMatrix4(m.matrix); m.position.set(0, 0, 0); m.rotation.y = 0; out.push(m);
  }
  if (track.river) { const g = new T.PlaneGeometry(4200, 4200); g.rotateX(-Math.PI / 2); const m = new T.Mesh(g, material); m.position.y = -0.02; out.push(m); }
  return out;
}

/** What carries the road over water and roads: beams, piers, and the rails at its edges. `soupAt(x, z)` gives the soup of the place. */
export function buildBridges(track, soupAt, look, world) {
  const S = track.surface, steel = world === 'minett' || world === 'schmelz', stone = world === 'stad' || world === 'musel';
  const colour = look.deck, kind = steel ? METAL : stone ? STONE : BOARDS, thick = stone ? 1.1 : 0.55;
  for (const r of track.ribbons) {
    const roofs = track.alts.find((a) => a.ribbon === r && a.kind === 'roof'), onRoof = (i) => roofs && roofs.spot.roofs.some(([a, b]) => i >= a - 1 && i <= b);
    for (let i = 0; i < r.n - 1; i++) {
      if (!(r.deck[i] && r.deck[i + 1]) || r.gap[i] || onRoof(i)) continue;
      const soup = soupAt(r.x[i], r.z[i]), low = mul(colour, 0.72), ends = (!r.deck[i - 1] || r.gap[i - 1]) ? i : (r.gap[i + 1] || !r.deck[i + 2]) ? i + 1 : -1;
      for (const s of [-1, 1]) { const a = edgeOf(r, i, s, 0.12), b = edgeOf(r, i + 1, s, 0.12), c = edgeOf(r, i + 1, s, 0.12, thick), d = edgeOf(r, i, s, 0.12, thick); soup.face([a, b, c, d], [colour, colour, low, low], kind, 0, [-r.tz[i] * s, 0, r.tx[i] * s]); }
      soup.face([edgeOf(r, i, -1, 0.12, thick), edgeOf(r, i, 1, 0.12, thick), edgeOf(r, i + 1, 1, 0.12, thick), edgeOf(r, i + 1, -1, 0.12, thick)], mul(colour, 0.55), kind, 0, [0, -1, 0]);
      if (ends >= 0) soup.face([edgeOf(r, ends, -1, 0.12), edgeOf(r, ends, 1, 0.12), edgeOf(r, ends, 1, 0.12, thick), edgeOf(r, ends, -1, 0.12, thick)], colour, kind);
      if (i % 5 !== 2) continue;
      // a pier down to the ground or the bed of the water, unless another road runs under here
      const g = S.land(r.x[i], r.z[i]), top = r.y[i] - thick, deep = top - g;
      if (deep < 1 || crossedBelow(track, r, i)) continue;
      const f = new Frame(soup, r.x[i], g - 1, r.z[i], Math.atan2(r.tz[i], r.tx[i])), h = deep + 1, w = r.hw[i];
      if (stone) { f.box(-0.9, 0.9, 0, h, -w + 0.3, w - 0.3, colour, STONE, { foot: 0.7 }); f.box(-1.3, 1.3, h - 0.5, h, -w, w, colour, STONE); } else {
        const post = steel ? 0.2 : 0.17, c = steel ? [0.36, 0.38, 0.40] : mul(look.wood, 0.85), k = steel ? METAL : BOARDS;
        for (const s of [-1, 1]) f.beam([0, 0, s * (w + 0.4)], [0, h, s * (w - 0.5)], post, c, k); f.beam([0, h - 0.2, -w], [0, h - 0.2, w], post, c, k);
        for (let y = h - 0.5; y > 1.5; y -= 4) { const q = Math.max(0.2, y - 4); f.beam([0, y, -w + 0.4], [0, q, w], post * 0.6, c, k); f.beam([0, y, w - 0.4], [0, q, -w], post * 0.6, c, k); }
      }
    }
  }
  // rails: posts and a band
  const wood = world === 'mellerdall' || world === 'wanter';
  track.rails.forEach(({ a, b, deck }, n) => {
    const soup = soupAt(a[0], a[2]), yaw = Math.atan2(b[2] - a[2], b[0] - a[0]), side = [-Math.sin(yaw), 0, Math.cos(yaw)], up = (p, y, o) => [p[0] + side[0] * o, p[1] + y, p[2] + side[2] * o];
    if (deck && stone) { for (const o of [-0.16, 0.16]) soup.face([up(a, -0.1, o), up(b, -0.1, o), up(b, 0.75, o), up(a, 0.75, o)], colour, STONE, 0, side.map((v) => v * o)); soup.face([up(a, 0.75, -0.2), up(b, 0.75, -0.2), up(b, 0.75, 0.2), up(a, 0.75, 0.2)], mul(colour, 1.1), STONE, 0, [0, 1, 0]); return; }
    const c = wood ? look.wood : [0.80, 0.82, 0.83], k = wood ? BOARDS : METAL, red = !wood && Math.floor(n / 2) % 4 === 0 ? look.signRgb : c;
    for (const o of [-0.07, 0.07]) soup.face([up(a, 0.42, o), up(b, 0.42, o), up(b, 0.76, o), up(a, 0.76, o)], red, k, 0, side.map((v) => v * o));
    soup.face([up(a, 0.76, -0.07), up(b, 0.76, -0.07), up(b, 0.76, 0.07), up(a, 0.76, 0.07)], mul(red, 1.1), k, 0, [0, 1, 0]);
    if (n % 2 === 0) new Frame(soup, a[0], a[1] - 0.6, a[2], yaw).box(-0.07, 0.07, 0, 1.3, -0.07, 0.07, mul(c, 0.7), k);
  });
}
function crossedBelow(track, r, i) {
  const { main } = track;
  for (let k = 0; k < main.n; k++) if (r.y[i] - main.y[k] > 4 && Math.hypot(main.x[k] - r.x[i], main.z[k] - r.z[i]) < main.hw[k] + 1.6) return true;
  return false;
}

/** The country beyond the map: a wide coarse ring that rises to hills, in the colours of the distance. */
export function farLand(track, env, look, world) {
  const S = track.surface, x1 = S.x0 + (S.cols - 1) * S.cell, z1 = S.z0 + (S.rows - 1) * S.cell, cx = (S.x0 + x1) / 2, cz = (S.z0 + z1) / 2, rx = (x1 - S.x0) / 2, rz = (z1 - S.z0) / 2, RINGS = 15, SIDES = 96;
  const p = [], c = [], idx = [], rng = createRng(track.seed), shift = rng() * 1000;
  for (let k = 0; k <= RINGS; k++) for (let i = 0; i < SIDES; i++) {
    // the first ring lies on the edge of the map, the last far outside
    const a = (i / SIDES) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), q = Math.min(Math.abs(rx / (ca || 1e-9)), Math.abs(rz / (sa || 1e-9))), t = k / RINGS, far = Math.max(0, k - 1) ** 1.7 * 17, d = q + far - (k === 0 ? 10 : 2);
    const x = cx + ca * d, z = cz + sa * d, inside = Math.min(1, Math.max(0, far / 500));
    let y = k < 2 ? S.land(Math.min(x1 - 1, Math.max(S.x0 + 1, x)), Math.min(z1 - 1, Math.max(S.z0 + 1, z))) - (k === 0 ? 2.5 : 0.4) : track.land(x, z) * (1 - inside * 0.6);
    const water = track.river && x * track.river.nx + z * track.river.nz < track.river.d;
    const ridge = Math.abs(fbm(ca * 2.4 + shift, sa * 2.4 + t * 1.6, 1, 4, 5));
    const rise = Math.min(1, far / 900), jag = world === 'wanter' ? 1.5 : 1;
    if (!water || far > 620) y += look.hills * rise * rise * (0.35 + jag * 1.5 * ridge) * (water ? 0.9 : 1);
    p.push(x, y, z); const m = Math.min(1, far / 800), base = look.land.a, tone = 0.92 + 0.2 * fbm(x, z, 90, 2, 3);
    const high = world === 'wanter' && y > 120 ? 1 : 0;
    for (let j = 0; j < 3; j++) c.push((base[j] * (1 - m) + (look.far[0][j] * (1 - ridge) + look.far[1][j] * ridge) * m) * tone * (1 - 0) + high * 0.1);
    if (k < RINGS) { const a0 = k * SIDES + i, b0 = k * SIDES + ((i + 1) % SIDES); idx.push(a0, b0, a0 + SIDES, b0, b0 + SIDES, a0 + SIDES); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', attr(p, 3)); g.setAttribute('color', attr(c, 3)); g.setAttribute('info', attr(new Float32Array((p.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export { STROKES, plainMaterial };
