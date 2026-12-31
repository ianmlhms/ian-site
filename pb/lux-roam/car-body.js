/* The body of a car, for the player's cars and for the traffic: two smooth shells and the paint on them.
 *
 * Local frame: +x is the front, +y is up, +z the right hand side, the ground is y = 0.
 * A shell is a band that runs round the car from the middle of the tail (s = 0) over the side (1..2) to the middle of the nose (3), and a lid on top.
 * The corners are superellipses. Every line of the shape is a smooth curve through a few knots; knots close together make a crisp edge.
 *   the lower body: { front, rear, corner: [rear, front], round, width, bottom, top, crown, side, tail, nose, ridge, flare }
 *     width, bottom, top, crown are curves over x; side, tail and nose say how far the surface lies inside over its height (0..1)
 *   the cabin: { base, roof: { front, rear, half, corner, round }, height, crown, bulge }
 * The normals come from the surface itself, so few triangles still shade smoothly. */
const THREE = window.THREE;
const BULGE = 2.4;             // the exponent of the crown of lids
const EPS = 0.004;
const SKIN = Object.freeze({ width: 2048, height: 704, lower: [0, 352], cabin: [356, 186], lid: [550, 154], lidWidth: 1590, plate: [1600, 546, 440, 92], sign: [1600, 642, 440, 60] });
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** A monotone smooth curve through [x, y] knots with rising x (or a constant). */
function curve(knots) {
  if (typeof knots === 'number') return () => knots;
  const n = knots.length, slope = knots.slice(1).map((k, i) => (k[1] - knots[i][1]) / (k[0] - knots[i][0]));
  const m = knots.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i]);
  });
  return (x) => {
    if (x <= knots[0][0]) return knots[0][1];
    let i = 0;
    while (i < n - 1 && x > knots[i + 1][0]) i++;
    if (i === n - 1) return knots[n - 1][1];
    const h = knots[i + 1][0] - knots[i][0], t = (x - knots[i][0]) / h, u = 1 - t;
    return u * u * (1 + 2 * t) * knots[i][1] + t * u * u * h * m[i] + t * t * (3 - 2 * t) * knots[i + 1][1] - t * t * u * h * m[i + 1];
  };
}

/** The point of a rounded corner: a runs along the car (1 at the end of it), b across (1 at the side). */
function corner(f, n) {
  const p = (f * Math.PI) / 2, a = Math.abs(Math.cos(p)), b = Math.abs(Math.sin(p)), r = (a ** n + b ** n) ** (-1 / n);
  return [a * r, b * r];
}

/** The surfaces of a design as plain functions. */
export function shapeOf(design) {
  const L = design.lower, C = design.cabin, wheel = design.wheel, archR = wheel.r + wheel.archGap;
  const [width, bottom, top, crown, side, tail, nose] = [L.width, L.bottom, L.top, L.crown, L.side, L.tail, L.nose].map(curve);
  const height = curve(C.height), ridge = L.ridge || 0, flare = L.flare ?? 0.022;
  const xA = L.rear + L.corner[0], xB = L.front - L.corner[1];
  // where the band is at s: the x at the outermost line, how far towards the end (a) and the side (b)
  const at = (s) => {
    if (s < 1) { const [a, b] = corner(s, L.round[0]); return { x: xA - L.corner[0] * a, a: -a, b, end: 0 }; }
    if (s > 2) { const [a, b] = corner(3 - s, L.round[1]); return { x: xB + L.corner[1] * a, a, b, end: 1 }; }
    return { x: lerp(xA, xB, s - 1), a: 0, b: 1, end: -1 };
  };
  function lidY(x, z) {
    const k = Math.min(1, Math.abs(z) / width(x)), fender = (k - 0.72) / 0.13;
    return top(x) + crown(x) * (1 - k ** BULGE) + (x > C.base.front - 0.3 ? ridge * Math.exp(-fender * fender) : 0);
  }
  function lower(s, t) {
    const { x: xo, a, b, end } = at(s);
    const x = end < 0 ? xo : end ? xo - a * nose(t) : xo - a * tail(t);
    const w = width(xo), y0 = bottom(xo), y = lerp(y0, lidY(xo, (w - side(1)) * b), t);
    let out = -side(t);
    for (const ax of wheel.x) {
      const d = (Math.hypot(xo - ax, y - wheel.r) / archR - 1.04) / 0.13;
      out += flare * Math.exp(-d * d);
    }
    return [x, y, (w + out) * b];
  }
  const halves = new Map([C.base, C.roof].map((o) => [o, curve(o.half)]));
  const outline = (o, s) => {
    const half = halves.get(o);
    if (s < 1) { const [a, b] = corner(s, o.round[0]); const x = o.rear + o.corner[0] * (1 - a); return [x, half(x) * b, -a, b]; }
    if (s > 2) { const [a, b] = corner(3 - s, o.round[1]); const x = o.front - o.corner[1] * (1 - a); return [x, half(x) * b, a, b]; }
    const x = lerp(o.rear + o.corner[0], o.front - o.corner[1], s - 1);
    return [x, half(x), 0, 1];
  };
  const roofY = (x, z) => height(x) + C.crown * (1 - Math.min(1, Math.abs(z) / halves.get(C.roof)(x)) ** BULGE);
  function cabin(s, t) {
    const [x0, z0, a, b] = outline(C.base, s), [x1, z1] = outline(C.roof, s);
    const out = C.bulge * 4 * t * (1 - t) - 0.045 * clamp01((t - 0.86) / 0.14) ** 2;
    return [lerp(x0, x1, t) + a * out, lerp(lidY(x0, z0) - 0.02, roofY(x1, z1 - 0.045 * b), t), lerp(z0, z1, t) + b * out];
  }
  /** The top of the wheel arch over x. */
  const arch = (x) => {
    for (const ax of wheel.x) if (Math.abs(x - ax) <= archR + 1e-6) return wheel.r + Math.sqrt(Math.max(0, archR * archR - (x - ax) ** 2));
    return -1;
  };
  return { L, C, xA, xB, archR, arch, lower, cabin, lidY, roofY, bottom, width };
}

/* ---- where a point of the body lies on the skin ---- */
function skinMap(shape) {
  const { L, C, lower, cabin, xA, xB } = shape;
  const table = (surface, t) => {
    const rows = [[0, 0]];
    let last = surface(0, t), sum = 0;
    for (let i = 1; i <= 180; i++) { const p = surface(i / 60, t); sum += Math.hypot(p[0] - last[0], p[2] - last[2]); rows.push([i / 60, sum]); last = p; }
    return (s) => { const k = Math.min(179.999, Math.max(0, s * 60)), i = Math.floor(k); return lerp(rows[i][1], rows[i + 1][1], k - i) / sum; };
  };
  const low = table(lower, 0.6), high = table(cabin, 0.4);
  const y0 = 0.1, y1 = Math.max(...[0, 0.5, 1, 1.5, 2, 2.5, 3].map((s) => lower(s, 1)[1])) + 0.05;
  // what reaches the middle of the car runs on past the edge of the skin, so that both halves meet without a notch
  const px = (u) => (u < 1e-5 ? -25 : u > 1 - 1e-5 ? SKIN.width + 25 : 3 + u * (SKIN.width - 6));
  // the corner parameter at which the band is z from the middle
  const find = (surface, t, z, from, to) => { let a = from, b = to; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (surface(m, t)[2] < z) a = m; else b = m; } return (a + b) / 2; };
  return {
    lower: (s, y) => [px(low(s)), SKIN.lower[0] + SKIN.lower[1] * (1 - (y - y0) / (y1 - y0))],
    cabin: (s, t) => [px(high(s)), SKIN.cabin[0] + 3 + (SKIN.cabin[1] - 6) * (1 - t)],
    lid: (x, z) => [3 + ((x - L.rear + 0.05) / (L.front - L.rear + 0.1)) * (SKIN.lidWidth - 6), z ? SKIN.lid[0] + 6 + (Math.abs(z) / 1.05) * (SKIN.lid[1] - 8) : SKIN.lid[0]],
    points: {
      r: (z, y) => [find(lower, 0.6, z, 0, 1), y, 'lower'], f: (z, y) => [find(lower, 0.6, z, 3, 2), y, 'lower'], s: (x, y) => [1 + (x - xA) / (xB - xA), y, 'lower'],
      cr: (f, t) => [f, t, 'cabin'], cf: (f, t) => [3 - f, t, 'cabin'],
      cs: (x, t) => {
        const a = lerp(C.base.rear + C.base.corner[0], C.roof.rear + C.roof.corner[0], t), b = lerp(C.base.front - C.base.corner[1], C.roof.front - C.roof.corner[1], t);
        return [1 + clamp01((x - a) / (b - a)), t, 'cabin'];      // never past the pillars
      },
      t: (x, z) => [x, z, 'lid'],
    },
  };
}

/* ---- the skin: everything that is not body colour, painted on a clear canvas ---- */
function painter(ctx, map, scale) {
  const pixel = ([a, b, area]) => map[area](a, b).map((v) => v * scale);
  /** A polygon with round corners. Points: [where, along, up] with where = r(ear), s(ide), f(ront), cr, cs, cf (the cabin), t(op). */
  function trace(points, round = 8, closed = true) {
    const spots = points.map(([where, a, b]) => map.points[where](a, b)), path = [];
    spots.forEach((p, i) => {
      const q = spots[(i + 1) % spots.length];
      if (!closed && i === spots.length - 1) return path.push(pixel(p));
      for (let k = 0; k < 5; k++) path.push(pixel([lerp(p[0], q[0], k / 5), lerp(p[1], q[1], k / 5), p[2]]));
    });
    ctx.beginPath();
    if (!closed) { path.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p)); return path; }
    const n = path.length, r = round * scale;
    ctx.moveTo((path[0][0] + path[n - 1][0]) / 2, (path[0][1] + path[n - 1][1]) / 2);
    path.forEach((p, i) => {
      const o = path[(i + n - 1) % n], q = path[(i + 1) % n], room = Math.min(Math.hypot(p[0] - o[0], p[1] - o[1]), Math.hypot(q[0] - p[0], q[1] - p[1])) / 2;
      ctx.arcTo(p[0], p[1], q[0], q[1], Math.min(r, room * 0.98));
    });
    ctx.closePath();
    return path;
  }
  const shade = (path, colours) => {
    if (typeof colours === 'string') return colours;
    const ys = path.map((p) => p[1]), g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c));
    return g;
  };
  const brush = {
    ctx,
    fill(points, colours, round) { ctx.fillStyle = shade(trace(points, round), colours); ctx.fill(); return brush; },
    rim(points, colour, width, round) { trace(points, round); ctx.strokeStyle = colour; ctx.lineWidth = width * scale; ctx.stroke(); return brush; },
    line(points, colour, width) { trace(points, 0, false); ctx.strokeStyle = colour; ctx.lineWidth = width * scale; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(); return brush; },
    /** A shut line: a dark gap with the light on its lower edge. */
    gap(points) { brush.line(points.map(([w, a, b]) => [w, a - (w === 's' ? 0.006 : 0), b - 0.006]), 'rgba(255,255,255,.22)', 2.2); return brush.line(points, 'rgba(8,8,12,.86)', 3.2); },
    dot(where, a, b, r, colour) { const [x, y] = pixel(map.points[where](a, b)); ctx.beginPath(); ctx.arc(x, y, r * scale, 0, 7); ctx.fillStyle = colour; ctx.fill(); return brush; },
    /** Paint only inside a shape. */
    inside(points, round, draw) { ctx.save(); trace(points, round); ctx.clip(); draw(brush); ctx.restore(); return brush; },
    glass(points, round = 14) { return brush.rim(points, '#0b0c0f', 9, round).fill(points, ['#1b232b', '#11161c', '#0a0d11'], round); },
    /** A lamp of the tail: a dark housing, the red lens with ribs, a light strip. */
    tail(points, strips, round = 8) {
      brush.rim(points, '#120507', 6, round).fill(points, ['#3a0508', '#7d0e14', '#43070a'], round);
      brush.inside(points, round, () => {
        const xs = trace(points, round).map((p) => p[0]), ys = trace(points, round).map((p) => p[1]);
        ctx.fillStyle = 'rgba(20,0,2,.3)';
        for (let x = Math.min(...xs); x < Math.max(...xs); x += 9 * scale) ctx.fillRect(x, Math.min(...ys), 2.4 * scale, 400);
        for (const s of strips) { brush.line(s, '#b81b20', 14); brush.line(s, '#ff7a68', 6.5); }
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(Math.min(...xs), Math.min(...ys), 900, 4 * scale);
      });
      return brush;
    },
    /** A headlamp: dark glass, two lenses in chrome rings and the day light. */
    head(points, lenses, strip, round = 8) {
      brush.rim(points, '#0a0b0d', 6, round).fill(points, ['#343b43', '#171b20', '#23282e'], round);
      brush.inside(points, round, () => {
        for (const [where, a, b] of lenses) brush.dot(where, a, b, 17, '#5d666f').dot(where, a, b, 14.5, '#14171b').dot(where, a, b, 11.5, '#d3dbe2').dot(where, a, b, 5, '#ffffff');
        brush.line(strip, '#f4f7fa', 6.5);
      });
      return brush;
    },
  };
  return brush;
}

function drawPlate(ctx, scale, text) {
  const [x, y, w, h] = SKIN.plate.map((v) => v * scale), k = h / 92;
  ctx.fillStyle = '#101114'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#f2bd1d'; ctx.fillRect(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k);
  ctx.fillStyle = '#1d3f94'; ctx.fillRect(x + 4 * k, y + 4 * k, 42 * k, h - 8 * k);
  ctx.fillStyle = '#ffd84a';
  for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(x + 25 * k + Math.cos(i * 0.5236) * 11 * k, y + 29 * k + Math.sin(i * 0.5236) * 11 * k, 2.2 * k, 0, 7); ctx.fill(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.font = `700 ${26 * k}px Arial, sans-serif`; ctx.fillText('L', x + 25 * k, y + 66 * k);
  ctx.fillStyle = '#15161a'; ctx.font = `700 ${70 * k}px "DIN Condensed", "Arial Narrow", Arial, sans-serif`; ctx.fillText(text, x + 242 * k, y + 50 * k, 350 * k);
}

/** The skin of a design as a texture. The traffic takes a smaller one. */
export function createSkin(design, scale = 0.75) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SKIN.width * scale); canvas.height = Math.round(SKIN.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  design.skin(painter(ctx, skinMap(shapeOf(design)), scale), design);
  drawPlate(ctx, scale, design.plate || 'LR 2026');
  if (design.sign) {
    const [x, y, w, h] = SKIN.sign.map((v) => v * scale);
    ctx.fillStyle = '#ffd968'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#15161a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${h * 0.86}px Arial, sans-serif`;
    ctx.fillText('T A X I', x + w / 2, y + h * 0.54);
  }
  // keep the plain bytes, not the canvas: a canvas holds its picture several times over in Safari
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), width, height);
  texture.flipY = texture.premultiplyAlpha = texture.generateMipmaps = texture.needsUpdate = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  return texture;
}

/* ---- the mesh ---- */
export class Parts {
  constructor() { this.position = []; this.normal = []; this.uv = []; this.color = []; this.aMat = []; this.index = []; }
  vertex(p, n, { uv = [-1, -1], colour = [1, 1, 1], mat = [0, 0, 0, 0] }) {
    this.position.push(...p); this.normal.push(...n); this.uv.push(...uv); this.color.push(...colour); this.aMat.push(...mat);
    return this.position.length / 3 - 1;
  }
  /** Two triangles, turned to the side their normals point to. */
  quad(a, b, c, d) { this.face(a, b, c); this.face(a, c, d); }
  face(a, b, c) {
    const P = (i) => this.position.slice(3 * i, 3 * i + 3), [p, q, r] = [P(a), P(b), P(c)];
    const u = q.map((v, i) => v - p[i]), v = r.map((w, i) => w - p[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) return;
    const m = this.normal.slice(3 * a, 3 * a + 3).map((w, i) => w + this.normal[3 * b + i] + this.normal[3 * c + i]);
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) this.index.push(a, c, b); else this.index.push(a, b, c);
  }
  /** A flat polygon facing `out`. */
  flat(points, out, look) { const ids = points.map((p, i) => this.vertex(p, out, { ...look, uv: look.uvs ? look.uvs[i] : look.uv })); for (let i = 1; i + 1 < ids.length; i++) this.face(ids[0], ids[i], ids[i + 1]); }
  box([cx, cy, cz], [hx, hy, hz], look) {
    for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
      const out = [0, 0, 0]; out[axis] = s;
      const [i, j] = [(axis + 1) % 3, (axis + 2) % 3], h = [hx, hy, hz];
      this.flat([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = [cx, cy, cz]; p[axis] += s * h[axis]; p[i] += a * h[i]; p[j] += b * h[j]; return p; }), out, look);
    }
  }
  /** A rounded block (a superellipsoid). */
  blob(centre, half, look, n = 3, steps = 8) {
    const ids = [];
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= 2 * steps; j++) {
      const p = (i / steps - 0.5) * Math.PI, q = (j / steps) * Math.PI, d = [Math.cos(p) * Math.cos(q), Math.sin(p), Math.cos(p) * Math.sin(q)];
      const r = d.reduce((s, v) => s + Math.abs(v) ** n, 0) ** (-1 / n), e = d.map((v) => v * r);
      const m = e.map((v, k) => (Math.sign(v) * Math.abs(v) ** (n - 1)) / half[k]), l = Math.hypot(...m) || 1;
      ids.push(this.vertex(e.map((v, k) => centre[k] + v * half[k]), m.map((v) => v / l), look));
    }
    const w = 2 * steps + 1;
    for (let i = 0; i < steps; i++) for (let j = 0; j < 2 * steps; j++) this.quad(ids[i * w + j], ids[i * w + j + 1], ids[(i + 1) * w + j + 1], ids[(i + 1) * w + j]);
  }
  /** A round body about an axis along x or z: rings of [along, radius, look]. */
  turned(centre, axis, rings, segments) {
    const place = (a, r, k) => { const p = (k / segments) * 2 * Math.PI, c = Math.cos(p) * r, s = Math.sin(p) * r; return axis === 'z' ? [c, s, a] : [a, s, c]; };
    for (let i = 0; i + 1 < rings.length; i++) {
      const [a0, r0] = rings[i], [a1, r1, look, soft] = rings[i + 1], da = a1 - a0, dr = r1 - r0, l = Math.hypot(da, dr) || 1;
      const ids = [];
      for (let k = 0; k <= segments; k++) for (const [a, r, lean] of [[a0, r0, -1], [a1, r1, 1]]) {
        const n = place((-dr / l) + (soft || 0) * lean, da / l, k), m = Math.hypot(...n) || 1;
        ids.push(this.vertex(place(a, r, k).map((v, j) => v + centre[j]), n.map((v) => v / m), look));
      }
      for (let k = 0; k < segments; k++) this.quad(ids[2 * k], ids[2 * k + 1], ids[2 * k + 3], ids[2 * k + 2]);
    }
  }
  /** `turn`: the frame of the traffic, where a car looks along -z. */
  geometry(turn = false) {
    const g = new THREE.BufferGeometry(), swing = (list) => { const out = new Float32Array(list); if (turn) for (let i = 0; i < out.length; i += 3) { out[i] = list[i + 2]; out[i + 2] = -list[i]; } return out; };
    g.setAttribute('position', new THREE.BufferAttribute(swing(this.position), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(swing(this.normal), 3));
    for (const [name, size] of [['uv', 2], ['color', 3], ['aMat', 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

export const LOOK = Object.freeze({
  under: { colour: [0.03, 0.03, 0.035], mat: [0, 0, 0, 0] }, black: { colour: [0.045, 0.047, 0.055], mat: [0.75, 0, 0, 0] }, rubber: { colour: [0.06, 0.06, 0.065], mat: [0.1, 0, 0, 0] },
  metal: { colour: [0.6, 0.62, 0.66], mat: [2.2, 0, 0, 0] }, steel: { colour: [0.36, 0.37, 0.39], mat: [1.5, 0, 0, 0] }, paint: { colour: [1, 1, 1], mat: [1, 0, 0, 1] }, glass: { colour: [0.06, 0.075, 0.09], mat: [1, 1, 0, 0] },
});

const tangent = (surface, s, t) => {
  const [a, b, c, d] = [surface(Math.max(0, s - EPS), t), surface(Math.min(3, s + EPS), t), surface(s, Math.max(0, t - EPS)), surface(s, Math.min(1, t + EPS))];
  const u = b.map((v, i) => v - a[i]), v = d.map((w, i) => w - c[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  return n.map((w) => w / l);
};

/** The body of a design. `fine`: the player's car; the traffic takes fewer slices. */
export function buildBody(design, fine = true) {
  const shape = shapeOf(design), map = skinMap(shape), parts = new Parts(), { L, C, xA, xB, archR, arch, lower, cabin, lidY, roofY } = shape;
  const uvOf = ([x, y]) => [Math.min(SKIN.width - 3, Math.max(3, x)) / SKIN.width, 1 - y / SKIN.height];
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const ends = fine ? 12 : 5, archSteps = fine ? 16 : 6;
  // the columns round the car: the corners, the side, the two edges of each wheel arch twice (whole and cut)
  const columns = [...span(0, 1, ends), ...span(2, 3, ends)].map((s) => ({ s, cut: false }));
  const onSide = (x) => 1 + (x - xA) / (xB - xA);
  for (const ax of design.wheel.x) for (let i = 0; i <= archSteps; i++) {
    const s = onSide(ax - archR * Math.cos((Math.PI * i) / archSteps));
    columns.push({ s, cut: true });
    if (i === 0 || i === archSteps) columns.push({ s, cut: false, order: i ? 1 : -1 });
  }
  for (const x of span(xA, xB, fine ? 26 : 6).slice(1, -1)) if (arch(x) < 0) columns.push({ s: onSide(x), cut: false });
  columns.sort((a, b) => a.s - b.s || (a.order || 0) - (b.order || 0));
  const rows = fine ? [...new Set([...L.side, ...L.tail, ...L.nose].map((k) => k[0]).concat(span(0, 1, 14)))].sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > 0.012) : [0, 0.12, 0.36, 0.56, 0.7, 0.82, 1];
  for (const side of [1, -1]) {
    const flip = ([x, y, z]) => [x, y, z * side];
    const band = (cols, levels, surface, look) => {
      const grid = cols.map(({ s, cut }) => {
        const p0 = surface(s, 0), p1 = surface(s, 1), from = cut ? clamp01((arch(lerp(xA, xB, s - 1)) - p0[1]) / (p1[1] - p0[1])) : 0;
        return levels.map((t) => {
          const u = lerp(from, 1, t), p = surface(s, u);
          return parts.vertex(flip(p), flip(tangent(surface, s, u)), look(s, u, p));
        });
      });
      // (the two columns at the edge of an arch lie on one line: the slivers between them close the seam)
      for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < levels.length; j++) parts.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
      return grid;
    };
    const lid = (cols, surface, heightAt, look) => {
      const across = fine ? [1, 0.96, 0.88, 0.76, 0.66, 0.5, 0.25, 0] : [1, 0.86, 0.5, 0];
      const grid = cols.map(({ s }) => {
        const [x, , z] = surface(s, 1);
        return across.map((k) => {
          const y = heightAt(s, x, z * k), n = [-(heightAt(s, x + 0.01, z * k) - heightAt(s, x - 0.01, z * k)) / 0.02, 1, -(heightAt(s, x, z * k + 0.01) - heightAt(s, x, z * k - 0.01)) / 0.02], l = Math.hypot(...n);
          return parts.vertex(flip([x, y, z * k]), flip(n.map((v) => v / l)), look(x, z * k));
        });
      });
      for (let i = 0; i + 1 < grid.length; i++) if (cols[i + 1].s - cols[i].s > 1e-7) for (let j = 0; j + 1 < across.length; j++) parts.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
    };
    band(columns, rows, lower, (s, t, p) => ({ uv: uvOf(map.lower(s, p[1])), mat: [0.55, 0, s < 1.12 ? 1 : s > 1.9 ? 2 : 0, 0] }));
    const onLid = (x, z) => ({ uv: uvOf(map.lid(x, z || 1e-4)), mat: [0.8, 0, 0, 0] });
    // the outermost line of the body decides the height of the lid, so that it meets the band
    const shift = (s) => { const [x, y, z] = lower(s, 1); return y - lidY(x, z); };
    lid(columns.filter((c, i) => !i || c.s - columns[i - 1].s > 1e-7), lower, (s, x, z) => lidY(x, z) + shift(s), onLid);
    const cabinColumns = [...span(0, 1, fine ? 12 : 5), ...span(1, 2, fine ? 14 : 4).slice(1, -1), ...span(2, 3, fine ? 12 : 5)].map((s) => ({ s }));
    band(cabinColumns, fine ? [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.88, 0.94, 1] : [0, 0.45, 0.88, 1], cabin, (s, t) => ({ uv: uvOf(map.cabin(s, t)), mat: [1, 1, 0, 0] }));
    const roofShift = (s) => { const [x, y, z] = cabin(s, 1); return y - roofY(x, z); };
    lid(cabinColumns, cabin, (s, x, z) => roofY(x, z) + roofShift(s), onLid);
    // the wheel wells and the floor
    const cuts = columns.filter((c) => c.cut);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [x, X] = [cuts[i], cuts[i + 1]].map((c) => lerp(xA, xB, c.s - 1));
      if (X - x > archR) continue;
      const rim = (at, s) => { const p0 = lower(s, 0), p1 = lower(s, 1), y = arch(at); return lower(s, clamp01((y - p0[1]) / (p1[1] - p0[1]))); };
      const p = rim(x, cuts[i].s), q = rim(X, cuts[i + 1].s), deep = 0.5;
      parts.flat([flip(p), flip(q), flip([X, q[1], deep]), flip([x, p[1], deep])], [0, -1, 0], LOOK.under);
      parts.flat([flip([x, 0.2, deep]), flip([X, 0.2, deep]), flip([X, q[1], deep]), flip([x, p[1], deep])], [0, 0, side], LOOK.under);
    }
    const floor = [...span(0, 1, fine ? 4 : 2), ...span(1, 2, 12), ...span(2, 3, fine ? 4 : 2)].map((s) => { const p = lower(s, 0); return arch(p[0]) > 0 ? [p[0], p[1], 0.5] : p; });
    for (let i = 0; i + 1 < floor.length; i++) parts.flat([flip(floor[i]), flip(floor[i + 1]), [floor[i + 1][0], floor[i + 1][1], 0], [floor[i][0], floor[i][1], 0]], [0, -1, 0], LOOK.under);
    const m = design.mirror;
    if (m) {
      const z = lower(onSide(m.x), 1)[2];
      parts.box(flip([m.x + 0.02, m.y - 0.045, z + 0.03]), [0.035, 0.014, 0.07], LOOK.black);
      parts.blob(flip([m.x, m.y, z + 0.13]), [0.075, 0.06, 0.1], LOOK.paint, 3, fine ? 8 : 3);
      parts.flat([[-0.045, -0.078], [-0.045, 0.078], [0.045, 0.078], [0.045, -0.078]].map(([v, w]) => flip([m.x - 0.077, m.y + v, z + 0.13 + w])), [-1, 0, 0], LOOK.glass);
    }
  }
  // the plates, a thumb off the body
  for (const [end, y] of [[0, design.plates[0]], [3, design.plates[1]]]) {
    const low = lower(end, 0), high = lower(end, 1), sign = end ? 1 : -1;
    const x = sign * (Math.max(...[-0.06, 0, 0.06].map((d) => sign * lower(end, clamp01((y + d - low[1]) / (high[1] - low[1])))[0])) + 0.022);
    const [px, py, w, h] = SKIN.plate, uvs = [[px, py + h], [px + w, py + h], [px + w, py], [px, py]].map(uvOf);
    // read from outside: left is +z at the nose and -z at the tail
    parts.flat([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x, y + b * 0.056, -sign * a * 0.26]), [sign, 0, 0], { uvs, mat: [0.3, 0, 4, 0] });
    parts.box([x - sign * 0.032, y, 0], [0.018, 0.062, 0.268], LOOK.black);
  }
  if (design.sign) {
    const { x, w, d, h } = design.sign, y = roofY(x, 0) + 0.03, [px, py, pw, ph] = SKIN.sign, uvs = [[px, py + ph], [px + pw, py + ph], [px + pw, py], [px, py]].map(uvOf);
    parts.box([x, y, 0], [d / 2 + 0.01, 0.02, w / 2 + 0.01], LOOK.black);
    parts.box([x, y + h / 2, 0], [d / 2, h / 2, w / 2], { colour: [1, 0.85, 0.41], mat: [0.5, 0, 3, 0] });
    for (const sign of [1, -1]) parts.flat([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => [x + sign * (d / 2 + 0.012), y + b * h, (-sign * a * w) / 2]), [sign, 0, 0], { uvs, mat: [0.5, 0, 3, 0] });
  }
  design.extras?.(parts, shape, fine);
  return parts;
}
