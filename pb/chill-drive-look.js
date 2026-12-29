/* chill-drive-look.js — everything you SEE in the 3D Cruiser: sky, hills, road, roadside, cars (29 Dec 2026).
 * The rules (speed, steering, traffic, scores) stay in chill-drive.html; this file only draws them.
 *
 * The road is a centreline cl[] of points {x,y,z,h}; the page keeps |h| below 90°, so z always grows and the road never crosses itself.
 * That lets the hills be ONE grid per chunk: a row per road point, columns at a fixed distance dx in world x, and no fold in a bend.
 * All pictures are painted here on canvases: nothing to download. Classic script, needs window.THREE. */
(function () {
  "use strict";
  const THREE = window.THREE;
  if (!THREE) return;

  /* ---------- small maths ---------- */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const hash2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 269.5) * 43758.5453; return v - Math.floor(v); };
  /** Value noise 0..1; with `wrap` it repeats after that many cells (for textures that tile). */
  function noise(x, y, wrap) {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const w = (n) => (wrap ? ((n % wrap) + wrap) % wrap : n);
    const h = (a, b) => hash2(w(a), w(b));
    return mix(mix(h(xi, yi), h(xi + 1, yi), su), mix(h(xi, yi + 1), h(xi + 1, yi + 1), su), sv);
  }
  function fbm(x, y, octaves, wrap) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0, f = 1; o < octaves; o++, f *= 2, amp *= 0.5) { sum += amp * noise(x * f + o * 17, y * f + o * 31, wrap ? wrap * f : 0); norm += amp; }
    return sum / norm;
  }
  const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const css = (hex) => "#" + hex.toString(16).padStart(6, "0");

  /* ---------- the three worlds ---------- */
  const LOOKS = [
    { key: "meadow", top: 0x2f7fcf, mid: 0x86c1ec, horizon: 0xdcebee, sun: [-0.6, 0.3, 0.74], sunCol: 0xfff1c4, glow: 0.5, disc: 0.99945,
      cloud: 0.5, cloudCol: 0xffffff, cloudShade: 0xa9c3da, light: [-0.62, 0.72, -0.3], lightCol: 0xfff0d2, lightI: 3.1, hemi: [0xcfe6ff, 0x7f9a5c, 1.75],
      ridges: [0xa9c3cf, 0x8fb0b4], ridgeH: [70, 42], hills: 52, fog: [130, 830], fogLow: [90, 480] },
    { key: "desert", top: 0x3d5a9c, mid: 0xf08f62, horizon: 0xffd2a0, sun: [-0.42, 0.115, 0.9], sunCol: 0xffe2a0, glow: 0.95, disc: 0.9978,
      cloud: 0.5, cloudCol: 0xffc49a, cloudShade: 0xb0607a, light: [-0.75, 0.5, -0.12], lightCol: 0xffc890, lightI: 3.3, hemi: [0xe8b0a0, 0xb0683e, 1.6],
      ridges: [0xdf9f8c, 0xc27a68], ridgeH: [95, 60], hills: 34, fog: [150, 860], fogLow: [100, 480] },
    { key: "night", top: 0x070a24, mid: 0x1c1650, horizon: 0x5a2a72, sun: [-0.5, 0.42, 0.76], sunCol: 0xe6ecff, glow: 0.32, disc: 0.9992,
      cloud: 0.3, cloudCol: 0x6a3f8c, cloudShade: 0x1a1440, light: [-0.5, 0.7, -0.3], lightCol: 0x9fb0ff, lightI: 1.3, hemi: [0x5868c8, 0x2a1c48, 1.7],
      ridges: null, hills: 3, fog: [90, 760], fogLow: [70, 460] },
  ];

  /* The areas along the road, 450 m to 1.1 km each and never the same twice in a row. */
  const AREAS = { meadow: ["open", "avenue", "forest", "village", "vines", "viaduct"], desert: ["open", "canyon", "cacti", "mesas", "viaduct", "stop"], night: ["towers", "bars", "arches", "bridge"] };

  /* ---------- painted textures ---------- */
  function canvasTexture(w, h, paint, opts) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    paint(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c), o = opts || {};
    t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.wrapT = o.clamp || o.clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.anisotropy = o.aniso || 1;
    return t;
  }
  /** Fill a canvas pixel by pixel: fn(x, y) -> [r, g, b] (0..255). */
  function pixels(ctx, w, h, fn) {
    const img = ctx.createImageData(w, h), d = img.data;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const p = fn(x, y); d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = 255; }
    ctx.putImageData(img, 0, 0);
  }
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

  const cloudTex = () => once("cloud", () => canvasTexture(256, 256, (g, w, h) => pixels(g, w, h, (x, y) => { const v = 255 * fbm(x / 32, y / 32, 5, 8); return [v, v, v]; }), { data: true }));
  const detailTex = () => once("detail", () => canvasTexture(256, 256, (g, w, h) => pixels(g, w, h, (x, y) => {
    const v = 255 * clamp(0.5 + (fbm(x / 8, y / 8, 3, 32) - 0.5) * 0.9 + (hash2(x, y) - 0.5) * 0.34, 0, 1); return [v, v, v]; }), { data: true, aniso: 4 }));

  const GROUND_M = 420;      // metres covered by one tile of the ground picture
  const FIELD_COLOURS = [0x7fae4c, 0x92b957, 0x6b9f45, 0xa8bf5f, 0xd2b95e, 0x86b350, 0xe3cf5a, 0x759c49, 0xb7a565, 0x8cba5b];
  function paintFields(g, w, h) {      // a patchwork of fields: cells with a colour, a row direction and a hedge round them
    const N = 6, seeds = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const n = j * N + i;
      seeds.push({ x: i + 0.2 + 0.6 * hash(n + 3), y: j + 0.2 + 0.6 * hash(n + 57), col: rgb(FIELD_COLOURS[Math.floor(hash(n + 91) * FIELD_COLOURS.length)]), a: hash(n + 131) * Math.PI, rows: hash(n + 17) < 0.55 ? 9 + hash(n) * 8 : 0 });
    }
    pixels(g, w, h, (px, py) => {
      const x = px / w * N, y = py / h * N, wx = x + (noise(x * 2, y * 2, N * 2) - 0.5) * 0.12, wy = y + (noise(x * 2 + 9, y * 2, N * 2) - 0.5) * 0.12;
      const ci = Math.floor(x), cj = Math.floor(y); let d1 = 9, d2 = 9, s = seeds[0];
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const q = seeds[((j + N) % N) * N + ((i + N) % N)], dx = q.x + Math.floor(i / N) * N - wx, dy = q.y + Math.floor(j / N) * N - wy, d = Math.abs(dx) + Math.abs(dy) * 1.15;
        if (d < d1) { d2 = d1; d1 = d; s = q; } else if (d < d2) d2 = d;
      }
      const edge = d2 - d1, tone = 0.88 + 0.24 * fbm(x * 3, y * 3, 3, N * 3) + (s.rows ? 0.05 * Math.sin((x * Math.cos(s.a) + y * Math.sin(s.a)) * s.rows * 6) : 0);
      const hedge = 1 - 0.52 * (1 - smooth(0.02, 0.07, edge));
      return [s.col[0] * tone * hedge, s.col[1] * tone * mix(1, hedge, 0.8), s.col[2] * tone * hedge];
    });
  }
  function paintSand(g, w, h) {
    const a = rgb(0xe6ac68), b = rgb(0xc9803f), c = rgb(0xf3cd92);
    pixels(g, w, h, (px, py) => {
      const x = px / w * 6, y = py / h * 6, n = fbm(x, y, 4, 6), r = 0.5 + 0.5 * Math.sin((y * 9 + n * 7) * TAU / 2), t = smooth(0.35, 0.7, n), k = 0.93 + 0.1 * r;
      return [0, 1, 2].map((i) => mix(mix(a[i], b[i], t), c[i], smooth(0.62, 0.8, fbm(x + 2, y + 4, 3, 6))) * k);
    });
  }
  function paintCityGround(g, w, h) {
    g.fillStyle = "#1a1a30"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(96,86,190,.5)"; g.lineWidth = Math.max(1, w / 512);
    for (let i = 0; i <= 28; i++) { const p = i / 28 * w; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
  }
  const groundTex = (key, low, aniso) => once("ground-" + key + low, () => canvasTexture(low || key === "desert" ? 512 : 1024, low || key === "desert" ? 512 : 1024, key === "meadow" ? paintFields : key === "desert" ? paintSand : paintCityGround, { aniso }));

  /* The road picture: 17 m wide, 16 m long. Three lanes of 4.2 m (where the traffic really drives), a line at the edge, a hard shoulder. */
  const ROAD_HALF = 8.5, ROAD_LEN = 16, LANE_EDGE = 2.09, SIDE_LINE = 6.45;
  function roadTex(key, aniso) {
    return once("road-" + key, () => canvasTexture(512, 512, (g, w, h) => {
      const base = rgb(key === "desert" ? 0x77706c : key === "night" ? 0x20212f : 0x64676d), m = (x) => (x + ROAD_HALF) / (2 * ROAD_HALF) * w;
      pixels(g, w, h, (px, py) => {
        const x = px / w * 2 * ROAD_HALF - ROAD_HALF; let k = 0.93 + 0.16 * (hash2(px, py) - 0.5) + 0.16 * (fbm(px / 32, py / 32, 3, 16) - 0.5);
        for (const lane of [-4.18, 0, 4.18]) for (const wheel of [-0.85, 0.85]) k -= 0.075 * Math.exp(-(((x - lane - wheel) / 0.34) ** 2));   // the darker wheel tracks
        if (Math.abs(x) > SIDE_LINE + 0.3) k *= 0.94;
        return [base[0] * k, base[1] * k, base[2] * k];
      });
      const line = key === "desert" ? "#f3dfae" : key === "night" ? "#8f9ac8" : "#eef0ee";
      g.strokeStyle = "rgba(20,20,24,.15)"; g.lineWidth = 1.3;                                              // repaired cracks
      for (let c = 0; c < 5; c++) { let x = hash(c + 5) * w, y = hash(c + 15) * h * 0.6; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (hash(c * 9 + s) - 0.5) * 34; y += 12 + hash(c * 7 + s) * 16; g.lineTo(x, y); } g.stroke(); }
      g.fillStyle = line; g.globalAlpha = 0.92;
      for (const s of [-1, 1]) { g.fillRect(m(s * SIDE_LINE - 0.1), 0, m(0.2) - m(0), h); g.fillRect(m(s * LANE_EDGE - 0.08), 0, m(0.16) - m(0), h * 0.4); }
      g.globalAlpha = 1; g.fillStyle = "rgba(60,60,64,.35)";                                                // worn paint
      for (let i = 0; i < 260; i++) g.fillRect(m((hash(i) < 0.5 ? -1 : 1) * (hash(i + 400) < 0.5 ? SIDE_LINE : LANE_EDGE) + (hash(i + 800) - 0.5) * 0.24), hash(i + 1200) * h, 1.4, 1 + hash(i + 1600) * 5);
    }, { aniso }));
  }
  const grassTex = (dry) => once("tuft" + dry, () => canvasTexture(64, 64, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = w * (0.12 + 0.76 * hash(i)), t = h * (0.05 + 0.5 * hash(i + 40)), lean = (hash(i + 80) - 0.5) * 22;
      const grd = g.createLinearGradient(0, t, 0, h); grd.addColorStop(0, dry ? "#e2bf78" : "#b4d267"); grd.addColorStop(1, dry ? "#8a5f36" : "#476f2c");
      g.fillStyle = grd; g.beginPath(); g.moveTo(x - 2.6, h); g.quadraticCurveTo(x, (h + t) / 2, x + lean, t); g.quadraticCurveTo(x + 2, (h + t) / 2, x + 2.6, h); g.fill();
    }
  }, { clamp: true }));
  const glowTex = () => once("glow", () => canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.42)"); r.addColorStop(0.6, "rgba(255,255,255,.1)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, w); }, { clamp: true }));
  const shadowTex = () => once("shadow", () => canvasTexture(64, 128, (g, w, h) => {
    g.filter = "blur(7px)"; g.fillStyle = "#000"; g.fillRect(13, 13, w - 26, h - 26);
    if (g.filter !== "blur(7px)") {      // Safari has no canvas blur: a stack of rounded boxes instead
      g.clearRect(0, 0, w, h); g.fillStyle = "rgba(0,0,0,.11)"; for (let i = 0; i < 11; i++) { g.beginPath(); const e = 2 + i * 1.5; g.ellipse ? g.roundRect ? g.roundRect(e, e, w - 2 * e, h - 2 * e, 14) : g.rect(e, e, w - 2 * e, h - 2 * e) : 0; g.fill(); }
    } }, { clamp: true }));
  const WIN = { cols: 16, rows: 32, w: 2.1, h: 2.9 };      // one tile of the facade picture: 16 windows of 2.1 m by 32 floors of 2.9 m
  const windowTex = (aniso) => once("windows", () => canvasTexture(512, 1024, (g, w, h) => {
    g.fillStyle = "#14132b"; g.fillRect(0, 0, w, h); const cw = w / WIN.cols, ch = h / WIN.rows, lit = ["#ffd98a", "#ffc06a", "#fff1c8", "#7fe3ff", "#ff8fd0"];
    for (let r = 0; r < WIN.rows; r++) for (let c = 0; c < WIN.cols; c++) {
      const n = r * WIN.cols + c, on = hash(n + 5) < 0.34 + 0.25 * hash(r + 900); g.globalAlpha = on ? 0.45 + 0.55 * hash(n + 77) : 1; g.fillStyle = on ? lit[Math.floor(hash(n + 31) ** 2 * lit.length)] : "#232345";
      g.fillRect(c * cw + cw * 0.17, r * ch + ch * 0.2, cw * 0.66, ch * 0.56); g.globalAlpha = 1;
    } }, { aniso }));
  const SIGNS = ["MOIEN", "KAFFI", "24/7", "KACHKÉIS", "HOTEL", "KINO", "TAXI", "GUTT NUECHT"];
  const SIGN_COLOURS = [0xff4fa8, 0x4de8ff, 0xffd34d, 0x9a7bff, 0x5dffa8];
  const signTex = () => once("signs", () => canvasTexture(512, 1024, (g, w, h) => {
    const rh = h / SIGNS.length; g.textAlign = "center"; g.textBaseline = "middle";
    SIGNS.forEach((word, i) => {
      const col = css(SIGN_COLOURS[i % SIGN_COLOURS.length]); g.fillStyle = "#0c0a1e"; g.fillRect(0, i * rh, w, rh); g.strokeStyle = col; g.lineWidth = 6; g.strokeRect(9, i * rh + 9, w - 18, rh - 18);
      let size = 84; do { g.font = `800 ${size -= 4}px Geist, system-ui, sans-serif`; } while (g.measureText(word).width > w - 70);
      g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col; g.fillText(word, w / 2, (i + 0.52) * rh); g.shadowBlur = 0; g.fillStyle = "rgba(255,255,255,.72)"; g.fillText(word, w / 2, (i + 0.52) * rh);
    }); }));
  const skylineTex = () => once("skyline", () => canvasTexture(2048, 256, (g, w, h) => {
    for (const layer of [0, 1]) for (let x = 0, n = layer * 500; x < w; n++) {
      const bw = 22 + hash(n) * 46, bh = (layer ? 40 : 80) + hash(n + 70) ** 2 * (layer ? 90 : 160); g.fillStyle = layer ? "#1b1640" : "#372359"; g.fillRect(x, h - bh, bw, bh);
      for (let yy = h - bh + 6; yy < h - 20; yy += 7) for (let xx = x + 4; xx < x + bw - 5; xx += 7) if (hash(xx * 3 + yy * 7) < (layer ? 0.3 : 0.18)) { g.fillStyle = hash(xx + yy) < 0.7 ? "rgba(255,214,140,.75)" : "rgba(120,225,255,.75)"; g.fillRect(xx, yy, 3, 3); }
      x += bw + (hash(n + 9) < 0.3 ? 8 : 0);
    } }, { clampT: true }));
  /** What the paint of a car mirrors: the sky of this world, a dark band of land and the road. */
  const reflectionTex = (L) => once("env-" + L.key, () => { const t = canvasTexture(512, 256, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h * 0.5); s.addColorStop(0, css(L.top)); s.addColorStop(0.55, css(L.mid)); s.addColorStop(1, css(L.horizon)); g.fillStyle = s; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = L.key === "meadow" ? "#5c7a48" : L.key === "desert" ? "#8a4f36" : "#141030"; g.fillRect(0, h * 0.5, w, h * 0.5);
    for (let i = 0; i < 90; i++) { const bh = 4 + hash(i) * (L.key === "night" ? 60 : 12); g.fillRect(i * w / 90, h * 0.5 - bh, w / 90 + 1, bh); }
    if (L.key === "night") for (let i = 0; i < 120; i++) { g.fillStyle = css(SIGN_COLOURS[i % 5]); g.fillRect(hash(i) * w, h * (0.34 + 0.16 * hash(i + 50)), 3, 3 + hash(i + 9) * 9); }
    const u = (Math.atan2(L.light[2], L.light[0]) / TAU + 0.5) * w, v = (0.5 - Math.asin(L.light[1]) / Math.PI) * h, r = g.createRadialGradient(u, v, 0, u, v, 46); r.addColorStop(0, "#fff"); r.addColorStop(0.3, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, { clamp: true }); t.mapping = THREE.EquirectangularReflectionMapping; return t; });

  /* ---------- geometry helpers ---------- */
  /** Collects triangles with a colour per vertex; the parts of a model become one mesh. */
  class Parts {
    constructor() { this.p = []; this.n = []; this.c = []; }
    add(geometry, colour, matrix) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); if (matrix) g.applyMatrix4(matrix);
      const p = g.attributes.position, n = g.attributes.normal, fixed = typeof colour === "function" ? null : lin(colour);
      for (let i = 0; i < p.count; i++) {
        this.p.push(p.getX(i), p.getY(i), p.getZ(i)); this.n.push(n.getX(i), n.getY(i), n.getZ(i));
        const c = fixed || colour(p.getX(i), p.getY(i), p.getZ(i)); this.c.push(c[0], c[1], c[2]);
      }
      return this;
    }
    box(w, h, d, x, y, z, colour) { return this.add(new THREE.BoxGeometry(w, h, d), colour, new THREE.Matrix4().makeTranslation(x, y, z)); }
    /** A flat polygon (its points in order round the edge); both sides if `both`. */
    poly(points, colour, both) {
      const c = lin(colour), a = new THREE.Vector3(...points[0]), nrm = new THREE.Vector3(...points[1]).sub(a).cross(new THREE.Vector3(...points[2]).sub(a)).normalize();
      for (let i = 1; i + 1 < points.length; i++) for (const s of both ? [1, -1] : [1]) for (const q of s > 0 ? [points[0], points[i], points[i + 1]] : [points[0], points[i + 1], points[i]]) { this.p.push(...q); this.n.push(nrm.x * s, nrm.y * s, nrm.z * s); this.c.push(...c); }
      return this;
    }
    geometry() {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      return g;
    }
  }
  const at = (x, y, z, rx, ry, rz, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1).multiplyScalar(s || 1));
  /** Smooth normals, except across edges sharper than the crease angle. */
  function creaseNormals(g, angle) {
    const src = g.index ? g.toNonIndexed() : g, p = src.attributes.position, faces = [], at3 = new Map(), limit = Math.cos(angle), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); const n = b.sub(a).cross(c.sub(a)).clone(); faces.push({ n, u: n.clone().normalize() }); for (let k = 0; k < 3; k++) { const q = key(i + k); if (!at3.has(q)) at3.set(q, []); at3.get(q).push(i / 3); } }
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const me = faces[Math.floor(i / 3)], sum = new THREE.Vector3(); for (const f of at3.get(key(i))) if (faces[f].u.dot(me.u) >= limit) sum.add(faces[f].n); sum.normalize(); out.set([sum.x, sum.y, sum.z], i * 3); }
    src.setAttribute("normal", new THREE.BufferAttribute(out, 3)); return src;
  }

  /* ---------- cars ---------- */
  /* Side view of each body, metres, +z = front. ws/rf/rr/rw = the four corners of the cabin (windscreen foot, roof front, roof rear, rear window foot). */
  const BODIES = {
    coupe: { w: 1.96, nose: 2.24, tail: -2.2, hood: 0.8, cowl: 0.9, deck: 0.98, ws: [0.86, 0.9], rf: [-0.02, 1.3], rr: [-0.72, 1.33], rw: [-1.86, 0.99], wheel: 0.37, axles: [1.38, -1.36], spoiler: true },
    hatch: { w: 1.82, nose: 2.02, tail: -1.98, hood: 0.86, cowl: 0.98, deck: 1.0, ws: [1.0, 0.97], rf: [0.2, 1.48], rr: [-1.42, 1.5], rw: [-1.88, 1.02], wheel: 0.34, axles: [1.26, -1.26] },
    sedan: { w: 1.86, nose: 2.34, tail: -2.34, hood: 0.84, cowl: 0.96, deck: 1.0, ws: [0.96, 0.95], rf: [0.12, 1.43], rr: [-0.92, 1.44], rw: [-1.68, 1.0], wheel: 0.35, axles: [1.42, -1.4] },
    suv: { w: 1.94, nose: 2.26, tail: -2.24, hood: 1.0, cowl: 1.12, deck: 1.14, ws: [1.02, 1.11], rf: [0.3, 1.68], rr: [-1.66, 1.7], rw: [-2.1, 1.16], wheel: 0.4, axles: [1.36, -1.38] },
    van: { w: 2.0, nose: 2.5, tail: -2.6, hood: 1.08, cowl: 1.22, deck: 1.24, ws: [1.72, 1.2], rf: [0.98, 2.06], rr: [-2.46, 2.1], rw: [-2.56, 1.24], wheel: 0.38, axles: [1.62, -1.62], blind: true },
  };
  const CAR_SCALE = 1.12;
  /** Extrude a side view to a car part; `shape(x, y, z)` returns the factor the half width is multiplied with. */
  function extrudeSide(shape, width, bevel, factor) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 9 }), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), x = -(p.getZ(i) - (width - 2 * bevel) / 2); p.setXYZ(i, x * factor(y, z), y, z); }
    return creaseNormals(g, 0.62);
  }
  function carGeometry(name) {
    return once("car-" + name, () => {
      const B = BODIES[name], r = B.wheel + 0.075, [fz, rz] = B.axles, low = 0.27, S = new THREE.Shape();
      S.moveTo(B.tail + 0.1, low); S.lineTo(rz - r, low); S.lineTo(rz - r, B.wheel); S.absarc(rz, B.wheel, r, Math.PI, 0, true); S.lineTo(rz + r, low);
      S.lineTo(fz - r, low); S.lineTo(fz - r, B.wheel); S.absarc(fz, B.wheel, r, Math.PI, 0, true); S.lineTo(fz + r, low); S.lineTo(B.nose - 0.08, low);
      S.quadraticCurveTo(B.nose + 0.03, 0.42, B.nose - 0.02, 0.6); S.quadraticCurveTo(B.nose - 0.06, B.hood - 0.04, B.nose - 0.34, B.hood); S.quadraticCurveTo(B.ws[0] + 0.4, B.cowl - 0.01, B.ws[0] - 0.1, B.cowl + 0.02);
      S.lineTo(B.rw[0], B.deck); S.quadraticCurveTo(B.tail + 0.02, B.deck, B.tail, B.deck - 0.16); S.quadraticCurveTo(B.tail - 0.04, 0.5, B.tail + 0.1, low);
      const plan = (z) => 1 - 0.13 * smooth(fz - 0.1, B.nose, z) ** 1.6 - 0.09 * smooth(rz + 0.1, B.tail, z) ** 1.6 + (B.spoiler ? 0.035 * Math.exp(-(((z - rz) / 0.55) ** 2)) : 0);
      const half = B.w / 2, beltY = B.cowl, roofY = Math.max(B.rf[1], B.rr[1]), lean = B.blind ? 0.09 : 0.19;
      const cabinF = (y, z) => plan(z) * (1 - lean * smooth(beltY - 0.1, roofY + 0.1, y)), cabinW = B.w - 0.12, sideX = (y, z) => cabinW / 2 * cabinF(y, z);
      const K = new THREE.Shape(); K.moveTo(B.ws[0], B.ws[1] - 0.06); K.quadraticCurveTo(mix(B.ws[0], B.rf[0], 0.62), mix(B.ws[1], B.rf[1], 0.7), B.rf[0], B.rf[1]); K.quadraticCurveTo((B.rf[0] + B.rr[0]) / 2, roofY + 0.05, B.rr[0], B.rr[1]); K.quadraticCurveTo(mix(B.rr[0], B.rw[0], 0.45), mix(B.rr[1], B.rw[1], 0.32), B.rw[0], B.rw[1] - 0.06); K.closePath();
      const paint = new Parts().add(extrudeSide(S, B.w, 0.08, (y, z) => plan(z) * (1 - 0.05 * (1 - smooth(low, 0.55, y)) - 0.03 * smooth(0.7, 1.05, y))), 0xffffff).add(extrudeSide(K, cabinW, 0.06, cabinF), 0xffffff);
      const glass = new Parts(), trim = new Parts(), lamps = new Parts(), dark = 0x15171c, OUT = 0.014;
      /* side windows: front and rear, with a pillar between */
      const roofIn = 0.085, zAt = (a, b, y) => mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1]), 0, 1)), y0 = beltY + 0.045, y1 = Math.min(B.rf[1], B.rr[1]) - roofIn, pillar = mix(B.rf[0], B.rr[0], B.blind ? 0.16 : 0.42);
      for (const s of [-1, 1]) {
        const v = (y, z) => [s * (sideX(y, z) + OUT), y, z], pane = (pts) => glass.poly(s > 0 ? pts : pts.slice().reverse(), 0xffffff);
        const front = [v(y0, pillar + 0.05), v(y1, pillar + 0.05), v(y1, zAt(B.ws, B.rf, y1) - 0.12), v(y0, zAt(B.ws, B.rf, y0) - 0.2)];
        pane(front);
        if (!B.blind) pane([v(y0, zAt(B.rw, B.rr, y0) + 0.26), v(y1, zAt(B.rw, B.rr, y1) + 0.14), v(y1, pillar - 0.05), v(y0, pillar - 0.05)]);
        trim.box(0.17, 0.11, 0.13, s * (half * plan(B.ws[0]) + 0.03), beltY + 0.09, B.ws[0] - 0.2, 0x202329);                        // mirror
        trim.box(0.05, 0.1, fz - rz - 2 * r - 0.04, s * (half * 0.955), low + 0.05, (fz + rz) / 2, dark);                              // sill
        for (const z of [pillar, B.blind ? pillar - 1.2 : zAt(B.rw, B.rr, y0) + 0.34]) trim.box(0.012, beltY - low - 0.2, 0.014, s * half * 0.972 * plan(z), (beltY + low) / 2 + 0.06, z, 0x24262c);   // door gaps
        trim.box(0.02, 0.028, 0.17, s * half * 0.985 * plan(pillar), beltY - 0.14, pillar + 0.17, 0x33363e);
      }
      /* windscreen and rear window follow the curved cabin edge in three strips */
      const screen = (a, c, b, t0, t1, front) => { const pt = (t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
        for (let i = 0; i < 3; i++) { const p = pt(mix(t0, t1, i / 3)), q = pt(mix(t0, t1, (i + 1) / 3)), d = front ? 0.02 : -0.02, X = (k) => sideX(k[1], k[0]) - 0.1, quad = [[X(p), p[1] + 0.015, p[0] + d], [X(q), q[1] + 0.015, q[0] + d], [-X(q), q[1] + 0.015, q[0] + d], [-X(p), p[1] + 0.015, p[0] + d]]; glass.poly(front ? quad : quad.reverse(), 0xffffff); } };
      screen([B.ws[0], B.ws[1] - 0.06], [mix(B.ws[0], B.rf[0], 0.62), mix(B.ws[1], B.rf[1], 0.7)], B.rf, 0.16, 0.95, true);
      screen([B.rw[0], B.rw[1] - 0.06], [mix(B.rr[0], B.rw[0], 0.45), mix(B.rr[1], B.rw[1], 0.32)], B.rr, 0.2, 0.92, false);
      /* rear: bumper, diffuser, plate, lamps — the side one always sees */
      const T = B.tail, hw = half * 0.86; trim.box(B.w * 0.74, 0.14, 0.12, 0, 0.35, T + 0.09, dark).box(0.56, 0.13, 0.03, 0, B.spoiler ? 0.56 : 0.6, T - 0.02, 0x0c0d10).box(0.52, 0.11, 0.03, 0, B.spoiler ? 0.56 : 0.6, T - 0.03, 0xf2c230).box(0.05, 0.11, 0.032, 0.235, B.spoiler ? 0.56 : 0.6, T - 0.031, 0x2446a8);
      const ly = B.deck - 0.2;
      for (const s of [-1, 1]) {
        lamps.box(B.blind ? 0.14 : 0.4, B.blind ? 0.42 : 0.12, 0.08, s * (hw - (B.blind ? 0.07 : 0.2)), ly, T + 0.005, 0xff2a20); trim.box(B.blind ? 0.18 : 0.45, B.blind ? 0.47 : 0.17, 0.07, s * (hw - (B.blind ? 0.07 : 0.2)), ly, T + 0.02, 0x2a0a0c);
        lamps.box(0.4, 0.13, 0.1, s * (half * 0.66), B.hood - 0.13, B.nose - 0.08, 0xfff4d8); trim.box(0.46, 0.18, 0.09, s * (half * 0.66), B.hood - 0.13, B.nose - 0.09, dark);
        if (B.spoiler) trim.add(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 10), 0x9aa0a8, at(s * 0.52, 0.34, T + 0.0, Math.PI / 2));
      }
      if (B.spoiler) { lamps.box(hw * 1.2, 0.035, 0.06, 0, ly + 0.02, T + 0.0, 0xff2a20); trim.box(B.w * 0.78, 0.035, 0.26, 0, B.deck + 0.1, T + 0.2, dark).box(0.04, 0.1, 0.12, 0.55, B.deck + 0.04, T + 0.22, dark).box(0.04, 0.1, 0.12, -0.55, B.deck + 0.04, T + 0.22, dark); }
      trim.box(B.w * 0.6, 0.2, 0.06, 0, 0.42, B.nose - 0.02, dark).box(B.w * 0.8, 0.1, 0.08, 0, low + 0.03, B.nose - 0.09, dark).box(B.w * 0.8, 0.3, B.nose - B.tail - 0.4, 0, 0.42, 0, 0x08090b);   // grille, lip, and a dark inside behind the wheel arches
      const brake = new Parts().box(0.5, 0.045, 0.05, 0, B.rw[1] + 0.12, B.rw[0] + 0.12, 0xff3a28), left = new Parts(), right = new Parts(); for (const s of [-1, 1]) { const lx = s * (hw - (B.blind ? 0.07 : 0.2)); brake.box(B.blind ? 0.15 : 0.3, B.blind ? 0.2 : 0.13, 0.03, lx - s * 0.05, ly, T - 0.045, 0xff5a40); (s > 0 ? left : right).box(0.13, 0.13, 0.04, s * (hw - 0.03), ly - (B.blind ? 0.3 : 0), T - 0.05, 0xffa21f).box(0.13, 0.1, 0.05, s * half * 0.8, B.hood - 0.15, B.nose - 0.04, 0xffa21f); }
      return { flash: { brake: brake.geometry(), left: left.geometry(), right: right.geometry() }, paint: paint.geometry(), glass: glass.geometry(), trim: trim.geometry(), lamps: lamps.geometry(), spec: B };
    });
  }
  const wheelGeometry = () => once("wheel", () => {      // radius 1, width 1 along x, outside at +x
    const P = new Parts(), side = at(0, 0, 0, 0, 0, -Math.PI / 2); P.add(new THREE.CylinderGeometry(1, 1, 0.62, 22), 0x17181b, side).add(new THREE.CylinderGeometry(0.68, 0.68, 0.64, 20), 0x2b2e34, side);
    for (let i = 0; i < 5; i++) P.add(new THREE.BoxGeometry(0.05, 0.66, 0.17), 0xc4c9d1, at(0.32, Math.cos(i * TAU / 5) * 0.33, Math.sin(i * TAU / 5) * 0.33, i * TAU / 5));
    return P.add(new THREE.CylinderGeometry(0.15, 0.15, 0.7, 10), 0xd8dce2, side).add(new THREE.TorusGeometry(0.67, 0.045, 5, 22), 0xaeb4bd, at(0.31, 0, 0, 0, Math.PI / 2)).geometry(); });

  /* ---------- things beside the road ---------- */
  function blob(P, x, y, z, r, detail, seed, bottom, top, squash) {      // one lump of leaves, darker underneath
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, lo = lin(bottom), hi = lin(top);
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = r * (0.82 + 0.36 * noise(X * 2.1 + seed, Y * 2.1 + Z * 1.7 + seed)); p.setXYZ(i, x + X * k, y + Y * k * (squash || 0.86), z + Z * k); g.attributes.normal.setXYZ(i, X, Y, Z); }
    P.add(g, (vx, vy, vz) => { const t = clamp((vy - y) / r * 0.5 + 0.5 + (noise(vx * 3 + seed, vz * 3 + vy * 2) - 0.5) * 0.4, 0, 1); return [mix(lo[0], hi[0], t), mix(lo[1], hi[1], t), mix(lo[2], hi[2], t)]; });
  }
  const tree = (low) => once("tree" + low, () => { const P = new Parts().add(new THREE.CylinderGeometry(0.2, 0.36, 3.4, 7), 0x6a4c33, at(0, 1.3, 0)), d = low ? 1 : 2;
    for (const [x, y, z, r] of low ? [[0, 5.2, 0, 2.5], [1.3, 4, 0.5, 1.7], [-1.3, 4.2, -0.4, 1.8], [0.1, 6.6, 0.2, 1.6]] : [[0, 5, 0, 2.3], [1.5, 4.1, 0.6, 1.6], [-1.5, 4.2, -0.3, 1.7], [0.2, 4, -1.5, 1.6], [-0.2, 4.1, 1.5, 1.6], [0.8, 6.3, 0.2, 1.6], [-0.7, 6.5, -0.4, 1.5]]) blob(P, x, y, z, r, d, x * 5 + y * 3, 0x355c26, 0x8dbb4a);
    return P.geometry(); });
  const pine = () => once("pine", () => { const P = new Parts().add(new THREE.CylinderGeometry(0.16, 0.3, 2, 6), 0x5c4230, at(0, 0.8, 0)), lo = lin(0x1d4230), hi = lin(0x4f8a4e);
    for (let i = 0; i < 5; i++) { const r = 2.2 - i * 0.4, y = 2.2 + i * 1.45, g = new THREE.ConeGeometry(r, 2.6, 11, 1, true), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) { const f = 0.82 + 0.36 * hash(k % 11 + i * 13); p.setXYZ(k, p.getX(k) * f, p.getY(k) - 0.3 * hash(k % 11 + i * 7), p.getZ(k) * f); } P.add(g, (vx, vy) => { const t = clamp((vy - y + 1.5) / 3.2, 0, 1); return [mix(lo[0], hi[0], t), mix(lo[1], hi[1], t), mix(lo[2], hi[2], t)]; }, at(0, y, 0, 0, i * 0.7)); }
    return P.geometry(); });
  const bush = () => once("bush", () => { const P = new Parts(); blob(P, 0, 0.6, 0, 1.1, 1, 3, 0x3c6428, 0x93b84f, 0.8); blob(P, 0.9, 0.45, 0.3, 0.75, 1, 8, 0x3c6428, 0x86ad48, 0.8); return P.geometry(); });
  const vine = () => once("vine", () => new Parts().add(new THREE.IcosahedronGeometry(1, 0).scale(0.55, 0.75, 1.9), (x, y) => { const t = clamp(y * 0.6 + 0.6, 0, 1); return [mix(0.05, 0.3, t), mix(0.12, 0.48, t), mix(0.03, 0.08, t)]; }, at(0, 1.15, 0)).box(0.08, 1.9, 0.08, 0, 0.9, 1.7, 0x7a634a).geometry());
  const billboard = () => once("billboard", () => new Parts().box(0.35, 9, 0.35, -3.4, 2, 0, 0x54453c).box(0.35, 9, 0.35, 3.4, 2, 0, 0x54453c).box(9.6, 3.2, 0.3, 0, 7.4, 0.25, 0x2a211d).geometry());
  const station = () => once("station", () => new Parts().box(13, 4.2, 9, 5, 2, 0, 0xe9dcc4).box(13.6, 0.5, 9.6, 5, 4.3, 0, 0xc4452e).box(0.1, 2.2, 6.4, -1.56, 1.9, 0, 0x33424c).box(10, 0.45, 13, -8.4, 5, 0, 0xf2efe6).box(10.1, 0.25, 13.1, -8.4, 4.78, 0, 0xc4452e).box(0.35, 5, 0.35, -8.4, 2.4, 4, 0xd9d6cc).box(0.35, 5, 0.35, -8.4, 2.4, -4, 0xd9d6cc).box(0.9, 1.7, 0.6, -8.4, 0.8, 1.5, 0xc4452e).box(0.9, 1.7, 0.6, -8.4, 0.8, -1.5, 0xc4452e).geometry());
  const bale = () => once("bale", () => new Parts().add(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 16), (x, y, z) => { const k = 0.8 + 0.3 * noise(y * 9 + z * 7, x * 3); return [0.66 * k, 0.45 * k, 0.15 * k]; }, at(0, 0.7, 0, 0, 0, Math.PI / 2)).geometry());
  const house = () => once("house", () => { const P = new Parts(), w = 5, h = 5.4, d = 4, roof = 3.4;      // a house as in an Oesling village: light walls, slate roof
    P.box(w * 2, h + 6, d * 2, 0, h / 2 - 3, 0, 0xf1e8d6);
    for (const s of [-1, 1]) { P.poly(s > 0 ? [[w, h, d], [w, h, -d], [w, h + roof, 0]] : [[-w, h, -d], [-w, h, d], [-w, h + roof, 0]], 0xf1e8d6); const a = [-w - 0.4, h - 0.35, s * (d + 0.45)], b = [w + 0.4, h - 0.35, s * (d + 0.45)], c = [w + 0.4, h + roof + 0.12, 0], e = [-w - 0.4, h + roof + 0.12, 0]; P.poly(s > 0 ? [a, b, c, e] : [b, a, e, c], 0x4a5058, true);
      for (const x of [-3.2, 0, 3.2]) for (const y of [1.6, 4]) P.box(1.05, 1.25, 0.1, x, y, s * d, 0x3b4754).box(1.25, 0.1, 0.16, x, y - 0.68, s * d, 0xffffff); for (const z of [-1.8, 1.8]) P.box(0.1, 1.25, 1, s * w, 3.9, z, 0x3b4754); }
    return P.box(0.9, 1.9, 0.9, 2.8, h + roof - 0.3, 0.6, 0x9c5a44).box(1.1, 2.2, 0.14, -1.6, 1.1, d, 0x7a3b2c).geometry(); });
  const church = () => once("church", () => { const P = new Parts().box(9, 14, 15, 0, 1.5, 0, 0xefe6d2).box(5, 26, 5, 0, 7, -9, 0xefe6d2).add(new THREE.ConeGeometry(4.1, 13, 4), 0x434b55, at(0, 26.4, -9, 0, Math.PI / 4)); for (const s of [-1, 1]) P.poly(s > 0 ? [[4.9, 8.2, 7.7], [4.9, 8.2, -7.7], [0, 13.4, -7.7], [0, 13.4, 7.7]] : [[-4.9, 8.2, -7.7], [-4.9, 8.2, 7.7], [0, 13.4, 7.7], [0, 13.4, -7.7]], 0x4a525c, true); P.poly([[-4.5, 8.4, 7.5], [4.5, 8.4, 7.5], [0, 13.3, 7.5]], 0xefe6d2); for (const s of [-1, 1]) for (const z of [-4, 0, 4]) P.box(0.12, 3.4, 1.1, s * 4.5, 4.6, z, 0x3b4754); return P.geometry(); });
  const turbine = () => once("turbine", () => ({ mast: new Parts().add(new THREE.CylinderGeometry(0.9, 2, 70, 12), 0xf4f5f3, at(0, 30, 0)).box(2.6, 2.6, 7, 0, 65.5, 0.6, 0xf4f5f3).geometry(), rotor: (() => { const P = new Parts().add(new THREE.SphereGeometry(1.5, 10, 8), 0xf4f5f3); for (let i = 0; i < 3; i++) P.add(new THREE.CylinderGeometry(0.25, 1.15, 31, 6), 0xf4f5f3, new THREE.Matrix4().makeRotationZ(i * TAU / 3).multiply(at(0, 16, 0)).multiply(new THREE.Matrix4().makeScale(1, 1, 0.35))); return P.geometry(); })() }));
  const cactus = () => once("cactus", () => { const P = new Parts(), col = (x, y, z) => { const k = 0.78 + 0.3 * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 9)); return [0.12 * k, 0.27 * k, 0.09 * k]; }, tube = (r, len, m) => P.add(new THREE.CapsuleGeometry(r, len, 5, 12), col, m);
    tube(0.42, 5, at(0, 2.6, 0)); for (const [s, y, h] of [[1, 2.3, 1.7], [-1, 3.1, 1.3]]) { tube(0.27, 0.9, at(s * 0.75, y, 0, 0, 0, Math.PI / 2)); tube(0.27, h, at(s * 1.35, y + h / 2 + 0.1, 0)); } return P.geometry(); });
  const rock = () => once("rock", () => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.7 + 0.6 * noise(p.getX(i) * 1.6 + 5, p.getY(i) * 1.6 + p.getZ(i) * 1.3 + 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.72, p.getZ(i) * k); } g.computeVertexNormals(); return new Parts().add(g, (x, y) => { const k = 0.75 + 0.4 * (y + 0.6); return [0.5 * k, 0.25 * k, 0.14 * k]; }).geometry(); });
  const mesa = () => once("mesa", () => {      // a table mountain: rubble slope, cliff with rock layers, flat top (height 1, radius about 1)
    const SEG = 30, ringsAt = [[0, 1.35], [0.3, 1.02], [0.42, 0.9], [0.44, 0.8], [0.7, 0.78], [0.72, 0.72], [0.97, 0.7], [1, 0.64], [1, 0]], BANDS = [0xb8623c, 0xd07c4c, 0xa04e34, 0xe09a66, 0xb45a3a, 0xc97046], pos = [], idx = [], col = [];
    ringsAt.forEach(([y, r]) => { for (let i = 0; i <= SEG; i++) { const a = (i % SEG) / SEG * TAU, k = r * (0.78 + 0.5 * noise(Math.cos(a) * 2 + 7, Math.sin(a) * 2 + 7) + 0.12 * (hash(i % SEG) - 0.5)); pos.push(Math.cos(a) * k, y + (y > 0 && y < 1 ? (hash(i % SEG + y * 90) - 0.5) * 0.03 : 0), Math.sin(a) * k); } });
    for (let j = 0; j < ringsAt.length - 1; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const flat = g.toNonIndexed(); flat.computeVertexNormals();
    for (let i = 0; i < flat.attributes.position.count; i++) { const y = flat.attributes.position.getY(i), c = lin(y < 0.35 ? 0xc98450 : BANDS[Math.floor(y * 13) % BANDS.length]); col.push(...c); } flat.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); return flat; });
  const post = () => once("post", () => new Parts().box(0.12, 1.05, 0.1, 0, 0.5, 0, 0xf4f4f0).box(0.13, 0.2, 0.11, 0, 0.86, 0, 0x1b1c1f).box(0.07, 0.12, 0.12, 0, 0.86, 0, 0xff8a3c).geometry());
  const pole = () => once("pole", () => new Parts().add(new THREE.CylinderGeometry(0.12, 0.17, 9.4, 7), 0x5d4030, at(0, 4, 0)).box(2.6, 0.16, 0.16, 0, 8, 0, 0x5d4030).box(0.1, 0.2, 0.1, 1.15, 8.2, 0, 0xcfe0dc).box(0.1, 0.2, 0.1, -1.15, 8.2, 0, 0xcfe0dc).geometry());
  const lamp = () => once("lamp", () => new Parts().add(new THREE.CylinderGeometry(0.07, 0.13, 9, 7), 0x3a3d58, at(0, 4.2, 0)).box(2.6, 0.1, 0.16, -1.2, 8.7, 0, 0x3a3d58).geometry());
  const chevron = () => once("chevron", () => { const P = new Parts().box(0.1, 1.5, 0.1, 0, 0.4, 0.06, 0x777b80).box(1.5, 0.95, 0.06, 0, 1.4, 0, 0xf6f6f2); for (const x of [-0.32, 0.32]) { P.poly([[x - 0.3, 1.8, -0.04], [x + 0.02, 1.4, -0.04], [x + 0.3, 1.4, -0.04], [x - 0.02, 1.8, -0.04]], 0xc62828, true); P.poly([[x - 0.3, 1.0, -0.04], [x + 0.02, 1.4, -0.04], [x + 0.3, 1.4, -0.04], [x - 0.02, 1.0, -0.04]], 0xc62828, true); } return P.geometry(); });

  /* ---------- the world ---------- */
  /** opt: scene, renderer, camera, level() -> low|medium|high, path() -> cl[], segs() -> segments, SEG (m), CHUNK (segments), LANES */
  function create(opt) {
    const { scene, renderer, camera, SEG, CHUNK } = opt, low = () => opt.level() === "low", aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    let L = LOOKS[0], M = null, back = null, salt = 0, areas = [];
    const rh = (n) => hash(n + salt);      // every drive gets its own trees and houses; a level always the same ones
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.35; Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 74, bottom: -40, near: 1, far: 320 });
    scene.add(hemi, sun, sun.target); renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, cCol: { value: new THREE.Color() }, cShade: { value: new THREE.Color() }, glow: { value: 0 }, disc: { value: 0.999 }, cloud: { value: 0 }, t: { value: 0 }, noiseT: { value: cloudTex() } },
      vertexShader: "varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform vec3 top,mid,hor,sunCol,sunDir,cCol,cShade; uniform float glow,disc,cloud,t; uniform sampler2D noiseT;
        float dens(vec2 p){ return texture2D(noiseT,p).r*.68+texture2D(noiseT,p*3.1+.37).r*.32; }
        void main(){ vec3 v=normalize(d); float h=max(v.y,0.); vec3 c=mix(hor,mid,smoothstep(0.,.2,h)); c=mix(c,top,smoothstep(.12,.75,h));
          float s=max(dot(v,sunDir),0.); c+=sunCol*(pow(s,6.)*.22+pow(s,60.)*.5)*glow;
          float dd=smoothstep(disc-(1.-disc)*.18,disc,s); c=mix(c,sunCol*1.15,dd);
          vec2 p=v.xz/(h+.16)*.085+vec2(t*.0011,0.); float n=dens(p), a=smoothstep(1.-cloud,1.1-cloud,n+.04)*smoothstep(.02,.14,h);
          float lit=clamp((n-dens(p+normalize(sunDir.xz)*.012))*5.+.62,0.,1.); vec3 cc=mix(cShade,cCol,lit)+sunCol*pow(s,8.)*.3*glow;
          c=mix(c,cc,a*.92); gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` }));
    sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
    const stars = (() => { const v = []; for (let i = 0; i < 520; i++) { const a = hash(i) * TAU, e = 0.08 + hash(i + 900) * 1.2; v.push(Math.cos(a) * Math.cos(e) * 880, Math.sin(e) * 880, Math.sin(a) * Math.cos(e) * 880); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); const s = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.8, sizeAttenuation: false, fog: false, depthWrite: false, depthTest: false })); s.renderOrder = -9; s.frustumCulled = false; scene.add(s); return s; })();

    function makeBackdrop() {      // far ridges (or the skyline) that melt into the haze at their foot
      const g = new THREE.Group();
      if (!L.ridges) { const t = skylineTex(); t.repeat.set(3, 1); const m = new THREE.Mesh(new THREE.CylinderGeometry(840, 840, 210, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, alphaTest: 0.5, fog: false, depthWrite: false, depthTest: false })); m.position.y = 70; m.renderOrder = -8; g.add(m); return g; }
      L.ridges.forEach((colour, n) => { const S = 180, pos = [], col = [], idx = [], a = lin(colour), b = lin(L.horizon);
        for (let i = 0; i <= S; i++) { const w = (i % S) / S * TAU, x = Math.cos(w), z = Math.sin(w); let k = fbm(x * 3.4 + n * 9 + 20, z * 3.4 + 20, 4); if (L.key === "desert") k = mix(k, smooth(0.42, 0.52, k) * 0.8 + 0.08, 0.8); const y = L.ridgeH[n] * (k * 1.7 - 0.15); pos.push(x * 860, y, z * 860, x * 860, -14, z * 860, x * 860, -300, z * 860); col.push(...a, ...b, ...b); if (i < S) for (const o of [0, 1]) { const q = i * 3 + o; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); } }
        const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, depthWrite: false, depthTest: false })); m.renderOrder = -8 + n; m.frustumCulled = false; g.add(m); });
      return g;
    }
    function makeMaterials() {
      const night = L.key === "night", env = reflectionTex(L), add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
      const ground = new THREE.MeshLambertMaterial({ map: groundTex(L.key, low(), aniso), vertexColors: true });
      ground.onBeforeCompile = (s) => { s.uniforms.detailT = { value: detailTex() }; s.fragmentShader = "uniform sampler2D detailT;\n" + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb*=.62+.76*(texture2D(detailT,vMapUv*70.).r*.55+texture2D(detailT,vMapUv*11.).r*.45);"); };
      const tuft = new THREE.MeshLambertMaterial({ map: grassTex(L.key === "desert"), alphaTest: 0.4, side: THREE.DoubleSide });
      tuft.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;"); };      // both sides of a blade get the light from above
      return { ground, tuft,
        road: night ? new THREE.MeshPhongMaterial({ map: roadTex(L.key, aniso), envMap: env, reflectivity: 0.34, shininess: 60, specular: 0x333344 }) : new THREE.MeshLambertMaterial({ map: roadTex(L.key, aniso) }),
        solid: new THREE.MeshLambertMaterial({ vertexColors: true }), solid2: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), metal: new THREE.MeshPhongMaterial({ color: L.key === "night" ? 0x8a90b0 : 0xdfe4e8, envMap: env, reflectivity: 0.2, side: THREE.DoubleSide }),
        wire: new THREE.LineBasicMaterial({ color: 0x3a2a2a }),
        glass: new THREE.MeshPhongMaterial({ color: night ? 0x10131f : 0x1b242e, envMap: env, reflectivity: 0.42, shininess: 120, specular: 0x888888 }), trim: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x222222 }), lamps: new THREE.MeshBasicMaterial({ vertexColors: true, color: night ? 0xffffff : 0xd4c8c8 }),
        shadow: new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: night ? 0.5 : low() ? 0.62 : 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        neon: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), glow: new THREE.MeshBasicMaterial({ map: glowTex(), vertexColors: true, side: THREE.DoubleSide, ...add }), facade: new THREE.MeshBasicMaterial({ map: night ? windowTex(aniso) : null, vertexColors: true }), sign: new THREE.MeshBasicMaterial({ map: L.key !== "meadow" ? signTex() : null, side: THREE.DoubleSide }), env };
    }
    function setEnv(index, seed) {
      if (seed !== undefined) salt = 1 + seed % 997; areas = [];
      L = LOOKS[index]; const u = sky.material.uniforms, night = L.key === "night"; u.top.value.set(L.top); u.mid.value.set(L.mid); u.hor.value.set(L.horizon); u.sunCol.value.set(L.sunCol); u.sunDir.value.set(...L.sun).normalize(); u.cCol.value.set(L.cloudCol); u.cShade.value.set(L.cloudShade); u.glow.value = L.glow; u.disc.value = L.disc; u.cloud.value = L.cloud;
      scene.background = new THREE.Color(L.horizon); scene.fog = new THREE.Fog(L.horizon, ...(low() ? L.fogLow : L.fog)); hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2]; sun.color.set(L.lightCol); sun.intensity = L.lightI;
      const shadows = !low() && !night; renderer.shadowMap.enabled = shadows; sun.castShadow = shadows; stars.visible = night;
      if (back) { scene.remove(back); back.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); }
      back = makeBackdrop(); scene.add(back);
      if (M) for (const k in M) if (M[k].isMaterial) M[k].dispose();
      M = makeMaterials(); fx.reset();
    }

    function areaAt(i) {
      while (!areas.length || areas[areas.length - 1].b <= i) { const n = areas.length, last = areas[n - 1], names = AREAS[L.key].filter((a) => !last || a !== last.type), a = last ? last.b : 0; areas.push({ type: n ? names[Math.floor(rh(n * 7.7 + 0.5) * names.length)] : AREAS[L.key][0], a, b: a + (n ? 112 + Math.floor(rh(n * 3.1) * 160) : 70) }); }
      return areas.find((q) => i < q.b);
    }
    const areaType = (i) => areaAt(Math.max(0, i)).type;
    /** How much of this area's shape the land has here: 0 at its ends, 1 inside. */
    const areaShape = (f, type) => { const q = areaAt(Math.max(0, f)); return q.type === type ? smooth(0, 16, f - q.a) * smooth(0, 16, q.b - f) : 0; };
    const parapet = (i) => { const q = areaAt(Math.max(0, i)); return q.type === "viaduct" && i > q.a + 1 && i < q.b - 1; };

    /* ---------- heights: the road decides near it, hills take over further out ---------- */
    let means = { cl: null, sum: [] };
    function meanY(i) {      // road height averaged over 400 m, from a running sum
      const cl = opt.path(); if (means.cl !== cl) means = { cl, sum: [0] }; const s = means.sum; for (let k = s.length - 1; k < cl.length; k++) s.push(s[k] + cl[k].y);
      const a = Math.max(0, Math.floor(i) - 50), b = Math.min(cl.length, Math.floor(i) + 51); return (s[b] - s[a]) / (b - a);
    }
    function roadY(f) { const cl = opt.path(), g = clamp(f, 0, cl.length - 1.001), i = Math.floor(g); return mix(cl[i].y, cl[i + 1].y, g - i); }
    function groundY(x, z, d, f) {
      const far = smooth(18, 210, d), sx = x + salt * 37, n = fbm(sx * 0.0062 + 100, z * 0.0062 + 100, 3), calm = 1 - 0.7 * areaShape(f, "village");
      let y = mix(roadY(f), meanY(f), far) - 0.35 * smooth(8, 12, d) + (n - 0.4) * L.hills * smooth(13, 150, d) * calm + (noise(sx * 0.09, z * 0.09) - 0.5) * 1.1 * smooth(9, 22, d);
      const deep = areaShape(f, "viaduct"); if (deep > 0) y -= deep * (30 + 8 * n) * smooth(8.6, 13, d) * (1 - 0.75 * smooth(110, 330, d));
      const vines = areaShape(f, "vines"); if (vines > 0) y += vines * 30 * smooth(20, 130, d);
      const canyon = areaShape(f, "canyon"); if (canyon > 0) y += canyon * (13 + 9 * noise(sx * 0.03, z * 0.03)) * smooth(26, 48, d);      // not nearer than 26 m: the land's grid is coarse there and would cut through the road
      return y;
    }
    /** A place dx metres (world x) from the road, level with road point i. */
    function wide(i, dx) { const p = opt.path()[i], d = Math.abs(dx) * Math.cos(p.h), x = p.x + dx; return { x, z: p.z, d, y: groundY(x, p.z, d, i + clamp(dx * Math.sin(p.h), -60, 60) / SEG) }; }
    /** A place `lat` metres square to the road (+ = to the right of the driver). */
    function beside(f, lat) { const cl = opt.path(), i = clamp(Math.floor(f), 0, cl.length - 2), t = f - i, a = cl[i], b = cl[i + 1], h = mix(a.h, b.h, t), x = mix(a.x, b.x, t) - Math.cos(h) * lat, z = mix(a.z, b.z, t) + Math.sin(h) * lat; return { x, z, h, y: groundY(x, z, Math.abs(lat), f) }; }

    /* ---------- one stretch of world ---------- */
    const DX = [-640, -470, -350, -260, -195, -145, -108, -80, -58, -42, -29, 0, 29, 42, 58, 80, 108, 145, 195, 260, 350, 470, 640], VERGE = [8, 8.7, 10, 12.5, 17, 24, 31], STEP = 4;
    function grid(rows, cols, vertex, colour, uvScale, material, flip) {      // vertex(r, c) -> [x, y, z], also asked one row outside for the normals
      const all = []; for (let r = -1; r <= rows; r++) { const line = []; for (let c = 0; c < cols; c++) line.push(vertex(r, c)); all.push(line); }
      const pos = [], nor = [], col = [], uv = [], idx = [], ox = Math.floor(all[1][0][0] / GROUND_M) * GROUND_M, oz = Math.floor(all[1][0][2] / GROUND_M) * GROUND_M, u = new THREE.Vector3(), v = new THREE.Vector3();
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const p = all[r + 1][c], a = all[r + 1][Math.max(0, c - 1)], b = all[r + 1][Math.min(cols - 1, c + 1)], d = all[r][c], e = all[r + 2][c]; u.set(e[0] - d[0], e[1] - d[1], e[2] - d[2]); v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); u.cross(v).normalize(); if (u.y < 0) u.negate();
        pos.push(p[0], p[1], p[2]); nor.push(u.x, u.y, u.z); col.push(...colour(r, c)); uv.push((p[0] - ox) * uvScale, (p[2] - oz) * uvScale);
        if (r < rows - 1 && c < cols - 1) { const q = r * cols + c; if (flip) idx.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols); else idx.push(q, q + cols, q + 1, q + 1, q + cols, q + cols + 1); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const m = new THREE.Mesh(g, material); m.receiveShadow = true; return m;
    }
    function instances(group, geometry, material, list, shadow) {      // list: {x, y, z, s, ry, tint?, sy?, rx?}
      if (!list.length) return; const m = new THREE.InstancedMesh(geometry, material, list.length), o = new THREE.Object3D(), c = new THREE.Color(), tinted = list.some((q) => q.tint); o.rotation.order = "YXZ";
      list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(q.rx || 0, q.ry || 0, 0); o.scale.set(q.s || 1, (q.s || 1) * (q.sy || 1), q.s || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (tinted) m.setColorAt(i, q.tint ? c.setRGB(...q.tint) : c.setRGB(1, 1, 1)); }); m.castShadow = !!shadow; group.add(m); return m;
    }
    function strip(group, i0, i1, lats, height, material, colour) {      // a band along the road between two sideways distances (own heights over the road)
      const pos = [], col = [], uv = [], idx = [], c = colour ? lin(colour) : [1, 1, 1];
      for (let i = i0; i <= i1; i++) { const p = opt.path()[i], cs = Math.cos(p.h), sn = Math.sin(p.h); lats.forEach((lat, k) => { pos.push(p.x - cs * lat, p.y + height[k], p.z + sn * lat); col.push(...c); uv.push(k / (lats.length - 1), 0.5); }); if (i < i1) for (let k = 0; k < lats.length - 1; k++) { const q = (i - i0) * lats.length + k; idx.push(q, q + lats.length, q + 1, q + 1, q + lats.length, q + lats.length + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, material); group.add(m); return m;
    }
    function buildChunk(k) {
      const cl = opt.path(), segs = opt.segs(), g = new THREE.Group(), i0 = k * CHUNK, i1 = Math.min(cl.length - 1, i0 + CHUNK); if (i0 >= i1) return g;
      const at0 = (i) => clamp(i, 0, cl.length - 1), rows = Math.ceil((i1 - i0) / STEP) + 1, white = [1, 1, 1], gravel = lin(L.key === "meadow" ? 0xd8cdb8 : L.key === "desert" ? 0xe8c8a0 : 0x8a86a8), warm = L.key === "meadow" ? [0.93, 1, 0.86] : white;
      g.add(grid(rows, DX.length, (r, c) => { const q = wide(at0(Math.min(i0 + r * STEP, r < rows - 1 ? 1e9 : i1 + (r === rows ? STEP : 0))), DX[c]); return [q.x, q.y - 2.6 * (1 - smooth(23, 36, q.d)), q.z]; }, () => white, 1 / GROUND_M, M.ground));
      const VR = Math.ceil((i1 - i0) / 2) + 1;
      for (const s of [-1, 1]) g.add(grid(VR, VERGE.length, (r, c) => { const f = at0(Math.min(i0 + r * 2, r < VR ? i1 : i1 + 2)), lat = VERGE[c], q = beside(Math.min(f, cl.length - 1.01), s * lat); return [q.x, c === 0 ? roadY(f) - 0.01 : c === VERGE.length - 1 ? q.y - 1.7 : q.y, q.z]; }, (r, c) => (c < 4 && parapet(i0 + r * 2) ? [0.62, 0.62, 0.6] : c < 2 ? gravel : warm), 1 / GROUND_M, M.ground, s < 0));
      if (k === 0) {      // 60 m of road and land behind the start line
        const RUN = 60, z = (r) => (r - 1) * RUN;
        g.add(grid(2, DX.length, (r, c) => { const q = wide(0, DX[c]); return [q.x, q.y - 2.6 * (1 - smooth(23, 36, q.d)), z(r)]; }, () => white, 1 / GROUND_M, M.ground));
        for (const s of [-1, 1]) g.add(grid(2, VERGE.length, (r, c) => { const q = beside(0, s * VERGE[c]); return [q.x, c === 0 ? -0.01 : c === VERGE.length - 1 ? q.y - 1.7 : q.y, z(r)]; }, (r, c) => (c < 2 ? gravel : warm), 1 / GROUND_M, M.ground, s < 0));
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * ROAD_HALF, RUN), M.road), uv = m.geometry.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) * RUN / ROAD_LEN); m.rotation.set(-Math.PI / 2, 0, Math.PI); m.position.set(0, 0.02, -RUN / 2); m.receiveShadow = true; g.add(m);
      }
      /* the road */
      { const pos = [], nor = [], uv = [], idx = []; for (let i = i0; i <= i1; i++) { const p = cl[i], cs = Math.cos(p.h), sn = Math.sin(p.h), v = (i - i0) * SEG / ROAD_LEN; pos.push(p.x + cs * ROAD_HALF, p.y, p.z - sn * ROAD_HALF, p.x - cs * ROAD_HALF, p.y, p.z + sn * ROAD_HALF); nor.push(0, 1, 0, 0, 1, 0); uv.push(0, v, 1, v); if (i < i1) { const q = (i - i0) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
        const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); b.setIndex(idx); b.computeVertexNormals(); const m = new THREE.Mesh(b, M.road); m.receiveShadow = true; m.position.y = 0.02; g.add(m); }
      /* guard rails and arrows on the outside of the bends */
      const arrows = [], railPosts = []; for (let i = i0, from = -1, side = 0; i <= i1; i++) { const cv = segs[Math.min(i, segs.length - 1)].curve, s = Math.abs(cv) > 1.5 && !parapet(i) ? (cv > 0 ? -1 : 1) : 0; if (s !== side || i === i1) { if (side && i - from > 1) { strip(g, from, i, [side * 8.75, side * 8.66, side * 8.72, side * 8.66, side * 8.75], [0.46, 0.53, 0.6, 0.67, 0.74], M.metal); for (let j = from; j < i; j++) { const q = beside(j, side * 8.82); railPosts.push({ x: q.x, y: roadY(j) + 0.25, z: q.z, ry: q.h }); } } from = i; side = s; } if (Math.abs(cv) > 3 && i % 9 === 0) { const q = beside(i, s * 9.8); arrows.push({ x: q.x, y: q.y, z: q.z, ry: q.h, rx: 0, flip: s }); } }
      for (const s of [-1, 1]) { const list = arrows.filter((a) => a.flip === s); if (s > 0) { instances(g, chevron(), M.solid, list.map((a) => ({ ...a, ry: a.ry })), true); } else if (list.length) instances(g, once("chevron-left", () => { const c = chevron().clone(); c.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); const p = c.attributes.position, n = c.attributes.normal, col = c.attributes.color; for (const b of [p, n, col]) for (let i = 0; i < b.count; i += 3) { const t = [b.getX(i + 1), b.getY(i + 1), b.getZ(i + 1)]; b.setXYZ(i + 1, b.getX(i + 2), b.getY(i + 2), b.getZ(i + 2)); b.setXYZ(i + 2, ...t); } return c; }), M.solid, list, true); }
      instances(g, once("railpost", () => new Parts().box(0.09, 0.95, 0.14, 0, 0, 0, 0x8b9298).geometry()), M.solid, railPosts);
      for (let i = i0, from = -1; i <= i1; i++) { const on = i < i1 && parapet(i); if (on && from < 0) from = i; if (!on && from >= 0) { for (const s of [-1, 1]) { strip(g, from, i, [s * 8.35, s * 8.35, s * 8.75, s * 8.75], [0, 0.95, 0.95, -4], M.solid2, 0xb9b6ac); } from = -1; } }
      const posts = []; for (let i = i0; i < i1; i++) if (i % 12 === 0 && !parapet(i)) for (const s of [-1, 1]) { const q = beside(i, s * 8.5); posts.push({ x: q.x, y: roadY(i) - 0.1, z: q.z, ry: q.h }); }
      if (L.key !== "night") instances(g, post(), M.solid, posts);
      (L.key === "meadow" ? meadow : L.key === "desert" ? desert : city)(g, i0, i1);
      g.traverse((o) => { if (o.isInstancedMesh) o.computeBoundingSphere(); }); return g;
    }
    function tufts(g, i0, i1, count) { const list = []; for (let n = 0; n < count; n++) { const a = i0 * 7.3 + n, f = i0 + rh(a) * (i1 - i0 - 1), s = rh(a + 0.3) < 0.5 ? -1 : 1, q = beside(f, s * (9.6 + rh(a + 0.7) ** 2 * 15)), k = 0.8 + 0.4 * rh(a + 0.9); list.push({ x: q.x, y: q.y - 0.08, z: q.z, s: 0.6 + 0.8 * rh(a + 0.5), ry: rh(a + 0.1) * TAU, tint: [k, k, k * 0.95] }); }
      const geo = once("tuft-geo", () => { const p = new THREE.PlaneGeometry(1.3, 0.9).translate(0, 0.45, 0), q = p.clone().rotateY(Math.PI / 2), G = new THREE.BufferGeometry(); for (const key of ["position", "uv"]) G.setAttribute(key, new THREE.Float32BufferAttribute([...p.attributes[key].array, ...q.attributes[key].array], key === "uv" ? 2 : 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); G.setIndex([...p.index.array, ...Array.from(q.index.array, (i) => i + 4)]); return G; });
      const m = instances(g, geo, M.tuft, list); if (m) m.receiveShadow = true; }
    function meadow(g, i0, i1) {
      const quality = opt.level(), few = quality === "low", step = few ? 1.15 : quality === "medium" ? 0.62 : 0.42, trees = [], pines = [], bushes = [], bales = [], village = [], churches = [], vines = [];
      const shade = (n) => { const t = 0.82 + 0.36 * rh(n); return [t, t, t * 0.92]; }, plant = (list, q, n, size) => list.push({ x: q.x, y: q.y - 0.5, z: q.z, s: size * (0.8 + 0.6 * rh(n + 0.6)), ry: rh(n + 0.2) * TAU, tint: shade(n + 0.8) });
      for (let f = i0, n = i0 * 3; f < i1 - 1; f += step, n++) {      // the land further out: woods, bushes, bales
        const i = Math.floor(f), s = rh(n) < 0.5 ? -1 : 1, type = areaType(i), q = wide(i, s * (26 + rh(n + 0.4) ** 1.7 * 330)); if (q.d < 15 || (type === "vines" && q.d < 120)) continue; const wood = fbm((q.x + salt * 37) * 0.011, q.z * 0.011, 2);
        if (wood > 0.52 || type === "forest") plant(noise(q.x * 0.02 + 50 + salt, q.z * 0.02) > 0.5 ? pines : trees, q, n, 1.15); else if (rh(n + 0.15) < 0.16) bushes.push({ x: q.x, y: q.y - 0.2, z: q.z, s: 0.8 + rh(n + 0.6), ry: n, tint: shade(n) }); else if (rh(n + 0.25) < 0.05 && q.d > 20 && q.d < 110 && type === "open") bales.push({ x: q.x, y: q.y, z: q.z, ry: rh(n) * TAU });
      }
      for (let i = i0; i < i1; i++) for (const s of [-1, 1]) {      // right beside the road: this is what makes an area
        const type = areaType(i), n = i * 2.3 + s * 0.37;
        if (type === "avenue") { if (i % 5 === 0) plant(trees, beside(i, s * 13.2), n, 1.15); }
        else if (type === "forest") { for (let k = 0; k < (few ? 1 : 2); k++) if (rh(n + k) < 0.62) plant(rh(n + k + 0.5) < 0.6 ? pines : trees, beside(i + rh(n + k + 0.1) * 0.9, s * (13 + 15 * rh(n + k + 0.3))), n + k, 1.3); }
        else if (type === "village") { if (i % 5 === (s > 0 ? 0 : 2) && rh(n) < 0.86) { const q = beside(i, s * (19 + 6 * rh(n + 0.4))), t = 0.86 + 0.14 * rh(n + 0.6); village.push({ x: q.x, y: q.y - 0.3, z: q.z, s: 0.9 + 0.2 * rh(n + 0.2), ry: q.h + Math.PI / 2 + (rh(n + 0.7) - 0.5) * 0.24, tint: [t, t * (0.92 + 0.08 * rh(n + 0.8)), t * (0.8 + 0.2 * rh(n + 0.9))] }); } else if (rh(n + 0.1) < 0.1) bushes.push({ ...beside(i, s * 12.6), s: 0.8, ry: n, tint: shade(n) }); }
        else if (type === "vines") { if (areaShape(i, "vines") > 0.35) for (let row = 0; row < (few ? 9 : 16); row++) { const q = beside(i + (row % 2) * 0.5, s * (13.5 + row * 4.4)); vines.push({ x: q.x, y: q.y - 0.1, z: q.z, ry: q.h, s: 0.9 + 0.25 * rh(n + row), tint: shade(n + row * 0.7) }); } }
        else if (type === "open" && rh(n) < 0.045) plant(trees, beside(i, s * (12.5 + 7 * rh(n + 0.5))), n, 1);
      }
      for (let q = areaAt(i0), i = i0; i < i1; i = q.b) { q = areaAt(i); if (q.type === "village") { const mid = Math.floor((q.a + q.b) / 2); if (mid >= i0 && mid < i1) { const c = wide(mid, (rh(q.a) < 0.5 ? -1 : 1) * 62); churches.push({ x: c.x, y: c.y, z: c.z, ry: 0.4 }); } } }
      if (rh(i0 + 5) < 0.4) { const s = rh(i0 + 6) < 0.5 ? -1 : 1, mid = i0 + 40 + Math.floor(rh(i0 + 7) * 40); for (let n = 0; n < 6; n++) { const q = wide(clamp(mid + Math.floor((rh(i0 + n) - 0.5) * 40), i0, i1), s * (70 + 74 * rh(i0 + n * 1.7))); if (q.d > 40) village.push({ x: q.x, y: q.y - 0.4, z: q.z, s: 1, ry: rh(n + i0 * 0.1) * TAU, tint: [1, 0.97, 0.9] }); } }
      const clear = (list) => list.filter((t) => ![...village, ...churches].some((v) => Math.hypot(v.x - t.x, v.z - t.z) < 11));
      instances(g, tree(quality !== "high"), M.solid, clear(trees), true); instances(g, pine(), M.solid, clear(pines), true); instances(g, bush(), M.solid, clear(bushes), true); instances(g, bale(), M.solid, clear(bales), true); instances(g, house(), M.solid, village, true); instances(g, church(), M.solid, churches, true); instances(g, vine(), M.solid, vines, !few);
      if (rh(i0 + 31) < 0.45) for (let n = 0; n < 2; n++) { const q = wide(clamp(i0 + 20 + n * 55, i0, i1), (rh(i0 + 32) < 0.5 ? -1 : 1) * (230 + n * 60)), T = turbine(), m = new THREE.Mesh(T.mast, M.solid), r = new THREE.Mesh(T.rotor, M.solid); m.position.set(q.x, q.y, q.z); m.rotation.y = 0.3; r.position.set(0, 65.5, -3.6); r.rotation.z = n; m.add(r); g.add(m); }
      tufts(g, i0, i1, few ? 220 : quality === "medium" ? 650 : 1200);
    }
    function desert(g, i0, i1) {
      const quality = opt.level(), cacti = [], rocks = [], mesas = [], bushes = [], poles = [];
      for (let n = 0, N = quality === "low" ? 90 : 190; n < N; n++) { const a = i0 * 5.1 + n, s = rh(a) < 0.5 ? -1 : 1, q = wide(i0 + Math.floor(rh(a + 0.2) * (i1 - i0)), s * (27 + rh(a + 0.4) ** 1.8 * 260)), t = 0.8 + 0.4 * rh(a + 0.6); if (q.d < 14 || (areaShape(i0 + 64, "canyon") > 0 && q.d < 40)) continue; const e = { x: q.x, z: q.z, ry: rh(a + 0.8) * TAU, tint: [t, t, t] };
        if (n % 5 < 2) cacti.push({ ...e, y: q.y - 0.3, s: 0.75 + 0.8 * rh(a + 0.5) }); else if (n % 5 === 2) rocks.push({ ...e, y: q.y, s: 0.6 + 3.4 * rh(a + 0.5) ** 3 }); else bushes.push({ ...e, y: q.y - 0.25, s: 0.5 + 0.6 * rh(a + 0.5), tint: [1.5 * t, 0.95 * t, 0.75 * t] }); }
      const boards = [], stops = [], faces = [];
      for (let q = areaAt(i0), i = i0; i < i1; i = q.b) { q = areaAt(i); const mid = Math.floor((q.a + q.b) / 2); if (q.type === "stop") { if (mid >= i0 && mid < i1) { const c = beside(mid, 27); stops.push({ x: c.x, y: c.y - 0.1, z: c.z, ry: c.h + Math.PI }); } for (const [at1, word] of [[mid - 34, 1], [mid - 14, 4], [mid + 18, 0]]) if (at1 >= i0 && at1 < i1) { const c = beside(at1, -14); boards.push({ x: c.x, y: c.y, z: c.z, ry: c.h }); faces.push([c, word]); } } }
      for (let i = i0; i < i1; i += 2) for (const s of [-1, 1]) { const type = areaType(i); if (type !== "canyon" && rh(i + s * 0.4) < (type === "cacti" ? 0.62 : 0.05)) { const q = beside(i, s * (12.5 + (type === "cacti" ? 26 : 8) * rh(i + s))); if (!parapet(i)) cacti.push({ x: q.x, y: q.y - 0.3, z: q.z, s: 0.8 + 0.5 * rh(i * 2 + s), ry: rh(i) * TAU }); } if (type === "canyon" && rh(i + s * 0.6) < 0.5) { const q = beside(i, s * (13.5 + 4 * rh(i + s * 0.2))), t = 0.85 + 0.3 * rh(i); rocks.push({ x: q.x, y: q.y, z: q.z, s: 0.7 + 2.2 * rh(i + s * 0.8) ** 2, ry: i, tint: [t, t, t] }); } if (type === "canyon" && i % 8 === 0 && areaShape(i, "canyon") > 0.6) { const S = 20 + 12 * rh(i + s * 0.3), q = wide(i, s * (S * 1.3 + 17 + 9 * rh(i + s * 0.9))); mesas.push({ x: q.x, y: roadY(i) - 6, z: q.z, s: S, sy: 1.15 + 0.7 * rh(i + s * 0.7), ry: rh(i + s) * TAU }); } if (type === "mesas" && i % 26 === 0) { const q = wide(i, s * (95 + 60 * rh(i + s))); mesas.push({ x: q.x, y: q.y - 8, z: q.z, s: 26 + 22 * rh(i + 0.3), sy: 1 + rh(i + 0.7), ry: rh(i) * TAU }); } }
      if (faces.length) { const p = [], uv = [], v = (w) => 1 - (w + 1) / SIGNS.length; for (const [c, w] of faces) { const cs = Math.cos(c.h), sn = Math.sin(c.h), P = (r, y) => [c.x - cs * r - sn * 0.16, c.y + y, c.z + sn * r - cs * 0.16], a = v(w), b = a + 1 / SIGNS.length; for (const [r, y, U, V] of [[-4.6, 5.95, 0, a], [4.6, 5.95, 1, a], [4.6, 8.85, 1, b], [-4.6, 5.95, 0, a], [4.6, 8.85, 1, b], [-4.6, 8.85, 0, b]]) { p.push(...P(r, y)); uv.push(U, V); } } const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.add(new THREE.Mesh(b, M.sign)); }
      instances(g, billboard(), M.solid, boards, true); instances(g, station(), M.solid, stops, true);
      for (let n = 0; n < 4; n++) { const a = i0 + n * 3.3, q = wide(i0 + Math.floor(rh(a) * (i1 - i0)), (n % 2 ? -1 : 1) * (190 + 330 * rh(a + 0.5))), r = 42 + 60 * rh(a + 0.7), t = 0.88 + 0.24 * rh(a); mesas.push({ x: q.x, y: q.y - 14, z: q.z, s: r, sy: 0.75 + 0.75 * rh(a + 0.9), ry: rh(a) * TAU, tint: [t, t, t] }); }
      const line = [], ends = [-1.15, 1.15]; let last = null; for (let i = Math.ceil(i0 / 12) * 12; i <= i1; i += 12) { const q = beside(Math.min(i, opt.path().length - 1.01), 12.6); if (i < i1) poles.push({ x: q.x, y: q.y - 0.4, z: q.z, ry: q.h }); const tips = ends.map((e) => [q.x + Math.cos(q.h) * e, q.y + 7.9, q.z - Math.sin(q.h) * e]); if (last) tips.forEach((p, k) => { for (let j = 0; j < 8; j++) for (const t of [j / 8, (j + 1) / 8]) line.push(mix(last[k][0], p[0], t), mix(last[k][1], p[1], t) - 4.4 * t * (1 - t), mix(last[k][2], p[2], t)); }); last = tips; }
      if (line.length) { const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(line, 3)); g.add(new THREE.LineSegments(b, M.wire)); }
      instances(g, cactus(), M.solid, cacti, true); instances(g, rock(), M.solid, rocks, true); instances(g, bush(), M.solid, bushes, true); instances(g, mesa(), M.solid, mesas); instances(g, pole(), M.solid, poles, true); tufts(g, i0, i1, quality === "low" ? 120 : 420);
    }
    /** Towers with lit windows, neon edges, signs, lamps with pools of light: all merged, a handful of draw calls per stretch. */
    function city(g, i0, i1) {
      const F = { p: [], c: [], uv: [], i: [] }, N = { p: [], c: [], uv: [], i: [] }, S = { p: [], c: [], uv: [], i: [] }, G = { p: [], c: [], uv: [], i: [] };
      const quad = (B, pts, c, uvs) => { const n = B.p.length / 3; pts.forEach((q, k) => { B.p.push(...q); B.c.push(...c); B.uv.push(...uvs[k]); }); B.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }, UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = i0 + 2, n = 0; i < i1; i += 5, n++) for (const s of [-1, 1]) for (const row of [0, 1, 2]) {
        const type = areaType(i), a = i * 3.7 + s * 0.31 + row * 0.13; if (rh(a) < (row === 0 ? 0.2 : 0.12) || (type === "bridge" && (row < 2 || rh(a + 0.05) < 0.5))) continue; const w = 7 + 5 * rh(a + 0.1), d = 7 + 4 * rh(a + 0.2), lat = [20, 46, 84][row] + d + 5 * rh(a + 0.6), q = beside(i, s * lat), tall = ([12, 26, 44][row] + [26, 48, 70][row] * rh(a + 0.3) ** 1.7) * (type === "bars" ? [0.55, 0.5, 0.7][row] : 1), bottom = q.y - 16, topY = q.y + tall, cs = Math.cos(q.h), sn = Math.sin(q.h);
        const P = (r, f, y) => [q.x - cs * r + sn * f, y, q.z + sn * r + cs * f], k = 0.7 + 0.5 * rh(a + 0.5), tint = [k * (0.85 + 0.3 * rh(a + 0.7)), k * 0.9, k], ou = Math.floor(rh(a + 0.8) * 16) / 16, ov = Math.floor(rh(a + 0.9) * 32) / 32, corners = [[-d, -w], [d, -w], [d, w], [-d, w]];
        corners.forEach((c, e) => { const c2 = corners[(e + 1) % 4], len = Math.hypot(c2[0] - c[0], c2[1] - c[1]) / (WIN.cols * WIN.w), v0 = ov, v1 = ov + (topY - bottom) / (WIN.rows * WIN.h), shade = e === 0 ? 1 : 0.8; quad(F, [P(c2[0], c2[1], bottom), P(c[0], c[1], bottom), P(c[0], c[1], topY), P(c2[0], c2[1], topY)].reverse(), tint.map((t) => t * shade), [[ou, v0], [ou + len, v0], [ou + len, v1], [ou, v1]].reverse()); });
        quad(F, corners.map((c) => P(c[0], c[1], topY)), [0.06, 0.06, 0.12], [[0, 0], [0, 0], [0, 0], [0, 0]]);
        const colour = lin(SIGN_COLOURS[Math.floor(rh(a + 0.45) * 5)]);
        if (rh(a + 0.55) < (row === 2 ? 0.55 : 0.4)) corners.forEach((c, e) => { const c2 = corners[(e + 1) % 4]; quad(N, [P(c[0] * 1.02, c[1] * 1.02, topY - 0.5), P(c2[0] * 1.02, c2[1] * 1.02, topY - 0.5), P(c2[0] * 1.02, c2[1] * 1.02, topY), P(c[0] * 1.02, c[1] * 1.02, topY)], colour, UV); });
        if (rh(a + 0.65) < 0.3) { const r = -s * d * 1.015, f = -w * 1.015; quad(N, [P(r, f, q.y), P(r, f + 0.45, q.y), P(r, f + 0.45, topY), P(r, f, topY)], colour, UV); quad(N, [P(r, f, q.y), P(r + s * 0.45, f, q.y), P(r + s * 0.45, f, topY), P(r, f, topY)], colour, UV); }
        if (row === 0 && rh(a + 0.75) < (type === "bars" ? 1 : 0.45)) { const word = Math.floor(rh(a + 0.85) * SIGNS.length), y = q.y + 5 + 5 * rh(a + 0.95), r0 = -s * (d + 0.3), r1 = -s * (d + 6.3), f = -w * 0.4, L0 = Math.max(r0, r1), v = 1 - (word + 1) / SIGNS.length; quad(S, [P(Math.min(r0, r1), f, y), P(L0, f, y), P(L0, f, y + 1.6), P(Math.min(r0, r1), f, y + 1.6)], [1, 1, 1], [[0, v], [1, v], [1, v + 1 / SIGNS.length], [0, v + 1 / SIGNS.length]]); }
      }
      for (let i = i0; i < i1; i++) {      // neon arches over the road, and the pylons and ropes of the bridge
        const type = areaType(i), edge = areaShape(i, type), q = beside(i, 0), cs = Math.cos(q.h), sn = Math.sin(q.h), y = roadY(i), P = (r, h, f) => [q.x - cs * r + sn * f, y + h, q.z + sn * r + cs * f];
        if (type === "arches" && i % 7 === 0 && edge > 0.2) { const c = lin(SIGN_COLOURS[Math.floor(i / 7) % 5]), n = 14, pt = (k, o) => { const w = k / n * Math.PI; return [Math.cos(w) * (9.4 + o), Math.sin(w) * (8.4 + o)]; }; for (let k = 0; k < n; k++) { const [a, b] = pt(k, 0), [e, h] = pt(k + 1, 0), [a2, b2] = pt(k, 0.35), [e2, h2] = pt(k + 1, 0.35); quad(N, [P(a, b, 0), P(a2, b2, 0), P(e2, h2, 0), P(e, h, 0)], c, UV); quad(N, [P(a, b, 0), P(a, b, 0.4), P(e, h, 0.4), P(e, h, 0)], c, UV); } quad(G, [P(-13, -1, -0.1), P(13, -1, -0.1), P(13, 12, -0.1), P(-13, 12, -0.1)], c.map((v) => v * 0.16), UV); }
        if (type === "bridge" && i % 34 === 0) for (const s of [-1, 1]) { const c = lin(0x7f8cff), r = s * 9.3; quad(N, [P(r - 0.35, 0, 0), P(r + 0.35, 0, 0), P(r + 0.35, 34, 0), P(r - 0.35, 34, 0)], c, UV); quad(N, [P(r, 0, -0.35), P(r, 0, 0.35), P(r, 34, 0.35), P(r, 34, -0.35)], c, UV); if (s > 0) for (const h of [16, 32]) quad(N, [P(-9.3, h, 0), P(9.3, h, 0), P(9.3, h + 0.6, 0), P(-9.3, h + 0.6, 0)], c, UV); for (let k = 1; k < 9; k++) for (const f of [-1, 1]) { const to = beside(clamp(i + f * k * 2, 0, opt.path().length - 1.01), r), ty = roadY(clamp(i + f * k * 2, 0, opt.path().length - 1.01)) + 0.4, h = 33 - k * 0.4; quad(N, [[to.x, ty, to.z], [to.x, ty + 0.14, to.z], P(r, h + 0.14, 0), P(r, h, 0)], lin(0x4de8ff).map((v) => v * 0.55), UV); } }
      }
      const lamps = [], warm = lin(0xffc98a); for (let i = Math.ceil(i0 / 9) * 9; i < i1; i += 9) { const s = (i / 9) % 2 ? 1 : -1, q = beside(i, s * 9.6), y = roadY(i), cs = Math.cos(q.h), sn = Math.sin(q.h); lamps.push({ x: q.x, y: q.y - 0.1, z: q.z, ry: q.h + (s > 0 ? Math.PI : 0) });
        const c = beside(i, s * 6.4), P = (r, f, h) => [c.x - cs * r + sn * f, h, c.z + sn * r + cs * f]; const hN = y + 8.6; quad(G, [P(-1.7, 0, hN - 1.7), P(1.7, 0, hN - 1.7), P(1.7, 0, hN + 1.7), P(-1.7, 0, hN + 1.7)], warm, UV);
        const pool = lin((i / 9) % 3 ? 0x7a5a3a : 0x5a3a7a), yb = roadY(i - 2.2), yf = roadY(Math.min(i + 2.2, opt.path().length - 1.01)); quad(G, [P(-6.4, -9, yb + 0.12), P(6.4, -9, yb + 0.12), P(6.4, 9, yf + 0.12), P(-6.4, 9, yf + 0.12)], pool, UV); }
      const emit = (B, material) => { if (!B.p.length) return; const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(B.p, 3)); b.setAttribute("color", new THREE.Float32BufferAttribute(B.c, 3)); b.setAttribute("uv", new THREE.Float32BufferAttribute(B.uv, 2)); b.setIndex(B.i); const m = new THREE.Mesh(b, material); g.add(m); return m; };
      emit(F, M.facade); emit(N, M.neon); emit(S, M.sign); instances(g, lamp(), M.solid, lamps);
      strip(g, i0, i1, [-8.02, -7.82], [0.07, 0.07], M.neon, 0x4de8ff); strip(g, i0, i1, [7.82, 8.02], [0.07, 0.07], M.neon, 0xff4fa8); strip(g, i0, i1, [-10.2, -5.6], [0.09, 0.09], M.glow, 0x2a8ca8).renderOrder = 2; strip(g, i0, i1, [5.6, 10.2], [0.09, 0.09], M.glow, 0xa83070).renderOrder = 2;
      const light = emit(G, M.glow); if (light) light.renderOrder = 3;
    }
    /** Free what a stretch owns; shared models (in `cache`) stay. */
    const shared = () => { const s = new Set(); for (const v of cache.values()) { if (v && v.isBufferGeometry) s.add(v); else if (v && v.mast) { s.add(v.mast); s.add(v.rotor); } else if (v && v.trim) for (const q of [v.trim, v.paint, v.glass, v.lamps, ...Object.values(v.flash)]) s.add(q); } return s; };
    function dropChunk(g) { const keep = shared(); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); }); scene.remove(g); }

    /* ---------- smoke, dust, sparks and tyre marks ---------- */
    const fx = (() => {
      const N = 180, P = { pos: new Float32Array(N * 3), col: new Float32Array(N * 4) }, live = Array.from({ length: N }, () => ({ t: 1, life: 0 })), g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(P.col, 4));
      const cloud = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex(), size: 2.1, vertexColors: true, transparent: true, depthWrite: false })); cloud.frustumCulled = false; cloud.renderOrder = 5; scene.add(cloud);
      const Q = 260, mp = new Float32Array(Q * 18), mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(mp, 3)); const marks = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x101012, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); marks.frustumCulled = false; marks.renderOrder = 1; scene.add(marks);
      let next = 0, mark = 0, last = null;
      return {
        puff(p, vel, colour, alpha, life) { const q = live[next]; q.t = 0; q.life = life; q.v = vel; q.a = alpha; P.pos.set([p.x, p.y, p.z], next * 3); P.col.set([...lin(colour), alpha], next * 4); next = (next + 1) % N; },
        /** Two wheels leave rubber on the road; call with null when they grip again. */
        skid(wheels) { if (wheels && last) wheels.forEach((w, k) => { const o = last[k], dx = w.x - o.x, dz = w.z - o.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.13, nz = dx / l * 0.13, a = [o.x - nx, o.y, o.z - nz], b = [o.x + nx, o.y, o.z + nz], c = [w.x + nx, w.y, w.z + nz], d = [w.x - nx, w.y, w.z - nz]; mp.set([...a, ...b, ...c, ...a, ...c, ...d], mark * 18); mark = (mark + 1) % Q; mg.attributes.position.needsUpdate = true; }); last = wheels; },
        step(dt) { for (let i = 0; i < N; i++) { const q = live[i]; if (q.t >= q.life) { if (P.col[i * 4 + 3]) P.col[i * 4 + 3] = 0; continue; } q.t += dt; for (let k = 0; k < 3; k++) P.pos[i * 3 + k] += q.v[k] * dt; P.col[i * 4 + 3] = q.a * Math.max(0, 1 - q.t / q.life); } g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; },
        reset() { live.forEach((q) => { q.t = 1; q.life = 0; }); P.col.fill(0); mp.fill(0); mg.attributes.position.needsUpdate = true; last = null; },
      };
    })();

    /* ---------- cars ---------- */
    function makeCar(colour, isPlayer, kind) {
      const C = carGeometry(isPlayer ? "coupe" : kind), B = C.spec, car = new THREE.Group(), body = new THREE.Group(), night = L.key === "night"; car.rotation.order = "YXZ"; body.scale.setScalar(CAR_SCALE);
      const paint = new THREE.Mesh(C.paint, new THREE.MeshPhongMaterial({ color: colour, envMap: M.env, reflectivity: night ? 0.3 : 0.2, shininess: 90, specular: 0x555555 })); paint.castShadow = true;
      body.add(paint, new THREE.Mesh(C.glass, M.glass), new THREE.Mesh(C.trim, M.trim), new THREE.Mesh(C.lamps, M.lamps)); const wheels = [];
      for (const z of B.axles) for (const s of [-1, 1]) { const w = new THREE.Mesh(wheelGeometry(), M.trim), hub = new THREE.Group(); w.scale.set(0.36, B.wheel, B.wheel); hub.rotation.y = s > 0 ? 0 : Math.PI; hub.position.set(s * (B.w / 2 - 0.12), B.wheel, z); hub.add(w); body.add(hub); wheels.push({ hub, w, s, front: z > 0, r: B.wheel * CAR_SCALE }); }
      const flash = {}; for (const [key, geometry] of Object.entries(C.flash)) { flash[key] = new THREE.Mesh(geometry, M.neon); flash[key].visible = false; body.add(flash[key]); }
      const shade = new THREE.Mesh(new THREE.PlaneGeometry(B.w * 1.5 * CAR_SCALE, (B.nose - B.tail) * 1.24 * CAR_SCALE), M.shadow); shade.rotation.x = -Math.PI / 2; shade.position.y = 0.045; shade.renderOrder = 1; car.add(shade, body);
      if (night) { const pos = [], col = [], uv = [], quad = (pts, c) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...pts[k]); col.push(...lin(c)); uv.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0); } }, y = B.deck * CAR_SCALE - 0.22, z = B.tail * CAR_SCALE - 0.1, hw = B.w * 0.4 * CAR_SCALE;
        for (const s of [-1, 1]) quad([[s * hw - 0.8, y - 0.55, z], [s * hw + 0.8, y - 0.55, z], [s * hw + 0.8, y + 0.55, z], [s * hw - 0.8, y + 0.55, z]], 0xb01c18); quad([[-1.7, 0.06, z - 3.2], [1.7, 0.06, z - 3.2], [1.7, 0.06, z + 1], [-1.7, 0.06, z + 1]], 0x781012); quad([[-3.4, 0.07, B.nose - 5], [3.4, 0.07, B.nose - 5], [4.6, 0.07, B.nose + 21], [-4.6, 0.07, B.nose + 21]], isPlayer ? 0xb8a880 : 0x605840);
        const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); const m = new THREE.Mesh(b, M.glow); m.renderOrder = 4; car.add(m); car.userData.own = b; }
      car.userData = { ...car.userData, body: paint, shell: body, wheels, shade, flash }; scene.add(car); return car;
    }
    function dropCar(car) { scene.remove(car); car.userData.body.material.dispose(); car.userData.shade.geometry.dispose(); if (car.userData.own) car.userData.own.dispose(); }
    /** Put a car on the road. p = {x, y, z, h}, q = {pitch, slope, yaw, roll, steer, way (metres driven), brake, signal (-1 | 0 | 1), blink} */
    function placeCar(car, p, q) {
      const U = car.userData; car.position.set(p.x, p.y + 0.02, p.z); car.rotation.set(-Math.atan(q.slope), p.h + q.yaw, 0); U.shell.rotation.set(-q.pitch, 0, q.roll); U.shade.visible = !q.air; U.flash.brake.visible = q.brake; U.flash.left.visible = q.blink && q.signal < 0; U.flash.right.visible = q.blink && q.signal > 0;
      for (const w of U.wheels) { w.w.rotation.x = (q.way / w.r % TAU) * w.s; if (w.front) w.hub.rotation.y = (w.s > 0 ? 0 : Math.PI) - q.steer; }
    }

    function frame(time, focus) {      // everything far away travels with the camera; the shadow light with the player
      sky.position.copy(camera.position); stars.position.copy(camera.position); sky.material.uniforms.t.value = time; if (back) back.position.set(camera.position.x, camera.position.y - 6, camera.position.z);
      const d = L.light, step = 1.5; sun.target.position.set(Math.round(focus.x / step) * step, focus.y, Math.round((focus.z + 24) / step) * step); sun.position.set(sun.target.position.x + d[0] * 150, focus.y + d[1] * 150, sun.target.position.z + d[2] * 150); if (!sun.castShadow) return; sun.target.updateMatrixWorld();
    }
    function animate(group, dt) { for (const o of group.children) if (o.children.length) o.children[0].rotation.z += dt * 0.9; }      // wind turbines are the only nested meshes
    return { setEnv, buildChunk, dropChunk, makeCar, dropCar, placeCar, frame, animate, parapet, fx, areaList: () => areas, dust: () => (L.key === "desert" ? 0xd9a066 : 0x8d7a55) };
  }
  window.CruiseLook = Object.freeze({ create });
})();
