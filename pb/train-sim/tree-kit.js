/* Lokféierer: painted tree kit (geometry + leaf pictures + material) for the landscape, the station patches and the tram's LiDAR trees.
 *   TS.treeKit.create({ decorate, antialias }) -> { geos: { oak: [lod0, lod1, lod2], ... }, meta: { oak: { h, r } }, material, shadowMaterial, species, dispose() }
 *
 * A crown is one lumpy shell with sprays of leaves around it (the look of Lux Roam).  The leaves are painted on a canvas (no photo); the shader frays the outline of the
 * shell, cuts gaps between the twigs and lets the light run round the crown.  Three levels of detail share one material: near (~500 triangles), mid, far (~25).
 * Geometry is unit-per-metre (trunk base at y = 0), so the landscape's scale ranges (SPECIES_SCALE) apply. */
window.TS = window.TS || {};
(function (TS) {
  'use strict';
  const T = THREE;
  const ATLAS = 512;
  const TILES = { c0: [0, 0, 256, 256], c1: [256, 0, 256, 256], c2: [0, 256, 256, 256], bark: [256, 256, 128, 256], birch: [384, 256, 128, 256] };
  const WHITE = [504, 250];
  const BARE = 0, CROWN = 1, SPRAY = 2, SKIRT = 3;      // kinds of surface (attribute aKind)
  const SPECIES = ['oak', 'beech', 'birch', 'spruce', 'poplar', 'bush', 'tuft'];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function hash2(x, y) {
    let h = Math.imul(Math.round(x) | 0, 374761393) + Math.imul(Math.round(y) | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const hash3 = (x, y, z) => hash2(x * 73 + z * 19, y * 131 + z * 7 + 5);
  /* smooth 3D value noise in [0, 1] */
  function vn3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const h = (a, b, c) => hash3(xi + a, yi + b, zi + c);
    return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
  }
  function mulberry(seed) {
    let a = seed | 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

  /* ---------------------------------------------------------------- the pictures (painted on a canvas; the tone is the light on a leaf) */
  function leaf(g, x, y, size, turn, tone) {
    g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.beginPath(); g.moveTo(-size, 0); g.quadraticCurveTo(0, -size * 0.62, size, 0); g.quadraticCurveTo(0, size * 0.62, -size, 0); g.fill(); g.restore();
  }
  /* one spray of leaves with a free outline, for the cards around a crown */
  function paintSpray(g, ox, oy, size, seed) {
    const r = mulberry(seed), lobes = 4 + Math.floor(r() * 3), ph = r() * 6.3, N = 300;
    g.save(); g.beginPath(); g.rect(ox, oy, size, size); g.clip();
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.62) * size * 0.42 * (0.76 + 0.24 * Math.sin(a * lobes + ph)), y = Math.sin(a) * d * 0.92;
      const tone = 96 + 66 * (0.5 - y / size) + (i / N) * 50 + r() * 40;
      leaf(g, ox + size / 2 + Math.cos(a) * d, oy + size / 2 + y, 9 + r() * 8, r() * Math.PI, tone | 0);
    }
    g.restore();
  }
  /* a tile of leaves over dark gaps for the crown itself: the dark gaps are cut out at the outline */
  let coverTex = null;
  function cover() {
    if (coverTex) return coverTex;
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), r = mulberry(91);
    g.fillStyle = 'rgb(40,40,40)'; g.fillRect(0, 0, S, S);
    const clumps = Array.from({ length: 13 }, () => [r() * S, r() * S, 34 + r() * 26]);
    for (let i = 0; i < 1500; i++) {
      const [cx, cy, rad] = clumps[i % clumps.length], a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      const tone = 92 + 70 * clamp(0.5 - (y - cy) / (1.8 * rad), 0, 1) + (i / 1500) * 46 + r() * 40, size = 5 + r() * 5, turn = r() * Math.PI;   // each clump is lit from above
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -12 && x + dx < S + 12 && y + dy > -12 && y + dy < S + 12) leaf(g, x + dx, y + dy, size, turn, tone | 0);
    }
    coverTex = new T.CanvasTexture(c);
    coverTex.colorSpace = T.NoColorSpace; coverTex.wrapS = coverTex.wrapT = T.RepeatWrapping; coverTex.anisotropy = 2;
    return coverTex;
  }
  function paintBark(g, ox, oy, w, h, seed, birch) {
    const r = mulberry(seed);
    g.fillStyle = birch ? 'rgb(236,234,226)' : 'rgb(196,190,182)'; g.fillRect(ox, oy, w, h);
    if (birch) {
      for (let i = 0; i < 70; i++) { const x = ox + r() * (w - 20), y = oy + r() * h, ww = 8 + r() * 22; g.fillStyle = `rgba(36,34,32,${0.55 + r() * 0.4})`; g.fillRect(x, y, ww, 2 + r() * 4); }
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(200,196,184,0.5)'; g.fillRect(ox + r() * w, oy + r() * h, 3 + r() * 6, 10 + r() * 26); }
    } else {
      for (let i = 0; i < 90; i++) { const x = ox + r() * w, y = oy + r() * h, l = 30 + r() * 90; g.fillStyle = `rgba(${40 + r() * 30 | 0},${34 + r() * 26 | 0},${28 + r() * 20 | 0},${0.35 + r() * 0.35})`; g.fillRect(x, y, 2 + r() * 3, l); }
      for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(255,248,235,0.28)'; g.fillRect(ox + r() * w, oy + r() * h, 2 + r() * 2, 14 + r() * 50); }
    }
  }
  let atlasTex = null;
  function atlas() {
    if (atlasTex) return atlasTex;
    const c = document.createElement('canvas'); c.width = c.height = ATLAS;
    const g = c.getContext('2d');
    g.clearRect(0, 0, ATLAS, ATLAS);
    ['c0', 'c1', 'c2'].forEach((k, i) => paintSpray(g, TILES[k][0], TILES[k][1], 256, 11 + 12 * i));
    paintBark(g, TILES.bark[0], TILES.bark[1], TILES.bark[2], TILES.bark[3], 5, false);
    paintBark(g, TILES.birch[0], TILES.birch[1], TILES.birch[2], TILES.birch[3], 9, true);
    g.fillStyle = '#fff'; g.fillRect(WHITE[0] - 5, WHITE[1] - 5, 10, 10);       // a pure white texel block: geometry that only wants its vertex colours (grass tufts)
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.NoColorSpace;          // painted values multiply the vertex colours directly
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping; tex.anisotropy = 2;
    tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
    atlasTex = tex;
    return tex;
  }
  /* uv of a point inside a tile: (a, b) in 0..1 of the tile rectangle */
  const tileUv = (tile, a, b, inset) => { const t = TILES[tile], ins = inset === undefined ? 1.5 : inset; return [(t[0] + ins + a * (t[2] - 2 * ins)) / ATLAS, 1 - (t[1] + ins + b * (t[3] - 2 * ins)) / ATLAS]; };

  /* ---------------------------------------------------------------- geometry builder */
  class GB {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.k = []; this.i = []; }
    get count() { return this.p.length / 3; }
    vert(x, y, z, nx, ny, nz, uv, col, kind) { this.k.push(kind || BARE); this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(uv[0], uv[1]); this.c.push(col.r, col.g, col.b); return this.count - 1; }
    tri(a, b, c) { this.i.push(a, b, c); }
    geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('aKind', new T.Float32BufferAttribute(this.k, 1));
      g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      return g;
    }
  }
  const col3 = (r, g, b) => ({ r, g, b });
  const C = (hex) => new T.Color(hex);
  const mix = (a, b, t) => col3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
  const shadeC = (c, k) => col3(c.r * k, c.g * k, c.b * k);

  /* welded icosphere (shared vertices, so the normals can be smooth) */
  const icoCache = new Map();
  function icoSphere(detail) {
    if (icoCache.has(detail)) return icoCache.get(detail);
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => norm3(v[0], v[1], v[2]));
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 0; d < detail; d++) {
      const mid = new Map(), nf = [];
      const m = (a, b) => { const k = a < b ? a * 100000 + b : b * 100000 + a; let id = mid.get(k); if (id === undefined) { const p = norm3(V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]); id = V.length; V = V.concat([p]); mid.set(k, id); } return id; };
      F.forEach(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); });
      F = nf;
    }
    const out = { V, F };
    icoCache.set(detail, out);
    return out;
  }

  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  /* A lumpy shell of leaves around (0, cy, 0) with sprays of leaves on it.  Its normals point away from the middle of the crown, so the light runs round it.
     c: cy, r (radius), up, down (reach above / below the middle), limbs (how many bulges), seed, leaves (size of a leaf tile in m), card (size of a spray in m), colour: [r, g, b] */
  function addCrown(gb, c, detail, sprays) {
    const rnd = mulberry(c.seed * 6151 + 3), { V, F } = icoSphere(detail);
    const limbs = Array.from({ length: c.limbs }, (_, i) => {
      const a = i * 2.39996 + rnd(), y = -0.55 + (1.5 * i) / c.limbs, r = Math.sqrt(1 - y * y);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    const reach = (d) => {      // egg shaped, pushed out where a limb carries it
      const near = Math.max(...limbs.map((q) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2]));
      const k = (0.68 + 0.32 * near ** 6) * (0.9 + 0.2 * vn3(d[0] * 2.6 + c.seed, d[1] * 2.6, d[2] * 2.6)), r = c.r * (1 - 0.14 * d[1]) * k;
      return [d[0] * r, c.cy + d[1] * (d[1] < 0 ? c.down : c.up) * k, d[2] * r];
    };
    const P = V.map(reach), top = c.cy + c.up, low = c.cy - c.down;
    const normal = (p) => norm3(p[0] / c.r, (p[1] - c.cy) / (c.up + c.down) * 2 + 0.06, p[2] / c.r);
    const colour = (p, k) => { const t = k * (0.7 + 0.42 * clamp((p[1] - low) / (top - low), 0, 1)); return col3(c.colour[0] * t, c.colour[1] * t, c.colour[2] * t); };
    F.forEach((f) => {
      const q = f.map((i) => P[i]), n = cross(q[1].map((v, i) => v - q[0][i]), q[2].map((v, i) => v - q[0][i])).map(Math.abs);
      const [u, v] = n[1] >= n[0] && n[1] >= n[2] ? [0, 2] : n[0] >= n[2] ? [2, 1] : [0, 1];      // the leaves are painted on from the side the face looks to
      gb.tri(...q.map((p) => gb.vert(...p, ...normal(p), [p[u] / c.leaves, p[v] / c.leaves], colour(p, 1), CROWN)));
    });
    for (let i = 0; i < sprays; i++) {
      const y = 1 - (1.74 * (i + 0.5)) / sprays, a = i * 2.39996 + rnd() * 0.5, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * r, y, Math.sin(a) * r];
      const m = reach(d).map((v, j) => (j === 1 ? c.cy + (v - c.cy) * 0.95 : v * 0.95)), facing = norm3(...d.map((v) => v + (rnd() - 0.5) * 1.3)), s = (c.card / 2) * (0.8 + 0.5 * rnd());
      const side = norm3(...cross([0, 1, 0.01], facing)), up = cross(facing, side), tile = 'c' + Math.floor(rnd() * 3), n = normal(m), cc = colour(m, 0.96 + 0.16 * rnd());
      const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => gb.vert(...m.map((w, j) => w + s * (u * side[j] + v * up[j])), ...n, tileUv(tile, (u + 1) / 2, (1 - v) / 2, 1), cc, SPRAY));
      gb.tri(id[0], id[1], id[2]); gb.tri(id[0], id[2], id[3]);
    }
  }

  /* tapered tube through centre points with radii; smooth radial normals.  tile = 'bark' | 'birch' */
  function addTube(gb, pts, radii, segs, color, tile) {
    const base = gb.count, rings = pts.length;
    for (let k = 0; k < rings; k++) {
      const p = pts[k], q = pts[Math.min(rings - 1, k + 1)], o = pts[Math.max(0, k - 1)];
      const ax = norm3(q[0] - o[0], q[1] - o[1], q[2] - o[2]);
      let t1 = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : norm3(-ax[2], 0, ax[0]);
      const t2 = [ax[1] * t1[2] - ax[2] * t1[1], ax[2] * t1[0] - ax[0] * t1[2], ax[0] * t1[1] - ax[1] * t1[0]];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const nx = t1[0] * ca + t2[0] * sa, ny = t1[1] * ca + t2[1] * sa, nz = t1[2] * ca + t2[2] * sa;
        const c = color(p[1], k / (rings - 1));
        gb.vert(p[0] + nx * radii[k], p[1] + ny * radii[k], p[2] + nz * radii[k], nx, ny * 0.4 + 0.2, nz, tileUv(tile, s / segs, k / (rings - 1), 2), c);
      }
    }
    for (let k = 0; k < rings - 1; k++) for (let s = 0; s < segs; s++) {
      const a = base + k * (segs + 1) + s, b = a + 1, c = a + segs + 1, d = c + 1;
      gb.tri(a, c, b); gb.tri(b, c, d);
    }
  }

  /* ---------------------------------------------------------------- species */
  const BARK = { oak: '#8a7460', beech: '#98897b', birch: '#ffffff', spruce: '#7a6450', poplar: '#8a7c6a', bush: '#7a6450' };
  const trunkColor = (sp) => { const c = C(BARK[sp]); return (y, t) => shadeC(c, lerp(0.7, 1, smooth(0, 0.3, t))); };

  /* [faces of the crown (icosphere detail), sprays as a share of def.sprays, sides of the trunk] per level of detail */
  const LODS = [[2, 1, 7], [1, 0.3, 5], [0, 0, 3]];
  function broadSpecies(sp, def) {
    return LODS.map(([detail, share, sides], lod) => {
      const gb = new GB(), tile = sp === 'birch' ? 'birch' : 'bark', tc = trunkColor(sp), { pts, radii } = def.trunk, last = pts.length - 1;
      if (lod === 0) {
        addTube(gb, pts, radii, sides, tc, tile);
        (def.limbs || []).forEach((l) => addTube(gb, l.pts, l.radii, 5, tc, tile));
      } else addTube(gb, [pts[0], pts[last]], [radii[0] * 0.85, radii[last]], sides, tc, tile);
      addCrown(gb, def.crown, detail, Math.round(def.sprays * share));
      return gb.geometry();
    });
  }

  /* a spruce: skirts of branches around a straight stem, the needles hang from the hem of each */
  function spruceSpecies() {
    const NEEDLE = [0.085, 0.165, 0.095], TWIGS = 3;
    return [[8, 9], [6, 7], [3, 5]].map(([tiers, sides], lod) => {
      const gb = new GB(), rnd = mulberry(4421);
      addTube(gb, [[0, 0, 0], [0, 2.2, 0]], [0.27, 0.19], lod === 2 ? 3 : 5, trunkColor('spruce'), 'bark');
      for (let k = 0; k < tiers; k++) {
        const t = k / tiers, low = 0.9 + 7.0 * t, high = Math.min(9, low + (lod === 2 ? 3.6 : 2.5 - t * 0.6) + 0.3), r = lerp(2.2, 0.7, t);
        const ring = Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2 + k * 0.9, q = r * (0.86 + 0.26 * rnd()); return [Math.cos(a) * q, low + 0.35 * (rnd() - 0.5), Math.sin(a) * q]; });
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % sides], tone = (0.86 + 0.24 * rnd()) * lerp(0.82, 1.12, t), base = shadeC(col3(...NEEDLE), tone * 0.72), tip = shadeC(col3(...NEEDLE), tone * 1.3);
          const n = (v) => norm3(v[0], r * 0.6, v[2]), m = norm3(p[0] + q[0], r * 1.1, p[2] + q[2]);
          gb.tri(gb.vert(...p, ...n(p), [i * TWIGS, 0], base, SKIRT), gb.vert(0, high, 0, ...m, [(i + 0.5) * TWIGS, 1], tip, SKIRT), gb.vert(...q, ...n(q), [(i + 1) * TWIGS, 0], base, SKIRT));
        });
      }
      return gb.geometry();
    });
  }

  /* grass tuft of the verge (cab-view texture): 3 blades near, 2 crossed quads mid, nothing far (meta.range) */
  function tuftSpecies() {
    const out = [], lo = C('#5d8a34'), hi = C('#b6c760');
    const mk = (lod) => {
      const gb = new GB(), uv = [WHITE[0] / ATLAS, 1 - WHITE[1] / ATLAS], blades = lod === 0 ? [[0.12, 0, 0], [0.4, 2.1, 0.1], [-0.38, 4.2, -0.1]] : [[0.2, 0.4, 0], [-0.2, 2.2, 0]];
      blades.forEach(([tilt, rot, off], i) => {
        const h = 0.55 + i * 0.06, w = lod === 0 ? 0.09 : 0.12, sides = lod === 0 ? 3 : 2, cr = Math.cos(rot), sr = Math.sin(rot);
        const rotY = (x, y, z) => [x * cr + z * sr, y, -x * sr + z * cr];
        const ring = [];
        for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, q = rotY(off * 0.2 + Math.cos(a) * w, 0, Math.sin(a) * w); ring.push(gb.vert(q[0], q[1], q[2], 0, 1, 0, uv, lo)); }
        const t = rotY(off * 0.2 - Math.sin(tilt) * h, Math.cos(tilt) * h, 0), tip = gb.vert(t[0], t[1], t[2], 0, 1, 0, uv, hi);
        for (let k = 0; k < sides; k++) gb.tri(ring[k], tip, ring[(k + 1) % sides]);
      });
      return gb.geometry();
    };
    out.push(mk(0), mk(1), mk(1));
    return out;
  }

  const limb = (y, a, out, rise, r) => ({ pts: [[0, y, 0], [Math.cos(a) * out * 0.5, y + rise * 0.45, Math.sin(a) * out * 0.5], [Math.cos(a) * out, y + rise, Math.sin(a) * out]], radii: [r, r * 0.7, r * 0.4] });
  /* colour = linear albedo of the leaves */
  const DEFS = {
    oak: { sprays: 64, trunk: { pts: [[0, 0, 0], [0, 0.45, 0], [0, 1.6, 0.05], [0, 3.6, 0.1]], radii: [0.46, 0.33, 0.26, 0.2] },
      limbs: [limb(1.9, 0.4, 1.5, 1.5, 0.14), limb(2.1, 2.5, 1.5, 1.4, 0.14), limb(2.3, 4.5, 1.4, 1.5, 0.12)],
      crown: { seed: 1, cy: 4.7, r: 3.5, up: 3.4, down: 2.5, limbs: 11, leaves: 4.0, card: 2.0, colour: [0.178, 0.262, 0.072] } },
    beech: { sprays: 60, trunk: { pts: [[0, 0, 0], [0, 0.5, 0], [0, 1.9, 0], [0, 4, 0]], radii: [0.36, 0.26, 0.21, 0.16] },
      limbs: [limb(2.0, 1.0, 0.9, 1.6, 0.11), limb(2.3, 3.2, 0.9, 1.6, 0.11)],
      crown: { seed: 5, cy: 4.9, r: 2.5, up: 3.9, down: 3.2, limbs: 10, leaves: 3.6, card: 1.75, colour: [0.215, 0.305, 0.088] } },
    birch: { sprays: 46, trunk: { pts: [[0, 0, 0], [0.05, 1.5, 0], [0, 3.0, 0.05], [-0.05, 5, 0]], radii: [0.17, 0.13, 0.11, 0.07] },
      limbs: [limb(3.0, 0.3, 0.8, 1.3, 0.06)],
      crown: { seed: 9, cy: 4.9, r: 1.95, up: 2.9, down: 2.5, limbs: 9, leaves: 3.2, card: 1.5, colour: [0.27, 0.36, 0.115] } },
    poplar: { sprays: 56, trunk: { pts: [[0, 0, 0], [0, 1.4, 0], [0, 3, 0]], radii: [0.34, 0.26, 0.2] },
      crown: { seed: 13, cy: 6.4, r: 1.4, up: 6.2, down: 5, limbs: 12, leaves: 3.4, card: 1.5, colour: [0.2, 0.3, 0.085] } },
    bush: { sprays: 14, trunk: { pts: [[0, 0, 0], [0, 0.25, 0]], radii: [0.05, 0.04] },
      crown: { seed: 17, cy: 0.55, r: 1.3, up: 0.85, down: 0.65, limbs: 7, leaves: 1.7, card: 0.75, colour: [0.19, 0.285, 0.08] } },
  };
  /* approximate height / crown radius of every species at scale 1 (the station patch maps LiDAR heights onto them) */
  const META = {
    oak: { h: 8, r: 3.4 }, beech: { h: 8.7, r: 2.4 }, birch: { h: 7.7, r: 1.9 }, spruce: { h: 9, r: 2.2 }, poplar: { h: 12.6, r: 1.3 }, bush: { h: 1.4, r: 1.3 },
    tuft: { h: 0.6, r: 0.4, range: [30, 80], noShadow: true },   // range: lod0 / lod1 distance at high quality (scaled with the quality), nothing beyond
  };

  /* Leaves in the Lambert material: painted dabs, a ragged outline instead of straight facets, light that runs round the crown and shines through it. */
  function leafShader(sh) {
    sh.uniforms.uCover = { value: cover() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; uniform sampler2D uCover; float leafTone = 1.0, leafAlpha = 1.0;')
      .replace('#include <map_fragment>', '')
      .replace('#include <normal_fragment_begin>', `
        vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;      // both sides of a leaf are lit the same
        {
          vec3 V = normalize(vViewPosition);
          vec4 card = texture2D(map, vMapUv);
          float away = smoothstep(35.0, 130.0, length(vViewPosition)), dab = texture2D(uCover, vMapUv).r, up = dot(normal, viewMatrix[1].xyz), keep = 1.0;
          if (vKind < 0.5) diffuseColor.rgb *= card.rgb;
          else if (vKind < 1.5) {
            leafTone = dab;
            keep = min(abs(dot(normal, V)) - (0.66 - dab) * mix(1.35, 0.5, away), dab - mix(0.27 + 0.07 * smoothstep(0.2, -0.6, up), 0.0, away));      // frays where the crown turns away, and gaps between the twigs
          } else if (vKind < 2.5) {
            leafTone = card.r / max(card.a, 0.01);
            keep = card.a * smoothstep(0.1, 0.4, abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), V))) - mix(0.5, 0.3, away);      // seen from its edge a card would smear
          } else {
            float comb = abs(fract(vMapUv.x) - 0.5) * 2.0, fine = abs(fract(vMapUv.x * 4.3 + vMapUv.y * 2.0) - 0.5) * 2.0;
            keep = vMapUv.y - mix(0.2 * comb + 0.09 * fine, 0.08, away);
            leafTone = mix(0.36 + 0.3 * fine + 0.22 * (1.0 - comb) * (1.0 - vMapUv.y), 0.56, away);
          }
          if (vKind > 0.5) {
            leafAlpha = clamp(keep / max(fwidth(keep), 0.001) + 0.5, 0.0, 1.0);
            if (leafAlpha < 0.3) discard;
            diffuseColor.rgb *= 0.42 + 1.0 * leafTone;
          }
        }`)
      .replace('#include <lights_lambert_pars_fragment>', T.ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
        float sunSide = dot(geometryNormal, directLight.direction), dotNL = saturate(sunSide);
        if (vKind > 0.5) dotNL = 1.05 * smoothstep(-0.35, 0.95, sunSide) + 0.5 * leafTone * pow(saturate(-dot(geometryViewDir, directLight.direction)), 3.0);`))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = leafAlpha;');
  }

  function create(opts) {
    const o = opts || {};
    const geos = {};
    SPECIES.forEach((sp) => { geos[sp] = sp === 'spruce' ? spruceSpecies() : sp === 'tuft' ? tuftSpecies() : broadSpecies(sp, DEFS[sp]); });
    const material = new T.MeshLambertMaterial({ map: atlas(), vertexColors: true, side: T.DoubleSide });
    material.alphaToCoverage = !!o.antialias;
    const decorated = o.decorate ? o.decorate(material) || material : material;
    const prev = decorated.onBeforeCompile;
    decorated.onBeforeCompile = (sh, renderer) => { if (prev) prev.call(decorated, sh, renderer); leafShader(sh); };
    decorated.customProgramCacheKey = () => 'ts-tree-v2';
    /* the shadow: sprays by their picture, everything else solid */
    const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: atlas(), alphaTest: 0.4, side: T.DoubleSide });
    shadow.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nif (abs(aKind - ${SPRAY}.0) > 0.5) vMapUv = vec2(${(WHITE[0] / ATLAS).toFixed(5)}, ${(1 - WHITE[1] / ATLAS).toFixed(5)});`);
    };
    return {
      geos, meta: META, material: decorated, shadowMaterial: shadow, species: SPECIES.slice(), hash: (x, y) => hash2(x * 131.7, y * 97.3),
      triangles: (sp, lod) => geos[sp][lod].index.count / 3,
      dispose() { SPECIES.forEach((sp) => geos[sp].forEach((g) => g.dispose())); decorated.dispose(); shadow.dispose(); },
    };
  }

  TS.treeKit = Object.freeze({ create, SPECIES, META, hash2 });
})(window.TS);
