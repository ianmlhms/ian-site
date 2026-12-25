/* Turbofans with lip, inlet, fan and exhaust; the turboprop's long nacelle with propeller. */
import { curve, range, lerp, rgb, clamp } from './geo.js';
import { wingFrame, foilPoint } from './foil.js';

const METAL = [.46, .48, .51], DARK = rgb(0x24262a), HOT = rgb(0x6d655c), BLADE = rgb(0x8f979f), STEEL = rgb(0xb9bfc5);

export function engineSpots(spec) {
  const out = [];
  spec.engines.forEach((e, k) => { for (const side of e.z ? [1, -1] : [1]) {
    const z = e.z * side; let x = spec.gearX - (e.X ?? 0);
    if (e.X === undefined) x = wingFrame(spec, side)(e.z).le[0] + e.ahead;
    out.push({ e, k, side, x, y: spec.body.cy + e.y, z, id: out.length });
  } });
  return out;
}

export function buildEngine(b, blur, spec, spot, atlas, parts, near) {
  const { e, x, y, z, side, id } = spot;
  if (e.radial) return buildRadialProp(b, blur, spec, spot, atlas, parts, near);
  if (e.prop) return buildTurboprop(b, blur, spec, spot, atlas, parts, near);
  const R = e.r, L = e.len, c = [x, y, z], back = [-1, 0, 0], four = spec.engines.length > 1 && !e.tailMount && e.z > 9;
  const seg = near ? (four ? 28 : R >= 1.4 ? 32 : 28) : 10, innerSeg = near ? (four ? 12 : 16) : 8;
  const long = !!(e.rear || e.tailMount);
  const shell = curve(e.tailMount ? [[0, .9], [.02, .955], [.08, 1], [.3, 1.02], [.6, .93], [.85, .74], [1, .56]] : long ? [[0, .88], [.02, .94], [.1, 1], [.45, 1], [.75, .92], [1, .7]] : [[0, .9], [.02, .955], [.09, 1.0], [.34, 1.03], [.6, .97], [.8, .83]]);
  const ls = near ? (four ? [0, .01, .03, .08, .2, .42, .64, long ? 1 : .8] : [0, .009, .026, .06, .13, .26, .44, .62, long ? .82 : .72, long ? 1 : .8]) : [0, .05, .3, long ? .7 : .55, long ? 1 : .8], end = ls.at(-1);
  const ring = (l, r, v) => [x - l * L, y + Math.cos(v) * r * R * -1, z + Math.sin(v) * r * R], vs = range(seg, 0, Math.PI * 2);
  const outward = (p) => [0, p[1] - y, p[2] - z], inward = (p) => [0, y - p[1], z - p[2]];
  b.surf((l, v) => ring(l, shell(l)[0], v), ls, vs, { out: outward, uv: (_, l, v) => atlas.nacelle(v / (Math.PI * 2), l / end) });
  /* smoothly rolled intake lip (rounded leading torus into the inlet duct) */
  const lip = curve([[0, 0, .9], [.18, -.013, .875], [.38, -.014, .835], [.58, .005, .795], [.78, .055, .774], [1, .2, .765]]);
  const lipU = near ? (four ? [0, .2, .4, .62, .82, 1] : [0, .15, .32, .5, .68, .84, 1]) : [0, .35, 1];
  b.surf((u, v) => { const [dl, dr] = lip(u); return ring(dl, dr, v); }, lipU, vs, {
    out: (p) => (p[0] > x - .015 * L ? [1, (p[1] - y) * .15, (p[2] - z) * .15] : inward(p)),
    color: (_, u) => (u < .52 ? METAL : u < .76 ? [.3, .31, .33] : [.12, .125, .135]),
  });
  /* exhaust side */
  const coreR = long ? .56 : .6;
  b.surf((u, v) => ring(end - u * .06, lerp(shell(end)[0], shell(end)[0] * .93, u), v), [0, 1], vs, { out: (p) => [-1, (y - p[1]) * .2, 0], color: DARK });
  b.lathe([x - (end - .1) * L, y, z], back, [[0, shell(end)[0] * .93 * R], [.02, .2 * R]], innerSeg, { color: DARK, out: back });
  if (!e.tailMount) b.lathe([x - (end - .1) * L, y, z], back, [[0, coreR * R], [.1 * L, coreR * .92 * R], [(long ? .14 : .22) * L, .4 * R]], innerSeg, { color: STEEL.map((v) => v * .8) });
  b.lathe([x - (end + (long ? .0 : .1)) * L, y, z], back, [[0, .3 * R], [.12 * L, .2 * R], [.2 * L, .02 * R]], near ? (four ? 10 : 14) : 6, { color: HOT });
  buildFan(b, c, R, L, e.fan, parts, id, near, innerSeg, four);
  if (e.rear) rearPylon(b, spec, spot, near); else if (e.tailMount) tailFairing(b, spec, spot, atlas, near); else wingPylon(b, spec, spot, near);
  return { hub: c };
}

function buildFan(b, [x, y, z], R, L, count, parts, id, near, seg, compact = false) {
  const face = x - .2 * L, part = parts.add('fan' + id, [face, y, z], [1, 0, 0]), blurPart = parts.add('blur' + id, [face, y, z], [1, 0, 0]), r1 = .772 * R, r0 = .24 * R;
  b.lathe([face - .06 * L, y, z], [-1, 0, 0], [[0, r1], [.002, .02]], seg, { color: DARK, out: [1, 0, 0] });
  if (!near) { b.surf((r, v) => [face, y + Math.cos(v) * r, z + Math.sin(v) * r], [.02, r1], range(seg, 0, Math.PI * 2), { out: [1, 0, 0], color: (p, r) => (r < .1 ? STEEL : DARK) }); return; }
  const blades = compact ? Math.min(count, 18) : count, rads = compact ? [r0, r1] : [r0, (r0 + r1) / 2, r1];
  for (let i = 0; i < blades; i++) {
    const a = i / blades * Math.PI * 2, w = Math.PI * 2 / blades;
    b.surf((r, t) => { const ang = a + (t - .5) * w * 1.25 + (r - r0) / r1 * .35, tw = lerp(.9, .35, (r - r0) / (r1 - r0)); return [face + (t - .5) * w * r * tw * 1.2, y + Math.cos(ang) * r, z + Math.sin(ang) * r]; }, rads, [0, 1], { out: [1, 0, 0], part, color: (_, r, t) => BLADE.map((c) => c * lerp(.35, 1.1, t) * lerp(.7, 1.1, r / r1)) });
  }
  b.surf((r, v) => [face + .05 * L, y + Math.cos(v) * r, z + Math.sin(v) * r], [r0 * .9, r1], range(compact ? 14 : 18, 0, Math.PI * 2), { out: [1, 0, 0], part: blurPart, color: (_, r, v) => { const k = lerp(.16, .3, r / r1) * (1 + .18 * Math.sin(v * 3)); return [k, k * 1.03, k * 1.08]; } });
  const cone = curve([[0, .27], [.3, .235], [.6, .16], [.85, .08], [1, .008]]), h = .42 * R;
  b.lathe([face, y, z], [1, 0, 0], range(compact ? 4 : 5).map((t) => [t * h, cone(t)[0] * R]), compact ? 10 : 12, { part, color: rgb(0x33373c) });
  b.surf((t, s) => { const a = t * 4.2, r = cone(lerp(.12, .8, t))[0] * R + .008, off = s * lerp(.22, .5, t); return [face + lerp(.12, .8, t) * h + .01, y + Math.cos(a + off) * r, z + Math.sin(a + off) * r]; }, range(compact ? 6 : 8), [0, 1], { out: [1, 0, 0], part, color: [1, 1, 1] });
}

/* thin streamlined body between two curves in the x-y plane at a given z */
function blade(b, xs, low, high, zAt, half, near, opt) {
  for (const s of [1, -1]) b.surf((u, v) => { const x = lerp(xs[0], xs[1], u); return [x, lerp(low(u), high(u), v), zAt(v) + s * half * Math.pow(Math.sin(Math.PI * clamp(u * .94 + .03)), .6)]; }, range(near ? 9 : 4), [0, 1], { out: [0, 0, s], ...opt });
}

function wingPylon(b, spec, { e, x, y, z, side }, near) {
  const frame = wingFrame(spec, side), le = frame(e.z).le, chord = frame(e.z).chord, x0 = x - e.len * .16, x1 = le[0] - chord * .62, topAt = (X) => { const c = (le[0] - X) / chord; return c > .02 ? foilPoint(frame, e.z, Math.min(.98, c), -.6)[1] : null; };
  const noseY = y + e.r * 1.0, leY = foilPoint(frame, e.z, .03, .4)[1];
  const high = (u) => { const X = lerp(x0, x1, u), t = topAt(X); if (t !== null) return t; const k = (x0 - X) / (x0 - le[0]); return lerp(noseY, leY, Math.sin(clamp(k) * Math.PI / 2)); };
  const low = (u) => { const X = lerp(x0, x1, u), l = (x - X) / e.len; return l < .8 ? y + e.r * .55 : Math.min(high(u) - .02, lerp(y + e.r * .5, topAt(x1) - .05, clamp((l - .8) / ((x - x1) / e.len - .8)))); };
  blade(b, [x0, x1], low, high, () => z, e.r * .15, near, { color: [.8, .81, .83] });
}

function rearPylon(b, spec, { e, x, y, z, side }, near) {
  const inner = spec.body.w * .42 * side;
  for (const s of [1, -1]) b.surf((u, v) => [x - lerp(.18, .92, u) * e.len - v * .15, y - .08 * (1 - v) + s * .2 * Math.pow(Math.sin(Math.PI * clamp(u * .94 + .03)), .6), lerp(z - side * e.r * .7, inner, v)], range(near ? 8 : 3), [0, 1], { out: [0, s, 0], color: [.85, .86, .88] });
}

/* third engine: a fairing carries it over the tail */
function tailFairing(b, spec, { e, x, y }, atlas, near) {
  const cy = spec.body.cy, X0 = x - e.len * .1, X1 = x - e.len * .86, base = cy + spec.body.h * .3;
  for (const s of [1, -1]) b.surf((u, v) => { const X = lerp(X0, X1, u), w = Math.pow(Math.sin(Math.PI * clamp(.08 + u * .88)), .5); return [X - (1 - v) * (.5 - u) * -1.6, lerp(base, y - e.r * .5, v), s * w * lerp(.95, .62, Math.sin(v * Math.PI / 2)) * e.r]; }, range(near ? 10 : 4), range(near ? 4 : 2), { out: [0, 0, s], uv: (p) => atlas.side(spec.gearX - p[0], p[1] - cy, -1) });
}

function buildTurboprop(b, blur, spec, { e, x, y, z, id }, atlas, parts, near) {
  const L = e.len, R = e.r, seg = near ? 20 : 8;
  const prof = curve([[0, .46, .46, .42], [.05, .6, .72, .56], [.14, .74, .98, .68], [.3, .86, 1.12, .8], [.55, .84, 1.1, .8], [.78, .6, .72, .62], [.93, .32, .2, .34], [1, .12, -.02, .08]]);
  const fn = (l, v) => { const [t, bo, w] = prof(l), c = Math.cos(v), s = Math.sin(v), sq = (q) => Math.sign(q) * Math.pow(Math.abs(q), .82); return [x - .32 - l * L, y + (c > 0 ? t : bo) * sq(c) * R * 1.05, z + sq(s) * w * R * 1.12]; };
  b.surf(fn, near ? [0, .03, .08, .14, .22, .3, .45, .6, .7, .8, .88, .94, 1] : [0, .1, .3, .6, .85, 1], range(seg, Math.PI, Math.PI * 3), { out: (p) => [0, p[1] - y, p[2] - z], uv: (_, l, v) => atlas.nacelle(1 - (v - Math.PI) / (Math.PI * 2), l) });
  if (near) {
    b.surf((u, v) => [x - .42 - u * .05, y - R * .74 + Math.cos(v) * .16, z + Math.sin(v) * .3], [0, 1], range(12, 0, Math.PI * 2), { out: [1, 0, 0], color: DARK });
    b.lathe([x - .37, y - R * .74, z], [-1, 0, 0], [[0, .02], [.001, .2]], 12, { color: DARK, out: [1, 0, 0] });
    for (const s of [1, -1]) b.tube([x - L * .62, y + R * .1, z + s * R * .8], [x - L * .68, y + R * .16, z + s * R * 1.02], .17, .2, 10, { color: HOT });
  }
  const part = parts.add('fan' + id, [x, y, z], [1, 0, 0]), blurPart = parts.add('blur' + id, [x, y, z], [1, 0, 0]);
  const cone = curve([[0, .5], [.35, .46], [.7, .31], [.9, .17], [1, .01]]);
  b.lathe([x - .3, y, z], [1, 0, 0], (near ? range(7) : range(3)).map((t) => [t * .95, cone(t)[0] * R * .98]), near ? 16 : 7, { part: parts.add('cone' + id, [x, y, z], [1, 0, 0]), color: [.78, .8, .82] });
  for (let i = 0; i < e.blades; i++) {
    const a = i / e.blades * Math.PI * 2, wide = curve([[0, .1], [.18, .14], [.55, .21], [.85, .2], [1, .1]]), tw = curve([[0, 1.15], [.4, .75], [1, .38]]);
    for (const s of near ? [1, -1] : [1]) b.surf((r, t) => { const k = clamp((r - .32) / (e.prop - .32)), w = wide(k)[0] * 1.15, p = tw(k)[0], q = (t - .5) * 2 * w - .16 * k * k, along = Math.sin(p) * q, across = Math.cos(p) * q, c = Math.cos(a), n = Math.sin(a); return [x + .02 + along + s * .012, y + c * r - n * across, z + n * r + c * across]; }, near ? [.32, .7, 1.2, 1.7, e.prop - .16, e.prop - .15, e.prop] : [.32, 1.2, e.prop], near ? [0, .5, 1] : [0, 1], { out: [s, 0, 0], part, color: (_, r) => (r > e.prop - .155 ? rgb(0xf2c019) : rgb(0x2b2d31)) });
  }
  blur?.surf((r, v) => [x + .02, y + Math.cos(v) * r, z + Math.sin(v) * r], [.3, e.prop], range(28, 0, Math.PI * 2), { out: [1, 0, 0], part: blurPart, uv: (_, r, v) => [.5 + Math.cos(v) * r / e.prop * .5, .5 + Math.sin(v) * r / e.prop * .5] });
}

/* Classic 1940s-50s radial piston engine: rounded aluminum cowling, air-cooled cylinder bank, spinner and 3-blade prop */
function buildRadialProp(b, blur, spec, { e, x, y, z, id }, atlas, parts, near) {
  const L = e.len, R = e.r, seg = near ? 18 : 8;
  const cowl = curve([[0, .74], [.05, .94], [.14, 1.03], [.32, 1.0], [.58, .88], [.82, .62], [.95, .36], [1, .08]]);
  const ls = near ? [0, .03, .08, .15, .28, .45, .64, .82, .94, 1] : [0, .14, .45, .8, 1];
  const vs = range(seg, 0, Math.PI * 2);
  b.surf((l, v) => [x - .22 - l * L, y + Math.cos(v) * cowl(l)[0] * R, z + Math.sin(v) * cowl(l)[0] * R], ls, vs, { out: (p) => [0, p[1] - y, p[2] - z], uv: (_, l, v) => atlas.nacelle(v / (Math.PI * 2), l) });
  /* rolled cowling lip and dark radial cylinder face inside */
  b.surf((u, v) => [x - .22 + Math.sin(u * Math.PI) * .05 - u * .16, y + Math.cos(v) * lerp(.74, .6, u) * R, z + Math.sin(v) * lerp(.74, .6, u) * R], near ? [0, .4, 1] : [0, 1], vs, { out: [1, 0, 0], color: STEEL });
  b.lathe([x - .36, y, z], [-1, 0, 0], [[0, .61 * R], [.01, .01]], seg, { color: DARK, out: [1, 0, 0] });
  if (near) {
    /* carburetor scoop on top and twin exhaust stubs */
    b.surf((u, v) => { const r = Math.sin(Math.PI * clamp(u * .94 + .03)) ** .55; return [x - .5 - u * L * .36, y + R * .92 + Math.sin(v) * r * .24, z + Math.cos(v) * r * .22]; }, range(5), range(6, 0, Math.PI), { out: [0, 1, 0], color: METAL });
    for (const s of [1, -1]) b.tube([x - L * .34, y - R * .48, z + s * R * .72], [x - L * .48, y - R * .56, z + s * R * .88], .09, .08, 6, { color: HOT });
  }
  const part = parts.add('fan' + id, [x, y, z], [1, 0, 0]), blurPart = parts.add('blur' + id, [x, y, z], [1, 0, 0]);
  const cone = curve([[0, .36], [.4, .31], [.78, .18], [1, .01]]);
  b.lathe([x - .28, y, z], [1, 0, 0], (near ? range(5) : range(3)).map((t) => [t * .68, cone(t)[0] * R]), near ? 12 : 6, { part: parts.add('cone' + id, [x, y, z], [1, 0, 0]), color: STEEL });
  for (let i = 0; i < e.blades; i++) {
    const a = i / e.blades * Math.PI * 2, wide = curve([[0, .09], [.2, .16], [.58, .19], [.86, .16], [1, .08]]), tw = curve([[0, 1.05], [.45, .68], [1, .34]]);
    for (const s of near ? [1, -1] : [1]) b.surf((r, t) => {
      const k = clamp((r - .26) / (e.prop - .26)), w = wide(k)[0] * 1.1, p = tw(k)[0], q = (t - .5) * 2 * w, along = Math.sin(p) * q, across = Math.cos(p) * q, c = Math.cos(a), n = Math.sin(a);
      return [x + .02 + along + s * .01, y + c * r - n * across, z + n * r + c * across];
    }, near ? [.26, .68, 1.25, e.prop - .22, e.prop - .2, e.prop - .1, e.prop - .09, e.prop] : [.26, 1.2, e.prop], near ? [0, .5, 1] : [0, 1], { out: [s, 0, 0], part, color: (_, r) => (r > e.prop - .1 ? rgb(0xd42b22) : r > e.prop - .21 ? [.96, .96, .95] : STEEL) });
  }
  blur?.surf((r, v) => [x + .02, y + Math.cos(v) * r, z + Math.sin(v) * r], [.26, e.prop], range(24, 0, Math.PI * 2), { out: [1, 0, 0], part: blurPart, uv: (_, r, v) => [.5 + Math.cos(v) * r / e.prop * .5, .5 + Math.sin(v) * r / e.prop * .5] });
}
