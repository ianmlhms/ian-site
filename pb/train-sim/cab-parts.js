/* Lokféierer: building kit of the train cabs (TS.cabParts). Everything a driver's desk is made of, procedural and without assets:
   - Bag: growing vertex arrays; one bag per material becomes ONE mesh, so a whole cab costs a handful of draw calls,
   - grid / turned: lofted surfaces and bevelled shapes with a painted shade per ring (light bevels, dark feet), the "painted 3D" look,
   - soft contact shadows (a 9-slice decal), a print atlas (the lever's notch plate, labels, paper, keypads, dial faces) and small tiling textures.
   Panel frame used by all parts: x right, y up the panel (on the desk: away from the driver), z out of the panel. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;
  const { DEG, LEVER_MIN, LEVER_MAX, NOTCH_EB, FONT, clamp, roundRect, makeCanvas, canvasTexture, notchLabel } = TS.cabKit;

  /* ---------------------------------------------------------------- colours */
  const colorCache = new Map();
  const rgb = (hex) => {
    let c = colorCache.get(hex);
    if (!c) { const k = new T.Color(hex); c = [k.r, k.g, k.b]; colorCache.set(hex, c); }
    return c;
  };

  /* ---------------------------------------------------------------- vertex bag */
  class Bag {
    constructor(alpha) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.cs = alpha ? 4 : 3; }
    get count() { return this.pos.length / 3; }
    vert(x, y, z, nx, ny, nz, u, v, c, k, a) {
      this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(c[0] * k, c[1] * k, c[2] * k);
      if (this.cs === 4) this.col.push(a);
    }
    /* multiplies every vertex colour with f(x, y, z): the ambient occlusion of the whole cab */
    shade(f) {
      for (let i = 0, n = this.count; i < n; i++) { const k = f(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), o = i * this.cs; this.col[o] *= k; this.col[o + 1] *= k; this.col[o + 2] *= k; }
    }
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(this.col, this.cs));
      g.setIndex(this.idx);
      return g;
    }
  }

  const V = new T.Vector3(), N3 = new T.Matrix3();

  /* Lofted surface through rings of [x, y, z] points (all of the same length); uv = metres along the surface (the grain tiles over it). opts:
     color (hex or one per ring), k (shade per ring, or f(ring, point)), M (matrix), closed (ring wraps round), crease (ring indices with a hard edge), flip, face (f(normal) may bend the normal), uv (f(x, y, z)) */
  function grid(bag, rings, opts) {
    const o = opts || {}, n = rings[0].length, crease = o.crease || [], M = o.M || null;
    if (M) N3.getNormalMatrix(M);
    const shadeOf = typeof o.k === 'function' ? o.k : Array.isArray(o.k) ? (i) => o.k[i] : () => (o.k == null ? 1 : o.k);
    const colOf = Array.isArray(o.color) ? (i) => rgb(o.color[i]) : () => rgb(o.color || '#ffffff');
    let start = 0;
    while (start < rings.length - 1) {
      let end = start + 1;
      while (end < rings.length - 1 && !crease.includes(end)) end++;
      const cols = o.closed ? n + 1 : n, rows = end - start + 1, base = bag.count, nor = new Float32Array(rows * cols * 3), tris = [];   // a closed ring repeats its first point, so the grain does not smear over the seam
      const P = (r, j) => rings[start + r][j % n];
      const face = (r0, j0, r1, j1, r2, j2) => {
        const a = P(r0, j0), b = P(r1, j1), c = P(r2, j2);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < 1e-16) return;
        for (const q of [r0 * cols + j0, r1 * cols + j1, r2 * cols + j2]) { nor[q * 3] += nx; nor[q * 3 + 1] += ny; nor[q * 3 + 2] += nz; }
        tris.push(r0 * cols + j0, r1 * cols + j1, r2 * cols + j2);
      };
      for (let r = 0; r < rows - 1; r++) for (let j = 0; j < cols - 1; j++) {
        const j1 = j + 1;
        if (o.flip) { face(r, j, r + 1, j, r, j1); face(r, j1, r + 1, j, r + 1, j1); } else { face(r, j, r, j1, r + 1, j); face(r, j1, r + 1, j1, r + 1, j); }
      }
      if (o.closed) for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) { const a = r * cols * 3 + c, b = a + n * 3; nor[a] = nor[b] = nor[a] + nor[b]; }
      const vs = new Float32Array(cols);
      for (let r = 0; r < rows; r++) for (let j = 0, u = 0; j < cols; j++) {
        const p = P(r, j), q = (r * cols + j) * 3;
        if (j) { const a = P(r, j - 1); u += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); }
        if (r) { const a = P(r - 1, j); vs[j] += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); }
        let x = p[0], y = p[1], z = p[2];
        V.set(nor[q], nor[q + 1], nor[q + 2]);
        if (M) { V.applyMatrix3(N3); const e = M.elements, X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13]; z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y; }
        V.normalize();
        if (o.face) o.face(V);
        bag.vert(x, y, z, V.x, V.y, V.z, o.uv ? o.uv(x, y, z)[0] : u, o.uv ? o.uv(x, y, z)[1] : vs[j], colOf(start + r), shadeOf(start + r, j % n), 1);
      }
      for (const t of tris) bag.idx.push(base + t);
      start = end;
    }
  }

  /* ---------------------------------------------------------------- outlines: points [x, y, nx, ny], counter-clockwise */
  const circle = (r, n) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)]; });
  function rrect(w, h, r, cs) {
    const out = [], x = w / 2 - r, y = h / 2 - r, m = 1 / Math.cos(Math.PI / 4 / Math.max(1, cs));
    for (const [cx, cy, a0] of [[x, y, 0], [-x, y, 90], [-x, -y, 180], [x, -y, 270]]) {
      for (let i = 0; i <= cs; i++) { const a = (a0 + (90 * i) / cs) * DEG, k = i === 0 || i === cs ? m : 1; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a) * k, Math.sin(a) * k]); }
    }
    return out;
  }

  /* A bevelled solid standing on a panel: outline + rings [outward offset, height or f(x, y), shade, hard edge?], closed with a flat cap (shade capK, null = open). */
  function turned(bag, M, outline, rings, color, capK) {
    const pts = rings.map(([d, z]) => outline.map((p) => { const x = p[0] + p[2] * d, y = p[1] + p[3] * d; return [x, y, typeof z === 'function' ? z(x, y) : z]; }));
    const crease = [];
    rings.forEach((r, i) => { if (r[3]) crease.push(i); });
    grid(bag, pts, { M, closed: true, color, k: rings.map((r) => r[2]), crease });
    if (capK == null) return;
    const base = bag.count, top = pts[pts.length - 1], c = rgb(Array.isArray(color) ? color[color.length - 1] : color);
    let nx = 0, ny = 0, nz = 0;
    top.forEach((a, i) => { const b = top[(i + 1) % top.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); });
    V.set(nx, ny, nz).applyMatrix3(N3.getNormalMatrix(M)).normalize(); nx = V.x; ny = V.y; nz = V.z;
    for (const p of top) { V.set(p[0], p[1], p[2]).applyMatrix4(M); bag.vert(V.x, V.y, V.z, nx, ny, nz, p[0], p[1], c, capK, 1); }
    for (let i = 1; i < top.length - 1; i++) bag.idx.push(base, base + i, base + i + 1);
  }

  /* a tube through points (grab handles, cables, gooseneck microphone) */
  function tube(bag, pts, r, seg, sides, color, k) {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2]))), F = curve.computeFrenetFrames(seg, false), rings = [];
    for (let i = 0; i <= seg; i++) {
      const c = curve.getPointAt(i / seg), a = F.normals[i], b = F.binormals[i], rad = Array.isArray(r) ? r[0] + (r[1] - r[0]) * (i / seg) : r;
      rings.push(Array.from({ length: sides }, (_, j) => { const t = (-j / sides) * Math.PI * 2, x = Math.cos(t) * rad, y = Math.sin(t) * rad; return [c.x + a.x * x + b.x * y, c.y + a.y * x + b.y * y, c.z + a.z * x + b.z * y]; }));
    }
    grid(bag, rings, { closed: true, color, k: k == null ? 1 : k, flip: true });
  }

  /* textured rectangle (print / glow bags); uv = [u0, v0, u1, v1] */
  function quad(bag, M, w, h, uv, color, k) {
    const e = M.elements, base = bag.count, c = rgb(color || '#ffffff');
    V.set(e[8], e[9], e[10]).normalize();
    const nx = V.x, ny = V.y, nz = V.z;
    for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      V.set((sx * w) / 2, (sy * h) / 2, 0).applyMatrix4(M);
      bag.vert(V.x, V.y, V.z, nx, ny, nz, u ? uv[2] : uv[0], v ? uv[3] : uv[1], c, k == null ? 1 : k, 1);
    }
    bag.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /* soft shadow on a panel: 9-slice of the blurred square of softTexture(); w x h = the object, blur = how far the shadow runs out */
  function shadow(bag, M, w, h, blur, alpha) {
    const xs = [-w / 2 - blur, -w / 2 + blur * 0.6, w / 2 - blur * 0.6, w / 2 + blur], ys = [-h / 2 - blur, -h / 2 + blur * 0.6, h / 2 - blur * 0.6, h / 2 + blur];
    if (xs[1] > xs[2]) xs[1] = xs[2] = 0;
    if (ys[1] > ys[2]) ys[1] = ys[2] = 0;
    const t = [0.02, 0.5, 0.5, 0.98], base = bag.count, e = M.elements, black = [0, 0, 0];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { V.set(xs[i], ys[j], 0).applyMatrix4(M); bag.vert(V.x, V.y, V.z, e[8], e[9], e[10], t[i], t[j], black, 1, alpha); }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      if (xs[i + 1] - xs[i] < 1e-6 || ys[j + 1] - ys[j] < 1e-6) continue;
      const a = base + j * 4 + i; bag.idx.push(a, a + 1, a + 5, a, a + 5, a + 4);
    }
  }

  /* ---------------------------------------------------------------- small textures */
  const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  function softTexture() {   // white square that fades out towards its edge: alpha of the contact shadows, light spill and halos
    const s = 64, c = makeCanvas(s, s), ctx = c.getContext('2d'), img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const d = Math.min(1, Math.hypot((x + 0.5) / s * 2 - 1, (y + 0.5) / s * 2 - 1)), k = 1 - d, i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = 255 * k * k * (3 - 2 * k);
    }
    ctx.putImageData(img, 0, 0);
    return canvasTexture(c, 1);
  }

  /* fine plastic / paint grain: nearly white, multiplied over the vertex colours */
  function grainTexture(size) {
    const c = makeCanvas(size, size), ctx = c.getContext('2d'), rnd = seeded(4711);
    ctx.fillStyle = '#f1f1f1'; ctx.fillRect(0, 0, size, size);
    const k = size / 256;
    for (let i = 0; i < 90; i++) {   // soft wear patches (drawn wrapped so that the tile has no seam)
      const x = rnd() * size, y = rnd() * size, r = (10 + rnd() * 22) * k, a = 0.008 + rnd() * 0.012, light = rnd() > 0.5;
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, light ? `rgba(255,255,255,${a * 2})` : `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < img.data.length; i += 4) { const d = (rnd() - 0.5) * 20; img.data[i] += d; img.data[i + 1] += d; img.data[i + 2] += d; }
    ctx.putImageData(img, 0, 0);
    const t = canvasTexture(c, 2);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  /* what the glossy parts reflect: a bright band of windscreen in front, a grey cab behind, a dark floor (equirectangular; three turns it into a blurred cube by itself) */
  function reflectionTexture() {
    const c = makeCanvas(256, 128), ctx = c.getContext('2d'), g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#6d7278'); g.addColorStop(0.45, '#585c61'); g.addColorStop(0.56, '#2a2c2f'); g.addColorStop(1, '#0c0d0e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = '#e9f3ff'; ctx.fillRect(38, 30, 52, 30);   // u = 0.25 of an equirectangular map looks along -z: the windscreen
    ctx.fillStyle = '#b9cde0'; ctx.fillRect(118, 34, 18, 22); ctx.fillRect(246, 34, 10, 22); ctx.fillRect(0, 34, 8, 22);   // the side windows
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.mapping = T.EquirectangularReflectionMapping;
    return t;
  }

  /* the blurred line-side seen through the side windows: sky, haze, hedges, ballast. Repeats along x, the cab scrolls it with the speed. */
  function sideViewTexture() {
    const w = 256, h = 128, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = seeded(99);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#8db6dc'); g.addColorStop(0.4, '#cddfe9'); g.addColorStop(0.5, '#b5c7b4'); g.addColorStop(0.56, '#6f8a4e'); g.addColorStop(0.8, '#59703d'); g.addColorStop(1, '#7d776a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.filter = 'blur(4px)';
    for (let i = 0; i < 34; i++) {
      const x = rnd() * w, rx = 8 + rnd() * 26, ry = 4 + rnd() * 13, y = h * 0.55 - ry * 0.3 + rnd() * 6;
      ctx.fillStyle = ['#4d6a38', '#5d7a42', '#40592f', '#6f8a4e'][i % 4];
      for (const ox of [-w, 0, w]) { ctx.beginPath(); ctx.ellipse(x + ox, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.filter = 'none';
    const t = canvasTexture(c, 1);
    t.wrapS = T.RepeatWrapping;
    return t;
  }

  /* ---------------------------------------------------------------- print atlas (1024 units wide, drawn at half size on low) */
  const ATLAS = 1024;
  const CELLS = {
    gauge0: [0, 0, 160, 160], gauge1: [160, 0, 160, 160], gauge2: [320, 0, 160, 160], gauge3: [0, 160, 160, 160], gate: [928, 0, 96, 460],
    paper: [512, 0, 192, 256], keypad: [704, 0, 128, 192], breakers: [160, 160, 256, 96], radio: [512, 256, 192, 90], plate: [704, 256, 192, 60], speaker: [160, 256, 128, 128],
    sheen: [512, 512, 128, 128], white: [840, 0, 24, 24], key_lever: [704, 330, 160, 44], key_doors: [704, 376, 160, 44], key_horn: [704, 422, 160, 44], key_eb: [704, 468, 160, 44],
  };
  const STRIP_TEXTS = ['TRACTION', 'FREIN', 'PANTO', 'DJ', 'KLIMA', 'RADIO', 'PZB', 'ETCS', 'ECLAIRAGE', 'ESSUIE-GL.', 'URGENCE', 'PORTES', 'CHAUFF.', 'SABLAGE', 'VEILLE', 'BP PN'];
  STRIP_TEXTS.forEach((_, i) => { CELLS['strip' + i] = [(i % 4) * 128, 580 + Math.floor(i / 4) * 26, 128, 26]; });

  /* the notch plate: ticks on the slot side (right), every notch a tick, every second one a number */
  function drawGate(ctx, w, h, uOf, slotLeft) {
    ctx.fillStyle = '#0c0d0f'; ctx.fillRect(0, 0, w, h);
    for (let n = LEVER_MAX; n >= LEVER_MIN; n--) {
      const y = uOf(n) * h, eb = n === NOTCH_EB, zero = n === 0;
      const col = eb ? '#ff5a4a' : n > 0 ? '#63e89a' : zero ? '#ffffff' : '#ffbe5c', big = eb || zero || n === LEVER_MAX || n % 2 !== 0;
      const tw = w * (zero ? 0.3 : big ? 0.2 : 0.12);
      ctx.fillStyle = col; ctx.fillRect(slotLeft ? 0 : w - tw, y - 2, tw, zero ? 5 : 3.4);
      if (!big) continue;
      ctx.font = `800 ${eb ? 40 : 37}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText(notchLabel(n), slotLeft ? w * 0.62 : w * 0.38, y + 1);
    }
  }

  function drawPaper(ctx, w, h) {   // the timetable sheet
    ctx.fillStyle = '#f4f1e6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b8283a'; ctx.fillRect(10, 10, 34, 14);
    ctx.fillStyle = '#22262b'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText('FAHRPLAN 3412', 52, 23);
    const rnd = seeded(31); let min = 4;
    for (let i = 0; i < 14; i++) {
      const y = 40 + i * 15;
      ctx.fillStyle = i % 2 ? '#f4f1e6' : '#e6e1d0'; ctx.fillRect(8, y - 11, w - 16, 15);
      ctx.fillStyle = '#33383e'; ctx.fillRect(12, y - 7, 46 + rnd() * 46, 5);
      min += 2 + Math.floor(rnd() * 5); ctx.font = `600 11px ${FONT}`; ctx.fillText('13.' + String(min % 60).padStart(2, '0'), 126, y);
      ctx.fillStyle = i === 4 || i === 9 ? '#c0281f' : '#8a8f94'; ctx.fillRect(166, y - 7, 12, 5);
    }
    ctx.strokeStyle = '#9a958a'; ctx.lineWidth = 1; for (const x of [118, 160]) { ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x, h - 12); ctx.stroke(); }
  }

  function drawKeypad(ctx, w, h) {   // grey train-radio panel: two small displays, number keys, yellow function keys, the red emergency key
    ctx.fillStyle = '#c4c8c6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#111416'; ctx.fillRect(12, 10, 44, 20); ctx.fillRect(66, 10, 44, 20);
    ctx.fillStyle = '#ff8a3a'; ctx.font = `700 15px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText('12', 34, 21); ctx.fillText('0341', 88, 21);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { ctx.fillStyle = '#e9ebe8'; ctx.fillRect(48 + c * 18, 42 + r * 19, 14, 14); ctx.strokeStyle = '#5c6264'; ctx.lineWidth = 1.5; ctx.strokeRect(48 + c * 18, 42 + r * 19, 14, 14); }
    for (let r = 0; r < 4; r++) { ctx.fillStyle = '#e8b820'; ctx.fillRect(12, 42 + r * 19, 24, 14); ctx.strokeStyle = '#3a3420'; ctx.strokeRect(12, 42 + r * 19, 24, 14); }
    ctx.fillStyle = '#e8b820'; ctx.fillRect(50, 126, 26, 22); ctx.fillRect(82, 126, 26, 22); ctx.fillStyle = '#7d2230'; ctx.fillRect(50, 154, 26, 22); ctx.fillRect(82, 154, 26, 22);
    ctx.beginPath(); ctx.arc(25, 155, 14, 0, Math.PI * 2); ctx.fillStyle = '#c62a22'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#e9ebe8'; ctx.stroke();
  }

  function drawBreakers(ctx, w, h) {   // two rows of rocker switches with their engraved strip between them
    ctx.fillStyle = '#17181a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a2c2f'; ctx.fillRect(6, h / 2 - 9, w - 12, 18);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) {
      const x = 11 + i * 26.6, y = r ? h / 2 + 13 : 5, on = (i * 3 + r) % 5 !== 0;
      const g = ctx.createLinearGradient(0, y, 0, y + 30); g.addColorStop(0, on ? '#f0f0ea' : '#7d8084'); g.addColorStop(0.55, on ? '#b9bbb8' : '#a5a8ab'); g.addColorStop(1, on ? '#74777a' : '#e2e3de');
      ctx.fillStyle = '#050607'; ctx.fillRect(x - 1, y - 1, 18, 32); ctx.fillStyle = g; ctx.fillRect(x + 1, y + 1, 14, 28);
      ctx.fillStyle = '#d9dad4'; ctx.fillRect(x + 1, h / 2 - 5 + r * 5, 13, 3);
    }
  }

  function drawRadio(ctx, w, h) {   // cab radio: LCD, volume dial, coloured keys
    ctx.fillStyle = '#121417'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6f8f3a'; ctx.fillRect(14, 12, 104, 28); ctx.fillStyle = '#16210a'; ctx.font = `700 19px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('GSM-R  CFL', 19, 27);
    const cols = ['#e8b820', '#d8dcdf', '#d8dcdf', '#4aa06a', '#c0322a'];
    cols.forEach((c, i) => { ctx.fillStyle = '#050607'; ctx.fillRect(13 + i * 34, 54, 28, 22); ctx.fillStyle = c; ctx.fillRect(15 + i * 34, 56, 24, 17); });
    ctx.beginPath(); ctx.arc(156, 27, 17, 0, Math.PI * 2); ctx.fillStyle = '#2d3136'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#6a7077'; ctx.stroke(); ctx.beginPath(); ctx.moveTo(156, 27); ctx.lineTo(166, 15); ctx.strokeStyle = '#f2f4f5'; ctx.stroke();
  }

  /* Draws every cell the cabs use. info: { gateU, slotLeft, plate: [line 1, line 2], labels: { lever, doors, horn, eb } } */
  function makeAtlas(size, info, aniso) {
    const canvas = makeCanvas(size, size), ctx = canvas.getContext('2d'), k = size / ATLAS;
    const cell = (name, fn) => { const [x, y, w, h] = CELLS[name]; ctx.save(); ctx.setTransform(k, 0, 0, k, x * k, y * k); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); fn(ctx, w, h); ctx.restore(); };
    cell('gate', (x, w, h) => drawGate(x, w, h, info.gateU, info.slotLeft));
    for (let i = 0; i < 4; i++) cell('gauge' + i, (x, w) => drawGauge(x, w, i));
    cell('paper', drawPaper); cell('keypad', drawKeypad); cell('breakers', drawBreakers); cell('radio', drawRadio);
    cell('speaker', (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.fillStyle = '#4a4c4e'; for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) { x.beginPath(); x.arc(8 + c * 10.2, 8 + r * 10.2, 2.5, 0, Math.PI * 2); x.fill(); } });
    cell('plate', (x, w, h) => { roundRect(x, 1, 1, w - 2, h - 2, 7); x.fillStyle = '#d9d5c4'; x.fill(); x.strokeStyle = '#7a7668'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#1c1e20'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 28px ${FONT}`; x.fillText(info.plate[0], w / 2, 21); x.font = `700 16px ${FONT}`; x.fillText(info.plate[1], w / 2, 46); });
    STRIP_TEXTS.forEach((text, i) => cell('strip' + i, (x, w, h) => { x.fillStyle = '#d6d4c8'; roundRect(x, 1, 2, w - 2, h - 4, 3); x.fill(); x.fillStyle = '#1d1f21'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 17px ${FONT}`; x.fillText(text, w / 2, h / 2 + 1); }));
    cell('white', (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); });
    cell('sheen', (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,0.1)'); g.addColorStop(0.34, 'rgba(255,255,255,0.04)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    for (const [id, label] of Object.entries(info.labels)) if (label) cell('key_' + id, (x, w, h) => {   // the name of a control, engraved light on dark
      x.font = `700 ${label.length > 1 ? 27 : 32}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const pw = Math.min(w - 4, Math.max(44, x.measureText(label).width + 24));
      roundRect(x, (w - pw) / 2, 2, pw, h - 4, 6); x.fillStyle = '#15171a'; x.fill();
      x.fillStyle = '#f4f1e4'; x.fillText(label, w / 2, h / 2 + 2, w - 12);
    });
    const texture = canvasTexture(canvas, aniso);
    const uv = {};
    for (const name of Object.keys(CELLS)) { const [x, y, w, h] = CELLS[name], e = 0.75 / k; uv[name] = [(x + e) / ATLAS, 1 - (y + h - e) / ATLAS, (x + w - e) / ATLAS, 1 - (y + e) / ATLAS]; }
    return { texture, uv };
  }

  const GAUGES = [{ max: 10, major: 2, red: 8, unit: 'bar', at: 0.52 }, { max: 120, major: 20, red: 100, unit: '°C', at: 0.58 }, { max: 30, major: 5, red: 27, unit: 'kV', at: 0.82 }, { max: 1000, major: 200, red: 850, unit: 'A', at: 0.35 }];
  function drawGauge(ctx, s, i) {   // small round gauge with its needle at rest
    const f = GAUGES[i], c = s / 2, R = c * 0.97, ink = '#f4f6f8', at = (a, r) => [c + r * R * Math.sin(a), c - r * R * Math.cos(a)];
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fillStyle = '#0d0f12'; ctx.fill();
    if (i < 2) { ctx.beginPath(); ctx.arc(c, c, R * 0.4, 0, Math.PI * 2); ctx.fillStyle = '#5fb4d8'; ctx.fill(); }   // the pale blue centre of the French brake gauges
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let v = 0; v <= f.max + 0.01; v += f.major / 2) {
      const a = (-135 + (270 * v) / f.max) * DEG, major = Math.abs(v / f.major - Math.round(v / f.major)) < 0.01, p = at(a, 0.95), q = at(a, major ? 0.76 : 0.85);
      ctx.strokeStyle = v >= f.red ? '#d2352a' : ink; ctx.lineWidth = s * (major ? 0.028 : 0.016); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      if (major) { const t = at(a, 0.58); ctx.fillStyle = ink; ctx.font = `700 ${Math.round(s * (f.max >= 100 ? 0.1 : 0.13))}px ${FONT}`; ctx.fillText(String(Math.round(v)), t[0], t[1]); }
    }
    ctx.fillStyle = ink; ctx.font = `700 ${Math.round(s * 0.11)}px ${FONT}`; ctx.fillText(f.unit, c, c + R * 0.62);
    const a = (-135 + 270 * f.at) * DEG, tip = at(a, 0.82), tail = at(a, -0.18);
    ctx.strokeStyle = i < 2 ? '#ffffff' : '#ff7a1a'; ctx.lineWidth = s * 0.035; ctx.beginPath(); ctx.moveTo(tail[0], tail[1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, s * 0.055, 0, Math.PI * 2); ctx.fillStyle = '#c8ccd2'; ctx.fill();
  }

  TS.cabParts = { Bag, rgb, grid, circle, rrect, turned, tube, quad, shadow, softTexture, grainTexture, reflectionTexture, sideViewTexture, makeAtlas, STRIP_TEXTS };
})();
