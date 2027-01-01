/* Lokféierer: real surroundings of stations, mesh stage (TS.stationSurroundMesh.build).
 * Builds, for one station patch (see station-surround.js), in world coordinates:
 *   - the painted ground: a decal mesh draped on the terrain (4 m grid, 15 cm above it, soft alpha edge) textured from the OSM / LiDAR class map
 *     (asphalt, paving, lawn, meadow, forest floor, gravel, water; no photograph is read or shipped)
 *   - the LOD2 buildings: the real roof and wall faces with painted facades (windows, plaster / brick / cladding by building type), slate / tile / flat roofs
 *   - trees (LiDAR canopy), water, and small street furniture (benches, bus stops, lamps, bins, bike racks)
 * Nothing here is shared with the Luxtram world (luxtram-*.js): the rail stations have their own small renderer. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;

  const GRID_STEP = 4;
  const GROUND_LIFT = 0.15;
  const TEX_W_FULL = 1024;
  const TEX_H_FULL = 2048;
  const EDGE_FADE_X = 30;
  const EDGE_FADE_Z = 50;
  const WIDTH_MARGIN = 4;          // the painted ground stays this far inside the terrain strip
  const BUILDING_MARGIN = 7;
  const SKIRT = 1.6;               // wall foundation below the LOD2 ground line
  const WATER_LIFT = 0.02;
  const TREE_SHARE = { high: 1, medium: 0.6, low: 0.3 };
  /* render colours of the houses: cream and white most of all, now and then a stronger one; abroad lime render (fr) and brick (be) */
  const WALL_COLOURS = {
    lu: ['#f1ead8', '#f5f2ea', '#ead9b4', '#e9e2d2', '#e0c48e', '#f3eee0', '#e6cdb8', '#dcd7ca', '#cfd2cf', '#e8d6a6', '#d6ab7c', '#efe3c6', '#c9d0c0', '#d9b9a8'],
    fr: ['#eadfc4', '#e4d5b2', '#efe8d8', '#d9c7a0', '#e6dccb', '#d8cdb8'],
    be: ['#f0ebe0', '#e4dccb', '#d8d3c8', '#efe4ca'],
    brick: ['#8a5a49', '#96685a', '#79503f', '#a07560'],
    hall: ['#b9bdbe', '#a9afb2', '#c6c2b6', '#8f9a9f', '#aeb5a8', '#9fabb5'],
  };
  const STATION_HALF_W = 8;         // furniture closer to the player's track than this belongs to the platforms
  const RAIL_CLEAR = 3;
  const STEPPED_W = 9;
  const BARE_YARD = new Set(['Metz-Ville', 'Thionville', 'Nancy-Ville', 'Koblenz Hbf', 'Namur', 'Bruxelles-Midi', 'Tréier Hbf', 'Libramont', 'Arlon', 'Cochem', 'Pont-à-Mousson']);
  const SLOPE_FOOT = 2.4;            // on a slope the front starts at most this far above the lowest corner: below it would be a blank wall
  const MAX_BASEMENT = 0.45;        // a building sunk into a slope: at most this share of its height may lie under the ground line of the facade

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth01 = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
  function hash2(x, y) {
    let h = Math.imul(Math.floor(x) | 0, 374761393) + Math.imul(Math.floor(y) | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const xi = Math.floor(x); const yi = Math.floor(y); const xf = x - xi; const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
  }
  const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + vnoise(x * 4.3 + 1, y * 4.3 + 9) * 0.15;
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------------------------------------------------------------- polygon triangulation (ear clipping) */
  function triangulate2(pts) {
    const n = pts.length;
    if (n < 3) return [];
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts[i]; const b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const idx = []; for (let i = 0; i < n; i++) idx.push(i);
    if (area < 0) idx.reverse();
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    const out = [];
    let guard = 0;
    while (idx.length > 3 && guard++ < 4000) {
      let clipped = false;
      for (let k = 0; k < idx.length; k++) {
        const i0 = idx[(k + idx.length - 1) % idx.length]; const i1 = idx[k]; const i2 = idx[(k + 1) % idx.length];
        const a = pts[i0]; const b = pts[i1]; const c = pts[i2];
        if (cross(a, b, c) <= 1e-9) continue;
        let ear = true;
        for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; if (inside(pts[j], a, b, c)) { ear = false; break; } }
        if (!ear) continue;
        out.push(i0, i1, i2); idx.splice(k, 1); clipped = true; break;
      }
      if (!clipped) { out.push(idx[0], idx[1], idx[2]); idx.splice(1, 1); }
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return out;
  }
  /* a planar 3D ring [[x, y, z], ...] -> triangle index list (projected along its dominant normal axis) */
  function triangulate3(ring) {
    let nx = 0; let ny = 0; let nz = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]; const b = ring[(i + 1) % ring.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const ax = Math.abs(nx); const ay = Math.abs(ny); const az = Math.abs(nz);
    const proj = ay >= ax && ay >= az ? (p) => [p[0], p[2]] : ax >= az ? (p) => [p[1], p[2]] : (p) => [p[0], p[1]];
    const tris = triangulate2(ring.map(proj));
    /* a ring whose projection overlaps itself (a strongly warped LOD2 face, ring order broken) triangulates into spikes / ribbons: the triangles must cover the ring's own area */
    const ringArea = Math.hypot(nx, ny, nz) / 2;
    let triArea = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = ring[tris[t]]; const b = ring[tris[t + 1]]; const c = ring[tris[t + 2]];
      const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2]; const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
      triArea += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    if (!(ringArea > 1e-4) || !Number.isFinite(triArea) || Math.abs(triArea - ringArea) > 0.35 * ringArea + 0.05) return { tris: [], normal: [nx, ny, nz] };
    return { tris, normal: [nx, ny, nz] };
  }

  /* ---------------------------------------------------------------- buildings without LOD2 faces: footprint extrusion
   * Patches of other countries (data.extrudeFaceless) carry OSM-only footprints and far buildings as ground ring + eave height h + roof type; the walls rise to base + h and the roof is
   * a gable / hip on the footprint's long axis when the footprint is rectangular enough, else flat.  Returns rings of [x, y, z] like the LOD2 faces. */
  function extrudeFootprint(b) {
    const g = b.ground;
    if (!g || g.length < 3) return { walls: [], roofs: [] };
    const y0 = b.base !== undefined ? b.base : 0;
    const h = Math.max(2.2, b.h || 5);
    const walls = [];
    for (let i = 0; i < g.length; i++) {
      const a = g[i]; const c = g[(i + 1) % g.length];
      if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 0.05) continue;
      walls.push([[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y0 + h, c[1]], [a[0], y0 + h, a[1]]]);
    }
    // long axis from the longest edge
    let best = 0; let bl = 0;
    for (let i = 0; i < g.length; i++) { const a = g[i]; const c = g[(i + 1) % g.length]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > bl) { bl = l; best = i; } }
    const a0 = g[best]; const a1 = g[(best + 1) % g.length];
    const dx = (a1[0] - a0[0]) / (bl || 1); const dz = (a1[1] - a0[1]) / (bl || 1);
    let t0 = Infinity; let t1 = -Infinity; let s0 = Infinity; let s1 = -Infinity;
    g.forEach((p) => { const t = p[0] * dx + p[1] * dz; const s = -p[0] * dz + p[1] * dx; t0 = Math.min(t0, t); t1 = Math.max(t1, t); s0 = Math.min(s0, s); s1 = Math.max(s1, s); });
    let area = 0;
    for (let i = 0; i < g.length; i++) { const a = g[i]; const c = g[(i + 1) % g.length]; area += a[0] * c[1] - c[0] * a[1]; }
    area = Math.abs(area) / 2;
    const rectArea = (t1 - t0) * (s1 - s0);
    const wd = s1 - s0;
    const pitched = (b.roof === 'gable' || b.roof === 'hip') && rectArea > 0 && area / rectArea > 0.8 && wd >= 3 && wd <= 16 && (t1 - t0) >= wd * 0.9;
    if (!pitched) return { walls, roofs: [g.map((p) => [p[0], y0 + h, p[1]])] };
    const rise = Math.min(4.5, 0.62 * wd * 0.5 + 0.4);
    const sm = (s0 + s1) / 2;
    const at = (t, s, y) => [t * dx - s * dz, y, t * dz + s * dx];
    const hip = b.roof === 'hip' ? Math.min(wd * 0.5, (t1 - t0) * 0.35) : 0;
    const r0 = at(t0 + hip, sm, y0 + h + rise); const r1 = at(t1 - hip, sm, y0 + h + rise);
    const A = at(t0, s0, y0 + h); const B = at(t1, s0, y0 + h); const C = at(t1, s1, y0 + h); const D = at(t0, s1, y0 + h);
    const roofs = [[A, B, r1, r0], [C, D, r0, r1]];
    if (hip > 0) { roofs.push([D, A, r0], [B, C, r1]); } else {
      // gable ends: triangles, also as wall faces so they take the facade
      walls.push([A, D, r0], [B, C, r1]);
    }
    return { walls, roofs };
  }

  /* ---------------------------------------------------------------- mesh builder with vertex colours */
  class MB {
    constructor(alpha) { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.alpha = !!alpha; }
    get count() { return this.p.length / 3; }
    get empty() { return this.i.length === 0; }
    vert(x, y, z, nx, ny, nz, col, u, v, a) {
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); if (this.alpha) this.c.push(a === undefined ? 1 : a); this.u.push(u, v);
      return this.count - 1;
    }
    /* every triangle is wound counter-clockwise as seen from its normal's side: a DoubleSide material flips the normal of a back face, so a roof whose triangulation came out clockwise
     * was lit from below (black); LOD2 faces carry an arbitrary ring direction */
    fixWinding() {
      const p = this.p; const n = this.n; const ix = this.i;
      for (let t = 0; t + 2 < ix.length; t += 3) {
        const a = ix[t] * 3; const b = ix[t + 1] * 3; const c = ix[t + 2] * 3;
        const ux = p[b] - p[a]; const uy = p[b + 1] - p[a + 1]; const uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a]; const vy = p[c + 1] - p[a + 1]; const vz = p[c + 2] - p[a + 2];
        const gx = uy * vz - uz * vy; const gy = uz * vx - ux * vz; const gz = ux * vy - uy * vx;
        const dot = gx * (n[a] + n[b] + n[c]) + gy * (n[a + 1] + n[b + 1] + n[c + 1]) + gz * (n[a + 2] + n[b + 2] + n[c + 2]);
        if (dot < 0) { const tmp = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = tmp; }
      }
    }
    geometry() {
      this.fixWinding();
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.c, this.alpha ? 4 : 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
      g.computeBoundingSphere();
      return g;
    }
    box(cx, cy, cz, sx, sy, sz, col, yaw) {
      const hx = sx / 2; const hy = sy / 2; const hz = sz / 2;
      const c = Math.cos(yaw || 0); const s = Math.sin(yaw || 0);
      const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
      const faces = [
        [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 0, -1]], [[hx, -hy, hz], [-hx, -hy, hz], [-hx, hy, hz], [hx, hy, hz], [0, 0, 1]],
        [[-hx, -hy, hz], [-hx, -hy, -hz], [-hx, hy, -hz], [-hx, hy, hz], [-1, 0, 0]], [[hx, -hy, -hz], [hx, -hy, hz], [hx, hy, hz], [hx, hy, -hz], [1, 0, 0]],
        [[-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz], [0, 1, 0]],
      ];
      faces.forEach((f) => {
        const nrm = [f[4][0] * c + f[4][2] * s, f[4][1], -f[4][0] * s + f[4][2] * c];
        const ids = f.slice(0, 4).map((p, k) => { const w = P(p[0], p[1], p[2]); return this.vert(w[0], w[1], w[2], nrm[0], nrm[1], nrm[2], col, k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0); });
        this.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      });
    }
  }

  /* walls carry the numbers TS.paint.house() draws the front from */
  class WallMB extends MB {
    constructor() { super(); this.wall = []; this.house = []; }
    front(x, y, width, eave, kind, seed, floorH, upper) { this.wall.push(x, y, width, eave); this.house.push(kind, seed, floorH, upper ? 1 : 0); }
    geometry() {
      const g = super.geometry();
      g.setAttribute('aWall', new T.Float32BufferAttribute(this.wall, 4));
      g.setAttribute('aHouse', new T.Float32BufferAttribute(this.house, 4));
      return g;
    }
  }

  /* ---------------------------------------------------------------- painted textures */
  const texCache = new Map();
  function canvasTexture(key, w, h, draw, repeat) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    texCache.set(key, t);
    return t;
  }
  function roofTexture(kind) {
    /* W5 roads3: 'glass' = the glazed platform canopy (steel glazing bars round panes of light glass, translucent: the sky shows through, it does not close the view) */
    if (kind === 'glass') {
      return canvasTexture('surf:roof:glass', 128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.fillStyle = 'rgba(196,212,226,0.34)'; c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(70,78,88,0.95)';
        for (let i = 0; i < 4; i++) { c.fillRect(i * (w / 4), 0, 3, h); c.fillRect(0, i * (h / 4), w, 3); }
      }, true);
    }
    return canvasTexture('surf:roof:' + kind, 128, 128, (c, w, h) => {
      const r = mulberry(hashStr(kind));
      const base = { slate: '#6b7078', tile: '#8a5a4a', flat: '#8c8f93', zinc: '#a6adb3' }[kind];
      c.fillStyle = base; c.fillRect(0, 0, w, h);
      if (kind === 'slate' || kind === 'tile') {
        // staggered rows of 0.2 m, every stone its own tone, a dark line where the next row lies on it (the tile is 2.4 m wide)
        const rows = 12; const rowH = h / rows; const cols = kind === 'slate' ? 10 : 8; const cw = w / cols;
        for (let k = 0; k < rows; k++) for (let i = -1; i < cols; i++) {
          const x = (i + (k % 2) * 0.5) * cw; const tone = r();
          c.fillStyle = (tone > 0.5 ? 'rgba(255,250,240,' : 'rgba(10,10,20,') + (Math.abs(tone - 0.5) * 0.3).toFixed(3) + ')'; c.fillRect(x, k * rowH, cw, rowH);
          c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x, k * rowH, 1, rowH);
          c.fillStyle = 'rgba(0,0,0,0.34)'; c.fillRect(x, (k + 1) * rowH - 2, cw, 2);
        }
      } else { for (let i = 0; i < 900; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)'; c.fillRect(r() * w, r() * h, 2, 2); } }
    }, true);
  }
  /* kinds of fronts of TS.paint.house() by building kind */
  const FRONT = { OLD: 0, NEW: 1, FLATS: 2, BRICK: 3, SHOP: 4, HALL: 5 };
  const FRONT_BY_KIND = {
    house: [FRONT.OLD, FRONT.NEW, FRONT.OLD], apartments: [FRONT.FLATS], commercial: [FRONT.SHOP, FRONT.FLATS], retail: [FRONT.SHOP], industrial: [FRONT.HALL],
    garage: [FRONT.HALL, FRONT.NEW], shed: [FRONT.HALL], church: [FRONT.OLD], other: [FRONT.NEW, FRONT.FLATS],
  };
  const BRICK_KINDS = ['house', 'other', 'commercial'];          // Belgian streets (data.region 'be'): two of three of these are brick
  /* -> { kind, colour: [r, g, b] linear } of a building's walls */
  function frontOf(b, bi, region) {
    const list = FRONT_BY_KIND[b.kind] || FRONT_BY_KIND.other;
    const brick = region === 'be' && BRICK_KINDS.includes(b.kind) && hash2(bi, 3) < 0.66;
    const kind = brick ? FRONT.BRICK : list[Math.floor(hash2(bi, 5) * list.length) % list.length];
    const colours = WALL_COLOURS[kind === FRONT.BRICK ? 'brick' : kind === FRONT.HALL ? 'hall' : WALL_COLOURS[region] ? region : 'lu'];
    const c = new T.Color(colours[Math.floor(hash2(bi, 21) * colours.length) % colours.length]);
    return { kind, colour: [c.r, c.g, c.b] };
  }

  /* ground colours (sRGB 0-255) */
  const CLASS_COL = [
    [88, 90, 94],      // 0 asphalt
    [178, 172, 160],   // 1 paving
    [112, 154, 78],    // 2 lawn
    [138, 166, 84],    // 3 meadow / field
    [64, 94, 56],      // 4 forest floor
    [134, 127, 115],   // 5 gravel / bare soil
    [58, 98, 112],     // 6 water
    [140, 136, 128],   // 7 building ground
    [136, 130, 120],   // 8 rail bed (not painted)
  ];
  const CLASS_ALPHA = [1, 1, 1, 1, 1, 1, 1, 0, 0];

  /* the class at a point of the 1 m map with its stair steps rounded off: the cells around vote, the near ones count more.  Cells with like neighbours answer at once */
  const HARD = [0, 1];                       // asphalt, paving: a clean edge; everything else keeps its ragged one
  function smoothClasses(cg) {
    const at = (x, z) => TS.stationSurround.classAt(cg, x, z);
    const X = TS.stationSurround.EXT_X; const Z = TS.stationSurround.EXT_Z; const w = 2 * X; const h = 2 * Z;
    const plain = new Uint8Array(w * h);
    for (let k = 1; k < h - 1; k++) for (let i = 1; i < w - 1; i++) {
      const x = i - X + 0.5; const z = k - Z + 0.5; const c = at(x, z); let same = 1;
      for (let d = 0; d < 9 && same; d++) if (at(x + (d % 3) - 1, z + Math.floor(d / 3) - 1) !== c) same = 0;
      plain[k * w + i] = same;
    }
    const votes = new Float32Array(16);
    return (x, z) => {
      const i = Math.floor(x + X); const k = Math.floor(z + Z);
      if (i < 1 || k < 1 || i >= w - 1 || k >= h - 1 || plain[k * w + i]) return at(x, z);
      let best = at(x, z); if (!CLASS_ALPHA[best]) return best;      // houses and ballast keep their place
      votes.fill(0);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const cx = i + dx - X + 0.5; const cz = k + dz - Z + 0.5; const c = at(cx, cz);
        if (c >= 0) votes[c] += Math.max(0, 1.5 - Math.abs(cx - x)) * Math.max(0, 1.5 - Math.abs(cz - z));
      }
      for (let c = 0; c < 16; c++) if (votes[c] > votes[best]) best = c;
      return best;
    };
  }

  function paintGround(patch, data, quality) {
    const TEX_W = quality === 'low' ? TEX_W_FULL / 2 : TEX_W_FULL, TEX_H = quality === 'low' ? TEX_H_FULL / 2 : TEX_H_FULL;   // low (iPads): a quarter of the pixels to paint, 2 m x 2 m per texel instead of 1 m
    const classOf = smoothClasses(data.classGrid);
    const canvas = document.createElement('canvas'); canvas.width = TEX_W; canvas.height = TEX_H;
    const g = canvas.getContext('2d');
    const img = g.createImageData(TEX_W, TEX_H);
    const px = img.data;
    const sx = (2 * TS.stationSurround.EXT_X) / TEX_W; const sz = (2 * TS.stationSurround.EXT_Z) / TEX_H;
    const x0 = -TS.stationSurround.EXT_X; const z0 = -TS.stationSurround.EXT_Z;
    for (let py = 0; py < TEX_H; py++) {
      const z = z0 + (py + 0.5) * sz;
      for (let pxl = 0; pxl < TEX_W; pxl++) {
        const x = x0 + (pxl + 0.5) * sx;
        // ragged edges of everything that grows: sample at a jittered position
        const jx = (hash2(pxl, py) - 0.5) * 0.9; const jz = (hash2(py + 17, pxl + 5) - 0.5) * 0.9;
        let cls = classOf(x, z); if (!HARD.includes(cls)) { const near = classOf(x + jx, z + jz); if (!HARD.includes(near)) cls = near; }
        const col = CLASS_COL[cls] || CLASS_COL[2];
        const a = CLASS_ALPHA[cls] === undefined ? 1 : CLASS_ALPHA[cls];
        let k = 0.92 + 0.16 * fbm(x * 0.35, z * 0.35) + 0.07 * (hash2(pxl, py) - 0.5);
        let r = col[0]; let gg = col[1]; let b = col[2];
        if (cls === 1) {                       // paving: slab joints
          const fx = (x / 0.6) - Math.floor(x / 0.6); const fz = (z / 0.6) - Math.floor(z / 0.6);
          if (fx < 0.07 || fz < 0.07) k *= 0.86; else k *= 0.97 + 0.06 * hash2(Math.floor(x / 0.6), Math.floor(z / 0.6));
        } else if (cls === 0) {                // asphalt: patches and wear
          k *= 0.95 + 0.1 * vnoise(x * 0.9, z * 0.9);
        } else if (cls === 2 || cls === 3) {   // grass: tone drift, dry patches
          const dry = smooth01((fbm(x * 0.05 + 11, z * 0.05 - 4) - 0.52) / 0.25);
          r = lerp(r, 168, dry * 0.5); gg = lerp(gg, 160, dry * 0.4); b = lerp(b, 92, dry * 0.4);
          if (cls === 3) { const row = 0.5 + 0.5 * Math.sin((x * 0.9 + z * 0.35) * 2.2); k *= 0.96 + 0.06 * row; }
        } else if (cls === 5) {                // gravel: weeds in patches, darker where it is oily
          const weed = smooth01((fbm(x * 0.07 + 31, z * 0.03 + 8) - 0.5) / 0.22) * (0.35 + 0.65 * vnoise(x * 0.8, z * 0.8));
          r = lerp(r, 112, weed * 0.7); gg = lerp(gg, 128, weed * 0.7); b = lerp(b, 78, weed * 0.7); k *= 0.88 + 0.24 * fbm(x * 0.04 - 7, z * 0.015 + 3);
        } else if (cls === 4) { k *= 0.9 + 0.2 * vnoise(x * 0.6, z * 0.6); }
        const i4 = (py * TEX_W + pxl) * 4;
        px[i4] = clamp(r * k, 0, 255); px[i4 + 1] = clamp(gg * k, 0, 255); px[i4 + 2] = clamp(b * k, 0, 255);
        px[i4 + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
    return tex;
  }

  /* ---------------------------------------------------------------- the build */
  function build(patch, o) {
    const track = o.track;
    const data = patch.data;
    const quality = o.quality || 'medium';
    TS.paint.setQuality(quality);
    const EXT_X = o.EXT_X; const EXT_Z = o.EXT_Z;
    const stripW = o.width || 120;
    const capX = Math.min(EXT_X, stripW - WIDTH_MARGIN);
    const group = new T.Group();
    group.name = 'station-surround-' + patch.name;
    const disposables = [];
    const frameCache = new Map();
    const dropN = track.formationDrop || 0.55;
    const frame = (s) => {
      const key = Math.round(s * 4);
      let f = frameCache.get(key);
      if (!f) {
        // beyond either end of the track (a terminus station: the patch reaches 320 m behind the platforms) the frame continues straight along the end tangent instead of collapsing onto the end point
        const sc = clamp(s, 0, track.length); const r = track.frameAt(sc); const tl = Math.hypot(r.tangent.x, r.tangent.z) || 1; const tx = r.tangent.x / tl; const tz = r.tangent.z / tl; const over = s - sc;
        f = { x: r.pos.x + tx * over, y: r.pos.y - dropN, z: r.pos.z + tz * over, rx: r.right.x, rz: r.right.z, tx, tz }; frameCache.set(key, f);
      }
      return f;
    };
    /* patch (x lateral, z along backwards) -> world */
    const world = (x, z) => { const f = frame(patch.sMid - z); return { x: f.x + f.rx * x, z: f.z + f.rz * x, form: f.y }; };
    /* a horizontal normal (nx, nz) of the patch frame -> the world frame (the patch x axis is the track's right vector, its z axis points backwards): lighting needs world normals */
    const rotN = (z, nx, nz) => { const f = frame(patch.sMid - z); return [nx * f.rx - nz * f.tx, nx * f.rz - nz * f.tz]; };
    const stats = { buildings: 0, trees: 0, tris: 0 };
    let treeKey = null;

    /* ---- painted ground (W2c: a patch whose heavy half did not load has no class map: roads and water only) */
    if (data.classGrid) {
      const tex = paintGround(patch, data, quality);
      disposables.push(tex);
      const mb = new MB(true);
      const nx = Math.round((2 * capX) / GRID_STEP); const nz = Math.round((2 * EXT_Z) / GRID_STEP);
      const grid = [];
      for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
        const x = -capX + (ix * 2 * capX) / nx; const z = -EXT_Z + (iz * 2 * EXT_Z) / nz;
        const w = world(x, z);
        const y = track.terrainHeightAt(w.x, w.z) + GROUND_LIFT;
        const a = Math.min(smooth01((capX - Math.abs(x)) / EDGE_FADE_X), smooth01((EXT_Z - Math.abs(z)) / EDGE_FADE_Z));
        grid.push([w.x, y, w.z, a, x, z]);
      }
      const at = (ix, iz) => grid[iz * (nx + 1) + ix];
      for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
        const p = at(ix, iz); const pl = at(Math.max(0, ix - 1), iz); const pr = at(Math.min(nx, ix + 1), iz); const pa = at(ix, Math.max(0, iz - 1)); const pb = at(ix, Math.min(nz, iz + 1));
        const ux = pr[0] - pl[0]; const uy = pr[1] - pl[1]; const uz = pr[2] - pl[2]; const vx = pb[0] - pa[0]; const vy = pb[1] - pa[1]; const vz = pb[2] - pa[2];
        let nxn = uy * vz - uz * vy; let nyn = uz * vx - ux * vz; let nzn = ux * vy - uy * vx;
        const l = Math.hypot(nxn, nyn, nzn) || 1; nxn /= l; nyn /= l; nzn /= l;
        if (nyn < 0) { nxn = -nxn; nyn = -nyn; nzn = -nzn; }
        mb.vert(p[0], p[1], p[2], nxn, nyn, nzn, [1, 1, 1], (p[4] + EXT_X) / (2 * EXT_X), 1 - (p[5] + EXT_Z) / (2 * EXT_Z), p[3]);
      }
      for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
        const i0 = iz * (nx + 1) + ix; const i1 = i0 + 1; const i2 = i0 + nx + 1; const i3 = i2 + 1;
        if (at(ix, iz)[3] <= 0 && at(ix + 1, iz)[3] <= 0 && at(ix, iz + 1)[3] <= 0 && at(ix + 1, iz + 1)[3] <= 0) continue;
        mb.i.push(i0, i2, i1, i1, i2, i3);
      }
      const mat = TS.paint.ground(new T.MeshLambertMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      disposables.push(mat);
      const mesh = new T.Mesh(mb.geometry(), mat);
      mesh.receiveShadow = true; mesh.renderOrder = 1;
      group.add(mesh); disposables.push(mesh.geometry);
      stats.tris += mb.i.length / 3;
    }

    const platformRings = (data.platforms || []).map((pl) => pl.ring).filter((r) => r && r.length > 2);
    const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; } return c; };
    /* ---- buildings */
    {
      const wmb = new WallMB(); const roofs = {};
      const roofMB = (name) => roofs[name] || (roofs[name] = new MB());
      /* the painted LOD2 faces of the station building and of the styled buildings are batched into texture atlases + a few meshes (W2e: 657 single-face meshes -> a handful of draws) */
      const batch = TS.stationBuilding && TS.stationBuilding.newBatch ? TS.stationBuilding.newBatch({ T, group, disposables, stats, MB }) : null;
      /* the station building of a station with a photo model is drawn by the model; a station of the OSM-layout kind (stations-osm.js) has none, so its real (LOD2) station building is drawn here */
      const stationSpec = TS.realStations && TS.realStations.get(patch.name);
      const drawStationBuilding = !!(stationSpec && stationSpec.osm) || !!TS.debugStationLod2;   // TS.debugStationLod2 (scripts/zuch/station_top.mjs): the LOD2 station building next to the photo model, to check its side and position
      /* an OSM platform roof (building=roof / canopy, tagged 'commercial' by the LOD2 pass) lies ON a platform polygon: drawn as a house it is a 250 m long wall of windows along the platform.  The
         stations draw their own canopies (infra.js, the photo models, stations-osm.js), so a building whose centre is inside a platform polygon is not drawn (W2c, 26 Oct 2026). */
      const onPlatform = (b) => { if (!b.ground || b.ground.length < 3 || !platformRings.length) return false; const mx = b.ground.reduce((a, p) => a + p[0], 0) / b.ground.length; const mz = b.ground.reduce((a, p) => a + p[1], 0) / b.ground.length; return platformRings.some((r) => inRing(r, mx, mz)); };
      /* the height of the windows of a wall: its lowest upper corner (the eaves), or the top of its main part if only a small part of the wall ends lower */
      const stepTop = (ring, hx, hz, corners, width) => {
        const low = Math.min(...corners);
        if (width < STEPPED_W) return low;
        const spanAt = (y) => { const cut = []; ring.forEach((a, k) => { const c = ring[(k + 1) % ring.length]; if ((a[1] > y) !== (c[1] > y)) { const t = (y - a[1]) / (c[1] - a[1]); cut.push((a[0] + (c[0] - a[0]) * t) * hx + (a[2] + (c[2] - a[2]) * t) * hz); } }); cut.sort((u, v) => u - v); let sum = 0; for (let k = 0; k + 1 < cut.length; k += 2) sum += cut[k + 1] - cut[k]; return sum; };
        return corners.reduce((best, y) => (y > best && spanAt(y - 0.2) > width * 0.62 ? y : best), low);
      };
      (data.buildings || []).forEach((b, bi) => {
        if (b.station) {
          /* the real station building from its LOD2 faces, painted from the station's style (station-building.js); without a style the station model draws it */
          const style = TS.stationStyles && TS.stationStyles.get(patch.name);
          if (style && style.useLod2 !== false && TS.stationBuilding) {
            try { TS.stationBuilding.build({ T, b, style, world, rotN, group, disposables, triangulate3, MB, roofTexture, stats, batch }); stats.buildings += 1; } catch (error) { console.warn('[Lokféierer] station building of ' + patch.name + ' failed', error); }
            return;
          }
          if (!drawStationBuilding) return;
        }
        if (onPlatform(b) || (data.fit && data.fit.drop && data.fit.drop.includes(b.id))) return;      // W5: data.fit.drop = buildings that stand on the player's platform
        const gx = b.ground && b.ground.length ? b.ground.reduce((s, p) => s + p[0], 0) / b.ground.length : 0;
        if (Math.abs(gx) > stripW - BUILDING_MARGIN) return;
        const sty = TS.stationStyles && TS.stationStyles.get(patch.name);
        if (sty && sty.skipIds && sty.skipIds.includes(b.id)) return;
        if (sty && sty.others && sty.others[b.id] && TS.stationBuilding) {
          /* a building of the station area that the photos show (goods shed, toilet hut ...): painted from its own style entry */
          try { TS.stationBuilding.build({ T, b, style: Object.assign({}, sty.otherBase || {}, sty.others[b.id], { doors: sty.others[b.id].doors || [], extras: sty.others[b.id].extras || null }), world, rotN, group, disposables, triangulate3, MB, roofTexture, stats, batch }); stats.buildings += 1; return; } catch (error) { console.warn('[Lokféierer] station-area building ' + b.id + ' failed', error); }
        }
        const front = frontOf(b, bi, data.region); const seed = hash2(bi, 77);
        const roofKind = b.roof === 'flat' ? (b.kind === 'industrial' ? 'zinc' : 'flat') : (hash2(bi, 9) < 0.28 ? 'tile' : 'slate');
        const levels = Math.max(1, b.levels || Math.round((b.h || 6) / 3));
        const baseY = b.base !== undefined ? b.base : 0;
        const tint = 0.9 + 0.2 * hash2(bi, 13);
        const cx = b.ground.reduce((s, p) => s + p[0], 0) / b.ground.length; const cz = b.ground.reduce((s, p) => s + p[1], 0) / b.ground.length;
        const height = b.h || levels * 3;
        /* the ground line of a front: the highest ground at the foot of this wall (a window half under the grass looks broken; on a slope the lower side gets its own ground floor), in the patch frame */
        const heightAt = (p) => { const w = world(p[0], p[1]); return track.terrainHeightAt(w.x, w.z) - w.form; };
        const lineOf = (pts) => {
          const grounds = pts.map(heightAt);
          const footY = clamp(Math.min(Math.max(...grounds), Math.max(baseY, Math.min(...grounds)) + SLOPE_FOOT), baseY, baseY + height * MAX_BASEMENT);
          const storeys = Math.max(1, Math.round((baseY + height - footY) / 3));
          return { footY, floorH: clamp((baseY + height - footY) / storeys, 2.3, 4.2) };
        };
        const addFace = (mb, ring, kind) => {
          if (ring.length < 3) return;
          const { tris, normal } = triangulate3(ring);
          if (!tris.length) return;
          let nl = Math.hypot(normal[0], normal[1], normal[2]) || 1; let nxn = normal[0] / nl; let nyn = normal[1] / nl; let nzn = normal[2] / nl;
          // orient: roofs up, walls away from the building centre
          const mx = ring.reduce((s, p) => s + p[0], 0) / ring.length; const mz = ring.reduce((s, p) => s + p[2], 0) / ring.length;
          if (kind === 'roof') { if (nyn < 0) { nxn = -nxn; nyn = -nyn; nzn = -nzn; } } else if (nxn * (mx - cx) + nzn * (mz - cz) < 0) { nxn = -nxn; nyn = -nyn; nzn = -nzn; }
          // texture coordinates
          let hx = 1; let hz = 0;
          if (kind === 'wall') { const l2 = Math.hypot(nzn, nxn) || 1; hx = -nzn / l2; hz = nxn / l2; }
          let pmin = Infinity; let pmax = -Infinity; let ymin = Infinity; let ymax = -Infinity;
          ring.forEach((p) => { const t = p[0] * hx + p[2] * hz; pmin = Math.min(pmin, t); pmax = Math.max(pmax, t); ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); });
          const { footY, floorH } = kind === 'wall' ? lineOf(ring.filter((p) => p[1] < ymin + 0.6).map((p) => [p[0], p[2]])) : { footY: 0, floorH: 3 };
          // a wall that starts on a roof (dormer, tower) counts its storeys from its own foot; a gable has its eaves at its lowest corner
          const upper = ymin > footY + 2.2; const foot = upper ? ymin : footY;
          const corners = ring.filter((p) => p[1] > Math.min(ymax, ymin + 0.6)).map((p) => p[1]);
          const eave = (corners.length ? stepTop(ring, hx, hz, corners, pmax - pmin) : ymax) - foot;
          const ids = ring.map((p) => {
            const w = world(p[0], p[2]);
            const rn = rotN(p[2], nxn, nzn);
            if (kind === 'roof') return mb.vert(w.x, w.form + p[1], w.z, rn[0], nyn, rn[1], [tint, tint, tint], p[0] / 2.4, p[2] / 2.4);
            mb.front(p[0] * hx + p[2] * hz - pmin, p[1] - foot, Math.max(0.5, pmax - pmin), eave, front.kind, seed, upper ? Math.min(floorH, Math.max(2.1, eave)) : floorH, upper);
            return mb.vert(w.x, w.form + p[1], w.z, rn[0], nyn, rn[1], front.colour, 0, 0);
          });
          for (let t = 0; t < tris.length; t += 3) mb.i.push(ids[tris[t]], ids[tris[t + 1]], ids[tris[t + 2]]);
        };
        let wallRings = b.walls || []; let roofRings = b.roofs || [];
        if (!wallRings.length && !roofRings.length && data.extrudeFaceless) { const syn = extrudeFootprint(b); wallRings = syn.walls; roofRings = syn.roofs; }
        wallRings.forEach((ring) => addFace(wmb, ring, 'wall'));
        roofRings.forEach((ring) => addFace(roofMB(roofKind), ring, 'roof'));
        // foundation skirt below the LOD2 ground line (the terrain here is not the LiDAR ground to the centimetre)
        const gr = b.ground;
        for (let i = 0; i < gr.length; i++) {
          const a = gr[i]; const c2 = gr[(i + 1) % gr.length];
          const wa = world(a[0], a[1]); const wc = world(c2[0], c2[1]);
          let ex = wc.x - wa.x; let ez = wc.z - wa.z; const el = Math.hypot(ex, ez) || 1; ex /= el; ez /= el;
          let nxn = ez; let nzn = -ex;
          const mx = (wa.x + wc.x) / 2; const mz = (wa.z + wc.z) / 2; const wcn = world(cx, cz);
          if (nxn * (mx - wcn.x) + nzn * (mz - wcn.z) < 0) { nxn = -nxn; nzn = -nzn; }
          const y0 = wa.form + baseY - SKIRT; const y1 = wa.form + baseY + 0.05; const y1c = wc.form + baseY + 0.05; const y0c = wc.form + baseY - SKIRT;
          const { footY, floorH } = lineOf([a, c2]);
          const corner = (w, y, x) => { wmb.front(x, Math.min(-0.01, y - w.form - footY), el, height, front.kind, seed, floorH, false); return wmb.vert(w.x, y, w.z, nxn, 0, nzn, front.colour, 0, 0); };
          const ids = [corner(wa, y0, 0), corner(wc, y0c, el), corner(wc, y1c, el), corner(wa, y1, 0)];
          wmb.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
        }
        stats.buildings += 1;
      });
      if (batch) batch.flush();
      if (!wmb.empty) {
        const mat = TS.paint.house();
        disposables.push(mat);
        const mesh = new T.Mesh(wmb.geometry(), mat); mesh.castShadow = true; mesh.receiveShadow = true;
        group.add(mesh); disposables.push(mesh.geometry); stats.tris += wmb.i.length / 3;
      }
      Object.keys(roofs).forEach((name) => {
        if (roofs[name].empty) return;
        const mat = TS.paint.wall(new T.MeshLambertMaterial({ map: roofTexture(name), vertexColors: true, side: T.DoubleSide }));
        disposables.push(mat);
        const mesh = new T.Mesh(roofs[name].geometry(), mat); mesh.castShadow = true; mesh.receiveShadow = true;
        group.add(mesh); disposables.push(mesh.geometry); stats.tris += roofs[name].i.length / 3;
      });
    }

    /* ---- road surfaces: asphalt ribbons with edge / centre lines and kerbs on the painted roads; the road over the level crossing joins the deck of infra.js */
    if (TS.stationRoads) {
      try {
        const pc = ((track.crossingRoads && track.crossingRoads.crossings) || []).find((c) => c.patch && c.patchName === patch.name) || null;
        const rec = TS.stationRoads.build({
          data, quality,
          world: (x, z) => world(x, z),
          groundY: (wx, wz) => track.terrainHeightAt(wx, wz) + GROUND_LIFT,
          crossing: pc ? { road: pc.road, roadIndex: pc.roadIndex, used: pc.used, lLo: pc.lLo, lHi: pc.lHi, deckY: pc.formY + 0.05 } : null,
        });
        group.add(rec.group); disposables.push(rec); stats.tris += rec.stats.tris;
      } catch (error) { console.warn('[Lokféierer] station roads of ' + patch.name + ' failed', error); }
    }

    /* ---- car parks: bays along the lanes, parked cars, planted islands (station-parking.js) */
    let parkTrees = [];
    if (TS.stationParking) {
      try {
        const rec = TS.stationParking.build({ data, world, groundY: (wx, wz) => track.terrainHeightAt(wx, wz), MB, quality, maxX: Math.min(78, stripW - 8) });
        if (rec) { group.add(rec.group); disposables.push(rec); stats.tris += rec.tris; parkTrees = rec.trees; }
      } catch (error) { console.warn('[Lokféierer] car parks of ' + patch.name + ' failed', error); }
    }

    /* ---- the yard of a big station (tracks, platforms, canopies; station-yard.js) */
    {
      const ys = TS.stationStyles && TS.stationStyles.get(patch.name);
      if (ys && ys.yard && TS.stationYard) {
        try { TS.stationYard.build({ patch, data, world, track, group, disposables, MB, triangulate2, triangulate3, stats, style: ys, quality }); } catch (error) { console.warn('[Lokféierer] station yard of ' + patch.name + ' failed', error); }
      } else if (TS.stationYard && data.rails) {
        const bare = BARE_YARD.has(patch.name);      // its model stops at the second main track
        const clear = bare ? { near: 42, far: 6.5 } : { near: 42, far: TS.osmStations && TS.osmStations.layoutOf(patch.name) ? 42 : 19 };
        try { TS.stationYard.buildReal({ patch, data, world, track, group, disposables, MB, triangulate2, stats, clear, side: data.side === 'left' ? -1 : 1, platforms: bare }); } catch (error) { console.warn('[Lokféierer] real tracks of ' + patch.name + ' failed', error); }
      }
    }

    /* ---- trees (LiDAR canopy) */
    {
      const share = TREE_SHARE[quality] || 0.6;
      const list = (data.trees || []).filter((t, i) => Math.abs(t[0]) < stripW - 6 && hash2(i, 77) < share);
      /* W5 roads2: a crown must not reach into a building.  The LiDAR canopy beside a tall block has crowns 6 - 9 m wide; dropping every tree closer than 7 m left crowns that still cut a roof
         (north s 14400).  A tree now keeps its place and its height but its crown radius is cut to the distance to the nearest footprint box (minus 0.3 m); too small a crown = no tree. */
      const footBoxes = (data.buildings || []).map((b) => { let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity; (b.ground || []).forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }); return { x0, x1, z0, z1 }; });
      const crownRadius = (t) => {
        let near = Infinity;
        for (const b of footBoxes) near = Math.min(near, Math.hypot(Math.max(b.x0 - t[0], 0, t[0] - b.x1), Math.max(b.z0 - t[1], 0, t[1] - b.z1)));
        return Math.min(clamp(t[3], 1.2, 9), near - 0.3);
      };
      if (list.length && o.treeField) {
        /* the pooled, LOD-sorted tree field (tree-field.js) draws them: LiDAR height / crown radius pick the species and the scale */
        const lists = { oak: [], beech: [], spruce: [] }; const meta = o.treeField.meta;
        list.forEach((t, i) => {
          const r = crownRadius(t);
          if (r < 1.2) return;
          const w = world(t[0], t[1]); const y = track.terrainHeightAt(w.x, w.z) - 0.15;
          const h = clamp(t[2], 3, 32);
          const conifer = t[3] / Math.max(1, t[2]) < 0.26;
          const name = conifer ? 'spruce' : (r / h > 0.36 ? 'oak' : 'beech');
          const sc = r / meta[name].r; const sy = clamp(h / (meta[name].h * sc), 0.6, 1.8);
          const v = hash2(i, 41);
          lists[name].push({ x: w.x, y, z: w.z, rot: hash2(i, 31) * 6.28, sc, sy, tint: { r: 0.9 + v * 0.2, g: 0.92 + v * 0.16, b: 0.88 + v * 0.18 } });
        });
        parkTrees.forEach((p, i) => { const sc = 1.7 / meta.beech.r; lists.beech.push({ x: p.x, y: p.y - 0.1, z: p.z, rot: i * 2.1, sc, sy: clamp(5.2 / (meta.beech.h * sc), 0.6, 1.8), tint: { r: 1, g: 1, b: 0.96 } }); });
        treeKey = 'surround:' + patch.name;
        o.treeField.add(treeKey, lists); stats.trees += list.length;
      } else if (list.length) {
        const blob = new T.IcosahedronGeometry(1, 1);
        const trunk = new T.CylinderGeometry(0.12, 0.2, 1, 6);
        const broad = mergeTree(blob, trunk, false); const cone = mergeTree(blob, trunk, true);
        const conifers = []; const broads = [];
        list.forEach((t) => { (t[3] / Math.max(1, t[2]) < 0.26 ? conifers : broads).push(t); });
        [[broad, broads, 'broad'], [cone, conifers, 'conifer']].forEach(([geo, items, kind]) => {
          if (!items.length) { geo.dispose(); return; }
          const mat = new T.MeshLambertMaterial({ vertexColors: true });
          disposables.push(mat, geo);
          const im = new T.InstancedMesh(geo, mat, items.length);
          const m = new T.Matrix4(); const q = new T.Quaternion(); const col = new T.Color();
          items.forEach((t, i) => {
            const w = world(t[0], t[1]);
            const y = track.terrainHeightAt(w.x, w.z) - 0.15;
            const h = clamp(t[2], 3, 32); const r = clamp(t[3], 1.2, 9);
            q.setFromAxisAngle(new T.Vector3(0, 1, 0), hash2(i, 31) * 6.28);
            m.compose(new T.Vector3(w.x, y, w.z), q, new T.Vector3(r, h, r));
            im.setMatrixAt(i, m);
            const v = hash2(i, 41);
            col.setRGB(kind === 'conifer' ? 0.55 + v * 0.3 : 0.75 + v * 0.45, kind === 'conifer' ? 0.8 + v * 0.3 : 0.9 + v * 0.3, 0.6 + v * 0.3);
            im.setColorAt(i, col);
          });
          im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = quality !== 'low'; im.receiveShadow = false;
          group.add(im); disposables.push(im); stats.trees += items.length;
        });
      }
    }

    /* ---- water */
    {
      const mb = new MB();
      (data.water || []).forEach((wt) => {
        const ring = (wt.ring || []).filter((p) => Math.abs(p[0]) < stripW - 4);
        if (ring.length < 3) return;
        const tris = triangulate2(ring.map((p) => [p[0], p[1]]));
        const ids = ring.map((p) => { const w = world(p[0], p[1]); return mb.vert(w.x, w.form + wt.y + WATER_LIFT, w.z, 0, 1, 0, [1, 1, 1], p[0] / 8, p[1] / 8); });
        for (let t = 0; t < tris.length; t += 3) mb.i.push(ids[tris[t]], ids[tris[t + 1]], ids[tris[t + 2]]);
      });
      if (!mb.empty) {
        const mat = o.materials.water || new T.MeshLambertMaterial({ color: 0x3c6672, transparent: true, opacity: 0.88, side: T.DoubleSide });
        const mesh = new T.Mesh(mb.geometry(), mat); mesh.renderOrder = 2; mesh.position.y = 0;
        group.add(mesh); disposables.push(mesh.geometry); if (!o.materials.water) disposables.push(mat);
      }
    }

    /* ---- street furniture */
    {
      const mb = new MB();
      const gy = (x, z) => { const w = world(x, z); return { w, y: track.terrainHeightAt(w.x, w.z) }; };
      /* what stands on a platform or beside the running track is drawn by the station itself: from the patch it would stand on the terrain under the slab, a roof lying on the paving or across the rails */
      const ofStation = (p) => Math.abs(p.x) < STATION_HALF_W || platformRings.some((r) => inRing(r, p.x, p.z))
        || (data.rails || []).some((r) => r.pts && r.pts.some((a, i) => { const b = r.pts[i + 1]; if (!b) return false; const dx = b[0] - a[0]; const dz = b[1] - a[1]; const t = clamp(((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(p.x - a[0] - dx * t, p.z - a[1] - dz * t) < RAIL_CLEAR; }));
      (data.poi || []).forEach((p) => {
        if (Math.abs(p.x) > stripW - 6 || ofStation(p)) return;
        const { w, y } = gy(p.x, p.z);
        if (p.t === 'bench') { mb.box(w.x, y + 0.2, w.z, 1.3, 0.42, 0.08, [0.13, 0.15, 0.17]); mb.box(w.x, y + 0.45, w.z, 1.6, 0.08, 0.5, [0.45, 0.32, 0.2]); mb.box(w.x, y + 0.75, w.z - 0.2, 1.6, 0.4, 0.06, [0.45, 0.32, 0.2]); }
        else if (p.t === 'lamp') { mb.box(w.x, y + 2.8, w.z, 0.12, 5.6, 0.12, [0.45, 0.47, 0.5]); mb.box(w.x + 0.4, y + 5.6, w.z, 1.0, 0.1, 0.28, [0.4, 0.42, 0.45]); }
        else if (p.t === 'bin') mb.box(w.x, y + 0.5, w.z, 0.45, 1.0, 0.45, [0.2, 0.32, 0.22]);
        else if (p.t === 'bus_stop') { mb.box(w.x, y + 1.3, w.z, 0.1, 2.6, 0.1, [0.85, 0.8, 0.1]); mb.box(w.x, y + 2.35, w.z, 0.5, 0.5, 0.08, [0.1, 0.45, 0.2]); }
        else if (p.t === 'shelter') {
          const steel = [0.13, 0.15, 0.17]; const pane = [0.42, 0.52, 0.56];
          mb.box(w.x, y + 2.45, w.z, 3.6, 0.12, 1.8, [0.3, 0.33, 0.36]); mb.box(w.x, y + 1.25, w.z - 0.7, 3.1, 1.9, 0.05, pane); mb.box(w.x - 1.55, y + 1.25, w.z - 0.2, 0.05, 1.9, 1.0, pane);
          [[-1.55, -0.7], [1.55, -0.7], [-1.55, 0.7], [1.55, 0.7]].forEach(([dx, dz]) => mb.box(w.x + dx, y + 1.2, w.z + dz, 0.09, 2.4, 0.09, steel));
          mb.box(w.x + 0.2, y + 0.48, w.z - 0.42, 2.2, 0.07, 0.4, [0.3, 0.18, 0.1]); mb.box(w.x + 0.2, y + 0.22, w.z - 0.42, 1.8, 0.44, 0.08, steel);
        }
        else if (p.t === 'bike_parking') mb.box(w.x, y + 0.45, w.z, 2.4, 0.9, 0.3, [0.6, 0.62, 0.65]);
        else if (p.t === 'ticket') mb.box(w.x, y + 1.0, w.z, 0.6, 1.8, 0.5, [0.36, 0.1, 0.2]);
      });
      if (!mb.empty) {
        const mat = new T.MeshLambertMaterial({ vertexColors: true });
        disposables.push(mat);
        const mesh = new T.Mesh(mb.geometry(), mat); mesh.castShadow = true;
        group.add(mesh); disposables.push(mesh.geometry);
      }
    }

    return {
      group, stats,
      dispose() {
        if (treeKey && o.treeField) o.treeField.remove(treeKey);
        group.traverse((obj) => { if (obj.isInstancedMesh) obj.dispose(); });
        disposables.forEach((d) => { if (d && d.dispose) d.dispose(); });
      },
    };
  }

  /* one low-poly tree (unit height, unit crown radius): trunk + crown (blob or cone stack), vertex-coloured */
  function mergeTree(blob, trunk, conifer) {
    const blobTop = new T.IcosahedronGeometry(1, 0);
    const mb = new MB();
    const add = (geo, sx, sy, sz, ty, col) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.scale(sx, sy, sz); g.translate(0, ty, 0); g.computeVertexNormals();
      const pos = g.attributes.position; const nor = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) { const id = mb.vert(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), col, 0, 0); mb.i.push(id); }
      g.dispose();
    };
    add(trunk, 0.18, 0.4, 0.18, 0.2, [0.32, 0.22, 0.14]);
    if (conifer) {
      const cone = new T.ConeGeometry(1, 1, 7);
      add(cone, 0.8, 0.5, 0.8, 0.45, [0.14, 0.34, 0.18]); add(cone, 0.6, 0.45, 0.6, 0.72, [0.16, 0.38, 0.2]); add(cone, 0.38, 0.4, 0.38, 0.92, [0.18, 0.42, 0.22]);
      cone.dispose();
    } else {
      add(blob, 1, 0.42, 1, 0.62, [0.26, 0.48, 0.2]); add(blobTop, 0.72, 0.3, 0.72, 0.86, [0.32, 0.55, 0.24]);
    }
    blobTop.dispose();
    return mb.geometry();
  }

  TS.stationSurroundMesh = Object.freeze({ build, triangulate2, triangulate3, MB });
})();
